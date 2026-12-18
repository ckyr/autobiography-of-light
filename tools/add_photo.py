#!/usr/bin/env python3
"""Add photographs to the site: plate-solve with astrometry.net, resize, and update catalog.json.
See README.md for the full guide. Quick reference:

  python3 tools/add_photo.py --template m31        create import/m31.json to fill in
  python3 tools/add_photo.py --all                 add everything in import/ (photo.jpg + optional photo.json)
  python3 tools/add_photo.py photo.jpg [options]   add one photo (reads photo.json next to it if present)
  python3 tools/add_photo.py --list                show the ids in the catalog
  python3 tools/add_photo.py --remove ID           remove a photo
  python3 tools/add_photo.py --remove-samples      remove all sample photos
Add --push to commit and push to GitHub afterwards.
Plate solving uses only your own Raspberry Pi when tools/local_server.txt exists (an error if it is off); add --server nova to use nova.astrometry.net, or --server auto for the Pi first and nova if it fails.
  python3 tools/add_photo.py --recheck [ID]      solve photos already in the catalog on your Pi and flag mirror images (flip)
See README.
Needs: pip install requests pillow
"""
import argparse, html, json, math, os, re, shutil, subprocess, sys, tempfile, time
from pathlib import Path
import requests
from PIL import Image, ImageOps

import skycalc   # Moon and planet calculations (needs astronomy-engine only when a Moon or planet photo is added)

ROOT = Path(__file__).resolve().parent.parent
IMPORT = ROOT / "import"
API = "https://nova.astrometry.net/api"
FIELDS = ["id", "title", "category", "subject", "planet", "designation", "date", "time_local", "timezone", "hint", "distance_ly",
          "object_type", "messier", "caldwell", "constellation", "location", "bortle", "telescope", "camera", "lens", "focal_length_mm",
          "f_number", "iso", "total_integration_time", "sub_exposure_seconds", "frames", "mosaic", "filters", "software", "seeing",
          "direction", "story", "story_credit", "ra", "dec", "width_deg", "rotation", "flip"]
# values calculated for Moon and planet photos (you can override any of them in the JSON file)
CALC = ["datetime_utc", "phase", "illumination_percent", "moon_age_days", "moon_distance_km", "moon_angular_diameter_arcmin",
        "supermoon", "planet_distance_au", "planet_distance_million_km", "apparent_diameter_arcsec", "apparent_diameter_arcmin", "magnitude"]
CATEGORIES = {"deepsky": "deepsky", "deep sky": "deepsky", "deep-sky": "deepsky", "moon": "moon", "lunar": "moon",
              "solarsystem": "solarsystem", "solar system": "solarsystem", "solar-system": "solarsystem", "solar": "solarsystem", "sun": "solarsystem",
              "planets": "solarsystem", "planet": "solarsystem", "planetary": "solarsystem", "nightsky": "nightsky", "night sky": "nightsky",
              "night-sky": "nightsky", "startrails": "nightsky", "star trails": "nightsky", "star-trails": "nightsky"}
def _bortle(v):
    f = float(v)
    return int(f) if f == int(f) else f


NUMS = {"bortle": _bortle, "apparent_diameter_arcmin": float, "distance_ly": float, "total_integration_time": float, "sub_exposure_seconds": float, "frames": int, "messier": int,
        "caldwell": int, "ra": float, "dec": float, "width_deg": float, "rotation": float, "focal_length_mm": float,
        "f_number": float, "iso": int, "illumination_percent": float, "moon_age_days": float, "moon_distance_km": float,
        "moon_angular_diameter_arcmin": float, "planet_distance_au": float, "planet_distance_million_km": float,
        "apparent_diameter_arcsec": float, "magnitude": float}
TYPES = {"G": "Galaxy", "GPair": "Galaxy", "GTrpl": "Galaxy", "GGroup": "Galaxy", "PN": "Planetary nebula", "HII": "Emission nebula",
         "EmN": "Emission nebula", "RfN": "Reflection nebula", "DrkN": "Dark nebula", "Neb": "Nebula", "SNR": "Supernova remnant",
         "OCl": "Open cluster", "GCl": "Globular cluster", "Cl+N": "Emission nebula", "*Ass": "Asterism", "*": "Star",
         "**": "Double star", "Nova": "Nova"}


def slug(s):
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-") or "photo"


def norm_category(c):
    k = str(c or "deepsky").strip().lower()
    if k not in CATEGORIES:
        raise RuntimeError(f"Unknown category '{c}'. Use deepsky, moon, solarsystem or nightsky.")
    return CATEGORIES[k]


ALIASES = {"exposure_seconds": "total_integration_time"}   # the old name of the total exposure field still works


def canon(k):
    """JSON keys may carry a note after ' - ' (for example 'date - YYYY-MM-DD'); only the part before it is the field name."""
    k = str(k).split(" - ")[0].strip().lower()
    return ALIASES.get(k, k)


def exif_info(img):
    """Camera details the camera wrote into the JPEG (when your editing program kept them)."""
    out = {}
    try:
        ex = img.getexif()
        sub = ex.get_ifd(0x8769)
    except Exception:
        return out

    def num(v):
        try:
            return float(v)
        except Exception:
            return None
    make, model = str(ex.get(0x010F) or "").strip(), str(ex.get(0x0110) or "").strip()
    if model:
        out["camera"] = model if model.lower().startswith(make.lower()) else f"{make} {model}".strip()
    if str(sub.get(0xA434) or "").strip():
        out["lens"] = str(sub.get(0xA434)).strip()
    if num(sub.get(0x920A)):
        out["focal_length_mm"] = round(num(sub.get(0x920A)), 1)
    if num(sub.get(0x829D)):
        out["f_number"] = round(num(sub.get(0x829D)), 1)
    iso = sub.get(0x8827)
    iso = iso[0] if isinstance(iso, (tuple, list)) and iso else iso
    if iso:
        out["iso"] = int(iso)
    if num(sub.get(0x829A)):
        out["exposure"] = num(sub.get(0x829A))
    mt = re.match(r"(\d{4})[:-](\d\d)[:-](\d\d)[ T](\d\d:\d\d:\d\d)", str(sub.get(0x9003) or ""))   # capture time, not the editing time
    if mt:
        out["date"], out["time_local"] = f"{mt[1]}-{mt[2]}-{mt[3]}", mt[4]
    off = str(sub.get(0x9011) or "").strip()
    if re.match(r"^[+-]\d\d:\d\d$", off):
        out["timezone"] = off
    return out


def _tpl(*rows):
    return {(f"{k} - {note}" if note else k): v for k, note, v in rows}


_STORY = (("story", "text shown under Wiki; write \\n\\n for a new paragraph", ""),
          ("story_credit", "small credit line under the text, if it is not your own", ""))
_X = "; can come from the JPEG's EXIF if you leave it empty"


_BORTLE = "Bortle scale of the place, 1 (darkest sky) to 9 (inner-city sky); look it up at https://lightpollutionmap.app; not used for any calculation"


def _when(exif):
    x = _X if exif else ""
    return (("date", "YYYY-MM-DD, the LOCAL date where you were; used for the calculations" + x, ""),
            ("time_local", "HH:MM:SS, 24-hour LOCAL clock time; used for the calculations" + x, ""),
            ("timezone", "IANA name such as America/New_York (best: handles daylight saving) or a UTC offset such as -05:00; used for the calculations" + x, ""))


def _gear(exif):
    x = _X if exif else ""
    return (("location", "place name, for example Williamstown, MA (not used for the calculations; GPS is never copied from the JPEG)", ""),
            ("bortle", _BORTLE, ""), ("telescope", "telescope, free text", ""), ("camera", "free text" + x, ""), ("lens", "free text" + x, ""),
            ("focal_length_mm", "millimetres (with a barlow or reducer, the effective focal length)" + x, ""),
            ("f_number", "number only: write 8 for f/8" + x, ""), ("iso", "whole number" + x, ""))


def _shots(exif):
    return (("sub_exposure_seconds", "ONE frame, in seconds; for 1/500 s write 0.002" + (_X + " (the shutter speed, when frames is more than 1)" if exif else ""), ""),
            ("frames", "number of frames stacked, whole number", ""),
            ("total_integration_time", "TOTAL of all frames, in seconds; if left empty it is calculated from frames x sub_exposure_seconds"
             + ("; for a single exposure it can come from EXIF (the shutter speed)" if exif else ""), ""))


def template_for(category):
    if category == "moon":
        return _tpl(("_read_me", "", "Moon photo. The phase, illumination, age, distance, supermoon flag and constellation are CALCULATED from date, time_local and timezone "
                     "(they are the same wherever you stand, so location is not needed). Empty fields are ignored. To override a calculated value, add the key yourself "
                     "(phase, illumination_percent, moon_age_days, moon_distance_km, moon_angular_diameter_arcmin, supermoon, constellation). Needs: pip install astronomy-engine. "
                     "Fields marked 'can come from the JPEG's EXIF' are filled in from the JPEG's camera data when it has it; they only fill fields you leave empty."),
                    ("title", "name shown on the site, for example Waxing gibbous over the lake", ""),
                    ("id", "optional unique name: letters, numbers and dashes", ""), ("category", "moon", "moon"),
                    *_when(True), *_gear(True), *_shots(True), ("filters", "text or a list", ""), ("mosaic", "for example 2 x 2 panels", ""),
                    ("software", "processing software", ""), *_STORY)
    if category == "solarsystem":
        return _tpl(("_read_me", "", "Sun or planet photo. The distance, apparent size and constellation (and for planets the illuminated percent and magnitude) are CALCULATED from subject, date, time_local and timezone "
                     "(the same wherever you stand, so location is not needed). Empty fields are ignored. Needs: pip install astronomy-engine. Apparent size of a planet is its disk without Saturn's rings. "
                     "For the Sun, put the filter or wavelength (for example White light, H-alpha, Calcium K) in filters."),
                    ("title", "name shown on the site, for example Jupiter with Io", ""),
                    ("id", "optional unique name: letters, numbers and dashes", ""), ("category", "solarsystem", "solarsystem"),
                    ("subject", "Sun, Mercury, Venus, Mars, Jupiter, Saturn, Uranus or Neptune; used for the calculations", ""),
                    *_when(False), *_gear(False), *_shots(False), ("filters", "for example RGB, IR-pass, White light or H-alpha; text or a list", ""),
                    ("seeing", "free text, for example 3/5 or 1.8 arcsec", ""), ("software", "processing software", ""), *_STORY)
    if category == "nightsky":
        return _tpl(("_read_me", "", "Night-sky photo, including star trails. Fields marked 'can come from the JPEG's EXIF' (capture date, time and time zone, camera, lens, focal length, "
                     "aperture, ISO and shutter speed) are filled in from the JPEG's camera data when it has it (Lightroom and Photoshop usually keep it); they only fill fields you leave empty. "
                     "If you give frames, the shutter speed from EXIF is taken as ONE frame. For star trails made in StarStaX enter frames and sub_exposure_seconds: the total time is calculated "
                     "unless you enter total_integration_time. Nothing is calculated from the sky and the photo is not placed on the Cosmos map."),
                    ("title", "name shown on the site", ""), ("id", "optional unique name: letters, numbers and dashes", ""),
                    ("category", "nightsky", "nightsky"),
                    ("subject", "what it shows: Star trails, Milky Way, Meteors, Aurora, Constellations, Landscape or Other", ""),
                    *_when(True), *tuple(r for r in _gear(True) if r[0] != "telescope"), *_shots(True),
                    ("direction", "where the camera pointed, free text, for example North toward Polaris", ""),
                    ("software", "for example StarStaX", ""), *_STORY)
    return _tpl(("_read_me", "", "Deep-sky photo. Position, size and rotation come from astrometry.net, and the object type and Messier/Caldwell numbers from the object catalog. "
                 "Empty fields are ignored. The notes after ' - ' in the keys are ignored too."),
                ("title", "name shown on the site, for example Andromeda Galaxy", ""),
                ("id", "optional unique name: letters, numbers and dashes, for example m31-2025-10", ""), ("category", "deepsky", "deepsky"),
                ("designation", "catalog name, for example M31 or NGC 7000", ""),
                ("date", "YYYY-MM-DD, capture date", ""), ("distance_ly", "light years, plain number", ""),
                ("location", "place name", ""), ("bortle", _BORTLE, ""), ("telescope", "telescope and camera, free text", ""),
                ("focal_length_mm", "millimetres (with a barlow or reducer, the effective focal length)", ""),
                ("software", "processing software, for example Seti Astro Suite", ""), ("filters", "text or a list", ""),
                ("total_integration_time", "TOTAL of all frames, in seconds; if left empty it is calculated from frames x sub_exposure_seconds", ""),
                ("sub_exposure_seconds", "ONE frame, in seconds", ""),
                ("frames", "number of frames, whole number", ""), ("mosaic", "for example 2 x 2 panels", ""), *_STORY,
                ("hint", "object name that speeds up solving, for example M31", ""),
                ("object_type", "filled in automatically; type here to override", ""),
                ("messier", "number only; filled in automatically", ""), ("caldwell", "number only; filled in automatically", ""),
                ("constellation", "filled in from the position if left blank", ""),
                ("ra", "decimal degrees (J2000); only to skip astrometry.net", ""), ("dec", "decimal degrees (J2000); only to skip astrometry.net", ""),
                ("width_deg", "degrees, width of the picture on the sky; only to skip astrometry.net", ""),
                ("rotation", "degrees clockwise, as astrometry.net reports it; only to skip astrometry.net", ""),
                ("flip", "true or false; set automatically when your Pi finds a mirror-image photo; false keeps a photo unflipped", ""))


def blank(v):
    return v is None or v == "" or v == [] or v == {}


def angsep(ra1, dec1, ra2, dec2):
    a, b, c, d = map(math.radians, (ra1, dec1, ra2, dec2))
    x = math.sin(b) * math.sin(d) + math.cos(b) * math.cos(d) * math.cos(a - c)
    return math.degrees(math.acos(max(-1, min(1, x))))


def find_object(texts, ra, dec, field):
    """Look up NGC/IC/Messier/Caldwell data (OpenNGC) by name in the texts, else by position near the image centre."""
    cat = json.loads((ROOT / "tools" / "catalog.json").read_text())
    kinds = {"messier": "m", "m": "m", "caldwell": "c", "c": "c", "ngc": "ngc", "ic": "ic"}
    for t in texts:
        for k, n in re.findall(r"\b(NGC|IC|Messier|Caldwell|M|C)\s*0*(\d{1,4})\b", t or "", re.I):
            k, n = kinds[k.lower()], int(n)
            for o in cat:
                if (k == "ngc" and o[0] == f"NGC {n}") or (k == "ic" and o[0] == f"IC {n}") or (k == "m" and o[5] == n) or (k == "c" and o[6] == n):
                    return o, "name"
    best = None
    for o in cat:
        if o[4] < 3 and not (o[5] or o[6]):
            continue
        sep = angsep(ra, dec, o[2], o[3])
        if sep <= 0.3 * field and (best is None or sep < best[0]):
            best = (sep, o)
    return (best[1], "position") if best else (None, None)


_OBJ_INDEX = None


def _squash(t):
    t = re.sub(r"\bMESSIER\b", "M", str(t).upper())
    return re.sub(r"[^A-Z0-9]", "", t)


def local_resolve(name):
    """Position of an object from our own lists (no internet): OpenNGC (tools/catalog.json), then the Planner's list (data/objects.json: Sharpless, LDN, Barnard, common names)."""
    try:
        for k, n in re.findall(r"\b(NGC|IC|Messier|Caldwell|M|C)\s*0*(\d{1,4})\b", name or "", re.I):
            kinds = {"messier": "m", "m": "m", "caldwell": "c", "c": "c", "ngc": "ngc", "ic": "ic"}; k, n = kinds[k.lower()], int(n)
            for o in json.loads((ROOT / "tools" / "catalog.json").read_text()):
                if (k == "ngc" and o[0] == f"NGC {n}") or (k == "ic" and o[0] == f"IC {n}") or (k == "m" and o[5] == n) or (k == "c" and o[6] == n):
                    return (float(o[2]), float(o[3]))
    except Exception:
        pass
    try:
        global _OBJ_INDEX
        if _OBJ_INDEX is None:
            _OBJ_INDEX = {}
            for o in json.loads((ROOT / "data" / "objects.json").read_text())["o"]:
                names = [o[0], o[1] or "", *str(o[12] or "").split(";")]
                if o[9]: names.append(f"M{o[9]}")
                for t in names:
                    if t: _OBJ_INDEX.setdefault(_squash(t), (float(o[3]), float(o[4])))
        return _OBJ_INDEX.get(_squash(name))
    except Exception:
        return None


def resolve(name):
    """Position hint for the plate solver: our own lists first, then the Sesame name service (several mirrors, because CDS has been down at times)."""
    hit = local_resolve(name)
    if hit:
        return hit
    for host in ("https://cds.unistra.fr/cgi-bin/nph-sesame/-oI/SNV?", "https://vizier.cfa.harvard.edu/viz-bin/nph-sesame/-oI/SNV?"):
        try:
            r = requests.get(host + requests.utils.quote(name), timeout=12)
            m = re.search(r"%J\s+([\d.]+)\s+([+-][\d.]+)", r.text)
            if m:
                return (float(m[1]), float(m[2]))
        except Exception:
            continue
    return None


def exif_date(im):
    try:
        ex = im.getexif()
        v = ex.get_ifd(0x8769).get(36867) or ex.get(306)
        return str(v)[:10].replace(":", "-") if v else ""
    except Exception:
        return ""


def api_key():
    k = os.environ.get("ASTROMETRY_API_KEY")
    f = ROOT / "tools" / "api_key.txt"
    return k or (f.read_text().strip() if f.exists() else None)


def _setting(env, fname):
    v = os.environ.get(env)
    f = ROOT / "tools" / fname
    return (v or (f.read_text().strip() if f.exists() else "")).strip() or None


def _is_cli(u):
    return u.strip().lower().startswith(("ssh:", "cli", "solve-field"))


def _api_url(u):
    if _is_cli(u):
        return u.strip()
    u = u.strip().rstrip("/")
    if not u.startswith("http"):
        u = "http://" + u
    return u if u.endswith("/api") else u + "/api"


def servers_for(choice):
    """The astrometry.net servers to try, in order, as (name, api url, key).
    choice: 'local' (only your Pi; the default once tools/local_server.txt exists), 'nova', 'auto' (your Pi first, then nova) or an address."""
    nova = ("nova.astrometry.net", API, api_key())
    urls = [u.strip() for u in re.split(r"[\n,]+", _setting("ASTROMETRY_LOCAL_URL", "local_server.txt") or "") if u.strip() and not u.strip().startswith("#")]
    lkey = _setting("ASTROMETRY_LOCAL_KEY", "local_api_key.txt") or api_key()
    local = [(("your Pi (" if _is_cli(u) else "your server (") + re.sub(r"^ssh:", "", u) + ")", _api_url(u), lkey) for u in urls]   # one or more, tried in order
    choice = (choice or os.environ.get("ASTROMETRY_SERVER") or ("local" if local else "nova")).strip()   # your own Pi only, once it is set up; nova only when you ask for it
    c = choice.lower()
    if c in ("nova", "nova.astrometry.net"):
        return [nova]
    if c in ("local", "auto"):
        if not local:
            raise RuntimeError("No local solver set. Put it in tools/local_server.txt, for example ssh:pi@raspberrypi.local (see README).")
        return local if c == "local" else local + [nova]
    return [("your Pi" if _is_cli(choice) else choice, _api_url(choice), _setting("ASTROMETRY_LOCAL_KEY", "local_api_key.txt") or api_key())]


def solve(path, key, hint, log, api=API, name="astrometry.net", wait=15):
    r = requests.post(f"{api}/login", data={"request-json": json.dumps({"apikey": key})}, timeout=wait)
    r.raise_for_status()
    args = {"session": r.json()["session"], "publicly_visible": "n", "allow_commercial_use": "n", "allow_modifications": "n"}
    if hint:
        args.update(center_ra=hint[0], center_dec=hint[1], radius=15)
    with open(path, "rb") as fh:
        r = requests.post(f"{api}/upload", data={"request-json": json.dumps(args)}, files={"file": fh}, timeout=300)
    r.raise_for_status()
    subid = r.json()["subid"]
    log(f"  Submitted to {name} (submission {subid}). Solving, this can take a few minutes...")
    for _ in range(180):
        time.sleep(5)
        jobs = requests.get(f"{api}/submissions/{subid}", timeout=60).json().get("jobs") or []
        job = next((j for j in jobs if j), None)
        if job:
            status = requests.get(f"{api}/jobs/{job}", timeout=60).json().get("status")
            if status == "success":
                break
            if status == "failure":
                raise RuntimeError(f"{name} could not solve this image. Add a 'hint' object name, or set ra, dec and width_deg yourself.")
    else:
        raise RuntimeError(f"Timed out waiting for {name}.")
    c = requests.get(f"{api}/jobs/{job}/calibration/", timeout=60).json()
    rot = c["orientation"] % 360
    log(f"  Solved: RA {c['ra']:.4f}, Dec {c['dec']:.4f}, {c['pixscale']:.2f} arcsec/px, rotation {rot:.1f}. (nova reported parity {c.get('parity')}; it is not used, "
        "so a mirrored photo is not detected: solve it on your Pi to check, or set \"flip\" yourself.)")
    return c["ra"], c["dec"], c["pixscale"], rot, None


_CLI = ('set -e; d=$(mktemp -d); trap \'rm -rf "$d"\' EXIT; cat > "$d/in.jpg"; cd "$d"; '
        'solve-field --overwrite --no-plots --no-remove-lines --downsample 2 --cpulimit 240 %s in.jpg >/dev/null 2>&1 || true; '
        'if [ -f in.solved ]; then wcsinfo in.wcs; else echo UNSOLVED; fi')


_SSH_DIR = []


def _ssh_options():
    """Reuse one SSH connection for the whole run, so a password or key passphrase is asked for once (not on Windows, which cannot do this)."""
    opts = ["-o", "ConnectTimeout=10"]
    if os.name != "nt":
        if not _SSH_DIR:
            _SSH_DIR.append(tempfile.mkdtemp(prefix="aps", dir="/tmp"))   # short path: Unix sockets allow about 100 characters, and the Mac default temp folder is longer
            import atexit
            atexit.register(shutil.rmtree, _SSH_DIR[0], True)
        opts += ["-o", "ControlMaster=auto", "-o", f"ControlPath={_SSH_DIR[0]}/%C", "-o", "ControlPersist=120"]
    return opts


def solve_cli(path, where, hint, log, name="your local solver"):
    """Plate-solve with the solve-field program: on this computer ('solve-field') or on another one over SSH ('ssh:user@host')."""
    extra = ((f"--ra {hint[0]} --dec {hint[1]} --radius 15 " if hint else "") + os.environ.get("ASTROMETRY_SOLVE_ARGS", "")).strip()
    script = _CLI % extra   # ASTROMETRY_SOLVE_ARGS: optional extra solve-field options
    if where.lower().startswith("ssh:"):
        cmd = ["ssh", *_ssh_options(), where[4:].strip(), script]
    else:
        cmd = ["bash", "-c", script]
    log(f"  Solving with {name}...")
    try:
        with open(path, "rb") as fh:
            r = subprocess.run(cmd, stdin=fh, capture_output=True, text=True, timeout=600)
    except FileNotFoundError as e:
        raise RuntimeError(f"{e.filename} not found") from None
    except subprocess.TimeoutExpired:
        raise RuntimeError("timed out") from None
    out = r.stdout
    if r.returncode != 0 or ("UNSOLVED" not in out and "ra_center" not in out):
        raise RuntimeError("could not run solve-field: " + ((r.stderr or out).strip().splitlines() or ["no output"])[-1])
    if "UNSOLVED" in out:
        raise RuntimeError(f"{name} could not solve this image. Add a 'hint' object name, or set ra, dec and width_deg yourself.")
    v = dict(l.split(None, 1) for l in out.splitlines() if len(l.split(None, 1)) == 2)
    ra, dec, ps, rot = float(v["ra_center"]), float(v["dec_center"]), float(v["pixscale"]), float(v["orientation"])
    # solve-field and nova measure the angle differently. The catalog (and the page) use nova's value: the clockwise turn from north-up.
    # Checked on a Pleiades photo: nova gave 51.57 and solve-field gave 128.4, and 180 - 128.4 = 51.6; and on test images with a known angle.
    rot = (180.0 - rot) % 360
    par = {"1": 1, "-1": -1}.get(v.get("parity", "").strip())
    note = {1: "normal", -1: "MIRROR IMAGE"}.get(par, "unknown")
    log(f"  Solved: RA {ra:.4f}, Dec {dec:.4f}, {ps:.2f} arcsec/px, rotation {rot:.1f}, parity {par} ({note})")
    return ra, dec, ps, rot, par


def solve_any(path, servers, hint, log):
    """Try each server in turn; with --server auto a local server that is off or cannot solve hands over to nova."""
    last = None
    for i, (name, api, key) in enumerate(servers):
        cli = _is_cli(api)
        if not key and not cli:
            last = RuntimeError(f"No API key for {name} (see README).")
        else:
            try:
                return solve_cli(path, api, hint, log, name) if cli else solve(path, key, hint, log, api, name)
            except (RuntimeError, requests.RequestException, ValueError, KeyError) as e:
                last = e if isinstance(e, RuntimeError) else RuntimeError("no answer" if isinstance(e, requests.ConnectionError | requests.Timeout) else f"unexpected reply ({type(e).__name__})")
        if i + 1 < len(servers):
            log(f"  {name} did not work ({last}). Trying {servers[i + 1][0]} instead...")
    raise last


def add_other(image, m, category, max_size, log):
    """Moon, Solar System and night-sky photos: no plate solving, no place on the Cosmos map."""
    orig = Image.open(image)
    im = ImageOps.exif_transpose(orig).convert("RGB")
    title = m.get("title") or image.stem
    pid = slug(m.get("id") or title)
    if category in ("moon", "nightsky"):   # camera details the JPEG carries; they only fill what you left empty
        ex = exif_info(orig)
        for k in ("camera", "lens", "focal_length_mm", "f_number", "iso"):
            if k in ex:
                m.setdefault(k, ex[k])
        if "exposure" in ex:
            if m.get("frames", 1) > 1:
                m.setdefault("sub_exposure_seconds", ex["exposure"])
            else:
                m.setdefault("total_integration_time", ex["exposure"])
        mine = skycalc.norm_date(m.get("date"))
        if "date" in ex and not mine:
            m["date"] = ex["date"]
        if not mine or mine == ex.get("date"):   # the camera's clock only helps when it is about the same day you named
            for k in ("time_local", "timezone"):
                if k in ex:
                    m.setdefault(k, ex[k])
    if "total_integration_time" not in m and "sub_exposure_seconds" in m and "frames" in m:
        m["total_integration_time"] = m["sub_exposure_seconds"] * m["frames"]
    iso_date = skycalc.norm_date(m.get("date"))
    if m.get("date") and not iso_date:
        log(f"  WARNING: could not read the date '{m['date']}'. Use YYYY-MM-DD.")
    m["date"] = iso_date or m.get("date")
    if category == "moon":
        m.setdefault("subject", "Moon")
    if category == "solarsystem":
        name = str(m.pop("planet", None) or m.get("subject") or "").strip().title()
        if not name:
            raise RuntimeError("Solar System photos need an object in subject: Sun, Mercury, Venus, Mars, Jupiter, Saturn, Uranus or Neptune.")
        m["subject"] = name
    if iso_date and (category in ("moon", "solarsystem") or m.get("time_local")):
        dt, notes = skycalc.to_utc(iso_date, m.get("time_local"), m.get("timezone"))
        for n in notes:
            log(f"  Note: {n}.")
        m["datetime_utc"] = dt.strftime("%Y-%m-%dT%H:%M:%SZ")
        if category in ("moon", "solarsystem"):
            try:
                calc = skycalc.moon_info(dt) if category == "moon" else skycalc.planet_info(m["subject"], dt)
                for k, v in calc.items():
                    m.setdefault(k, v)
                log("  Calculated: " + ", ".join(f"{k} {v}" for k, v in calc.items() if k != "constellation") + f", in {calc.get('constellation', '?')}.")
            except ImportError:
                log("  Moon, Sun and planet calculations skipped: run 'pip install astronomy-engine' and import the photo again (or fill the values in by hand).")
    elif category in ("moon", "solarsystem"):
        log("  No date given, so nothing could be calculated.")
    web = im.copy(); web.thumbnail((max_size, max_size))
    thumb = im.copy(); thumb.thumbnail((400, 400))
    (ROOT / "photos" / "thumbs").mkdir(parents=True, exist_ok=True)
    web.save(ROOT / "photos" / f"{pid}.jpg", quality=88, optimize=True, progressive=True)
    thumb.save(ROOT / "photos" / "thumbs" / f"{pid}.jpg", quality=82, optimize=True)
    entry = {"id": pid, "title": title, "category": category}
    for k in FIELDS + CALC:
        if k not in ("id", "title", "category", "planet", "hint", "ra", "dec", "width_deg", "rotation", "flip") and not blank(m.get(k)):
            entry[k] = m[k]
    entry.update(v=int(time.time()), image=f"photos/{pid}.jpg", thumb=f"photos/thumbs/{pid}.jpg")
    cp = ROOT / "catalog.json"
    cat = [c for c in json.loads(cp.read_text()) if c["id"] != pid] + [entry]
    cp.write_text(json.dumps(cat, indent=1))
    log(f"  Added '{title}' ({category}, id {pid}), dated {entry.get('date') or 'unknown'}. The catalog has {len(cat)} photographs.")
    return entry


def add_photo(image, meta, key=None, max_size=2400, log=print, servers=None):
    image = Path(image)
    m = {k: v for k, v in meta.items() if not blank(v)}
    if "story" not in m and "notes" in m:
        m["story"] = m["notes"]
    for k, f in NUMS.items():
        if k in m:
            m[k] = f(m[k])
    if "bortle" in m and not 1 <= m["bortle"] <= 9:
        log(f"  WARNING: bortle {m['bortle']} is outside the 1 to 9 scale (see https://lightpollutionmap.app).")
    category = norm_category(m.get("category"))
    m["category"] = category
    if category != "deepsky":
        return add_other(image, m, category, max_size, log)
    orig = Image.open(image)
    im = ImageOps.exif_transpose(orig).convert("RGB")  # saving without EXIF also strips GPS data
    title = m.get("title") or m.get("designation") or image.stem
    pid = slug(m.get("id") or title)
    web = im.copy(); web.thumbnail((max_size, max_size))   # thumbnail() only shrinks, never enlarges
    thumb = im.copy(); thumb.thumbnail((400, 400))
    parity = None
    if all(k in m for k in ("ra", "dec", "width_deg")):
        ra, dec, width, rot = m["ra"], m["dec"], m["width_deg"], m.get("rotation", 0.0)
    else:
        servers = servers or [("nova.astrometry.net", API, key)]
        if not any(k or _is_cli(a) for _, a, k in servers):
            raise RuntimeError("No astrometry.net API key (see README), and no ra, dec and width_deg given.")
        small = im.copy(); small.thumbnail((2000, 2000))  # a 2000 px copy solves faster and is plenty
        name = m.get("hint") or m.get("designation")
        hint = None
        if name:
            try:
                hint = resolve(name)
            except Exception:
                hint = None
            log(f"  Position hint for '{name}': {hint}" if hint else f"  Could not look up '{name}'; solving without a hint.")
        with tempfile.TemporaryDirectory() as tmp:
            sp = Path(tmp) / "solve.jpg"; small.save(sp, quality=90)
            ra, dec, ps, rot, parity = solve_any(sp, servers, hint, log)
        width = ps * small.width / 3600
    flip = str(m.get("flip", "")).lower() in ("1", "true", "yes")
    declined = str(m.get("flip", "")).lower() in ("0", "false", "no")   # "flip": false in the JSON file means: never flip this one
    if parity == -1 and not flip and not declined:
        flip = True
        log('  Mirror image found (parity -1): saved "flip": true, so the Cosmos tab shows it flipped. Your JPEG is not changed. '
            'To keep it unflipped, put "flip": false in its JSON file and add it again.')
    obj, how = find_object([m.get("designation"), m.get("hint"), title], ra, dec, max(width, width * im.height / im.width))
    if obj:
        log(f"  Catalog match ({how}): {obj[0]}, {TYPES.get(obj[1], 'Other')}" + (f", Messier {obj[5]}" if obj[5] else "") + (f", Caldwell {obj[6]}" if obj[6] else ""))
        m.setdefault("object_type", TYPES.get(obj[1], "Other"))
        if obj[5]: m.setdefault("messier", obj[5])
        if obj[6]: m.setdefault("caldwell", obj[6])
    if category == "deepsky" and blank(m.get("constellation")):
        try:
            m["constellation"] = skycalc.constellation(ra, dec)
            log(f"  Constellation (from the position): {m['constellation']}.")
        except ImportError:
            log("  Constellation not filled in: run 'pip install astronomy-engine' and use --constellations, or type it in by hand.")
    if "total_integration_time" not in m and "sub_exposure_seconds" in m and "frames" in m:
        m["total_integration_time"] = m["sub_exposure_seconds"] * m["frames"]
    m["date"] = skycalc.norm_date(m.get("date")) or m.get("date") or exif_date(orig)   # always stored as YYYY-MM-DD
    (ROOT / "photos" / "thumbs").mkdir(parents=True, exist_ok=True)
    web.save(ROOT / "photos" / f"{pid}.jpg", quality=88, optimize=True, progressive=True)
    thumb.save(ROOT / "photos" / "thumbs" / f"{pid}.jpg", quality=82, optimize=True)
    entry = {"id": pid, "title": title}
    for k in FIELDS:
        if k not in ("id", "title", "hint", "ra", "dec", "width_deg", "rotation", "flip") and not blank(m.get(k)):
            entry[k] = m[k]
    entry.update(ra=round(ra, 4), dec=round(dec, 4), width_deg=round(width, 3), height_deg=round(width * web.height / web.width, 3),
                 rotation=round(rot, 2), v=int(time.time()), image=f"photos/{pid}.jpg", thumb=f"photos/thumbs/{pid}.jpg")
    if flip:
        entry["flip"] = True
    elif declined:
        entry["flip"] = False   # you asked for no flip: the page does not flip it, and --recheck leaves it alone
    cp = ROOT / "catalog.json"
    cat = [c for c in json.loads(cp.read_text()) if c["id"] != pid] + [entry]
    cp.write_text(json.dumps(cat, indent=1))
    log(f"  Added '{title}' (id {pid}), dated {entry.get('date') or 'unknown'}. The catalog has {len(cat)} photographs.")
    return entry


def remove_photo(pid):
    cp = ROOT / "catalog.json"
    cat = json.loads(cp.read_text())
    e = next((c for c in cat if c["id"] == pid), None)
    if not e:
        raise RuntimeError(f"No photograph with id '{pid}'. Use --list to see the ids.")
    for f in (e.get("image"), e.get("thumb")):
        p = (ROOT / f).resolve() if f else None
        if p and (ROOT / "photos").resolve() in p.parents and p.exists():
            p.unlink()
    cp.write_text(json.dumps([c for c in cat if c["id"] != pid], indent=1))


def _og_block(title, desc, url, image, size=None):
    q = lambda v: html.escape(str(v), True)
    tags = [("og:type", "website"), ("og:site_name", "the autobiography of light"), ("og:title", title), ("og:description", desc)]
    if url:
        tags.append(("og:url", url))
    if image:
        tags.append(("og:image", image))
        if size:
            tags += [("og:image:width", size[0]), ("og:image:height", size[1])]
    out = "".join(f'<meta property="{k}" content="{q(v)}">\n' for k, v in tags)
    out += f'<meta name="twitter:card" content="{"summary_large_image" if image else "summary"}">\n'
    if image:
        out += f'<meta name="twitter:image" content="{q(image)}">\n'
    return "<!--og-->\n" + out + "<!--/og-->"


def _card(src, dst, size=(1200, 630)):
    """A 1200 x 630 picture for link previews: the photo, whole, centred on the night-sky background colour."""
    if dst.exists() and dst.stat().st_mtime >= src.stat().st_mtime:
        return
    im = Image.open(src).convert("RGB")
    im.thumbnail(size)
    bg = Image.new("RGB", size, (4, 6, 12))
    bg.paste(im, ((size[0] - im.width) // 2, (size[1] - im.height) // 2))
    bg.save(dst, quality=85, optimize=True)


def _home_card(dst):
    from PIL import ImageDraw, ImageFont
    mw = ROOT / "data" / "milkyway.jpg"
    if dst.exists() or not mw.exists():
        return
    im = Image.open(mw).convert("RGB")
    w, h = im.size
    im = im.resize((1260, 630)).crop((30, 0, 1230, 630))   # the whole sky map, so the Milky Way crosses the picture
    im = Image.blend(im, Image.new("RGB", im.size, (4, 6, 12)), 0.45)
    d = ImageDraw.Draw(im)
    try:
        big = ImageFont.truetype("DejaVuSerif-Bold.ttf", 72); small = ImageFont.truetype("DejaVuSans.ttf", 34)
    except OSError:
        big = small = ImageFont.load_default()
    for text, font, y in (("the autobiography of light", big, 235), ("deep-sky photographs by Christos Kyratsous", small, 340)):
        d.text((600, y), text, font=font, fill=(233, 229, 216), anchor="mm")
    im.save(dst, quality=85, optimize=True)


def build_pages():
    """Link previews. Chat apps do not run scripts, so they read the title, text and picture from the page's own head.
    - index.html gets its preview tags (between <!--og--> and <!--/og-->) for the home page.
    - Every photo gets p/ID/index.html: a full copy of index.html with that photo's preview tags, which opens the photo.
      Because it is a real copy there is no redirect, which chat apps do not always follow. Run --rebuild-pages after you change index.html.
    - p/ID/preview.jpg is the picture shown in the preview (1200 x 630), and og.jpg the one for the home page."""
    cat = json.loads((ROOT / "catalog.json").read_text())
    cn = ROOT / "CNAME"
    site = "https://" + cn.read_text().strip() if cn.exists() and cn.read_text().strip() else ""
    ix = ROOT / "index.html"
    page = ix.read_text(encoding="utf-8")
    pat = re.compile(r"<!--og-->.*?<!--/og-->", re.S)
    if not pat.search(page):
        raise RuntimeError("index.html has no <!--og--><!--/og--> marker; copy the current index.html from the backup.")
    m = re.search(r'<meta name="description" content="([^"]*)">', page)
    home_desc = html.unescape(m.group(1)) if m else "Deep-sky photographs"
    _home_card(ROOT / "og.jpg")
    home_img = site + "/og.jpg" if site and (ROOT / "og.jpg").exists() else ""
    home = pat.sub(lambda _: _og_block("the autobiography of light", home_desc, site + "/" if site else "", home_img, (1200, 630)), page)
    if home != page:
        ix.write_text(home, encoding="utf-8")
    root = ROOT / "p"
    keep = set()
    for e in cat:
        pid = str(e["id"])
        if not re.fullmatch(r"[A-Za-z0-9_-]+", pid):
            continue
        keep.add(pid)
        bits = [e.get("designation"), e.get("object_type") or e.get("phase") or e.get("subject"), e.get("date"), e.get("location")]
        desc = " \u00b7 ".join(str(b) for b in bits if b) or "A photograph from the autobiography of light"
        title = str(e.get("title") or pid)
        d = root / pid
        d.mkdir(parents=True, exist_ok=True)
        src = next((ROOT / e[k] for k in ("image", "thumb") if e.get(k) and (ROOT / e[k]).exists()), None)
        img = ""
        if src:
            _card(src, d / "preview.jpg")
            img = f"{site}/p/{pid}/preview.jpg" + (f"?v={e['v']}" if e.get("v") else "") if site else ""
        out = pat.sub(lambda _: _og_block(title, desc, f"{site}/p/{pid}/" if site else "", img, (1200, 630)), home)
        out = re.sub(r"<title>.*?</title>", lambda _: f"<title>{html.escape(title)} \u00b7 the autobiography of light</title>", out, count=1, flags=re.S)
        out = re.sub(r'<meta name="description" content="[^"]*">', lambda _: f'<meta name="description" content="{html.escape(desc, True)}">', out, count=1)
        (d / "index.html").write_text(out, encoding="utf-8")
    if root.exists():
        for d in root.iterdir():
            if d.is_dir() and d.name not in keep:
                shutil.rmtree(d)
    return len(keep)


def _angle_diff(a, b):
    return (a - b + 180) % 360 - 180


def recheck(which, servers, log=print, update=False):
    """Solve photos that are already in the catalog (from their web copies) on your own solver and mark mirror images with flip."""
    cli = [sv for sv in servers if _is_cli(sv[1])]
    if not cli:
        raise RuntimeError("--recheck needs your own solver (the Pi): put it in tools/local_server.txt (see README).")
    cp = ROOT / "catalog.json"
    cat = json.loads(cp.read_text())
    todo = [e for e in cat if (e.get("category") or "deepsky") == "deepsky" and e.get("image") and (which == "all" or e["id"] == which)]
    if not todo:
        raise RuntimeError("No such deep-sky photo." if which != "all" else "No deep-sky photos in the catalog.")
    changed = bad = differ = updated = 0
    for e in todo:
        log(f"{e['id']}:")
        f = ROOT / e["image"]
        if not f.exists():
            log("  The photo file is not in this folder; skipped."); continue
        im = Image.open(f).convert("RGB"); im.thumbnail((2000, 2000))
        hint = None
        if e.get("ra") is not None:
            hint = (e["ra"], e["dec"])   # the position already in the catalog speeds the solve up
        try:
            with tempfile.TemporaryDirectory() as tmp:
                sp = Path(tmp) / "solve.jpg"; im.save(sp, quality=90)
                ra, dec, ps, rot, par = solve_any(sp, cli, hint, log)
        except RuntimeError as ex:
            bad += 1; log(f"  FAILED: {ex}"); continue
        if e.get("ra") is not None and e.get("rotation") is not None:
            dpos = math.hypot((ra - e["ra"]) * math.cos(math.radians(dec)), dec - e["dec"])
            drot = _angle_diff(rot, e["rotation"])
            if dpos > 0.05 or abs(drot) > 1.0:
                differ += 1
                log(f"  DIFFERENT from the catalog: position off by {dpos:.3f} deg, rotation {rot:.1f} here against {e['rotation']:.1f} in the catalog (difference {drot:+.1f}).")
                if update:
                    e["ra"], e["dec"], e["rotation"] = round(ra, 4), round(dec, 4), round(rot, 2); updated += 1
                    log("  Updated ra, dec and rotation from the solve.")
            else:
                log("  Position and rotation agree with the catalog.")
        if par == -1 and "flip" not in e:
            e["flip"] = True; changed += 1
            log('  Mirror image: saved "flip": true.')
        elif par == -1 and e.get("flip") is False:
            log('  Mirror image, but you set "flip": false, so it is left as it is.')
        elif par == 1 and e.get("flip") is True:
            log('  WARNING: the catalog says "flip": true, but the solver says this photo is a normal view. Look at it in the Cosmos tab; remove "flip" if it is wrong.')
    cp.write_text(json.dumps(cat, indent=1))
    log(f"Checked {len(todo) - bad} photos: {changed} marked as mirror images, {differ} differ from the catalog" + (f" ({updated} updated)" if update else (" (run again with --update to take over the new values)" if differ else "")) + f", {bad} could not be solved.")


def sidecar(image):
    p = Path(image).with_suffix(".json")
    if not p.exists():
        return {}
    try:
        return {canon(k): v for k, v in json.loads(p.read_text(encoding="utf-8")).items() if not str(k).startswith("_")}
    except ValueError as e:
        raise RuntimeError(f"{p.name} is not valid JSON ({e}). Check commas and quotes.")


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("image", nargs="?")
    a.add_argument("--all", action="store_true", help="add every photo in the import folder")
    a.add_argument("--template", metavar="NAME", help="create import/NAME.json to fill in (with --category moon, solarsystem or nightsky for those kinds)")
    a.add_argument("--list", action="store_true"); a.add_argument("--remove", metavar="ID")
    a.add_argument("--constellations", action="store_true", help="fill in the constellation of every deep-sky photo in the catalog that has a position but no constellation")
    a.add_argument("--rebuild-pages", action="store_true", help="rebuild the share pages in p/ for every photo (done automatically whenever you add or remove photos)")
    a.add_argument("--remove-samples", action="store_true", help="remove all sample photographs (ids starting with sample-)")
    a.add_argument("--exposure-seconds", dest="total_integration_time", help=argparse.SUPPRESS)
    a.add_argument("--max-size", type=int, default=2400); a.add_argument("--push", action="store_true")
    a.add_argument("--update", action="store_true", help="with --recheck: also replace ra, dec and rotation in the catalog where the solve differs from it")
    a.add_argument("--recheck", nargs="?", const="all", metavar="ID", help="solve photos already in the catalog on your Pi and mark mirror images with flip (one id, or all deep-sky photos)")
    a.add_argument("--notes", help=argparse.SUPPRESS)
    a.add_argument("--server", metavar="WHICH", help="where to plate-solve: local (only your Pi; the default once tools/local_server.txt exists), nova (nova.astrometry.net), auto (your Pi first, then nova) or an address such as ssh:pi@host")
    for f in FIELDS:
        a.add_argument("--" + f.replace("_", "-"), dest=f)
    o = a.parse_args()
    try:
        if o.rebuild_pages and not (o.image or o.all or o.remove or o.remove_samples or o.template or o.list):
            return print(f"Rebuilt {build_pages()} share pages in p/.")
        if o.constellations and not (o.image or o.all or o.remove or o.remove_samples or o.template or o.list):
            try:
                import astronomy  # noqa: F401
            except ImportError:
                return print("This needs the astronomy-engine package: pip install astronomy-engine")
            cp = ROOT / "catalog.json"
            cat = json.loads(cp.read_text())
            n = 0
            for e in cat:
                if (e.get("category") or "deepsky") == "deepsky" and e.get("ra") is not None and e.get("dec") is not None and blank(e.get("constellation")):
                    e["constellation"] = skycalc.constellation(e["ra"], e["dec"]); n += 1
                    print(f"  {e['id']:30} {e['constellation']}")
            if n:
                cp.write_text(json.dumps(cat, indent=1))
            return print(f"Constellation added to {n} photograph{'' if n == 1 else 's'}." if n else "Every deep-sky photograph already has a constellation.")
        if o.recheck:
            return recheck(o.recheck, servers_for(o.server), update=o.update)
        if o.list:
            for c in json.loads((ROOT / "catalog.json").read_text()):
                print(f"{c['id']:30} {c['title']}")
            return
        if o.template:
            IMPORT.mkdir(exist_ok=True)
            p = IMPORT / (slug(o.template) + ".json")
            p.write_text(json.dumps(template_for(norm_category(o.category)), indent=2, ensure_ascii=False), encoding="utf-8")
            return print(f"Created {p}. Fill in what you know and delete nothing: empty fields are ignored. (Add --category moon, planets or nightsky for the other kinds.)")
        if o.remove_samples:
            ids = [c["id"] for c in json.loads((ROOT / "catalog.json").read_text()) if c["id"].startswith("sample-")]
            for i in ids:
                remove_photo(i)
            print(f"Removed {len(ids)} sample photographs.")
        elif o.remove:
            remove_photo(o.remove); print(f"Removed '{o.remove}'.")
        else:
            cli = {k: getattr(o, k) for k in FIELDS + ["notes"] if getattr(o, k, None) is not None}
            key = api_key()
            servers = servers_for(o.server) if not o.template else None
            if o.all:
                files = sorted(p for p in IMPORT.glob("*") if p.suffix.lower() in (".jpg", ".jpeg", ".png")) if IMPORT.exists() else []
                if not files:
                    sys.exit(f"No photos found in {IMPORT}.")
                (IMPORT / "done").mkdir(exist_ok=True)
                failed = 0
                for p in files:
                    print(f"{p.name}:")
                    try:
                        add_photo(p, {**sidecar(p), **cli}, key, o.max_size, servers=servers)
                        for q in (p, p.with_suffix(".json")):
                            if q.exists():
                                shutil.move(str(q), str(IMPORT / "done" / q.name))
                    except (RuntimeError, OSError, requests.RequestException) as e:
                        failed += 1; print(f"  FAILED: {e}")
                print(f"Done. {len(files) - failed} added, {failed} failed. Finished photos were moved to import/done/.")
            else:
                if not o.image:
                    a.error("give a photo, or use --all, --template, --list or --remove")
                add_photo(o.image, {**sidecar(o.image), **cli}, key, o.max_size, servers=servers)
        if not (o.list or o.template):
            build_pages()
        if o.push:
            for c in (["git", "add", "-A"], ["git", "commit", "-m", "Update photographs"], ["git", "push"]):
                subprocess.run(c, cwd=ROOT, check=True)
    except RuntimeError as e:
        sys.exit(str(e))


if __name__ == "__main__":
    main()
