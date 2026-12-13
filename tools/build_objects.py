#!/usr/bin/env python3
"""Builds data/objects.json, the object list used by the Planner tab.

Source: OpenNGC by Mattia Verga (CC-BY-SA 4.0, https://github.com/mattiaverga/OpenNGC): NGC and IC objects with
sizes, magnitudes, Messier and Caldwell numbers and common names, plus its addendum (Caldwell and Barnard extras).
The two files are downloaded once into tools/openngc/ (or copy NGC.csv and addendum.csv there yourself).

Optional extra catalogues (Sharpless, Barnard, ...): put CSV files in tools/extra/ with the columns
  id;name;type;ra_deg;dec_deg;mag;major_arcmin;minor_arcmin;constellation
(type is an OpenNGC code such as HII, DrkN, EmN, RfN, SNR, OCl, GCl, PN, G). They are merged in by position and id.

Run:  python3 tools/build_objects.py
"""
import csv, json, re, sys, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = Path(__file__).resolve().parent / "openngc"
BASE = "https://raw.githubusercontent.com/mattiaverga/OpenNGC/master/database_files/"
KEEP = {"G", "GPair", "GTrpl", "GGroup", "PN", "HII", "EmN", "Neb", "RfN", "DrkN", "SNR", "OCl", "GCl", "Cl+N", "*Ass"}
XID = re.compile(r"^(LBN|LDN|Sh2-|B|Mel|Cr|St|Abell|PK|vdB|Arp|Hickson|Tr|Col|Ru|Collinder|Melotte)\s?\d", re.I)


def hms(s):
    h, m, x = (float(v) for v in s.split(":")); return round((h + m / 60 + x / 3600) * 15, 4)


def dms(s):
    sign = -1 if s.strip().startswith("-") else 1
    d, m, x = (abs(float(v)) for v in s.replace("+", "").replace("-", "").split(":")); return round(sign * (d + m / 60 + x / 3600), 4)


def num(s):
    try: return float(s)
    except (TypeError, ValueError): return None


def fetch():
    SRC.mkdir(exist_ok=True)
    for f in ("NGC.csv", "addendum.csv"):
        if not (SRC / f).exists():
            print("downloading", f)
            urllib.request.urlretrieve(BASE + f, SRC / f)


def pretty(name):
    m = re.match(r"^(NGC|IC)0*(\d+)([A-Z]?)$", name)
    if m: return f"{m.group(1)} {m.group(2)}{m.group(3)}"
    m = re.match(r"^([A-Z]{1,3})0*(\d+)([A-Za-z]?)$", name)
    return f"{m.group(1)} {m.group(2)}{m.group(3)}" if m else name


def main():
    fetch()
    out, seen = [], set()
    for f in ("NGC.csv", "addendum.csv"):
        for r in csv.DictReader(open(SRC / f, encoding="utf-8"), delimiter=";"):
            t = r["Type"]
            if t not in KEEP or not r["RA"] or not r["Dec"]:
                continue
            name = r["Name"]; ident = r["Identifiers"] or ""
            mnum = int(r["M"]) if (r["M"] or "").strip().isdigit() else None
            cm = re.search(r"(?:^|,)C (\d+)", ident)
            cnum = int(cm.group(1)) if cm else (int(name[1:]) if re.fullmatch(r"C\d+", name) else None)
            mag = num(r["V-Mag"]) if num(r["V-Mag"]) is not None else num(r["B-Mag"])
            maj, mnr = num(r["MajAx"]), num(r["MinAx"])
            common = (r["Common names"] or "").split(",")[0].strip()
            # Keep what an imager can use: all nebulae, clusters and named objects; galaxies only if reasonably bright or big.
            if t in ("G", "GPair", "GTrpl", "GGroup") and not (mnum or cnum or common) and not ((mag is not None and mag <= 14.5) or (maj or 0) >= 2.5):
                continue
            xids = ";".join(i.strip() for i in ident.split(",") if XID.match(i.strip()))[:60]
            key = (name if f == "NGC.csv" else None)
            rec = [pretty(name), common, t, hms(r["RA"]), dms(r["Dec"]), mag, maj, mnr, num(r["PosAng"]), mnum, cnum, r["Const"], xids]
            if any(abs(o[3] - rec[3]) < 0.01 and abs(o[4] - rec[4]) < 0.01 for o in out if o[2] == t and o[0][0] == rec[0][0]) and f != "NGC.csv":
                continue
            out.append(rec)
    extra = Path(__file__).resolve().parent / "extra"
    if extra.exists():
        for f in sorted(extra.glob("*.csv")):
            n = 0
            for r in csv.DictReader(open(f, encoding="utf-8"), delimiter=";"):
                ra, dec = num(r["ra_deg"]), num(r["dec_deg"])
                if ra is None or dec is None: continue
                dup = next((o for o in out if abs(o[3] - ra) < 0.12 and abs(o[4] - dec) < 0.12 and o[2] not in ("G",)), None)
                if dup is not None and (dup[2] == r["type"] or (dup[1] and r["name"] in (dup[1], ""))):
                    dup[12] = ";".join(filter(None, [dup[12], r["id"]]))[:80]; continue
                out.append([r["id"], r.get("name", ""), r["type"], round(ra, 4), round(dec, 4), num(r.get("mag")), num(r.get("major_arcmin")), num(r.get("minor_arcmin")), None, None, None, r.get("constellation", ""), ""]); n += 1
            print(f"  {f.name}: {n} objects added")
    out.sort(key=lambda o: (o[3], o[4]))
    (ROOT / "data").mkdir(exist_ok=True)
    (ROOT / "data" / "objects.json").write_text(json.dumps({"v": 1, "o": out}, separators=(",", ":")))
    print(f"{len(out)} objects written to data/objects.json ({(ROOT / 'data' / 'objects.json').stat().st_size // 1024} KB)")
    import collections
    print(collections.Counter(o[2] for o in out).most_common())
    print("with size:", sum(1 for o in out if o[6]), " Messier:", sum(1 for o in out if o[9]), " Caldwell:", sum(1 for o in out if o[10]))


if __name__ == "__main__":
    main()
