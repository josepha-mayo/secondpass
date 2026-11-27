"""Exact optional stress: fixed attempts, common blind target IDs, no free backfill."""
from fractions import Fraction
from itertools import combinations

def as_row(name, identity, mass, baseline, contender):
    target_units=int(mass*10000)
    if target_units != mass*10000 or target_units<0:
        raise ValueError("target weight is not on the archived 0.0001-g grid")
    return (name+"/"+str(identity), target_units, bool(baseline), bool(contender))

def summarize(rows, count):
    b=sum(w for _,w,x,y in rows if not x)
    c=sum(w for _,w,x,y in rows if not y)
    if b<=0 or c<0:raise ValueError("invalid baseline or contender")
    active=[(key,w*int(x),w*int(y)) for key,w,x,y in rows if w and (x or y)]
    result={'slots':count,'baseline':b/10000,'challenger':c/10000,'bounds':[]}
    for cap in (1,2):
        best_b,best_c=b,c
        cases=1
        for k in range(1,cap+1):
            for selection in combinations(active,k):
                tb=b+sum(q[1] for q in selection)
                tc=c+sum(q[2] for q in selection)
                if tc*best_b>best_c*tb:
                    best_b,best_c=tb,tc
                cases+=1
        result['bounds'].append([best_b/10000,best_c/10000,float(Fraction(100*(best_b-best_c),best_b)),cases])
    return result
