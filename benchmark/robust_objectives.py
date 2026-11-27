"""Batch test for source-only recovery utility alternatives at fixed inspection budget."""
import hashlib
import json
import numpy as np
from scipy.stats import rankdata
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.model_selection import StratifiedKFold

from cutoff_rerank import order
from prepare import INDEX, LOTS, MASS, ROOT, XY, read_records, save_json, target
from rank_consensus import rank_scores
from wide_residual import measure, rerank, values

BANDS = {"standard": (.08,.45), "expanded": (.05,.55)}
KW = dict(max_iter=120, max_leaf_nodes=9, min_samples_leaf=28, l2_regularization=2,
          early_stopping=False, random_state=19)


def endpoints(n, name):
    low, high = BANDS[name]
    return round(low*n), round(high*n)


def get_folds(x, rows):
    y = target(rows)
    g = rows[MASS].to_numpy(float)/1000*y
    for tr, val in StratifiedKFold(5, shuffle=True, random_state=19).split(x, y):
        scores = rank_scores(x[tr], rows.iloc[tr], x[val])
        yield order(scores["consensus"]), values(x[val], scores), g[val]


def rerank_weighted(inc, scores, window):
    low, high = endpoints(len(inc), window)
    k = round(.2*len(inc))
    assert low < k < high
    pool = inc[low:high]
    preferred = rankdata(-scores[pool], method="average")
    return np.r_[inc[:low], pool[np.argsort(np.arange(len(pool))+preferred, kind="stable")], inc[high:]]


def evaluate(folds, xt, h, source, held, hx):
    sc = rank_scores(xt, source, hx)
    inc = order(sc["consensus"])
    ranked = {key:order(sc[key]) for key in ("baseline","hybrid","consensus")}
    x_held = values(hx, sc)
    for win in BANDS:
        pairs = []
        for o, x_val, g in folds:
            l,u = endpoints(len(o), win)
            idx = o[l:u]
            pairs.append((x_val[idx], g[idx]))
        xx = np.vstack([x for x,g in pairs])
        gg = np.concatenate([g for x,g in pairs])
        median = np.median(gg[gg>0])
        soft = gg/(1+gg/(4*median))
        weights = 1 + 2*np.exp(-0.5*(np.log(np.maximum(gg,1e-8)/(4*median))/np.log(2))**2) * (gg>0)
        obs = {
            "raw":(gg,None,"poisson"),
            "root-utility":(np.sqrt(gg),None,"squared_error"),
            "log-utility":(np.log1p(gg/.1),None,"squared_error"),
            "moderate-weighted":(gg,weights,"poisson"),
            "softcap-utility":(soft,None,"poisson"),
        }
        pred = {}
        for name,(mass,w,loss) in obs.items():
            model = HistGradientBoostingRegressor(loss=loss,**KW).fit(xx,mass,sample_weight=w)
            pred[name] = model.predict(x_held)
        o0,o1 = endpoints(len(inc),win)
        pool = inc[o0:o1]
        for name, c,d in [("raw-root","raw","root-utility"),("raw-moderate","raw","moderate-weighted")]:
            p = np.zeros(len(inc))
            p[pool] = rankdata(pred[c][pool])+rankdata(pred[d][pool])
            pred[name] = p
        for name,a in pred.items():
            ranked[win+"-"+name] = rerank_weighted(inc,a,win)
        if win=="standard":
            assert np.array_equal(ranked["standard-raw"], rerank(sc,pred["raw"]))
    return measure(held,ranked)


def main():
    data = {lot:read_records(lot,None,ROOT/"source")[0] for lot in LOTS}
    lots = {}
    with np.load(ROOT/"full-original-photo-features.npz",allow_pickle=False) as cache:
        assert str(cache["feature_script"]) == hashlib.sha256((ROOT/"prepare.py").read_bytes()).hexdigest()
        for lot, rows in data.items():
            assert np.array_equal(cache[lot+"_ids"], rows[INDEX].to_numpy(int))
            assert np.array_equal(cache[lot][:,:4], rows[XY].to_numpy(float))
        for lot,held in data.items():
            other, = set(data)-{lot}
            sx,hx=cache[other],cache[lot]
            folds=list(get_folds(sx,data[other]))
            lots[lot] = evaluate(folds,sx,lot,data[other],held,hx)
            assert np.isclose(lots[lot]["standard-raw"]["left_g"], {"phone":19.3058,"appliance":11.3096}[lot])
            print(lot,"complete",flush=True)
    base = sum(m["baseline"]["left_g"] for m in lots.values())
    summary={}
    for k in next(iter(lots.values())):
        ms=[m[k] for m in lots.values()]
        summary[k]={
            "pooled_pct":100*(1-sum(m["left_g"] for m in ms)/base),
            "minimum_nominal_pct":min(m["loss_reduction_pct"] for m in ms),
            "minimum_stressed_pct":min((m["missed_with_backfill_pct"] for m in ms if m["missed_with_backfill_pct"] is not None),default=None),
            "under_baseline_other_g":all(m[k]["inspected_non_target_g"]<=m["baseline"]["inspected_non_target_g"] for m in lots.values()),
        }
        print(k,summary[k],*[tuple(round(x,4) if x is not None else None for x in (m["loss_reduction_pct"],m["missed_with_backfill_pct"],m["inspected_non_target_g"])) for m in ms])
    save_json(ROOT/"robust-objectives-results.json",dict(scope="Known-lot ideal simulated review; no independent or field evidence",lots=lots,summary=summary))


if __name__ == "__main__":
    main()
