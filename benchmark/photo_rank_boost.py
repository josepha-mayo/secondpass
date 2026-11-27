"""Source-selected boosting diagnostic; delegates exact same evaluation/feature validation."""
import numpy as np
from sklearn.ensemble import HistGradientBoostingClassifier, HistGradientBoostingRegressor
import photo_rank_screen as base
from prepare import MASS, model_predictions, target

NAMES = ("baseline", "boosted-hurdle", "hybrid-area", "boosted-direct")

def score_batch(x_train, train, x_test):
    p0, _, m0, _ = model_predictions(x_train, train, x_test)
    y = target(train)
    m = train[MASS].to_numpy(float)/1000
    kw = dict(max_iter=160, max_leaf_nodes=15, min_samples_leaf=17,
              l2_regularization=1, early_stopping=False, random_state=19)
    p1 = HistGradientBoostingClassifier(**kw).fit(x_train, y).predict_proba(x_test)[:,1]
    # Fit the conditional relationship in grams and take a fixed blend of mass
    # estimates; probabilities blended separately avoid overconfident hard gates.
    m1 = HistGradientBoostingRegressor(**kw).fit(x_train[y], m[y]).predict(x_test)
    p = (p0+p1)/2
    mass = (m0+np.maximum(m1,0))/2
    area_mass = np.median(m[y]/x_train[y,0])*x_test[:,0]
    direct = HistGradientBoostingRegressor(loss="poisson",**kw).fit(x_train,m*y).predict(x_test)
    return dict(zip(NAMES, (p0*m0,p*mass,p*np.sqrt(mass*area_mass),direct)))


if __name__=='__main__':
    base.NAMES=NAMES
    base.score_batch=score_batch
    base.main()
