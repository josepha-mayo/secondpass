"""Reproduce every displayed photo and visual label from the source archive locally."""
import argparse, base64, csv, hashlib, io, json, math, re, zipfile
from decimal import Decimal
from pathlib import Path
from PIL import Image

LOTS={"appliance":("PCB from small appliances","PCB"),"phone":("Smartphones","Smartphone")}
OPENING=[("appliance-1084","PCB"),("appliance-1186","M"),("appliance-288","P")]
PRACTICE={"appliance-623":"P","appliance-326":"PCB","appliance-1574":"M"}
H=lambda x:hashlib.sha256(x).hexdigest()
B64="data:image/jpeg;base64,"
M=1e-9

def grab(text,key):
    marker=f"window.{key} = "
    if text.count(marker)!=1:raise ValueError(f"unexpected public JS field {key}")
    tail=text.split(marker,1)[1]
    content,n=json.JSONDecoder().raw_decode(tail)
    if tail[n]!=';':raise ValueError(f"invalid terminator for {key}")
    return content

def records(z,lot,expected):
    folder,prefix=LOTS[lot]
    raw=z.read(f"WPCB_Database/{folder}/{prefix}_Granulometric_Data.csv")
    if H(raw)!=expected:
        raise ValueError(f"{lot}: source CSV does not match sealed replay")
    thing={}
    for row in csv.DictReader(io.StringIO(raw.decode("utf-8-sig")),skipinitialspace=True):
        idx=int(row["Index"])
        if idx in thing:raise ValueError("duplicate original fragment ID")
        thing[idx]=row
    return thing

def verify(root,archive):
    main=(root/"web/demo-data.js").read_text(encoding="utf-8")
    pr=(root/"web/practice-data.js").read_text(encoding="utf-8")
    opening=grab(main,"SecondPassDemoExamples")
    timed=grab(main,"SecondPassDemoLot")["trays"]
    practice=grab(pr,"SecondPassPhotoPractice")
    if len(opening)!=3 or len(timed)!=3 or len(practice)!=3:raise ValueError("unexpected tray structure")
    heading=[("opening",name,target,row) for (name,target),row in zip(OPENING,opening)]
    cards=[("practice",row["id"],PRACTICE[row["id"]],row) for row in practice]
    tests=[]
    for t in timed:
        if len(t["pieces"])!=15 or sum(r["target"] for r in t["pieces"])!=3:
            raise ValueError("wrong guided trial size or target count")
        tests += [(f"tray-{t['id']}",r["id"],None,r) for r in t["pieces"]]
    allp=heading+cards+tests
    if len(allp)!=51 or len({x[1] for x in allp})!=51:
        raise ValueError("all 51 public sources must be distinct")
    ref=json.loads((root/"benchmark/audit-frozen-mass-results.json").read_text(encoding="utf-8"))["lots"]
    with zipfile.ZipFile(archive) as z:
        data={lot:records(z,lot,ref[lot]["truth_csv_sha256"]) for lot in LOTS}
        verified=[]
        for scope,name,target,shown in allp:
            lot,i=name.split("-");i=int(i)
            row=data[lot][i]
            visual=row["Type"].strip()
            if shown["target"] is not (visual=="M") or (target is not None and target!=visual):
                raise ValueError(f"{scope} {name}: source label does not match displayed class")
            if not shown["photo"].startswith(B64):
                raise ValueError(f"{name}: expected inline JPEG")
            encoded=base64.b64decode(shown["photo"][len(B64):],validate=True)
            folder,prefix=LOTS[lot]
            imgbytes=z.read(f"WPCB_Database/{folder}/{prefix}_RawPictures/{i}.png")
            out=io.BytesIO()
            with Image.open(io.BytesIO(imgbytes)) as im:
                width=im.width*float(row["Pixel scale (mm/px)"])
                quality=88 if scope=="practice" else 84
                if scope!="practice":
                    im.thumbnail((160,160))
                im.convert("RGB").save(out,format="JPEG",quality=quality,optimize=True)
            if encoded!=out.getvalue():
                raise ValueError(f"{scope} {name}: JPEG bytes do not recreate from original")
            if "photoWidthMm" in shown and not math.isclose(width,shown["photoWidthMm"],abs_tol=.0005+M,rel_tol=0):
                raise ValueError(f"{name}: displayed image width is not source calibrated")
            if "mass" in shown and Decimal(str(shown["mass"]))!=Decimal(row["Mass"])/1000:
                raise ValueError(f"{name}: displayed mass is not source measurement")
            if "area" in shown and not math.isclose(float(row["Area (mm2)"]),shown["area"],abs_tol=M,rel_tol=0):
                raise ValueError(f"{name}: stored geometry area differs")
            verified.append({"scope":scope,"id":name,"visual_class":visual,"reencoded_sha256":H(encoded)})
    compiled=(root/"site/index.html").read_text(encoding="utf-8")
    for js in (main,pr):
        if js not in compiled:raise ValueError("compiled demo has different payload bytes")
    return {"scope":"Known public source photo lineage only; not externally validated taxonomy, real operator judgments or factory performance.","audited":len(verified),
            "same_browser_html_sha256":H(compiled.encode()),"sources":verified}

if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__);p.add_argument("root",type=Path);p.add_argument("archive",type=Path)
    args=p.parse_args();print(json.dumps(verify(args.root,args.archive),indent=2))
