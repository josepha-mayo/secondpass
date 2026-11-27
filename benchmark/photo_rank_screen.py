"""Replay predeclared, source-selected rankers on photographed WPCB pieces."""
import argparse
import hashlib
import os
from pathlib import Path
import zipfile

import numpy as np
from sklearn.ensemble import ExtraTreesClassifier, ExtraTreesRegressor

import improve_ranking as replay
from prepare import (ROOT, LOTS, INDEX, MASS, XY, color_features, features,
                     model_predictions, read_records, save_json, target, verify_archive)

NAMES = ("baseline", "shape-mass-blend", "mass-weighted-classifier", "area-mass-blend")
PARAMS = dict(n_estimators=80, min_samples_leaf=12, n_jobs=2, random_state=19)


def score_batch(x_train, train, x_test):
    prob, _, conditional, _ = model_predictions(x_train, train, x_test)
    y = target(train)
    m = train[MASS].to_numpy(float) / 1000
    area = x_train[:, 0]
    # Model grams per area instead of regressing grams toward the training range.
    # The blend retains the incumbent's direct estimate to limit extrapolation.
    def shape(x):
        a, l, w, wide = x[:, :4].T
        return np.column_stack([x, l / wide, w / wide, a / (l * wide)])
    mpa = ExtraTreesRegressor(**PARAMS).fit(shape(x_train[y]), m[y]/area[y])
    new_mass = mpa.predict(shape(x_test)) * x_test[:,0]
    # Same global rescaling of both class weights; within-target weight rises
    # with mass. Sqrt and source cap limit leverage of an outlier.
    scale = np.clip(np.sqrt(m[y] / np.median(m[y])), .25, 4)
    weight = np.ones(len(y))
    weight[y] = scale / scale.mean()
    weighted = ExtraTreesClassifier(**PARAMS).fit(shape(x_train), y, sample_weight=weight)
    prob_mass = weighted.predict_proba(shape(x_test))[:,1]
    # Convert area to the units of the mass estimate using training target data.
    area_mass = np.median(m[y]/area[y]) * x_test[:,0]
    return dict(zip(NAMES, (prob*conditional, prob*(conditional+new_mass)/2,
                            prob_mass*conditional, prob*np.sqrt(conditional*area_mass))))


def fixture_inputs(rows, lot):
    # Local compressed previews are for diagnostics only and are NOT the original
    # RGB benchmark inputs. Deduplicate by original particle ID before splitting.
    import json
    files = {}
    for dirname in ("rgb-fixture","study-pool"):
        root = ROOT / dirname
        data = json.loads((root/"measured.json").read_text())
        for entry in next(l for l in data["lots"] if l["id"]==lot)["pieces"]:
            files.setdefault(entry["index"], root/entry["photo"])
    r = rows.loc[rows[INDEX].isin(files)].reset_index(drop=True)
    pics = np.stack([color_features(files[i].read_bytes()) for i in r[INDEX]])
    return r, np.column_stack([r[XY].to_numpy(float), pics])


def main():
    p = argparse.ArgumentParser(description=__doc__)
    group = p.add_mutually_exclusive_group(required=True)
    group.add_argument("--archive", type=Path)
    group.add_argument("--from-feature-cache", type=Path)
    group.add_argument("--crc-validated-sparse-archive", type=Path)
    group.add_argument("--preview-diagnostic", action="store_true")
    p.add_argument("--feature-cache", type=Path, help="Optional rebuild-only destination for original full photo arrays")
    p.add_argument("--output", type=Path, required=True)
    args = p.parse_args()
    source = verify_archive(args.archive) if args.archive else (
        zipfile.ZipFile(args.crc_validated_sparse_archive) if args.crc_validated_sparse_archive else None)
    replay.CHOICES = NAMES
    replay.score_batch = score_batch
    records = {lot: read_records(lot, source, ROOT/'source')[0] for lot in LOTS}
    if args.from_feature_cache:
        with np.load(args.from_feature_cache, allow_pickle=False) as payload:
            if str(payload["feature_script"]) != hashlib.sha256((ROOT/"prepare.py").read_bytes()).hexdigest():
                raise ValueError("feature cache must match feature extraction script")
            data = {}
            for lot, r in records.items():
                if not np.array_equal(payload[lot+"_ids"], r[INDEX].to_numpy(int)):
                    raise ValueError("cache row IDs do not match original source")
                matrix = payload[lot]
                if matrix.shape[0]!=len(r) or not np.isfinite(matrix).all() or not np.array_equal(matrix[:,:4], r[XY].to_numpy(float)):
                    raise ValueError("incomplete or mismatched cache")
                data[lot] = r, matrix
    else:
        data = {lot: fixture_inputs(r, lot) if args.preview_diagnostic else
                (r, features(lot,r,source,False)) for lot, r in records.items()}
    if args.feature_cache:
        if args.preview_diagnostic:
            p.error("cache option is only available for the complete original archive")
        payload = {}
        for lot, (rows, matrix) in data.items():
            payload[lot] = matrix
            payload[lot+"_ids"] = rows[INDEX].to_numpy(int)
        payload["feature_script"] = np.array(hashlib.sha256((ROOT/'prepare.py').read_bytes()).hexdigest())
        temp = args.feature_cache.with_suffix(".pending.npz")
        np.savez_compressed(temp, **payload)
        os.replace(temp, args.feature_cache)
    results = {}
    for lot, (held, x) in data.items():
        train, tx = data[next(other for other in LOTS if other!=lot)]
        results[lot] = replay.evaluate(train, held, tx, x)
    baseline = sum(result["ranks"]["baseline"]["residual"] for result in results.values())
    chosen = sum(r["ranks"][r["selectedOnSource"]]["residual"] for r in results.values())
    save_json(args.output, dict(
        featureSet="compressed photo subset, diagnostic only" if args.preview_diagnostic else "original RGB archive",
        test="previously seen source families, never field savings", budget=replay.SHARE, lots=results,
        pooled=dict(baseline=baseline, selected=chosen, gain=1-chosen/baseline if baseline>0 else None)))
    if source is not None:
        source.close()


if __name__ == "__main__":
    main()
