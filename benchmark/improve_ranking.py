"""Compare source-selected rankers at exactly 20% inspection, without test labels at fit time."""
import argparse
import hashlib
from pathlib import Path
import numpy as np
from sklearn.ensemble import ExtraTreesRegressor
from sklearn.model_selection import StratifiedKFold
from prepare import (LOTS, MASS, XY, INDEX, target, ROOT, model_predictions, features,
                     read_records, save_json, verify_archive)

SHARE = .2
CHOICES = ('baseline', 'shape-density', 'half-blend')


def score_batch(x_train, train, x_query):
    # Every row here is source data or unlabeled query features.
    p, _, base_mass, _ = model_predictions(x_train, train, x_query)
    y = target(train)
    mass = train[MASS].to_numpy(float)[y] / 1000
    # Areal mass is modeled only among the known target pieces in the source.
    # Arithmetic rather than exponentiated log-mass keeps the objective in grams.
    def shape(x):
        a, length, avg_w, max_w = x[:, :4].T
        return np.column_stack((x, length / max_w, avg_w / max_w, a / (length * max_w)))
    train_a = x_train[y, 0]
    model = ExtraTreesRegressor(n_estimators=80, min_samples_leaf=12, n_jobs=2, random_state=19)
    model.fit(shape(x_train[y]), mass / train_a)
    new_mass = x_query[:, 0] * model.predict(shape(x_query))
    return dict(zip(CHOICES, (p*base_mass, p*new_mass, p*(base_mass+new_mass)/2)))


def picked(scores, slots):
    if not np.isfinite(scores).all():
        raise ValueError('invalid scores')
    return np.argsort(-scores, kind='stable')[:slots]


def grams_left(scores, truth):
    slots = round(len(truth)*SHARE)
    return max(0., float(truth.sum()-truth[picked(scores, slots)].sum()))


def source_choice(x, records):
    truth = target(records) * records[MASS].to_numpy(float) / 1000
    totals = dict.fromkeys(CHOICES, 0.)
    splitter = StratifiedKFold(n_splits=5, shuffle=True, random_state=19)
    for train_i, validation_i in splitter.split(x, target(records)):
        scores = score_batch(x[train_i], records.iloc[train_i], x[validation_i])
        for key in CHOICES:
            totals[key] += grams_left(scores[key], truth[validation_i])
    return min(totals, key=totals.__getitem__), totals


def evaluate(source, held, source_x, held_x):
    choice, validation = source_choice(source_x, source)
    scores = score_batch(source_x, source, held_x)
    # Evaluate only after the source-only choice and held predictions are complete.
    truth_class = target(held)
    mass = held[MASS].to_numpy(float) / 1000
    weights = mass * truth_class
    slots = round(len(held)*SHARE)
    metrics = {}
    for key, vals in {**scores, 'perfect_oracle': weights}.items():
        idx = picked(vals, slots)
        metrics[key] = dict(residual=grams_left(vals, weights),
                            otherPicked=float(mass[idx][~truth_class[idx]].sum()))
    removed = set(picked(scores['baseline'], slots)) - set(picked(scores[choice], slots))
    added = set(picked(scores[choice], slots)) - set(picked(scores['baseline'], slots))
    changes = [(int(held.iloc[i][INDEX]), float(weights[i]) * sign)
               for ids, sign in ((removed, -1), (added, 1)) for i in sorted(ids)]
    base = metrics['baseline']['residual']
    challenger = metrics[choice]['residual']
    return dict(n=len(held), slots=slots, selectedOnSource=choice, sourceFoldResidual=validation,
                ranks=metrics, swapped=changes,
                relativeImprovement=None if not base else 1-challenger/base)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--archive', type=Path)
    p.add_argument('--output', type=Path, required=True)
    args = p.parse_args()
    archive = verify_archive(args.archive) if args.archive else None
    records = {lot: read_records(lot, archive, ROOT/'source') for lot in LOTS}
    x = {lot: features(lot, r, archive, not archive) for lot, (r, _) in records.items()}
    results = {}
    for held, (r, _) in records.items():
        source = next(i for i in LOTS if i != held)
        results[held] = evaluate(records[source][0], r, x[source], x[held])
    total = lambda key: sum(v['ranks'][key(v)]['residual'] for v in results.values())
    base, new = total(lambda _: 'baseline'), total(lambda v: v['selectedOnSource'])
    save_json(args.output, dict(featureSet='RGB + geometry' if archive else 'geometry-only screen',
              replay='Previously viewed research lots, not independent and not measured waste',
              fraction=SHARE, sourceCsvSha256={k:v[1] for k,v in records.items()},
              candidateScriptSha256=hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),
              pooled=dict(baseline=base, challenger=new, relativeImprovement=None if not base else 1-new/base),
              lots=results))


if __name__ == '__main__':
    main()
