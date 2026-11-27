"""Create the standalone judge demo using only Python's standard library."""
from pathlib import Path
from hashlib import sha256
from base64 import b64encode
import json
import math
import re

root = Path(__file__).resolve().parent
def read(name):
    return (root / "web" / name).read_text(encoding="utf-8")
html = read("shell.html").replace("Matched photo pilot", "Guided sorting demo").replace(
    "SCREEN PILOT / NO DATA TRANSMITTED", "GUIDED DEMO / OFFLINE")
def benchmark(name):
    return json.loads((root / "benchmark" / name).read_text(encoding="utf-8"))


def require_close(a, b, context):
    if not math.isfinite(a) or not math.isfinite(b) or not math.isclose(a, b, abs_tol=1e-8, rel_tol=0):
        raise ValueError(f"Replay data inconsistent: {context}")


def paid_attempt_display(context):
    data=benchmark("paid-attempt-blindness-display.json")
    if (set(data)!={"scope","exact_replay_receipt_sha256","lots"}
        or data["scope"]!="Known archived lots, frozen attempted slots, same unidentified fragment IDs, no backfill; not operator data."
        or not re.fullmatch(r"[a-f0-9]{64}",data["exact_replay_receipt_sha256"])
        or set(data["lots"])!=set(context)):
        raise ValueError("Replay data inconsistent: paid-attempt source")
    result={}
    for name,(slots,baseline,challenger) in context.items():
        row=data["lots"][name]
        if set(row)!={"slots","baseline","challenger","bounds"} or row["slots"]!=slots or len(row["bounds"])!=2:
            raise ValueError("Replay data inconsistent: paid attempts or roster")
        require_close(row["baseline"],baseline,"paid-attempt clean baseline")
        require_close(row["challenger"],challenger,"paid-attempt clean challenger")
        last=100*(1-challenger/baseline)
        n1=0
        result[name]=[]
        for i,(b,c,p,n) in enumerate(row["bounds"]):
            if (not all(type(x) in (float,int) and math.isfinite(x) for x in (b,c,p))
                 or b<baseline or c<challenger or b<=0 or p>last
                 or type(n)!=int or n<2 or n>10**6
                 or (i==1 and n!=n1+(n1-1)*(n1-2)//2)):
                raise ValueError("Replay data inconsistent: paid-attempt bound")
            require_close(100*(1-c/b),p,"paid-attempt adverse ratio")
            last=p
            if i==0:n1=n
            result[name].append({"left":c,"baselineLeft":b,"gain":p})
    if sha256((root/"benchmark/paid-attempt-blindness-display.json").read_bytes()).hexdigest()!="c6ad877b230dfe67f1584ac6eef374555e846bdebc61469435443a347e537592":
        raise ValueError("Replay data inconsistent: paid-attempt displayed evidence checksum")
    return result


def replay_display():
    original = {v["testLot"]: v for v in benchmark("results.json")["results"]}
    hybrid = benchmark("hybrid-replay.json")
    ensemble = benchmark("robust-ensemble-results.json")
    audit = benchmark("audit-frozen-mass-results.json")
    captures = benchmark("capture-omission-display.json")
    bounds = benchmark("measurement-uncertainty-display.json")
    glare = benchmark("local-glare-display.json")
    partitions = benchmark("tray-boundary-display.json")
    if (partitions.get("scope")!="Synthetic sub-tray partition of known archives, same total picks; no physically independent trays or measured sorting trial."
        or set(partitions["lots"])!={"appliance","phone"}):
        raise ValueError("Replay data inconsistent: batch splits")
    if (glare["scope"]!="Synthetic local glare applied to known archive photos; fixed original benchmark and inspection counts; no new field evidence."
        or not re.fullmatch(r"[a-f0-9]{64}",glare["source_summary_sha256"])
        or set(glare["lots"])!={"appliance","phone"}):
        raise ValueError("Replay data inconsistent: local glare provenance")
    if (bounds["scope"]!="Hypothetical measurement and label sensitivity on the same known archive; rank and inspection budgets fixed."
        or bounds["assumed_error_grams_per_fragment"]!=.0005
        or not all(re.fullmatch(r"[a-f0-9]{64}",bounds[q]) for q in ("mass_summary_sha256","label_summary_sha256"))):
        raise ValueError("Replay data inconsistent: measurement sensitivity scope")
    if (captures["scope"]!="Known-lot replay only; omission before ranking, pre-omission grams denominator and fixed budgets."
        or not re.fullmatch(r"[a-f0-9]{64}",captures["source_summary_sha256"])):
        raise ValueError("Replay data inconsistent: missing-photo provenance")
    if audit["scope"] != "Independent arithmetic on same replay, not independent evidence":
        raise ValueError("Unexpected audit evidence scope")
    if ensemble["scope"] != "Known lots, not independent validation":
        raise ValueError("Unexpected replay evidence scope")
    names = {"appliance": "Appliance fragments", "phone": "Phone fragments"}
    method = "blend-all-four"
    lots = []
    for lot, name in names.items():
        origin = original[lot]
        budget = origin["inspection"]["0.2"]
        if budget["slots"] != round(0.2 * origin["n"]):
            raise ValueError(f"Replay data inconsistent: {lot} shortlist")
        base = hybrid["results"][lot]["baseline"]
        old = hybrid["results"][lot]["hybrid-area"]
        paired = ensemble["lots"][lot]["baseline"]
        new = ensemble["lots"][lot][method]
        before = base["residual_g"]
        require_close(before, budget["residualTargetGrams"]["probabilityEstimatedTargetMass"], f"{lot} baseline to original")
        require_close(before, paired["left_g"], f"{lot} baseline across replays")
        require_close(base["non_target_inspected_g"], paired["inspected_non_target_g"], f"{lot} non-target baseline")
        if not all(isinstance(v, (int, float)) and math.isfinite(v) and v >= 0 for v in (
                before, old["residual_g"], new["left_g"], base["non_target_inspected_g"],
                old["non_target_inspected_g"], new["inspected_non_target_g"],
                new["largest_new_pick_g"], new["backfill_target_g"])):
            raise ValueError(f"Replay data inconsistent: {lot} mass")
        if before <= 0:
            raise ValueError(f"Replay data inconsistent: {lot} zero baseline")
        gain = lambda remaining: 100 * (1 - remaining / before)
        require_close(gain(new["left_g"]), new["loss_reduction_pct"], f"{lot} four-head gain")
        require_close(gain(new["left_g"] + new["largest_new_pick_g"] - new["backfill_target_g"]),
                      new["missed_with_backfill_pct"], f"{lot} one-miss with backfill gain")
        verified = audit["lots"][lot]
        if verified["slots"] != budget["slots"]:
            raise ValueError(f"Replay data inconsistent: {lot} audited shortlist")
        m = {key: float(value) for key, value in verified["metrics"].items()}
        for key, actual in (
                ("baseline_left_g", before), ("four-head_left_g", new["left_g"]),
                ("four-head_non_target_g", new["inspected_non_target_g"]),
                ("one_miss_left_g", new["left_g"] + new["largest_new_pick_g"] - new["backfill_target_g"]),
                ("one_miss_pct", new["missed_with_backfill_pct"]),
                ("two_miss_pct", new["two_miss_with_backfill_pct"])):
            require_close(m[key], actual, f"{lot} exact audit {key}")
        require_close(gain(m["two_miss_left_g"]), m["two_miss_pct"], f"{lot} audited two-miss gain")
        if not (0 <= m["four-head_left_g"] <= m["one_miss_left_g"] <= m["two_miss_left_g"]):
            raise ValueError(f"Replay data inconsistent: {lot} audited misses")
        missing=captures["lots"][lot]
        clean,loss=missing["clean"],missing["stress"]
        if missing["omitted"]!=round(origin["n"]*.01) or any(r["k"]!=budget["slots"] for r in (clean,loss)):
            raise ValueError(f"Replay data inconsistent: {lot} missing-photo budget")
        require_close(clean["base_left_g"],before,f"{lot} missing-photo source baseline")
        require_close(clean["challenger_left_g"],new["left_g"],f"{lot} missing-photo clean response")
        if not all(type(r) in (int,float) and math.isfinite(r) and r>0 for r in (loss["base_left_g"],loss["challenger_left_g"])):
            raise ValueError(f"Replay data inconsistent: {lot} missing-photo grams")
        require_close(100*(1-loss["challenger_left_g"]/loss["base_left_g"]),loss["pct"],f"{lot} missing-photo gain")
        u=bounds["lots"][lot]
        require_close(u["point_two_miss_pct"],m["two_miss_pct"],f"{lot} measurement sensitivity anchor")
        if (type(u["label_scan_rows"]) is not int or type(u["one_flip_cases_failing_gate"]) is not int
            or u["label_scan_rows"]!=origin["n"] or not 0<=u["one_flip_cases_failing_gate"]<=origin["n"]
            or not math.isfinite(u["lower_two_miss_pct"]) or u["lower_two_miss_pct"]>u["point_two_miss_pct"]+1e-9):
            raise ValueError(f"Replay data inconsistent: {lot} measurement sensitivity")
        optical=glare["lots"][lot]
        if optical["rows"]!=origin["n"] or optical["picks"]!=budget["slots"] or set(optical["conditions"])!={"glare_small","glare_broad"}:
            raise ValueError(f"Replay data inconsistent: {lot} glare roster")
        require_close(optical["clean_pct"],m["two_miss_pct"],f"{lot} glare clean anchor")
        require_close(optical["baseline_left_g"],before,f"{lot} glare untouched baseline")
        for vision,r in optical["conditions"].items():
            if (type(r["invalid"]) is not int or r["invalid"]!=0 or not 0<=r["two_miss_left_g"]):
                raise ValueError(f"Replay data inconsistent: {lot} glare fallback")
            require_close(gain(r["two_miss_left_g"]),r["two_miss_pct"],f"{lot} glare {vision} exact grams")
        partition=partitions["lots"][lot]
        require_close(partition["whole_lot_two_miss_pct"],m["two_miss_pct"],f"{lot} batch split whole-lot anchor")
        planned={f"{mode}/{size}/{seed}" for mode in ("random","archive-id","piece-area") for size in (45,75,150,300)
                 for seed in ((19,119,719) if mode=="random" else (19,))}
        rows=partition["trials"]
        if (len(rows)!=len(planned) or {r["name"] for r in rows}!=planned
            or not re.fullmatch(r"[a-f0-9]{64}",partition["source_summary_sha256"])):
            raise ValueError(f"Replay data inconsistent: {lot} batch split design")
        batch_values=[]
        exact_values=[]
        has_exact="source_exact_stress_summary_sha256" in partition
        if has_exact and not re.fullmatch(r"[a-f0-9]{64}",partition["source_exact_stress_summary_sha256"]):
            raise ValueError(f"Replay data inconsistent: {lot} exact batch split digest")
        for r in rows:
            if (r["rows"]!=origin["n"] or r["picks"]!=budget["slots"] or not 1<r["trays"]<=origin["n"]//40
                or not all(type(r.get(v)) in (int,float) and math.isfinite(r[v]) for v in (
                    "comparator_left_g","nominal_left_g","two_miss_pct","other_excess_g"))
                or not 0<=r["nominal_left_g"] or not 0<r["comparator_left_g"] or r["two_miss_pct"]>100):
                raise ValueError(f"Replay data inconsistent: {lot} batch split result")
            batch_values.append(r["two_miss_pct"])
            if has_exact:
                ex=r.get("exact_worst_up_to_two_pct")
                if type(ex) not in (int,float) or not math.isfinite(ex) or ex>r["two_miss_pct"]+1e-8:
                    raise ValueError(f"Replay data inconsistent: {lot} exact batch split bound")
                exact_values.append(ex)
            elif "exact_worst_up_to_two_pct" in r:
                raise ValueError(f"Replay data inconsistent: {lot} missing exact split provenance")
        lots.append({"name": name, "n": origin["n"], "slots": budget["slots"], "before": before,
                     "hybridLeft": old["residual_g"], "ensembleLeft": new["left_g"],
                     "otherBefore": base["non_target_inspected_g"], "hybridOther": old["non_target_inspected_g"],
                     "ensembleOther": new["inspected_non_target_g"], "ensembleGain": new["loss_reduction_pct"],
                     "oneMiss": new["missed_with_backfill_pct"], "twoMiss": new["two_miss_with_backfill_pct"],
                     "oneMissLeft": m["one_miss_left_g"], "twoMissLeft": m["two_miss_left_g"],
                     "largestAddition": new["largest_new_pick_g"], "backfillTarget": new["backfill_target_g"],"uncertainty":u,
                     "localGlare":optical["conditions"],
                      "localBatch":{"variants":len(batch_values),"worst":min(batch_values),"best":max(batch_values),
                                    "exactWorst":min(exact_values) if has_exact else None,
                                    "exactBest":max(exact_values) if has_exact else None},
                     "missingCapture":{"omitted":missing["omitted"],"baseLeft":loss["base_left_g"],
                                       "challengerLeft":loss["challenger_left_g"],"gain":loss["pct"]}})
    base_total = sum(lot["before"] for lot in lots)
    hybrid_gain = hybrid["pooled_reduction_percent"]
    ensemble_gain = ensemble["pooled_loss_reduction_pct"][method]
    require_close(100 * (1 - sum(lot["hybridLeft"] for lot in lots) / base_total), hybrid_gain, "hybrid pooled gain")
    require_close(100 * (1 - sum(lot["ensembleLeft"] for lot in lots) / base_total), ensemble_gain, "four-head pooled gain")
    require_close(float(audit["exact_pooled_left_reduction_pct"]), ensemble_gain, "audited pooled gain")
    pooled_ensemble=sum(lot["ensembleLeft"] for lot in lots)
    paid=paid_attempt_display({**{key:(lot["slots"],lot["before"],lot["ensembleLeft"]) for key,lot in zip(names,lots)},
                               "pooled":(sum(lot["slots"] for lot in lots),base_total,pooled_ensemble)})
    # The old audit removes its largest addition without backfill, unlike the new stress rows.
    swap = hybrid["results"]["phone"]["swap_audit"]
    return {"lots": lots, "paidAttemptBlindness":paid, "uncertaintyGrams":bounds["assumed_error_grams_per_fragment"],"pooledBaselineLeft": base_total, "pooledSlots": sum(lot["slots"] for lot in lots),
            "pooledEnsembleLeft": sum(lot["ensembleLeft"] for lot in lots), "hybridGain": hybrid_gain, "ensembleGain": ensemble_gain,
            "hybridLargestPhonePiece": swap["largest_new_target_g"],
            "hybridPhoneWithoutLargest": swap["gain_percent_excluding_largest_new_target"]}


def field_example_js():
    fixtures=benchmark("field-generated-examples.json")
    tags={"aligned":(True,True),"below-threshold":(False,True),"wrong-order":(False,False)}
    if set(fixtures)!=set(tags):raise ValueError("Generated method examples roster mismatch")
    reports={}
    for tag,data in fixtures.items():
        if set(data)!={"scope","report_sha256","report_ascii"} or data["scope"]!="synthetic":
            raise ValueError("Invalid generated method example")
        raw=data["report_ascii"].encode("ascii")
        if sha256(raw).hexdigest()!=data["report_sha256"] or len(raw)>32768:
            raise ValueError("Generated method example hash mismatch")
        body=json.loads(raw)
        if (body["schema"]!="secondpass-ordered-scale-review-v2" or body["scale_arithmetic"]!="pooled-signed-residuals-v2"
            or body["declared_purpose"]!="rehearsal" or body["bound_basis_as_declared"]!="rehearsal_assumption"
            or body["field_diversion_verified"] is not False or
            type(body["strict_20_pct_supported_as_arithmetic_only"]) is not bool or
            (body["strict_20_pct_supported_as_arithmetic_only"],body["adjusted_scale_case"] is not None)!=tags[tag]):
            raise ValueError("Generated method example diverges from intended outcome")
        reports[tag]=body
    return ("globalThis.SecondPassFieldGeneratedExamples = "+json.dumps(reports,allow_nan=False)+";\n"+
            "globalThis.SecondPassFieldPracticeProofs = "+json.dumps(fixtures,allow_nan=False)+";\n")


replay_js = "window.SecondPassReplayComparison = " + json.dumps(replay_display(), allow_nan=False) + ";"
blocks = {"STYLES": "\n".join(read(i) for i in ("style.css", "study.css", "guide.css", "audit.css", "touch.css")),
          "CORE": read("core.js"), "PROTOCOL": read("protocol.js"),
          "DATA": read("demo-data.js") + "\n" + read("practice-data.js") + "\n" + replay_js, "APP": read("study.js"), "AUDIT": read("audit-math.js") + "\n" + read("audit.js"), "CAPTURE":read("capture-review.js"),
          "WEIGHING":read("measured-review.js"),"COHORT":read("cohort-review.js"),"REPEAT_PHOTO":read("repeat-photo-review.js"),"FIELD_CHECK":field_example_js()+read("field-check-review.js")}
for name, contents in blocks.items():
    placeholder = f"<!-- {name} -->"
    if html.count(placeholder) != 1 or (name != "STYLES" and "</script" in contents.lower()):
        raise ValueError(f"Unexpected source block: {name}")
    html = html.replace(placeholder, contents)
# Keep the page useful offline even on static hosts without custom headers.
# Pin the exact builder-inlined scripts. Only data/blob image sources and
# inline styles are used. Browser downloads are still explicit user actions.
inline_scripts = re.findall(r"<script>([\s\S]*?)</script>", html)
if len(inline_scripts) != 10:
    raise ValueError("Unexpected inline script roster for the offline page")
pins = ["'sha256-" + b64encode(sha256(code.encode("utf-8")).digest()).decode("ascii") + "'" for code in inline_scripts]
policy = ("default-src 'none'; script-src " + " ".join(pins) +
          "; style-src 'unsafe-inline'; img-src data: blob:; connect-src 'none';"
          " object-src 'none'; base-uri 'none'; form-action 'none'; frame-src 'none'; worker-src 'none'")
front = '<head>\n<meta charset="utf-8">'
if html.count(front) != 1:
    raise ValueError("Unexpected document head for the offline script policy")
html = html.replace(front, front + '\n<meta http-equiv="Content-Security-Policy" content="' + policy + '">', 1)
out = root / "site" / "index.html"
out.parent.mkdir(exist_ok=True)
# Explicit bytes keep the offline page identical when native line endings differ.
out.write_bytes(html.encode("utf-8"))
