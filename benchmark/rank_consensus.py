"""Opposite-lot equal rank blend, restored from the predeclared 27.8% replay."""
import numpy as np
from sklearn.ensemble import ExtraTreesRegressor
from scipy.stats import rankdata
from prepare import MASS, model_predictions, target
from photo_rank_boost import score_batch

def shape(x):
    a,l,w,wide=x[:,:4].T
    return np.column_stack([x,l/wide,w/wide,a/(l*wide)])

def rank_scores(sx,src,hx):
    existing=score_batch(sx,src,hx)
    p,_,conditional,_=model_predictions(sx,src,hx)
    y=target(src); m=src[MASS].to_numpy(float)/1000
    mpa=ExtraTreesRegressor(n_estimators=80,min_samples_leaf=12,n_jobs=2,random_state=19)
    mpa.fit(shape(sx[y]),m[y]/sx[y,0])
    mass=mpa.predict(shape(hx))*hx[:,0]
    hybrid=existing["hybrid-area"]; sm=p*(conditional+mass)/2
    consensus=(rankdata(hybrid,method="average")+rankdata(sm,method="average"))/2
    return {"baseline":existing["baseline"],"hybrid":hybrid,"shape":sm,"consensus":consensus}
