"""Check complementary target-mass utilities and two-miss sensitivity."""
import hashlib
import json
import numpy as np
from scipy.stats import rankdata
from sklearn.ensemble import HistGradientBoostingRegressor

from cutoff_rerank import order
from prepare import INDEX, LOTS, MASS, ROOT, XY, read_records, save_json, target
from rank_consensus import rank_scores
from robust_objectives import KW, endpoints, get_folds, rerank_weighted
from wide_residual import measure, values


def fit_heads(folds, feature_target):
    blocks = []
    for o,x,g in folds:
        a,b=endpoints(len(o),"expanded")
        ix=o[a:b]
        blocks.append((x[ix],g[ix]))
    x=np.vstack([f for f,g in blocks])
    g=np.concatenate([g for f,g in blocks])
    mid=np.median(g[g>0])
    w=1+2*np.exp(-0.5*(np.log(np.maximum(g,1e-8)/(4*mid))/np.log(2))**2)*(g>0)
    heads={"raw":(g,None,"poisson"), "root":(np.sqrt(g),None,"squared_error"),
           "moderate":(g,w,"poisson"), "log":(np.log1p(g/.1),None,"squared_error")}
    return {k:HistGradientBoostingRegressor(loss=loss,**KW).fit(x,y,sample_weight=weight).predict(feature_target)
            for k,(y,weight,loss) in heads.items()}


def stress_two(held, ranks, baseline):
    g=held[MASS].to_numpy(float)/1000*target(held)
    k=round(.2*len(g))
    u=set(baseline[:k])
    base=g.sum()-g[baseline[:k]].sum()
    out={}
    for name,o in ranks.items():
        positive_adds=sorted((g[i] for i in set(o[:k])-u if g[i]>0),reverse=True)
        if len(positive_adds)<2:
            out[name]=None
            continue
        left=g.sum()-g[o[:k]].sum()
        after=left+sum(positive_adds[:2])-g[o[k:k+2]].sum()
        out[name]=float(100*(1-after/base))
    return out


def main():
    data={lot:read_records(lot,None,ROOT/"source")[0] for lot in LOTS}
    out={}
    robust=json.loads((ROOT/"robust-objectives-results.json").read_text())
    with np.load(ROOT/"full-original-photo-features.npz",allow_pickle=False) as f:
        assert str(f["feature_script"])==hashlib.sha256((ROOT/"prepare.py").read_bytes()).hexdigest()
        for k,rows in data.items():
            assert np.array_equal(f[k+"_ids"],rows[INDEX].to_numpy(int))
            assert np.array_equal(f[k][:,:4],rows[XY].to_numpy(float))
        for lot,held in data.items():
            src,=set(data)-{lot}
            sx,hx=f[src],f[lot]
            sc=rank_scores(sx,data[src],hx)
            inc=order(sc["consensus"])
            predictions=fit_heads(list(get_folds(sx,data[src])),values(hx,sc))
            a,b=endpoints(len(inc),"expanded")
            pool=inc[a:b]
            scores={k:rankdata(v[pool])/len(pool) for k,v in predictions.items()}
            combinations={"blend-root-moderate":("root","moderate"),"blend-root-log":("root","log"),
                          "blend-moderate-log":("moderate","log"),"blend-three":("root","moderate","log"),
                          "blend-all-four":("raw","root","moderate","log")}
            ranks={"baseline":order(sc["baseline"])}
            rankings={**{k:(k,) for k in predictions},**combinations}
            for name,heads in rankings.items():
                p=np.zeros(len(inc))
                p[pool]=np.mean([scores[k] for k in heads],axis=0)
                ranks[name]=rerank_weighted(inc,p,"expanded")
            res=measure(held,ranks)
            for k,old in [("root","expanded-root-utility"),("moderate","expanded-moderate-weighted")]:
                assert np.isclose(res[k]["left_g"],robust["lots"][lot][old]["left_g"])
            twice=stress_two(held,ranks,ranks["baseline"])
            for k,v in res.items():
                v["two_miss_with_backfill_pct"]=twice[k]
            out[lot]=res
            print(lot,"complete",flush=True)
    base=sum(v["baseline"]["left_g"] for v in out.values())
    pooled={k:100*(1-sum(v[k]["left_g"] for v in out.values())/base) for k in next(iter(out.values()))}
    for k,p in pooled.items():
        print(k,round(p,3),*[tuple(round(x,3) if x is not None else None for x in
             (v[k]["loss_reduction_pct"],v[k]["missed_with_backfill_pct"],v[k]["two_miss_with_backfill_pct"],
              v[k]["inspected_non_target_g"])) for v in out.values()])
    save_json(ROOT/"robust-ensemble-results.json",dict(scope="Known lots, not independent validation",
                                                       lots=out,pooled_loss_reduction_pct=pooled))


if __name__=="__main__":
    main()
