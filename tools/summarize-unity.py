"""Summarize completed browser comparisons. Images in the contact sheet use public assets only."""
import argparse
import csv
import json
import statistics
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

def read(path):
    return json.loads(path.read_text(encoding="utf8"))

def table(records):
    return {row["id"]:row for row in records}

def summarize(args):
    index=read(Path("website/public/unity-index.json"))
    public=table(read(Path("website/public/unity-assets/index.json")))
    edit=table(read(args.edit/"report.json"))
    play=table(read(args.play/"report.json"))
    web=table(read(args.public/"report.json"))
    scenes=index["scenes"]; ids={s["id"] for s in scenes}
    for name,rows in [("edit",edit),("play",play),("public",web)]:
        if rows.keys()!=ids:
            raise ValueError(name+" does not cover the scene inventory")
        broken=[r["path"] for r in rows.values() if not r["drawn"] or r["errors"]]
        if broken:
            raise ValueError(name+" contains rendering failures: "+", ".join(broken))
    dest=Path("docs/verification");dest.mkdir(exist_ok=True)
    with (dest/"unity-studies.csv").open("w",newline="",encoding="utf-8-sig") as f:
        writer=csv.writer(f);writer.writerow(["Unity scene","GUID","Interactive local","Interactive public","Unity edit MAE","Unity edit SSIM","Unity Play frame 8 MAE","Unity Play frame 8 SSIM","Local-only asset references","Browser behaviors","Link"])
        for s in scenes:
            i=s["id"];writer.writerow([s["path"],i,"PASS","PASS",edit[i].get("mae",""),edit[i].get("ssim",""),play[i].get("mae",""),play[i].get("ssim",""),public[i]["withheld"]," | ".join(json.loads(edit[i].get("behaviors") or "[]")),"https://csdjk.github.io/GameDev-AI/unity/?lang=zh&case="+i])
    names=["FlowMap","Matcap","Anisotropy","DepthReconstructWorldCoordinates","UI-OldPhoto","TriplanarMapping","CalculateNormal","Matcap","Dissolve","FilmInterference"]
    chosen=[]
    for name in names:
        s=next((v for v in scenes if v["name"]==name and public[v["id"]]["reference"] and not public[v["id"]]["withheld"]),None)
        if s and s not in chosen:chosen.append(s)
        if len(chosen)==6:break
    width,height=240,135
    pic=Image.new("RGB",(width*4, (height+28)*((len(chosen)+1)//2)+32),"#202427");draw=ImageDraw.Draw(pic)
    try:font=ImageFont.truetype("segoeui.ttf",14)
    except OSError:font=ImageFont.load_default()
    for j,s in enumerate(chosen):
        i=s["id"];x=(j%2)*width*2;y=32+(j//2)*(height+28)
        if j<2:draw.text((x+8,5),"Unity",font=font,fill="white");draw.text((x+width+8,5),"Three.js",font=font,fill="white")
        original=Path("website/public/unity-assets")/public[i]["reference"];shot=args.public/"frames"/(i+".jpg")
        for k,path in enumerate([original,shot]):pic.paste(Image.open(path).convert("RGB").resize((width,height),Image.Resampling.LANCZOS),(x+k*width,y))
        draw.text((x+8,y+height+3),s["name"],font=font,fill="#e0e8de")
    pic.save(dest/"unity-studies.jpg",quality=90,optimize=True)
    for name,rows in [("edit",edit),("play",play)]:
        subset=[r for r in rows.values() if "mae" in r]
        print(name,len(subset),"reference pairs","median MAE",round(statistics.median(r["mae"] for r in subset),4),"median SSIM",round(statistics.median(r["ssim"] for r in subset),4))

if __name__=="__main__":
    ap=argparse.ArgumentParser(description=__doc__)
    for phase in ["edit","play","public"]:ap.add_argument("--"+phase,required=True,type=Path)
    summarize(ap.parse_args())
