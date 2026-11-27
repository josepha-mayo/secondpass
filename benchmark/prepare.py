"""Produce SecondPass measured replay fixtures and held-lot benchmarks from the Zenodo deposit."""
import argparse
import hashlib
import io
import json
from pathlib import Path
import zipfile

import numpy as np
import pandas as pd
from PIL import Image
from scipy.ndimage import binary_fill_holes, label
from sklearn.ensemble import ExtraTreesClassifier, ExtraTreesRegressor
from sklearn.metrics import roc_auc_score

SOURCE = 'https://zenodo.org/records/12759617'
LICENSE_URL = 'https://creativecommons.org/licenses/by-sa/4.0/'
DOI = '10.5281/zenodo.12759617'
AUTHORS = 'Alexis Barthet, Emilie Chautru, Vincent Semetey, Hervé Chauris, and Thomas Romary'
TITLE = 'Granulometric database of individual fragments of shredded Waste Electric and Electronic Equipments'
ROOT = Path(__file__).parent
LOTS = {
    'appliance': ('Appliance circuit boards', 'PCB from small appliances', 'PCB', 2201),
    'phone': ('Smartphone fragments', 'Smartphones', 'Smartphone', 3101),
}
XY = ['Area (mm2)', 'Geodesic length (mm)', 'Avg width (mm)', 'Max Width (mm)']
MASS = 'Mass'
LABEL = 'Type'
INDEX = 'Index'
RANDOM_SEED = 19


def asset(lot, index, kind):
    _, folder, prefix, _ = LOTS[lot]
    return f'WPCB_Database/{folder}/{prefix}_{kind}Pictures/{index}.png'


def verify_archive(path):
    md5 = hashlib.md5(usedforsecurity=False)
    with path.open('rb') as f:
        for b in iter(lambda: f.read(1 << 20), b''):
            md5.update(b)
    if md5.hexdigest() != '90dffbd6a09940d6f0898fe18d9f1047':
        raise ValueError('published archive MD5 does not match')
    return zipfile.ZipFile(path)


def read_records(lot, archive, source):
    _, folder, prefix, n_rows = LOTS[lot]
    filename = f'{prefix}_Granulometric_Data.csv'
    raw = (archive.read(f'WPCB_Database/{folder}/{filename}') if archive
           else (source / filename).read_bytes())
    rows = pd.read_csv(io.BytesIO(raw), skipinitialspace=True)
    rows[LABEL] = rows[LABEL].str.strip()
    if len(rows) != n_rows or not rows[INDEX].is_unique:
        raise ValueError(f'{lot}: unexpected dataset rows')
    calibrated = rows[XY + [MASS, 'Pixel scale (mm/px)']].to_numpy(float)
    if not np.isfinite(calibrated).all() or np.any(calibrated <= 0) or not rows[LABEL].isin(['M', 'PCB', 'EC', 'P', 'S']).all():
        raise ValueError(f'{lot}: invalid source weights/areas or labels')
    return rows.sort_values(INDEX).reset_index(drop=True), hashlib.sha256(raw).hexdigest()


def color_features(data):
    # Reconstructed from the earlier RGB replay method; only photo pixels.
    with Image.open(io.BytesIO(data)) as im:
        im = im.convert('RGB')
        im.thumbnail((104, 104))
        x = np.asarray(im, dtype=np.float32) / 255
        hsv_img = np.asarray(im.convert('HSV'), dtype=np.float32) / 255
    h, w, _ = x.shape
    border = np.vstack([x[:2].reshape(-1,3), x[-2:].reshape(-1,3),
                        x[:,:2].reshape(-1,3), x[:,-2:].reshape(-1,3)])
    bg = np.median(border, axis=0)
    d = np.linalg.norm(x-bg, axis=2)
    t = max(.095, min(.26, float(np.quantile(np.linalg.norm(border-bg, axis=1), .7))*1.7))
    lab, _ = label(d>t)
    counts = np.bincount(lab.flatten())
    counts[0] = 0
    mask = binary_fill_holes(lab==np.argmax(counts)) if counts.max()>8 else np.ones((h,w),dtype=bool)
    rgb = x[mask]
    hsv = hsv_img[mask]
    hue, sat, value = hsv.T
    band = x.max(axis=2)-x.min(axis=2)
    gray = x.mean(axis=2)
    edges = np.hypot(*np.gradient(gray))[mask] if min(h,w)>=2 else np.zeros(len(rgb))
    return np.concatenate([
        np.quantile(rgb,[.05,.25,.5,.75,.95],axis=0).ravel(),
        np.quantile(hsv,[.05,.25,.5,.75,.95],axis=0).ravel(),
        rgb.std(axis=0), hsv.std(axis=0),
        np.histogram(hue[sat>.18], np.linspace(0,1,13), weights=sat[sat>.18])[0] / max(1,sat.sum()),
        np.histogram(value,np.linspace(0,1,9))[0]/len(value),
        np.histogram(sat,np.linspace(0,1,9))[0]/len(sat),
        np.quantile(edges,[.2,.5,.8,.95]),
        np.array([(band[mask]>.2).mean(), (rgb[:,1]>1.06*np.maximum(rgb[:,0],rgb[:,2])).mean(),
                  (sat<.15).mean(), (value<.25).mean()])
    ])


def features(lot, records, archive, geometry_only):
    xy = records[XY].to_numpy(float)
    if geometry_only:
        return xy
    colors = np.stack([color_features(archive.read(asset(lot, int(i), 'Raw'))) for i in records[INDEX]])
    return np.column_stack([xy, colors])


def target(records):
    return records[LABEL].eq('M').to_numpy(bool)


def model_predictions(x_train, records_train, x_test):
    y = target(records_train)
    m = records_train[MASS].to_numpy(float)/1000.
    params = dict(n_estimators=80, min_samples_leaf=12, n_jobs=2, random_state=RANDOM_SEED)
    probability = ExtraTreesClassifier(**params).fit(x_train, y).predict_proba(x_test)[:, 1]
    mass = ExtraTreesRegressor(**params).fit(x_train, m).predict(x_test)
    mass_given_metal = ExtraTreesRegressor(**params).fit(x_train[y], m[y]).predict(x_test)
    direct = ExtraTreesRegressor(**params).fit(x_train, m*y).predict(x_test)
    return probability, mass, mass_given_metal, direct


def summary(test, recs, probs, masses, conditional, direct):
    y = target(recs)
    physical_g = recs[MASS].to_numpy(float) / 1000.
    target_g = y*physical_g
    area = recs[XY[0]].to_numpy(float)
    scores = {'confidence': probs, 'area': area, 'estimatedMass': masses,
              'probabilityArea': probs*area, 'probabilityEstimatedTargetMass': probs*conditional,
              'expectedTargetMass': direct, 'idealKnownTargetMass': target_g}
    baseline_keys = ['confidence', 'area', 'estimatedMass']
    out = {'testLot': test, 'n': len(recs), 'auc': round(roc_auc_score(y, probs), 6),
           'totalTargetGrams': round(float(target_g.sum()), 4), 'inspection': {}}
    for share in (.05,.10,.20):
        slots = int(round(len(y)*share))
        residual = {k: round(float(target_g.sum()-target_g[np.argsort(-s, kind='stable')[:slots]].sum()), 4)
                    for k, s in scores.items()}
        best_standalone = min(baseline_keys, key=residual.__getitem__)
        best_mass_aware = min(baseline_keys + ['probabilityEstimatedTargetMass','expectedTargetMass'],
                              key=residual.__getitem__)
        out['inspection'][str(share)] = {
            'slots': slots, 'residualTargetGrams': residual,
            'bestStandalone': best_standalone, 'bestIncludingOtherMassAware': best_mass_aware,
            'relativeReductionVsStandalone': round(1-residual['probabilityArea']/residual[best_standalone], 6),
            'relativeReductionIncludingOtherMassAware': round(1-residual['probabilityArea']/residual[best_mass_aware], 6)
        }
    return out


def save_json(path, data):
    path.write_bytes((json.dumps(data, ensure_ascii=False, indent=2, allow_nan=False)+'\n').encode('utf-8'))


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--archive', type=Path)
    p.add_argument('--sparse-archive', action='store_true', help='Use the ranges-only ZIP created by fetch_rgb_ranges.py; validate each requested member by ZIP CRC, not whole-file MD5.')
    p.add_argument('--source', type=Path, default=ROOT/'source')
    p.add_argument('--output', type=Path, default=ROOT)
    p.add_argument('--geometry-only', action='store_true')
    p.add_argument('--no-photos', action='store_true')
    p.add_argument('--pieces-per-lot', type=int, default=64,
                   help='deterministic blind samples per lot; 0 includes all rows')
    p.add_argument('--selection-seed', type=int, default=12759617)
    args = p.parse_args()
    if not args.archive and (not args.geometry_only or not args.no_photos):
        p.error('provide --archive, or use both --geometry-only and --no-photos')
    if args.sparse_archive and not args.archive:
        p.error('--sparse-archive requires --archive')
    if args.pieces_per_lot < 0:
        p.error('--pieces-per-lot cannot be negative')
    archive = (zipfile.ZipFile(args.archive) if args.sparse_archive else verify_archive(args.archive)) if args.archive else None
    args.output.mkdir(parents=True, exist_ok=True)
    if not args.no_photos:
        (args.output/'photos').mkdir(exist_ok=True)
    source_rows = {k: read_records(k, archive, args.source) for k in LOTS}
    X = {k: features(k, rows, archive, args.geometry_only) for k,(rows,_) in source_rows.items()}
    model = 'ExtraTrees: image-derived geometry only' if args.geometry_only else 'ExtraTrees: RGB + image-derived geometry'
    provenance = {
        'title': TITLE, 'source': SOURCE, 'authors': AUTHORS, 'doi': DOI, 'license': 'CC BY-SA 4.0',
        'licenseUrl': LICENSE_URL, 'model': model, 'dataTreatment': {
            'mass': 'Publisher Mass entry (milligrams), divided by 1000 to give grams',
            'target': 'Original authors’ visually labeled M class, not an elemental assay',
            'training': 'Fit only the opposite lot; density, thickness, sieve bin, ID and test labels/mass excluded from predictions',
            'ranking': 'Probability times area; area is measured geometry in square millimeters',
            'images': 'Publisher raw photos; JPEG thumbnails resized and re-encoded under the same license' if not args.no_photos else None,
            'dataset': 'Weighed, ground and sieved research specimens; not known plant rejects',
            'sample': 'Uniform sampling without replacement, independently seeded; not selected by score or outcomes',
        },
        'selectionSeed': args.selection_seed, 'piecesPerLotRequested': args.pieces_per_lot,
        'sourceCsvSha256': {k: v[1] for k, v in source_rows.items()},
    }
    full = []
    lots = []
    for index, lot in enumerate(LOTS):
        other = next(k for k in LOTS if k != lot)
        rows = source_rows[lot][0]
        ps, expected, conditional, direct = model_predictions(X[other], source_rows[other][0], X[lot])
        full.append(summary(lot, rows, ps, expected, conditional, direct))
        n = len(rows) if args.pieces_per_lot==0 else min(len(rows), args.pieces_per_lot)
        rng = np.random.default_rng(np.random.SeedSequence([args.selection_seed, index]))
        selected = rng.choice(len(rows), n, replace=False)
        pieces = []
        for i in selected:
            row = rows.iloc[int(i)]
            raw_id = int(row[INDEX])
            p1 = float(ps[i])
            a = float(row[XY[0]])
            ident = f'{lot}-{raw_id}'
            kind = row[LABEL]
            entry = dict(id=ident, index=raw_id, area=a, probability=p1, mass=float(row[MASS])/1000.,
                         target=kind=='M', visualClass=kind, rankingScore=p1*a,
                         estimatedMass=float(expected[i]), expectedTargetMass=float(direct[i]),
                         predictedConditionalTargetMass=float(conditional[i]),
                         probabilityEstimatedTargetMass=p1*float(conditional[i]))
            if not args.no_photos:
                photo = f'photos/{ident}.jpg'
                with Image.open(io.BytesIO(archive.read(asset(lot, raw_id, 'Raw')))) as img:
                    # Use calibrated scale so UI can optionally preserve relative sizing.
                    entry['photoWidthMm'] = img.width*float(row['Pixel scale (mm/px)'])
                    img.thumbnail((160,160))
                    img.convert('RGB').save(args.output/photo, quality=84, optimize=True)
                entry['photo'] = photo
            pieces.append(entry)
        lots.append(dict(id=lot,name=LOTS[lot][0],pieces=pieces))
    save_json(args.output/'measured.json', dict(kind='measured',source=SOURCE,lots=lots,provenance=provenance))
    save_json(args.output/'benchmark.json', dict(
        kind='fixed-slot research replay, not a timed operator or plant test',
        model=model, results=full, source=SOURCE,
        note='A simulated inspection selects a correct target with perfect review; unpicked visual-class mass is not actual loss or landfill.'
    ))
    if archive:
        archive.close()
    print(f'{model}; matrix contains {[len(l["pieces"]) for l in lots]}; wrote {args.output}')


if __name__=='__main__':
    main()
