/* Planner tab: when is an object above YOUR horizon (trees, roofs and all)?
   Loaded the first time the Planner tab is opened. Needs data/objects.json (tools/build_objects.py) and, to save
   locations to your Google account, firebase-config.js (see README). Everything is calculated in the browser. */
(() => {
'use strict';
const D = Math.PI / 180, $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), STEP = 6e5, VER = typeof V !== 'undefined' ? V : '';
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const TYPES = { G: 'Galaxy', GPair: 'Galaxy', GTrpl: 'Galaxy', GGroup: 'Galaxy', PN: 'Planetary nebula', HII: 'Emission nebula', EmN: 'Emission nebula', Neb: 'Nebula', RfN: 'Reflection nebula', DrkN: 'Dark nebula', SNR: 'Supernova remnant', OCl: 'Open cluster', GCl: 'Globular cluster', 'Cl+N': 'Cluster with nebula', '*Ass': 'Asterism or association' };
const GROUPS = [['Galaxies', ['G', 'GPair', 'GTrpl', 'GGroup']], ['Emission and other nebulae', ['HII', 'EmN', 'Neb']], ['Reflection nebulae', ['RfN']], ['Dark nebulae', ['DrkN']], ['Planetary nebulae', ['PN']], ['Supernova remnants', ['SNR']], ['Open clusters', ['OCl']], ['Globular clusters', ['GCl']], ['Clusters with nebulae, asterisms', ['Cl+N', '*Ass']]];
const CATS = [['messier', 'Messier'], ['caldwell', 'Caldwell'], ['ngc', 'NGC'], ['ic', 'IC'], ['sh2', 'Sharpless'], ['barnard', 'Barnard'], ['ldn', 'Lynds dark (LDN)']];
let objs = [], photos = [], sky = null, loaded = false, built = false, sel = null, night = null, rows = [], shown = 300, saveT = 0;
const S = { locations: [], fovs: [], lists: [], deleted: {}, active: null, prefs: { cap: 80, minAlt: 0, mode: 'astro' }, prefsAt: 0 };

// ---------- time and sky maths
const jd = ms => ms / 864e5 + 2440587.5;
const lstDeg = (ms, lon) => (((280.46061837 + 360.98564736629 * (jd(ms) - 2451545) + lon) % 360) + 360) % 360;
function sunEq(ms) { const n = jd(ms) - 2451545, L = (280.460 + .9856474 * n) % 360, g = (357.528 + .9856003 * n) * D, lam = (L + 1.915 * Math.sin(g) + .02 * Math.sin(2 * g)) * D, e = (23.439 - 4e-7 * n) * D; return [Math.atan2(Math.cos(e) * Math.sin(lam), Math.cos(lam)) / D, Math.asin(Math.sin(e) * Math.sin(lam)) / D]; }
// Moon: compact analytic model (about 0.3 degrees), enough for phase, height and the distance from a target.
function moonEq(ms) {
  const d = jd(ms) - 2451545, Lm = (218.316 + 13.176396 * d) * D, M = (134.963 + 13.064993 * d) * D, F = (93.272 + 13.229350 * d) * D, e = 23.4397 * D;
  const l = Lm + 6.289 * D * Math.sin(M), b = 5.128 * D * Math.sin(F);
  return { ra: Math.atan2(Math.sin(l) * Math.cos(e) - Math.tan(b) * Math.sin(e), Math.cos(l)), dec: Math.asin(Math.sin(b) * Math.cos(e) + Math.cos(b) * Math.sin(e) * Math.sin(l)), dist: 385001 - 20905 * Math.cos(M) };
}
function moonIllum(ms) {
  const m = moonEq(ms), [sr, sd0] = sunEq(ms), sra = sr * D, sdec = sd0 * D, AU = 149598000;
  const phi = Math.acos(clamp(Math.sin(sdec) * Math.sin(m.dec) + Math.cos(sdec) * Math.cos(m.dec) * Math.cos(sra - m.ra), -1, 1)), inc = Math.atan2(AU * Math.sin(phi), m.dist - AU * Math.cos(phi));
  const ang = Math.atan2(Math.cos(sdec) * Math.sin(sra - m.ra), Math.sin(sdec) * Math.cos(m.dec) - Math.cos(sdec) * Math.sin(m.dec) * Math.cos(sra - m.ra));
  return { frac: (1 + Math.cos(inc)) / 2, phase: .5 + .5 * inc * (ang < 0 ? -1 : 1) / Math.PI };
}
function phaseName(p) {
  const n = [[.03, 'New Moon', '\u{1F311}'], [.22, 'Waxing crescent', '\u{1F312}'], [.28, 'First quarter', '\u{1F313}'], [.47, 'Waxing gibbous', '\u{1F314}'], [.53, 'Full Moon', '\u{1F315}'], [.72, 'Waning gibbous', '\u{1F316}'], [.78, 'Last quarter', '\u{1F317}'], [.97, 'Waning crescent', '\u{1F318}'], [2, 'New Moon', '\u{1F311}']];
  return n.find(x => p < x[0]);
}
function moonTrack(L, nt, n) {   // the Moon's height and direction at every sample of the night
  const sp = Math.sin(L.lat * D), cp = Math.cos(L.lat * D), alt = new Float32Array(n), x = new Float64Array(n), y = new Float64Array(n), z = new Float64Array(n);
  for (let i = 0; i < n; i++) { const t = nt.start + i * STEP, m = moonEq(t), ls = lstDeg(t, L.lon) * D; alt[i] = Math.asin(clamp(sp * Math.sin(m.dec) + cp * Math.cos(m.dec) * Math.cos(ls - m.ra), -1, 1)) / D; x[i] = Math.cos(m.dec) * Math.cos(m.ra); y[i] = Math.cos(m.dec) * Math.sin(m.ra); z[i] = Math.sin(m.dec); }
  return { alt, x, y, z, frac: moonIllum((nt.start + nt.end) / 2).frac };
}
// What kind of imaging suits a target, from its type only (the catalogue has no emission-line data).
const KIND = { G: 'bb', GPair: 'bb', GTrpl: 'bb', GGroup: 'bb', OCl: 'bb', GCl: 'bb', RfN: 'bb', DrkN: 'bb', '*Ass': 'bb', HII: 'nb', EmN: 'nb', SNR: 'nb', PN: 'nb', 'Cl+N': 'dual', Neb: 'dual' };
const kindOf = o => KIND[o.type] || 'bb', KIND_TXT = { bb: ['BB', 'Broadband'], nb: ['NB', 'Narrowband'], dual: ['BB+NB', 'Broadband or narrowband'] };
// How much moonlight lands on a target: lit fraction x closeness x Moon height, averaged over the hours you could shoot it (0 = none, 1 = full Moon overhead next to it).
const moonG = sep => .25 + .75 * Math.exp(-sep / 45);
// Moon rule fitted to Telescopius's check marks for 13 targets over 19 nights (about 98% of nights agree for each filter).
// A night passes when the Moon is down while you shoot, or when it stays at least a + b x (lit fraction) degrees away. For OIII a Moon below 10 degrees is ignored.
const MF = { ha: ['Ha/SII', 17, 38, -10], o3: ['OIII', 11, 82, 10], lrgb: ['LRGB', 35, 84, -10] };
// Star clusters are bright, so the Moon matters much less: only a minimum distance from it, CL_A + CL_B x (lit fraction) degrees (30 at new Moon, 60 at full).
// Time when the Moon is up and closer than that is not counted as usable time.
const CL_A = 30, CL_B = 30;
function moonChk(s) {
  const out = {};
  if (s.clus) { const ok = s.use > 0 || !s.mblk, m = !ok ? s.mbmin - s.mneed : s.nup ? s.smin - s.mneed : 99; for (const k of Object.keys(MF)) out[k] = { ok, m }; return out; }
  for (const [k, [, a, b, c]] of Object.entries(MF)) {
    if (!s.nup || s.mmalt <= c) { out[k] = { ok: true, m: 99 }; continue; }
    const m = s.msep - (a + b * s.I); out[k] = { ok: m >= 0, m };
  }
  return out;
}
// The filter that counts for a target: broadband objects use LRGB, narrowband ones Ha/SII, and mixed ones whichever of the two does better.
function moonMain(o) {
  const c = moonChk(o.st), k = kindOf(o); if (k == 'bb') return ['lrgb', c.lrgb]; if (k == 'nb') return ['ha', c.ha];
  return c.lrgb.m >= c.ha.m ? ['lrgb', c.lrgb] : ['ha', c.ha];
}
const moonRate = c => !c.ok ? ['poor', 'mp'] : c.m < 15 ? ['fair', 'mf'] : ['good', 'mg'];
const moonScore = c => c.ok ? .6 + .4 * Math.min(1, c.m / 25) : Math.max(0, .4 + c.m / 60);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// The standalone page (planner.html) has no gallery: nothing there to be photographed, so the photo features are off.
const SA = !!window.PLANNER_STANDALONE;
const FACT = [['time', 'Usable hours'], ['frame', 'Fit in the frame'], ['moon', 'Moon'], ['height', 'Height in the sky'], ['bright', 'Ease of capture'], ['fresh', 'Not yet photographed']].filter(f => !SA || f[0] != 'fresh');
const W0 = { time: 30, frame: 20, moon: 20, height: 10, bright: 15, fresh: 5 };
// Size in the frame: 10% to 90% scores 1. Under 10% falls quickly (5% at 3% or less). 90% to 180% loses a little (down to 0.75). Over 180% falls quickly (0.3 at 300%, 0.1 at 400%).
// How big a mosaic a telescope can shoot: mw and mh are how many frame widths and heights (default 2 and 2, saved with the telescope).
const mosaicOf = f => { const W = f.w * (+f.mw > 0 ? +f.mw : 2) * 60, H = f.h * (+f.mh > 0 ? +f.mh : 2) * 60; return { long: Math.max(W, H), short: Math.min(W, H), k: Math.max(W, H) / (Math.min(f.w, f.h) * 60) }; };
function frameScore(r, k = 2) { if (r > .9) r = .9 + (r - .9) * 1.1 / (Math.max(k, 1.05) - .9); return frameScore0(r); }
function frameScore0(r) { return r < .03 ? .05 : r < .1 ? .05 + .95 * (r - .03) / .07 : r <= .9 ? 1 : r <= 1.8 ? 1 - .25 * (r - .9) / .9 : r <= 3 ? .75 - .45 * (r - 1.8) / 1.2 : r <= 4 ? .3 - .2 * (r - 3) : .1; }
function sbOf(o) { return o.mag != null && o.maj ? o.mag + 2.5 * Math.log10(Math.PI / 4 * o.maj * (o.min || o.maj) * 3600) : null; }   // average surface brightness, mag per square arcsecond
const c01 = x => Math.max(0, Math.min(1, x));
// ---- ease of capture: mean surface brightness of the target, adjusted for your sky (Bortle class of the location), the filter you would use and your telescope's reach
const SQM = [null, 22.0, 21.9, 21.8, 21.4, 20.9, 20.0, 19.2, 18.6, 18.0], SQM_REF = 21.4;   // sky brightness (mag per square arcsecond) for Bortle 1 to 9; the scale below is for Bortle 4
const EZ_NAMES = ['Easy', 'Moderate', 'Challenging', 'Very hard', 'Out of reach'], EZ_CUT = [22.0, 23.2, 24.2, 25.2], EZ_COL = ['#58c784', '#a8d26a', '#e8c24a', '#e8894a', '#c9605c'];
const EZ_BONUS = { bb: 0, nb: 3.0, dual: 1.5 }, EZ_SKY = { bb: .4, nb: .15, dual: .3 };   // narrowband filters make a target easier, and make it much less sensitive to light pollution
let EZ = { sqm: null, ap: 0, man: 0, mnb: 0, ver: 0, key: '' };
const isStar = o => o.type == 'OCl' || o.type == 'GCl' || o.type == '*Ass';   // star clusters are resolved into stars, so they are judged by their magnitude and not by surface brightness
// Large diffuse nebulae and remnants are patchy: a bright filament or core in a mostly empty area. Averaging their light over the whole catalogue size makes them look far fainter than the parts you image, so the area is limited to 20 arcmin across.
const CLN = 2.5;   // for a cluster with nebulosity the catalogue magnitude is mostly the stars; the nebulosity you are after is much fainter
const DIFFUSE = new Set(['HII', 'EmN', 'SNR', 'Neb', 'Cl+N', 'RfN']), DCAP = 20;
const sbEff = o => DIFFUSE.has(o.type) && o.mag != null && o.maj ? o.mag + 2.5 * Math.log10(Math.PI / 4 * Math.min(o.maj, DCAP) * Math.min(o.min || o.maj, DCAP) * 3600) : sbOf(o);
const lowConf = o => !isStar(o) && DIFFUSE.has(o.type) && (o.maj > 30 || o.type == 'Cl+N');   // the catalogue magnitude then covers a large or mixed object
function easeAdj(o, sqm) { if (isStar(o)) return o.mag == null ? null : EZ_CUT[0] + (o.mag - 9) * .75; let sb = sbEff(o); if (sb == null) return null; if (o.type == 'Cl+N') sb += CLN; const k = kindOf(o); return sb - EZ_BONUS[k] + (sqm != null ? EZ_SKY[k] * (SQM_REF - sqm) : 0); }
// a rough exposure estimate for a good result: 3 hours at the Moderate/Challenging edge, 4 times longer for every 1.0 mag fainter (a slope of 0.6 in log10 hours per mag)
const hoursOf = e => Math.max(.5, 3 * Math.pow(10, .6 * (e - 23.2)));   // never below half an hour: a good result takes at least that, however bright the target
const nice = x => x < 1 ? Math.round(x * 2) / 2 : x < 10 ? Math.round(x) : x < 100 ? Math.round(x / 5) * 5 : Math.round(x / 50) * 50;
// a range, because the estimate is rough: a factor of 1.7 either way, 3 for large or mixed objects whose catalogue figures are less reliable
const fmtH = (h, low) => { const f = low ? 3 : 1.7, a = nice(h / f), b = nice(h * f); if (h <= .55) return 'under an hour'; if (a >= 100) return 'over 100 h'; if (b > 100) return `${a} h or more`; if (a <= .5 && b >= 3) return `up to ${b} h`; return a == b ? `about ${a} h` : `${a} to ${b} h`; };
function easeOf(o) {
  if (o._ezv === EZ.ver) return o._ez;
  const a = easeAdj(o, EZ.sqm); let z = null;
  if (a != null) { const st = isStar(o), e = st ? a : a - sensOf(o), i = EZ_CUT.findIndex(c => e <= c); z = { sb: st ? null : sbEff(o) + (o.type == 'Cl+N' ? CLN : 0), star: st, a, e, h: hoursOf(e), lvl: i < 0 ? 4 : i, low: lowConf(o) }; }
  o._ezv = EZ.ver; o._ez = z; return z;
}
// your reach, from your own photos: the faintest (adjusted) surface brightness you have captured, scaled to a 4 hour exposure; 80th percentile so one lucky photo does not set it
const sqmOf = b => { b = Math.max(1, Math.min(9, b)); const i = Math.floor(b), f = b - i; return SQM[i] + (i < 9 ? (SQM[i + 1] - SQM[i]) * f : 0); };
const grpOf = o => kindOf(o) == 'bb' ? 'bb' : 'nb';
const sensOf = o => EZ.ap + EZ.man + (grpOf(o) == 'nb' ? EZ.mnb : 0);   // aperture, plus the adjustments typed in the telescope settingss typed in the telescope settings
// Your telescope: the scale is for a 50 mm aperture (a Vespera Pro). A larger or smaller aperture shifts it by 2.5 log10 of the diameter ratio (twice the aperture is about 0.75 mag, which is a quarter of the exposure time). Without an aperture entered, no shift is made.
const DREF = 50;
function ezUpdate() {
  const L = loc(), f = fovSel(), key = [L?.id, L?.bortle, f?.id, f?.name, f?.sens, f?.sensnb, f?.ap, S.locations.map(l => l.bortle || 0).join('')].join('|');
  if (key == EZ.key) return; EZ.key = key; EZ.ver++;
  EZ.sqm = L?.bortle ? SQM[L.bortle] : null; 
  EZ.ap = +f?.ap >= 10 ? 2.5 * Math.log10(+f.ap / DREF) : 0; EZ.man = +f?.sens || 0; EZ.mnb = +f?.sensnb || 0;
}
const ezChip = o => { const z = easeOf(o); return z ? ` <span class="ez" style="--c:${EZ_COL[z.lvl]}" title="Ease of capture: ${EZ_NAMES[z.lvl]}, roughly ${fmtH(z.h, z.low)} of exposure for a good result${z.low ? ' (low confidence)' : ''}. ${z.star ? 'A star cluster, judged from its magnitude' : 'Mean surface brightness ' + z.sb.toFixed(1) + ' mag per square arcsecond' + (EZ.sqm == null ? ' (set the Bortle class of your location for a better estimate)' : '')}">${EZ_NAMES[z.lvl]}</span>` : ''; };
function scoreParts(o, c) {
  const s = o.st, P = [], W = c.W, k = kindOf(o);
  P.push(['time', Math.min(1, eff(o) / c.ref)]);
  if (c.short && o.maj) P.push(['frame', frameScore(o.maj / c.short, c.k)]);
  if (s.use > 0) {
    P.push(['moon', moonScore(moonMain(o)[1])]);
    P.push(['height', c01((s.malt - 20) / 50)]);
  }
  const ez = easeOf(o); if (ez) P.push(['bright', c01((26 - ez.e) / 5)]);
  if (!SA) P.push(['fresh', o.shots.length ? 0 : 1]);
  let tw = 0, ts = 0; for (const x of P) { const w = W[x[0]] || 0; tw += w; ts += w * x[1]; }
  const gate = .15 + .85 * Math.min(1, eff(o) / 1.5);   // an object you can hardly shoot cannot score well, whatever else is good about it
  return { parts: P, total: (tw ? 100 * ts / tw : 0) * gate, gate };
}
function scoreAll() {
  ezUpdate();
  const fov = fovSel(), W = { ...W0, ...(S.prefs.weights || {}) }, c = { W, short: fov ? Math.min(fov.w, fov.h) * 60 : 0, k: fov ? mosaicOf(fov).k : 2, ref: night ? Math.max(1, Math.min(8, (night.end - night.start) / 36e5)) : 8 };
  for (const o of objs) o.score = o.st ? scoreParts(o, c).total : 0;
  return c;
}
function altAz(ra, dec, lst, lat) {
  const H = (lst - ra) * D, d = dec * D, p = lat * D, cd = Math.cos(d), sa = Math.sin(p) * Math.sin(d) + Math.cos(p) * cd * Math.cos(H);
  const az = Math.atan2(-cd * Math.sin(H), Math.sin(d) * Math.cos(p) - cd * Math.sin(p) * Math.cos(H)) / D;
  return [Math.asin(clamp(sa, -1, 1)) / D, (az + 360) % 360];
}
const sunAlt = (ms, loc) => { const [ra, dec] = sunEq(ms); return altAz(ra, dec, lstDeg(ms, loc.lon), loc.lat)[0]; };
const fmtCache = {};
function tf(tz, kind) { const k = tz + kind; return fmtCache[k] ||= new Intl.DateTimeFormat(kind == 'min' ? 'en-GB' : undefined, kind == 'min' ? { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' } : { timeZone: tz, hour: 'numeric', minute: '2-digit' }); }
const clock = (ms, tz) => tf(tz, 'h').format(ms);
const minutesOf = (ms, tz) => { const [h, m] = tf(tz, 'min').format(ms).split(':').map(Number); return h * 60 + m; };
const tzOk = tz => { try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch { return false; } };
// 'Tonight': before 6 AM local time it is still the night that began yesterday evening; from 6 AM on, it is the coming night.
const todayAt = tz => { const n = Date.now(), p = new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(n), h = +new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', hourCycle: 'h23' }).format(n); if (h >= 6) return p; const [y, m, d] = p.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10); };

// Catalogue positions are for the year 2000; move them to the date being planned (the shift is up to about 0.4 degrees today).
function precess(ms) {
  const T = (jd(ms) - 2451545) / 36525, ze = (2306.2181 * T + .30188 * T * T + .017998 * T ** 3) / 3600 * D, z = (2306.2181 * T + 1.09468 * T * T + .018203 * T ** 3) / 3600 * D, th = (2004.3109 * T - .42665 * T * T - .041833 * T ** 3) / 3600 * D;
  const ct = Math.cos(th), st = Math.sin(th);
  for (const o of objs) {
    const a = o.ra0 * D + ze, A = o.cosd0 * Math.sin(a), B = ct * o.cosd0 * Math.cos(a) - st * o.sind0, C = st * o.cosd0 * Math.cos(a) + ct * o.sind0, ra = ((Math.atan2(A, B) + z) / D + 360) % 360, dec = Math.asin(clamp(C, -1, 1)) / D;
    o.ra = ra; o.dec = dec; o.cosra = Math.cos(ra * D); o.sinra = Math.sin(ra * D); o.sind = Math.sin(dec * D); o.cosd = Math.cos(dec * D);
  }
}
function precessPoint(ra, dec, ms) {
  const T = (jd(ms) - 2451545) / 36525, ze = (2306.2181 * T + .30188 * T * T) / 3600 * D, z = (2306.2181 * T + 1.09468 * T * T) / 3600 * D, th = (2004.3109 * T - .42665 * T * T) / 3600 * D, a = ra * D + ze, cd = Math.cos(dec * D), sd = Math.sin(dec * D);
  const A = cd * Math.sin(a), B = Math.cos(th) * cd * Math.cos(a) - Math.sin(th) * sd, C = Math.sin(th) * cd * Math.cos(a) + Math.cos(th) * sd;
  return [((Math.atan2(A, B) + z) / D + 360) % 360, Math.asin(clamp(C, -1, 1)) / D];
}
// The dark part of the night belonging to a date: start, end (ms), or a note if there is none.
function nightFor(loc, ds, mode) {
  const thr = { astro: -18, naut: -12, sun: -.833 }[mode] ?? -18, [y, m, d] = ds.split('-').map(Number), noon = Date.UTC(y, m - 1, d, 12) - loc.lon / 15 * 36e5, st = 3e5;
  let a = null, b = null, prev = sunAlt(noon, loc);
  for (let t = noon + st; t <= noon + 30 * 36e5; t += st) {
    const v = sunAlt(t, loc), x = t - st + st * (prev - thr) / (prev - v);
    if (a === null && prev >= thr && v < thr) a = x; else if (a !== null && prev < thr && v >= thr) { b = x; break; }
    prev = v;
  }
  if (a !== null) return { start: a, end: b ?? a + 12 * 36e5, note: '' };
  const dark = sunAlt(noon + 12 * 36e5, loc) < thr;
  return dark ? { start: noon, end: noon + 24 * 36e5, note: 'The Sun stays low enough all day here.' } : { start: null, end: null, note: { astro: 'It does not get fully dark at this place on this date (the Sun stays within 18° of the horizon). Try nautical twilight or sunset to sunrise.', naut: 'It does not get dark enough at this place on this date. Try sunset to sunrise.', sun: 'The Sun does not set here on this date.' }[mode] };
}
const hzAt = (loc, az) => { const h = loc.horizon, a = ((az % 360) + 360) % 360, i = Math.floor(a), f = a - i; return h[i] + (h[(i + 1) % 360] - h[i]) * f; };

// ---------- storage
const KEY = 'planner.v1', uid = () => Math.random().toString(36).slice(2, 10);
function load() { try { Object.assign(S, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { } S.locations ||= []; S.fovs ||= []; S.lists ||= []; S.deleted ||= {}; S.prefs = { cap: 80, minAlt: 0, mode: 'astro', compare: [], ...S.prefs }; }
function save(touch) { if (touch) { touch.updated = Date.now(); } try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { } clearTimeout(saveT); saveT = setTimeout(() => Sync.push(), 1500); }
function merge(a, b) {   // combine two copies of the data (this device and the cloud): newest edit of each item wins
  const out = { locations: [], fovs: [], lists: [], deleted: { ...(a.deleted || {}), ...(b.deleted || {}) }, active: a.active || b.active, prefs: (a.prefsAt || 0) >= (b.prefsAt || 0) ? a.prefs : b.prefs, prefsAt: Math.max(a.prefsAt || 0, b.prefsAt || 0) };
  for (const k of ['locations', 'fovs', 'lists']) {
    const m = new Map();
    for (const it of [...(a[k] || []), ...(b[k] || [])]) { const o = m.get(it.id); if (!o || (it.updated || 0) > (o.updated || 0)) m.set(it.id, it); }
    out[k] = [...m.values()].filter(it => !((out.deleted[it.id] || 0) >= (it.updated || 0)));
  }
  if (!out.locations.some(l => l.id == out.active)) out.active = out.locations[0]?.id || null;
  return out;
}

// ---------- sign-in and cloud copy (Firebase, same idea as your stringing app). Without firebase-config.js it stays on this device.
// Saving to Google needs the owner's approval: anyone can sign in and use the planner on their own device, but only people the owner has approved
// (a document in the 'allowed' collection) can save to the owner's Firebase. Requests go in the 'requests' collection; the owner (OWNER_UID) approves them below.
// The Firestore rules enforce all of this; the checks here only decide what to show.
const OWNER_UID = 'E7I0MH86LfRMGNYKsJL8LuTiBG73';
const Sync = {
  state: 'off', user: null, api: null, access: 'checking', pending: 0,
  async init() {
    const cfg = window.PLANNER_FIREBASE; if (!cfg || !cfg.apiKey) return;
    this.state = 'loading'; paintAuth();
    try {
      const v = '10.12.2', base = `https://www.gstatic.com/firebasejs/${v}/`;
      const [app, auth, fs] = await Promise.all([import(base + 'firebase-app.js'), import(base + 'firebase-auth.js'), import(base + 'firebase-firestore.js')]);
      const a = app.getApps().find(x => x.name == 'planner') || app.initializeApp(cfg, 'planner');
      this.api = { auth: auth.getAuth(a), db: fs.getFirestore(a), ...auth, ...fs };
      this.api.onAuthStateChanged(this.api.auth, async u => { this.user = u; this.state = u ? 'in' : 'out'; this.access = 'checking'; this.pending = 0; paintAuth(); if (u) { await this.checkAccess(); if (this.access == 'ok') await this.pull(); } });
    } catch (e) { console.warn('Planner sign-in unavailable', e); this.state = 'off'; paintAuth(); }
  },
  // 'ok' (owner or approved), 'none' (not asked yet), 'requested' (waiting), 'denied'
  async checkAccess() {
    const A = this.api, db = A.db, uid = this.user.uid;
    try {
      if (uid == OWNER_UID || (await A.getDoc(A.doc(db, 'allowed', uid))).exists()) this.access = 'ok';
      else { const r = await A.getDoc(A.doc(db, 'requests', uid)); this.access = !r.exists() ? 'none' : r.data().status == 'denied' ? 'denied' : 'requested'; }
    } catch (e) { console.warn('Planner access check failed', e); this.access = 'none'; }
    paintAuth();
    if (uid == OWNER_UID) this.countRequests();
  },
  async requestAccess() {
    try { const u = this.user; await this.api.setDoc(this.api.doc(this.api.db, 'requests', u.uid), { email: u.email || '', name: u.displayName || '', at: Date.now(), status: 'pending' }); this.access = 'requested'; paintAuth(); note('Request sent. You can keep using the planner on this device meanwhile.'); }
    catch (e) { note('Could not send the request: ' + (e.code || e.message)); }
  },
  // owner only
  async lists() {
    const A = this.api, get = async c => (await A.getDocs(A.collection(A.db, c))).docs.map(d => ({ uid: d.id, ...d.data() })).sort((x, y) => (y.at || 0) - (x.at || 0));
    return { reqs: await get('requests'), allowed: await get('allowed') };
  },
  async countRequests() { try { this.pending = (await this.lists()).reqs.filter(r => r.status != 'denied').length; } catch (e) { this.pending = 0; } paintAuth(); },
  async decide(uid, what, who) {
    const A = this.api, db = A.db;
    try {
      if (what == 'approve') { await A.setDoc(A.doc(db, 'allowed', uid), { email: who.email || '', name: who.name || '', at: Date.now() }); await A.deleteDoc(A.doc(db, 'requests', uid)); }
      else if (what == 'deny') await A.setDoc(A.doc(db, 'requests', uid), { email: who.email || '', name: who.name || '', at: who.at || Date.now(), status: 'denied' });
      else if (what == 'dismiss') await A.deleteDoc(A.doc(db, 'requests', uid));
      else if (what == 'remove') await A.deleteDoc(A.doc(db, 'allowed', uid));
      else if (what == 'wipe') { await A.deleteDoc(A.doc(db, 'allowed', uid)); await A.deleteDoc(A.doc(db, 'plannerUsers', uid)); }
    } catch (e) { note('Could not do that: ' + (e.code || e.message)); }
    await this.countRequests(); adminPanel();
  },
  async signIn() { try { await this.api.signInWithPopup(this.api.auth, new this.api.GoogleAuthProvider()); } catch (e) { note('Sign-in did not finish: ' + (e.code || e.message)); } },
  async signOut() { await this.api.signOut(this.api.auth); },
  ref() { return this.api.doc(this.api.db, 'plannerUsers', this.user.uid); },
  // One routine for both reading and saving: read the cloud copy, merge it with this device's copy (newest edit of each item wins),
  // keep the merged result here, and write to the cloud only if it differs from what the cloud already holds.
  // This stops a device that has been open for a while from overwriting changes made on another device.
  async sync(refresh) {
    const canon = x => JSON.stringify(x, (k, v) => v && typeof v == 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map(q => [q, v[q]])) : v);
    const snap = await this.api.getDoc(this.ref()), remote = snap.exists() ? JSON.parse(snap.data().data) : {}, merged = merge(S, remote);
    const changedHere = canon(merged) != canon(S), changedThere = canon(merged) != canon(remote);
    if (changedHere) { Object.assign(S, merged); try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { } }
    if (changedThere) await this.api.setDoc(this.ref(), { data: JSON.stringify(S), updated: Date.now() });
    return changedHere || refresh;
  },
  async pull() {
    try { if (await this.sync(true)) refreshAll(); paintAuth(true); } catch (e) { note('Could not read your saved locations: ' + (e.code || e.message)); }
  },
  async push() {
    if (this.state != 'in' || this.access != 'ok') return;
    try { if (await this.sync(false)) refreshAll(); paintAuth(true); } catch (e) { note('Could not save to your account: ' + (e.code || e.message)); }
  }
};

// ---------- page
const CSS = `
#planner{--pl-card:#0a0f1d}#planner *{box-sizing:border-box}
#planner h2,#planner h3{margin:0;font-weight:400}#planner h3{font:600 .72rem system-ui;letter-spacing:.09em;text-transform:uppercase;color:var(--dim);margin:.9rem 0 .35rem}
#planner input,#planner select,#planner button.b{background:var(--pl-card);border:1px solid var(--line);border-radius:3px;padding:.3rem .5rem;color:var(--ink);font:inherit;color-scheme:dark}
#planner input[type=checkbox]{padding:0;accent-color:#9db4ff}#planner input[type=range]{padding:0;accent-color:#9db4ff;width:100%}
#planner button.b{cursor:pointer}#planner button.b:hover{border-color:#6c7fb3}
#planner .top{display:flex;flex-wrap:wrap;gap:.6rem 1.1rem;align-items:flex-end;max-width:1700px;margin:0 auto .5rem}
#planner .top label,#planner .f label{display:grid;gap:.15rem;color:var(--dim);font-size:.8rem}
#planner .top input,#planner .top select,#planner .top button.b{box-sizing:border-box;height:2.15rem;padding-top:0;padding-bottom:0;line-height:1.2;font-size:.9rem}#planner .top input[type=date],#planner .top input[type=time]{min-width:0}#planner .top label>span{align-items:center}#planner .top .msg{display:flex;align-items:center;height:2.15rem;margin:0;padding:0}#planner .top .auth{display:flex;align-items:center;min-height:2.15rem}
#planner .grid{display:grid;grid-template-columns:minmax(0,15.5rem) minmax(17rem,27rem) 1fr;gap:1.2rem;max-width:1700px;margin:0 auto;align-items:start}
#planner .f{display:grid;gap:.4rem;font-size:.88rem}#planner .f .row{display:flex;gap:.5rem;align-items:center;color:var(--dim)}#planner .f .row input[type=number]{width:4.6rem}
#planner .f{min-width:0}#planner .f select,#planner .f input[type=text],#planner .f input[type=search]{width:100%;min-width:0;max-width:100%;text-overflow:ellipsis}
#planner .f .row select{flex:1 1 0;width:auto}#planner .f .row button{flex:none}#planner .f .row{flex-wrap:wrap}
#planner .f .chk{display:flex;gap:.4rem;align-items:center;color:var(--ink);font-size:.85rem}
#planner .list{border-top:1px solid var(--line)}
#planner .r{display:block;width:100%;text-align:left;background:none;border:0;border-bottom:1px solid var(--line);padding:.5rem .3rem;color:var(--ink);font:inherit;cursor:pointer}
#planner .r:hover,#planner .r[aria-current=true]{background:#0e1527}
#planner .r b{font:1rem var(--serif);font-weight:400}#planner .r em{float:right;font-style:normal;color:var(--ink)}
#planner .r .bd{font:.62rem system-ui;color:var(--dim);border:1px solid var(--line);border-radius:3px;padding:0 .3rem;vertical-align:middle;letter-spacing:.04em}
#planner .mg{color:#8fd19e}#planner .mf{color:#ffcf70}#planner .mp{color:#ff9a8a}
#planner .r small{display:block;color:var(--dim);font-size:.76rem;line-height:1.35}
#planner .bm{cursor:pointer;font-size:1rem;color:var(--dim);margin-left:.4rem;vertical-align:-.05rem}#planner .bm.on{color:#ffd34d}#planner .bm:hover,#planner .bm:focus{color:#ffe58a;outline:0}
#pl-lbar{display:flex;gap:.4rem;flex-wrap:wrap;margin:.2rem 0 .4rem}#pl-lbar .b{font-size:.8rem;padding:.2rem .5rem}
#pl-lpop{position:fixed;z-index:60;background:#0a0f1d;border:1px solid #2a3557;border-radius:6px;padding:.6rem .7rem;color:var(--ink);box-shadow:0 8px 28px #000a;min-width:15rem;max-width:min(22rem,92vw);max-height:70vh;overflow:auto;font-size:.85rem}
#pl-lpop h4{margin:0 0 .4rem;font:600 .8rem system-ui;color:var(--dim)}#pl-lpop label{display:flex;gap:.45rem;align-items:center;padding:.15rem 0}#pl-lpop .nw{display:flex;gap:.3rem;margin-top:.5rem}#pl-lpop input[type=text]{flex:1;min-width:0}
#pl-lpop button.b,#pl-lpop input[type=text]{background:#04060c;border:1px solid var(--line);border-radius:3px;padding:.3rem .5rem;color:var(--ink);font:inherit;color-scheme:dark}#pl-lpop .full{display:block;width:100%;text-align:left;margin-top:.3rem;cursor:pointer}
#planner .chk .cnt{color:var(--dim);font-size:.78rem;margin-left:.35rem;font-variant-numeric:tabular-nums}
#planner .ez{display:inline-block;font-size:.68rem;padding:0 .35rem;border-radius:3px;border:1px solid var(--c);color:var(--c);vertical-align:.08rem}
#planner .ok{color:#8fd19e}#planner .pg{cursor:pointer;font-size:.78rem}#planner .pg u{text-underline-offset:2px}#planner .pg:hover,#planner .pg:focus{color:#c4f0cd;outline:0}#planner .warn{color:#ff8a7a}#planner .dim{color:var(--dim)}
#planner .card{background:var(--pl-card);border:1px solid var(--line);border-radius:4px;padding:.8rem}
#planner canvas{display:block;width:100%}
#planner .facts{display:grid;grid-template-columns:auto 1fr;gap:.15rem .9rem;font-size:.88rem;margin:.6rem 0}#planner .facts dt{color:var(--dim)}#planner .facts dd{margin:0}
#planner .key{display:flex;gap:1rem;flex-wrap:wrap;font-size:.78rem;color:var(--dim);margin:.4rem 0}#planner .key i{display:inline-block;width:.9rem;height:.28rem;margin-right:.3rem;vertical-align:middle;border-radius:2px}
#planner .msg{color:var(--dim);font-size:.85rem;margin:.4rem 0}
#planner .welcome{max-width:40rem;margin:3rem auto;text-align:center;color:var(--dim)}
#planner .auth{margin-left:auto;font-size:.8rem;color:var(--dim);display:flex;gap:.6rem;align-items:center}
#planner .auth button{background:none;border:0;color:var(--dim);text-decoration:underline;cursor:pointer;padding:0;font:inherit}
#pl-modal{position:fixed;inset:0;z-index:9;background:#02040acc;display:none;overflow:auto;padding:4.5rem 1rem 2rem}
#pl-modal.open{display:block}#pl-modal .box{max-width:52rem;margin:0 auto;background:#0a0f1d;border:1px solid #2a3557;border-radius:6px;padding:1rem 1.2rem;color:var(--ink)}
#pl-modal .g2{display:grid;grid-template-columns:1fr 1fr;gap:.6rem}#pl-modal label{display:grid;gap:.15rem;color:var(--dim);font-size:.8rem}
#pl-modal input,#pl-modal button.b,#pl-modal select{background:#04060c;border:1px solid var(--line);border-radius:3px;padding:.3rem .5rem;color:var(--ink);font:inherit;color-scheme:dark}
#pl-modal button.b{cursor:pointer}#pl-modal button.b:hover{border-color:#6c7fb3}#pl-modal .bt{display:flex;gap:.5rem;flex-wrap:wrap;margin:.5rem 0}
#pl-modal canvas{display:block;width:100%;touch-action:none;cursor:crosshair;border:1px solid var(--line);background:#070b16}
#pl-modal h2{font:italic 1.3rem var(--serif);margin:0 0 .6rem}#pl-modal .msg{color:var(--dim);font-size:.82rem;margin:.3rem 0}
#pl-toast{position:fixed;left:50%;bottom:1.4rem;transform:translateX(-50%);z-index:12;background:#0a0f1df5;border:1px solid #2a3557;border-radius:4px;padding:.4rem .8rem;color:var(--ink);font-size:.85rem;display:none;max-width:90vw}
#planner .f>*{min-width:0}#planner input[type=search]{width:100%;min-width:0}
#planner #pl-night{max-width:1700px;margin-left:auto;margin-right:auto;box-sizing:border-box}#planner .subtabs{display:flex;flex-wrap:wrap;align-items:center;gap:.4rem;max-width:1700px;margin:0 auto .9rem}#planner .subtabs .auth button{border:0;background:none;padding:0;color:var(--dim);text-decoration:underline}#planner .subtabs .auth{flex:1 1 auto;justify-content:flex-end;text-align:right;min-width:0;white-space:nowrap}@media(max-width:560px){#planner .subtabs .auth{flex-basis:100%;justify-content:flex-start;white-space:normal;margin-left:0}}
#planner .subtabs button{background:none;border:1px solid var(--line);border-radius:3px;padding:.35rem .9rem;color:var(--dim);font:inherit;cursor:pointer}
#planner .subtabs button[aria-current=true]{color:var(--ink);border-color:#9db4ff;background:#0e1527}
#planner[data-sub=solar] .ds,#planner[data-sub=solar] #pl-main{display:none}#planner[data-sub=deep] #pl-solar,#planner[data-sub=report] #pl-solar{display:none}
#pl-rep{display:none}#planner[data-sub=report] #pl-rep{display:block;grid-column:2/-1;min-width:0;max-width:100%;overflow:hidden}#planner[data-sub=report] .lc,#planner[data-sub=report] .rc{display:none!important}
#planner .chips{display:flex;flex-wrap:wrap;gap:.3rem;margin:.25rem 0 .5rem}
#planner .chip{background:none;border:1px solid var(--line);border-radius:12px;padding:.15rem .6rem;color:var(--dim);font:.78rem system-ui;cursor:pointer}
#planner .chip[aria-pressed=true]{color:var(--ink);border-color:#9db4ff;background:#0e1527}
#planner .bs{color:var(--ink);font-weight:600}
#planner .yl{display:flex;gap:.35rem;align-items:center;color:var(--ink);font-size:.82rem}#planner .yl i{width:.8rem;height:.25rem;border-radius:2px;display:inline-block}
#planner .wx{margin-bottom:.8rem;padding:.6rem .7rem}#planner .wxh{display:flex;gap:.4rem;align-items:center;width:100%;background:none;border:0;color:var(--ink);font:inherit;font-size:.9rem;cursor:pointer;padding:0;text-align:left;flex-wrap:wrap}
#planner .wxs{display:flex;gap:2px;margin-top:.45rem}#planner .wxs i{flex:1;height:.7rem;border-radius:2px;background:#1a2340}
#planner .wxt{overflow-x:auto;margin-top:.6rem}#planner .wxt table{border-collapse:separate;border-spacing:2px;font-size:.72rem;width:100%}#planner .wxt th{text-align:left;font-weight:400;color:var(--dim);white-space:nowrap;padding-right:.5rem}#planner .wxt td{text-align:center;min-width:1.5rem;padding:.12rem .1rem;border-radius:2px;background:#131b33}
#planner .wxb{display:flex;gap:.4rem .8rem;align-items:center;flex-wrap:wrap;margin-top:.6rem;font-size:.8rem}#planner .wxb label{display:flex;gap:.3rem;align-items:center;color:var(--dim)}
#planner .wkl{display:grid;gap:.3rem}#planner .wk{display:flex;gap:.2rem .7rem;flex-wrap:wrap;align-items:baseline;text-align:left;background:#101830;border:1px solid var(--line);border-radius:3px;color:var(--ink);font:inherit;font-size:.78rem;padding:.35rem .5rem;cursor:pointer}#planner .wk.on{border-color:#6c7fb3}#planner .wk b{min-width:3.6rem}
#planner .imgbox{position:relative;width:100%;max-width:420px;aspect-ratio:1;background:#0a0f1d;overflow:hidden;border-radius:3px;cursor:pointer}#planner .imgbox img{width:100%;height:100%;display:block}#planner .imgbox .fr{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);border:1.5px solid #ffd34d;box-shadow:0 0 0 1px #0008;pointer-events:none}
@media(max-width:1100px){#planner .grid{grid-template-columns:1fr}#planner[data-sub=report] #pl-rep{grid-column:1/-1}}
#pl-lh,#pl-tabs,#pl-fbk,#pl-fdone,#pl-tmbtn{display:none}
@media(max-width:1099px){
#planner{--hh:5.4rem}
#planner #pl-q{display:none}
#pl-lh{display:flex;gap:.4rem;position:sticky;top:0;z-index:4;background:var(--bg);padding:.2rem 0 .4rem}#pl-lh input{flex:1;min-width:0;height:2.4rem}#pl-lh .b{height:2.4rem;flex:none}
#pl-tmbtn{display:inline-block}#planner .top .ds{display:none}#planner.tmo .top .ds{display:grid}
#planner .grid{grid-template-columns:minmax(15rem,21rem) minmax(0,1fr);gap:.8rem}
#planner .grid>.f{position:fixed;left:0;top:var(--hh);bottom:0;width:min(21rem,88vw);z-index:30;overflow:auto;background:#080d1a;border-right:1px solid var(--line);padding:.9rem .9rem 5rem;transform:translateX(-105%);transition:transform .2s;align-content:start}
#planner.fo .grid>.f{transform:none}#planner.fo #pl-fbk{display:block;position:fixed;inset:0;z-index:29;background:#0009}
#pl-fdone{display:block;position:sticky;top:0;z-index:2}
#planner .lc,#planner .rc{position:sticky;top:var(--hh);max-height:calc(100dvh - var(--hh) - .6rem);overflow:auto;overscroll-behavior:contain}
}
@media(max-width:699px){
#planner{padding:7.2rem .7rem 5.5rem!important}
#planner .grid{display:flex;flex-direction:column;gap:.6rem}
#planner .grid>.f{position:static;transform:none;width:auto;border:0;padding:0 0 1rem;background:none;overflow:visible;z-index:auto;transition:none}
#planner .rc{display:contents}#planner .lc{position:static;max-height:none;overflow:visible}#pl-wx{order:-1;min-width:0;max-width:100%}#planner .wx{box-sizing:border-box;max-width:100%;overflow:hidden}
#planner[data-tab=f] .lc,#planner[data-tab=f] #pl-wx,#planner[data-tab=f] #pl-detail,#planner[data-tab=l] .f,#planner[data-tab=l] #pl-detail,#planner[data-tab=t] .f,#planner[data-tab=t] .lc,#planner[data-tab=t] #pl-wx,#planner[data-tab=w] .f,#planner[data-tab=w] .lc,#planner[data-tab=w] #pl-detail{display:none}
#pl-tabs{display:flex;position:fixed;left:0;right:0;bottom:0;z-index:25;background:#070b16f5;border-top:1px solid var(--line);padding:.25rem .3rem calc(.25rem + env(safe-area-inset-bottom,0px));gap:.2rem}
#planner[data-sub=solar] #pl-tabs{display:none}
#planner[data-sub=report] #pl-tabs button[data-t=t],#planner[data-sub=report] #pl-tabs button[data-t=w]{display:none}#planner[data-sub=report][data-tab=f] #pl-rep{display:none}#planner[data-sub=report][data-tab=l] #pl-rep,#planner[data-sub=report][data-tab=t] #pl-rep,#planner[data-sub=report][data-tab=w] #pl-rep{display:block}#planner[data-sub=report][data-tab=t] .f,#planner[data-sub=report][data-tab=w] .f{display:none}
#pl-tabs button{flex:1;background:none;border:0;color:var(--dim);font:inherit;font-size:.8rem;padding:.6rem 0;border-radius:4px;cursor:pointer}#pl-tabs button[aria-current=true]{color:var(--ink);background:#141c33}
#planner .r .xa,#planner .r .xl{display:none}
#planner .top{gap:.5rem .7rem}
}
@media(max-height:520px) and (min-width:700px) and (max-width:1099px){#planner{--hh:3.8rem}#planner .wx .wxs{display:none}#planner .top{margin-bottom:.4rem}}

@media(max-width:760px){#planner{padding-top:7.2rem!important}}
/* the night settings (Dark means, Capture window) are always shown, at every width; they wrap onto more rows when the screen is narrow */
#planner #pl-tmbtn{display:none!important}#planner .top .ds{display:grid!important;min-width:0;max-width:100%}#planner .top .ds>span{flex-wrap:wrap}#planner .top .ds select{max-width:100%;min-width:0}`;
function note(t) { const e = $('#pl-toast'); e.textContent = t; e.style.display = 'block'; clearTimeout(note.t); note.t = setTimeout(() => e.style.display = 'none', 5000); }

function build() {
  if (built) return; built = true;
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const el = document.createElement('div'); el.id = 'pl-toast'; document.body.appendChild(el);
  const md = document.createElement('div'); md.id = 'pl-modal'; document.body.appendChild(md);
  $('#planner').innerHTML = `
<div class="subtabs"><button class="pl-sub" data-s="deep">Deep sky objects</button><button class="pl-sub" data-s="solar">Moon and planets</button><button class="pl-sub" data-s="report">Reports</button><div class="auth" id="pl-auth"></div></div>
<div class="top">
 <label>Location<span style="display:flex;gap:.3rem"><select id="pl-loc"></select><button class="b" id="pl-edit">Edit</button><button class="b" id="pl-new">New</button><button class="b" id="pl-order">Order</button></span></label>
 <label>Night of<span style="display:flex;gap:.3rem"><input type="date" id="pl-date"><button class="b" id="pl-today" title="Go to tonight at this location">Today</button></span></label><span class="msg" id="pl-moon"></span>
<button class="b" id="pl-tmbtn">Night settings</button>
 <label class="ds">Dark means<select id="pl-mode"><option value="astro">Astronomical night (Sun below 18°)</option><option value="naut">Nautical twilight (below 12°)</option><option value="sun">Sunset to sunrise</option></select></label>
 <label class="ds" title="Only the hours inside this window count as usable, so hours, scores and the order of the list follow it">Capture window<span style="display:flex;gap:.3rem;align-items:center"><input type="time" id="pl-from"> to <input type="time" id="pl-to"><button class="b" id="pl-wxwin" title="Fill in the clear stretch from the weather forecast">Clear hours</button><button class="b" id="pl-wxall" title="Remove the window">Whole night</button></span></label>
</div>
<div id="pl-main"></div><div id="pl-solar"></div>${SA ? '' : '<p class="msg" style="text-align:center;margin-top:2.5rem"><a href="#" id="pl-hide" style="color:inherit">Hide the Planner tab on this device</a></p>'}
<p class="msg" style="max-width:60rem;margin:1.6rem auto 0;font-size:.76rem;line-height:1.5"><b>Data and credits.</b> Weather forecast: <a href="https://open-meteo.com/" style="color:inherit">Open-Meteo.com</a> (CC BY 4.0), loaded by your browser with your location rounded to 0.01&deg;. Sky pictures: DSS2 colour from CDS Strasbourg via hips2fits (credit: STScI/DSS, ESO, CDS). Deep-sky objects: <a href="https://github.com/mattiaverga/OpenNGC" style="color:inherit">OpenNGC</a> by Mattia Verga, licensed CC BY-SA 4.0. Lynds' Catalogue of Dark Nebulae (LDN): B. T. Lynds 1962, CDS catalogue VII/7A, as served by NASA HEASARC. Sharpless catalogue of HII regions (Sh 2): S. Sharpless, 1959, Astrophysical Journal Supplement 4, 257, as distributed by the Centre de Donn&eacute;es astronomiques de Strasbourg (CDS) through VizieR, catalogue VII/20. Stars and constellation lines: <a href="https://github.com/ofrohn/d3-celestial" style="color:inherit">d3-celestial</a> by Olaf Frohn (BSD-3-Clause). Magnetic declination: World Magnetic Model 2025 (NOAA and the British Geological Survey). Moon, Sun and planet positions: compact analytic models and JPL/Standish orbital elements.</p>`;
  $('#pl-main').innerHTML = `
<div class="msg" id="pl-night"></div>
<div class="grid">
<div class="f" id="pl-filters">
 <button class="b" id="pl-fdone">Show results</button>
 <input type="search" id="pl-q" placeholder="Find an object: M31, NGC 7000, Pacman..." autocomplete="off" spellcheck="false">
 <details id="pl-fd" open><summary style="cursor:pointer;color:var(--dim);margin:.2rem 0">Filters</summary>
 <h3>Catalogue</h3>${CATS.map(([k, n]) => `<label class="chk"><input type="checkbox" class="pl-cat" value="${k}"> ${n}<span class="cnt" data-cat="${k}"></span></label>`).join('')}
 <h3>My lists</h3><div id="pl-lflt"></div><button class="b" id="pl-lman" style="margin-top:.3rem">Manage lists</button>
 <h3>Type</h3>${GROUPS.map(([n, c], i) => `<label class="chk"><input type="checkbox" class="pl-type" value="${i}"> ${n}<span class="cnt" data-type="${i}"></span></label>`).join('')}
 <h3>Brightness and size</h3>
 <div class="row">Magnitude up to <input type="number" id="pl-mag" step="0.5" placeholder="any"></div>
 <div class="row">Size (arcmin) <input type="number" id="pl-smin" step="any" placeholder="min"> to <input type="number" id="pl-smax" step="any" placeholder="max"></div>
 <h3>Frame</h3>
 <div class="row"><select id="pl-fov"></select><button class="b" id="pl-fovedit">Edit</button></div>
 <select id="pl-fit"><option value="">Any size for the frame</option><option value="fit">Fits (10 to 90%)</option><option value="mosaic">Mosaic (90 to 200%)</option><option value="cover">Fits or mosaic (10 to 200%)</option><option value="small">Too small (under 10%)</option><option value="big">Too big (over 200%)</option><option value="custom">Custom range...</option></select>
 <div class="row" id="pl-fitc" style="display:none"><input type="number" id="pl-fmin" min="0" step="5" placeholder="min"> % to <input type="number" id="pl-fmax" min="0" step="5" placeholder="max"> % of the frame</div>
 <h3>Best month</h3>
 <div class="row"><select id="pl-month"><option value="">Any month</option>${MONTHS.map((m, i) => `<option value="${i}">${m}</option>`).join('')}</select><select id="pl-mspan"><option value="0">exact</option><option value="1">&plusmn;1 month</option><option value="2">&plusmn;2 months</option></select></div>
 <h3>Observing</h3>
 <select id="pl-shot"><option value="">Photographed or not</option><option value="no">Not yet photographed</option><option value="yes">Already photographed</option></select>
 <div class="row">At least <input type="number" id="pl-hours" step="0.5" min="0" placeholder="0"> usable hours</div>
 <label class="chk" title="Objects that never clear your horizon, or fall outside your capture window, tonight at this location"><input type="checkbox" id="pl-zero"> Also show objects with no usable hours</label>
 <div class="row">Altitude limit <input type="number" id="pl-cap" min="30" max="90"> °</div>
 <div class="row">Minimum altitude <input type="number" id="pl-minalt" min="0" max="60"> °</div>
 <label class="chk"><input type="checkbox" id="pl-skip"> Leave out objects that pass above the limit</label>
 <h3>Imaging type</h3>
 <label class="chk"><input type="checkbox" id="pl-kall" checked> All target types</label>
 <label class="chk" style="margin-left:1.3rem" title="Galaxies, clusters, reflection and dark nebulae"><input type="checkbox" class="pl-kind" value="bb" checked> Broadband (LRGB)</label>
 <label class="chk" style="margin-left:1.3rem" title="Emission nebulae, HII regions, supernova remnants, planetary nebulae"><input type="checkbox" class="pl-kind" value="nb" checked> Narrowband</label>
 <label class="chk" style="margin-left:1.3rem" title="Clusters with nebulosity and general nebulae, which can be shot either way"><input type="checkbox" class="pl-kind" value="dual" checked> Either (broadband or narrowband)</label>
 <h3>Ease of capture</h3>
 <select id="pl-ease" title="Based on the mean surface brightness of the target, your sky (Bortle class of the location), the filter type and your telescope"><option value="">Any</option><option value="0">Easy only</option><option value="1">Moderate or easier</option><option value="2">Challenging or easier</option><option value="3">Very hard or easier (hide out of reach)</option></select>
 <label class="chk"><input type="checkbox" id="pl-eznd" checked> Keep objects with no brightness data</label>
 <h3>Moon is OK for</h3>
 <label class="chk" title="Remove only the targets for which the Moon turns this filter red on the chosen night, over your capture window. Green ticks, including borderline ones, are kept"><input type="checkbox" class="pl-mf" value="lrgb"> Broadband (LRGB)</label>
 <label class="chk" title="Remove only the targets for which the Moon turns OIII red"><input type="checkbox" class="pl-mf" value="o3"> OIII</label>
 <label class="chk" title="Remove only the targets for which the Moon turns Ha/SII red"><input type="checkbox" class="pl-mf" value="ha"> Ha/SII</label>
 <h3>Sort by</h3>
 <select id="pl-sort"><option value="score">Best overall score</option><option value="hours">Most usable hours</option><option value="moon">Least Moon impact</option><option value="ease">Easiest to capture</option><option value="bright">Brightest</option><option value="size">Largest</option><option value="name">Name</option><option value="max">Highest point</option></select>
 <details id="pl-wd" style="margin-top:.5rem"><summary style="cursor:pointer;color:var(--dim)">Score weights</summary><div class="msg" style="margin:.3rem 0">How much each factor counts in the overall score. Only the proportions matter; a factor with no data for an object is left out for that object.</div>${FACT.map(([k, n]) => `<div class="row">${n} <input type="number" class="pl-w" data-k="${k}" min="0" max="100" step="5"></div>`).join('')}<button class="b" id="pl-wreset">Default weights</button></details>
 <button class="b" id="pl-reset" style="margin-top:.6rem">Reset filters</button>
 </details>
</div>
<div class="lc"><div id="pl-lh"><input type="search" id="pl-q2" placeholder="Find an object: M31, NGC 7000..." autocomplete="off" spellcheck="false"><button class="b" id="pl-fbtn">Filters</button></div><div id="pl-cmp"></div><div class="msg" id="pl-count"></div><div id="pl-lbar"></div><div class="list" id="pl-list"></div></div>
<div class="rc"><div id="pl-wx"></div><div id="pl-detail"></div></div>
<div id="pl-rep"></div>
</div>
<div id="pl-fbk"></div>
<div id="pl-tabs"><button data-t="f">Filters</button><button data-t="l" aria-current="true">List</button><button data-t="t">Target</button><button data-t="w">Weather</button></div>`;
  $('#planner').dataset.sub = sub; $$('.pl-sub').forEach(b => { b.setAttribute('aria-current', b.dataset.s == sub); b.onclick = () => setSub(b.dataset.s); });
  $('#planner').dataset.tab = tab; setHH(); let rz; addEventListener('resize', () => { setHH(); clearTimeout(rz); rz = setTimeout(() => { if (sel && $('#pl-detail').offsetParent) { paintCanvases(); paintYear(); } paintWx(); }, 200); });
  $$('#pl-tabs button').forEach(b => b.onclick = () => setTab(b.dataset.t));
  const compact = () => innerWidth < 700;
  $('#pl-fbtn').onclick = () => compact() ? setTab('f') : $('#planner').classList.add('fo');
  $('#pl-fdone').onclick = () => compact() ? setTab('l') : $('#planner').classList.remove('fo');
  $('#pl-fbk').onclick = () => $('#planner').classList.remove('fo');
  $('#pl-tmbtn').onclick = () => $('#planner').classList.toggle('tmo');
  $('#pl-q2').oninput = e => { $('#pl-q').value = e.target.value; shown = 300; refilter(); };
  $('#pl-q2').onkeydown = e => { if (e.key == 'Enter' && rows[0]) { pick(rows[0]); e.target.blur(); } };
  $('#pl-wxwin').onclick = () => wxUseClear(); $('#pl-wxall').onclick = () => setCapture('', '');
  $('#pl-order').onclick = editOrder; if ($('#pl-hide')) $('#pl-hide').onclick = e => { e.preventDefault(); window.cosmosHidePlanner && cosmosHidePlanner(); };
  if (SA) { $('#pl-shot').style.display = 'none'; }
  $('#pl-fd').open = true;
  const prefs = S.prefs; $('#pl-cap').value = prefs.cap; $('#pl-minalt').value = prefs.minAlt; $('#pl-mode').value = prefs.mode;
  $('#pl-edit').onclick = () => editLoc(S.locations.find(l => l.id == S.active)); $('#pl-new').onclick = () => editLoc(null);
  $('#pl-loc').onchange = e => { S.active = e.target.value; save(); recompute(); };
  $('#pl-fovedit').onclick = editFov;
  for (const id of ['#pl-date', '#pl-mode', '#pl-from', '#pl-to', '#pl-cap', '#pl-minalt']) $(id).oninput = () => { if (id == '#pl-cap' || id == '#pl-minalt' || id == '#pl-mode') { S.prefs = { ...S.prefs, cap: clamp(+$('#pl-cap').value || 80, 30, 90), minAlt: clamp(+$('#pl-minalt').value || 0, 0, 60), mode: $('#pl-mode').value }; S.prefsAt = Date.now(); save(); } recompute(); };
  $$('.pl-mf').forEach(c => c.oninput = () => { shown = 300; refilter(); });
  $('#pl-ease').oninput = $('#pl-eznd').oninput = () => { shown = 300; refilter(); };
  $('#pl-kall').oninput = e => { $$('.pl-kind').forEach(c => c.checked = e.target.checked); shown = 300; refilter(); };
  $$('.pl-kind').forEach(c => c.oninput = () => { $('#pl-kall').checked = $$('.pl-kind').every(x => x.checked); shown = 300; refilter(); });
  $('#pl-today').onclick = () => { const L = loc(); if (!L) return; $('#pl-date').value = todayAt(L.tz); $('#pl-date').oninput(); };
  for (const id of ['#pl-q', '#pl-mag', '#pl-smin', '#pl-smax', '#pl-fov', '#pl-fit', '#pl-fmin', '#pl-fmax', '#pl-month', '#pl-mspan', '#pl-shot', '#pl-hours', '#pl-zero', '#pl-skip', '#pl-sort']) $(id).oninput = () => { shown = 300; refilter(); };
  $$('.pl-cat,.pl-type').forEach(c => c.oninput = () => { shown = 300; refilter(); });
  paintListsFilter(); $('#pl-lman').onclick = editLists;
  $('#pl-fov').addEventListener('input', () => { rememberFov(); applyFovLimits(); if (sel) paintImg(sel); });
  $('#pl-fit').addEventListener('input', () => { $('#pl-fitc').style.display = $('#pl-fit').value == 'custom' ? 'flex' : 'none'; });
  const paintW = () => { const W = { ...W0, ...(S.prefs.weights || {}) }; $$('.pl-w').forEach(i => i.value = W[i.dataset.k]); }; paintW();
  $$('.pl-w').forEach(i => i.oninput = () => { S.prefs = { ...S.prefs, weights: { ...W0, ...(S.prefs.weights || {}), [i.dataset.k]: Math.max(0, +i.value || 0) } }; S.prefsAt = Date.now(); save(); refilter(); });
  $('#pl-wreset').onclick = () => { S.prefs = { ...S.prefs, weights: { ...W0 } }; S.prefsAt = Date.now(); save(); paintW(); refilter(); };
  $('#pl-q').onkeydown = e => { if (e.key == 'Enter' && rows[0]) pick(rows[0]); };
  $('#pl-reset').onclick = () => { $('#pl-q2').value = ''; $('#pl-q').value = $('#pl-mag').value = $('#pl-smin').value = $('#pl-smax').value = $('#pl-hours').value = ''; $('#pl-fit').value = $('#pl-shot').value = $('#pl-month').value = ''; $('#pl-fmin').value = $('#pl-fmax').value = ''; $('#pl-fitc').style.display = 'none'; $('#pl-mspan').value = '0'; $('#pl-skip').checked = false; $('#pl-zero').checked = false; $('#pl-sort').value = 'score'; $$('.pl-cat,.pl-type,.pl-list,.pl-mf').forEach(c => c.checked = false); $$('#pl-kall,.pl-kind').forEach(c => c.checked = true); $('#pl-ease').value = ''; $('#pl-eznd').checked = true; $('#pl-from').value = $('#pl-to').value = ''; refilter(); recompute(); };
  $('#pl-date').value = '';
  $('#pl-auth').onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.a == 'in') Sync.signIn(); if (b.dataset.a == 'out') Sync.signOut(); if (b.dataset.a == 'req') Sync.requestAccess(); if (b.dataset.a == 'chk') Sync.checkAccess().then(() => Sync.access == 'ok' && Sync.pull()); if (b.dataset.a == 'adm') adminPanel(); };
  addEventListener('resize', () => { if (document.body.dataset.tab == 'planner') drawDetail(); });
}
function paintAuth(saved) {
  const a = $('#pl-auth'); if (!a) return;
  const who = Sync.user ? esc(Sync.user.displayName || Sync.user.email) : '', out = '<button data-a="out">Sign out</button>';
  a.innerHTML = Sync.state == 'in' ? (Sync.access == 'ok' ? `<span>${who}${saved ? ' · saved' : ''}</span>${Sync.user.uid == OWNER_UID ? `<button data-a="adm">Access requests${Sync.pending ? ' (' + Sync.pending + ')' : ''}</button>` : ''}${out}`
      : Sync.access == 'checking' ? `<span>${who} · checking access...</span>`
      : Sync.access == 'requested' ? `<span>${who} · access requested, waiting for approval. Saved on this device only.</span><button data-a="chk">Check again</button>${out}`
      : Sync.access == 'denied' ? `<span>${who} · your request was not approved. Saved on this device only.</span>${out}`
      : `<span>${who} · not approved yet for saving to Google. Saved on this device only.</span><button data-a="req">Request access</button>${out}`)
    : Sync.state == 'out' ? `<span>Saved on this device only</span><button data-a="in">Sign in with Google to keep it in your account</button>`
    : Sync.state == 'loading' ? '<span>Connecting...</span>' : '<span>Saved on this device only</span>';
}
// the owner's list of requests and approved people
async function adminPanel() {
  const m = $('#pl-modal'); m.classList.add('open');
  m.innerHTML = '<div class="box"><h2>Access to saving</h2><p class="msg">Loading...</p></div>';
  let L; try { L = await Sync.lists(); } catch (e) { m.innerHTML = `<div class="box"><h2>Access to saving</h2><p class="msg">Could not load the list: ${esc(e.code || e.message)}</p><div class="bt"><button class="b" id="ad-x">Close</button></div></div>`; $('#ad-x').onclick = () => m.classList.remove('open'); return; }
  const dt = t => t ? new Date(t).toLocaleDateString() : '', row = (r, btns) => `<tr style="border-top:1px solid #333"><td>${esc(r.name || '(no name)')}</td><td>${esc(r.email)}</td><td>${dt(r.at)}</td><td style="white-space:nowrap">${btns}</td></tr>`;
  const bt = (act, uid, txt) => `<button class="b" data-act="${act}" data-uid="${esc(uid)}" style="margin-right:.3rem">${txt}</button>`;
  m.innerHTML = `<div class="box"><h2>Access to saving</h2>
<p class="msg">Anyone can use the planner on their own device. Only people you approve can save to your Google account. Only you (this account) can approve, deny or remove.</p>
<h3>Requests</h3><div style="overflow:auto"><table style="border-collapse:collapse;width:100%;font-size:.85rem">${L.reqs.map(r => row(r, (r.status == 'denied' ? '<span class="dim">declined</span> ' : bt('approve', r.uid, 'Approve') + bt('deny', r.uid, 'Deny')) + (r.status == 'denied' ? bt('approve', r.uid, 'Approve') : '') + bt('dismiss', r.uid, 'Delete request'))).join('') || '<tr><td class="dim">No requests.</td></tr>'}</table></div>
<h3>Approved people</h3><div style="overflow:auto"><table style="border-collapse:collapse;width:100%;font-size:.85rem">${L.allowed.map(r => row(r, bt('remove', r.uid, 'Remove access') + bt('wipe', r.uid, 'Remove and delete their data'))).join('') || '<tr><td class="dim">Nobody yet.</td></tr>'}</table></div>
<div class="bt"><button class="b" id="ad-x">Close</button></div></div>`;
  $('#ad-x').onclick = () => m.classList.remove('open');
  m.onclick = e => { const b = e.target.closest('button[data-act]'); if (!b) return; const r = [...L.reqs, ...L.allowed].find(x => x.uid == b.dataset.uid) || {};
    if (b.dataset.act == 'wipe' && !confirm('Remove access and delete everything they saved in your Google account?')) return; Sync.decide(b.dataset.uid, b.dataset.act, r); };
}

// ---------- objects
function prep() {
  const norm = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  for (const o of objs) {
    const [id, common, type, ra, dec, mag, maj, mnr, pa, m, c, con, x] = o.raw;
    Object.assign(o, { id, common, type, ra, dec, ra0: ra, dec0: dec, sind0: Math.sin(dec * D), cosd0: Math.cos(dec * D), mag, maj, min: mnr, pa, m, c, con, cosra: Math.cos(ra * D), sinra: Math.sin(ra * D), sind: Math.sin(dec * D), cosd: Math.cos(dec * D) });
    const keys = new Set([norm(id), ...(x || '').split(';').filter(Boolean).map(norm)]);
    if (m) keys.add('M' + m); if (c) keys.add('C' + c);
    o.keys = keys;
    o.aka = (x || '').split(';').filter(t => t && !/^LBN/.test(t) && t.toLowerCase() != String(common || '').toLowerCase()).map(t => t.replace(/^Sh2-/, 'Sh 2-'));   // other names, shown under the title in the list
    o.name = (m ? `M ${m} · ` : '') + id + (c ? ` · C ${c}` : '') + (common ? ` · ${common}` : '');
    o.cats = { messier: !!m, caldwell: !!c, ngc: /^NGC/.test(id), ic: /^IC/.test(id), sh2: [...keys].some(k => /^SH2\d/.test(k)), ldn: /^LDN \d/.test(id) || [...keys].some(k => /^LDN\d/.test(k)), barnard: /^B \d/.test(id) || [...keys].some(k => /^B\d+[A-Z]?$/.test(k)) };
    o.search = (o.name + ' ' + [...keys].join(' ') + ' ' + con + ' ' + (TYPES[type] || '')).toLowerCase();
    o.typeGroup = GROUPS.findIndex(g => g[1].includes(type));
  }
  matchPhotos();
}
function matchPhotos() {
  const norm = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  for (const o of objs) { o.shots = []; o.keyShots = []; o.inFrame = []; }
  for (const p of photos) {
    if ((p.category || 'deepsky') != 'deepsky') continue;
    const ks = new Set([norm(p.designation), p.messier ? 'M' + p.messier : '', p.caldwell ? 'C' + p.caldwell : '']); ks.delete('');
    const rad = (p.width_deg || 0) / 2 * 0.9;
    for (const o of objs) {
      const kh = [...ks].some(k => o.keys.has(k)); let pos = false;
      if (!kh && p.ra != null && rad) { const d = Math.acos(clamp(Math.sin(p.dec * D) * o.sind + Math.cos(p.dec * D) * o.cosd * Math.cos((p.ra - o.ra) * D), -1, 1)) / D; pos = d <= rad; }
      // a photo counts for the target it is named after; other objects that happen to lie inside its frame are only noted, unless the photo has no name to go by
      if (kh || (pos && !ks.size)) { o.shots.push(p); o.keyShots.push(p); } else if (pos) o.inFrame.push(p);
    }
  }
}

// ---------- visibility of every object through the chosen night
const loc = () => S.locations.find(l => l.id == S.active);
function recompute() {
  const L = loc(); const main = $('#pl-main');
  if (sub == 'solar') { if (L && !$('#pl-date').value) $('#pl-date').value = todayAt(L.tz); if (L) { const d0 = $('#pl-date').value; paintMoon(Date.UTC(+d0.slice(0, 4), +d0.slice(5, 7) - 1, +d0.slice(8, 10), 24) - L.lon / 15 * 36e5, null); } return loadSolar(); }
  if (!L) { rows = []; night = null; $('#pl-night').textContent = ''; $('#pl-list').innerHTML = `<div class="welcome"><h2 style="font:italic 1.5rem var(--serif);color:var(--ink)">Add your first location</h2><p>Give it a name, its latitude and longitude, and draw the horizon you actually have: trees, roofs and all. Nothing is saved anywhere until you add it.</p><button class="b" id="pl-first">Add a location</button></div>`; $('#pl-first').onclick = () => editLoc(null); $('#pl-count').textContent = ''; $('#pl-detail').innerHTML = ''; return; }
  const ds = $('#pl-date').value || ($('#pl-date').value = todayAt(L.tz));
  night = nightFor(L, ds, $('#pl-mode').value);
  paintWx();
  paintMoon(night.start !== null ? (night.start + night.end) / 2 : Date.UTC(+ds.slice(0, 4), +ds.slice(5, 7) - 1, +ds.slice(8, 10), 24) - L.lon / 15 * 36e5, null);
  $('#pl-night').textContent = night.start === null ? night.note : `Dark from ${clock(night.start, L.tz)} to ${clock(night.end, L.tz)} (${((night.end - night.start) / 36e5).toFixed(1)} hours)${night.note ? '. ' + night.note : ''}`;
  if (night.start === null) { rows = []; $('#pl-list').innerHTML = ''; $('#pl-count').textContent = ''; $('#pl-detail').innerHTML = ''; return; }
  precess((night.start + night.end) / 2);
  const n = Math.floor((night.end - night.start) / STEP) + 1, cl = new Float64Array(n), sl = new Float64Array(n), win = new Uint8Array(n);
  const fromV = $('#pl-from').value, toV = $('#pl-to').value, w0 = fromV ? +fromV.slice(0, 2) * 60 + +fromV.slice(3, 5) : null, w1 = toV ? +toV.slice(0, 2) * 60 + +toV.slice(3, 5) : null;
  for (let i = 0; i < n; i++) {
    const t = night.start + i * STEP, ls = lstDeg(t, L.lon) * D; cl[i] = Math.cos(ls); sl[i] = Math.sin(ls);
    if (w0 === null || w1 === null) win[i] = 1; else { const m = minutesOf(t, L.tz); win[i] = w0 <= w1 ? (m >= w0 && m <= w1) : (m >= w0 || m <= w1); }
  }
  const sp = Math.sin(L.lat * D), cp = Math.cos(L.lat * D), cap = S.prefs.cap, minA = S.prefs.minAlt, mt = moonTrack(L, night, n), mfr = mt.frac;
  paintMoon((night.start + night.end) / 2, moonNote(mt, L));
  for (const o of objs) {
    let segs = [], mblk = 0, mbmin = 999, use = 0, vis = 0, hi = 0, max = -90, first = -1, last = -1, uf = -1, ul = -1, altSum = 0, mi = 0, free = 0, smin = 999, smax = -1, nup = 0, asum = 0, ssum = 0, run = 0, best = 0, pu = -9;
    const ox = o.cosd * o.cosra, oy = o.cosd * o.sinra, clus = isStar(o), need = CL_A + CL_B * mfr;
    for (let i = 0; i < n; i++) {
      const ch = cl[i] * o.cosra + sl[i] * o.sinra, alt = Math.asin(clamp(sp * o.sind + cp * o.cosd * ch, -1, 1)) / D;
      if (alt > max) max = alt;
      if (!win[i] || alt <= 0 || alt < minA) continue;
      const sh = sl[i] * o.cosra - cl[i] * o.sinra;   // sin(lst - ra)
      const az = (Math.atan2(-o.cosd * sh, o.sind * cp - o.cosd * sp * ch) / D + 360) % 360;
      if (alt < hzAt(L, az)) continue;
      vis++; if (first < 0) first = i; last = i;
      if (alt >= cap) hi++; else {
        if (clus) {   // too close to the Moon: not usable. The stretches of clear and too-close time are kept for the lists
          const sp0 = mt.alt[i] > 0 ? Math.acos(clamp(ox * mt.x[i] + oy * mt.y[i] + o.sind * mt.z[i], -1, 1)) / D : null, bad = sp0 != null && sp0 < need, g = segs[segs.length - 1];
          if (g && g.bad == bad && g.e == i - 1) { g.e = i; if (sp0 == null) g.down = true; else { if (g.s0 == null) g.s0 = sp0; g.s1 = sp0; } } else segs.push({ bad, b: i, e: i, s0: sp0, s1: sp0, down: sp0 == null });
          if (bad) { mblk++; if (sp0 < mbmin) mbmin = sp0; continue; }
        }
        use++; if (uf < 0) uf = i; ul = i; altSum += alt; run = pu == i - 1 ? run + 1 : 1; pu = i; if (run > best) best = run;
        if (mt.alt[i] <= 0) free++; else { nup++; asum += mt.alt[i]; const sep = Math.acos(clamp(ox * mt.x[i] + oy * mt.y[i] + o.sind * mt.z[i], -1, 1)) / D; mi += mfr * moonG(sep) * Math.sqrt(Math.sin(mt.alt[i] * D)); ssum += sep; if (sep < smin) smin = sep; if (sep > smax) smax = sep; }
      }
    }
    o.st = { use: use * STEP / 36e5, vis: vis * STEP / 36e5, hi: hi * STEP / 36e5, max, first, last, uf, ul, malt: use ? altSum / use : 0, mi: use ? mi / use : 0, mfree: free * STEP / 36e5, nup, I: mfr, msep: nup ? ssum / nup : 0, mmalt: nup ? asum / nup : -9, smin: smax >= 0 ? smin : null, smax: smax >= 0 ? smax : null, run: best * STEP / 36e5, clus, mblk: mblk * STEP / 36e5, mbmin, mneed: need, segs };
  }
  cmpCompute(); paintCmp(); refilter();
  if (sub == 'report' && !repInit) { repInit = true; loadReport(); }
}
const fovSel = () => S.fovs.find(f => f.id == $('#pl-fov').value);
function refilter() {
  const L = loc(); if (!L || !night || night.start === null) return;
  if ($('#pl-q2') && document.activeElement != $('#pl-q2')) $('#pl-q2').value = $('#pl-q').value;
  const q = $('#pl-q').value.trim().toLowerCase().replace(/\s+/g, ' '), qn = q.replace(/[^a-z0-9]/g, ''), cats = $$('.pl-cat:checked').map(c => c.value), types = $$('.pl-type:checked').map(c => +c.value);
  const mag = parseFloat($('#pl-mag').value), smin = parseFloat($('#pl-smin').value), smax = parseFloat($('#pl-smax').value), hrs = parseFloat($('#pl-hours').value) || 0, fov = fovSel(), fit = $('#pl-fit').value, fmin = parseFloat($('#pl-fmin').value), fmax = parseFloat($('#pl-fmax').value), mth = $('#pl-month').value, mspan = +$('#pl-mspan').value, shot = $('#pl-shot').value, skip = $('#pl-skip').checked, zero = $('#pl-zero') ? $('#pl-zero').checked : false;
  const short = fov ? Math.min(fov.w, fov.h) * 60 : 0;   // arcmin
  { const X = fov ? Math.round(mosaicOf(fov).k * 100) : 200, lab = { mosaic: `Mosaic (90 to ${X}%)`, cover: `Fits or mosaic (10 to ${X}%)`, big: `Too big (over ${X}%)` }; for (const op of $$('#pl-fit option')) if (lab[op.value] && op.textContent != lab[op.value]) op.textContent = lab[op.value]; }
  scoreAll();
  if (mth !== '') { const k = monthKey(); if (mKey != k) { monthCalc(objs, k); mKey = k; } }
  ezUpdate(); const ease = $('#pl-ease')?.value ?? '', eznd = $('#pl-eznd') ? $('#pl-eznd').checked : true;
  const mflt = $$('.pl-mf:checked').map(c => c.value), kinds = $$('.pl-kind:checked').map(c => c.value);
  const lsel = $$('.pl-list:checked').map(c => c.value), lsets = new Map(S.lists.map(l => [l.id, new Set(l.ids)])), inAny = new Set(S.lists.flatMap(l => l.ids));
  const pred = (o, forReport, omit) => {   // omit: the filter a facet count leaves out (the box ticked for "leave out objects above the limit" is the separate constant skip)
    if (q && !(o.search.includes(q) || (qn && [...o.keys].some(k => k.toLowerCase() == qn || (qn.length > 2 && k.toLowerCase().startsWith(qn)))))) return false;
    if (omit != 'cat' && cats.length && !cats.some(c => o.cats[c])) return false;
    if (lsel.length && !lsel.some(id => id == '*' ? !inAny.has(o.id) : lsets.get(id)?.has(o.id))) return false;
    if (omit != 'type' && types.length && !types.includes(o.typeGroup)) return false;
    if (kinds.length && kinds.length < 3 && !kinds.includes(kindOf(o))) return false;
    if (!isNaN(mag) && (o.mag == null || o.mag > mag)) return false;
    if (!isNaN(smin) && (o.maj == null || o.maj < smin)) return false;
    if (!isNaN(smax) && (o.maj == null || o.maj > smax)) return false;
    if (fit && fov && short) { if (o.maj == null) return false; const r = o.maj / short, mo = mosaicOf(fov), ok = o.maj <= mo.long && (o.min == null || o.min <= mo.short); if (fit == 'fit' && !(r >= .1 && r <= .9)) return false; if (fit == 'mosaic' && !(r > .9 && ok)) return false; if (fit == 'cover' && !(r >= .1 && ok)) return false; if (fit == 'small' && !(r < .1)) return false; if (fit == 'big' && ok) return false; if (fit == 'custom' && ((!isNaN(fmin) && r * 100 < fmin) || (!isNaN(fmax) && r * 100 > fmax))) return false; }
    if (shot == 'no' && o.shots.length) return false; if (shot == 'yes' && !o.shots.length) return false;
    { const z = easeOf(o); if (!z && !eznd) return false; if (ease !== '' && z && z.lvl > +ease) return false; }   // no brightness data: dropped when the box is unticked, whatever the ease filter says
    if (forReport) return true;   // the report has its own hours and month rules
    if (mth !== '') { if (o.bm < 0) return false; const dm = Math.abs(o.bm - +mth); if (Math.min(dm, 12 - dm) > mspan) return false; }
    if (eff(o) < hrs) return false;
    if (!zero && !q && eff(o) <= 0) return false;   // no usable hours here: hidden unless you ask for it or search by name
    if (skip && o.st.hi > 0) return false;
    if (mflt.length) { const c = moonChk(o.st); if (mflt.some(f => !c[f].ok)) return false; }
    return true;
  };
  lastPred = pred; rows = objs.filter(o => pred(o));
  if (window.PlannerReport && PlannerReport.stale) PlannerReport.stale();
  const by = { ease: (a, b) => (easeOf(a)?.e ?? 99) - (easeOf(b)?.e ?? 99) || eff(b) - eff(a), score: (a, b) => b.score - a.score || eff(b) - eff(a), moon: (a, b) => (b.st.use ? moonMain(b)[1].m : -99) - (a.st.use ? moonMain(a)[1].m : -99) || eff(b) - eff(a), hours: (a, b) => eff(b) - eff(a) || (a.mag ?? 99) - (b.mag ?? 99), bright: (a, b) => (a.mag ?? 99) - (b.mag ?? 99), size: (a, b) => (b.maj ?? 0) - (a.maj ?? 0), name: (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }), max: (a, b) => b.st.max - a.st.max }[$('#pl-sort').value];
  rows.sort(by);
  if (!q) rows = rows.filter(o => o.st.max > 0);
  paintFilterCounts(q);
  paintList();
}

// "shown / total" beside each catalogue and type: how many objects of that catalogue or type match all the OTHER filters, out of all objects in it
function paintFilterCounts(q) {
  const shownC = {}, shownT = {}, totC = {}, totT = {};
  for (const o of objs) {
    for (const [k] of CATS) if (o.cats[k]) totC[k] = (totC[k] || 0) + 1;
    totT[o.typeGroup] = (totT[o.typeGroup] || 0) + 1;
    if (!(q || o.st.max > 0)) continue;
    if (lastPred(o, false, 'cat')) for (const [k] of CATS) if (o.cats[k]) shownC[k] = (shownC[k] || 0) + 1;
    if (lastPred(o, false, 'type')) shownT[o.typeGroup] = (shownT[o.typeGroup] || 0) + 1;
  }
  $$('.cnt[data-cat]').forEach(e => { const k = e.dataset.cat; e.textContent = `${(shownC[k] || 0).toLocaleString()} / ${(totC[k] || 0).toLocaleString()}`; });
  $$('.cnt[data-type]').forEach(e => { const k = +e.dataset.type; e.textContent = `${(shownT[k] || 0).toLocaleString()} / ${(totT[k] || 0).toLocaleString()}`; });
}

function paintMoon(t, note) {
  const m = moonIllum(t), [, name, em] = phaseName(m.phase);
  $('#pl-moon').innerHTML = `<span title="Moon at the middle of the night">${em} ${name}, ${Math.round(m.frac * 100)}% lit${note ? ' &middot; ' + note : ''}</span>`;
}
function moonNote(mt, L) {
  const n = mt.alt.length, up0 = mt.alt[0] > 0; let i = 1; while (i < n && (mt.alt[i] > 0) == up0) i++;
  if (i >= n) return up0 ? 'up all night' : 'below the horizon all night';
  return `${up0 ? 'sets' : 'rises'} ${clock(night.start + i * STEP, L.tz)}`;
}
// the best month of every object: the month with the most usable hours (ties go to the higher sky), worked out with your horizon
let mKey = '';
function monthKey() { const L = loc(); return [L.id, L.updated, $('#pl-mode').value, S.prefs.cap, S.prefs.minAlt, $('#pl-from').value, $('#pl-to').value, ($('#pl-date').value || '').slice(0, 4)].join('|'); }
function monthCalc(list, key) {
  const L = loc(), year = +($('#pl-date').value || todayAt(L.tz)).slice(0, 4), mode = $('#pl-mode').value, cap = S.prefs.cap, minA = S.prefs.minAlt, [w0, w1] = winMin(), sp = Math.sin(L.lat * D), cp = Math.cos(L.lat * D), hmin = Math.min(...L.horizon), hmax = Math.max(...L.horizon);
  for (const o of list) { o.mh = new Float32Array(12); o.ma = new Float32Array(12); }
  for (let m = 0; m < 12; m++) {
    const nt = nightFor(L, `${year}-${String(m + 1).padStart(2, '0')}-15`, mode); if (nt.start === null) continue;
    const n = Math.floor((nt.end - nt.start) / STEP) + 1, cl = new Float64Array(n), sl = new Float64Array(n), win = new Uint8Array(n);
    for (let i = 0; i < n; i++) { const t = nt.start + i * STEP, ls = lstDeg(t, L.lon) * D; cl[i] = Math.cos(ls); sl[i] = Math.sin(ls); if (w0 === null || w1 === null) win[i] = 1; else { const mm = minutesOf(t, L.tz); win[i] = w0 <= w1 ? (mm >= w0 && mm <= w1) : (mm >= w0 || mm <= w1); } }
    for (const o of list) {
      let use = 0, sum = 0;
      for (let i = 0; i < n; i++) {
        if (!win[i]) continue; const ch = cl[i] * o.cosra + sl[i] * o.sinra, alt = Math.asin(clamp(sp * o.sind + cp * o.cosd * ch, -1, 1)) / D;
        if (alt <= 0 || alt < minA || alt >= cap || alt < hmin) continue;
        if (alt < hmax) { const sh = sl[i] * o.cosra - cl[i] * o.sinra, az = (Math.atan2(-o.cosd * sh, o.sind * cp - o.cosd * sp * ch) / D + 360) % 360; if (alt < hzAt(L, az)) continue; }
        use++; sum += alt;
      }
      o.mh[m] = use * STEP / 36e5; o.ma[m] = use ? sum / use : 0;
    }
  }
  for (const o of list) { let b = -1, bv = 0.05; for (let m = 0; m < 12; m++) { const v = o.mh[m] + o.ma[m] / 1000; if (o.mh[m] >= .05 && v > bv) { bv = v; b = m; } } o.bm = b; o.mkey = key; }
}
// the stretches of the night when a cluster is clear of the Moon and when it is too close, with the Moon's distance at each end
function moonTimes(o) {
  const s = o.st, L = loc(), t = i => clock(night.start + i * STEP, L.tz), d = x => x == null ? '' : `${Math.round(x)}&deg;`;
  const fmt = g => `${t(g.b)} to ${t(g.e)}${g.s0 == null ? ' (Moon down)' : ` (Moon ${d(g.s0)}${Math.round(g.s0) != Math.round(g.s1) ? ' to ' + d(g.s1) : ''} away${g.down ? ', down for part of it' : ''})`}`;
  const segs = s.segs || [], ok = segs.filter(g => !g.bad).map(fmt), bad = segs.filter(g => g.bad).map(fmt);
  return { ok, bad };
}
const moonLine = o => {
  const s = o.st, k = kindOf(o);
  if (s.clus) {
    const need = Math.round(s.mneed);
    if (!s.use && !s.mblk) return '';
    if (!s.nup && !s.mblk) return '<span class="mg">Moon: down while you can shoot it</span>';
    const T = moonTimes(o);
    return `Moon: needs ${need}&deg; away${T.ok.length ? ` &middot; <span class="mg">Clear: ${T.ok.join('; ')}</span>` : ''}${T.bad.length ? ` &middot; <span class="${s.use ? 'mf' : 'mp'}">Too close: ${T.bad.join('; ')} (${s.mblk.toFixed(1)} h lost, closest ${Math.round(s.mbmin)}&deg;)</span>` : ''}${!T.bad.length ? ' &middot; <span class="mg">never too close to the Moon</span>' : ''}`;
  }
  if (!s.use) return '';
  if (!s.nup) return '<span class="mg">Moon: down while you can shoot it</span>';
  const c = moonChk(s), [mk, mc] = moonMain(o), [w, cl] = moonRate(mc);
  const chips = Object.entries(MF).map(([key, v]) => `<span class="${c[key].ok ? 'mg' : 'mp'}">${v[0]} ${c[key].ok ? '\u2713' : '\u2717'}</span>`).join(' ');
  const via = k == 'bb' ? 'broadband' : k == 'nb' ? 'narrowband' : mk == 'lrgb' ? 'broadband' : 'narrowband';
  return `Moon: ${chips} &middot; <span class="${cl}">${w}</span> for ${via} &middot; ${Math.round(s.smin)}&deg;${Math.round(s.smax) != Math.round(s.smin) ? ' to ' + Math.round(s.smax) + '&deg;' : ''} away${s.mfree > 0 ? ` &middot; ${s.mfree.toFixed(1)} h moon-free` : ''}`;
};
function paintList() {
  const L = loc();
  $('#pl-count').textContent = rows.length ? `${rows.length.toLocaleString()} object${rows.length == 1 ? '' : 's'} match your filters and search (the catalogue holds ${objs.length.toLocaleString()}). ${cmpLocs.length ? `Hours are the best of ${cmpLocs.length + 1} sites. ` : ''}Usable hours are time clear of your obstructions and below the ${S.prefs.cap}° limit.` : 'No object matches. Loosen a filter, or check the dates and the window above.';
  const fov = fovSel(), short = fov ? Math.min(fov.w, fov.h) * 60 : 0;
  $('#pl-list').innerHTML = rows.slice(0, shown).map((o, i) => {
    const s = o.st, span = s.first >= 0 ? `${clock(night.start + s.first * STEP, L.tz)} to ${clock(night.start + s.last * STEP, L.tz)}` : 'blocked or below the horizon';
    return `<button class="r" data-i="${i}" ${sel == o ? 'aria-current="true"' : ''}><em>${eff(o).toFixed(1)} h<small style="text-align:right" title="Overall score out of 100 (weights are in the filters)">score ${Math.round(o.score)}</small></em><b>${esc(o.name)}</b>${bmIcon(o, i)} <span class="bd" title="${KIND_TXT[kindOf(o)][1]} target, judged from its type">${KIND_TXT[kindOf(o)][0]}</span>${ezChip(o)}${!o.shots.length && o.inFrame.length ? ` <span class="dim" title="Inside the frame of your photo ${esc(o.inFrame[0].title)}. Not counted as photographed">in frame of ${esc(o.inFrame[0].designation || o.inFrame[0].title)}</span>` : ''}${o.shots.length ? ` <span class="ok pg" role="link" tabindex="0" data-i="${i}" title="${o.shots.length > 1 ? 'Photographed ' + o.shots.length + ' times. Open the first photo in the gallery' : 'Open this photo in the gallery'}">&#10003; <u>photo</u></span>` : ''}
${o.aka.length ? `<small class="xa">also ${esc(o.aka.slice(0, 5).join(' · '))}${o.aka.length > 5 ? ' …' : ''}</small>` : ''}<small>${TYPES[o.type] || o.type}${o.mag != null ? ` · mag ${o.mag}` : ''}${o.maj ? ` · ${o.maj >= 60 ? (o.maj / 60).toFixed(1) + '°' : Math.round(o.maj) + '′'}` : ''}${short && o.maj ? ` (${Math.round(o.maj / short * 100)}% of frame)` : ''} · ${o.con}<span class="xl"><br>${span}${s.clus && s.mblk ? ' above your horizon' : ''} · highest ${Math.round(s.max)}°${s.hi > 0 ? ` <span class="warn">· ${s.hi.toFixed(1)} h above ${S.prefs.cap}°</span>` : ''}${s.run > 0 && s.run < s.use - .05 ? ` · longest stretch ${s.run.toFixed(1)} h` : ''}${o.mkey && o.mkey == mKey && o.bm >= 0 ? ` · best month ${MONTHS[o.bm]}` : ''}</span>${moonLine(o) ? '<br>' + moonLine(o) : ''}${cmpLocs.length ? '<span class="xl"><br>' + [[L, s.use, s.uf >= 0 ? [night.start + s.uf * STEP, night.start + s.ul * STEP] : null], ...cmpLocs.map(C => [C, o.cmp[C.id] || 0, o.span[C.id]])].map(([C, h, sp]) => `<span class="${C.id == o.bestId && o.best > 0 ? 'bs' : ''}">${esc(C.name)} ${h.toFixed(1)} h${sp ? ` (${clock(sp[0], C.tz)} to ${clock(sp[1], C.tz)})` : ''}</span>`).join('<br>') + '</span>' : ''}</small></button>`;
  }).join('') + (rows.length > shown ? `<button class="r" id="pl-more">Show more (${rows.length - shown} left)</button>` : '');
  $$('.r[data-i]').forEach(b => b.onclick = () => pick(rows[+b.dataset.i]));
  $$('.bm').forEach(g => { const go = e => { e.stopPropagation(); e.preventDefault(); const o = rows[+g.dataset.i]; if (o) listMenu(o, g); }; g.onclick = go; g.onkeydown = e => { if (e.key == 'Enter' || e.key == ' ') go(e); }; });
  paintListBar();
  $$('.pg').forEach(g => { const go = e => { e.stopPropagation(); e.preventDefault(); const o = rows[+g.dataset.i]; if (o && o.shots[0]) location.hash = '#photo/' + encodeURIComponent(o.shots[0].id); }; g.onclick = go; g.onkeydown = e => { if (e.key == 'Enter' || e.key == ' ') go(e); }; });
  const mo = $('#pl-more'); if (mo) mo.onclick = () => { shown += 300; paintList(); };
  if (!sel || !rows.includes(sel)) { if (rows[0]) pick(rows[0], true); else drawDetail(); } else drawDetail();
}
function pick(o, quiet) { sel = o; $$('.r[data-i]').forEach(b => b.setAttribute('aria-current', rows[+b.dataset.i] == o)); tIdx = null; drawDetail(); if (!quiet) { if (innerWidth < 700) setTab('t'); else if (innerWidth < 1100) { const rc = $('#planner .rc'); if (rc) rc.scrollTop = 0; } } }

// ---------- one object: sky dome, altitude chart, facts
let tIdx = null, track = null;
function trackOf(o, L) {
  const n = Math.floor((night.end - night.start) / STEP) + 1, cap = S.prefs.cap, minA = S.prefs.minAlt, out = { n, alt: [], az: [], st: [], why: [] };
  for (let i = 0; i < n; i++) {
    const t = night.start + i * STEP, [alt, az] = altAz(o.ra, o.dec, lstDeg(t, L.lon), L.lat), h = hzAt(L, az);
    out.alt.push(alt); out.az.push(az); out.why.push(alt <= 0 ? 0 : (alt < h ? 1 : 0) | (alt < minA ? 2 : 0)); out.st.push(alt <= 0 ? 0 : alt < Math.max(h, minA) ? 1 : alt >= cap ? 3 : 2);   // 0 below the horizon, 1 behind an obstruction or under the minimum altitude (why: bit 1 obstruction, bit 2 minimum), 2 usable, 3 above the limit
  }
  return out;
}
const ticks = L => { const r = []; for (let i = 0; i < track.n; i++) { const t = night.start + i * STEP, h = Math.floor(minutesOf(t, L.tz) / 60), h0 = i ? Math.floor(minutesOf(t - STEP, L.tz) / 60) : -1; if (h != h0 && i) { const j = minutesOf(t, L.tz) % 60 < 5 ? i : i - 1; r.push([j, (h % 12 || 12) + (h < 12 ? 'AM' : 'PM'), h]); } } return r; };
const COL = { 1: '#7b8296', 2: '#ffd34d', 3: '#ff5a4a' };
function drawDetail() {
  const L = loc(), d = $('#pl-detail'); if (!L || !night || night.start === null) { d.innerHTML = ''; return; }
  if (!sel) { d.innerHTML = '<p class="msg">Select an object to see its path across your sky.</p>'; return; }
  const o = sel, s = o.st; track = trackOf(o, L); const tr = track; if (tIdx == null || tIdx >= tr.n) tIdx = Math.floor(tr.n / 2);
  if (!$('#pl-dome')) {
    d.innerHTML = `<div class="card"><div style="display:flex;gap:.6rem;justify-content:space-between;align-items:flex-start"><h2 id="pl-title" style="font:italic 1.5rem var(--serif);margin:0"></h2><button class="b" id="pl-lbtn" style="flex:none"></button></div><div class="sub dim" id="pl-sub"></div>
<canvas id="pl-dome"></canvas>
<div class="key"><span><i style="background:#ffd34d"></i>clear of obstructions</span><span><i style="background:#ff5a4a"></i>above the maximum altitude (red line)</span><span><i style="background:#7b8296"></i>behind an obstruction or below the minimum altitude</span><span class="pl-minkey"><i style="background:#6ea8ff"></i>minimum altitude (blue line)</span><span><i style="background:#2a3557;border:1px dashed #6c7fb3"></i>your obstructions</span></div>
<label class="dim" style="font-size:.8rem">Time: <b id="pl-tt" style="color:var(--ink)"></b></label><input type="range" id="pl-t" min="0" step="1">
<canvas id="pl-alt" style="margin-top:.6rem"></canvas>
<dl class="facts" id="pl-facts"></dl></div>
<div class="card" style="margin-top:.8rem"><h3 style="margin-top:0">Sky survey picture</h3><div class="imgbox" id="pl-imgbox" title="Click to turn the frame 90 degrees"></div><div class="msg" id="pl-imgnote"></div></div>
<div class="card" style="margin-top:.8rem"><h3 style="margin-top:0">Through the year</h3><div class="msg">Usable hours each night, for every night of the year. Tick the sites to draw. The result is almost the same every year.</div><div class="chips" id="pl-yrchips" style="gap:.4rem .9rem"></div><canvas id="pl-yrcv" style="touch-action:pan-y"></canvas><div class="msg" id="pl-yrread">&nbsp;</div></div>`;
    $('#pl-t').oninput = e => { tIdx = +e.target.value; paintCanvases(); };
  }
  paintImg(o);
  { const b = $('#pl-lbtn'), n = listsOf(o).length; b.innerHTML = (n ? '&#9733; ' : '&#9734; ') + 'Lists' + (n ? ` (${n})` : ''); b.onclick = () => listMenu(o, b); }
  $('#pl-title').textContent = o.name; $('#pl-sub').textContent = `${TYPES[o.type] || o.type} in ${o.con}`;
  const sl = $('#pl-t'); sl.max = tr.n - 1; sl.value = tIdx;
  const runs = (pred) => { const r = []; let a = -1; for (let i = 0; i <= tr.n; i++) { const ok = i < tr.n && pred(tr.st[i], i); if (ok && a < 0) a = i; if (!ok && a >= 0) { r.push(`${clock(night.start + a * STEP, L.tz)} to ${clock(night.start + (i - 1) * STEP, L.tz)}`); a = -1; } } return r.join(', ') || 'none'; };
  const fov = fovSel(), shots = o.shots;
  $('#pl-facts').innerHTML = [
    ['Usable', `${s.use.toFixed(1)} h (${runs(v => v == 2)})`], s.hi > 0 ? ['Above the maximum', `<span class="warn">${s.hi.toFixed(1)} h above ${S.prefs.cap}° (${runs(v => v == 3)})</span>`] : null,
    ['Behind obstructions', runs((v, i) => v == 1 && (tr.why[i] & 1))], S.prefs.minAlt > 0 ? [`Below the minimum (${S.prefs.minAlt}°)`, runs((v, i) => v == 1 && (tr.why[i] & 2))] : null, ['Highest point', `${Math.round(Math.max(...tr.alt))}° at ${clock(night.start + tr.alt.indexOf(Math.max(...tr.alt)) * STEP, L.tz)}`],
    o.mag != null ? ['Magnitude', o.mag] : null, o.maj ? ['Size', `${o.maj >= 60 ? (o.maj / 60).toFixed(2) + '°' : o.maj + '′'}${o.min ? ' × ' + (o.min >= 60 ? (o.min / 60).toFixed(2) + '°' : o.min + '′') : ''}`] : null,
    fov && o.maj ? ['In your frame', `${Math.round(o.maj / (Math.min(fov.w, fov.h) * 60) * 100)}% of the short side of ${esc(fov.name)}${o.maj > Math.min(fov.w, fov.h) * 60 * .9 ? ' (needs a mosaic' + (o.maj > mosaicOf(fov).long ? ', more than your telescope\'s mosaic limit' : '') + ')' : o.maj < Math.min(fov.w, fov.h) * 6 ? ' (small)' : ''}`] : null,
    ['Imaging', `${KIND_TXT[kindOf(o)][1]}, judged from the object type`],
    (() => { const z = easeOf(o); if (!z) return ['Ease of capture', 'no brightness data (this object has no magnitude or size in the catalogue)']; const k = kindOf(o); if (z.star) return ['Ease of capture', `${ezChip(o).trim()} Estimated exposure for a good result: ${fmtH(z.h, z.low)}${o.keyShots.length ? ` (you used ${(Math.max(...o.keyShots.map(p => +p.total_integration_time || 0)) / 3600).toFixed(1)} h)` : ''}. A star cluster is judged by its magnitude (${o.mag}), because its stars are resolved. Surface brightness and sky darkness matter little.`]; return ['Ease of capture', `${ezChip(o).trim()} Estimated exposure for a good result: ${fmtH(z.h, z.low)}${o.keyShots.length ? ` (you used ${(Math.max(...o.keyShots.map(p => +p.total_integration_time || 0)) / 3600).toFixed(1)} h)` : ''}. ${z.low ? 'Low confidence: the catalogue magnitude of a large or mixed object covers its whole area, so the real figure could be several times higher or lower. ' : ''}From the mean surface brightness of ${z.sb.toFixed(1)} mag per square arcsecond${DIFFUSE.has(o.type) && o.maj > DCAP ? ` (over the brightest ${DCAP}′ only, as it is a large diffuse object)` : ''}${o.type == 'Cl+N' ? `, plus ${CLN} mag because the catalogue magnitude of a cluster with nebulosity is mostly its stars` : ''}${EZ_BONUS[k] ? `, with a ${EZ_BONUS[k].toFixed(1)} mag allowance for narrowband filters` : ''}, ${EZ.sqm != null ? `a Bortle ${loc().bortle} sky` : 'no Bortle class set for this location, so a Bortle 4 sky'}${EZ.ap ? ` and an aperture of ${fovSel().ap} mm` : ''}${(EZ.man || (EZ.mnb && grpOf(o) == 'nb')) ? `, plus your adjustment of ${(EZ.man + (grpOf(o) == 'nb' ? EZ.mnb : 0)).toFixed(1)} mag` : ''}.`]; })(),
    (() => { if (!o.st.use && !o.st.mblk) return null; const m = moonLine(o); return m ? ['Moon that night', m.replace(/^Moon: /, '')] : null; })(),
    (() => { monthCalc([o], monthKey()); if (o.bm < 0) return null; const top = Math.max(...o.mh), good = MONTHS.filter((_, i) => o.mh[i] >= .75 * top); return ['Best month', `${MONTHS[o.bm]} (${o.mh[o.bm].toFixed(1)} usable hours a night). Good from ${good[0]} to ${good[good.length - 1]}`]; })(),
    (() => { const c = scoreAll(), r = scoreParts(o, c), lab = Object.fromEntries(FACT); return ['Score', `${Math.round(r.total)} of 100<br><small>${r.parts.map(([k, v]) => `${lab[k]} ${Math.round(v * 100)}%`).join(' &middot; ')}${r.gate < .995 ? ` &middot; few usable hours: score x${r.gate.toFixed(2)}` : ''}</small>`]; })(),
    (o.raw[12] || '').trim() ? ['Also known as', esc((o.raw[12] || '').split(';').filter(Boolean).join(', '))] : null,
    ['Position (J2000)', `RA ${(o.ra0 / 15).toFixed(3)} h, Dec ${o.dec0.toFixed(2)}°`],
    SA ? null : ['Photographed', shots.length ? shots.map(p => `<a href="#photo/${encodeURIComponent(p.id)}" style="color:inherit">${esc(p.title)}</a>`).join(', ') : 'not yet' + (o.inFrame.length ? ` (inside the frame of ${o.inFrame.map(p => `<a href="#photo/${encodeURIComponent(p.id)}" style="color:inherit">${esc(p.title)}</a>`).join(', ')})` : '')]
  ].filter(Boolean).map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
  paintCanvases(); paintYear();
}
function setup(c, h) { const w = c.clientWidth || 400, r = devicePixelRatio || 1; c.width = Math.round(w * r); c.height = Math.round(h * r); c.style.height = h + 'px'; const x = c.getContext('2d'); x.setTransform(r, 0, 0, r, 0, 0); return [x, w, h]; }
function paintCanvases() {
  const L = loc(), o = sel; if (!L || !o || !track || !$('#pl-dome') || !$('#pl-dome').offsetParent) return; const tr = track, t = night.start + tIdx * STEP; { const i = tIdx, az = tr.az[i], dirs = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'], dir = dirs[Math.round(az / 22.5) % 16], st = tr.st[i], wy = tr.why[i], mn = S.prefs.minAlt;
    const state = st == 0 ? 'below the horizon' : st == 3 ? `above the maximum altitude of ${S.prefs.cap}°` : st == 1 ? [wy & 1 ? 'behind an obstruction' : '', wy & 2 ? `below the minimum altitude of ${mn}°` : ''].filter(Boolean).join(' and ') : 'clear';
    $('#pl-tt').textContent = clock(t, L.tz) + ` (${Math.round(tr.alt[i])}° up, azimuth ${Math.round(az)}° ${dir}, ${state})`; }
  { const mk = $('.pl-minkey'); if (mk) mk.style.display = S.prefs.minAlt > 0 ? '' : 'none'; }
  // sky dome: zenith in the middle, north up, east on the left (as you see it looking up)
  const size = Math.min($('#pl-dome').parentElement.clientWidth - 24, 560), cv = $('#pl-dome'); cv.style.maxWidth = size + 'px'; const [x, w, h] = setup(cv, size), cx = w / 2, cy = h / 2, R = Math.min(cx, cy) - 18, cap = S.prefs.cap;
  const P = (alt, az) => { const r = R * (90 - alt) / 90; return [cx - r * Math.sin(az * D), cy - r * Math.cos(az * D)]; };
  x.clearRect(0, 0, w, h); x.fillStyle = '#070b16'; x.beginPath(); x.arc(cx, cy, R, 0, 7); x.fill();
  const lst = lstDeg(t, L.lon);
  x.lineWidth = 1; x.strokeStyle = '#18233f'; for (const a of [30, 60]) { x.beginPath(); x.arc(cx, cy, R * (90 - a) / 90, 0, 7); x.stroke(); }
  x.beginPath(); x.moveTo(cx - R, cy); x.lineTo(cx + R, cy); x.moveTo(cx, cy - R); x.lineTo(cx, cy + R); x.stroke();
  // RA / Dec grid
  const line = (pts, col) => { x.strokeStyle = col; x.beginPath(); let pen = false; for (const [ra, dec] of pts) { const [al, az] = altAz(ra, dec, lst, L.lat); if (al <= 0) { pen = false; continue; } const [px, py] = P(al, az); pen ? x.lineTo(px, py) : x.moveTo(px, py); pen = true; } x.stroke(); };
  for (let dec = -60; dec <= 60; dec += 30) { const pts = []; for (let ra = 0; ra <= 360; ra += 3) pts.push([ra, dec]); line(pts, '#1d3158'); }
  for (let hr = 0; hr < 24; hr += 2) { const pts = []; for (let dec = -85; dec <= 85; dec += 5) pts.push([hr * 15, dec]); line(pts, '#1d3158'); const [al, az] = altAz(hr * 15, Math.sign(L.lat || 1) * 30, lst, L.lat); if (al > 12) { const [px, py] = P(al, az); x.fillStyle = '#4a5f8f'; x.font = '10px system-ui'; x.fillText(hr + 'h', px + 2, py - 2); } }
  if (sky) { x.strokeStyle = '#2a3f6b'; for (const ln of sky.lines) line(ln, '#33518f'); x.fillStyle = '#c9d3ee'; for (const s of sky.stars) { if (s[2] > 3.2) break; const [al, az] = altAz(s[0], s[1], lst, L.lat); if (al > 0) { const [px, py] = P(al, az); x.beginPath(); x.arc(px, py, Math.max(.8, 2.4 - s[2] * .5), 0, 7); x.fill(); } } }
  // celestial pole
  const pa = Math.abs(L.lat), [px0, py0] = P(pa, L.lat >= 0 ? 0 : 180); x.strokeStyle = '#7f95c9'; x.beginPath(); x.arc(px0, py0, 4, 0, 7); x.stroke(); x.fillStyle = '#9db4ff'; x.font = '10px system-ui'; x.fillText(L.lat >= 0 ? 'N pole' : 'S pole', px0 + 6, py0 + 3);
  // altitude limit ring
  x.setLineDash([4, 4]); x.strokeStyle = '#ff5a4a66'; x.beginPath(); x.arc(cx, cy, R * (90 - cap) / 90, 0, 7); x.stroke(); x.setLineDash([]);
  if (S.prefs.minAlt > 0) { x.setLineDash([4, 4]); x.strokeStyle = '#6ea8ff88'; x.beginPath(); x.arc(cx, cy, R * (90 - S.prefs.minAlt) / 90, 0, 7); x.stroke(); x.setLineDash([]); }   // minimum altitude ring
  // obstructions: everything between the real horizon and the drawn skyline
  x.beginPath(); x.arc(cx, cy, R, 0, 7); for (let a = 359; a >= 0; a--) { const [px, py] = P(hzAt(L, a), a); a == 359 ? x.moveTo(px, py) : x.lineTo(px, py); } x.closePath(); x.fillStyle = 'rgba(130,140,165,.38)'; x.fill('evenodd');
  x.strokeStyle = '#9aa6c4'; x.lineWidth = 1.2; x.beginPath(); for (let a = 0; a <= 360; a++) { const [px, py] = P(hzAt(L, a), a); a ? x.lineTo(px, py) : x.moveTo(px, py); } x.stroke();
  x.strokeStyle = '#3a4a78'; x.lineWidth = 1; x.beginPath(); x.arc(cx, cy, R, 0, 7); x.stroke();
  x.fillStyle = '#8a95b0'; x.font = '12px system-ui'; x.textAlign = 'center'; x.fillText('N', cx, cy - R - 5); x.fillText('S', cx, cy + R + 14); x.fillText('E', cx - R - 10, cy + 4); x.fillText('W', cx + R + 10, cy + 4); x.textAlign = 'left';
  // the path
  x.lineWidth = 3.2; x.lineCap = 'round';
  for (let i = 1; i < tr.n; i++) { const s0 = tr.st[i - 1], s1 = tr.st[i]; if (!s0 || !s1) continue; const [ax, ay] = P(tr.alt[i - 1], tr.az[i - 1]), [bx, by] = P(tr.alt[i], tr.az[i]); x.strokeStyle = COL[Math.max(s0, s1) == 3 ? 3 : Math.min(s0, s1) == 1 ? 1 : 2]; x.setLineDash(Math.min(s0, s1) == 1 ? [3, 4] : []); x.beginPath(); x.moveTo(ax, ay); x.lineTo(bx, by); x.stroke(); }
  x.setLineDash([]); x.font = '10px system-ui'; x.fillStyle = '#e9e5d8';
  for (const [i, lab] of ticks(L)) { if (tr.alt[i] <= 0) continue; const [px, py] = P(tr.alt[i], tr.az[i]); x.beginPath(); x.arc(px, py, 2.4, 0, 7); x.fill(); x.fillText(lab, px + 5, py - 4); }
  if (tr.alt[tIdx] > 0) { const [px, py] = P(tr.alt[tIdx], tr.az[tIdx]); x.strokeStyle = '#fff'; x.lineWidth = 1.5; x.beginPath(); x.arc(px, py, 7, 0, 7); x.stroke(); }
  // altitude through the night
  const [y, w2, h2] = setup($('#pl-alt'), 190), ml = 30, mb = 22, pw = w2 - ml - 8, ph = h2 - mb - 8, X = i => ml + pw * i / (tr.n - 1), Y = a => 8 + ph * (1 - a / 90);
  y.clearRect(0, 0, w2, h2); y.font = '10px system-ui'; y.fillStyle = '#8a95b0'; y.strokeStyle = '#18233f'; y.lineWidth = 1;
  for (const a of [0, 30, 60, 90]) { y.beginPath(); y.moveTo(ml, Y(a)); y.lineTo(ml + pw, Y(a)); y.stroke(); y.fillText(a + '°', 2, Y(a) + 3); }
  y.setLineDash([4, 4]); y.strokeStyle = '#ff5a4a99'; y.beginPath(); y.moveTo(ml, Y(cap)); y.lineTo(ml + pw, Y(cap)); y.stroke(); y.setLineDash([]);
  if (S.prefs.minAlt > 0) { y.setLineDash([4, 4]); y.strokeStyle = '#6ea8ffaa'; y.beginPath(); y.moveTo(ml, Y(S.prefs.minAlt)); y.lineTo(ml + pw, Y(S.prefs.minAlt)); y.stroke(); y.setLineDash([]); }
  y.beginPath(); y.moveTo(X(0), Y(0)); for (let i = 0; i < tr.n; i++) y.lineTo(X(i), Y(Math.max(hzAt(L, tr.az[i]), S.prefs.minAlt))); y.lineTo(X(tr.n - 1), Y(0)); y.closePath(); y.fillStyle = 'rgba(130,140,165,.38)'; y.fill();   // what stands in the way, in the object's direction
  y.lineWidth = 3; y.lineCap = 'round';
  for (let i = 1; i < tr.n; i++) { const s0 = tr.st[i - 1], s1 = tr.st[i]; if (tr.alt[i] <= 0 && tr.alt[i - 1] <= 0) continue; y.strokeStyle = s0 == 3 || s1 == 3 ? COL[3] : s0 == 1 || s1 == 1 ? COL[1] : COL[2]; y.beginPath(); y.moveTo(X(i - 1), Y(Math.max(0, tr.alt[i - 1]))); y.lineTo(X(i), Y(Math.max(0, tr.alt[i]))); y.stroke(); }
  y.fillStyle = '#8a95b0'; y.textAlign = 'center'; const tk = ticks(L); for (const [i, lab, hh] of tk) if (tk.length < 9 || hh % 2 == 0) { y.fillText(lab, X(i), h2 - 6); y.strokeStyle = '#121a2e'; y.beginPath(); y.moveTo(X(i), 8); y.lineTo(X(i), 8 + ph); y.stroke(); }
  y.textAlign = 'left'; y.strokeStyle = '#fff'; y.lineWidth = 1; y.beginPath(); y.moveTo(X(tIdx), 6); y.lineTo(X(tIdx), 8 + ph); y.stroke();
}

// ---------- locations and the horizon editor
function editLoc(L0) {
  const isNew = !L0, L = L0 ? JSON.parse(JSON.stringify(L0)) : { id: uid(), name: '', lat: '', lon: '', tz: Intl.DateTimeFormat().resolvedOptions().timeZone, horizon: new Array(360).fill(0) };
  const m = $('#pl-modal'); let mode = 'draw';
  m.innerHTML = `<div class="box"><h2>${isNew ? 'New location' : 'Edit location'}</h2>
<div class="g2"><label>Name<input id="le-name" placeholder="Back yard"></label><label>Time zone<input id="le-tz" list="le-tzs"></label>
<label>Latitude (north is positive)<input id="le-lat" type="number" step="any"></label><label>Longitude (east is positive, west negative)<input id="le-lon" type="number" step="any"></label>
<label>Sky darkness (Bortle class)<select id="le-bortle"><option value="">Not set</option>${['Excellent dark site', 'Typical truly dark site', 'Rural sky', 'Rural or suburban transition', 'Suburban sky', 'Bright suburban sky', 'Suburban or urban transition', 'City sky', 'Inner-city sky'].map((t, i) => `<option value="${i + 1}">${i + 1} · ${t}</option>`).join('')}</select></label></div>
<datalist id="le-tzs">${(Intl.supportedValuesOf ? Intl.supportedValuesOf('timeZone') : []).map(z => `<option value="${z}">`).join('')}</datalist>
<div class="bt"><button class="b" id="le-geo">Use my location</button></div>
<h3 style="margin:.8rem 0 .3rem;font:600 .72rem system-ui;letter-spacing:.09em;text-transform:uppercase;color:var(--dim)">Your horizon</h3>
<p class="msg">Compass direction across, height of the skyline up. Drag on the picture to draw the top of your trees and buildings; north is at both ends, east at one quarter, south in the middle. Eraser puts the horizon back to flat.</p>
<canvas id="le-cv"></canvas><div class="msg" id="le-read">&nbsp;</div>
<div class="bt"><button class="b" id="le-draw">Draw</button><button class="b" id="le-erase">Erase</button><button class="b" id="le-smooth">Smooth</button><button class="b" id="le-flat">Flat horizon</button><button class="b" id="le-up">Raise all 1°</button><button class="b" id="le-down">Lower all 1°</button><button class="b" id="le-trace">Trace with camera</button><button class="b" id="le-import">Import...</button><button class="b" id="le-export">Export</button><input type="file" id="le-file" accept=".json,.csv,.txt" hidden></div>
<h3 style="margin:.8rem 0 .3rem;font:600 .72rem system-ui;letter-spacing:.09em;text-transform:uppercase;color:var(--dim)">Saved camera traces</h3><div id="le-trs"></div>
<p class="msg">Import takes a saved horizon (.json) or a text file with one "azimuth, altitude" pair per line (azimuth 0 to 360 from north).</p>
<div class="bt" style="justify-content:space-between"><span><button class="b" id="le-save">Save</button> <button class="b" id="le-cancel">Cancel</button></span>${isNew ? '' : '<button class="b" id="le-del">Delete this location</button>'}</div></div>`;
  m.classList.add('open'); $('#le-name').value = L.name; $('#le-lat').value = L.lat; $('#le-lon').value = L.lon; $('#le-bortle').value = L.bortle || ''; $('#le-tz').value = L.tz;
  const cv = $('#le-cv'); let ymax = 60;
  const TCOL = ['#ff9f43', '#54a0ff', '#1dd1a1', '#ff6b9d', '#feca57', '#a29bfe'], q = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  L.traces = L.traces || [];
  const good = t => (t.cal == 'sun' || t.cal == 'polaris') && (t.drift || 0) <= 2, sel = new Set(L.traces.filter(good).map(t => t.id));
  const badge = t => t.cal == 'sun' || t.cal == 'polaris' ? ((t.drift || 0) > 2 ? [`${t.cal == 'sun' ? 'Sun' : 'Polaris'}, but drifted ${t.drift}°`, '#ffcf70'] : [`${t.cal == 'sun' ? 'Sun' : 'Polaris'} calibrated`, '#8fd19e']) : t.cal == 'compass' ? [`Compass only${t.decl != null ? `, declination ${t.decl}° applied` : ''}`, '#ffcf70'] : ['Not calibrated', '#ff9a8a'];
  const deviceName = () => { const u = navigator.userAgent; return /iPhone/.test(u) ? 'iPhone' : /iPad/.test(u) || (/Macintosh/.test(u) && navigator.maxTouchPoints > 1) ? 'iPad' : /Android/.test(u) ? 'Android' : 'Computer'; };
  const chosen = () => L.traces.filter(t => sel.has(t.id));
  function compare(A, B) {   // average and largest difference where both traced, and the sideways shift that makes them agree best
    const dif = sh => { let n = 0, sum = 0, mx = 0; for (let b = 0; b < 360; b++) { const x = A.h[b], y = B.h[(b + sh + 360) % 360]; if (x == null || y == null) continue; const d = Math.abs(x - y); n++; sum += d; mx = Math.max(mx, d); } return { n, mean: n ? sum / n : 0, max: mx }; };
    const d0 = dif(0); if (d0.n < 30) return `${q(A.name)} and ${q(B.name)} overlap on only ${d0.n} directions.`;
    let best = 0, bm = d0.mean; for (let sh = -15; sh <= 15; sh++) { const d = dif(sh); if (d.n >= 30 && d.mean < bm) { bm = d.mean; best = sh; } }
    return `${q(A.name)} and ${q(B.name)}: differ by ${d0.mean.toFixed(1)}° on average, up to ${d0.max.toFixed(0)}° (${d0.n} directions)` + (best && bm < d0.mean * .7 ? `. They agree much better (${bm.toFixed(1)}°) if the second is turned ${best > 0 ? '' : '-'}${Math.abs(best)}° in direction, so one compass was probably off by that much.` : '.');
  }
  function paintTraces() {
    const box = $('#le-trs'), T = L.traces;
    if (!T.length) { box.innerHTML = '<p class="msg">Each camera trace you make is saved here with a note on how it was calibrated, so you can compare several (for example iPhone and iPad) and keep the ones you trust.</p>'; return paint(); }
    box.innerHTML = T.map((t, i) => { const [bt, bc] = badge(t); return `<div style="display:flex;flex-wrap:wrap;gap:.4rem;align-items:center;margin:.3rem 0"><input type="checkbox" data-id="${t.id}" ${sel.has(t.id) ? 'checked' : ''} title="Use this trace"><span style="width:10px;height:10px;border-radius:50%;background:${TCOL[i % 6]}"></span><input data-nm="${t.id}" value="${q(t.name)}" style="flex:1;min-width:8rem"><span style="font:.7rem system-ui;border:1px solid ${bc};color:${bc};border-radius:9px;padding:.05rem .45rem">${q(bt)}</span><span class="msg" style="margin:0">${t.n} of 360 directions, ${new Date(t.at).toLocaleDateString()}</span><button class="b" data-del="${t.id}">Delete</button></div>`; }).join('')
      + `<div id="le-st" class="msg"></div><div class="bt"><label>Combine by <select id="le-meth"><option value="avg">average</option><option value="max">highest value</option></select></label><button class="b" id="le-use">Use ticked traces for the horizon</button></div>`;
    const C = chosen(), lines = []; for (let i = 0; i < C.length; i++) for (let j = i + 1; j < C.length && lines.length < 6; j++) lines.push(compare(C[i], C[j]));
    $('#le-st').innerHTML = (C.length ? `${C.length} ticked. ` : 'Tick the traces to use. ') + (C.some(t => !good(t)) ? 'Amber or red labels mean the compass direction may be off. ' : '') + lines.map(l => '<br>' + l).join('');
    paint();
  }
  $('#le-trs').onchange = e => { const t = e.target; if (t.dataset.id) { t.checked ? sel.add(t.dataset.id) : sel.delete(t.dataset.id); paintTraces(); } else if (t.dataset.nm) { const x = L.traces.find(z => z.id == t.dataset.nm); if (x) x.name = t.value.trim() || x.name; } };
  $('#le-trs').onclick = e => {
    const d = e.target.dataset && e.target.dataset.del; if (d) { L.traces = L.traces.filter(t => t.id != d); sel.delete(d); return paintTraces(); }
    if (e.target.id == 'le-use') {
      const C = chosen(); if (!C.length) return note('Tick at least one trace first.'); const mx = $('#le-meth').value == 'max', out = new Array(360).fill(null);
      for (let b = 0; b < 360; b++) { const v = C.map(t => t.h[b]).filter(x => x != null); if (v.length) out[b] = Math.round((mx ? Math.max(...v) : v.reduce((a, c) => a + c, 0) / v.length) * 2) / 2; }
      const have = i => out[(i + 360) % 360] != null;
      for (let b = 0; b < 360; b++) if (!have(b)) { let l = 1, r = 1; while (l <= 4 && !have(b - l)) l++; while (r <= 4 && !have(b + r)) r++; if (l <= 4 && r <= 4) { const a = out[(b - l + 360) % 360], c = out[(b + r) % 360]; out[b] = Math.round((a + (c - a) * l / (l + r)) * 2) / 2; } }
      let kept = 0; for (let b = 0; b < 360; b++) if (out[b] == null) kept++; else L.horizon[b] = out[b];
      paint(); note(`Horizon set from ${C.length} trace${C.length > 1 ? 's' : ''} (${mx ? 'highest value' : 'average'}).` + (kept ? ` ${kept} directions were not traced and keep their old value.` : '') + ' Press Save to keep it.');
    }
  };
  const paint = () => {
    const [x, w, h] = setup(cv, 220); ymax = Math.max(...L.horizon) > 55 ? 90 : 60; x.clearRect(0, 0, w, h);
    const X = a => a / 360 * w, Y = v => h - 14 - (h - 20) * v / ymax; x.font = '10px system-ui'; x.fillStyle = '#8a95b0'; x.strokeStyle = '#18233f';
    for (let v = 0; v <= ymax; v += 10) { x.beginPath(); x.moveTo(0, Y(v)); x.lineTo(w, Y(v)); x.stroke(); x.fillText(v + '°', 2, Y(v) - 2); }
    [['N', 0], ['E', 90], ['S', 180], ['W', 270], ['N', 360]].forEach(([n, a]) => { x.beginPath(); x.moveTo(X(a), 0); x.lineTo(X(a), h - 14); x.stroke(); x.textAlign = a == 0 ? 'left' : a == 360 ? 'right' : 'center'; x.fillText(n, X(a) + (a == 0 ? 3 : a == 360 ? -3 : 0), h - 3); }); x.textAlign = 'left';
    x.beginPath(); x.moveTo(0, h - 14); for (let a = 0; a < 360; a++) x.lineTo(X(a + .5), Y(L.horizon[a])); x.lineTo(w, h - 14); x.closePath(); x.fillStyle = 'rgba(130,140,165,.45)'; x.fill();
    x.strokeStyle = '#c9d3ee'; x.lineWidth = 1.5; x.beginPath(); for (let a = 0; a < 360; a++) { const px = X(a + .5); a ? x.lineTo(px, Y(L.horizon[a])) : x.moveTo(px, Y(L.horizon[a])); } x.stroke(); x.lineWidth = 1;
    L.traces.forEach((t, i) => { if (!sel.has(t.id)) return; x.strokeStyle = TCOL[i % 6]; x.lineWidth = 1.2; x.beginPath(); let pen = false; for (let a = 0; a < 360; a++) { const v = t.h[a]; if (v == null) { pen = false; continue; } pen ? x.lineTo(X(a + .5), Y(v)) : x.moveTo(X(a + .5), Y(v)); pen = true; } x.stroke(); }); x.lineWidth = 1;
  };
  const val = e => { const r = cv.getBoundingClientRect(); const v = (r.bottom - 14 - e.clientY) / (r.height - 20) * ymax; return clamp(Math.round(v * 2) / 2, 0, 90); };
  let last = null;
  const paintAt = e => { const r = cv.getBoundingClientRect(), a = clamp(Math.floor((e.clientX - r.left) / r.width * 360), 0, 359), v = mode == 'erase' ? 0 : val(e); if (last && last[0] != a) { const [la, lv] = last, st = a > la ? 1 : -1; for (let k = la; k != a; k += st) L.horizon[(k + 360) % 360] = lv + (v - lv) * (k - la) / (a - la); } L.horizon[a] = v; last = [a, v]; $('#le-read').textContent = `Direction ${a}°, height ${L.horizon[a]}°`; paint(); };
  cv.onpointerdown = e => { cv.setPointerCapture(e.pointerId); last = null; paintAt(e); }; cv.onpointermove = e => { if (e.buttons) paintAt(e); else { const r = cv.getBoundingClientRect(), a = clamp(Math.floor((e.clientX - r.left) / r.width * 360), 0, 359); $('#le-read').textContent = `Direction ${a}°, height ${L.horizon[a]}°`; } }; cv.onpointerup = () => { last = null; };
  const mk = (id, f) => $(id).onclick = f;
  mk('#le-draw', () => mode = 'draw'); mk('#le-erase', () => mode = 'erase'); mk('#le-flat', () => { L.horizon.fill(0); paint(); });
  mk('#le-smooth', () => { const h = L.horizon.slice(); for (let a = 0; a < 360; a++) L.horizon[a] = Math.round(((h[(a + 358) % 360] + h[(a + 359) % 360] + h[a] + h[(a + 1) % 360] + h[(a + 2) % 360]) / 5) * 2) / 2; paint(); });
  mk('#le-up', () => { L.horizon = L.horizon.map(v => Math.min(90, v + 1)); paint(); }); mk('#le-down', () => { L.horizon = L.horizon.map(v => Math.max(0, v - 1)); paint(); });
  mk('#le-geo', () => { if (!navigator.geolocation) return note('Your browser cannot share its location.'); navigator.geolocation.getCurrentPosition(p => { $('#le-lat').value = p.coords.latitude.toFixed(4); $('#le-lon').value = p.coords.longitude.toFixed(4); $('#le-tz').value = Intl.DateTimeFormat().resolvedOptions().timeZone; }, () => note('Location was not shared. Type the coordinates.'), { timeout: 15000 }); });
  mk('#le-export', () => { const b = new Blob([JSON.stringify({ name: $('#le-name').value, horizon: L.horizon }, null, 1)], { type: 'application/json' }), a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'horizon-' + ($('#le-name').value || 'location').replace(/[^A-Za-z0-9 _-]/g, '') + '.json'; a.click(); });
  mk('#le-import', () => $('#le-file').click());
  mk('#le-trace', async () => {
    const lat = parseFloat($('#le-lat').value), lon = parseFloat($('#le-lon').value);
    if (!(Math.abs(lat) <= 90) || !(Math.abs(lon) <= 180)) return note('Fill in the latitude and longitude first: the Sun or Polaris is used to find true north.');
    if (!window.Trace) await new Promise(ok => { const sc = document.createElement('script'); sc.src = 'trace.js?v=' + VER; sc.onload = ok; sc.onerror = () => { note('trace.js could not be loaded.'); ok(); }; document.head.appendChild(sc); });
    if (window.Trace) Trace.open({ lat, lon, horizon: L.horizon, onDone: (hz, n, meta) => {
      const dev = deviceName(), t = { id: uid(), name: `${dev}, ${new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`, device: dev, at: Date.now(), cal: meta.cal, drift: meta.drift, decl: meta.decl, n, h: meta.h };
      L.traces.push(t); while (L.traces.length > 12) { const o = L.traces.shift(); sel.delete(o.id); }
      const flat = Math.max(...L.horizon) <= .5; if (flat) { L.horizon = hz; sel.add(t.id); } else if (good(t)) sel.add(t.id);
      paintTraces(); $('#le-trs').scrollIntoView({ block: 'nearest' });
      note(flat ? `Traced ${n} of 360 directions and used it as your horizon. Check the drawing, then press Save.` : `Trace saved (${n} of 360 directions). Your current horizon was left as it is: tick the traces you trust and press "Use ticked traces for the horizon".`);
    } });
  });
  $('#le-file').onchange = async e => { const f = e.target.files[0]; if (!f) return; const t = await f.text(); try { const hz = parseHorizon(t); if (!hz) throw 0; L.horizon = hz; paint(); } catch { note('Could not read that file as a horizon.'); } };
  mk('#le-cancel', () => m.classList.remove('open'));
  mk('#le-save', () => {
    const lat = parseFloat($('#le-lat').value), lon = parseFloat($('#le-lon').value), tz = $('#le-tz').value.trim(), name = $('#le-name').value.trim();
    if (!name) return note('Give the location a name.'); if (!(Math.abs(lat) <= 90) || !(Math.abs(lon) <= 180)) return note('Latitude is -90 to 90 and longitude -180 to 180.'); if (!tzOk(tz)) return note('Unknown time zone. Use a name like America/New_York.');
    Object.assign(L, { name, lat, lon, tz, bortle: +$('#le-bortle').value || null, horizon: L.horizon.map(v => Math.round(v * 2) / 2) }); L.updated = Date.now();
    const i = S.locations.findIndex(l => l.id == L.id); i < 0 ? S.locations.push(L) : S.locations[i] = L; delete S.deleted[L.id]; S.active = L.id; save(); m.classList.remove('open'); refreshAll();
  });
  if (!isNew) mk('#le-del', () => { if (!confirm(`Delete "${L.name}"? This also removes it from your account.`)) return; S.locations = S.locations.filter(l => l.id != L.id); S.deleted[L.id] = Date.now(); S.active = S.locations[0]?.id || null; save(); m.classList.remove('open'); refreshAll(); });
  addEventListener('keydown', function esc2(e) { if (e.key == 'Escape' && m.classList.contains('open')) { m.classList.remove('open'); } if (!m.classList.contains('open')) removeEventListener('keydown', esc2); });
  paintTraces(); setTimeout(paint, 50);
}
function parseHorizon(t) {
  let pts = [];
  try { const j = JSON.parse(t); if (Array.isArray(j.horizon) && j.horizon.length == 360) return j.horizon.map(v => clamp(+v || 0, 0, 90)); if (Array.isArray(j.horizon)) pts = j.horizon; else if (Array.isArray(j)) pts = j; } catch { }
  if (!pts.length) pts = t.split(/\r?\n/).map(l => l.split(/[,;\s]+/).map(Number)).filter(p => p.length >= 2 && p.every(isFinite));
  pts = pts.map(p => Array.isArray(p) ? p : [p.az, p.alt]).filter(p => isFinite(p[0]) && isFinite(p[1])).map(p => [((p[0] % 360) + 360) % 360, clamp(p[1], 0, 90)]).sort((a, b) => a[0] - b[0]);
  if (pts.length < 2) return null;
  const out = []; for (let a = 0; a < 360; a++) { let lo = pts[pts.length - 1], hi = pts[0]; for (let i = 0; i < pts.length; i++) if (pts[i][0] <= a) lo = pts[i]; for (let i = pts.length - 1; i >= 0; i--) if (pts[i][0] >= a) hi = pts[i]; const span = ((hi[0] - lo[0]) + 360) % 360 || 360, f = (((a - lo[0]) + 360) % 360) / span; out.push(Math.round((lo[1] + (hi[1] - lo[1]) * f) * 2) / 2); }
  return out;
}
// ---------- custom lists of targets (saved with the account, never in the repo)
const listsOf = o => S.lists.filter(l => l.ids.includes(o.id));
const bmIcon = (o, i) => { const n = listsOf(o).length; return ` <span class="bm${n ? ' on' : ''}" role="button" tabindex="0" data-i="${i}" title="${n ? 'In ' + listsOf(o).map(l => l.name).join(', ') + '. Click to change' : 'Add to a custom list'}">${n ? '&#9733;' : '&#9734;'}</span>`; };
function paintListsFilter() {
  const box = $('#pl-lflt'); if (!box) return; const on = new Set($$('.pl-list:checked').map(c => c.value));
  box.innerHTML = (S.lists.length ? [...S.lists].sort((a, b) => a.name.localeCompare(b.name)).map(l => `<label class="chk"><input type="checkbox" class="pl-list" value="${l.id}" ${on.has(l.id) ? 'checked' : ''}> ${esc(l.name)} <span class="dim">(${l.ids.length})</span></label>`).join('') + `<label class="chk"><input type="checkbox" class="pl-list" value="*" ${on.has('*') ? 'checked' : ''}> Not in any custom list</label>` : '<div class="msg" style="margin:.1rem 0">No lists yet. Use the star beside an object, or &ldquo;Manage lists&rdquo;.</div>');
  $$('.pl-list').forEach(c => c.oninput = () => { shown = 300; refilter(); });
}
function paintListBar() {
  const bar = $('#pl-lbar'); if (!bar) return; const one = $$('.pl-list:checked').map(c => c.value).filter(v => v != '*'), single = one.length == 1 ? S.lists.find(l => l.id == one[0]) : null;
  bar.innerHTML = rows.length ? `<button class="b" id="pl-ladd">&#9734; Add all ${rows.length.toLocaleString()} shown to a list</button>${single ? `<button class="b" id="pl-lrem">Remove all shown from &ldquo;${esc(single.name)}&rdquo;</button>` : ''}` : '';
  if ($('#pl-ladd')) $('#pl-ladd').onclick = e => bulkMenu(e.currentTarget);
  if ($('#pl-lrem')) $('#pl-lrem').onclick = () => { const set = new Set(rows.map(o => o.id)), n = single.ids.filter(id => set.has(id)).length; if (!n) return note('None of the shown objects are in that list.'); if (!confirm(`Remove ${n} object${n == 1 ? '' : 's'} from "${single.name}"?`)) return; single.ids = single.ids.filter(id => !set.has(id)); save(single); afterListChange(true); note(`Removed ${n} from "${single.name}".`); };
}
function afterListChange(refilterNow) { paintListsFilter(); if (refilterNow) refilter(); else { paintList(); } }
function closePop() { const p = $('#pl-lpop'); if (p) { p.remove(); document.removeEventListener('pointerdown', popAway, true); document.removeEventListener('keydown', popKey, true); if (popDirty) { popDirty = false; if ($$('.pl-list:checked').length) refilter(); } } }
let popDirty = false;
const popAway = e => { const p = $('#pl-lpop'); if (p && !p.contains(e.target) && !e.target.closest('.bm,#pl-lbtn,#pl-ladd')) closePop(); }, popKey = e => { if (e.key == 'Escape') closePop(); };
function openPop(anchor, html) {
  closePop(); const p = document.createElement('div'); p.id = 'pl-lpop'; p.innerHTML = html; document.body.appendChild(p);
  const r = anchor.getBoundingClientRect(), w = p.offsetWidth, h = p.offsetHeight; p.style.left = Math.max(6, Math.min(innerWidth - w - 6, r.left)) + 'px'; p.style.top = (r.bottom + h + 8 > innerHeight && r.top > h + 8 ? r.top - h - 6 : r.bottom + 4) + 'px';
  setTimeout(() => { document.addEventListener('pointerdown', popAway, true); document.addEventListener('keydown', popKey, true); }, 0); return p;
}
function newList(name, ids) { name = name.trim(); if (!name) { note('Give the list a name.'); return null; } if (S.lists.some(l => l.name.toLowerCase() == name.toLowerCase())) { note(`A list called "${name}" already exists.`); return null; } const l = { id: uid(), name, ids: [...new Set(ids || [])], updated: Date.now() }; S.lists.push(l); save(l); return l; }
function listMenu(o, anchor) {
  const draw = () => {
    const p = openPop(anchor, `<h4>${esc(o.name)}</h4>${S.lists.map(l => `<label><input type="checkbox" data-l="${l.id}" ${l.ids.includes(o.id) ? 'checked' : ''}> ${esc(l.name)} <span class="dim">(${l.ids.length})</span></label>`).join('') || '<div class="msg" style="margin:0">No lists yet. Make the first one:</div>'}<div class="nw"><input type="text" id="lp-new" placeholder="New list name" maxlength="60"><button class="b" id="lp-add">Add</button></div>`);
    $$('#pl-lpop input[data-l]').forEach(c => c.onchange = () => { const l = S.lists.find(x => x.id == c.dataset.l); l.ids = c.checked ? [...new Set([...l.ids, o.id])] : l.ids.filter(id => id != o.id); save(l); popDirty = true; paintListsFilter(); paintList(); $$('#pl-lpop input[data-l]').forEach(x => { const q = S.lists.find(z => z.id == x.dataset.l); x.parentNode.querySelector('.dim').textContent = `(${q.ids.length})`; }); });
    const add = () => { const l = newList($('#lp-new').value, [o.id]); if (!l) return; popDirty = false; paintListsFilter(); paintList(); draw(); };
    $('#lp-add').onclick = add; $('#lp-new').onkeydown = e => { if (e.key == 'Enter') add(); };
  };
  draw(); if (!S.lists.length) $('#lp-new').focus();
}
function bulkMenu(anchor) {
  const ids = rows.map(o => o.id), n = ids.length;
  const p = openPop(anchor, `<h4>Add ${n.toLocaleString()} shown object${n == 1 ? '' : 's'} to</h4>${S.lists.map(l => { const have = ids.filter(id => l.ids.includes(id)).length; return `<button class="b full" data-l="${l.id}">${esc(l.name)} <span class="dim">(${have ? have + ' already in it' : l.ids.length + ' now'})</span></button>`; }).join('')}<div class="nw"><input type="text" id="lp-new" placeholder="New list name" maxlength="60"><button class="b" id="lp-add">Create</button></div>`);
  const done = (l, added) => { closePop(); paintListsFilter(); paintList(); note(`${added} object${added == 1 ? '' : 's'} added to "${l.name}".`); };
  $$('#pl-lpop button[data-l]').forEach(b => b.onclick = () => { const l = S.lists.find(x => x.id == b.dataset.l), before = l.ids.length; l.ids = [...new Set([...l.ids, ...ids])]; save(l); done(l, l.ids.length - before); });
  const add = () => { const l = newList($('#lp-new').value, ids); if (l) done(l, l.ids.length); };
  $('#lp-add').onclick = add; $('#lp-new').onkeydown = e => { if (e.key == 'Enter') add(); };
}
function resolveNames(text) {   // names typed or pasted -> object ids; also the names that matched nothing
  const norm = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, ''), idx = new Map();
  for (const o of objs) { for (const k of o.keys) if (!idx.has(k)) idx.set(k, o); const c = norm(o.common); if (c && !idx.has(c)) idx.set(c, o); const i = norm(o.id); if (!idx.has(i)) idx.set(i, o); }
  const ok = [], bad = [];
  for (const t of text.split(/[,;\n\r]+/).map(x => x.trim()).filter(Boolean)) { let o = idx.get(norm(t)) || idx.get(norm(t.replace(/^Messier\s*/i, 'M'))); if (!o && norm(t).length >= 4) { const q = norm(t), hit = objs.filter(x => norm(x.common).startsWith(q) || norm(x.common).includes(q)); if (hit.length == 1) o = hit[0]; } o ? ok.push(o.id) : bad.push(t); }
  return { ids: [...new Set(ok)], bad };
}
function editLists() {
  const m = $('#pl-modal'); let cur = S.lists[0]?.id || '';
  m.innerHTML = `<div class="box"><h2>My lists</h2><p class="msg">Lists of targets you choose, such as &ldquo;my favorite targets&rdquo;. They are used as filters in the Planner and Reports, and are saved with your account like your locations. Objects are written as names: M31, NGC 7000, IC 1396 or a common name such as North America Nebula. Separate them with commas or new lines.</p>
<div class="bt"><select id="ls-list" style="min-width:14rem"></select><button class="b" id="ls-new">New list</button><button class="b" id="ls-del">Delete list</button></div>
<div class="g2"><label>Name<input id="ls-name" maxlength="60"></label></div>
<label class="msg" style="display:block;margin:.5rem 0 .2rem">Objects (<span id="ls-n">0</span>)</label><textarea id="ls-txt" rows="9" style="width:100%;box-sizing:border-box;background:#04060c;border:1px solid var(--line);border-radius:3px;color:var(--ink);font:inherit;padding:.4rem;color-scheme:dark" spellcheck="false"></textarea>
<div class="msg" id="ls-bad" style="color:#e5a54b"></div>
<div class="bt"><button class="b" id="ls-save">Save list</button><button class="b" id="ls-copy">Copy as text</button><button class="b" id="ls-close">Close</button></div></div>`;
  m.classList.add('open');
  const byId = new Map(objs.map(o => [o.id, o])), txtOf = l => (l?.ids || []).map(id => byId.get(id)?.id || id).join(', ');
  const fill = () => { const l = S.lists.find(x => x.id == cur); $('#ls-list').innerHTML = S.lists.length ? S.lists.map(x => `<option value="${x.id}" ${x.id == cur ? 'selected' : ''}>${esc(x.name)} (${x.ids.length})</option>`).join('') : '<option value="">No lists yet</option>'; $('#ls-name').value = l?.name || ''; $('#ls-txt').value = txtOf(l); $('#ls-n').textContent = l ? l.ids.length : 0; $('#ls-bad').textContent = ''; $('#ls-del').disabled = !l; };
  fill();
  $('#ls-list').onchange = e => { cur = e.target.value; fill(); };
  $('#ls-new').onclick = () => { const name = prompt('Name of the new list:'); if (!name) return; const l = newList(name, []); if (!l) return; cur = l.id; fill(); paintListsFilter(); };
  $('#ls-del').onclick = () => { const l = S.lists.find(x => x.id == cur); if (!l || !confirm(`Delete the list "${l.name}"? This also removes it from your account. The objects themselves are not affected.`)) return; S.lists = S.lists.filter(x => x.id != cur); S.deleted[cur] = Date.now(); save(); cur = S.lists[0]?.id || ''; fill(); paintListsFilter(); };
  $('#ls-save').onclick = () => {
    let l = S.lists.find(x => x.id == cur); const name = $('#ls-name').value.trim(), { ids, bad } = resolveNames($('#ls-txt').value);
    if (!name) return note('Give the list a name.'); if (S.lists.some(x => x.id != cur && x.name.toLowerCase() == name.toLowerCase())) return note(`A list called "${name}" already exists.`);
    if (!l) { l = newList(name, ids); if (!l) return; cur = l.id; } else { l.name = name; l.ids = ids; save(l); }
    paintListsFilter(); fill(); $('#ls-bad').textContent = bad.length ? `${bad.length} name${bad.length == 1 ? ' was' : 's were'} not found and left out: ${bad.join(', ')}` : ''; note(`Saved "${l.name}" with ${l.ids.length} object${l.ids.length == 1 ? '' : 's'}.`);
  };
  $('#ls-copy').onclick = async () => { try { await navigator.clipboard.writeText($('#ls-txt').value); note('Copied.'); } catch { $('#ls-txt').select(); note('Press Ctrl+C or Cmd+C to copy.'); } };
  $('#ls-close').onclick = () => { m.classList.remove('open'); paintListsFilter(); refilter(); };
}
function scaleCheck() {
  const m = $('#pl-modal'), f = fovSel(), rowsC = [];
  for (const o of objs) { if (!o.keyShots || !o.keyShots.length) continue; const z = easeOf(o); if (!z) continue; const T = Math.max(...o.keyShots.map(p => +p.total_integration_time || 0)) / 3600; rowsC.push({ o, z, T, r: T > 0 ? Math.log10(z.h / T) : 0 }); }
  rowsC.sort((a, b) => Math.abs(b.r) - Math.abs(a.r));
  m.innerHTML = `<div class="box"><h2>Check the scale</h2><p class="msg">Your photographed targets, with what the scale calculates and what you actually used, biggest disagreement first. This is for information only: it never changes the scale. The hours you used depend on weather and choice, so only large gaps hint at bad catalogue data for a target or type of target.</p>
<div style="overflow:auto;max-height:60vh"><table style="border-collapse:collapse;width:100%;font-size:.85rem"><tr style="text-align:left"><th>Target</th><th>Type</th><th>Rated</th><th>Estimate</th><th>You used</th><th>Ratio</th></tr>${rowsC.map(x => `<tr style="border-top:1px solid #333"><td>${esc(x.o.name)}${x.z.low ? ' *' : ''}</td><td>${esc(TYPES[x.o.type] || x.o.type)}</td><td>${EZ_NAMES[x.z.lvl]}</td><td>${fmtH(x.z.h, x.z.low)}</td><td>${x.T.toFixed(1)} h</td><td>${x.r >= 0 ? 'x' + Math.pow(10, x.r).toFixed(x.r > 1 ? 0 : 1) + ' too high' : 'x' + Math.pow(10, -x.r).toFixed(-x.r > 1 ? 0 : 1) + ' too low'}</td></tr>`).join('') || '<tr><td colspan="6">No photographed targets with brightness data yet.</td></tr>'}</table></div>
<p class="msg">* Low confidence: a large or mixed object whose catalogue magnitude covers its whole area.</p>
<div class="bt"><button class="b" id="sc-back">Back</button></div></div>`;
  m.classList.add('open'); $('#sc-back').onclick = editFov;
}
function editFov() {
  const m = $('#pl-modal'), cur = fovSel();
  m.innerHTML = `<div class="box"><h2>Telescope specifications</h2><p class="msg">The area of sky one frame of your telescope or camera covers, in degrees. The Planner compares each object's size with it. The mosaic limits say how many frames wide and tall the biggest mosaic is that you would shoot with it (2 and 2 by default; a telescope that only manages 1.8 times its frame can be set to 1.8). The two altitude fields are optional: when you pick this telescope, they fill in the minimum and maximum altitude filters. They are saved with your locations.</p>
<div class="bt"><select id="fv-list" style="min-width:12rem"></select><button class="b" id="fv-del">Delete</button></div>
<div class="g2"><label>Name<input id="fv-name" placeholder="My telescope"></label><span></span><label>Width (degrees)<input id="fv-w" type="number" step="any"></label><label>Height (degrees)<input id="fv-h" type="number" step="any"></label><label title="The widest mosaic you would shoot, in frame widths. 2 means two frames wide, 1.8 means 1.8 frame widths.">Mosaic limit, width (x frame)<input id="fv-mw" type="number" step="any" min="1"></label><label title="The tallest mosaic you would shoot, in frame heights.">Mosaic limit, height (x frame)<input id="fv-mh" type="number" step="any" min="1"></label></div>
<div class="g2"><label title="Lowest altitude you will shoot at with this telescope. Fills in the Minimum altitude filter when you pick it. Empty leaves the filter as it is">Minimum altitude (degrees, optional)<input id="fv-minalt" type="number" step="1" min="0" max="60"></label><label title="Highest altitude you will shoot at with this telescope (for example where a mount or tripod gets awkward). Fills in the Altitude limit filter when you pick it. Empty leaves the filter as it is">Maximum altitude (degrees, optional)<input id="fv-cap" type="number" step="1" min="30" max="90"></label></div>
<div class="g2"><label title="The diameter of the telescope's aperture. The scale is built for 50 mm (a Vespera Pro); a different aperture shifts it by 2.5 log10 of the diameter ratio (twice the aperture is about 0.75 mag, a quarter of the exposure). Empty means no shift">Aperture (mm, optional)<input id="fv-ap" type="number" step="1" min="10" max="2000"></label><span></span></div>
<div class="g2"><label title="Added on top of the scale. Positive means this telescope reaches fainter targets, negative means it does not. Leave empty or 0 for no change">Extra sensitivity, all targets (mag)<input id="fv-sens" type="number" step="0.1" min="-3" max="3"></label><label title="Added on top, for narrowband targets only (for example a stronger narrowband filter, or a dual band filter in the optical path). Leave empty or 0 for no change">Extra for narrowband targets (mag)<input id="fv-sensnb" type="number" step="0.1" min="-3" max="3"></label></div><div class="msg" id="fv-cal"></div>
<div class="bt"><button class="b" id="fv-save">Save as new / update</button>${SA ? '' : '<button class="b" id="fv-chk">Check the scale</button>'}<button class="b" id="fv-close">Close</button></div></div>`;
  m.classList.add('open'); let id = cur?.id || null;
  const fill = () => { $('#fv-list').innerHTML = `<option value="">New telescope</option>` + S.fovs.map(f => `<option value="${f.id}" ${f.id == id ? 'selected' : ''}>${esc(f.name)} (${f.w}° × ${f.h}°)</option>`).join(''); const f = S.fovs.find(f => f.id == id); $('#fv-name').value = f?.name || ''; $('#fv-w').value = f?.w || ''; $('#fv-h').value = f?.h || ''; $('#fv-mw').value = f ? (f.mw || 2) : 2; $('#fv-mh').value = f ? (f.mh || 2) : 2; $('#fv-ap').value = f && +f.ap > 0 ? f.ap : ''; $('#fv-minalt').value = f && f.minAlt != null ? f.minAlt : ''; $('#fv-cap').value = f && f.cap != null ? f.cap : ''; $('#fv-sens').value = f && f.sens != null && f.sens !== '' ? f.sens : ''; $('#fv-sensnb').value = f && f.sensnb != null && f.sensnb !== '' ? f.sensnb : ''; { const ap = +f?.ap; $('#fv-cal').textContent = ap >= 10 ? `The scale is built for a ${DREF} mm telescope. Your ${ap} mm aperture shifts it by ${(2.5 * Math.log10(ap / DREF) >= 0 ? '+' : '') + (2.5 * Math.log10(ap / DREF)).toFixed(2)} mag, so exposure estimates are ${(1 / Math.pow(ap / DREF, 2)).toFixed(2)} times the ${DREF} mm figures.` : `No aperture entered, so the scale is used as it is (built for a ${DREF} mm telescope such as the Vespera Pro).`; } };
  fill(); $('#fv-list').onchange = e => { id = e.target.value || null; fill(); };
  $('#fv-save').onclick = () => { const w = parseFloat($('#fv-w').value), h = parseFloat($('#fv-h').value), name = $('#fv-name').value.trim(), mw = parseFloat($('#fv-mw').value) || 2, mh = parseFloat($('#fv-mh').value) || 2; if (!name || !(w > 0) || !(h > 0) || mw < 1 || mh < 1) return note('Give it a name, a width and height above zero, and mosaic limits of 1 or more.'); let f = S.fovs.find(f => f.id == id); if (!f) { f = { id: uid() }; S.fovs.push(f); id = f.id; } Object.assign(f, { name, w, h, mw, mh, updated: Date.now() }); { const sv = parseFloat($('#fv-sens').value); if (isNaN(sv)) delete f.sens; else f.sens = Math.max(-3, Math.min(3, sv)); const av = parseFloat($('#fv-ap').value); if (av >= 10) f.ap = Math.min(2000, av); else delete f.ap; { const a = parseFloat($('#fv-minalt').value), b = parseFloat($('#fv-cap').value); if (isNaN(a)) delete f.minAlt; else f.minAlt = clamp(a, 0, 60); if (isNaN(b)) delete f.cap; else f.cap = clamp(b, 30, 90); } const nv = parseFloat($('#fv-sensnb').value); if (isNaN(nv)) delete f.sensnb; else f.sensnb = Math.max(-3, Math.min(3, nv)); } delete S.deleted[f.id]; save(); fill(); fovMenu(id); applyFovLimits(); };
  $('#fv-del').onclick = () => { if (!id) return; S.fovs = S.fovs.filter(f => f.id != id); S.deleted[id] = Date.now(); id = null; save(); fill(); fovMenu(''); };
  if ($('#fv-chk')) $('#fv-chk').onclick = scaleCheck;
  $('#fv-close').onclick = () => { m.classList.remove('open'); refilter(); };
}
function fovMenu(sel2) { const v = sel2 ?? ($('#pl-fov').value || S.prefs.fov || ''); $('#pl-fov').innerHTML = `<option value="">No frame chosen</option>` + S.fovs.map(f => `<option value="${f.id}">${esc(f.name)} ${f.w}° × ${f.h}°</option>`).join(''); $('#pl-fov').value = S.fovs.some(f => f.id == v) ? v : ''; if (sel2 != null && $('#pl-fov').value != (S.prefs.fov || '')) rememberFov(); }
function applyFovLimits() {
  const f = fovSel(); if (!f || (f.minAlt == null && f.cap == null)) return;
  const p = { ...S.prefs }; if (f.cap != null) p.cap = clamp(+f.cap, 30, 90); if (f.minAlt != null) p.minAlt = clamp(+f.minAlt, 0, 60);
  if (p.cap == S.prefs.cap && p.minAlt == S.prefs.minAlt) return;
  S.prefs = p; S.prefsAt = Date.now(); save(); $('#pl-cap').value = p.cap; $('#pl-minalt').value = p.minAlt; recompute();
}
function rememberFov() { S.prefs = { ...S.prefs, fov: $('#pl-fov').value }; S.prefsAt = Date.now(); save(); }


// ---------- weather (Open-Meteo, fetched by your browser) and the capture window
const WX_VARS = 'cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,temperature_2m,dew_point_2m,relative_humidity_2m,wind_gusts_10m,precipitation_probability,visibility';
const WX_MODELS = [['best_match', 'Open-Meteo'], ['ecmwf_ifs025', 'ECMWF IFS'], ['icon_seamless', 'DWD ICON']];
const CLEAR = 30;   // an hour counts as clear when the total cloud cover is at or below this (%)
let wx = null, wxOpen = false, wxP = null;
const wxKey = () => { const L = loc(); return L ? `${L.lat.toFixed(2)},${L.lon.toFixed(2)},${S.prefs.wxModel || 'best_match'}` : ''; };
const wxUnits = () => S.prefs.units || (/^America\//.test(loc()?.tz || '') ? 'imperial' : 'metric');
function wxStore(key, h) {
  const t = h.time.map(x => Date.parse(x + ':00Z'));
  wx = { key, at: Date.now(), t, h };
  try { localStorage.setItem('planner.wx', JSON.stringify(wx)); } catch { }
}
async function wxLoad(force) {
  const L = loc(); if (!L) return; const key = wxKey();
  if (!force && wx && wx.key == key && !wx.err && Date.now() - wx.at < 18e5) return;
  if (!force) { try { const c = JSON.parse(localStorage.getItem('planner.wx') || 'null'); if (c && c.key == key && Date.now() - c.at < 18e5) { wx = c; return; } } catch { } }
  const m = S.prefs.wxModel || 'best_match';
  // only the coordinates rounded to 0.01 degree (about 1 km) are sent; nothing is stored on the site
  const u = `https://api.open-meteo.com/v1/forecast?latitude=${L.lat.toFixed(2)}&longitude=${L.lon.toFixed(2)}&hourly=${WX_VARS}&forecast_days=8&timezone=UTC${m != 'best_match' ? '&models=' + m : ''}`;
  try {
    const r = await fetch(u); if (!r.ok) throw new Error('HTTP ' + r.status); const j = await r.json();
    if (!j.hourly || !j.hourly.time) throw new Error('no data'); wxStore(key, j.hourly);
  } catch (e) { wx = { key, at: Date.now(), err: String(e.message || e) }; }
}
// the hourly forecast entries that fall inside a night
function wxIdx(a, b) { const r = []; if (!wx || wx.err) return r; for (let i = 0; i < wx.t.length; i++) if (wx.t[i] > a - 18e5 && wx.t[i] <= b) r.push(i); return r; }
const wxV = (i, k) => { const v = wx.h[k] && wx.h[k][i]; return v == null ? null : v; };
function wxStats(a, b) {
  const idx = wxIdx(a, b); if (idx.length < 3) return null;
  let sum = 0, n = 0, clear = 0, rain = 0, run = 0, best = null, cur = null;
  for (const i of idx) {
    const c = wxV(i, 'cloud_cover'); if (c == null) continue; sum += c; n++; rain = Math.max(rain, wxV(i, 'precipitation_probability') || 0);
    if (c <= CLEAR) { clear++; if (cur && cur.last == i - 1) { cur.last = i; } else cur = { first: i, last: i }; if (!best || cur.last - cur.first > best.last - best.first) best = { ...cur }; } else cur = null;
  }
  if (!n) return null;
  const avg = sum / n, word = avg <= 10 ? 'Clear' : avg <= 30 ? 'Mostly clear' : avg <= 55 ? 'Patchy' : avg <= 80 ? 'Mostly cloudy' : 'Clouded out';
  return { idx, avg, clear, rain, word, run: best ? { from: wx.t[best.first], to: wx.t[best.last], hours: best.last - best.first + 1 } : null, cls: avg <= 30 ? 'mg' : avg <= 55 ? 'mf' : 'mp' };
}
const hh = (ms, tz) => new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(ms);
const hour24 = (ms, tz) => hh(ms, tz).slice(0, 2);
const wxCell = (v, bg, txt) => `<td style="${bg ? 'background:' + bg + ';' : ''}${txt ? 'color:' + txt : ''}">${v == null ? '' : v}</td>`;
const cloudBg = v => v == null ? '' : `rgba(176,190,214,${(.1 + .85 * v / 100).toFixed(2)})`;
const cloudTx = v => v != null && v > 55 ? '#10162a' : '';
function moonAltAt(L, t) { const m = moonEq(t), ls = lstDeg(t, L.lon) * D; return Math.asin(clamp(Math.sin(L.lat * D) * Math.sin(m.dec) + Math.cos(L.lat * D) * Math.cos(m.dec) * Math.cos(ls - m.ra), -1, 1)) / D; }
function weekRows(L) {
  const mode = $('#pl-mode').value, today = todayAt(L.tz), [y, m, d] = today.split('-').map(Number), sel = $('#pl-date').value, out = [];
  for (let i = 0; i < 7; i++) {
    const dt = new Date(Date.UTC(y, m - 1, d + i)), ds = dt.toISOString().slice(0, 10), nt = nightFor(L, ds, mode);
    const lab = i == 0 ? 'Tonight' : dt.toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', timeZone: 'UTC' });
    if (nt.start === null) { out.push(`<button class="wk" data-d="${ds}"><b>${lab}</b><span class="dim">no dark window</span></button>`); continue; }
    const s = wxStats(nt.start, nt.end); let mf = 0, n = 0; for (let t = nt.start; t <= nt.end; t += 36e5) { n++; if (moonAltAt(L, t) <= 0) mf++; }
    const ill = Math.round(moonIllum((nt.start + nt.end) / 2).frac * 100);
    out.push(`<button class="wk${ds == sel ? ' on' : ''}" data-d="${ds}"><b>${lab}</b>${s ? `<span class="${s.cls}">${s.word}</span><span>${Math.round(s.avg)}% cloud &middot; ${s.clear} h clear${s.rain >= 50 ? ' &middot; rain likely' : ''}</span>` : '<span class="dim">no forecast yet</span>'}<span class="dim">Moon ${ill}% &middot; ${mf} h moon-free</span></button>`);
  }
  return out.join('');
}
function paintWx() {
  const host = $('#pl-wx'); if (!host) return; const L = loc();
  if (!L || !night || night.start === null) { host.innerHTML = ''; return; }
  if (wx && wx.err && Date.now() - wx.at > 3e5) wx = null;
  if (!wx || wx.key != wxKey()) { host.innerHTML = '<div class="card wx"><span class="msg">Loading the weather forecast...</span></div>'; (wxP ||= wxLoad().finally(() => { wxP = null; })).then(paintWx); return; }
  if (wx.err) { host.innerHTML = `<div class="card wx"><span class="msg">The weather forecast could not be loaded (${esc(wx.err)}). <a href="#" id="pl-wxretry" style="color:inherit">Try again</a></span></div>`; $('#pl-wxretry').onclick = e => { e.preventDefault(); wx = null; paintWx(); }; return; }
  const st = wxStats(night.start, night.end), imp = wxUnits() == 'imperial', tz = L.tz;
  if (!st) { host.innerHTML = '<div class="card wx"><span class="msg">No forecast for this night yet. Forecasts cover about the next 8 days.</span></div>'; return; }
  const strip = st.idx.map(i => { const c = wxV(i, 'cloud_cover'); return `<i title="${hour24(wx.t[i], tz)}:00, ${c == null ? '?' : Math.round(c)}% cloud" style="background:${cloudBg(c)}"></i>`; }).join('');
  const run = st.run ? `clear ${clock(st.run.from, tz)} to ${clock(st.run.to + 36e5, tz)}` : 'no clear stretch';
  let more = '';
  if (wxOpen) {
    const T = v => v == null ? null : Math.round(imp ? v * 9 / 5 + 32 : v), G = v => v == null ? null : Math.round(imp ? v / 1.609 : v), V = v => v == null ? null : (imp ? v / 1609.34 : v / 1000).toFixed(0);
    const row = (name, f) => `<tr><th>${name}</th>${st.idx.map(f).join('')}</tr>`, cl = k => i => { const v = wxV(i, k); return wxCell(v == null ? '' : Math.round(v), cloudBg(v), cloudTx(v)); };
    more = `<div class="wxt"><table><tr><th></th>${st.idx.map(i => `<td class="dim">${hour24(wx.t[i], tz)}</td>`).join('')}</tr>
${row('High cloud %', cl('cloud_cover_high'))}${row('Mid cloud %', cl('cloud_cover_mid'))}${row('Low cloud %', cl('cloud_cover_low'))}${row('Total cloud %', cl('cloud_cover'))}
${row('Temp ' + (imp ? '&deg;F' : '&deg;C'), i => wxCell(T(wxV(i, 'temperature_2m'))))}
${row('Dew gap ' + (imp ? '&deg;F' : '&deg;C'), i => { const t = wxV(i, 'temperature_2m'), d = wxV(i, 'dew_point_2m'); if (t == null || d == null) return wxCell(''); const g = t - d; return wxCell(imp ? Math.round(g * 9 / 5) : Math.round(g), g < 2.5 ? '#8a2b22' : g < 5 ? '#6b4a22' : '', ''); })}
${row('Humidity %', i => wxCell(Math.round(wxV(i, 'relative_humidity_2m') ?? NaN) || ''))}
${row('Visibility ' + (imp ? 'mi' : 'km'), i => wxCell(V(wxV(i, 'visibility'))))}
${row('Gusts ' + (imp ? 'mph' : 'km/h'), i => { const g = wxV(i, 'wind_gusts_10m'); return wxCell(G(g), g == null ? '' : g > 45 ? '#8a2b22' : g > 30 ? '#6b4a22' : ''); })}
${row('Rain chance %', i => { const r = wxV(i, 'precipitation_probability'); return wxCell(r == null ? '' : Math.round(r), r == null ? '' : `rgba(70,120,210,${(.1 + .8 * r / 100).toFixed(2)})`); })}
</table></div>
<div class="wxb"><button class="b" id="pl-wxuse">Use the clear hours as my capture window</button><button class="b" id="pl-wxall2">Whole night</button>
<label>Model <select id="pl-wxmodel">${WX_MODELS.map(([k, n]) => `<option value="${k}"${(S.prefs.wxModel || 'best_match') == k ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
<label>Units <select id="pl-wxunits"><option value="metric"${imp ? '' : ' selected'}>Metric</option><option value="imperial"${imp ? ' selected' : ''}>Imperial</option></select></label></div>
<div class="msg" style="margin:.3rem 0">Clear means total cloud at or below ${CLEAR}%. Dew gap is the temperature minus the dew point: red means dew is likely on the optics. Forecast by <a href="https://open-meteo.com/" style="color:inherit">Open-Meteo.com</a>, updated about every 30 minutes.</div>
<h3 style="margin:.5rem 0 .3rem">The week ahead</h3><div class="wkl">${weekRows(L)}</div>`;
  }
  host.innerHTML = `<div class="card wx"><button class="wxh" id="pl-wxt" aria-expanded="${wxOpen}"><span class="${st.cls}"><b>${st.word}</b></span> &middot; ${Math.round(st.avg)}% cloud &middot; ${run}${st.rain >= 50 ? ' &middot; rain likely' : ''}<span class="dim" style="margin-left:auto">${wxOpen ? 'Less' : 'More'} &#9662;</span></button><div class="wxs">${strip}</div>${more}</div>`;
  $('#pl-wxt').onclick = () => { wxOpen = !wxOpen; paintWx(); };
  if (wxOpen) {
    $('#pl-wxuse').onclick = () => wxUseClear();
    $('#pl-wxall2').onclick = () => setCapture('', '');
    $('#pl-wxmodel').onchange = e => { S.prefs = { ...S.prefs, wxModel: e.target.value }; S.prefsAt = Date.now(); save(); wx = null; paintWx(); };
    $('#pl-wxunits').onchange = e => { S.prefs = { ...S.prefs, units: e.target.value }; S.prefsAt = Date.now(); save(); paintWx(); };
    $$('.wk').forEach(b => b.onclick = () => { $('#pl-date').value = b.dataset.d; $('#pl-date').oninput(); });
  }
}
function setCapture(a, b) { $('#pl-from').value = a; $('#pl-to').value = b; $('#pl-from').oninput(); }
function wxUseClear() {
  const L = loc(); if (!L || !night || night.start === null) return; if (!wx || wx.err) { note('The forecast is not loaded yet.'); return; }
  const st = wxStats(night.start, night.end);
  if (!st || !st.run) { note('No clear stretch in the forecast for this night.'); return; }
  setCapture(hh(Math.max(night.start, st.run.from - 18e5), L.tz), hh(Math.min(night.end, st.run.to + 18e5), L.tz));
  note(`Capture window set to the clear stretch (${st.run.hours} h). Use "Whole night" to undo.`);
}


// A small picture of the target from the DSS2 colour survey (CDS hips2fits), with your frame drawn on it. Loaded only for the object you select.
let imgPortrait = false;
function paintImg(o) {
  const box = $('#pl-imgbox'); if (!box) return; const fr = fovSel(), obj = Math.max(o.maj || 6, 3) / 60;
  const fov = Math.min(15, Math.max(.25, obj * 1.8, fr ? Math.min(Math.max(fr.w, fr.h) * 1.15, obj * 10) : 0));
  const url = `https://alasky.cds.unistra.fr/hips-image-services/hips2fits?hips=CDS%2FP%2FDSS2%2Fcolor&width=360&height=360&fov=${fov.toFixed(3)}&projection=TAN&coordsys=icrs&rotation_angle=0&ra=${o.ra0.toFixed(4)}&dec=${o.dec0.toFixed(4)}&format=jpg`;
  if (box.dataset.u != url) {
    box.dataset.u = url; box.innerHTML = ''; $('#pl-imgnote').textContent = '';
    const im = new Image(); im.alt = o.name; im.referrerPolicy = 'no-referrer'; im.onerror = () => { if (box.dataset.u == url) { box.innerHTML = ''; $('#pl-imgnote').textContent = 'The picture could not be loaded.'; } }; im.src = url; box.appendChild(im);
  }
  box.querySelectorAll('.fr').forEach(e => e.remove());
  if (fr) { const w = imgPortrait ? fr.h : fr.w, h = imgPortrait ? fr.w : fr.h, d = document.createElement('div'); d.className = 'fr'; d.style.width = (w / fov * 100) + '%'; d.style.height = (h / fov * 100) + '%'; d.title = `${esc(fr.name)}: ${w}° × ${h}°`; box.appendChild(d); }
  box.onclick = () => { imgPortrait = !imgPortrait; paintImg(o); };
  const fovTxt = fov < 1 ? `${(fov * 60).toFixed(0)}′` : `${fov.toFixed(1)}°`;
  if (!$('#pl-imgnote').textContent) $('#pl-imgnote').innerHTML = `${fovTxt} wide, north up.${fr ? ' Yellow rectangle: your frame (click to turn it).' : ' Pick a frame in the filters to see it drawn here.'} DSS2 colour, CDS Strasbourg (credit: STScI/DSS, ESO, CDS).`;
}


// Small screens: below 700 px the Planner shows one panel at a time with a tab bar; from 700 to 1100 px the filters become a drawer and the list and the target sit side by side.
let tab = 'l';
function setHH() { const h = document.querySelector('header'); $('#planner').style.setProperty('--hh', (h ? h.offsetHeight + 8 : 88) + 'px'); }
function setTab(t) {
  tab = t; const pl = $('#planner'); pl.dataset.tab = t; $$('#pl-tabs button').forEach(b => b.setAttribute('aria-current', b.dataset.t == t));
  const want = t == 'w'; if (innerWidth < 700 && wxOpen != want) { wxOpen = want; paintWx(); }
  if (t == 't' && sel) { paintCanvases(); paintYear(); }
  if (innerWidth < 700) { const g = $('#pl-main .grid'); pl.scrollTo({ top: g && t != 'w' ? Math.max(0, g.offsetTop - parseFloat(getComputedStyle(pl).getPropertyValue('--hh') || 80)) : 0 }); }
}

// ---------- order of locations, sub-tabs, other sites, the year chart
const sortedLocs = () => [...S.locations].sort((a, b) => (a.ord ?? 1e9) - (b.ord ?? 1e9) || a.name.localeCompare(b.name, undefined, { numeric: true }));
let sub = (() => { try { const v = localStorage.getItem('planner.sub'); return v == 'solar' ? 'solar' : v == 'report' ? 'report' : 'deep'; } catch { return 'deep'; } })();
function setSub(v) {
  sub = v; try { localStorage.setItem('planner.sub', v); } catch { }
  $('#planner').dataset.sub = v; $$('.pl-sub').forEach(b => b.setAttribute('aria-current', b.dataset.s == v));
  if (v == 'report' && innerWidth < 700 && tab != 'f') setTab('l');
  if (v == 'solar') loadSolar(); else { if (objs.length) recompute(); if (v == 'report') { repInit = true; loadReport(); } }
}
function loadReport() {
  if (window.PlannerReport) return PlannerReport.render();
  const sc = document.createElement('script'); sc.src = 'report.js?v=' + VER; sc.onload = () => PlannerReport.render(); sc.onerror = () => { $('#pl-rep').innerHTML = '<p class="msg">report.js could not be loaded.</p>'; }; document.head.appendChild(sc);
}
function loadSolar() {
  if (window.Solar) return Solar.render();
  const sc = document.createElement('script'); sc.src = 'solar.js?v=' + VER; sc.onload = () => Solar.render(); sc.onerror = () => { $('#pl-solar').innerHTML = '<p class="msg">solar.js could not be loaded.</p>'; }; document.head.appendChild(sc);
}
function editOrder() {
  const m = $('#pl-modal'); let list = sortedLocs();
  const draw = () => {
    m.innerHTML = `<div class="box"><h2>Arrange locations</h2><p class="msg">Put your locations in the order you want in the menus, or sort them by name.</p><div id="od-l">${list.map((l, i) => `<div style="display:flex;gap:.4rem;align-items:center;margin:.25rem 0"><button class="b" data-up="${i}" ${i ? '' : 'disabled'}>&#9650;</button><button class="b" data-dn="${i}" ${i < list.length - 1 ? '' : 'disabled'}>&#9660;</button><span>${esc(l.name)}</span></div>`).join('') || '<p class="msg">No locations yet.</p>'}</div><div class="bt"><button class="b" id="od-az">Sort A to Z</button><button class="b" id="od-save">Save</button><button class="b" id="od-x">Cancel</button></div></div>`;
    $('#od-az').onclick = () => { list.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })); draw(); };
    $('#od-x').onclick = () => m.classList.remove('open');
    $('#od-save').onclick = () => { const t = Date.now(); list.forEach((l, i) => { const x = S.locations.find(z => z.id == l.id); if (x && x.ord !== i) { x.ord = i; x.updated = t; } }); save(); m.classList.remove('open'); refreshAll(); };
    $('#od-l').onclick = e => { const b = e.target.closest('button'); if (!b) return; const i = +(b.dataset.up ?? b.dataset.dn), j = b.dataset.up != null ? i - 1 : i + 1; if (j < 0 || j >= list.length) return; [list[i], list[j]] = [list[j], list[i]]; draw(); };
  };
  draw(); m.classList.add('open');
}
// usable hours at the other sites you ticked, for the same night and the same filters
let cmpLocs = [], lastPred = null, repInit = false;
const eff = o => cmpLocs.length ? o.best : o.st.use;
function winMin() { const f = $('#pl-from').value, t = $('#pl-to').value; return [f ? +f.slice(0, 2) * 60 + +f.slice(3, 5) : null, t ? +t.slice(0, 2) * 60 + +t.slice(3, 5) : null]; }
function cmpCompute() {
  cmpLocs = (S.prefs.compare || []).map(id => S.locations.find(l => l.id == id)).filter(l => l && l.id != S.active);
  for (const o of objs) { o.cmp = {}; o.span = {}; o.best = o.st ? o.st.use : 0; o.bestId = S.active; }
  if (!cmpLocs.length || !night || night.start === null) return;
  const ds = $('#pl-date').value, mode = $('#pl-mode').value, [w0, w1] = winMin(), cap = S.prefs.cap, minA = S.prefs.minAlt;
  for (const C of cmpLocs) {
    const nt = nightFor(C, ds, mode); if (nt.start === null) { for (const o of objs) o.cmp[C.id] = 0; continue; }
    const n = Math.floor((nt.end - nt.start) / STEP) + 1, cl = new Float64Array(n), sl = new Float64Array(n), win = new Uint8Array(n);
    for (let i = 0; i < n; i++) { const t = nt.start + i * STEP, ls = lstDeg(t, C.lon) * D; cl[i] = Math.cos(ls); sl[i] = Math.sin(ls); if (w0 === null || w1 === null) win[i] = 1; else { const m = minutesOf(t, C.tz); win[i] = w0 <= w1 ? (m >= w0 && m <= w1) : (m >= w0 || m <= w1); } }
    const sp = Math.sin(C.lat * D), cp = Math.cos(C.lat * D), mtC = moonTrack(C, nt, n), needC = CL_A + CL_B * mtC.frac;
    for (const o of objs) {
      let use = 0, uf = -1, ul = -1; const clus = isStar(o), ox = o.cosd * o.cosra, oy = o.cosd * o.sinra;
      for (let i = 0; i < n; i++) {
        if (!win[i]) continue; const ch = cl[i] * o.cosra + sl[i] * o.sinra, alt = Math.asin(clamp(sp * o.sind + cp * o.cosd * ch, -1, 1)) / D;
        if (alt <= 0 || alt < minA || alt >= cap) continue;
        const sh = sl[i] * o.cosra - cl[i] * o.sinra, az = (Math.atan2(-o.cosd * sh, o.sind * cp - o.cosd * sp * ch) / D + 360) % 360;
        if (alt >= hzAt(C, az)) { if (clus && mtC.alt[i] > 0 && Math.acos(clamp(ox * mtC.x[i] + oy * mtC.y[i] + o.sind * mtC.z[i], -1, 1)) / D < needC) continue; use++; if (uf < 0) uf = i; ul = i; }
      }
      const h = use * STEP / 36e5; o.cmp[C.id] = h; if (uf >= 0) o.span[C.id] = [nt.start + uf * STEP, nt.start + ul * STEP]; if (h > o.best) { o.best = h; o.bestId = C.id; }
    }
  }
}
function paintCmp() {
  const box = $('#pl-cmp'); if (!box) return; const others = sortedLocs().filter(l => l.id != S.active);
  if (!others.length) { box.innerHTML = ''; return; }
  const on = new Set(S.prefs.compare || []);
  box.innerHTML = `<div class="msg" style="margin-bottom:.1rem">Also count the hours at these sites (the best one decides the order and the filters):</div><div class="chips">${others.map(l => `<button class="chip" data-c="${l.id}" aria-pressed="${on.has(l.id)}">${esc(l.name)}</button>`).join('')}</div>`;
  box.onclick = e => { const b = e.target.closest('[data-c]'); if (!b) return; const s2 = new Set(S.prefs.compare || []); s2.has(b.dataset.c) ? s2.delete(b.dataset.c) : s2.add(b.dataset.c); S.prefs = { ...S.prefs, compare: [...s2] }; S.prefsAt = Date.now(); save(); cmpCompute(); refilter(); paintCmp(); };
}
// the year: usable hours on every night, one line per site
let yearSel = null; const yearCache = new Map(), YCOL = ['#ffd34d', '#6fd0ff', '#ff8a7a', '#9dffb0', '#d6a2ff', '#ffb86b', '#8fa8ff', '#ff7ad9'];
function yearData(o, C) {
  const ds0 = $('#pl-date').value || todayAt(C.tz), year = +ds0.slice(0, 4), mode = $('#pl-mode').value, cap = S.prefs.cap, minA = S.prefs.minAlt, [w0, w1] = winMin();
  const key = [o.id, C.id, C.updated, year, mode, cap, minA, w0, w1].join('|'); if (yearCache.has(key)) return yearCache.get(key);
  const [ra, dec] = precessPoint(o.ra0, o.dec0, Date.UTC(year, 5, 30)), out = new Array(365).fill(0);
  for (let d = 0; d < 365; d++) {
    const nt = nightFor(C, new Date(Date.UTC(year, 0, 1 + d)).toISOString().slice(0, 10), mode); if (nt.start === null) continue;
    let use = 0;
    for (let t = nt.start; t <= nt.end; t += STEP) {
      if (w0 !== null && w1 !== null) { const m = minutesOf(t, C.tz); if (!(w0 <= w1 ? (m >= w0 && m <= w1) : (m >= w0 || m <= w1))) continue; }
      const [alt, az] = altAz(ra, dec, lstDeg(t, C.lon), C.lat); if (alt <= 0 || alt < minA || alt >= cap || alt < hzAt(C, az)) continue; use++;
    }
    out[d] = use * STEP / 36e5;
  }
  yearCache.set(key, out); return out;
}
function paintYear() {
  if ($('#pl-yrcv') && !$('#pl-yrcv').offsetParent) return;
  const o = sel, cv = $('#pl-yrcv'); if (!o || !cv) return;
  const locs = sortedLocs(); yearSel = new Set([...(yearSel || [S.active])].filter(id => locs.some(l => l.id == id))); if (!yearSel.size && S.active) yearSel.add(S.active);
  $('#pl-yrchips').innerHTML = locs.map((l, i) => `<label class="yl"><input type="checkbox" data-yl="${l.id}" ${yearSel.has(l.id) ? 'checked' : ''}><i style="background:${YCOL[i % 8]}"></i>${esc(l.name)}</label>`).join('');
  $('#pl-yrchips').onchange = e => { const id = e.target.dataset.yl; if (!id) return; e.target.checked ? yearSel.add(id) : yearSel.delete(id); paintYear(); };
  const lines = locs.map((l, i) => ({ l, c: YCOL[i % 8] })).filter(z => yearSel.has(z.l.id)).map(z => ({ ...z, v: yearData(o, z.l) }));
  const [x, w, h] = setup(cv, 230), padL = 34, padR = 8, padT = 8, padB = 20, year = +($('#pl-date').value || todayAt(loc().tz)).slice(0, 4);
  const mx = Math.max(2, Math.ceil(Math.max(1, ...lines.flatMap(z => z.v)) / 2) * 2), X = d => padL + (w - padL - padR) * d / 364, Y = v => padT + (h - padT - padB) * (1 - v / mx);
  x.clearRect(0, 0, w, h); x.font = '10px system-ui'; x.fillStyle = '#8a95b0'; x.strokeStyle = '#18233f';
  for (let v = 0; v <= mx; v += mx > 12 ? 4 : 2) { x.beginPath(); x.moveTo(padL, Y(v)); x.lineTo(w - padR, Y(v)); x.stroke(); x.textAlign = 'right'; x.fillText(v + ' h', padL - 4, Y(v) + 3); }
  x.textAlign = 'center'; for (let m = 0; m < 12; m++) { const d = Math.round((Date.UTC(year, m, 1) - Date.UTC(year, 0, 1)) / 864e5); x.beginPath(); x.moveTo(X(d), padT); x.lineTo(X(d), h - padB); x.stroke(); x.fillText(new Date(Date.UTC(year, m, 1)).toLocaleDateString(undefined, { month: 'short', timeZone: 'UTC' }), X(d + 15), h - 6); }
  const dd = $('#pl-date').value ? Math.round((Date.UTC(...$('#pl-date').value.split('-').map((n, i) => i == 1 ? n - 1 : +n)) - Date.UTC(year, 0, 1)) / 864e5) : -1;
  if (dd >= 0 && dd < 365) { x.strokeStyle = '#6c7fb3'; x.setLineDash([3, 3]); x.beginPath(); x.moveTo(X(dd), padT); x.lineTo(X(dd), h - padB); x.stroke(); x.setLineDash([]); }
  for (const z of lines) { x.strokeStyle = z.c; x.lineWidth = 2; x.beginPath(); z.v.forEach((v, d) => d ? x.lineTo(X(d), Y(v)) : x.moveTo(X(d), Y(v))); x.stroke(); } x.lineWidth = 1;
  const say = d => { const dt = new Date(Date.UTC(year, 0, 1 + d)).toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' }); $('#pl-yrread').innerHTML = `${dt}: ` + lines.map(z => `<span style="color:${z.c}">${esc(z.l.name)} ${z.v[d].toFixed(1)} h</span>`).join(' · '); };
  const at = e => { const r = cv.getBoundingClientRect(); return clamp(Math.round((e.clientX - r.left - padL) / (r.width - padL - padR) * 364), 0, 364); };
  cv.onpointermove = e => say(at(e)); cv.onpointerdown = e => say(at(e));
  const best = lines.map(z => { const m2 = Math.max(...z.v); return `${esc(z.l.name)}: best ${m2.toFixed(1)} h, around ${new Date(Date.UTC(year, 0, 1 + z.v.indexOf(m2))).toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' })}`; }).join(' · ');
  $('#pl-yrread').textContent = best || 'Tick a site above.';
}
function refreshAll() {
  $('#pl-loc').innerHTML = sortedLocs().map(l => `<option value="${l.id}">${esc(l.name)}</option>`).join('') || '<option value="">(none yet)</option>'; $('#pl-loc').value = S.active || '';
  $('#pl-edit').disabled = !loc(); fovMenu(); paintListsFilter(); $('#pl-date').value = ''; sel = sel; recompute(); paintAuth();
}

async function open() {
  build();
  if (!loaded) {
    loaded = true; load(); paintListsFilter();
    $('#pl-list').innerHTML = '<p class="msg">Loading the object catalogue...</p>';
    try {
      const [o, c] = await Promise.all([fetch('data/objects.json?v=' + VER).then(r => r.json()), SA ? [] : fetch('catalog.json', { cache: 'no-cache' }).then(r => r.json()).catch(() => [])]);
      objs = o.o.map(raw => ({ raw })); photos = c; prep();
    } catch (e) { $('#pl-list').innerHTML = '<p class="msg">The object catalogue could not be loaded (data/objects.json). Run: python3 tools/build_objects.py</p>'; loaded = false; return; }
    fetch('data/sky.json?v=' + VER).then(r => r.json()).then(s => { sky = s; paintCanvases(); }).catch(() => { });
    const sc = document.createElement('script'); sc.src = 'firebase-config.js?v=' + VER; sc.onload = () => Sync.init(); sc.onerror = () => paintAuth(); document.head.appendChild(sc);
    refreshAll();
  } else if (built) { setTimeout(() => { drawDetail(); }, 0); }
}
window.Planner = { _rep: { S, get objs() { return objs; }, get pred() { return lastPred; }, loc, locs: sortedLocs, nightFor, lstDeg, moonTrack, moonChk, kindOf, precess, hzAt, STEP, D, clamp, minutesOf, winMin, mosaicOf, fovSel, TYPES, MONTHS, esc, note, todayAt, moonIllum, clock, recompute, refilter, pick: o => { setSub('deep'); pick(o); }, mode: () => $('#pl-mode').value, year: () => +($('#pl-date').value || todayAt(loc().tz)).slice(0, 4), photoOf: o => o.shots[0] ? o.shots[0].id : null, ver: VER }, open, _sync: Sync, _refresh: () => refreshAll(), _api: { altAz, lstDeg, sunEq, precessPoint }, _moon: moonIllum, _moonEq: moonEq, _ctx: () => ({ L: loc(), ds: $('#pl-date').value || (loc() ? todayAt(loc().tz) : ''), hzAt, S }), _lst: lstDeg, _precess: precess, _merge: merge, _parseHorizon: parseHorizon, _nightFor: nightFor, _altAz: altAz, _state: () => ({ S, objs, rows, night }) };
})();
