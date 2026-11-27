"""Reproduce the printed SecondPass four-head claim from the public WPCB archive."""
import argparse, csv,hashlib,io,json,os,zipfile,zlib
from decimal import Decimal
from pathlib import Path
import numpy as np
from scipy.stats import rankdata
from cutoff_rerank import order
from paid_attempt_replay import as_row, summarize as paid_summary
from prepare import ROOT,LOTS,INDEX,LABEL,MASS,features,read_records,verify_archive
from rank_consensus import rank_scores
from robust_ensemble import fit_heads
from robust_objectives import endpoints,get_folds,rerank_weighted
from wide_residual import values

def input_csv(z,lot):
    _,folder,prefix,_=LOTS[lot];return z.read(f"WPCB_Database/{folder}/{prefix}_Granulometric_Data.csv")

def checked_inputs(z, reference):
    raw = {lot: input_csv(z, lot) for lot in LOTS}
    for lot, blob in raw.items():
        digest = hashlib.sha256(blob).hexdigest()
        if digest != reference["lots"][lot]["truth_csv_sha256"]:
            raise ValueError(f"{lot}: published measurement CSV checksum does not match; no training was started")
    return raw


def gram_eval(ids,b,c,k,csv_bytes):
    pure={int(x[INDEX]):(x[LABEL].strip()=="M",Decimal(x[MASS])/1000)
          for x in csv.DictReader(io.StringIO(csv_bytes.decode("utf-8-sig")),skipinitialspace=True)}
    baseline=[int(ids[i]) for i in b];challenger=[int(ids[i]) for i in c]
    if not (set(baseline)==set(challenger)==set(pure) and len(baseline)==len(challenger)==len(pure)):
        raise ValueError("ranked IDs do not match the unique source measurement IDs")
    if not 0 < k <= len(pure)-2:
        raise ValueError("inspection budget leaves no room for the declared two-miss backfill")
    init=set(baseline[:k]);new=set(challenger[:k])
    truth=sum(m for ok,m in pure.values() if ok)
    score=lambda pick:sum(pure[x][1] for x in pick if pure[x][0])
    lost=sorted((pure[x][1] for x in new-init if pure[x][0]),reverse=True)
    if len(lost) < 2:
        raise ValueError("shortlist contains fewer than two additional target picks")
    recover=score(new);base=truth-score(init);current=truth-recover
    val=[current+sum(lost[:j])-score(challenger[k:k+j]) for j in (1,2)]
    def sha(ls):return hashlib.sha256(json.dumps(ls,separators=(",",":")).encode()).hexdigest()
    pct=lambda h:100*(1-h/base)
    return {"slots":k,"truth_csv_sha256":hashlib.sha256(csv_bytes).hexdigest(),
            "baseline_pick_id_sha256":sha(baseline[:k]),"four_head_pick_id_sha256":sha(challenger[:k]),
            "metrics":{p.replace("four_head", "four-head"):str(v) for p,v in dict(baseline_left_g=base,four_head_left_g=current,
                 one_miss_left_g=val[0],two_miss_left_g=val[1],
                 four_head_non_target_g=sum(pure[x][1] for x in new if not pure[x][0]),
                 nominal_pct=pct(current),one_miss_pct=pct(val[0]),two_miss_pct=pct(val[1])).items()}}

def run(archive,sparse,paid_attempts=False):
    ref=json.loads((ROOT/"audit-frozen-mass-results.json").read_text())
    with (zipfile.ZipFile(archive) if sparse else verify_archive(archive)) as z:
        truth=checked_inputs(z, ref)
        data={k:read_records(k,z,None)[0] for k in LOTS}
        X={}
        for lot in LOTS:
            X[lot]=features(lot,data[lot],z,False)
            if X[lot].shape!=(len(data[lot]),76) or not np.isfinite(X[lot]).all():
                raise ValueError(f"{lot}: wrong image feature shape or non-finite values")
            print("FEATURES",lot,len(data[lot]),flush=True)
    cards={}
    paid_rows={}
    for lot,held in data.items():
        src,=set(data)-{lot};s,h=X[src],X[lot]
        comp=rank_scores(s,data[src],h);inc=order(comp["consensus"])
        models=fit_heads(list(get_folds(s,data[src])),values(h,comp))
        lo,hi=endpoints(len(inc),"expanded");pool=inc[lo:hi]
        strength=np.zeros(len(inc));strength[pool]=np.mean([rankdata(v[pool])/len(pool) for v in models.values()],axis=0)
        ids=held[INDEX].to_numpy(int)
        baseline=order(comp["baseline"])
        contender=rerank_weighted(inc,strength,"expanded")
        slots=round(.2*len(held))
        cards[lot]=gram_eval(ids,baseline,contender,slots,truth[lot])
        if cards[lot] != ref["lots"][lot]:
            expected = ref["lots"][lot]
            delta = {key: {"expected": expected.get(key), "actual": cards[lot].get(key)}
                     for key in sorted(set(expected) | set(cards[lot])) if expected.get(key) != cards[lot].get(key)}
            raise ValueError(f"{lot} replay does not match the sealed benchmark: {delta}")
        if paid_attempts:
            bs,cs=set(ids[baseline[:slots]]),set(ids[contender[:slots]])
            rows=[]
            for row in csv.DictReader(io.StringIO(truth[lot].decode("utf-8-sig")),skipinitialspace=True):
                if row[LABEL].strip()!="M": continue
                identity=int(row[INDEX])
                rows.append(as_row(lot,identity,Decimal(row[MASS])/1000,identity in bs,identity in cs))
            paid_rows[lot]=rows
        print("VERIFIED",lot,cards[lot]["slots"],cards[lot]["metrics"],flush=True)
    b=sum(Decimal(v["metrics"]["baseline_left_g"]) for v in cards.values())
    c=sum(Decimal(v["metrics"]["four-head_left_g"]) for v in cards.values())
    pooled=str(100*(1-c/b))
    if pooled != ref["exact_pooled_left_reduction_pct"]:
        raise ValueError("pooled measured-mass reduction differs from the sealed benchmark")
    receipt={"scope":ref["scope"],"lots":cards,"exact_pooled_left_reduction_pct":pooled}
    if paid_attempts:
        computed={lot:paid_summary(rows,cards[lot]["slots"]) for lot,rows in paid_rows.items()}
        computed["pooled"]=paid_summary([r for rows in paid_rows.values() for r in rows],
                                       sum(v["slots"] for v in cards.values()))
        fixed=json.loads((ROOT/"paid-attempt-blindness-display.json").read_text())
        if computed!=fixed["lots"]:
            raise ValueError("fixed paid-attempt scores differ from the archive reproduction")
        receipt["paid_attempt_stress"]=computed
    return receipt

if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--archive",required=True,type=Path)
    p.add_argument("--sparse-archive",action="store_true",help="Allow official byte-range copy; verify each read by ZIP CRC instead of whole-file checksum.")
    p.add_argument("--paid-attempt-stress",action="store_true",help="Also verify the same unidentified IDs without free backfill.")
    p.add_argument("--output",required=True,type=Path)
    args=p.parse_args()
    if args.output.exists():p.error("choose a new output path")
    if tuple(os.environ.get(k) for k in ("OPENBLAS_NUM_THREADS","OMP_NUM_THREADS"))!=("2","2"):
        p.error("set OPENBLAS_NUM_THREADS=2 and OMP_NUM_THREADS=2")
    try:
        receipt=run(args.archive,args.sparse_archive,args.paid_attempt_stress)
        with args.output.open("x") as f:
            json.dump(receipt,f,indent=2)
            f.write("\n")
    except zlib.error:
        p.exit(2, "SecondPass replay stopped: a compressed source entry is unreadable. "
                  "Re-fetch the published ZIP or its official byte ranges and retry.\n")
    except (KeyError, OSError, ValueError, zipfile.BadZipFile) as exc:
        p.exit(2, f"SecondPass replay stopped: {exc}\n")
