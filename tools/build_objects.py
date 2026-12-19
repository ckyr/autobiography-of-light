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
import csv, gzip, json, math, re, sys, urllib.request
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


# ---- Sharpless (Sh 2) catalogue, VizieR VII/20 (Sharpless 1959, ApJS 4, 257): tools/extra_data/
B1950 = [[0.9999256794956877, -0.0111814832204662, -0.0048590038153592], [0.0111814832391717, 0.9999374848933135, -0.0000271625947142], [0.0048590037723143, -0.0000271702937440, 0.9999881946023742]]
SH_TYPES = {"HII", "EmN", "Neb", "RfN", "SNR", "Cl+N"}   # existing objects a Sharpless region can be the same thing as


def b1950_to_j2000(ra, de):
    a, d = math.radians(ra), math.radians(de)
    v = [math.cos(d) * math.cos(a), math.cos(d) * math.sin(a), math.sin(d)]
    w = [sum(B1950[i][j] * v[j] for j in range(3)) for i in range(3)]
    return math.degrees(math.atan2(w[1], w[0])) % 360, math.degrees(math.asin(w[2]))


CONST_ABBR = {k.replace("_", " "): v for k, v in (x.split() for x in "Andromeda And;Antlia Ant;Apus Aps;Aquarius Aqr;Aquila Aql;Ara Ara;Aries Ari;Auriga Aur;Bootes Boo;Caelum Cae;Camelopardalis Cam;Cancer Cnc;Canes_Venatici CVn;Canis_Major CMa;Canis_Minor CMi;Capricornus Cap;Carina Car;Cassiopeia Cas;Centaurus Cen;Cepheus Cep;Cetus Cet;Chamaeleon Cha;Circinus Cir;Columba Col;Coma_Berenices Com;Corona_Australis CrA;Corona_Borealis CrB;Corvus Crv;Crater Crt;Crux Cru;Cygnus Cyg;Delphinus Del;Dorado Dor;Draco Dra;Equuleus Equ;Eridanus Eri;Fornax For;Gemini Gem;Grus Gru;Hercules Her;Horologium Hor;Hydra Hya;Hydrus Hyi;Indus Ind;Lacerta Lac;Leo Leo;Leo_Minor LMi;Lepus Lep;Libra Lib;Lupus Lup;Lynx Lyn;Lyra Lyr;Mensa Men;Microscopium Mic;Monoceros Mon;Musca Mus;Norma Nor;Octans Oct;Ophiuchus Oph;Orion Ori;Pavo Pav;Pegasus Peg;Perseus Per;Phoenix Phe;Pictor Pic;Pisces Psc;Piscis_Austrinus PsA;Puppis Pup;Pyxis Pyx;Reticulum Ret;Sagitta Sge;Sagittarius Sgr;Scorpius Sco;Sculptor Scl;Scutum Sct;Serpens Ser;Sextans Sex;Taurus Tau;Telescopium Tel;Triangulum Tri;Triangulum_Australe TrA;Tucana Tuc;Ursa_Major UMa;Ursa_Minor UMi;Vela Vel;Virgo Vir;Volans Vol;Vulpecula Vul".split(";"))}


def sep_arcmin(a1, d1, a2, d2):
    a1, d1, a2, d2 = map(math.radians, (a1, d1, a2, d2))
    return math.degrees(math.acos(max(-1, min(1, math.sin(d1) * math.sin(d2) + math.cos(d1) * math.cos(d2) * math.cos(a1 - a2))))) * 60


def add_sharpless(out):
    """Add Sh 2 numbers as extra names of the NGC/IC/Caldwell objects they match; add the rest as new objects."""
    folder = Path(__file__).resolve().parent / "extra_data"
    src = folder / "sharpless-VII20-catalog.dat.gz"
    if not src.exists():
        print("  (no Sharpless file in tools/extra_data, skipped)"); return
    names = {int(r["number"]): r["name"] for r in csv.DictReader(open(folder / "sharpless-names.csv", encoding="utf-8"), delimiter=";")}
    try:
        sys.path.insert(0, str(Path(__file__).resolve().parent)); import skycalc; cname = lambda ra, dec: CONST_ABBR.get(skycalc.constellation(ra, dec), skycalc.constellation(ra, dec))
    except Exception:
        cname = lambda ra, dec: ""
    linked = added = 0
    for ln in gzip.open(src, "rt"):
        ln = ln.rstrip("\n").ljust(57); n = int(ln[0:4])
        ra50 = (int(ln[34:36]) + int(ln[36:38]) / 60 + int(ln[38:41]) / 36000) * 15
        de50 = (-1 if ln[41] == "-" else 1) * (int(ln[42:44]) + int(ln[44:46]) / 60 + int(ln[46:48]) / 3600)
        d = int(ln[48:52]); form = int(ln[52]); ra, dec = b1950_to_j2000(ra50, de50)
        sid = f"Sh2-{n}"; nm = names.get(n, "")
        hits = []
        if d <= 400:
            lim = max(0.5 * d, 3) if d <= 10 else 0.35 * d
            for o in out:
                if o[2] in SH_TYPES or (o[2] == "PN" and d <= 10):
                    if sep_arcmin(ra, dec, o[3], o[4]) <= lim: hits.append(o)
        if hits:
            for o in hits:
                toks = [t for t in o[12].split(";") if t]
                for t in (sid, nm):
                    if t and t not in toks and t.lower() != (o[1] or "").lower(): toks.append(t)
                if nm and not o[1] and len(hits) <= 2: o[1] = nm
                o[12] = ";".join(t for t in toks if t.lower() != (o[1] or "").lower())[:240]
            linked += 1
        else:
            out.append([f"Sh 2-{n}", nm, "HII", round(ra, 4), round(dec, 4), None, float(d), float(d) if form == 1 else None, None, None, None, cname(ra, dec), sid]); added += 1
    print(f"  Sharpless: {linked} linked to existing objects, {added} added as new objects")

def fix_messier(out):
    """OpenNGC leaves out three Messier objects: M40 (the double star Winnecke 4), M73 (the four-star asterism NGC 6994) and M102 (usually taken to be NGC 5866).
    They are added here so the Messier catalogue is complete at 110."""
    have = {r[9] for r in out if r[9]}
    for r in out:
        if r[0] == "NGC 5866" and not r[9] and 102 not in have:
            r[9] = 102
    if 40 not in have:
        out.append(["Winnecke 4", "", "*Ass", 185.5521, 58.0831, 8.4, 0.9, 0.9, 90.0, 40, None, "UMa", ""])
    if 73 not in have:
        out.append(["NGC 6994", "", "*Ass", 314.725, -12.6333, 9.0, 2.8, 2.8, 90.0, 73, None, "Aqr", ""])


def add_ldn(out):
    """Lynds dark nebulae (LDN, HEASARC copy of CDS VII/7A): clouds of at least 0.02 square degrees, plus every cloud with a Barnard number.
    A cloud that sits on an existing dark nebula (for example a Barnard object from OpenNGC) is added to it as an extra name; the rest become new objects."""
    src = Path(__file__).resolve().parent / "extra_data" / "ldn-heasarc.csv"
    if not src.exists():
        print("  (no LDN file in tools/extra_data, skipped)"); return
    try:
        sys.path.insert(0, str(Path(__file__).resolve().parent)); import skycalc; cname = lambda ra, dec: CONST_ABBR.get(skycalc.constellation(ra, dec), skycalc.constellation(ra, dec))
    except Exception:
        cname = lambda ra, dec: ""
    dark = [o for o in out if o[2] == "DrkN"]
    linked = added = 0
    for r in csv.DictReader(open(src, encoding="utf-8")):
        area = float(r["area_deg2"]); bids = [b for b in re.split(r"[ ,]+", r["barnard_ids"]) if b]
        if area < 0.02 and not bids: continue
        ra, dec = float(r["ra"]), float(r["dec"]); num_ = r["name"].split()[-1]; lid = f"LDN {num_}"
        d = round(2 * math.sqrt(area / math.pi) * 60, 1)          # diameter of a circle with the cloud's area, arcmin
        bnames = [f"B {b}" for b in bids]
        hit = None
        for o in dark:
            known = {t.replace(" ", "").upper() for t in [o[0], *(o[12] or "").split(";")]}
            if any(b.replace(" ", "").upper() in known for b in bnames) or sep_arcmin(ra, dec, o[3], o[4]) <= max(3, 0.3 * d):
                hit = o; break
        if hit:
            toks = [t for t in (hit[12] or "").split(";") if t]
            for t in [lid, *bnames]:
                if t.replace(" ", "").upper() not in {x.replace(" ", "").upper() for x in [hit[0], *toks]}: toks.append(t)
            hit[12] = ";".join(toks)[:240]; linked += 1
            if not hit[6]: hit[6] = d
        else:
            out.append([lid, "", "DrkN", round(ra, 4), round(dec, 4), None, d, d, None, None, None, cname(ra, dec), ";".join(bnames)]); added += 1
    print(f"  LDN: {linked} linked to existing dark nebulae, {added} added as new objects")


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
            others = [c.strip() for c in (r["Common names"] or "").split(",")[1:] if c.strip()]   # every extra common name stays searchable
            xids = ";".join([i.strip() for i in ident.split(",") if XID.match(i.strip())] + others)[:240]
            key = (name if f == "NGC.csv" else None)
            rec = [pretty(name), common, t, hms(r["RA"]), dms(r["Dec"]), mag, maj, mnr, num(r["PosAng"]), mnum, cnum, r["Const"], xids]
            if any(abs(o[3] - rec[3]) < 0.01 and abs(o[4] - rec[4]) < 0.01 for o in out if o[2] == t and o[0][0] == rec[0][0]) and f != "NGC.csv":
                continue
            out.append(rec)
    add_sharpless(out)
    add_ldn(out)
    fix_messier(out)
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
