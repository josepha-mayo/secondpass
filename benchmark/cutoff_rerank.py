"""Opposite-lot cutoff-focused reranker using strictly out-of-fold source cues."""
import hashlib
import json
import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import StratifiedKFold
from sklearn.preprocessing import StandardScaler
from prepare import INDEX, LOTS, MASS, ROOT, XY, read_records, save_json, target
from photo_rank_boost import score_batch

SEED = 19

def order(score):
    if not np.isfinite(score).all():
        raise ValueError("invalid rank scores")
    # read_records emits rows in ascending unique ID order
    return np.argsort(-score, kind="stable")

def boundaries(n):
    return round(n*.1), round(n*.2), round(n*.35)

def inputs(x, scores):
    a,b,c,d=x[:,:4].T
    return np.column_stack([np.log1p(np.maximum(scores,0)),np.log1p(x[:,:4]),
                            np.log1p(b/d),c/d,a/(b*d),x[:,4:]])

def train_oof(x, rows):
    truth_class=target(rows)
    truth=rows[MASS].to_numpy(float)/1000*truth_class
    cap=np.quantile(truth[truth_class], .95)
    rng=np.random.default_rng(SEED)
    pool=[]; diffs=[]; labels=[]; weights=[]
    for train_i,val_i in StratifiedKFold(5,shuffle=True,random_state=SEED).split(x,truth_class):
        pred=score_batch(x[train_i],rows.iloc[train_i],x[val_i])["hybrid-area"]
        f=inputs(x[val_i],pred); o=order(pred)
        a,b,c=boundaries(len(val_i))
        pool.append(f[o[a:c]])
        for left in o[a:b]:
            for right in rng.choice(o[b:c],size=min(24,c-b),replace=False):
                delta=truth[val_i[left]]-truth[val_i[right]]
                if delta==0:
                    continue
                diff=f[left]-f[right]
                w=np.sqrt(min(abs(delta),cap))
                diffs.extend((diff,-diff))
                labels.extend((delta>0,delta<0))
                weights.extend((w,w))
    scaler=StandardScaler().fit(np.vstack(pool))
    weights=np.asarray(weights)
    model=LogisticRegression(C=.1,fit_intercept=False,max_iter=1000,random_state=SEED)
    model.fit(np.asarray(diffs)/scaler.scale_,labels,sample_weight=weights/weights.mean())
    return scaler,model,len(labels)//2

def permute_band(score, utility):
    o=order(score); a,_,c=boundaries(len(o)); band=o[a:c]
    u=utility[band]
    # Equal learned/inherited rank. Break any ties by the incumbent order.
    learned_rank=np.argsort(np.argsort(-u,kind="stable"),kind="stable")
    band=band[np.argsort(learned_rank+np.arange(len(band)),kind="stable")]
    return np.r_[o[:a],band,o[c:]]

def evaluate(source, sx, held, hx):
    scaler,model,pairs=train_oof(sx,source)
    scores=score_batch(sx,source,hx)
    hybrid=scores["hybrid-area"]
    reranked=permute_band(hybrid,model.decision_function(scaler.transform(inputs(hx,hybrid))))
    residual={}
    grams=held[MASS].to_numpy(float)/1000
    truth=target(held)
    ids=held[INDEX].to_numpy(int)
    k=boundaries(len(held))[1]
    incumb=order(scores["baseline"])
    b=set(incumb[:k])
    left_base=float((grams*truth).sum()-(grams*truth)[incumb[:k]].sum())
    for label, o in dict(baseline=incumb,hybrid=order(hybrid),cutoff=reranked).items():
        select=o[:k]
        assert len(set(o))==len(o)
        left=float((grams*truth).sum()-(grams*truth)[select].sum())
        gained=[i for i in set(select)-b if truth[i]]
        non=float(grams[select][~truth[select]].sum())
        if gained:
            biggest=max(gained,key=lambda i:(grams[i],-ids[i]))
            back=o[k]
            # Same number of handled items, but possibly more review time.
            miss=left+grams[biggest]-grams[back]*truth[back]
            removed_comparator=left_base-grams[biggest]
            drop=100*(1-left/removed_comparator) if removed_comparator>0 else None
            stress=dict(largest_new_g=float(grams[biggest]),largest_new_id=int(ids[biggest]),
                        replacement_target_g=float(grams[back]*truth[back]),
                        improvement_if_miss_with_backfill_pct=100*(1-miss/left_base),
                        improvement_if_removed_from_both_lots_pct=drop)
        else:
            stress=None
        residual[label]=dict(left_g=left,other_inspected_g=non,
                             reduction_pct=100*(1-left/left_base),stress=stress)
    return dict(pairs=pairs,size=len(held),slots=k,methods=residual)

def main():
    data={k:read_records(k,None,ROOT/"source")[0] for k in LOTS}
    with np.load(ROOT/"full-original-photo-features.npz",allow_pickle=False) as f:
        assert str(f["feature_script"])==hashlib.sha256((ROOT/"prepare.py").read_bytes()).hexdigest()
        xs={k:f[k] for k in data}
        for k in data:
            assert np.array_equal(f[k+"_ids"],data[k][INDEX].to_numpy(int))
            assert np.array_equal(xs[k][:,:4],data[k][XY].to_numpy(float))
    out={}
    verify=json.loads((ROOT/"photo-hybrid-audit.json").read_text())["results"]
    for k,held in data.items():
        s,=set(data)-{k}
        r=evaluate(data[s],xs[s],held,xs[k])
        for method,key in [("baseline","baseline"),("hybrid","hybrid-area")]:
            assert np.isclose(r["methods"][method]["left_g"],verify[k][key]["residual_g"],atol=1e-8)
        out[k]=r
    save_json(ROOT/"cutoff-rerank-results.json",{"scope":"Both evaluation lots previously seen; not independent and not a facility trial.","lots":out})
    print(json.dumps(out,indent=2))

if __name__=="__main__":
    main()
