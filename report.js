/* Planner > Reports: a heat-map table of usable hours on the best night of every month, for the objects the Planner filters let through.
   Loaded the first time the Reports tab is opened. Everything is calculated in the browser, with your own horizons; nothing leaves your computer
   (the CSV files are made here and saved by your browser). It reuses the Planner's own sky, Moon and horizon maths through Planner._rep. */
(() => {
'use strict';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const P = () => window.Planner._rep;
const MAXROWS = 1500, FK = ['ha', 'o3', 'lrgb'], FN = { ha: 'Ha/SII', o3: 'OIII', lrgb: 'LRGB' };
const KEY = 'planner.rep';
const DEF = { locs: null, moon: 'aware', mf: 'auto', nights: 'all', min: 1, sm: 0, sh: 2, scale: 'fixed', view: 'best', va: '', vb: '', sort: 'season', year: 0, top: 5, uniq: false };
let O = { ...DEF }, R = null, busy = false, built = false, staleOn = false, sortMonth = -1;
try { Object.assign(O, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(O)); } catch { } };
const esc = s => P().esc(s);

const CSS = `
#pl-rep .cal{border-collapse:separate;border-spacing:0;font-size:.8rem;width:100%}
#pl-rep .cal th{position:sticky;top:0;background:#0a0f1c;padding:.35rem .5rem;text-align:left;border-bottom:1px solid var(--line);z-index:2}
#pl-rep .cal td{vertical-align:top;padding:.35rem .5rem;border-bottom:1px solid var(--line);min-width:13rem}
#pl-rep .cal td.mo{min-width:5.5rem;white-space:nowrap;font-weight:600;position:sticky;left:0;background:#0a0f1c;z-index:1}
#pl-rep .cal td.mo small{display:block;font-weight:400;color:var(--dim)}
#pl-rep .cal .it{display:flex;align-items:center;gap:.4rem;padding:.1rem 0;cursor:pointer;color:var(--ink)}
#pl-rep .cal .it:hover .nm{text-decoration:underline}
#pl-rep .cal .it i.sw{width:.7rem;height:.7rem;border-radius:2px;flex:none;display:inline-block}
#pl-rep .cal .it .nm{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#pl-rep .cal .it b{font-weight:600;font-variant-numeric:tabular-nums}
#pl-rep .cal .it .mm{width:.5rem;height:.5rem;border-radius:50%;background:#c3b1ff;flex:none}
#pl-rep .cal .it.al .nm{opacity:.75}#pl-rep .cal .it small.alt{color:var(--dim);font-style:italic;margin-left:.3rem}
#pl-rep .cal .none{color:var(--dim)}
#pl-rep{color:var(--ink)}#pl-rep h2{font:italic 1.4rem var(--serif);margin:0 0 .3rem}
#pl-rep .rh{display:grid;gap:.6rem}
#pl-rep .ro{display:flex;flex-wrap:wrap;gap:.5rem 1rem;align-items:end}
#pl-rep .ro label{display:grid;gap:.15rem;color:var(--dim);font-size:.78rem}
#pl-rep select,#pl-rep input[type=number]{background:#04060c;border:1px solid var(--line);border-radius:3px;padding:.3rem .45rem;color:var(--ink);font:inherit;color-scheme:dark;max-width:15rem}
#pl-rep input[type=number]{width:4.2rem}
#pl-rep button.b{background:#04060c;border:1px solid var(--line);border-radius:3px;padding:.35rem .7rem;color:var(--ink);font:inherit;cursor:pointer}
#pl-rep button.b:hover{border-color:#6c7fb3}#pl-rep button.b:disabled{opacity:.45;cursor:default}
#pl-rep button.go{border-color:#9db4ff;background:#0e1527}
#pl-rep .rbar{display:flex;flex-wrap:wrap;gap:.5rem;align-items:center}
#pl-rep .chips{display:flex;flex-wrap:wrap;gap:.3rem}
#pl-rep .stale{color:#f2c46d;font-size:.85rem}
#pl-rep .prog{height:.35rem;background:#131b33;border-radius:2px;overflow:hidden;display:none}#pl-rep .prog i{display:block;height:100%;width:0;background:#7ad151;transition:width .1s}
#pl-rep .rw{overflow:auto;max-height:calc(100dvh - 15rem);border:1px solid var(--line);border-radius:4px;background:#070b16;margin-top:.4rem}
#pl-rep table.rt{border-collapse:separate;border-spacing:0;font-size:.74rem;min-width:100%}
#pl-rep .rt th{position:sticky;top:0;z-index:3;background:#0a0f1d;color:var(--dim);font-weight:400;padding:.3rem .15rem;text-align:center;border-bottom:1px solid var(--line);white-space:nowrap}
#pl-rep .rt th.mh{cursor:pointer}#pl-rep .rt th.mh:hover{color:var(--ink)}#pl-rep .rt th.mh small{display:block;font-size:.62rem;opacity:.75;line-height:1.1}
#pl-rep .rt th.on{color:#9db4ff}
#pl-rep .rt td.n,#pl-rep .rt th.n{position:sticky;left:0;z-index:2;background:#0a0f1d;text-align:left;padding:.25rem .5rem;min-width:11rem;max-width:15rem;border-right:1px solid var(--line)}
#pl-rep .rt th.n{z-index:4}
#pl-rep .rt td.n a{color:var(--ink);cursor:pointer;font:italic .95rem var(--serif);text-decoration:none}#pl-rep .rt td.n a:hover{text-decoration:underline}
#pl-rep .rt td.n small{display:block;color:var(--dim);font-size:.66rem;line-height:1.25;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#pl-rep .rt td.n .fb{display:inline-block;width:.3rem;height:.85rem;border-radius:1px;margin-right:.35rem;vertical-align:-.1rem}
#pl-rep .rt td.l{padding:.2rem .4rem;color:var(--dim);white-space:nowrap;border-bottom:1px solid #0d1426}
#pl-rep .rt td.c{position:relative;min-width:2.5rem;height:1.7rem;text-align:center;padding:0;border-bottom:1px solid #070b16;border-right:1px solid #070b16;font-variant-numeric:tabular-nums}
#pl-rep .rt td.c i.ml{position:absolute;left:0;bottom:0;height:3px;background:#c3b1ff}
#pl-rep .rt td.c.bl{background:repeating-linear-gradient(135deg,#2c2548 0 4px,#171326 4px 8px)!important;color:#c3b1ff!important}
#pl-rep .rt td.c.z{color:#39415c}
#pl-rep .rt td.b{padding:.2rem .5rem;white-space:nowrap;color:var(--dim)}#pl-rep .rt td.b b{color:var(--ink);font-weight:600}
#pl-rep .rt tr.sp td{border-top:2px solid #1c2640}
#pl-rep .rt tfoot td{position:sticky;bottom:0;background:#0a0f1d;color:var(--dim);text-align:center;padding:.3rem .1rem;border-top:1px solid var(--line);z-index:2}
#pl-rep .rt tfoot td.n{z-index:4;text-align:left}
#pl-rep .lg{display:flex;flex-wrap:wrap;gap:.4rem 1.2rem;align-items:center;font-size:.76rem;color:var(--dim);margin-top:.5rem}
#pl-rep .lg .gr{width:9rem;height:.6rem;border-radius:2px}#pl-rep .lg .sw{display:inline-block;width:1.2rem;height:.8rem;border-radius:2px;vertical-align:-.1rem;margin-right:.3rem}
#pl-rep .empty{color:var(--dim);padding:2rem 1rem;text-align:center}
@media(max-width:1099px){#pl-rep .rw{max-height:none}#pl-rep .rt td.n,#pl-rep .rt th.n{min-width:8.5rem}}
@media print{
html,body{background:#fff!important;height:auto!important;overflow:visible!important}
body>*:not(#planner){display:none!important}
#planner{position:static!important;overflow:visible!important;padding:0!important;background:#fff!important}
#planner .subtabs,#planner .top,#planner #pl-night,#planner .grid>.f,#planner #pl-tabs,#planner .msg a,#pl-rep .ro,#pl-rep .rbar,#pl-rep .stale,#pl-rep .prog,#pl-rep .rh>p{display:none!important}
#planner .grid{display:block!important}#pl-rep .rw{max-height:none!important;overflow:visible!important;border:0;background:#fff}
#pl-rep,#pl-rep h2{color:#000!important}
#pl-rep .cal th,#pl-rep .cal td.mo{background:#fff!important;color:#000!important;position:static!important}#pl-rep .cal .it{color:#000!important}#pl-rep .cal td{min-width:0!important}
#pl-rep .rt{-webkit-print-color-adjust:exact;print-color-adjust:exact}
#pl-rep .rt th,#pl-rep .rt td.n,#pl-rep .rt tfoot td{position:static!important;background:#fff!important;color:#000!important;border-color:#bbb!important}
#pl-rep .rt td.n a{color:#000!important}#pl-rep .rt td.n small,#pl-rep .rt td.l,#pl-rep .rt td.b{color:#444!important}
#pl-rep .lg{color:#333!important}
}`;

// ----- colours
const STOPS = [[0, [38, 48, 107]], [.25, [39, 108, 156]], [.5, [31, 161, 135]], [.75, [122, 209, 81]], [1, [253, 231, 37]]];
function heat(t) {
  t = Math.max(0, Math.min(1, t)); let i = 1; while (i < STOPS.length - 1 && t > STOPS[i][0]) i++;
  const [t0, c0] = STOPS[i - 1], [t1, c1] = STOPS[i], f = (t - t0) / (t1 - t0 || 1), c = c0.map((v, k) => Math.round(v + (c1[k] - v) * f));
  return [`rgb(${c})`, (.299 * c[0] + .587 * c[1] + .114 * c[2]) > 140 ? '#0b0e17' : '#e8ecf8'];
}
function diverge(d) {   // positive: site A has more hours (blue), negative: site B (orange)
  const t = Math.max(0, Math.min(1, Math.abs(d) / 5)), base = d >= 0 ? [59, 130, 246] : [245, 158, 11], bg = [22, 27, 43], c = bg.map((v, k) => Math.round(v + (base[k] - v) * t));
  return [`rgb(${c})`, t > .55 ? '#0b0e17' : '#e8ecf8'];
}
const fmt = h => h >= 9.95 ? Math.round(h) + '' : h.toFixed(1);

// ----- calculation
function chosenLocs() { const all = P().locs(); return all.filter(l => !O.locs || O.locs.includes(l.id)); }
function pool() { const pr = P().pred; if (!pr) return []; return P().objs.filter(o => pr(o, true)); }
function est(list, nl) { const per = list.length < 100 ? 365 : 120; return list.length * nl * per * 70 / 7e6; }

async function generate() {
  if (busy) return; const api = P(), L0 = api.loc();
  if (!L0) return api.note('Add a location first.');
  const list = pool(), locs = chosenLocs();
  if (!locs.length) return api.note('Choose at least one location.');
  if (!list.length) return api.note('No objects match the filters on the left.');
  if (list.length > MAXROWS) return api.note(`That is ${list.length} objects. Narrow the filters to ${MAXROWS} or fewer (a type, a catalogue, a frame size or a magnitude) and try again.`);
  busy = true; staleOn = false; $('#rp-go').disabled = true; const pg = $('#rp-prog'); pg.style.display = 'block';
  const year = +O.year || api.year(), mode = api.mode(), S = api.S, cap = S.prefs.cap, minA = S.prefs.minAlt, [w0, w1] = api.winMin(), D = api.D, STEP = api.STEP;
  const step = list.length < 100 ? 1 : 3, frMax = O.nights == 'half' ? .5 : O.nights == 'quarter' ? .25 : 1.01;
  const res = { year, list, locs: locs.map(l => ({ id: l.id, name: l.name })), data: list.map(() => ({})), moonDates: [], mode, step, nightsUsed: O.nights, t0: Date.now() };
  for (const l of locs) list.forEach((o, i) => { res.data[i][l.id] = { G: new Float32Array(12), A: new Float32Array(36), M: new Float32Array(36).fill(99), dG: new Int8Array(12), dA: new Int8Array(36), NU: new Uint8Array(12), NOK: new Uint8Array(36) }; });
  let done = 0; const total = locs.length * 12;
  const t = performance.now();
  for (const L of locs) {
    const sp = Math.sin(L.lat * D), cp = Math.cos(L.lat * D), hmin = Math.min(...L.horizon), hmax = Math.max(...L.horizon);
    for (let m = 0; m < 12; m++) {
      api.precess(Date.UTC(year, m, 15, 12));
      const dim = new Date(Date.UTC(year, m + 1, 0)).getUTCDate();
      for (let d = 1; d <= dim; d += step) {
        const ds = `${year}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`, nt = api.nightFor(L, ds, mode); if (nt.start === null) continue;
        const n = Math.floor((nt.end - nt.start) / STEP) + 1, cl = new Float64Array(n), sl = new Float64Array(n), win = new Uint8Array(n), mt = api.moonTrack(L, nt, n);
        if (mt.frac > frMax) continue;
        for (let i = 0; i < n; i++) { const tt = nt.start + i * STEP, ls = api.lstDeg(tt, L.lon) * D; cl[i] = Math.cos(ls); sl[i] = Math.sin(ls); if (w0 === null || w1 === null) win[i] = 1; else { const mm = api.minutesOf(tt, L.tz); win[i] = w0 <= w1 ? (mm >= w0 && mm <= w1) : (mm >= w0 || mm <= w1); } }
        for (let k = 0; k < list.length; k++) {
          const o = list[k]; if (90 - Math.abs(L.lat - o.dec) < Math.max(minA, hmin, 0)) continue;
          const ox = o.cosd * o.cosra, oy = o.cosd * o.sinra; let use = 0, nup = 0, asum = 0, ssum = 0;
          for (let i = 0; i < n; i++) {
            if (!win[i]) continue; const ch = cl[i] * o.cosra + sl[i] * o.sinra, alt = Math.asin(Math.max(-1, Math.min(1, sp * o.sind + cp * o.cosd * ch))) / D;
            if (alt <= 0 || alt < minA || alt >= cap || alt < hmin) continue;
            if (alt < hmax) { const sh = sl[i] * o.cosra - cl[i] * o.sinra, az = (Math.atan2(-o.cosd * sh, o.sind * cp - o.cosd * sp * ch) / D + 360) % 360; if (alt < api.hzAt(L, az)) continue; }
            use++; if (mt.alt[i] > 0) { nup++; asum += mt.alt[i]; ssum += Math.acos(Math.max(-1, Math.min(1, ox * mt.x[i] + oy * mt.y[i] + o.sind * mt.z[i]))) / D; }
          }
          if (!use) continue; const hrs = use * STEP / 36e5, c = res.data[k][L.id];
          if (hrs > c.G[m]) { c.G[m] = hrs; c.dG[m] = d; }
          c.NU[m]++;
          const chk = api.moonChk({ nup, mmalt: nup ? asum / nup : -9, msep: nup ? ssum / nup : 0, I: mt.frac });
          for (let f = 0; f < 3; f++) {
            const ck = chk[FK[f]], a = ck.ok ? hrs : 0, j = m * 3 + f; if (ck.ok) c.NOK[j]++;
            if (a > c.A[j] || (a == c.A[j] && ck.m > c.M[j]) || c.M[j] == 99 && a == 0 && c.A[j] == 0 && c.dA[j] == 0) { c.A[j] = a; c.M[j] = ck.m; c.dA[j] = d; }
          }
        }
      }
      done++; $('#rp-bar').style.width = (100 * done / total) + '%'; $('#rp-prog-t').textContent = `${L.name}, ${api.MONTHS[m]} (${done} of ${total})`;
      await new Promise(r => setTimeout(r));
    }
  }
  // new and full Moon days, for the column heads
  for (let m = 0; m < 12; m++) {
    const dim = new Date(Date.UTC(year, m + 1, 0)).getUTCDate(), fr = []; for (let d = 1; d <= dim; d++) fr.push(api.moonIllum(Date.UTC(year, m, d, 12)).frac);
    let nm = 0, fm = 0; fr.forEach((v, i) => { if (v < fr[nm]) nm = i; if (v > fr[fm]) fm = i; });
    res.moonDates.push([nm > 0 && nm < dim - 1 ? nm + 1 : 0, fm > 0 && fm < dim - 1 ? fm + 1 : 0]);
  }
  res.secs = (performance.now() - t) / 1000; res.fov = api.fovSel ? api.fovSel() : null;
  R = res; busy = false; pg.style.display = 'none'; $('#rp-prog-t').textContent = ''; $('#rp-go').disabled = false; api.recompute(); staleOn = false; refreshNote(); paint();
}

// ----- turning the stored numbers into the cells that are shown
function kindIdx(o, i, c, fk) {   // which filter counts for this object in this month
  if (fk != 'auto') return FK.indexOf(fk);
  const k = P().kindOf(o); if (k == 'bb') return 2; if (k == 'nb') return 0;
  return c.A[i * 3 + 2] > c.A[i * 3] || (c.A[i * 3 + 2] == c.A[i * 3] && c.M[i * 3 + 2] >= c.M[i * 3]) ? 2 : 0;
}
function cell(o, c, m) {   // one object at one site in one month
  const g = c.G[m], f = kindIdx(o, m, c, O.mf), a = c.A[m * 3 + f], mg = c.M[m * 3 + f];
  const aware = O.moon == 'aware', v = aware ? a : g;
  const nu = c.NU[m], nok = c.NOK[m * 3 + f];
  return { v, g, nu, nok, bl: aware && g > 0 ? 1 - a / g : 0, loss: aware && nu > 0 ? 1 - nok / nu : 0, blocked: aware && g >= O.min && a < O.min, mg, f, d: aware ? (a > 0 ? c.dA[m * 3 + f] : c.dG[m]) : c.dG[m] };
}
function build(view = O.view) {   // the rows to show, with their 12 cells
  const locs = R.locs, rows = [], items = [];
  R.list.forEach((o, k) => {
    const cs = R.data[k], per = locs.map(l => ({ l, cells: Array.from({ length: 12 }, (_, m) => ({ ...cell(o, cs[l.id], m), site: l.name })) }));
    const best = Array.from({ length: 12 }, (_, m) => per.reduce((b, p) => { const x = p.cells[m]; return !b || x.v > b.v || (x.v == b.v && x.g > b.g) ? x : b; }, null));
    const vals = best.map(c => c.v), max = Math.max(...vals), bm = max >= O.min ? vals.indexOf(max) : -1, nm = vals.filter(v => v >= +O.sh).length;
    if (max < O.min || (+O.sm > 0 && nm < +O.sm)) return;
    const pa = per.find(p => p.l.id == O.va) || per[0], pb = per.find(p => p.l.id == O.vb) || per[1] || per[0];
    const dcells = Array.from({ length: 12 }, (_, m) => ({ ...pa.cells[m], diff: pa.cells[m].v - pb.cells[m].v, va: pa.cells[m].v, vb: pb.cells[m].v }));
    items.push({ o, k, best, dcells, per, pa, pb, max, bm, nm, site: bm >= 0 ? best[bm].site : '' });
  });
  const mval = (it, m) => view == 'diff' ? it.dcells[m].diff : it.best[m].v;
  const cmp = { season: (a, b) => (a.bm - b.bm) || b.max - a.max, max: (a, b) => b.max - a.max, name: (a, b) => a.o.name.localeCompare(b.o.name, undefined, { numeric: true }), size: (a, b) => (b.o.maj ?? 0) - (a.o.maj ?? 0), months: (a, b) => b.nm - a.nm || b.max - a.max }[O.sort];
  if (sortMonth >= 0 && view != 'each') items.sort((a, b) => mval(b, sortMonth) - mval(a, sortMonth) || b.max - a.max);
  else if (sortMonth >= 0) items.sort((a, b) => b.best[sortMonth].v - a.best[sortMonth].v || b.max - a.max);
  else items.sort((a, b) => cmp(a, b) || a.k - b.k);
  for (const it of items) {
    if (view == 'each') it.per.forEach((p, j) => rows.push({ ...it, loc: p.l.name, cells: p.cells, first: j == 0, max: Math.max(...p.cells.map(c => c.v)), bm: -2 }));
    else if (view == 'diff') rows.push({ ...it, loc: `${it.pa.l.name} vs ${it.pb.l.name}`, cells: it.dcells, first: true });
    else rows.push({ ...it, loc: '', cells: it.best, first: true });
  }
  for (const r of rows) if (r.bm == -2) { const v = r.cells.map(c => c.v), mx = Math.max(...v); r.max = mx; r.bm = mx >= O.min ? v.indexOf(mx) : -1; r.site = ''; }
  return rows;
}
const tip = (r, c, m) => {
  const mn = P().MONTHS[m], nm = (c.d ? `${mn} ${c.d}` : mn);
  if (c.diff !== undefined) return `${r.o.name}, ${mn}\n${R.locs.find(l => l.id == O.va)?.name || R.locs[0].name}: ${fmt(c.va)} h\nother site: ${fmt(c.vb)} h`;
  let t = `${r.o.name}, ${mn}${c.site ? ' at ' + c.site : ''}\nBest night: ${fmt(c.v)} h${c.d ? ' (' + nm + ')' : ''}`;
  if (O.moon == 'aware') { t += `\nWithout the Moon: ${fmt(c.g)} h`; if (c.g > 0) t += `\nMoon (${FN[FK[c.f]]}): ` + (c.mg == 99 ? 'down while you shoot' : c.mg < 0 ? 'too bright on the best night' : c.mg < 15 ? 'fair, close to the limit' : 'good'); if (c.nu) t += `\nThe Moon spoils ${c.nu - c.nok} of ${c.nu} nights${R.step > 1 ? ' sampled' : ''}`; if (c.bl > .02) t += `\nOn the best night it takes ${Math.round(c.bl * 100)}% of the hours`; }
  return t;
};
function paint() {
  const out = $('#rp-out'), api = P(); if (!R) { out.innerHTML = `<div class="empty">Choose your filters on the left, then press <b>Generate report</b>.</div>`; return; }
  if (O.view == 'cal') return paintCal(out);
  const rows = build(), MN = api.MONTHS, mx = O.scale == 'stretch' ? Math.max(1, ...rows.map(r => r.max)) : 12, diff = O.view == 'diff', each = O.view == 'each', aware = O.moon == 'aware';
  const head = `<tr><th class="n">Object</th>${each || diff ? '<th>Site</th>' : ''}${MN.map((m, i) => { const md = R.moonDates[i]; return `<th class="mh${sortMonth == i ? ' on' : ''}" data-m="${i}" title="Sort by ${m}. New Moon on the ${md[0] || '?'}, full Moon on the ${md[1] || '?'}">${m}<small>&#9679;${md[0] || ''} &#9675;${md[1] || ''}</small></th>`; }).join('')}<th>Best</th></tr>`;
  const frame = api.fovSel ? api.fovSel() : null, body = rows.map(r => {
    const o = r.o, pct = frame && o.maj ? Math.round(o.maj / (Math.min(frame.w, frame.h) * 60) * 100) : null, mo = frame ? api.mosaicOf(frame) : null;
    const fb = pct == null ? '' : `<i class="fb" style="background:${pct < 10 ? '#5b6477' : pct <= 90 ? '#7ad151' : o.maj <= mo.long ? '#f2c46d' : '#e5534b'}" title="${pct < 10 ? 'small' : pct <= 90 ? 'fits the frame' : o.maj <= mo.long ? 'needs a mosaic' : 'bigger than your mosaic limit'}"></i>`;
    const sm = [api.TYPES[o.type] || o.type, o.maj ? (o.maj >= 60 ? (o.maj / 60).toFixed(1) + '°' : Math.round(o.maj) + '′') : '', pct != null ? pct + '% of frame' : '', api.kindOf(o) == 'nb' ? 'NB' : api.kindOf(o) == 'dual' ? 'BB+NB' : 'BB', o.shots.length ? '✓ photographed' : ''].filter(Boolean).join(' · ');
    const cells = r.cells.map((c, m) => {
      if (diff) { if (c.va < O.min && c.vb < O.min) return `<td class="c z" title="${esc(tip(r, c, m))}">&ndash;</td>`; const [bg, fg] = diverge(c.diff); return `<td class="c" style="background:${bg};color:${fg}" title="${esc(tip(r, c, m))}">${c.diff > 0 ? '+' : ''}${c.diff.toFixed(1)}</td>`; }
      if (c.blocked) return `<td class="c bl" title="${esc(tip(r, c, m))}">&#9790;</td>`;
      if (c.v < O.min) return `<td class="c z" title="${esc(tip(r, c, m))}">&ndash;</td>`;
      const [bg, fg] = heat(c.v / mx);
      return `<td class="c" style="background:${bg};color:${fg}" title="${esc(tip(r, c, m))}">${fmt(c.v)}${c.loss > .04 ? `<i class="ml" style="width:${Math.round(c.loss * 100)}%"></i>` : ''}</td>`;
    }).join('');
    return `<tr class="${each && r.first ? 'sp' : ''}"><td class="n">${each && !r.first ? '' : `${fb}<a data-k="${r.k}">${esc(o.name)}</a>${o.common && o.common != o.name ? ' <small style="display:inline;color:var(--dim)">' + esc(o.common) + '</small>' : ''}<small>${esc(sm)}</small>`}</td>${each || diff ? `<td class="l">${esc(r.loc)}</td>` : ''}${cells}<td class="b">${r.bm >= 0 ? `<b>${MN[r.bm]}</b> ${fmt(r.max)} h${r.site && !each ? `<br><small>${esc(r.site)}</small>` : ''}` : ''}</td></tr>`;
  }).join('');
  const cnt = Array.from({ length: 12 }, (_, m) => rows.filter(r => r.first && r.best[m].v >= Math.max(O.min, +O.sh)).length);
  const foot = `<tr><td class="n">Objects with ${fmt(Math.max(O.min, +O.sh))} h or more</td>${each || diff ? '<td></td>' : ''}${cnt.map(c => `<td>${c}</td>`).join('')}<td></td></tr>`;
  const info = `${new Set(rows.map(r => r.k)).size} of ${R.list.length} objects${R.list.length > rows.length && !each ? '' : ''} · ${R.year} · ${R.locs.length} site${R.locs.length > 1 ? 's' : ''} · ${aware ? 'Moon-aware' : 'Moon ignored'} · best night of each month${R.step > 1 ? ` (every ${R.step}rd night sampled)` : ''} · made in ${R.secs.toFixed(1)} s`;
  const grad = [...Array(7)].map((_, i) => heat(i / 6)[0]).join(',');
  const legend = diff ? `<div class="lg"><span><i class="sw" style="background:rgb(59,130,246)"></i>more hours at the first site</span><span><i class="sw" style="background:rgb(245,158,11)"></i>more hours at the second site</span><span>cells show hours of difference</span></div>`
    : `<div class="lg"><span>0 h <i class="gr" style="display:inline-block;background:linear-gradient(90deg,${grad});vertical-align:-.1rem"></i> ${fmt(mx)} h</span><span>${aware ? `<i class="sw" style="background:repeating-linear-gradient(135deg,#2c2548 0 4px,#171326 4px 8px)"></i>up, but the Moon spoils every night` : ''}</span><span>${aware ? `<i class="sw" style="background:#c3b1ff;height:.25rem"></i>the purple bar is the share of the month&rsquo;s nights the Moon spoils` : ''}</span><span>&ndash; under ${O.min} h</span><span>&#9679; new Moon, &#9675; full Moon (day of the month)</span></div>`;
  out.innerHTML = `<div class="msg">${esc(info)}</div>${rows.length ? `<div class="rw"><table class="rt"><thead>${head}</thead><tbody>${body}</tbody><tfoot>${foot}</tfoot></table></div>${legend}` : '<div class="empty">No object reaches the minimum hours. Lower the minimum or loosen the filters.</div>'}`;
  $$('#rp-out th.mh').forEach(th => th.onclick = () => { sortMonth = sortMonth == +th.dataset.m ? -1 : +th.dataset.m; paint(); });
  $$('#rp-out td.n a').forEach(a => a.onclick = () => api.pick(R.list[+a.dataset.k]));
}

function calData() {   // for each site and month, the top targets by best-night hours
  const top = Math.max(1, Math.min(30, +O.top || 5)), out = R.locs.map(() => Array.from({ length: 12 }, () => []));
  R.locs.forEach((l, li) => {
    const per = [];
    R.list.forEach((o, k) => { const cs = R.data[k][l.id]; if (!cs) return; const cells = Array.from({ length: 12 }, (_, m) => cell(o, cs, m)); const vals = cells.map(c => c.v), mx = Math.max(...vals); if (mx < O.min) return; per.push({ o, k, cells, bm: vals.indexOf(mx) }); });
    const rank = m => per.filter(x => x.cells[m].v >= O.min).sort((a, b) => b.cells[m].v - a.cells[m].v || b.cells[m].g - a.cells[m].g || a.k - b.k);
    const used = new Set(), item = (x, m) => ({ o: x.o, k: x.k, c: x.cells[m], alt: x.bm == m ? -1 : x.bm });
    for (let m = 0; m < 12; m++) {
      if (!O.uniq) { out[li][m] = rank(m).slice(0, top).map(x => item(x, m)); continue; }
      out[li][m] = rank(m).filter(x => x.bm == m).slice(0, top).map(x => { used.add(x.k); return item(x, m); });   // first the targets whose best month this is
    }
    if (O.uniq) for (let m = 0; m < 12; m++) {   // then fill empty places with the next best target not listed anywhere yet
      for (const x of rank(m)) { if (out[li][m].length >= top) break; if (used.has(x.k)) continue; used.add(x.k); out[li][m].push(item(x, m)); }
      out[li][m].sort((a, b) => b.c.v - a.c.v);
    }
  });
  return out;
}
function paintCal(out) {
  const api = P(), MN = api.MONTHS, data = calData(), aware = O.moon == 'aware';
  const head = `<tr><th>Month</th>${R.locs.map(l => `<th>${esc(l.name)}</th>`).join('')}</tr>`;
  const body = MN.map((mn, m) => { const md = R.moonDates[m];
    return `<tr><td class="mo">${mn}<small>&#9679;${md[0] || ''} &#9675;${md[1] || ''}</small></td>${R.locs.map((l, li) => { const it = data[li][m];
      return `<td>${it.length ? it.map(x => { const [bg] = heat(x.c.v / 12); return `<div class="it${x.alt >= 0 ? ' al' : ''}" data-k="${x.k}" title="${esc(tip({ o: x.o }, { ...x.c, site: l.name }, m))}"><i class="sw" style="background:${bg}"></i><span class="nm">${esc(x.o.name)}${x.alt >= 0 ? ` <small class="alt">best in ${MN[x.alt]}</small>` : ''}</span>${aware && x.c.loss > .04 ? '<span class="mm"></span>' : ''}<b>${fmt(x.c.v)} h</b></div>`; }).join('') : '<span class="none">' + (O.uniq ? 'every target that reaches ' + fmt(O.min) + ' h this month is already listed in another month' : 'nothing reaches ' + fmt(O.min) + ' h') + '</span>'}</td>`; }).join('')}</tr>`; }).join('');
  const info = `${R.list.length} objects · ${R.year} · ${R.locs.length} site${R.locs.length > 1 ? 's' : ''} · top ${Math.max(1, Math.min(30, +O.top || 5))} by best-night hours${O.uniq ? ', each target listed once (in its best month, or the next free month)' : ''} · ${aware ? 'Moon-aware' : 'Moon ignored'}`;
  out.innerHTML = `<div class="msg">${esc(info)}</div><div class="rw"><table class="cal"><thead>${head}</thead><tbody>${body}</tbody></table></div><div class="lg"><span>colour square: hours on the best night (same scale as the heat map)</span>${aware ? '<span><i class="mm" style="display:inline-block;width:.5rem;height:.5rem;border-radius:50%;background:#c3b1ff"></i> the Moon spoils more than a few of that month&rsquo;s nights</span>' : ''}<span>&#9679; new Moon, &#9675; full Moon (day of the month)</span></div>`;
  $$('#rp-out .it').forEach(a => a.onclick = () => api.pick(R.list[+a.dataset.k]));
}

// ----- CSV
function csv(rows) { return rows.map(r => r.map(v => { const s = String(v ?? ''); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(',')).join('\r\n') + '\r\n'; }
function download(name, text) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + text], { type: 'text/csv' })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); }
function exportCsv(kind) {
  if (kind == 'cal') { if (!R) return P().note('Generate the report first.'); const d = calData(), rows = [['month', 'site', 'rank', 'object', 'common_name', 'best_night_hours', 'moon_spoils_percent_of_nights', 'best_month_if_different']]; R.locs.forEach((l, li) => d[li].forEach((its, m) => its.forEach((x, i) => rows.push([P().MONTHS[m], l.name, i + 1, x.o.name, x.o.common || '', x.c.v.toFixed(1), Math.round(x.c.loss * 100), x.alt >= 0 ? P().MONTHS[x.alt] : ''])))); return download(`planner-report-calendar-${R.year}.csv`, csv(rows)); }
  if (!R) return P().note('Generate the report first.'); const api = P(), MN = api.MONTHS, frame = api.fovSel(), aware = O.moon == 'aware';
  const info = o => [o.name, o.common || '', api.TYPES[o.type] || o.type, o.maj ? +o.maj.toFixed(1) : '', frame && o.maj ? Math.round(o.maj / (Math.min(frame.w, frame.h) * 60) * 100) : '', api.kindOf(o).toUpperCase(), o.shots.length ? 'yes' : 'no'];
  const I = ['object', 'common_name', 'type', 'size_arcmin', 'percent_of_frame', 'imaging_kind', 'photographed'];
  const rows = [], all = build('each');
  if (kind == 'wide') {
    rows.push([...I, 'site', ...MN.map(m => m + '_best_night_hours'), 'best_month', 'best_hours']);
    for (const r of all) { const v = r.cells.map(c => +c.v.toFixed(2)); rows.push([...info(r.o), r.loc, ...v, r.bm >= 0 ? MN[r.bm] : '', r.bm >= 0 ? +r.max.toFixed(2) : '']); }
  } else {
    rows.push([...I, 'site', 'month', 'best_night_hours', 'best_night_hours_ignoring_moon', 'moon_spoils_percent_of_nights', 'moon_rating_on_best_night', 'best_night_date']);
    for (const r of all) r.cells.forEach((c, m) => { const rt = !aware ? '' : c.g <= 0 ? '' : c.mg == 99 ? 'moon down' : c.mg < 0 ? 'poor' : c.mg < 15 ? 'fair' : 'good'; rows.push([...info(r.o), r.loc, MN[m], +c.v.toFixed(2), +c.g.toFixed(2), Math.round(c.loss * 100), rt, c.d ? `${R.year}-${String(m + 1).padStart(2, '0')}-${String(c.d).padStart(2, '0')}` : '']); });
  }
  download(`planner-report-${kind == 'wide' ? 'by-object' : 'by-month'}-${R.year}.csv`, csv(rows));
}

// ----- the panel
function markStale() { if (R && !busy) { staleOn = true; refreshNote(); } }
function refreshNote() {
  const list = pool(), locs = chosenLocs(), n = list.length, over = n > MAXROWS, s = est(list, locs.length);
  $('#rp-est').innerHTML = `${n} object${n == 1 ? '' : 's'} × ${locs.length} site${locs.length == 1 ? '' : 's'}` + (over ? ` <span class="stale">(over ${MAXROWS}: narrow the filters)</span>` : n ? `, about ${s < 1.5 ? 'a second' : Math.round(s) + ' seconds'}` : '');
  $('#rp-stale').textContent = staleOn ? 'The filters or settings changed since this report was made. Press Generate report to update it.' : '';
}
function render() {
  const api = P(); if (!built) {
    built = true; const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    $('#pl-rep').innerHTML = `<div class="rh"><div style="display:flex;gap:.6rem;align-items:center;flex-wrap:wrap"><h2>Report: usable hours on the best night of each month</h2><button class="b" id="rp-fb" style="display:none">Filters</button></div>
<p class="msg" style="margin:0">Pick the objects with the filters on the left, choose the sites and options here, and press Generate report. Hours follow your capture window, altitude limits, horizons and the &ldquo;Dark means&rdquo; setting at the top. The year is the one in &ldquo;Night of&rdquo;.</p>
<div><div class="msg" style="margin:0 0 .2rem">Sites</div><div class="chips" id="rp-locs"></div></div>
<div class="ro">
<label>Moon<select id="rp-moon"><option value="aware">Moon-aware</option><option value="ignore">Ignore the Moon</option></select></label>
<label>Moon filter<select id="rp-mf"><option value="auto">Automatic by object type</option><option value="ha">Ha/SII</option><option value="o3">OIII</option><option value="lrgb">LRGB</option></select></label>
<label>Nights counted<select id="rp-nights"><option value="all">All nights</option><option value="half">Moon under 50% lit</option><option value="quarter">Moon under 25% lit</option></select></label>
<label>Minimum hours<input type="number" id="rp-min" min="0" step="0.5"></label>
<label>Year<input type="number" id="rp-year" min="1900" max="2200" step="1" placeholder="Night of"></label>
<label>Season: at least<span style="display:flex;gap:.3rem;align-items:center"><input type="number" id="rp-sm" min="0" max="12"> months of <input type="number" id="rp-sh" min="0" step="0.5"> h</span></label>
<label>Colours<select id="rp-scale"><option value="fixed">Fixed scale, 0 to 12 h</option><option value="stretch">Stretch to the data</option></select></label>
<label>Rows<select id="rp-view"><option value="best">Best of the chosen sites</option><option value="each">One row for each site</option><option value="diff">Compare two sites</option><option value="cal">Calendar: top targets per month</option></select></label>
<label id="rp-ct" style="display:none">Calendar<span style="display:flex;gap:.3rem;align-items:center">top <input type="number" id="rp-top" min="1" max="30"> <label style="display:flex;gap:.25rem;align-items:center" title="List each target only once in the year. A month whose best targets are used elsewhere gets the next best ones, marked with their own best month."><input type="checkbox" id="rp-once"> each target once</label></span></label>
<label id="rp-vs" style="display:none">Compare<span style="display:flex;gap:.3rem"><select id="rp-va"></select><select id="rp-vb"></select></span></label>
<label>Sort by<select id="rp-sort"><option value="season">Best month</option><option value="max">Most hours</option><option value="months">Longest season</option><option value="size">Size</option><option value="name">Name</option></select></label>
</div>
<div class="rbar"><button class="b go" id="rp-go">Generate report</button><span class="msg" id="rp-est" style="margin:0"></span><span style="flex:1"></span><button class="b" id="rp-cw">CSV: one row per object</button><button class="b" id="rp-cl">CSV: one row per month</button><button class="b" id="rp-cc">CSV: calendar</button><button class="b" id="rp-pr">Print or PDF</button></div>
<div class="stale" id="rp-stale"></div><div class="msg" id="rp-prog-t" style="margin:0"></div><div class="prog" id="rp-prog"><i id="rp-bar"></i></div></div><div id="rp-out"></div>`;
    const bind = (id, key, recompute) => { const e = $(id); e.value = O[key]; e.oninput = () => { O[key] = e.type == 'number' ? (e.value === '' ? 0 : +e.value) : e.value; save(); if (recompute) markStale(); else if (R) paint(); refreshNote(); }; };
    bind('#rp-moon', 'moon', false); bind('#rp-top', 'top', false); bind('#rp-year', 'year', true); $('#rp-year').value = O.year || ''; $('#rp-once').checked = !!O.uniq; $('#rp-once').onchange = e => { O.uniq = e.target.checked; save(); if (R) paint(); }; bind('#rp-mf', 'mf', false); bind('#rp-nights', 'nights', true); bind('#rp-min', 'min', false); bind('#rp-sm', 'sm', false); bind('#rp-sh', 'sh', false); bind('#rp-scale', 'scale', false); bind('#rp-sort', 'sort', false);
    $('#rp-sort').addEventListener('input', () => { sortMonth = -1; });
    $('#rp-view').value = O.view; $('#rp-view').oninput = e => { O.view = e.target.value; $('#rp-vs').style.display = O.view == 'diff' ? '' : 'none'; $('#rp-ct').style.display = O.view == 'cal' ? '' : 'none'; save(); if (R) paint(); };
    $('#rp-va').oninput = e => { O.va = e.target.value; save(); if (R) paint(); }; $('#rp-vb').oninput = e => { O.vb = e.target.value; save(); if (R) paint(); };
    $('#rp-go').onclick = generate; $('#rp-cw').onclick = () => exportCsv('wide'); $('#rp-cl').onclick = () => exportCsv('long'); $('#rp-cc').onclick = () => exportCsv('cal'); $('#rp-pr').onclick = () => { if (!R) return api.note('Generate the report first.'); window.print(); };
    $('#rp-fb').onclick = () => $('#pl-fbtn') && $('#pl-fbtn').click();
  }
  $('#rp-fb').style.display = innerWidth < 1100 ? '' : 'none';
  const locs = api.locs(); if (!O.locs) O.locs = locs.map(l => l.id);
  $('#rp-locs').innerHTML = locs.map(l => `<button class="chip" data-id="${l.id}" aria-pressed="${O.locs.includes(l.id)}">${esc(l.name)}</button>`).join('');
  $$('#rp-locs .chip').forEach(b => b.onclick = () => { const on = b.getAttribute('aria-pressed') != 'true'; b.setAttribute('aria-pressed', on); O.locs = $$('#rp-locs .chip').filter(x => x.getAttribute('aria-pressed') == 'true').map(x => x.dataset.id); save(); fillVs(); if (R) markStale(); refreshNote(); });
  fillVs(); $('#rp-vs').style.display = O.view == 'diff' ? '' : 'none'; $('#rp-ct').style.display = O.view == 'cal' ? '' : 'none';
  refreshNote(); paint();
}
function fillVs() { const ls = chosenLocs(), opt = v => ls.map(l => `<option value="${l.id}" ${l.id == v ? 'selected' : ''}>${esc(l.name)}</option>`).join(''); $('#rp-va').innerHTML = opt(O.va || ls[0]?.id); $('#rp-vb').innerHTML = opt(O.vb || ls[1]?.id || ls[0]?.id); if (!ls.some(l => l.id == O.va)) O.va = ls[0]?.id || ''; if (!ls.some(l => l.id == O.vb)) O.vb = ls[1]?.id || ls[0]?.id || ''; }
window.PlannerReport = { render, stale() { if (built) { markStale(); refreshNote(); } } };
})();
