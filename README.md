# the autobiography of light

Deep-sky photographs placed where they sit in the cosmos (Cosmos tab), plus a searchable, filterable gallery (Gallery tab). Clicking a photo opens a large view with its details, wiki text and capture information.

Folder map:
- `index.html`: the whole website
- `catalog.json`: the list of photographs (this is the database)
- `photos/` and `photos/thumbs/`: the web-sized photos and thumbnails (made by the script)
- `data/`: star, constellation and Milky Way data
- `tools/`: the import script (`add_photo.py`), the Moon, Sun and planet calculations (`skycalc.py`, which you never run yourself), a local preview server and the object catalog (run on your computer only)
- `import/`: your drop folder for new photos (never uploaded to the website or GitHub)
- `CNAME`: tells GitHub Pages to use cosmos.ckyr.us (only needed for GitHub hosting)

## 1. One-time setup

1. Install Python 3, then run `pip install requests pillow`. One optional extra: `pip install astronomy-engine` (calculates the phase, distance and so on for Moon, Sun and planet photos). On Windows, time zone names such as America/New_York also need `pip install tzdata`.
2. Set up plate solving, which finds where in the sky each deep-sky photo points. The best way is your own Raspberry Pi (section 9): it is fast, never down, and it is the only way the script can tell that a photo is a mirror image of the sky and flip it for you. When `tools/local_server.txt` exists the script uses only your Pi, and gives an error if the Pi cannot be reached. It never switches to nova by itself: you choose nova with `--server nova`.
3. Get a free astrometry.net API key for nova.astrometry.net (the alternative you choose with `--server nova`, or your only solver until the Pi is ready): sign in at https://nova.astrometry.net and open the API page of your account. Give the script the key, either way:
   - Save it as the only line of a text file named `tools/api_key.txt` (ignored by git, so it never goes to GitHub), or
   - Set the environment variable `ASTROMETRY_API_KEY`. Mac or Linux: `export ASTROMETRY_API_KEY=your_key`. Windows PowerShell: `setx ASTROMETRY_API_KEY "your_key"`, then open a new terminal.

## 2. Add photographs

### The workflow
1. Copy your finished JPEG into the `import/` folder, for example `import/m31.jpg`.
2. Optional but recommended: create a details file with the same name, `import/m31.json`. Copy `import/_template_deepsky.json` (every field, all empty) and rename it, or look at `import/_example_m31.json` for a filled-in example. You can also run `python3 tools/add_photo.py --template m31` to create an empty one. Files starting with an underscore are never imported.
3. Run `python3 tools/add_photo.py --all` (on Windows: `python`). The script solves every photo in `import/` and adds it to the site.
4. Finished photos and their JSON files are moved to `import/done/`. The script never changes or deletes your originals. Once you are happy, delete or archive `import/done/` yourself. The website only ever uses the resized copies in `photos/`.
5. Check the result locally (section 4), then publish (section 6 or 7).

The script saves a web copy (longest side 2400 px, never enlarged, no EXIF or GPS data) as `photos/<id>.jpg` and a 400 px thumbnail in `photos/thumbs/`, and adds an entry to `catalog.json`.

### Collections: deep sky, Moon, Solar System and night sky
Every photograph belongs to one of four collections, set by its `category` field:

| `category` | What it is | On the Cosmos map? | What the script does at import |
|---|---|---|---|
| `deepsky` | Nebulae, galaxies and clusters. This is the default: every photo already in your catalog is one. | Yes, placed by astrometry.net | Plate-solves it, looks up the object type and Messier/Caldwell numbers |
| `moon` | Moon photos, any phase | No, gallery only | Calculates phase, illumination, age, distance and supermoon from the date and time |
| `solarsystem` | The Sun and the planets (Mercury, Venus, Mars, Jupiter, Saturn, Uranus, Neptune). The old name `planets` is still understood. | No, gallery only | Calculates distance, apparent size and constellation (for planets also illuminated percent and magnitude) from the date and time |
| `nightsky` | Wide-field night-sky photos and star trails | No, gallery only | Reads the camera details from the JPEG (EXIF) |

**Your existing `catalog.json` needs no changes.** An entry without a `category` is treated as deep sky, and the page and the script both understand it. Only new Moon, Solar System and night-sky photos carry a category. An entry with the old category `planets` is shown under Solar System.

**Templates with units.** Run `python3 tools/add_photo.py --template NAME --category moon` (or `solarsystem`, or `nightsky`; without `--category` you get the deep-sky one) to create `import/NAME.json`. Four ready-made ones are also in the `import/` folder: `_template_deepsky.json` (deep sky), `_template_moon.json`, `_template_solarsystem.json` and `_template_nightsky.json`. Copy one, rename it to match the photo (`moon1.json` for `moon1.jpg`) and fill it in. The keys carry a note after " - " that says the unit or format, for example `"date - YYYY-MM-DD, the LOCAL date where you were; used for the calculations"`. The script ignores everything from the " - " on, so `date` and `date - YYYY-MM-DD` are the same field, and older JSON files keep working. A key starting with an underscore (`_read_me`) is ignored too. Empty fields are ignored.

**Formats to use.**
- `date`: `YYYY-MM-DD`, the local date where you were. (Other forms such as `11-4-2026` are understood, month first, and are stored as `YYYY-MM-DD`.)
- `time_local`: `HH:MM:SS` on the 24-hour clock, the local clock time. `20:15` is fine too.
- `timezone`: an IANA name such as `America/New_York` (best: it handles daylight saving by itself) or a UTC offset such as `-05:00`. If it is missing, the time is taken as UTC and the log says so.
- Times of exposure are in seconds, as numbers: 1/250 s is `0.004`, 30 seconds is `30`, and `total_integration_time` is the total of all frames in seconds. `focal_length_mm` is in millimetres, `f_number` is the number only (`2.8` for f/2.8), `iso` is a whole number.

**Moon, Sun and planet photos: what is calculated, and from what.**
- The calculations use only `date`, `time_local` and `timezone`, converted to UTC (plus `subject` for the Sun and planets). They are geocentric, the same wherever you stood, so **`location` is not needed** and is just a label that is shown. `telescope`, `camera` and the rest are never used for calculations.
- Moon: `phase` (New Moon, Waxing crescent, First Quarter, Waxing gibbous, Full Moon, Waning gibbous, Last Quarter, Waning crescent), `illumination_percent`, `moon_age_days` (days since the new moon), `moon_distance_km`, `moon_angular_diameter_arcmin`, `supermoon` (set when the Moon is nearly full and closer than about 361,500 km), and `constellation`.
- Sun: `planet_distance_au`, `planet_distance_million_km` (the distance from Earth, which changes through the year), `apparent_diameter_arcmin` and `constellation`. Write `Sun` in `subject`; put the filter or wavelength (White light, H-alpha, Calcium K) in `filters`.
- Planets: `planet_distance_au`, `planet_distance_million_km`, `apparent_diameter_arcsec` (the disk, without Saturn's rings), `illumination_percent`, `magnitude` and `constellation`.
- `constellation` is where the Moon, Sun or planet was at the moment of the photo, as seen from the centre of the Earth, so it follows `date`, `time_local` and `timezone` (the Moon changes constellation about every two and a half days). If the time is missing, the script does not leave the values empty: it uses 12:00 on that date and says that the values can be off by up to half a day for the Moon.
- Calculated values are fixed when you import. To change them (for example after correcting the time), import the photo again with the same `id`, or edit the value in `catalog.json` by hand.
- To override any calculated value, add that key yourself (for example `"phase": "Full Moon"`); your value wins.
- You need `pip install astronomy-engine` for this. Without it the photo is still added, with a note, and you can import it again after installing. On Windows, IANA time zone names also need `pip install tzdata`.

**Night-sky photos.** In `_template_nightsky.json` (and `_template_moon.json`) every field that can come from the JPEG's EXIF data is marked "can come from the JPEG's EXIF". If the JPEG still carries its camera data (Lightroom and Photoshop usually keep it), the script fills in `camera`, `lens`, `focal_length_mm`, `f_number`, `iso`, the exposure and the capture date, time and time zone for the fields you left empty. If you give `frames`, the exposure from the camera is taken as the length of one frame, so for star trails from StarStaX enter `frames` and (if the camera data is gone) `sub_exposure_seconds`; the total time is calculated, or enter `total_integration_time` yourself. Fill in `subject` with what the photo shows (Star trails, Milky Way, Meteors, Aurora, Constellations, Landscape or Other), which becomes the Type menu in the gallery. Nothing is placed on the map, and GPS data is never copied from the JPEG.

### The details file (JSON)
Open it in any text editor. Leave out or empty any field you don't need: empty fields are ignored. Keep the quotes and commas, and write a paragraph break in the story as `\n\n`.

```
{
  "title": "Andromeda Galaxy",
  "id": "m31",
  "designation": "M31",
  "date": "2025-10-12",
  "distance_ly": 2500000,
  "location": "Williamstown, Massachusetts",
  "telescope": "Your telescope",
  "total_integration_time": 12000,
  "sub_exposure_seconds": 300,
  "frames": 40,
  "filters": ["L-eXtreme"],
  "story": "First paragraph.\n\nSecond paragraph."
}
```

| Field | Meaning |
|---|---|
| `title` | Name shown on the site. If missing, the designation or file name is used. |
| `id` | The photo's internal name. It is not shown on the website. It is used for the file names (`photos/<id>.jpg`), as the key in `catalog.json`, and by `--remove`. If you leave it empty it is made from the title ("Andromeda Galaxy" becomes `andromeda-galaxy`). Two photos with the same id are treated as the same photo: adding the second replaces the first. To keep several photos of one object, give each its own `id`. `_template_deepsky.json` has an `id` line at the bottom; `_example_m31.json` does not, so add a line such as `"id": "m31",` yourself. See "Photo ids, editing and adding more photos of the same object" below. |
| `designation` | Catalog name such as M31, NGC 7000 or Caldwell 20. Shown under the thumbnail in the Cosmos tab and used to look up the object. |
| `date` | Capture date as YYYY-MM-DD. If empty, the photo's EXIF date is used (Lightroom exports include it unless you turned metadata off). |
| `hint` | An object name used to tell astrometry.net roughly where to look. Defaults to the designation. |
| `distance_ly` | Distance from Earth in light years (a plain number). Shown as "2.5 million light years". Used for the gallery's distance sort. |
| `location` | Capture location. |
| `telescope` | Telescope or lens (add the camera here too if you want it shown). Shown in the gallery and under Date in the details. |
| `bortle` | The Bortle scale class of the place where the photo was taken: a number from 1 (darkest sky) to 9 (inner-city sky). **The preferred source is https://lightpollutionmap.app**: look up your location there. Shown under Location in the photo details. It is not used for any calculation. |
| `total_integration_time` | The total of all frames, in seconds. Shown as hours, minutes and seconds, for example 12000 becomes "3 h 20 min", under the label "Total integration time" (single exposures are labelled "Exposure"). If empty but `sub_exposure_seconds` and `frames` are given, it is calculated as frames times sub-exposure. The old name `exposure_seconds` is still understood. |
| `sub_exposure_seconds`, `frames` | Length of each frame in seconds and the number of frames. Shown under "How it was captured". |
| `mosaic` | For example "2 x 2 panels", or true. Leave empty if it is a single frame. |
| `filters` | Text, or a list of filters. Shown under "How it was captured", below the number of frames. |
| `story` | The text under "Wiki" in the photo details (the field is still called `story`). You can write it yourself or adapt your own notes. Separate paragraphs with `\n\n`. See "Wiki text and credits" below. |
| `story_credit` | Optional small credit line shown under the wiki text, for example "Description adapted from Wikipedia (CC BY-SA 4.0)". |
| `category` | `deepsky` (the default), `moon`, `solarsystem` or `nightsky`. See "Collections". |
| `subject` | For Solar System photos: Sun, Mercury, Venus, Mars, Jupiter, Saturn, Uranus or Neptune (used for the calculations; the old key `planet` also works). For night-sky photos: what it shows (Star trails, Milky Way, Meteors, Aurora, Constellations, Landscape or Other). It becomes the Object menu (Solar System) or the Type menu (Night Sky) in the gallery. (Filled in automatically for Moon photos.) |
| `time_local`, `timezone` | `HH:MM:SS` local clock time and the time zone (name like `America/New_York`, or offset like `-05:00`). Used for the Moon, Sun and planet calculations and shown in the details. |
| `camera`, `lens` | Free text. For night-sky and Moon photos they are read from the JPEG if it carries them. |
| `focal_length_mm`, `f_number`, `iso` | Millimetres, the number only (`2.8` for f/2.8), and a whole number. |
| `software`, `seeing`, `direction` | Free text: processing software (for example StarStaX), seeing conditions (Solar System), and where the camera pointed (night sky). |
| `object_type`, `messier`, `caldwell` | Normally filled in automatically (see below). Set them to override. |
| `constellation` | Optional text. |
| `ra`, `dec`, `width_deg`, `rotation` | Skip astrometry.net and use your own position. `ra` and `dec` are in decimal degrees (J2000), `width_deg` is the width of the image on the sky, and `rotation` is the angle astrometry.net reports for the picture: the page turns the photo clockwise by this many degrees from the north-up position. `ra`, `dec` and `width_deg` must all be given. |
| `flip` | `true` shows the photo flipped on the Cosmos tab because it is a mirror image of the sky; `false` means never flip it. Leave it out normally: when your Pi solves a photo and finds it is a mirror image, the script saves `"flip": true` by itself. Put `"flip": false` only to override that. The JPEG itself is never changed. |

Details also appear on the site automatically: the field of view (the arc on the sky) comes from the solve, and the position is shown in right ascension and declination.

### Command line options
Every field above can also be given on the command line, with `--` and dashes instead of underscores, for example `--id m31-wide --distance-ly 2500000 --exposure-seconds 12000 --location "My backyard"`. Command line values win over the JSON file.

| Command | What it does |
|---|---|
| `python3 tools/add_photo.py --all` | Adds every photo in `import/`. |
| `python3 tools/add_photo.py PHOTO.jpg --title "..." ...` | Adds one photo (reads `PHOTO.json` next to it if present). Does not move files. |
| `python3 tools/add_photo.py --template NAME` | Creates `import/NAME.json` with all fields and the unit notes. Add `--category moon`, `solarsystem` or `nightsky` for those kinds. |
| `python3 tools/add_photo.py --list` | Lists the id and title of every photo in the catalog. |
| `python3 tools/add_photo.py --remove ID` | Removes a photo: its catalog entry, web copy and thumbnail. |
| `python3 tools/add_photo.py --remove-samples` | Removes all the sample photos. |
| `python3 tools/add_photo.py --constellations` | Fills in the constellation of deep-sky photographs in the catalog that have a position but no constellation. |
| `python3 tools/add_photo.py --rebuild-pages` | Rebuilds the link-preview pages and pictures (`p/`, `og.jpg` and the tags in `index.html`). Done automatically when you add or remove photos; run it yourself after `index.html` changes. |
| `--max-size 2400` | Longest side of the web copy in pixels (default 2400). |
| `--server local` (or `nova`, `auto`, or an address) | Where to plate-solve. `local` (the default once `tools/local_server.txt` exists) uses only your Pi, with an error if it is off (section 9). `nova` uses nova.astrometry.net (mirror images are then not detected). `auto` tries your Pi first and uses nova if the Pi cannot be reached or cannot solve the photo, for when you do not mind which one is used. `ssh:pi@raspberrypi.local` or a web address also works. The environment variable `ASTROMETRY_SERVER` sets your own default. |
| `--recheck` (or `--recheck ID`) | Solves the deep-sky photos already in the catalog (from their web copies, with the position already in the catalog as a hint) on your Pi, and saves `"flip": true` for any that are mirror images. A photo with `"flip": false` is left alone. It also compares the Pi's position and rotation with the catalog and reports every photo that differs (more than 0.05 degrees in position or 1 degree in rotation). Add `--update` to replace `ra`, `dec` and `rotation` in the catalog with the Pi's values for those photos. Needs your Pi (section 9). Use it once after setting up the Pi, to check your older photos. |
| `--push` | After the change, runs `git add -A`, `git commit` and `git push` (needs the setup in section 6). It does not pull first, so if GitHub rejects the push, follow Option 2 in "Publishing updates" (section 6). |

### Photo ids, editing and adding more photos of the same object
**What the id is.** Every photo has an `id`, its internal name. It is what the script uses to decide whether a photo is new or already exists. It comes from the `id` field of the JSON file (or `--id` on the command line). If that is empty, it is made from the **title**: lower case, with spaces and symbols turned into dashes, so the title "Andromeda Galaxy" gives `andromeda-galaxy`. It does not come from the file name (`m31.jpg` or `m31-wide.jpg` make no difference) and not from the designation. The id appears in the log when a photo is added (`Added 'Andromeda Galaxy' (id andromeda-galaxy)`), in `python3 tools/add_photo.py --list`, and as the `"id"` line of each entry in `catalog.json`.

**Rule: same id means same photo.** If you add a photo whose id already exists, the new one replaces the old one (image, thumbnail and all the details). The script does not warn you.

| You want to... | Do this |
|---|---|
| Add a photo of an object you have not photographed before | Import it as usual. The id is made from the title. |
| Add another photo of an object you already have, and keep both | The same title and designation are fine, but give the new photo its own `id`. |
| Fix a typo, or change the story, distance, location and so on of a photo that is already on the site | Edit `catalog.json` directly (below). |
| Replace the picture itself, for example with a better Lightroom export | Import again with the same `id` (below). |
| Delete a photo | `python3 tools/add_photo.py --remove ID` |

**Adding another photo of the same object.** Give each photo of the object a different id and keep the title as the object's name. For example:

`import/m31.json`:
```
{ "title": "Andromeda Galaxy", "designation": "M31", "id": "m31-2025-10", "date": "2025-10-12" }
```
`import/m31-wide.json`:
```
{ "title": "Andromeda Galaxy", "designation": "M31", "id": "m31-wide-2026", "date": "2026-09-20" }
```
Any short name made of letters, numbers and dashes works. A good habit is to give every photo an id from the start, such as the designation plus the year or a word that tells the photos apart. Both photos then appear in the gallery with the same title. On the sky, photos of the same object share one marker with a count until you zoom in, and clicking it lets you choose (see section 10). If you forget the id, the second photo silently replaces the first. Check with `--list` that you see both.

**Changing the text of a photo that is already on the site.** This is the easiest case, and it needs no new solve:
1. Open `catalog.json` in a text editor and find the photo, by searching for its title or its `"id"`.
2. Change the value you want, for example the text after `"story":`. Keep the quotes and commas, and write paragraph breaks as `\n\n`. Do not touch the automatic fields (`image`, `thumb`, `v`, `ra`, `dec`, `width_deg`, `height_deg`, `rotation`) unless you know what you are doing.
3. Save. If the site then shows nothing, a comma or quote is probably wrong. Run `python3 -m json.tool catalog.json > /dev/null` (on Windows: `python -m json.tool catalog.json > NUL`). It prints nothing if the file is fine, and an error with a line number if not.
4. Check it locally (section 4), then publish (section 6).

You can add a field that the photo does not have yet in the same way, with the same names as in the table above, for example `"location": "My backyard",` (and a comma after every line except the last one in the entry).

**Replacing the picture itself.** Import again with the same id:
1. Put the new JPEG in `import/`. For the JSON file, copy the old one back from `import/done/` (if you kept it) and edit it, or write a new one.
2. Set `"id"` to the id of the photo you are replacing. Use `--list` to look it up. If you never gave it an id, it is the title in lower case with dashes. If you also change the title, you must set the id explicitly, otherwise a new photo is created.
3. Include every field again. The entry is rebuilt from the JSON file, so anything you leave out (location, story, distance and so on) is lost, except what is filled in automatically.
4. Run `python3 tools/add_photo.py --all`. The old image and thumbnail are overwritten, and the photo is solved again.

### Rotation and mirrored photos
**Rotation needs nothing from you.** The angle the solver reports is applied by the page as a clockwise turn from the north-up position (checked against the star patterns of real photos), so normal photos line up on their own. It is stored as 0 to 360 degrees. nova.astrometry.net and the solver on your Pi measure this angle differently (on a Pleiades photo nova gave 51.57 and the Pi's solver gave 128.4, which add up to 180). The script converts the Pi's angle (180 minus the angle it reports), so both give the same number for the same photo and the catalog stays consistent whichever solver you use.

**Mirrored photos are detected by the solver.** A picture can be a mirror image of the sky, for example when it was flipped while editing. The solver tells you which it is: "parity" 1 means a normal view, -1 means a mirror image. When your Pi solves a photo and finds parity -1, the script saves `"flip": true` in the catalog and the Cosmos tab draws the photo flipped so its stars line up. The log says so. Your JPEG is never flipped or edited, and the Gallery shows it as it is. To keep a photo unflipped anyway, put `"flip": false` in its JSON file before adding it (or in its entry in `catalog.json`).

Two limits: only the Pi's solver is used for this. If a photo is solved by nova (you chose `--server nova`, or `auto` fell back to it), the script logs nova's parity but does not act on it, because nova's sign convention has not been verified. And a photo that you give `ra`, `dec` and `width_deg` yourself is not solved, so nothing is detected: set `flip` yourself if you know it is mirrored.

To check the photos already in your catalog, run `python3 tools/add_photo.py --recheck` once (or `--recheck ID` for one photo). Photos with no `flip` entry are normal, or were never checked.

If the page ever shows a photo turned the wrong way, compare it with a wide-field picture of the same area and send Claude the `rotation` value and what you see.

### Object type, Messier and Caldwell
astrometry.net only provides the position, so the script gets the object type and the Messier and Caldwell numbers from OpenNGC, a catalog included in `tools/catalog.json`. It looks for a name in the designation, hint or title (M, NGC, IC, Messier, Caldwell), and otherwise takes the catalog object closest to the centre of the image. The log shows what was matched; if it is wrong, set `object_type`, `messier` or `caldwell` in the JSON file. Things not in OpenNGC, such as Sharpless, Barnard or LDN objects, get no type automatically: set `object_type` yourself. The Gallery tab can then filter by type and by Messier or Caldwell, and sort by catalog number. Objects OpenNGC lists as clusters with nebulosity are labelled "Emission nebula".

Distance is not looked up automatically, so enter `distance_ly` yourself.

### What the solved line means
After a solve the script prints, for example, `Solved: RA 322.5137, Dec 12.1672, 2.53 arcsec/px, rotation 215.5, parity 1 (normal)`. RA and Dec are where the middle of the photo points, in degrees. arcsec/px is how much sky one pixel covers. Rotation is how far the photo is turned from north-up, in degrees (0 to 360, clockwise as the Cosmos tab draws it); it is stored in the catalog and used to draw the photo at the right angle. Parity says whether the photo is a normal view of the sky (1) or a mirror image of it (-1). It is not stored; when it is -1 the script saves `"flip": true` for you (see "Rotation and mirrored photos").

### If a solve fails
Add the object name as `hint`, or give `ra`, `dec` and `width_deg` yourself. Heavy star removal and very tight crops can make solving fail. If a photo looks mirrored or turned the wrong way in the Cosmos tab, see "Rotation and mirrored photos" above.

## 3. Remove photographs
Run `python3 tools/add_photo.py --list` to see the ids, then `python3 tools/add_photo.py --remove ID`. The site comes with ten sample photographs (ids starting with `sample-`) that show how every field looks. Remove them all in one go with:
```
python3 tools/add_photo.py --remove-samples
```
Removing only changes your local folder. Publish again for it to disappear from the website. To change the text of a photo, or to replace its picture, see "Photo ids, editing and adding more photos of the same object" in section 2.

## 4. View the site on your computer
In this folder run `python3 tools/serve.py` (on Windows: `python`), then open http://localhost:8000. Stop it with Ctrl+C. This server tells the browser not to cache anything, so you always see your latest changes. (Opening `index.html` directly does not work, because browsers block it from loading the data files, and the plain `python3 -m http.server` lets the browser keep old copies.)

## 5. Two ways to host it

| | GitHub Pages | Raspberry Pi |
|---|---|---|
| Cost | Free (public repository) | Free (you already own the Pi) |
| Uptime | Very high, no home equipment involved | Depends on your home power, internet and the Pi |
| Speed for visitors | Fast, GitHub's CDN | Fast if Cloudflare caches the photos, slower on the first visit |
| Size limits | About 1 GB site, 100 GB a month soft limit | Only your SD card or disk and your upload speed |
| Publishing | `git push` (the script's `--push` does it) | One `rsync` command |
| Setup effort | Low | Medium (web server, tunnel route) |
| Maintenance | None | You update the Pi and watch for problems |
| Privacy | The repository is public, including the tools folder | Only the website files are on the Pi |
| Rules | No online shops or commercial use | Cloudflare's terms discourage serving mostly large images and video through its free proxy; a small personal gallery is normally fine, but check their terms |

GitHub Pages is the simplest and most reliable. The Pi gives you full control and no limits. Only one of them can own cosmos.ckyr.us at a time. Either way, your computer's project folder is the master copy.

## 6. Option A: GitHub Pages

### First time
1. Create a new public repository on GitHub, for example `autobiography-of-light`. Do not add a README there.
2. In this folder run:
```
git init
git add -A
git commit -m "First version"
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/autobiography-of-light.git
git push -u origin main
```
   GitHub asks you to sign in. Use a personal access token as the password, or use GitHub Desktop or `gh auth login`.
3. On GitHub: Settings, Pages, Build and deployment, Source "Deploy from a branch", Branch `main`, folder `/ (root)`, Save.
4. The site appears at https://YOUR-USERNAME.github.io/autobiography-of-light/ after a minute or two.

### Publishing updates
After adding, editing or removing photos, `catalog.json` and the files in `photos/` have changed. Publish with `--push` on the script, or by hand with one of the two options below.

**Option 1: regular update.** Use this when nothing has changed on GitHub's side:
```
git add -A
git commit -m "Add Andromeda"
git push
```

**Option 2: update after something changed on GitHub.** If the push fails with `! [rejected] main -> main (fetch first)` and "Updates were rejected because the remote contains work that you do not have locally", GitHub's copy of your branch has a commit that your computer does not have. This happens when something was committed on GitHub itself: changing or removing the custom domain in Settings, Pages (GitHub then adds or deletes the `CNAME` file by making a commit), editing a file in the browser, or pushing from another computer. Fix it by bringing those commits in first:
```
git add -A
git commit -m "Add Andromeda"
git pull --rebase
git push
```
If you already committed (for example because `--push` ran and then failed), skip the first two lines and run just `git pull --rebase` and `git push`. `git pull --rebase` downloads GitHub's commits and puts yours after them.

To see what GitHub has that you do not, run `git fetch` and then `git log HEAD..origin/main --stat`.

Notes for Option 2:
- If a text editor opens asking for a message, you ran plain `git pull` instead of `git pull --rebase`. Save and close it (in vim, type `:wq` and press Enter).
- If git reports a conflict, run `git status` to see the files. Open each one, look for the lines `<<<<<<<`, `=======` and `>>>>>>>`, keep the content you want (for `catalog.json`, keep the entries from both sides and make sure the commas are right), and delete those marker lines. Then run `git add FILE` and `git rebase --continue`. To cancel and return to where you were, run `git rebase --abort`.
- Never use `git push --force` to get around the error. It overwrites what is on GitHub.
- After pulling, check that the `CNAME` file still contains `cosmos.ckyr.us` and that the custom domain is still set in Settings, Pages. If you removed the domain in the settings, GitHub deleted the file: enter the domain again in the settings (GitHub creates the file again), run `git pull --rebase`, and then continue.
- Optional: run `git config pull.rebase true` once, so a plain `git pull` always works this way. Running `git pull --rebase` before every push is harmless: if nothing changed on GitHub it does nothing.

GitHub rebuilds the site by itself after each push, and the change is live in about a minute. There is no separate publish step. Refresh the page to see it. Deleted photos remain in git history, so the repository slowly grows.

### Use cosmos.ckyr.us (Cloudflare DNS)
1. Push the project with the `CNAME` file (already contains `cosmos.ckyr.us`).
2. On GitHub: repository Settings, Pages, Custom domain, enter `cosmos.ckyr.us`, Save. Changing or removing the custom domain later makes GitHub commit to your repository (it adds or deletes the `CNAME` file), so use Option 2 under "Publishing updates" for your next push.
3. In the Cloudflare dashboard, open the DNS records for ckyr.us and add: Type `CNAME`, Name `cosmos`, Target `YOUR-USERNAME.github.io` (without the repository name), Proxy status "DNS only" (grey cloud). If a record named `cosmos` already exists, delete it first.
4. Back in GitHub Pages settings, wait for the DNS check to succeed, then tick "Enforce HTTPS". The certificate can take up to an hour.
5. Optional: you can then turn Cloudflare's proxy (orange cloud) on if you want Cloudflare caching. If you do, set Cloudflare's SSL/TLS mode to "Full".
6. Optional: verify ckyr.us in your GitHub account settings (Settings, Pages, Add a domain) so nobody else can claim subdomains of it.

### Changing the web address later (for example from atlas.ckyr.us to cosmos.ckyr.us)
A GitHub Pages site has only one custom domain, so the old address stops working once you switch. Do the steps in this order:
1. On GitHub: repository Settings, Pages, Custom domain. Replace the old domain with the new one and Save. GitHub commits the new `CNAME` file. (The `CNAME` file holds just the domain on one line. You can also edit it yourself and push; the settings page and the file are two ways of changing the same thing.)
2. In Cloudflare, open the DNS records for ckyr.us and add: Type `CNAME`, Name `cosmos` (the new subdomain), Target `YOUR-USERNAME.github.io`, Proxy status "DNS only" (grey cloud).
3. Back in GitHub Pages settings, wait for "DNS check successful", then tick "Enforce HTTPS". A new certificate is issued for the new name, which can take up to an hour. Until then the new address may show a certificate warning.
4. Delete the old DNS record (`atlas`) in Cloudflare. Do not leave an unused subdomain pointing at GitHub Pages, because someone else could claim it.
5. On your computer run `git pull --rebase` to get GitHub's commit with the new `CNAME` file, then push your changes as usual (Option 2 under "Publishing updates").
6. Old links stop working. If you have shared the old address, a redirect rule in Cloudflare can forward it to the new one.
If you host on the Raspberry Pi instead, change the hostname of the route in your Cloudflare tunnel (section 7) and delete the old route.

## 7. Option B: Raspberry Pi

This assumes Raspberry Pi OS with SSH enabled, and `cloudflared` already running as a Cloudflare Tunnel connector.

### Set up the web server (once)
On the Pi:
```
sudo apt update && sudo apt install -y nginx rsync
sudo mkdir -p /var/www/atlas && sudo chown $USER /var/www/atlas
```
Create `/etc/nginx/sites-available/atlas` (for example with `sudo nano`) containing:
```
server {
    listen 8080;
    server_name _;
    root /var/www/atlas;
    index index.html;
    access_log off;                       # fewer writes to the SD card
    location /photos/ { add_header Cache-Control "public, max-age=604800"; }
    location /data/   { add_header Cache-Control "public, max-age=604800"; }
    location = /catalog.json { add_header Cache-Control "no-cache"; }
}
```
Then:
```
sudo ln -s /etc/nginx/sites-available/atlas /etc/nginx/sites-enabled/atlas
sudo nginx -t && sudo systemctl reload nginx
```

### Publish and update
From your computer, in the folder that contains the project folder (Mac or Linux; on Windows use WSL or WinSCP):
```
rsync -av --delete --exclude .git --exclude import --exclude tools --exclude README.md --exclude CNAME --exclude .gitignore atlas/ PI_USER@PI_ADDRESS:/var/www/atlas/
```
Use this same command for the first publish and for every update after you add or remove photos. It only copies what changed. Test on your home network at `http://PI_ADDRESS:8080`.

### Use cosmos.ckyr.us (Cloudflare Tunnel)
Because your domain and the tunnel are both on Cloudflare, no manual DNS record is needed.
1. In the Cloudflare dashboard go to Networking, Tunnels, and select your existing tunnel.
2. Under Routes choose Add route, then Published application.
3. Hostname: subdomain `cosmos`, domain `ckyr.us`. Service URL: `http://localhost:8080` (use `http://PI_ADDRESS:8080` if cloudflared runs on a different machine than nginx).
4. Save. Cloudflare creates the DNS record for you and serves the site over HTTPS.
If your tunnel is configured with a local `config.yml` instead, add an entry above the final catch-all rule, `- hostname: cosmos.ckyr.us` with `service: http://localhost:8080`, then run `cloudflared tunnel route dns YOUR-TUNNEL-NAME cosmos.ckyr.us` and restart cloudflared.

### Notes on the SD card
Serving a static site is mostly reading, which SD cards handle fine. Failures come mainly from heavy writing (logs, swap) and sudden power loss. The `access_log off` line above avoids most writes. A good-quality or high-endurance card, or a small SSD, and a clean shutdown help further. Keep your project folder on your computer as the master copy, so a dead card only means reinstalling and running the rsync command again.

## 8. Protecting the photographs
The site discourages casual saving: no right-click menu or dragging on photos, and the large view is a background image rather than a normal image. This cannot stop determined people, because any image a browser shows can be saved with developer tools or a screenshot. The practical protections are showing a smaller copy (use `--max-size 1600`), and adding a watermark (ask Claude to add this option). The website only ever contains the resized copies, never your originals.

## Using the site
**Cosmos tab.** Drag to look around, scroll or pinch to zoom, and click a photograph to open its details. The checkboxes at the bottom left switch Photos, Constellations, Names and Grid on and off (the grid starts switched on) (turn Photos off to read the constellation names behind them), and "Reset view" returns to the start. In the photo details, "Show on cosmos" flies to the photo's position.

**Gallery tab.** The search box at the top filters as you type, and the number of photographs shown sits to its right, followed by the total integration time of the deep-sky photographs shown (and of night-sky photographs made of several frames). Photos without a total integration time are not counted; hover over the number to see how many. It looks at the title, designation, subject, object type, phase, location, camera, telescope, filters, constellation, date, wiki text and distance, and understands catalog numbers such as `m31` or `caldwell 20`. Under it, the buttons **All, Deep Sky, Moon, Solar System and Night Sky** show one collection at a time (All is the default). The menus on the right change with the collection: Deep Sky and All offer Catalog, Type and Sort (including closest first by distance and by catalog number); Moon offers a Phase menu; Solar System offers an Object menu (Sun, Mercury ... Neptune); Night Sky offers a Type menu (Star trails, Milky Way and so on). A menu only appears when the collection has at least two different values to choose from. Moon, Planets and Night Sky are sorted by Newest or Oldest. Under each photograph the card shows the object details (for deep sky: the Messier or Caldwell number, then the designation, then the type), then the telescope or camera (with the total integration time for deep sky, and for night-sky photos made of several frames), then the date and the location. In the details panel, "How it was captured" (equipment, settings, frames, total integration time, software) comes above the "Wiki" text. For photos taken with a telescope it starts with Telescope, Focal length and (deep sky) Field of view, then Camera and Lens; for photos without a telescope, such as DSLR night-sky photos, it starts with Camera, Lens and Focal length. Aperture, ISO, Sub-exposure, Frames, Total integration time (not shown for Moon photos), Filters, Mosaic, Seeing, Direction and Software follow, with Software last. The lines and rows depend on the collection (see "Collections").

**Opening view.** The Cosmos tab opens centred on your photographs and zoomed so that about nine in ten of them are on the screen, whatever the size of the window (a phone opens more zoomed out than a wide laptop). It is worked out again each time the page loads, so it follows your collection as it grows; the few photos far from the rest, such as one in Hercules while the others are in Cassiopeia, may sit just off the edge until you drag. With fewer than three photos on the map it uses a fixed view of the northern sky instead.

**Constellation.** Deep-sky photographs show their constellation under Position in the details. `add_photo.py` works it out from the solved position whenever you leave `constellation` blank (it needs `pip install astronomy-engine`, the same package as the Moon calculations). For photographs already in your catalog, run `python3 tools/add_photo.py --constellations` once; it fills in only the ones that are empty, and then you publish `catalog.json` as usual.

**What is visible tonight.** The **Tonight** button at the bottom of the Cosmos tab opens a small panel. Choose a date, then type a latitude and longitude (north and east are positive, so New York is about 41 and -74) or press **Use my location**. Nothing is filled in until you do, and the location stays in your browser. The slider runs from sunset to the next sunrise and starts at the middle of the night. The map then shades the sky below the horizon, draws the horizon as a thin gold line, marks the point overhead, and fades photographs that are low or have set. Hovering over a photograph adds its height above the horizon. **Clear** turns it off. Times are shown in the time zone of the device you are using; the sky is always right for the place you typed. Positions are accurate to about half a degree, which is plenty for planning, and the Sun's rising and setting are counted at the usual 0.83 degrees below the horizon.

**Previous and next photograph.** With a photo's details open, the arrows at the edges of the picture, the left and right arrow keys, or a swipe left or right move to the previous or next photograph, in the order the Gallery is showing them (so filters and sorting apply). The arrows disappear at the first and last photograph, and the address in the browser follows along, so you can copy the link of whichever photo you are looking at.

**Reset in the Gallery.** The **Reset** button after the filters sets the collection, Catalog, Type, the extra collection filter, the search box and the sort back to their starting values (All, and Newest). It is dimmed when everything is already at its starting value.

**Links to photos and link previews.** Opening a photo changes the address in the browser to `https://cosmos.ckyr.us/p/ID/`, where ID is the photo's id (see `--list`). Copy that address to share it. Anyone who opens it lands on the Gallery with that photo's details open. The browser's Back button, Close and Escape close the details. The home address (`https://cosmos.ckyr.us/`) has a preview too.

When you paste either address into iMessage, WhatsApp, Slack and so on, the app shows a preview: the title, a line of details (designation, type, date, location) and a picture. Chat apps do not run the site's scripts, so they read all of this from the page's own head. `add_photo.py` prepares it:
- `index.html` holds the home page's preview tags between `<!--og-->` and `<!--/og-->`. Do not delete those two markers; the script fills in what is between them, using the address in the `CNAME` file.
- `p/ID/index.html` is a complete copy of `index.html` with that photo's title, text and preview picture, which opens the photo. It is a real page, not a redirect, because chat apps do not always follow redirects.
- `p/ID/preview.jpg` is the preview picture (1200 x 630): the photo, whole, on the night-sky background. `og.jpg` in the main folder is the home page's picture (the sky map with the site's name); replace it with your own picture of the same size if you like, and it will be kept.
- Everything in `p/` is rebuilt whenever you add or remove photos, and `python3 tools/add_photo.py --rebuild-pages` rebuilds it by hand. **Run it, then publish, every time `index.html` changes** (because each photo page is a copy of it), for example after replacing `index.html` from a backup or an update.
- Publish the `p` folder and `og.jpg` with the rest of the site (`git add -A` includes them; with the Raspberry Pi option the `rsync` command copies them).

Checking a preview: open `https://cosmos.ckyr.us/p/ID/preview.jpg` in a browser; you should see the picture. Chat apps remember what they found the first time they saw an address, sometimes for days, so a link that already showed no preview may keep showing none. Test with an address the app has not seen: add something to the end, for example `https://cosmos.ckyr.us/?x=1` (the page looks the same). If you rename a photo's id, old links to it open the Gallery without details.

**Stars.** About 41,000 stars are included. Only the brightest are drawn when the whole cosmos is in view, and fainter ones appear as you zoom in, so the view stays clean. Drawing stops at the first star that is too faint, so the extra stars cost almost nothing.

**Byline.** The name in "photos by ..." links to the Instagram page https://www.instagram.com/the.autobiography.of.light/ (opens in a new tab), so visitors can get in touch there. To change the link, look for `instagram.com` in `index.html`.

## 9. Solving on your own Raspberry Pi (instead of nova.astrometry.net)
nova.astrometry.net is free but sometimes slow or down. You can install the astrometry.net solver (the `solve-field` program) on your Raspberry Pi instead. `add_photo.py` sends each photo to the Pi over SSH, the Pi solves it in seconds, and only the position comes back. This is the recommended way to use the script: the Pi is the default solver once `tools/local_server.txt` exists, nova.astrometry.net is there when you ask for it with `--server nova`, and only the Pi's answer tells the script whether a photo is a mirror image (it then saves `"flip": true` by itself). Nothing runs all the time, so there is no port to choose, no docker, no systemd service and no Cloudflare setup: SSH is the only connection. The website itself is not affected.

(The astrometry.net project also has a full web service in docker, the same software as nova. It is a trial setup that is hard to build on a Pi, and this section replaces it. `--server http://ADDRESS` still works with such a server, if you ever run one.)

### Install it on the Pi
Run these on the Pi (over SSH). They use the astrometry.net packages of Debian and Raspberry Pi OS, so nothing is compiled:
```
sudo apt update
sudo apt install astrometry.net python3-astropy
```
`astrometry.net` is the solver, and `python3-astropy` is a helper it needs for reading star lists. The packages do not include the star maps you want, so the next section adds them. (There is also a Debian package `astrometry-data-tycho2` with older copies of the Tycho-2 maps. Do not install it: the 4100 series below replaces it. If you did, remove it with `sudo apt remove astrometry-data-tycho2 astrometry-data-tycho2-07 astrometry-data-tycho2-08 astrometry-data-tycho2-09 astrometry-data-tycho2-10-19`.)

### Index files: the 4100 series and the 5200 LIGHT series
Index files are the star maps the solver matches your photo against. astrometry.net recommends two series, and together they cover everything from a very small field to the whole sky:
- **4100 series** (Tycho-2 stars), scales 07 to 19, for photos wider than about 0.4 degrees. 13 files, about 355 MB in all.
- **5200 LIGHT series** (Tycho-2 plus Gaia stars), scales 00 to 06, for narrower photos. This series only goes up to scale 06; for wider photos you need the 4100 series, so install both. (A "scale -1" file also exists in the 5200 series; it is huge and only for tiny fields such as JWST images, so skip it.)

Download them on the Pi into `/usr/share/astrometry`, the folder the solver reads (it uses every `index-*.fits` file in it, with no setup and no restart):
```
cd /usr/share/astrometry
for n in 07 08 09 10 11 12 13 14 15 16 17 18 19; do
  sudo wget -nc https://data.astrometry.net/4100/index-41$n.fits
done
sudo wget -r -l1 --no-parent -nd -nc -A "index-5200-0[0-6]*.fits" https://portal.nersc.gov/project/cosmo/temp/dstn/index-5200/LITE/
```
The 4100 files are named `index-4107.fits` to `index-4119.fits`. The 5200 LIGHT scales 00 to 06 can come as one file per scale or in several pieces per scale (the names then end in a number); the last command takes all of them. If it downloads nothing, open that web address in a browser, look at the real file names, and download scales 00 to 06 one by one with `sudo wget -nc URL`. These are large downloads, so run them somewhere stable (or inside `tmux`). Check what you have with `ls -lh /usr/share/astrometry`.

### What sizes of photo these files can solve
Each scale holds "quads", small shapes made of four stars, of a certain size. astrometry.net's rule of thumb is to have quads that are about 10% to 100% of the width of your photo. So a scale solves photos from about its smallest quad size up to about ten times its largest quad size. This table applies that rule (the photo width is the width of the picture on the sky, not in pixels):

| Index file | Quad size | Photo width it solves |
|---|---|---|
| 5200 scale 00 | 2 to 2.8 arcmin | 2 to 28 arcmin (0.03 to 0.5 degrees) |
| 5200 scale 01 | 2.8 to 4 arcmin | 2.8 to 40 arcmin (0.05 to 0.7 degrees) |
| 5200 scale 02 | 4 to 5.6 arcmin | 4 to 56 arcmin (0.07 to 0.9 degrees) |
| 5200 scale 03 | 5.6 to 8 arcmin | 5.6 to 80 arcmin (0.09 to 1.3 degrees) |
| 5200 scale 04 | 8 to 11 arcmin | 8 to 110 arcmin (0.13 to 1.8 degrees) |
| 5200 scale 05 | 11 to 16 arcmin | 11 to 160 arcmin (0.18 to 2.7 degrees) |
| 5200 scale 06 | 16 to 22 arcmin | 16 to 220 arcmin (0.27 to 3.7 degrees) |
| 4107 | 22 to 30 arcmin | 22 to 300 arcmin (0.4 to 5 degrees) |
| 4108 | 30 to 44 arcmin | 0.5 to 7 degrees |
| 4109 | 44 to 60 arcmin | 0.7 to 10 degrees |
| 4110 | 60 to 85 arcmin | 1 to 14 degrees |
| 4111 | 85 to 120 arcmin | 1.4 to 20 degrees |
| 4112 to 4119 | 2 degrees up to 33 degrees | 2 degrees up to the whole sky |

(The quad sizes for scales 10 and above follow the steady steps of about 1.4 times per scale; the first ten match what the astrometry.net Debian packages list.)

In short: **with both series installed you can solve any photo from about 2 arcminutes (0.03 degrees) wide up to the whole sky.** Your Vaonis Vespera Pro photos, about 1 to 2.2 degrees wide, are matched by 5200 scales 04 to 06 and 4107 to 4111, so each has several files to choose from, which makes solving fast and reliable.

Arcseconds per pixel follow from the width: arcsec per pixel = width in degrees x 3600 / width in pixels. The script sends the solver a copy at most 2000 pixels wide, so a photo 1.4 degrees wide comes out at about 2.5 arcsec per pixel, like your Messier 15. The practical limits are not the pixel size but the stars: a photo needs at least about 10 to 20 clear stars. Very small fields of empty sky, heavy star removal and strong blur can fail even where the table says they should work.

If a photo fails on the Pi but works on nova, check its width against the table and make sure the matching files are in `/usr/share/astrometry`. More files make each solve a little slower, so do not add series you do not need (the 2MASS 4200 and ultraviolet 6000 and 6100 series are for infrared and ultraviolet photos). Remove a file you no longer want with `sudo rm`.

### Let your computer log in to the Pi without a password
`--all` solves many photos in a row. The script reuses one SSH connection for the whole run (not on Windows), so even a password or key passphrase is asked for only once per run. A key is still the more secure choice: a password can be guessed or stolen, a key cannot. Passwords also work; skip this step if you prefer to type the password once per run. On your computer (Mac, Linux, or Windows PowerShell):
```
ssh-keygen -t ed25519        (press Enter at every question; skip this if you already have a key)
ssh-copy-id pi@raspberrypi.local
```
Use your own Pi user name and address in place of `pi@raspberrypi.local` (a fixed IP address such as `pi@192.168.1.50` is more reliable). On Windows without `ssh-copy-id`, ask me for the two-line equivalent. Then check that `ssh pi@raspberrypi.local "solve-field --help | head -1"` prints a line without asking for a password.

### Tell add_photo.py about your Pi
On your computer, create a text file `tools/local_server.txt` whose only line is:
```
ssh:pi@raspberrypi.local
```
(with your own user and address). It is ignored by git. You can list several addresses, one per line, and they are tried in order: for example your Pi's home address first and its Cloudflare address (next section) second. Lines starting with `#` are ignored. The environment variable `ASTROMETRY_LOCAL_URL` can hold the same text instead. No key is needed. Your nova key in `tools/api_key.txt` stays as it is, for the fallback.

To solve on the same computer that runs the script (for example if you install astrometry.net with Homebrew or apt on your own machine), write `solve-field` instead of the `ssh:` line.

### Run it
| Command | What it does |
|---|---|
| `python3 tools/add_photo.py --all` | Uses only your Pi (the same as `--server local`). If the Pi cannot be reached or cannot solve a photo you get an error for that photo and nothing is added for it. The script never switches to nova by itself. |
| `python3 tools/add_photo.py --all --server nova` | Uses nova.astrometry.net, when you decide to. Mirror images are not detected. |
| `python3 tools/add_photo.py --all --server auto` | Optional: your Pi first, and nova if the Pi cannot be reached or cannot solve the photo. |
| `python3 tools/add_photo.py PHOTO.jpg --server ssh:pi@192.168.1.50` | Uses a Pi you name, just this once. |
| `python3 tools/add_photo.py --recheck` | Re-solves the photos already in the catalog on your Pi, flips the mirror images and reports photos whose position or rotation differs from the catalog. Add `--update` to correct them. |

To choose another default, set the environment variable `ASTROMETRY_SERVER` to `local`, `nova` or `auto` (Mac or Linux: add for example `export ASTROMETRY_SERVER=nova` to your shell profile). A photo that already has `ra`, `dec` and `width_deg` is never sent anywhere. The `hint` (object name) is passed to the Pi too, and speeds up solving. If a photo fails on the Pi but works on nova, it probably needs smaller index files (above).

### Away from home: SSH through your Cloudflare tunnel
The tunnel you already run on the Pi can carry SSH, so the Pi can solve photos from anywhere. Here you open the Pi's SSH to the internet through Cloudflare, so do the protection steps too.

**1. On Cloudflare (the Pi side).** In the Cloudflare dashboard go to Networking, Tunnels, and select your existing tunnel. Under Routes choose Add route, then Published application. Hostname: subdomain `ssh`, domain `ckyr.us`. Service type: SSH. URL: `localhost:22`. Save. (If your tunnel uses a local `config.yml` instead, add above the final catch-all rule `- hostname: ssh.ckyr.us` with `service: ssh://localhost:22`, then run `cloudflared tunnel route dns YOUR-TUNNEL-NAME ssh.ckyr.us` and `sudo systemctl restart cloudflared`.)

**2. On your computer.** Install the Cloudflare client: `brew install cloudflared` on a Mac, `winget install --id Cloudflare.cloudflared` on Windows, or the package from https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/ for Linux. Then add these lines to the file `~/.ssh/config` (create it if needed; on Windows it is `C:\Users\YOU\.ssh\config` and the ProxyCommand needs the full path of `cloudflared.exe` in quotes):
```
Host ssh.ckyr.us
  ProxyCommand cloudflared access ssh --hostname %h
```
If you already ran `ssh-copy-id` for the home address, the same key works here. Test with `ssh pi@ssh.ckyr.us`.

**3. Tell add_photo.py.** Put both addresses in `tools/local_server.txt`, home first:
```
ssh:pi@192.168.1.50
ssh:pi@ssh.ckyr.us
```
At home the first one answers in a second. Away from home it fails fast and the second is tried through Cloudflare. If both fail you get an error; use `--server nova` yourself if you want nova instead (or `--server auto` to let the script do that).

**4. Protect it.**
- On the Pi, allow keys only: once your key works, set `PasswordAuthentication no` in `/etc/ssh/sshd_config`, then `sudo systemctl restart ssh`. Keep a second SSH window open while you do this, so a mistake does not lock you out.
- In the Cloudflare dashboard go to Zero Trust, Access, Applications, add a self-hosted application for `ssh.ckyr.us`, and allow only your own email address. Then, before a batch away from home, sign in once with `cloudflared access login https://ssh.ckyr.us`; a browser opens, and the login lasts for the session length you set on that application (24 hours by default). Without this step cloudflared may open a browser login in the middle of the batch, and the script waits for it (up to 10 minutes) before giving up on that address.

## 10. In the Cosmos tab: many photos close together
Photos too small to show at true size appear as thumbnails. Neighbouring thumbnails merge into one marker with a count badge. Clicking it zooms in to separate different objects, or opens a list when the photos are of the same object. Zoomed in, photos are drawn at their real size and rotation.

**Overlapping photos.** Where photos overlap, the smaller field is on top by default. Move the pointer over a photo and it comes to the front with a white outline, so you can see all of it, and moving away puts it back. Only the real outline of a photo counts, not a circle around it. **Identical frames** (the same place and size, for example two versions of the same shot) hide each other, so the top one shows a round count badge in its corner. Hover over the badge, or tap it on a phone, to open a list with a thumbnail of each photo and click one to open it. Pointing at a photo in that list brings it to the front on the map with the white outline, so you can compare identical frames one after the other (on a merged thumbnail, the marker shows that photo's thumbnail). The same badge appears on merged thumbnails when zoomed out. Touch screens have no hover, so tapping a photo opens it as before.

## 11. The Planner tab: what can I photograph from my own yard?

The Planner shows which objects are above **your** horizon (trees, roofs and all) on a chosen night, how long, and where they cross the sky. Everything is calculated in the browser from the object list in `data/objects.json` (the files are `planner.js`, `trace.js` for the camera trace, and `firebase-config.js` for sign-in); nothing about your location is part of the website's files.

**First use.** Open the Planner tab and press **Add a location**. Give it a name, the latitude and longitude (north and east are positive; **Use my location** fills them in), and the time zone. Then draw your horizon: drag across the picture to trace the top of the trees and buildings (compass direction across, height up; north at both ends, east at one quarter, south in the middle). **Smooth**, **Raise/Lower**, **Erase** and **Flat horizon** help, and **Import** reads a saved horizon (.json) or a text file with one "azimuth, altitude" pair per line. You can keep several locations (front yard, back yard, a dark site); each has its own horizon.

**Choosing a night.** Pick the date and what dark means (astronomical night, nautical twilight, or sunset to sunrise). **Only between** limits the counting to a window of the night, for example 9 pm to 1 am (a window that crosses midnight works). The line above the list shows when it is dark at your location.

**The list.** Every object gets its **usable hours**: time clear of your obstructions, above the minimum altitude, and below the altitude limit. The limit is for Alt/Az mounts that cannot follow an object near the zenith; it starts at 80 degrees and you can change it (set 90 to ignore it). Objects that pass above the limit are marked in red with the hours spent there, and a checkbox leaves them out. A green tick means the object is in one of your own photographs, read from your photo catalogue (by name, or because it lies inside the picture). Filters: catalogue (Messier, Caldwell, NGC, IC, Sharpless, Barnard), type, brightness, size, hours, not yet photographed or already photographed, and size against your frame. The search box finds names such as M31, NGC 7000, Pacman or Sh2-190, and Enter opens the first match. Objects with no usable hours at the selected location tonight are hidden, unless you tick "Also show objects with no usable hours" or search by name. "Leave out objects that pass above the limit" hides those that go above the altitude limit.

**One object.** The round map has the point overhead in the middle, north at the top and east on the left, as you see the sky looking up. It shows your horizon, stars and constellation lines, the right-ascension and declination grid, the celestial pole, and the object's path through the night: **yellow** where it is clear, **red** above the altitude limit, **grey and dashed** where an obstruction hides it. Move the slider to see the sky at any time. The chart under it shows the height through the night against what stands in the way in that direction. Hour marks use the location's own time zone.

**Tracing your skyline with an iPhone or iPad.** In the location editor, press **Trace with camera** (fill in the latitude and longitude first). It works on an iPhone, an iPad and most Android phones, in Safari or Chrome, on the real website (the camera and motion sensors need https). Steps:
1. Stand where the telescope goes and press **Start camera and sensors**. Allow the camera and "Motion & Orientation Access" when asked.
2. **Calibrate.** The phone's compass is only a first guess, often off by 10 degrees or more. In daylight, point the red crosshair at the Sun and press **Calibrate on the Sun** (the picture will glare white; never look at the Sun with your own eyes). At night press **On Polaris** with the crosshair on it. The page knows exactly where the Sun and Polaris are for your location and the time, so it fixes the compass and the height.
3. Press **Start tracing** and slowly turn on the spot, keeping the crosshair on the top edge of whatever blocks the sky (where nothing blocks, on the horizon). The strip under the picture fills in as you go; green marks show the directions already traced. Press **Stop** when you have been all the way round; **Undo last sweep** removes a sweep that went wrong, and you can sweep an area again to replace it.
4. Press **Calibrate on the Sun** again now and then (or at the end): the message tells you how far the direction had drifted, which is the error of your trace.
5. Press **Done**. The trace is saved in the editor under **Saved camera traces** (and, if your horizon was still flat, also used as the horizon). Check it on the drawing, fix anything by hand, smooth it, and press **Save**.

**Magnetic north is corrected automatically.** When the trace starts, the page asks for your GPS position (or falls back to the saved location), works out the magnetic declination with the World Magnetic Model 2025 (valid to 2029, stored in `data/wmm.json`), and adds it to the compass reading. Calibrating on the Sun or Polaris still overrides it and is more accurate, because it also removes the phone's own compass error.

**Several traces per location.** Every trace is kept with a label: green for Sun or Polaris calibrated, amber for compass only or drifted by more than 2 degrees, red for not calibrated. Tick the traces you trust (calibrated ones start ticked). Each ticked trace is drawn in its own colour on the picture, and below the list the page says how much each pair differs and whether one looks turned sideways (a sign of a compass error). **Use ticked traces for the horizon** averages them (or takes the highest value) and fills the horizon; directions nobody traced keep their old value. Averaging two calibrated traces from different devices is the best result available: it reduces random error, though not an error both share. The traces sync with the location through your account. Up to 12 are kept per location.
Hold the phone upright, as if taking a photo, and do the trace in daylight so you can see the edges. Pictures from the camera stay on the device: only the horizon numbers are kept. The editor itself (drawing with a finger, import, export) works on the iPhone and iPad too, so you can touch up a trace on the bigger screen. Once you are signed in (below), the locations are the same on all your devices.

**Telescope specifications.** The Edit dialog also holds an optional minimum and maximum altitude per telescope. Picking a telescope fills in the Minimum altitude and Altitude limit filters (a telescope with them empty leaves the filters alone). The detail panel draws the minimum altitude as a blue dashed line (graph and dome) next to the red maximum, and the time slider reads time, altitude, azimuth (compass direction) and whether the object is clear, behind an obstruction, below the minimum or above the maximum.

**Frames.** **Edit** next to Frame saves the field of view (width by height in degrees) of a telescope or camera. The list then shows each object as a percentage of the short side of the frame, and you can show only objects that fit (10 to 90 per cent), those too big for one frame (a mosaic), or those too small. Each telescope also has a mosaic limit for width and for height (frame widths and heights, 2 and 2 unless you change them, for example 1.8 for a telescope that manages 1.8 times its frame). The mosaic, "fits or mosaic" and "too big" choices, the percentages in their names and the frame part of the score all follow the limit of the telescope chosen. Sizes are the long axis of each object as listed in the catalogue; they are a guide, since very faint outer parts are not counted.

**Keeping the Planner out of sight.** The Planner tab is hidden for visitors. To show it on one of your devices, open `https://cosmos.ckyr.us/#planner` once; the tab then stays visible on that device (it is remembered in the browser, not in the repository). Save that address as a bookmark or a Home Screen icon on your phone and it opens straight into the Planner. The link "Hide the Planner tab on this device" at the bottom of the Planner switches it off again. Nothing private is in the repository: your locations and horizons live only in your browser and your Google account.

**Moon and planets.** The Planner has two sub-tabs. *Moon and planets* uses the same location, horizon and date as the deep-sky tab: tonight's height and direction chart (the grey area is your horizon in the direction the object is in, the line turns grey when it is behind it), the coming days (including hours above your horizon after sunset) and the visibility calculator, which now counts an object as visible only when it clears the horizon you drew (plus any extra clearance you add). The file is `solar.js`.

**Several sites at once.** Under the location list, press the site names to count the usable hours at those sites too. Each row then shows the hours per site (the best one in bold), and the order and the "at least ... usable hours" filter use the best site. The sky dome still draws the main location.

**Through the year.** Select an object and scroll to "Through the year": tick any of your locations to draw one line each, with the usable hours of every night of the year. It is calculated in your browser; nothing is downloaded.

**Order of locations.** The Order button next to New lets you move locations up and down or sort them A to Z. The order is saved with your account.

**Planning a night: filters, Moon and score.** Next to the date the Planner shows the Moon's phase and how much of it is lit at the middle of that night, and when it rises or sets. *Best month* filters to objects whose best month (the month with the most usable hours at the chosen location, worked out with your horizon) is the one you pick, or within one or two months of it. *Frame* offers Fits (10 to 90% of the short side of the frame), Mosaic (90 to 200%), Fits or mosaic (10 to 200%), Too small, Too big and a custom range in percent.

Each row shows a **BB / NB / BB+NB** tag (broadband, narrowband or either), chosen only from the object type: galaxies, clusters, reflection and dark nebulae are BB; HII regions, emission nebulae, supernova remnants and planetary nebulae are NB; nebulae with clusters and unclassified nebulae are BB+NB. The Moon line shows a pass or fail mark for **Ha/SII, OIII and LRGB** on the chosen night, then a rating (good, fair or poor) for the filter that counts for that target (LRGB for BB, Ha/SII for NB, the better of the two for BB+NB). A filter fails when the Moon is up while you shoot and closer than a minimum distance that grows with how much of the Moon is lit: roughly 17 + 38 x lit fraction degrees for Ha/SII, 11 + 82 x lit fraction for OIII (a Moon below 10 degrees is ignored for OIII) and 35 + 84 x lit fraction for LRGB. These numbers were fitted to Telescopius's check marks for thirteen targets over 19 nights of December 2026 and agree with about 98% of them. They are an approximation, not Telescopius's own code. "Poor" always means the main filter fails; "fair" means it passes by less than 15 degrees; "good" means it passes by more, or the Moon is down. The row also shows the closest and farthest distance from the Moon and the hours when the Moon is down.

The **score** (0 to 100) is a weighted average of: usable hours (30), fit in the frame (20; full marks for 10 to 90% of the frame, falling quickly below 10%, a small loss from 90 to 180% and a steep one above 180%), Moon (20), height in the sky (10), brightness as surface brightness (15) and not yet photographed (5). Open *Score weights* in the filters to change them (only the proportions matter). They are saved with your Planner settings and sync with your Google account. A factor with no data for an object (for example no size) is left out for that object. The detail panel shows each factor.

The frame you pick under Frame, like your location, is remembered on this device and synced with your Google account, so the Planner opens with it selected.

**Weather, capture window and pictures.** Above the dome, the Planner shows a forecast card for the chosen night: a one-line summary (average cloud and the longest clear stretch), an hour-by-hour strip, and, when you press *More*, hourly high, mid, low and total cloud, temperature, dew gap, humidity, visibility, gusts and rain chance, plus a list of the next seven nights with cloud, clear hours and Moon. Click a night in that list to plan it. The forecast comes from [Open-Meteo.com](https://open-meteo.com/) (free, no key, CC BY 4.0). Your browser asks Open-Meteo directly, sending only the location's coordinates rounded to 0.01 degree; nothing is stored in the repository. You can choose the model (Open-Meteo's best match, ECMWF IFS or DWD ICON) and metric or imperial units; both choices sync with your Google account. Forecasts are cached for 30 minutes on the device.

The *Capture window* at the top (it used to be called "Only between") limits the hours that count as usable. *Clear hours* fills it in from the forecast (the longest stretch with total cloud at or below 30%); *Whole night* removes it. Usable hours, the list order and the score all follow the window. The score is multiplied by a hours gate: an object with less than 1.5 usable hours in the window (or the night) loses up to 85% of its score, so an object that only rises after your clear hours ends up near the bottom.

The detail panel shows a *Sky survey picture* of the target: DSS2 colour from CDS Strasbourg through the hips2fits service, loaded only for the object you select, with your frame drawn as a yellow rectangle (click the picture to turn it 90 degrees). Nothing is added to the repository.

**Sharpless objects and other names.** The Planner includes the 313 Sharpless (Sh 2) regions. Where a Sharpless region is the same thing as an NGC, IC or Caldwell object (Sh 2-142 is NGC 7380, the Wizard Nebula), the Sh 2 number and its common name are added to that object, so a search for either finds it, the object shows "Also known as" in its details, and a photo catalogued as SH2-142 counts as photographed. All the other common names OpenNGC lists are searchable too. The Sharpless data (CDS VizieR VII/20, Sharpless 1959) is kept in `tools/extra_data/`, with the list of nicknames in `sharpless-names.csv`; run `python3 tools/build_objects.py` to rebuild `data/objects.json`. Credits: OpenNGC (CC BY-SA 4.0) and the Sharpless catalogue as distributed by CDS; both are credited at the bottom of the Planner.

**Saving, and your account.** Without any setup, locations, horizons and frames are saved in this browser only. To keep them in your Google account and use them on your phone, iPad and computer, set up sign-in once (it works the way the stringing app does, with Firebase):
1. In the Firebase console, open the project of your stringing app. **Authentication > Settings > Authorized domains > Add domain**: `cosmos.ckyr.us`. (Google sign-in is already switched on there.)
2. **Project settings > General > Your apps**: add a web app (or use the existing one) and copy its `firebaseConfig`. Paste it into `firebase-config.js` in place of `window.PLANNER_FIREBASE = null;`, like this: `window.PLANNER_FIREBASE = { apiKey: "...", authDomain: "...", projectId: "...", appId: "..." };` These settings are not secret.
3. **Firestore Database > Rules.** Add this block next to your existing rules, inside `match /databases/{database}/documents { ... }`, and keep everything that is already there so the stringing app is not affected:
   ```
   match /plannerUsers/{userId} {
     allow read, write: if request.auth != null && request.auth.uid == userId;
   }
   ```
   Press **Publish**. This is what makes the data private: only the signed-in owner can read or write their own document.
4. If the API key of that Firebase project is restricted to certain websites (Google Cloud console > APIs and services > Credentials), add `https://cosmos.ckyr.us/*` to the allowed referrers.
5. Publish the site. In the Planner tab press **Sign in with Google to keep it in your account**. This device's locations are merged with what is already in your account (the newest edit of each location wins), and from then on changes are saved automatically. Deleting a location removes it everywhere.

Your latitude and longitude are never written into any file of the website; they live in your browser and in your own Firestore document.

**Updating the object list.** `data/objects.json` is made by `python3 tools/build_objects.py` from OpenNGC (about 6,900 objects: nebulae, clusters, and galaxies that are bright or big enough to matter, with sizes, magnitudes, Messier and Caldwell numbers). It downloads OpenNGC once into `tools/openngc/`. Extra catalogues (Sharpless, Barnard) are read from CSV files in `tools/extra/` with the columns `id;name;type;ra_deg;dec_deg;mag;major_arcmin;minor_arcmin;constellation`; run the builder again after adding one. Positions are moved from the year 2000 to the date you are planning, and agree with the Astronomy Engine library to a few thousandths of a degree.

## The Reports sub-tab (Planner)

Reports answers "which of my targets can I shoot, in which month, from which site?" Open Planner, then Reports.

1. Set the object filters (catalogue, type, size, frame fit, photographed or not). The Reports tab uses the same filters as Deep sky objects, except the best-month, hours and skip rules.
2. Choose the sites (as many as you like), the Moon mode, and the other options.
3. Press Generate report. Nothing is calculated until you do, and a yellow banner says when filters changed after the last run.

Each cell is the usable hours on the best night of that month. It is not an average and not a monthly total. Hours follow your capture window, altitude limits, horizon and "Dark means" setting. The year is the one in "Night of".

Moon: the purple bar under a cell is the share of that month's nights the Moon spoils for the object. A hatched cell with a moon sign means the object is up but the Moon spoils every night. "Ignore" shows the hours without the Moon. Column heads show the new and full Moon day of each month.

Views: Best of the chosen sites, Each site (one row per object and site), and Compare two sites (blue and orange show the difference). Calendar lists the top targets for each month and site, ranked by best-night hours (you choose how many, and whether a target appears only in its best month). Year: leave it empty to use the year in "Night of", or type another year; the Moon dates change from year to year. The season filter keeps objects with at least N months of at least H hours. CSV buttons save one row per object or one row per month. Print or PDF gives a light page.

Limits: up to 1,500 objects per report (narrow the filters if you see a message). With 100 or more objects every third night is sampled, which keeps it fast. Nothing about your sites is stored in the repo.

## Custom lists (Planner)

Make your own lists of targets, such as "my favorite targets", and use them as a filter. Lists are saved in your browser and in your own Google account (the same place as your locations and telescopes), so they sync between devices. They are never written into the public repo.

- **Add or remove one object:** the star beside an object in the list, or the Lists button in the object's details, opens a menu with a checkbox for each list and a box to make a new list.
- **Add many at once:** set your filters, then press "Add all N shown to a list" above the results. With one list ticked in the filters, "Remove all shown from ..." takes the shown objects out of it.
- **Use a list as a filter:** the My lists block in the filters. Tick one or more lists to see objects in any of them, combined with all other filters. "Not in any custom list" shows objects you have not put in a list yet. Reports uses the same filters.
- **Manage lists:** rename, delete, or edit a list as text (M31, NGC 7000, IC 1396), and copy it out as text.

A list stores the objects as they are when you add them. It does not change when your filters or photos change. If you edit the same list on two devices before they sync, the newest edit of that list wins.

## Which objects count as photographed (Planner)

An object counts as photographed when one of your photos is named after it (the designation, Messier or Caldwell number in the photo's file). Other objects that only lie inside the frame of a photo, such as M32 and M110 in an Andromeda photo, are marked "in frame of ..." in the list and are not counted as photographed, for the filter, the score or your reach. A photo with no designation counts for everything inside its frame.

## Imaging type, Moon filter and filter counts (Planner)

**Imaging type** keeps only broadband targets (galaxies, clusters, reflection and dark nebulae), narrowband targets (emission nebulae, HII regions, supernova remnants, planetary nebulae), or targets that can be shot either way (clusters with nebulosity, general nebulae). "All target types" ticks or clears the three boxes together. With none ticked, nothing is excluded.

**Moon is OK for** removes only the targets for which the Moon turns a ticked filter (broadband LRGB, OIII, Ha/SII) red on the chosen night, over your capture window. These are the red crosses in each row. Green ticks, including borderline ones, are kept. It uses the active location's Moon data and does not apply to Reports, which has its own Moon settings. To see only targets that suit the way you shoot, combine it with Imaging type (for example Narrowband plus OIII and Ha/SII).

**Star clusters and the Moon.** Open clusters, globular clusters and asterisms are bright, so the Moon matters much less for them. They are not judged by the LRGB, OIII and Ha/SII rules. They only need a minimum distance from the Moon of 30 degrees plus 30 degrees times the lit fraction (30 at new Moon, 45 at half, 60 at full). Time when the Moon is up and closer than that is not counted as usable time, so the usable hours are lower, and the Moon line in each row (and "Moon that night" in the detail panel) lists the clock times when the cluster is clear of the Moon and when it is too close, with the Moon's distance at each end, the hours lost and how close it gets. The time range in the row is when the cluster is above your horizon; the "Clear" times are when you can shoot it. This also applies at the other sites when you compare locations. A cluster only gets a red cross in the Moon filter when none of your window is left.

**Counts** beside each catalogue and type show how many of its objects match all the other filters, out of all the objects in it (for example 80 / 110 for Messier).

The Messier catalogue is complete at 110: M40, M73 and M102 (NGC 5866) are added by `tools/build_objects.py`.

## Ease of capture (Planner)

Each target gets an ease label: Easy, Moderate, Challenging, Very hard or Out of reach. It is based on the mean surface brightness of the target (calculated from its magnitude and size), adjusted for:

- **Your sky:** set the Bortle class (1 to 9) in each location's settings. Without it, the scale for a Bortle 4 sky is used.
- **The filter:** narrowband targets get an allowance of 3 magnitudes (1.5 for targets that can be shot either way) and are much less affected by light pollution.
- **Your telescope:** the scale is built for a 50 mm aperture (a Vespera Pro). Enter the aperture (mm) in the telescope settings and the scale shifts by 2.5 x log10 of the diameter ratio (twice the aperture is about 0.75 mag, a quarter of the exposure time). "Extra sensitivity" (all targets) and "Extra for narrowband targets" in the same dialog are added on top. Your own photos are NOT used in the calculation, because the hours you spent depend on weather and mood. "Check the scale" in the telescope settings lists your photographed targets with the calculated estimate against the hours you used, biggest disagreement first, for information only.
- **The filter:** choose the easiest label you accept, and untick "Keep objects with no brightness data" to hide every object that has no rating at all (no magnitude or size in the catalogue), whatever the label filter says.
- **The result:** a label (Easy to Out of reach) and a range of exposure time for a good result, from the mean surface brightness (about 3 hours at the Moderate/Challenging edge, 4 times longer for every magnitude fainter, never below half an hour). The range is a factor of 1.7 either way, or 3 for large or mixed objects (marked low confidence). Corrections built into the scale for physical reasons: large diffuse nebulae and remnants are measured over their brightest 20 arcmin only (they are patchy); clusters with nebulosity get 2.5 mag added (the catalogue magnitude is mostly their stars); narrowband gets an allowance of 3 mag (1.5 for targets that can be shot either way); star clusters are judged by magnitude.

Star clusters (open and globular clusters, asterisms) are resolved into stars, so they are judged by their magnitude instead, and sky darkness matters little for them. Photos with no recorded exposure are assumed to be 1 hour when your reach is calculated.

The label shows in each row and in the details. Sort by "Easiest to capture", or filter with "Ease of capture" in the filters (and choose whether to keep objects with no magnitude or size). The score's former "Brightness" factor is now "Ease of capture", with the same weight, so saved weights carry over. The label uses the active location and telescope, and the filter also applies in Reports.

## Speed on desktop computers
The Milky Way is drawn by the graphics card (WebGL), at the full resolution of your screen, so dragging and zooming stay smooth even in a large window. The page also redraws at most once per screen refresh however many mouse or trackpad events arrive, and it draws the constellation names with a thin dark outline instead of a blurred shadow, which is much cheaper. If a browser has no WebGL, or it fails, the page quietly falls back to the slower drawing on the processor, which is what older versions always used.
- Add `?fps` to the address (for example `https://cosmos.ckyr.us/?fps`) to show a small readout of redraws per second, milliseconds per redraw and whether the Milky Way is drawn by the GPU or the CPU.
- Add `?gl=0` to force the processor drawing, to compare the two.

## Changing the Milky Way image
Two ready-made versions of `data/milkyway.jpg` exist: option A (4096x2048, about 0.7 MB) and option B (6144x3072, about 1.3 MB, more detail but about twice the memory in the browser, roughly 75 MB). To switch, copy the one you want into the `data` folder, name it exactly `milkyway.jpg` (replacing the old one), and push. To make visitors and your own browser pick up the new image immediately, also change `const V='6'` in `index.html` to a new value such as `'7'`. Test option B on your phone before publishing it: if the Milky Way background disappears there, go back to option A. When you stop moving, the page redraws the Milky Way at a higher quality, so it looks sharper at rest than while dragging.

## Wiki text and credits
Crediting a source does not give you permission to copy it. Text on websites such as Telescopius is normally protected by copyright, and I could not find their terms of use to check what reuse they allow. The safest approach is to use such pages as reference and write the wiki text in your own words, or to ask the site for permission. Facts such as distances and sizes are free to use; the wording is what is protected. If you do adapt text that comes with a licence that allows it (Wikipedia text is CC BY-SA 4.0, which requires credit and that your adaptation is shared under the same licence), put the credit in the `story_credit` field and it appears under the wiki text. There is no need to add anything to the site-wide credits for the wiki text.

## Updates and browser caching
Browsers keep copies of files, which is why a refresh was needed while you tested locally. Visitors to the finished site are much less affected: the catalog is always re-checked, every photo's address carries a version number that changes when you add or replace it, and the sky data carries a version in `index.html` (`const V`). Change that value if you ever replace `data/milkyway.jpg` or `data/sky.json`. GitHub Pages also tells browsers to keep files for only about ten minutes, so new photos normally show up within that time with a normal reload. If you later switch on Cloudflare's proxy, purge its cache from the Cloudflare dashboard after publishing changes to existing files.

## Backups and restoring
- **What a full backup zip contains.** The whole site except your private files: it does **not** include your real `catalog.json` or any copy of it (`your-catalog-...json`), your photos folder contents beyond the samples, `tools/api_key.txt`, `tools/local_server.txt`, `tools/local_api_key.txt`, `tools/openngc/` and `import/`. (`tools/catalog.json` is different: it is the built-in object list the tools use, and it is included.)
- **Restoring from a backup zip.** Copy the files over your project folder, **but keep your own `catalog.json` and your `photos/` folder**; if you ever lose your catalog, it is in your GitHub repository (the last pushed copy) or in your own copy. Without a `catalog.json`, `add_photo.py` starts a new empty one. Then run `python3 tools/add_photo.py --rebuild-pages`, and commit and push.
- **Rebuilding the Planner's object list.** `python3 tools/build_objects.py` downloads OpenNGC again into `tools/openngc/` and merges the Sharpless data from `tools/extra_data/`. You only need it to change the object list.
- **Backups with git** are the safest way to keep your real catalog and photos: commit before each big change and tag it (`git tag backup-DATE`), as described in `BACKUP-NOTES.txt`.

## Data credits
- `data/sky.json` is derived from d3-celestial by Olaf Frohn (BSD-3-Clause, https://github.com/ofrohn/d3-celestial): about 41,000 stars down to magnitude 8, constellation lines and names. Fainter stars appear as you zoom in.
- Moon, Sun and planet calculations use Astronomy Engine by Don Cross (MIT licence, https://github.com/cosinekitty/astronomy). It runs on your computer when you import a photo; nothing from it is published on the website.
- Background information about objects comes from Wikipedia (https://www.wikipedia.org) and Telescopius (https://telescopius.com). Rewrite it in your own words, or use it under its licence, as described under "Wiki text and credits".
- Light pollution (Bortle) values: https://lightpollutionmap.app.
- `data/milkyway.jpg` is made from the Milky Way background of Deep Star Maps 2020 by NASA's Scientific Visualization Studio (https://svs.gsfc.nasa.gov/4851), tone-mapped, cleaned of faint-star grain and resized (4096x2048 or 6144x3072, see "Changing the Milky Way image") with RA 0h at the left edge.
- `data/objects.json` (the Planner's object list) is derived from OpenNGC by Mattia Verga (CC-BY-SA 4.0, https://github.com/mattiaverga/OpenNGC), with sizes and magnitudes.
- The Sharpless (Sh 2) data in `tools/extra_data/` is the catalogue of HII regions by S. Sharpless (1959, Astrophysical Journal Supplement 4, 257), as distributed by the Centre de Données astronomiques de Strasbourg (CDS) through VizieR, catalogue VII/20. The nicknames in `sharpless-names.csv` are added by hand.
- `tools/catalog.json` is derived from OpenNGC by Mattia Verga (CC-BY-SA 4.0, https://github.com/mattiaverga/OpenNGC): object types and Messier and Caldwell numbers.

### Planner on phones and iPad portrait

Below 700 px wide (phone portrait) the Planner shows one panel at a time, chosen from a bar at the bottom: Filters, List, Target, Weather. Picking an object jumps to Target. Between 700 and 1100 px (phone landscape, iPad portrait) the list is on the left and the target on the right, each scrolling on its own, and the filters open from a Filters button as a slide-over panel. Above 1100 px (iPad landscape, desktop) nothing changes. On small screens the night settings (dark means, capture window, and so on) sit behind a "Night settings" button.

In the Planner list, the green check mark on a photographed object is a link ("✓ photo") that opens the first matching photo in the Gallery.

**Dark nebulae (LDN and Barnard).** The Planner includes 1,228 clouds from Lynds' Catalogue of Dark Nebulae (LDN, 1962): every cloud of at least 0.02 square degrees (about 9 arcminutes across) and every cloud that has a Barnard number. Barnard numbers are shown as other names, so searching "B 150" finds LDN 1082. The size is the diameter of a circle with the cloud's area, so long thin clouds look smaller than they are. LDN has no magnitudes. A cloud on an existing dark nebula (the Horsehead, B 33, is LDN 1630) is merged into it. The data file is `tools/extra_data/ldn-heasarc.csv`, from the NASA HEASARC copy of CDS catalogue VII/7A, and `python3 tools/build_objects.py` merges it. There is a "Lynds dark (LDN)" box under Catalogue in the filters.

## Standalone Planner for friends (planner.html)

`planner.html` is the Planner on its own page, for sharing with friends: `https://cosmos.ckyr.us/planner.html`. It has no gallery, sky map, tabs or links to the rest of the site, and it is marked `noindex` so search engines skip it.

- **It uses the same `planner.js`.** Nothing is repeated, so you only ever change `planner.js`. The page reads the look and the version number (`const V=...`) from `index.html` when it opens, so bumping `V` in `index.html` refreshes both pages. Its own file never needs editing for a planner change.
- **No photographs.** It never loads `catalog.json`, so your photos do not appear there: the "Photographed" filter, the photo marks, "in frame of", "not yet photographed" in the score and "Check the scale" are all hidden.
- **Everyone has their own data.** Locations, horizons, telescopes and lists are stored in each person's own browser. Anyone can use the planner and save on their own device. Saving to Google (sign in with Google, in your Firebase project) needs your approval, see below. A new visitor starts at "Add your first location".
- **Who can save to Google (you approve).** Anyone can sign in, but the Firestore rules (`firestore.rules`, paste them in the Firebase console under Firestore, Rules, then Publish) only let you and the people you approve write their `plannerUsers` document. A person who is not approved sees "Request access" in the top row. When you are signed in with your own Google account (on either page), the top row shows "Access requests (n)": it opens a list where you can Approve, Deny or delete requests, Remove access, or "Remove and delete their data" for approved people. There is no email or phone alert; look at the count when you open the planner. Approved people are documents in the `allowed` collection (named by user ID), requests are in `requests`; you can also edit both in the Firebase console. Your own user ID is in `planner.js` (`OWNER_UID`) and in the rules.
- **Where it needs files.** `planner.html` sits next to `index.html`, so `planner.js`, `report.js`, `solar.js`, `trace.js`, `firebase-config.js` and `data/` are found as usual.

