"""Fit a source-only target-mass residual ranker in a wider consensus band."""
import hashlib
import json

import numpy as np
from scipy.stats import rankdata
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.model_selection import StratifiedKFold

from cutoff_rerank import order
from prepare import INDEX, LOTS, MASS, ROOT, XY, read_records, save_json, target
from rank_consensus import rank_scores, shape


def band(n):
    return round(.08*n), round(.45*n)


def values(x, scores):
    pct = [rankdata(scores[k])/len(x) for k in ("baseline", "hybrid", "shape")]
    return np.column_stack([*pct, np.abs(pct[1]-pct[2]), shape(x)])


def train(rows, x):
    y = target(rows)
    grams = rows[MASS].to_numpy(float)/1000*y
    train_x, train_g = [], []
    for tr, val in StratifiedKFold(5, shuffle=True, random_state=19).split(x, y):
        scores = rank_scores(x[tr], rows.iloc[tr], x[val])
        a, b = band(len(val))
        idx = order(scores["consensus"])[a:b]
        train_x.append(values(x[val], scores)[idx])
        train_g.append(grams[val][idx])
    x_fit, mass_fit = np.vstack(train_x), np.concatenate(train_g)
    model = HistGradientBoostingRegressor(loss="poisson", max_iter=120, max_leaf_nodes=9,
                                          min_samples_leaf=28, l2_regularization=2,
                                          early_stopping=False, random_state=19)
    return model.fit(x_fit, mass_fit), len(mass_fit)


def rerank(scores, predicted):
    o = order(scores["consensus"])
    a, b = band(len(o))
    ids = o[a:b]
    blended = np.arange(len(ids)) + rankdata(-predicted[ids], method="average") - 1
    return np.r_[o[:a], ids[np.argsort(blended, kind="stable")], o[b:]]


def measure(held, methods):
    m = held[MASS].to_numpy(float)/1000
    t = target(held)
    k = round(.2*len(m))
    base = methods["baseline"][:k]
    left_base = float(np.sum(m[t])-np.sum((m*t)[base]))
    output = {}
    for name, o in methods.items():
        assert len(o) == len(m) and len(np.unique(o)) == len(m)
        picked = o[:k]
        new = np.setdiff1d(picked, base)
        largest = np.max(m[new]*t[new], initial=0)
        left = np.sum(m[t])-np.sum((m*t)[picked])
        stressed = left+largest-m[o[k]]*t[o[k]]
        output[name] = dict(left_g=float(left), loss_reduction_pct=float(100*(1-left/left_base)),
                            inspected_non_target_g=float(np.sum(m[picked][~t[picked]])),
                            largest_new_pick_g=float(largest),
                            backfill_target_g=float(m[o[k]]*t[o[k]]) if largest else None,
                            missed_with_backfill_pct=float(100*(1-stressed/left_base)) if largest else None)
    return output


def main():
    rows = {lot: read_records(lot, None, ROOT/"source")[0] for lot in LOTS}
    lots = {}
    with np.load(ROOT/"full-original-photo-features.npz", allow_pickle=False) as f:
        assert str(f["feature_script"]) == hashlib.sha256((ROOT/"prepare.py").read_bytes()).hexdigest()
        for key, r in rows.items():
            assert np.array_equal(f[key+"_ids"], r[INDEX].to_numpy(int))
            assert np.array_equal(f[key][:,:4], r[XY].to_numpy(float))
        for lot, held in rows.items():
            other, = set(rows)-{lot}
            model, n = train(rows[other], f[other])
            hx = f[lot]
            scores = rank_scores(f[other], rows[other], hx)
            ranked = {m:order(scores[m]) for m in ("baseline", "hybrid", "consensus")}
            ranked["wide-residual"] = rerank(scores, model.predict(values(hx, scores)))
            results = measure(held, ranked)
            assert np.isclose(results["consensus"]["left_g"], {"phone":20.0218,"appliance":11.0206}[lot])
            lots[lot] = dict(n_source_oof=n, n_held=len(held), slots=round(.2*len(held)), results=results)
    baseline = sum(l["results"]["baseline"]["left_g"] for l in lots.values())
    pooled = {name:100*(1-sum(l["results"][name]["left_g"] for l in lots.values())/baseline)
              for name in ("hybrid", "consensus", "wide-residual")}
    output = dict(scope="Known lots; ideal simulated review, no facility or independent validation.",
                  lots=lots, pooled_loss_reduction_pct=pooled)
    save_json(ROOT/"wide-residual-results.json", output)
    print(json.dumps(output, indent=2))


if __name__ == "__main__":
    main()
