/* Skyline trace: trace the top of your trees and buildings with a phone or iPad camera.
   The camera shows the view, a crosshair marks where the camera points, and the motion sensors give its compass direction
   and height. While tracing is on, the height under the crosshair is stored for every compass degree you sweep across.
   Opened from the location editor in the Planner tab. Nothing is recorded or sent anywhere; only the horizon numbers are kept. */
(() => {
'use strict';
const D = Math.PI / 180, $ = (s, r = document) => r.querySelector(s);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), wrap = a => ((a % 360) + 360) % 360, wrap180 = a => ((a + 540) % 360) - 180;

// Where the back camera points, from the three angles the phone reports. Compass direction in degrees (arbitrary zero on iPhone until calibrated) and height above the horizon.
function pointing(alpha, beta, gamma) {
  const a = (alpha || 0) * D, b = (beta || 0) * D, g = (gamma || 0) * D;
  const x = -Math.cos(a) * Math.sin(g) - Math.sin(a) * Math.sin(b) * Math.cos(g), y = -Math.sin(a) * Math.sin(g) + Math.cos(a) * Math.sin(b) * Math.cos(g), z = -Math.cos(b) * Math.cos(g);
  return [wrap(Math.atan2(x, y) / D), Math.asin(clamp(z, -1, 1)) / D];
}

// Magnetic declination (angle from true north to magnetic north, east positive) from the World Magnetic Model 2025 (NOAA and the British Geological Survey), valid 2025 to 2030.
function declination(m, lat, lon, ms) {
  const a = 6378.137, f = 1 / 298.257223563, e2 = f * (2 - f), re = 6371.2, ph = lat * D, la = lon * D, sp = Math.sin(ph), cp = Math.cos(ph), N = a / Math.sqrt(1 - e2 * sp * sp);
  const p = N * cp, z = N * (1 - e2) * sp, r = Math.hypot(p, z), phc = Math.asin(z / r), th = Math.PI / 2 - phc, ct = Math.cos(th), st = Math.sin(th);
  const y0 = new Date(ms).getUTCFullYear(), dy = y0 + (ms - Date.UTC(y0, 0, 1)) / (Date.UTC(y0 + 1, 0, 1) - Date.UTC(y0, 0, 1)) - m.epoch, n = m.n;
  const P = [], dP = []; for (let i = 0; i <= n; i++) { P.push(new Array(n + 1).fill(0)); dP.push(new Array(n + 1).fill(0)); }
  P[0][0] = 1;
  for (let i = 1; i <= n; i++) for (let j = 0; j <= i; j++) {
    if (i == j) { const k = i == 1 ? 1 : Math.sqrt((2 * i - 1) / (2 * i)); P[i][i] = k * st * P[i - 1][i - 1]; dP[i][i] = k * (ct * P[i - 1][i - 1] + st * dP[i - 1][i - 1]); }
    else { const c = Math.sqrt(i * i - j * j), q = i - 2 >= j ? Math.sqrt((i - 1) * (i - 1) - j * j) : 0; P[i][j] = ((2 * i - 1) * ct * P[i - 1][j] - q * (i - 2 >= j ? P[i - 2][j] : 0)) / c; dP[i][j] = ((2 * i - 1) * (ct * dP[i - 1][j] - st * P[i - 1][j]) - q * (i - 2 >= j ? dP[i - 2][j] : 0)) / c; }
  }
  let Br = 0, Bt = 0, Bp = 0;
  for (let i = 1; i <= n; i++) { const rr = Math.pow(re / r, i + 2); for (let j = 0; j <= i; j++) { const k = i * (i + 1) / 2 + j, g = m.g[k] + dy * m.dg[k], h = m.h[k] + dy * m.dh[k], cm = Math.cos(j * la), sm = Math.sin(j * la);
    Br += rr * (i + 1) * (g * cm + h * sm) * P[i][j]; Bt -= rr * (g * cm + h * sm) * dP[i][j]; Bp -= rr * j * (-g * sm + h * cm) * P[i][j] / st; } }
  const psi = ph - phc, X = -Bt * Math.cos(psi) - Br * Math.sin(psi), Y = Bp;
  return Math.atan2(Y, X) / D;
}

const CSS = `
#tr{position:fixed;inset:0;z-index:30;background:#000;color:#fff;font:15px/1.4 system-ui,-apple-system,sans-serif;touch-action:none;-webkit-user-select:none;user-select:none}
#tr video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;background:#000}
#tr .cross{position:absolute;left:50%;top:50%;width:84px;height:84px;margin:-42px 0 0 -42px;pointer-events:none}
#tr .hud{position:absolute;left:0;right:0;top:0;padding:max(.6rem,env(safe-area-inset-top)) .8rem .5rem;background:linear-gradient(#000b,#0000);text-shadow:0 1px 3px #000}
#tr .hud b{font-size:1.5rem;font-weight:600;display:block}#tr .hud span{font-size:.85rem;opacity:.9}
#tr .low{position:absolute;left:0;right:0;bottom:0;padding:.5rem .7rem max(.7rem,env(safe-area-inset-bottom));background:linear-gradient(#0000,#000d)}
#tr canvas{display:block;width:100%;height:64px;margin-bottom:.5rem;border:1px solid #fff4;border-radius:4px;background:#0007}
#tr .bt{display:flex;gap:.45rem;flex-wrap:wrap}
#tr button{flex:1 1 auto;min-height:2.9rem;padding:.4rem .8rem;border:1px solid #fff6;border-radius:8px;background:#1b2440cc;color:#fff;font:inherit;font-weight:600}
#tr button:disabled{opacity:.4}#tr button.go{background:#c0392bdd;border-color:#ff8a7a}#tr button.on{background:#d62d20;border-color:#fff}
#tr button.dn{background:#1e7b45dd;border-color:#8fd19e}
#tr .intro{position:absolute;inset:0;background:#05070dee;padding:max(1.2rem,env(safe-area-inset-top)) 1.2rem 1.2rem;overflow:auto}
#tr .intro h2{font:italic 1.5rem Georgia,serif;margin:.2rem 0 .6rem}#tr .intro ol{padding-left:1.2rem;margin:.4rem 0 1rem}#tr .intro li{margin:.35rem 0}
#tr .msg{font-size:.85rem;opacity:.9;margin:.2rem 0 .4rem;min-height:1.2em}
#tr .warn{color:#ffb4a8}`;

function open(opt) {
  if (document.getElementById('tr')) return;
  const L = { lat: opt.lat, lon: opt.lon }, api = window.Planner._api, hz = (opt.horizon || new Array(360).fill(0)).slice();
  if (!document.getElementById('tr-css')) { const s = document.createElement('style'); s.id = 'tr-css'; s.textContent = CSS; document.head.appendChild(s); }
  const el = document.createElement('div'); el.id = 'tr';
  el.innerHTML = `<video playsinline muted autoplay></video>
<svg class="cross" viewBox="0 0 84 84"><circle cx="42" cy="42" r="6" fill="none" stroke="#ff3b30" stroke-width="2"/><path d="M42 4v26M42 54v26M4 42h26M54 42h26" stroke="#ff3b30" stroke-width="2" stroke-linecap="round"/></svg>
<div class="hud"><b id="tr-read">Starting...</b><span id="tr-cal"></span></div>
<div class="low"><div class="msg" id="tr-msg"></div><canvas id="tr-strip"></canvas>
<div class="bt"><button id="tr-sun">Calibrate on the Sun</button><button id="tr-pol">On Polaris</button></div>
<div class="bt" style="margin-top:.45rem"><button id="tr-go" class="go">Start tracing</button><button id="tr-undo">Undo last sweep</button><button id="tr-done" class="dn">Done</button><button id="tr-x">Cancel</button></div></div>
<div class="intro" id="tr-intro"><h2>Trace your skyline</h2>
<p>Hold the phone or iPad up like you are taking a photo. The red crosshair marks where the camera points. You will sweep it along the top of your trees and buildings, all the way round.</p>
<ol><li>Stand where your telescope goes.</li><li>Press <b>Start camera and sensors</b> and allow camera and motion access.</li>
<li>In daylight, point the crosshair at the <b>Sun</b> and press <b>Calibrate on the Sun</b>. This sets the true compass direction. The picture will glare white, which is fine; never look at the Sun with your own eyes. At night, use Polaris.</li>
<li>Press <b>Start tracing</b> and slowly turn on the spot, keeping the crosshair right on the top edge of whatever blocks the sky. Where nothing blocks, keep it on the horizon.</li>
<li>Press <b>Stop</b>, then <b>Done</b>. You can fix anything afterwards on the drawing in the editor.</li></ol>
<div class="bt"><button id="tr-start" class="go">Start camera and sensors</button><button id="tr-cancel">Cancel</button></div><div class="msg warn" id="tr-err"></div></div>`;
  document.body.appendChild(el);
  const $$ = s => $(s, el), video = $$('video'), read = $$('#tr-read'), calEl = $$('#tr-cal'), msg = $$('#tr-msg'), strip = $$('#tr-strip');
  let stream = null, wake = null, raw = null, offAz = 0, offAlt = 0, calState = 'none', initN = 0, initS = 0, initC = 0, tracing = false, magOff = 0, decl = 0, declSrc = '', maxDrift = 0, compassErr = null, stroke = null, undo = [], touched = new Map(), last = null, dirty = true, running = true;

  const view = () => raw ? [wrap(raw[0] + offAz), raw[1] + offAlt] : null;
  let useAbs = false;
  function onOri(e) {
    if (e.alpha == null && e.beta == null) return;
    if (e.type == 'deviceorientationabsolute') useAbs = true; else if (useAbs) return;   // Android sends both; the absolute one is already referenced to north
    raw = pointing(e.alpha, e.beta, e.gamma);
    if (e.absolute || e.type == 'deviceorientationabsolute') { if (calState == 'none') { magOff = 0; calState = 'compass'; applyCompass(); } }
    else if (typeof e.webkitCompassHeading == 'number' && calState == 'none') {   // iPhone and iPad: a first guess from the magnetic compass, until the Sun or Polaris fixes it
      const d = (e.webkitCompassHeading - raw[0]) * D; initS += Math.sin(d); initC += Math.cos(d);
      if (++initN >= 15) { magOff = Math.atan2(initS, initC) / D; calState = 'compass'; applyCompass(); paintCal(); }
    }
    const v = view(); if (!v) return;
    if (tracing) sample(v);
    dirty = true;
  }
  function applyCompass() { if (calState == 'compass') offAz = wrap(magOff + decl); }   // the compass points to magnetic north; adding the declination gives true north
  async function initDecl() {
    let lat = L.lat, lon = L.lon, src = 'your saved location';
    try { const p = await new Promise((ok, no) => navigator.geolocation ? navigator.geolocation.getCurrentPosition(ok, no, { timeout: 4000, maximumAge: 6e5 }) : no()); lat = p.coords.latitude; lon = p.coords.longitude; src = 'GPS'; } catch { }
    try { const m = await (await fetch('data/wmm.json?v=' + (typeof V !== 'undefined' ? V : ''))).json(); decl = declination(m, lat, lon, Date.now()); declSrc = src; } catch { }
    applyCompass(); paintCal();
  }
  function sample(v) {
    const b = Math.floor(v[0]) % 360, alt = clamp(v[1], 0, 90);
    if (last && last.b != b) {   // fill the degrees skipped by a fast sweep
      let d = wrap180(b - last.b); if (Math.abs(d) <= 40) for (let k = 1; k < Math.abs(d); k++) { const bb = (last.b + Math.sign(d) * k + 360) % 360, a = last.alt + (alt - last.alt) * k / Math.abs(d); put(bb, a); }
    }
    put(b, alt); last = { b, alt };
  }
  function put(b, alt) { const old = stroke.get(b); stroke.set(b, old == null ? alt : Math.max(old, alt)); }
  function paintCal() {
    calEl.textContent = calState == 'sun' ? 'Compass set on the Sun' : calState == 'polaris' ? 'Compass set on Polaris' : calState == 'compass' ? 'Using the magnetic compass' + (declSrc ? ` corrected by ${Math.abs(decl).toFixed(1)}° ${decl < 0 ? 'west' : 'east'} (${declSrc}), which can still be a few degrees off: calibrate on the Sun or Polaris` : ', not yet corrected for magnetic north: calibrate on the Sun or Polaris') : 'Waiting for the compass...';
    calEl.style.color = calState == 'sun' || calState == 'polaris' ? '#8fd19e' : '#ffb4a8';
  }
  function drawStrip() {
    if (!dirty || !running) return requestAnimationFrame(drawStrip); dirty = false;
    const r = devicePixelRatio || 1, w = strip.clientWidth, h = strip.clientHeight; if (strip.width != w * r) { strip.width = w * r; strip.height = h * r; }
    const x = strip.getContext('2d'); x.setTransform(r, 0, 0, r, 0, 0); x.clearRect(0, 0, w, h);
    const ym = Math.max(30, Math.ceil(Math.max(...hz, ...(stroke ? stroke.values() : []), 1) / 10) * 10 + 10), X = a => a / 360 * w, Y = v => h - 12 - (h - 16) * v / ym;
    x.font = '10px system-ui'; x.fillStyle = '#fffa'; x.textAlign = 'center'; [['N', 0], ['E', 90], ['S', 180], ['W', 270]].forEach(([n, a]) => { x.fillText(n, clamp(X(a), 6, w - 6), h - 2); x.strokeStyle = '#fff3'; x.beginPath(); x.moveTo(X(a), 0); x.lineTo(X(a), h - 12); x.stroke(); });
    x.beginPath(); x.moveTo(0, h - 12); for (let a = 0; a < 360; a++) x.lineTo(X(a + .5), Y(stroke && stroke.has(a) ? stroke.get(a) : hz[a])); x.lineTo(w, h - 12); x.closePath(); x.fillStyle = '#9aa6c4aa'; x.fill();
    x.fillStyle = '#4cd37baa'; for (const b of touched.keys()) x.fillRect(X(b), h - 12 - 3, Math.max(1, w / 360), 3);
    const v = view(); if (v) { x.strokeStyle = '#ff3b30'; x.lineWidth = 2; x.beginPath(); x.moveTo(X(v[0]), 0); x.lineTo(X(v[0]), h - 12); x.stroke(); x.lineWidth = 1; read.textContent = `${Math.round(v[0])}°  ·  height ${v[1].toFixed(1)}°`; }
    requestAnimationFrame(drawStrip);
  }

  // Calibration against something whose true direction is known.
  function target(kind) {
    const now = Date.now(), lst = api.lstDeg(now, L.lon);
    if (kind == 'sun') { const [ra, dec] = api.sunEq(now); return api.altAz(ra, dec, lst, L.lat); }
    const [ra, dec] = api.precessPoint(37.9529, 89.2641, now); return api.altAz(ra, dec, lst, L.lat);
  }
  function calibrate(kind) {
    if (!raw) return say('No sensor readings yet. Move the phone a little.', true);
    const [alt, az] = target(kind);
    if (alt < 0 || (kind == 'pol' && L.lat < 0)) return say(kind == 'sun' ? 'The Sun is below the horizon now. Use Polaris at night.' : 'Polaris is not visible from here.', true);
    const prevAz = offAz, dAz = wrap180(az - raw[0] - offAz), dAlt = alt - (raw[1] + offAlt);
    const had = calState == 'sun' || calState == 'polaris'; if (had) maxDrift = Math.max(maxDrift, Math.abs(dAz)); else if (compassErr == null) compassErr = Math.abs(dAz);
    offAz = wrap(az - raw[0]); offAlt = Math.abs(alt - raw[1]) < 6 ? alt - raw[1] : 0; calState = kind == 'sun' ? 'sun' : 'polaris'; paintCal();
    say(`${kind == 'sun' ? 'Sun' : 'Polaris'} is at ${Math.round(az)}°, height ${alt.toFixed(1)}°.` + (had ? ` The direction had drifted by ${Math.abs(dAz).toFixed(1)}° since the last calibration.` : ` The compass was ${Math.abs(dAz).toFixed(0)}° off.`) + (Math.abs(alt - raw[1]) >= 6 ? ' The height did not match, so only the direction was corrected: was the crosshair on it?' : ''));
  }
  function say(t, bad) { msg.textContent = t; msg.className = 'msg' + (bad ? ' warn' : ''); }
  function toggle() {
    if (!tracing) { if (calState != 'sun' && calState != 'polaris') say('Tip: you have not calibrated on the Sun or Polaris, so directions may be off.', true); tracing = true; stroke = new Map(); last = null; $$('#tr-go').textContent = 'Stop'; $$('#tr-go').classList.add('on'); if (view()) sample(view()); }
    else { tracing = false; $$('#tr-go').textContent = 'Start tracing'; $$('#tr-go').classList.remove('on'); commit(); }
    dirty = true;
  }
  function commit() {
    if (!stroke || !stroke.size) { stroke = null; return; }
    const prev = new Map(); for (const [b, v] of stroke) { prev.set(b, hz[b]); hz[b] = Math.round(v * 2) / 2; touched.set(b, (touched.get(b) || 0) + 1); } undo.push(prev); stroke = null;
    say(`${touched.size} of 360 directions traced.` + (touched.size < 360 ? ' Keep going where the green marks under the picture are missing.' : ' All the way round.'));
  }
  function done() {
    if (tracing) toggle();
    const out = hz.slice(), have = i => touched.has((i + 360) % 360);   // fill small gaps between traced directions
    for (let i = 0; i < 360; i++) if (!have(i) && touched.size) { let l = 1, r = 1; while (l <= 4 && !have(i - l)) l++; while (r <= 4 && !have(i + r)) r++; if (l <= 4 && r <= 4) { const a = out[(i - l + 360) % 360], b = out[(i + r) % 360]; out[i] = Math.round((a + (b - a) * l / (l + r)) * 2) / 2; } }
    const n = touched.size, h = []; for (let i = 0; i < 360; i++) h.push(touched.has(i) ? hz[i] : null); close(); opt.onDone && opt.onDone(out, n, { cal: calState, drift: Math.round(maxDrift * 10) / 10, compassErr: compassErr == null ? null : Math.round(compassErr * 10) / 10, decl: declSrc ? Math.round(decl * 10) / 10 : null, h });
  }
  function close() { running = false; removeEventListener('deviceorientation', onOri); removeEventListener('deviceorientationabsolute', onOri); try { stream && stream.getTracks().forEach(t => t.stop()); } catch { } try { wake && wake.release(); } catch { } el.remove(); }

  $$('#tr-start').onclick = async () => {
    const err = $$('#tr-err'); err.textContent = '';
    try {
      if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission == 'function') { const p = await DeviceOrientationEvent.requestPermission(); if (p != 'granted') throw new Error('Motion and orientation access was not allowed. On iPhone or iPad: Settings, Safari, Motion & Orientation Access (older iOS), or reload the page and allow it when asked.'); }
      if (!window.isSecureContext) throw new Error('The camera and sensors only work on a secure (https) page.');
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } }, audio: false });
      video.srcObject = stream; await video.play().catch(() => { });
    } catch (e) { err.textContent = (e && e.message) || 'Could not start the camera or sensors.'; if (!stream) return; }
    initDecl(); addEventListener('deviceorientation', onOri); addEventListener('deviceorientationabsolute', onOri, true);
    try { wake = await navigator.wakeLock.request('screen'); } catch { }
    $$('#tr-intro').remove(); paintCal(); say('Point the crosshair at the Sun (or Polaris at night) and calibrate first.'); requestAnimationFrame(drawStrip);
  };
  $$('#tr-cancel').onclick = $$('#tr-x').onclick = () => close();
  $$('#tr-sun').onclick = () => calibrate('sun'); $$('#tr-pol').onclick = () => calibrate('pol'); $$('#tr-go').onclick = toggle; $$('#tr-done').onclick = done;
  $$('#tr-undo').onclick = () => { if (tracing) return say('Stop tracing first.', true); const p = undo.pop(); if (!p) return say('Nothing to undo.'); for (const [b, v] of p) { hz[b] = v; const c = (touched.get(b) || 1) - 1; c ? touched.set(b, c) : touched.delete(b); } say('Last sweep removed.'); dirty = true; };
  window.__traceTest = { get state() { return { offAz, offAlt, calState, touched: touched.size, hz: hz.slice(), tracing, raw, initN, useAbs, decl, declSrc, magOff }; } };
}
window.Trace = { open, _pointing: pointing };
})();
