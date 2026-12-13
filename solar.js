/* Moon and planets tab of the Planner: tonight, the coming weeks, and a visibility calculator, all against YOUR horizon.
   The astronomy below (positions, phase, magnitude, size) is the compact analytic model from the earlier moon planner. */
(() => {
'use strict';
const rad = Math.PI/180;
const dayMs = 864e5, J1970 = 2440588, J2000 = 2451545;
const toJulian = d => d.valueOf()/dayMs - 0.5 + J1970;
const toDays = d => toJulian(d) - J2000;
const e = rad*23.4397;
const raFn = (l,b) => Math.atan2(Math.sin(l)*Math.cos(e)-Math.tan(b)*Math.sin(e), Math.cos(l));
const decFn = (l,b) => Math.asin(Math.sin(b)*Math.cos(e)+Math.cos(b)*Math.sin(e)*Math.sin(l));
const azFn = (H,phi,d) => (Math.atan2(Math.sin(H), Math.cos(H)*Math.sin(phi)-Math.tan(d)*Math.cos(phi))/rad+180);
const altFn = (H,phi,d) => Math.asin(Math.sin(phi)*Math.sin(d)+Math.cos(phi)*Math.cos(d)*Math.cos(H))/rad;
const sidereal = (d,lw) => rad*(280.16+360.9856235*d)-lw;

function sunCoords(d){
  const M = rad*(357.5291+0.98560028*d);
  const C = rad*(1.9148*Math.sin(M)+0.02*Math.sin(2*M)+0.0003*Math.sin(3*M));
  const L = M+C+rad*102.9372+Math.PI;
  return {dec:decFn(L,0), ra:raFn(L,0)};
}
function moonCoords(d){
  const L = rad*(218.316+13.176396*d);
  const M = rad*(134.963+13.064993*d);
  const F = rad*(93.272+13.229350*d);
  const l = L+rad*6.289*Math.sin(M);
  const b = rad*5.128*Math.sin(F);
  const dist = 385001-20905*Math.cos(M);
  return {ra:raFn(l,b), dec:decFn(l,b), dist, l, b, F};
}
function bodyPos(coordFn, date, lat, lng){
  const d = toDays(date), lw = rad*(-lng), phi = rad*lat;
  const c = coordFn(d);
  const H = sidereal(d,lw)-c.ra;
  return {altitude: altFn(H,phi,c.dec), azimuth: azFn(H,phi,c.dec), c};
}
const moonPos = (date,lat,lng) => bodyPos(moonCoords,date,lat,lng);
const sunPos = (date,lat,lng) => bodyPos(sunCoords,date,lat,lng);

function illumination(date){
  const d = toDays(date), s = sunCoords(d), m = moonCoords(d), sdist = 149598000;
  const phi = Math.acos(Math.sin(s.dec)*Math.sin(m.dec)+Math.cos(s.dec)*Math.cos(m.dec)*Math.cos(s.ra-m.ra));
  const inc = Math.atan2(sdist*Math.sin(phi), m.dist-sdist*Math.cos(phi));
  const angle = Math.atan2(Math.cos(s.dec)*Math.sin(s.ra-m.ra), Math.sin(s.dec)*Math.cos(m.dec)-Math.cos(s.dec)*Math.sin(m.dec)*Math.cos(s.ra-m.ra));
  return {fraction:(1+Math.cos(inc))/2, phase:0.5+0.5*inc*(angle<0?-1:1)/Math.PI, dist:m.dist, incDeg:inc/rad};
}
function libration(date){
  const d = toDays(date), T = d/36525, c = moonCoords(d);
  const Omega = rad*(125.0445-1934.1363*T), I = rad*1.54242;
  const W = c.l-Omega;
  const A = Math.atan2(Math.sin(W)*Math.cos(c.b)*Math.cos(I)-Math.sin(c.b)*Math.sin(I), Math.cos(W)*Math.cos(c.b));
  let lon = (A-c.F)/rad;
  while(lon>180) lon-=360; while(lon<-180) lon+=360;
  const lat = Math.asin(-Math.sin(W)*Math.cos(c.b)*Math.sin(I)-Math.sin(c.b)*Math.cos(I))/rad;
  return {lon, lat};
}
// ===================== planets =====================
// Keplerian elements (JPL/Standish Table 1, valid 1800-2050 AD): [a0,adot,e0,edot,I0,Idot,L0,Ldot,peri0,peridot,node0,nodedot]
const ELEM = {
  mercury:[0.38709927,0.00000037, 0.20563593,0.00001906, 7.00497902,-0.00594749, 252.25032350,149472.67411175, 77.45779628,0.16047689, 48.33076593,-0.12534081],
  venus:  [0.72333566,0.00000390, 0.00677672,-0.00004107, 3.39467605,-0.00078890, 181.97909950,58517.81538729, 131.60246718,0.00268329, 76.67984255,-0.27769418],
  earth:  [1.00000261,0.00000562, 0.01671123,-0.00004392,-0.00001531,-0.01294668, 100.46457166,35999.37244981, 102.93768193,0.32327364, 0.0,0.0],
  mars:   [1.52371034,0.00001847, 0.09339410,0.00007882, 1.84969142,-0.00813131, -4.55343205,19140.30268499, -23.94362959,0.44441088, 49.55953891,-0.29257343],
  jupiter:[5.20288700,-0.00011607, 0.04838624,-0.00013253, 1.30439695,-0.00183714, 34.39644051,3034.74612775, 14.72847983,0.21252668, 100.47390909,0.20469106],
  saturn: [9.53667594,-0.00125060, 0.05386179,-0.00050991, 2.48599187,0.00193609, 49.95424423,1222.49362201, 92.59887831,-0.41897216, 113.66242448,-0.28867794],
  uranus: [19.18916464,-0.00196176, 0.04725744,-0.00004397, 0.77263783,-0.00242939, 313.23810451,428.48202785, 170.95427630,0.40805281, 74.01692503,0.04240589],
  neptune:[30.06992276,0.00026291, 0.00859048,0.00005105, 1.77004347,0.00035372, -55.12002969,218.45945325, 44.96476227,-0.32241464, 131.78422574,-0.00508664],
};
// mean equatorial radii (km), for angular size
const BODY_RADIUS_KM = {moon:1737.4, mercury:2439.7, venus:6051.8, mars:3396.2, jupiter:71492, saturn:60268, uranus:25559, neptune:24764};
// apparent-magnitude formulas (Schlyter/classic Astronomical Almanac form): r=heliocentric AU, delta=geocentric AU, alpha=phase angle deg
const MAG_FN = {
  mercury:(r,d,a)=> -0.36+5*Math.log10(r*d)+0.027*a+2.2e-13*Math.pow(a,6),
  venus:  (r,d,a)=> -4.34+5*Math.log10(r*d)+0.013*a+4.2e-7*Math.pow(a,3),
  mars:   (r,d,a)=> -1.51+5*Math.log10(r*d)+0.016*a,
  jupiter:(r,d,a)=> -9.25+5*Math.log10(r*d)+0.014*a,
  saturn: (r,d,a)=> -9.00+5*Math.log10(r*d)+0.044*a,
  uranus: (r,d,a)=> -7.15+5*Math.log10(r*d)+0.001*a,
  neptune:(r,d,a)=> -6.90+5*Math.log10(r*d)+0.001*a,
};
const BODY_META = {
  moon:{label:'Moon'}, mercury:{label:'Mercury'}, venus:{label:'Venus'}, mars:{label:'Mars'},
  jupiter:{label:'Jupiter'}, saturn:{label:'Saturn'}, uranus:{label:'Uranus'}, neptune:{label:'Neptune'},
};
let currentBody = 'moon';

// heliocentric position (AU, J2000 ecliptic) via Kepler's equation; T = centuries since J2000
function keplerHelio(key,T){
  const e0=ELEM[key];
  const a=e0[0]+e0[1]*T, ecc=e0[2]+e0[3]*T, I=rad*(e0[4]+e0[5]*T);
  const L=e0[6]+e0[7]*T, peri=e0[8]+e0[9]*T, node=e0[10]+e0[11]*T;
  const w=rad*(peri-node), Omega=rad*node;
  let M=((L-peri+180)%360+360)%360-180;
  const es=ecc*180/Math.PI;
  let E=M+es*Math.sin(rad*M);
  for(let i=0;i<15;i++){
    const Er=rad*E;
    const dM=M-(E-es*Math.sin(Er));
    const dE=dM/(1-ecc*Math.cos(Er));
    E+=dE;
    if(Math.abs(dE)<1e-7) break;
  }
  const Er=rad*E;
  const xp=a*(Math.cos(Er)-ecc), yp=a*Math.sqrt(1-ecc*ecc)*Math.sin(Er);
  const cw=Math.cos(w),sw=Math.sin(w),cO=Math.cos(Omega),sO=Math.sin(Omega),ci=Math.cos(I),si=Math.sin(I);
  const x=(cw*cO-sw*sO*ci)*xp + (-sw*cO-cw*sO*ci)*yp;
  const y=(cw*sO+sw*cO*ci)*xp + (-sw*sO+cw*cO*ci)*yp;
  const z=(sw*si)*xp + (cw*si)*yp;
  return {x,y,z,r:Math.sqrt(x*x+y*y+z*z)};
}
// geocentric equatorial coords of a planet: ra/dec (rad), dist = geocentric AU, r = heliocentric AU, alpha = phase angle (deg)
function planetGeo(key,d){
  const T = d/36525;
  const earth = keplerHelio('earth',T), p = keplerHelio(key,T);
  const dx=p.x-earth.x, dy=p.y-earth.y, dz=p.z-earth.z;
  const delta = Math.sqrt(dx*dx+dy*dy+dz*dz);
  const yeq = dy*Math.cos(e) - dz*Math.sin(e);
  const zeq = dy*Math.sin(e) + dz*Math.cos(e);
  const ra = Math.atan2(yeq,dx);
  const dec = Math.asin(Math.max(-1,Math.min(1,zeq/delta)));
  let cosA = (p.r*p.r+delta*delta-earth.r*earth.r)/(2*p.r*delta);
  cosA = Math.max(-1,Math.min(1,cosA));
  const alpha = Math.acos(cosA)/rad;
  return {ra,dec,dist:delta,r:p.r,alpha};
}
// generic position dispatcher — plugs into the existing bodyPos() helper, same shape as moonPos/sunPos
function objPos(t,lat,lng){
  const coordFn = currentBody==='moon' ? moonCoords : (d)=>planetGeo(currentBody,d);
  return bodyPos(coordFn,t,lat,lng);
}
// generic illumination: {fraction, dist} — dist is km for the Moon, AU for planets
function illumFor(body,date){
  if(body==='moon') return illumination(date);
  const g = planetGeo(body, toDays(date));
  return {fraction:(1+Math.cos(rad*g.alpha))/2, dist:g.dist, alpha:g.alpha, r:g.r};
}
function magnitudeFor(body,date){
  if(body==='moon'){
    const illum = illumination(date);
    const R = illum.dist/149597870.7; // km -> AU
    const FV = illum.incDeg;
    return 0.23 + 5*Math.log10(R) + 0.026*FV + 4.0e-9*Math.pow(FV,4);
  }
  const g = planetGeo(body, toDays(date));
  return MAG_FN[body](g.r, g.dist, g.alpha);
}
function angularSizeFor(body,date){
  const d = toDays(date);
  const distAU = body==='moon' ? moonCoords(d).dist/149597870.7 : planetGeo(body,d).dist;
  return 2*BODY_RADIUS_KM[body]*206265/(distAU*149597870.7);
}
function phaseDescriptor(f){
  if(f>=0.97) return 'Full';
  if(f>=0.55) return 'Gibbous';
  if(f>=0.45) return 'Half';
  if(f>=0.03) return 'Crescent';
  return 'New';
}

function phaseName(p){
  const names = ['New Moon','Waxing Crescent','First Quarter','Waxing Gibbous','Full Moon','Waning Gibbous','Last Quarter','Waning Crescent'];
  return names[Math.round(p*8)%8];
}
function compass(az){
  const dirs = ['N','NNE','NE','ENE','E','ESE','SE','SSE','S','SSW','SW','WSW','W','WNW','NW','NNW'];
  return dirs[Math.round(((az%360)+360)%360/22.5)%16];
}
// ---- time zones: every clock time in the app is shown in the *location's* zone (not the device's) ----
const deviceTz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
let TZ = deviceTz;      // zone used for all display + "night" boundaries
let locTz = null;       // zone set explicitly by picking a city / using device location; null = infer from lat/lng
const _dtf = {};
function safeTz(z){ try{ new Intl.DateTimeFormat('en-US',{timeZone:z}); return z; }catch(e){ return deviceTz; } }
function dtf(tz){ return _dtf[tz] || (_dtf[tz] = new Intl.DateTimeFormat('en-US',{timeZone:tz,hourCycle:'h23',year:'numeric',month:'numeric',day:'numeric',hour:'numeric',minute:'numeric',second:'numeric',weekday:'short'})); }
function zonedParts(date, tz=TZ){
  const o={}; for(const p of dtf(tz).formatToParts(date)) o[p.type]=p.value;
  return {y:+o.year,m:+o.month,d:+o.day,h:(+o.hour)%24,mi:+o.minute,s:+o.second,wd:['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].indexOf(o.weekday)};
}
function tzOffsetMs(ms, tz){ const p=zonedParts(new Date(ms),tz); return Date.UTC(p.y,p.m-1,p.d,p.h,p.mi,p.s) - Math.floor(ms/1000)*1000; }
// the instant at which the wall clock in TZ reads y-m-d h:mi (day overflow is normalised, so d+1 etc. is fine)
function wallToDate(y,m,d,hh,mi,tz=TZ){
  const guess = Date.UTC(y,m-1,d,hh,mi), off = tzOffsetMs(guess,tz);
  let t = guess-off; const off2 = tzOffsetMs(t,tz); if(off2!==off) t = guess-off2;
  return new Date(t);
}
function zonedMidnight(str, addDays=0){ const [y,m,d]=str.split('-').map(Number); return wallToDate(y,m,d+addDays,0,0); }
function zonedNoon(str){ const [y,m,d]=str.split('-').map(Number); return wallToDate(y,m,d,12,0); }
function todayStr(){ const p=zonedParts(new Date()); return p.y+'-'+String(p.m).padStart(2,'0')+'-'+String(p.d).padStart(2,'0'); }
function fmtDate(d,opts){ return d.toLocaleDateString(undefined,{...opts,timeZone:TZ}); }
function fmtTime(d){ return d.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit',timeZone:TZ}); }
function fmtHour(d){ const p=zonedParts(d); return p.h+p.mi/60; }
function compass8(az){
  const dirs = ['N','NE','E','SE','S','SW','W','NW'];
  return dirs[Math.round(((az%360)+360)%360/45)%8];
}

// interprets an HH:MM clock time as belonging to a given night: hours 12 to 23 fall that evening, 0 to 11 the morning after
function timeOnNight(dayStart, hhmm){
  const [hh,mm] = hhmm.split(':').map(Number), p = zonedParts(dayStart);
  return wallToDate(p.y,p.m,p.d+(hh<12?1:0),hh,mm);
}

// ================= the page =================
const CSS = `
#pl-solar{max-width:62rem;margin:0 auto}
#pl-solar *{box-sizing:border-box}
#pl-solar .sp-top{display:flex;flex-wrap:wrap;gap:.6rem 1.1rem;align-items:flex-end;margin-bottom:.8rem}
#pl-solar label{display:grid;gap:.15rem;color:var(--dim);font-size:.8rem}
#pl-solar input,#pl-solar select,#pl-solar button.b{background:var(--pl-card);border:1px solid var(--line);border-radius:3px;padding:.3rem .5rem;color:var(--ink);font:inherit;color-scheme:dark}
#pl-solar input[type=checkbox]{padding:0;accent-color:#9db4ff}
#pl-solar button.b{cursor:pointer}#pl-solar button.b:hover{border-color:#6c7fb3}
#pl-solar h2{font:italic 1.5rem var(--serif);margin:0 0 .2rem;font-weight:400}
#pl-solar .sp-h{display:flex;flex-wrap:wrap;gap:.6rem 1.2rem;align-items:flex-end;justify-content:space-between;margin:1.8rem 0 .6rem}
#pl-solar svg{width:100%;height:auto;display:block;overflow:visible}
#pl-solar .axis-label{fill:var(--dim);font-size:10px}#pl-solar .panel-label{fill:var(--ink);font-size:11px;font-weight:600}
#pl-solar .sp-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(10.5rem,1fr));border-top:1px solid var(--line);margin-top:.8rem}
#pl-solar .sp-stat{padding:.7rem .3rem;border-bottom:1px solid var(--line)}
#pl-solar .sp-stat .l{font-size:.7rem;text-transform:uppercase;letter-spacing:.05em;color:var(--dim);margin-bottom:.25rem}
#pl-solar .sp-stat .v{font:1.2rem var(--serif);color:#e6c07a}#pl-solar .sp-stat .v small{display:block;font:.7rem system-ui;color:var(--dim);margin-top:.1rem}
#pl-solar .g{display:flex;flex-wrap:wrap;gap:.7rem 1.1rem;align-items:flex-end;margin-bottom:.8rem}
#pl-solar .dirs{display:flex;flex-wrap:wrap;gap:.2rem .9rem;font-size:.85rem}#pl-solar .dirs label{display:flex;gap:.3rem;align-items:center;color:var(--ink)}
#pl-solar .rr{display:grid;grid-template-columns:1.2fr 1.4fr .7fr .7fr .6fr .6fr;gap:.5rem;padding:.55rem .2rem;border-bottom:1px solid var(--line);font-size:.85rem;align-items:center}
#pl-solar .rr.hd{color:var(--dim);font-size:.7rem;text-transform:uppercase;letter-spacing:.04em}#pl-solar .rr .dt{color:#e6c07a;font-family:var(--serif)}
@media(max-width:640px){#pl-solar .rr.hd{display:none}#pl-solar .rr{display:flex;flex-direction:column;gap:.1rem}#pl-solar .rr>div::before{content:attr(data-l)': ';color:var(--dim);font-size:.7rem;text-transform:uppercase}}`;
const BODIES = [['moon', 'Moon'], ['mercury', 'Mercury'], ['venus', 'Venus'], ['mars', 'Mars'], ['jupiter', 'Jupiter'], ['saturn', 'Saturn'], ['uranus', 'Uranus'], ['neptune', 'Neptune']];
const PANELS = ['sp-tIllum', 'sp-tAlt', 'sp-tTime', 'sp-tMag', 'sp-tAz', 'sp-tVis'];
const q = id => document.getElementById('sp-' + id), clamp = (v, a, b) => Math.min(b, Math.max(a, v));
let built = false, ctx = null, L = null, uiBody = 'moon';
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const hzH = az => ctx.hzAt(L, az);
const seen = (alt, az, extra = 0) => alt > 0 && alt >= hzH(az) + extra;   // above the real horizon AND clear of the obstructions drawn at that compass direction

function build() {
  if (built) return; built = true;
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  document.getElementById('pl-solar').innerHTML = `
<div class="sp-top"><label>Object<select id="sp-body">${BODIES.map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select></label><span class="msg" id="sp-where"></span></div>
<div class="card"><h2 id="sp-title"></h2><div class="msg" id="sp-sub"></div><svg id="sp-chart" viewBox="0 0 700 300"></svg>
<div class="key"><span><i style="background:#7fb2d9"></i>height, clear of your horizon</span><span><i style="background:#5d6b8a"></i>height, behind your horizon</span><span><i style="background:#c9a0dc"></i>direction (right axis, dashed)</span><span><i style="background:#8a95b0"></i>your horizon in that direction</span><span><i style="background:#3a5580"></i>day</span><span><i style="background:#1e2c4d"></i>twilight</span><span><i style="background:#0a0f1c;border:1px solid #2a3557"></i>night</span></div>
<div class="sp-stats" id="sp-stats"></div></div>
<div class="sp-h"><div><h2 id="sp-th"></h2><div class="msg">How height, direction, brightness and timing shift from day to day.</div></div>
<div class="g" style="margin:0"><label>Range<select id="sp-range"><option value="7">Next 7 days</option><option value="14">Next 14 days</option><option value="30" selected>Next 30 days</option><option value="60">Next 60 days</option><option value="90">Next 90 days</option><option value="365">Next 12 months</option></select></label><label>Direction at<input id="sp-dirt" type="time" value="21:00"></label></div></div>
<div class="card"><div id="sp-read" class="msg" style="min-height:1.2em">Hover any chart for exact values.</div>${PANELS.map(id => `<svg id="${id}" viewBox="0 0 700 100"></svg>`).join('')}<div class="msg" id="sp-tstat"></div></div>
<div class="sp-h"><div><h2 id="sp-ch"></h2><div class="msg" id="sp-cd">Find upcoming nights that match your shooting criteria. An object counts as visible only when it is above the horizon you drew for this location.</div></div></div>
<div class="card">
<div class="g"><label>Search window<select id="sp-cwin"><option value="30">Next 30 days</option><option value="60">Next 60 days</option><option value="90" selected>Next 90 days</option><option value="365">Next 12 months</option></select></label>
<label>Extra clearance above my horizon (°)<input id="sp-cext" type="number" value="0" min="0" max="60" step="1" style="width:6rem"></label>
<label>Illumination<span style="display:flex;gap:.3rem;align-items:center"><select id="sp-imin"></select> to <select id="sp-imax"></select></span></label>
<label>Max. magnitude<input id="sp-cmag" type="number" step="0.5" placeholder="any" style="width:6rem"></label>
<label>Min. duration (min)<input id="sp-cdur" type="number" value="0" min="0" step="15" style="width:6rem"></label>
<label>Nights<select id="sp-cday"><option value="any">Any night</option><option value="weekend">Weekend nights (Fri, Sat)</option><option value="weekday">Weeknights (Sun to Thu)</option></select></label></div>
<label style="margin-bottom:.8rem">Direction<span class="dirs"><label><input type="checkbox" id="sp-dany" checked> Any</label></span><span class="dirs" id="sp-dirs"></span></label>
<div class="g"><label>Time of night<select id="sp-ctm"><option value="afterSunset" selected>After sunset (Sun below the horizon)</option><option value="afterDark">After dark (astronomical night)</option><option value="window">Custom window</option><option value="any">Any time of day</option></select></label>
<span id="sp-win" style="display:none;align-items:center;gap:.4rem;flex-wrap:wrap;font-size:.85rem"><span class="msg">From</span><select id="sp-fa"><option value="sunset">Sunset</option><option value="dusk" selected>Start of astronomical night</option><option value="time">Time</option></select><input id="sp-ft" type="time" value="21:00" style="display:none"><span class="msg">until</span><select id="sp-ua"><option value="time" selected>Time</option><option value="dawn">Astro. dawn</option><option value="sunrise">Sunrise</option></select><input id="sp-ut" type="time" value="22:30"></span></div>
<button class="b" id="sp-go">Find matching nights</button><div class="msg" id="sp-cs" style="margin-top:.6rem"></div><div id="sp-cr"></div></div>
<p class="msg" style="margin-top:1.4rem;max-width:60ch">Moon and Sun positions use a compact analytic model; planet positions use Keplerian orbital elements (Standish/JPL, valid 1800 to 2050). Positions are accurate to a fraction of a degree, so times can be a few minutes off. Everything is calculated in your browser.</p>`;
  const imin = q('imin'), imax = q('imax'); for (let v = 0; v <= 100; v += 10) { imin.innerHTML += `<option value="${v}" ${v == 0 ? 'selected' : ''}>${v}%</option>`; imax.innerHTML += `<option value="${v}" ${v == 100 ? 'selected' : ''}>${v}%</option>`; }
  ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'].forEach(d => q('dirs').insertAdjacentHTML('beforeend', `<label><input type="checkbox" class="sp-db" value="${d}" disabled> ${d}</label>`));
  q('dany').onchange = e => document.querySelectorAll('.sp-db').forEach(b => { b.checked = false; b.disabled = e.target.checked; });
  q('ctm').onchange = e => q('win').style.display = e.target.value == 'window' ? 'flex' : 'none';
  q('fa').onchange = e => q('ft').style.display = e.target.value == 'time' ? 'inline-block' : 'none';
  q('ua').onchange = e => q('ut').style.display = e.target.value == 'time' ? 'inline-block' : 'none';
  q('go').onclick = runCalc;
  for (const id of ['body', 'range', 'dirt']) q(id).onchange = () => render();
  let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { const p = document.getElementById('planner'); if (document.body.dataset.tab == 'planner' && p && p.dataset.sub == 'solar') render(); }, 250); });
}

// ---- nightly chart ----
function renderNight() {
  currentBody = uiBody; const lat = L.lat, lng = L.lon, label = BODY_META[currentBody].label;
  const nightStart = zonedNoon(ctx.ds), now = new Date(), isToday = now >= nightStart && now < new Date(nightStart.getTime() + 864e5);
  q('title').textContent = label + ' tonight';
  q('sub').textContent = `${fmtDate(nightStart, { weekday: 'long', month: 'long', day: 'numeric' })} evening to ${fmtDate(new Date(nightStart.getTime() + 864e5), { month: 'long', day: 'numeric' })} morning · ${L.name} · times in ${TZ.replace(/_/g, ' ')}`;
  const N = 96, alts = [], azs = [], hzs = [], sunA = [], times = [];
  for (let i = 0; i <= N; i++) { const t = new Date(nightStart.getTime() + i * 900000), p = objPos(t, lat, lng); alts.push(p.altitude); azs.push(p.azimuth); hzs.push(hzH(p.azimuth)); sunA.push(sunPos(t, lat, lng).altitude); times.push(t); }
  const svg = q('chart'), W = Math.max(300, Math.round(svg.clientWidth || 700)), H = 300, padL = 36, padR = 30, padT = 10, padB = 26, yMin = -20, yMax = 90;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const x = i => padL + (W - padL - padR) * i / N, y = a => padT + (H - padT - padB) * (1 - (clamp(a, yMin, yMax) - yMin) / (yMax - yMin)), y2 = az => padT + (H - padT - padB) * (1 - az / 360);
  let bg = ''; for (let i = 0; i < N; i++) { const s = sunA[i]; bg += `<rect x="${x(i)}" y="${padT}" width="${(x(i + 1) - x(i) + .6).toFixed(1)}" height="${H - padT - padB}" fill="${s > -6 ? '#3a5580' : s > -18 ? '#1e2c4d' : '#0a0f1c'}"/>`; }
  let obs = `M${x(0).toFixed(1)},${y(0).toFixed(1)}`; hzs.forEach((h, i) => obs += ` L${x(i).toFixed(1)},${y(h).toFixed(1)}`); obs += ` L${x(N).toFixed(1)},${y(0).toFixed(1)}Z`;
  let segs = ''; for (let i = 0; i < N; i++) { const ok = seen(alts[i], azs[i]) && seen(alts[i + 1], azs[i + 1]); segs += `<line x1="${x(i).toFixed(1)}" y1="${y(alts[i]).toFixed(1)}" x2="${x(i + 1).toFixed(1)}" y2="${y(alts[i + 1]).toFixed(1)}" stroke="${ok ? '#7fb2d9' : '#5d6b8a'}" stroke-width="${ok ? 2.8 : 1.8}"/>`; }
  let azp = '', pa = null; azs.forEach((a, i) => { azp += (pa === null || Math.abs(a - pa) > 180 ? (azp ? ' ' : '') + 'M' : ' L') + x(i).toFixed(1) + ',' + y2(a).toFixed(1); pa = a; });
  let nl = ''; if (isToday) { const xi = (now - nightStart) / 900000; nl = `<line x1="${x(xi).toFixed(1)}" y1="${padT}" x2="${x(xi).toFixed(1)}" y2="${H - padB}" stroke="#c96a5a" stroke-dasharray="3,3"/>`; }
  let tk = ''; for (let h = 0; h <= 24; h += 3) tk += `<text class="axis-label" x="${x(h * 4).toFixed(1)}" y="${H - padB + 16}" text-anchor="middle">${String((12 + h) % 24).padStart(2, '0')}:00</text>`;
  [0, 30, 60, 90].forEach(a => tk += `<text class="axis-label" x="${padL - 6}" y="${(y(a) + 3).toFixed(1)}" text-anchor="end">${a}°</text>`);
  [['N', 0], ['E', 90], ['S', 180], ['W', 270], ['N', 360]].forEach(([l, a]) => tk += `<text class="axis-label" x="${W - padR + 6}" y="${(y2(a) + 3).toFixed(1)}">${l}</text>`);
  svg.innerHTML = `${bg}<path d="${obs}" fill="rgba(150,160,185,.38)" stroke="#8a95b0" stroke-width="1"/><line x1="${padL}" y1="${y(0)}" x2="${W - padR}" y2="${y(0)}" stroke="#c96a5a" stroke-width="1.2" stroke-dasharray="5,4"/>
<path d="${azp}" fill="none" stroke="#c9a0dc" stroke-width="1.5" stroke-dasharray="4,3"/>${segs}${nl}${tk}
<line id="sp-tl" x1="0" y1="${padT}" x2="0" y2="${H - padB}" stroke="#e9e6da" stroke-dasharray="2,2" opacity="0"/><circle id="sp-td" r="4" fill="#7fb2d9" opacity="0"/><text id="sp-tt" x="${W - padR}" y="${padT + 2}" text-anchor="end" style="font-size:12px;fill:#e9e6da"></text>
<rect id="sp-to" x="${padL}" y="${padT}" width="${W - padL - padR}" height="${H - padT - padB}" fill="transparent" style="cursor:crosshair"/>`;
  const ov = document.getElementById('sp-to'), pick = (cx, cy) => { const pt = svg.createSVGPoint(); pt.x = cx; pt.y = cy; const p = pt.matrixTransform(svg.getScreenCTM().inverse()); return clamp(Math.round((p.x - padL) / (W - padL - padR) * N), 0, N); };
  const show = i => { const tl = document.getElementById('sp-tl'), td = document.getElementById('sp-td'); tl.setAttribute('x1', x(i)); tl.setAttribute('x2', x(i)); tl.setAttribute('opacity', 1); td.setAttribute('cx', x(i)); td.setAttribute('cy', y(alts[i])); td.setAttribute('opacity', 1); document.getElementById('sp-tt').textContent = `${fmtTime(times[i])} · ${alts[i].toFixed(0)}° up, ${compass(azs[i])} ${azs[i].toFixed(0)}° · ${seen(alts[i], azs[i]) ? 'clear' : alts[i] <= 0 ? 'below the horizon' : 'behind your horizon (' + hzs[i].toFixed(0) + '°)'}`; };
  ov.addEventListener('mousemove', ev => show(pick(ev.clientX, ev.clientY))); ov.addEventListener('mouseleave', () => { for (const id of ['sp-tl', 'sp-td']) document.getElementById(id).setAttribute('opacity', 0); document.getElementById('sp-tt').textContent = ''; });
  ov.addEventListener('touchstart', ev => show(pick(ev.touches[0].clientX, ev.touches[0].clientY)), { passive: true }); ov.addEventListener('touchmove', ev => { show(pick(ev.touches[0].clientX, ev.touches[0].clientY)); ev.preventDefault(); }, { passive: false });

  // facts: true rise and set, transit, and the stretches above YOUR horizon
  const nm = isToday ? now : new Date(nightStart.getTime() + 9 * 3600000), illum = illumFor(currentBody, nm), mag = magnitudeFor(currentBody, nm), ang = angularSizeFor(currentBody, nm);
  let prev = null, rise = null, set = null, best = -999, bt = null, baz = 0, runs = [], run = null, nightMin = 0, totMin = 0;
  for (let m = 0; m <= 1440; m += 5) {
    const t = new Date(nightStart.getTime() + m * 60000), p = objPos(t, lat, lng), ok = seen(p.altitude, p.azimuth);
    if (prev !== null) { if (prev < 0 && p.altitude >= 0 && !rise) rise = { t, az: p.azimuth }; if (prev >= 0 && p.altitude < 0 && !set) set = { t, az: p.azimuth }; }
    if (p.altitude > best) { best = p.altitude; bt = t; baz = p.azimuth; }
    if (ok) { totMin += 5; if (sunPos(t, lat, lng).altitude < 0) nightMin += 5; if (!run) run = [t, t]; else run[1] = t; } else if (run) { runs.push(run); run = null; }
    prev = p.altitude;
  }
  if (run) runs.push(run);
  const st = [['Illumination', (illum.fraction * 100).toFixed(0) + '%', currentBody == 'moon' ? phaseName(illum.phase) : phaseDescriptor(illum.fraction)],
    ['Magnitude', mag.toFixed(1), mag < 0 ? 'Very bright' : mag < 3 ? 'Easy naked-eye' : mag < 6.5 ? 'Faint, naked-eye limit' : 'Binoculars or telescope'],
    ['Angular size', ang >= 60 ? (ang / 60).toFixed(1) + '′' : ang.toFixed(1) + '″', ''],
    currentBody == 'moon' ? ['Distance', Math.round(illum.dist).toLocaleString() + ' km', illum.dist < 378000 ? 'Near perigee' : illum.dist > 404000 ? 'Near apogee' : ''] : ['Distance', illum.dist.toFixed(3) + ' AU', Math.round(illum.dist * 149597870.7).toLocaleString() + ' km'],
    ['Above your horizon', runs.length ? runs.map(r => `${fmtTime(r[0])}–${fmtTime(r[1])}`).join(', ') : 'never', `${(totMin / 60).toFixed(1)} h in all, ${(nightMin / 60).toFixed(1)} h after sunset`],
    [label + ' rises', rise ? fmtTime(rise.t) : '—', rise ? 'true horizon, in the ' + compass(rise.az) : 'does not rise'],
    ['Highest (transit)', fmtTime(bt) + `, ${best.toFixed(0)}°`, 'in the ' + compass(baz)],
    [label + ' sets', set ? fmtTime(set.t) : '—', set ? 'true horizon, in the ' + compass(set.az) : 'does not set']];
  if (currentBody == 'moon') { const lib = libration(nm); st.push(['Libration (lon / lat)', lib.lon.toFixed(1) + '° / ' + lib.lat.toFixed(1) + '°', lib.lon > 0 ? 'Mare Crisium side visible' : 'Oceanus Procellarum side visible']); }
  q('stats').innerHTML = st.map(([l, v, s]) => `<div class="sp-stat"><div class="l">${l}</div><div class="v">${v}${s ? `<small>${s}</small>` : ''}</div></div>`).join('');
}

// ---- trends over the coming days ----
function panel(id, label, vals, o, days, every) {
  const el = document.getElementById(id), W = Math.max(300, Math.round(el.clientWidth || 700)), H = id == 'sp-tAz' ? 110 : 100, padL = 42, padR = 10, padT = 18, padB = id == 'sp-tIllum' ? 6 : 20, N = vals.length;
  el.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const x = i => padL + (W - padL - padR) * i / Math.max(1, N - 1), y = v => padT + (H - padT - padB) * (1 - (v - o.yMin) / (o.yMax - o.yMin));
  let d = '', pv = null; vals.forEach((v, i) => { d += (pv === null || (o.wrap && Math.abs(v - pv) > o.wrap) ? (d ? ' ' : '') + 'M' : ' L') + x(i).toFixed(1) + ',' + y(v).toFixed(1); pv = v; });
  let g = ''; (o.ticks || [o.yMin, (o.yMin + o.yMax) / 2, o.yMax]).forEach(v => g += `<line x1="${padL}" y1="${y(v).toFixed(1)}" x2="${W - padR}" y2="${y(v).toFixed(1)}" stroke="#22304d"/><text class="axis-label" x="${padL - 6}" y="${(y(v) + 3).toFixed(1)}" text-anchor="end">${o.fmt ? o.fmt(v) : v}</text>`);
  let xt = ''; if (padB > 10) for (let i = 0; i < N; i += every) xt += `<text class="axis-label" x="${x(i).toFixed(1)}" y="${H - 6}" text-anchor="middle">${days[i]}</text>`;
  el.innerHTML = `<text class="panel-label" x="${padL}" y="12">${label}</text>${g}<path d="${d}" fill="none" stroke="${o.color}" stroke-width="2"/>${xt}<line id="${id}-l" x1="0" y1="${padT}" x2="0" y2="${H - padB}" stroke="#e9e6da" stroke-dasharray="2,2" opacity="0"/><circle id="${id}-d" r="3.5" fill="${o.color}" opacity="0"/><rect id="${id}-o" x="${padL}" y="${padT}" width="${W - padL - padR}" height="${H - padT - padB}" fill="transparent" style="cursor:crosshair"/>`;
  return { x, y, padL, padR, W };
}
function renderTrends() {
  currentBody = uiBody; const lat = L.lat, lng = L.lon, days = +q('range').value, label = BODY_META[currentBody].label, dirT = q('dirt').value || '21:00';
  q('th').textContent = label + ' in the coming days';
  const A = { illum: [], alt: [], time: [], mag: [], az: [], vis: [] }, labs = [], full = [];
  for (let i = 0; i < days; i++) {
    const ds = zonedMidnight(ctx.ds, i); let ba = -999, bt = ds;
    for (let m = 0; m < 1440; m += 20) { const t = new Date(ds.getTime() + m * 60000), p = objPos(t, lat, lng); if (p.altitude > ba) { ba = p.altitude; bt = t; } }
    A.illum.push(illumFor(currentBody, bt).fraction * 100); A.alt.push(ba); A.time.push(fmtHour(bt)); A.mag.push(magnitudeFor(currentBody, bt));
    A.az.push(objPos(timeOnNight(ds, dirT), lat, lng).azimuth);
    const pp = zonedParts(ds), ns = wallToDate(pp.y, pp.m, pp.d, 12, 0); let vc = 0;
    for (let m = 0; m < 1440; m += 20) { const t = new Date(ns.getTime() + m * 60000), p = objPos(t, lat, lng); if (seen(p.altitude, p.azimuth) && sunPos(t, lat, lng).altitude < 0) vc++; }
    A.vis.push(vc * 20 / 60);
    labs.push(days > 90 ? fmtDate(ds, { month: 'short' }) : fmtDate(ds, { month: 'short', day: 'numeric' })); full.push(ds);
  }
  const every = days > 90 ? 30 : days > 30 ? 10 : days > 14 ? 5 : days > 7 ? 2 : 1, [dh, dm] = dirT.split(':').map(Number), dl = (dh % 12 == 0 ? 12 : dh % 12) + ':' + String(dm).padStart(2, '0') + (dh < 12 ? 'am' : 'pm');
  const lo = Math.min(...A.mag), hi = Math.max(...A.mag), pd = Math.max(.2, (hi - lo) * .15), vmax = Math.max(4, Math.ceil(Math.max(...A.vis) / 2) * 2);
  const G = {
    'sp-tIllum': panel('sp-tIllum', 'Illumination (%)', A.illum, { yMin: 0, yMax: 100, color: '#e6c07a', fmt: v => v + '%' }, labs, every),
    'sp-tVis': panel('sp-tVis', 'Hours above your horizon after sunset', A.vis, { yMin: 0, yMax: vmax, color: '#6fd0ff', fmt: v => v + ' h' }, labs, every),
    'sp-tAlt': panel('sp-tAlt', 'Highest height of the day (°)', A.alt, { yMin: 0, yMax: 90, color: '#7fb2d9', fmt: v => v + '°' }, labs, every),
    'sp-tTime': panel('sp-tTime', 'Time of highest point (transit)', A.time, { yMin: 0, yMax: 24, color: '#8fbf9f', wrap: 12, fmt: v => String(Math.round(v)).padStart(2, '0') + ':00' }, labs, every),
    'sp-tMag': panel('sp-tMag', 'Magnitude (brighter at top)', A.mag, { yMin: hi + pd, yMax: lo - pd, color: '#c96a5a', fmt: v => v.toFixed(1) }, labs, every),
    'sp-tAz': panel('sp-tAz', `Direction at ${dl}`, A.az, { yMin: 0, yMax: 360, color: '#c9a0dc', wrap: 180, fmt: v => compass(v), ticks: [0, 90, 180, 270, 360] }, labs, every)
  };
  const V = { 'sp-tIllum': A.illum, 'sp-tVis': A.vis, 'sp-tAlt': A.alt, 'sp-tTime': A.time, 'sp-tMag': A.mag, 'sp-tAz': A.az }, tm = v => String(Math.floor(v)).padStart(2, '0') + ':' + String(Math.round((v - Math.floor(v)) * 60)).padStart(2, '0');
  const hl = i => { for (const id of PANELS) { const g = G[id]; document.getElementById(id + '-l').setAttribute('x1', g.x(i)); document.getElementById(id + '-l').setAttribute('x2', g.x(i)); document.getElementById(id + '-l').setAttribute('opacity', 1); const d = document.getElementById(id + '-d'); d.setAttribute('cx', g.x(i)); d.setAttribute('cy', g.y(V[id][i])); d.setAttribute('opacity', 1); }
    q('read').textContent = `${fmtDate(full[i], { weekday: 'short', month: 'short', day: 'numeric' })} · Illum ${A.illum[i].toFixed(0)}% · ${A.vis[i].toFixed(1)} h above your horizon after sunset · Highest ${A.alt[i].toFixed(0)}° · Transit ${tm(A.time[i])} · Mag ${A.mag[i].toFixed(1)} · Dir (${dl}) ${compass(A.az[i])} ${A.az[i].toFixed(0)}°`; };
  const off = () => { for (const id of PANELS) for (const s of ['-l', '-d']) document.getElementById(id + s).setAttribute('opacity', 0); q('read').textContent = 'Hover any chart for exact values.'; };
  for (const id of PANELS) { const svg = document.getElementById(id), ov = document.getElementById(id + '-o'), g = G[id];
    const ix = (cx, cy) => { const pt = svg.createSVGPoint(); pt.x = cx; pt.y = cy; const p = pt.matrixTransform(svg.getScreenCTM().inverse()); return clamp(Math.round((p.x - g.padL) / (g.W - g.padL - g.padR) * (days - 1)), 0, days - 1); };
    ov.addEventListener('mousemove', ev => hl(ix(ev.clientX, ev.clientY))); ov.addEventListener('mouseleave', off);
    ov.addEventListener('touchstart', ev => hl(ix(ev.touches[0].clientX, ev.touches[0].clientY)), { passive: true }); ov.addEventListener('touchmove', ev => { hl(ix(ev.touches[0].clientX, ev.touches[0].clientY)); ev.preventDefault(); }, { passive: false }); }
  q('tstat').textContent = `Showing ${days} days from ${fmtDate(zonedMidnight(ctx.ds), { year: 'numeric', month: 'numeric', day: 'numeric' })}. Height, brightness and time are taken at ${label}'s highest point each day; the direction is at the time you chose.`;
}

// ---- the visibility calculator (uses your horizon) ----
function runCalc() {
  if (!ctx || !L) return; currentBody = uiBody; TZ = safeTz(L.tz); const lat = L.lat, lng = L.lon, status = q('cs'), out = q('cr');
  const ext = parseFloat(q('cext').value) || 0, imn = +q('imin').value, imx = +q('imax').value, mm = q('cmag').value.trim(), maxMag = mm === '' ? null : parseFloat(mm), minDur = parseInt(q('cdur').value, 10) || 0, dayF = q('cday').value, tmode = q('ctm').value, fa = q('fa').value, ua = q('ua').value;
  const days = +q('cwin').value, anyDir = q('dany').checked, dirs = new Set([...document.querySelectorAll('.sp-db:checked')].map(b => b.value)), useDir = !anyDir && dirs.size > 0, res = [];
  for (let i = 0; i < days; i++) {
    const ds = zonedMidnight(ctx.ds, i), dow = zonedParts(ds).wd;
    if (dayF == 'weekend' && !(dow === 5 || dow === 6)) continue; if (dayF == 'weekday' && (dow === 5 || dow === 6)) continue;
    const pp = zonedParts(ds), s0 = wallToDate(pp.y, pp.m, pp.d, 12, 0), fc = tmode == 'window' && fa == 'time' ? timeOnNight(ds, q('ft').value || '21:00') : null, uc = tmode == 'window' && ua == 'time' ? timeOnNight(ds, q('ut').value || '22:30') : null;
    let sunset = null, dusk = null, dawn = null, sunrise = null, ps = sunPos(s0, lat, lng).altitude, cnt = 0, first = null, last = null, pk = -999, paz = 0, pill = 0, pmag = 0;
    for (let m = 15; m <= 1440; m += 15) {
      const t = new Date(s0.getTime() + m * 60000), sa = sunPos(t, lat, lng).altitude;
      if (ps >= 0 && sa < 0 && !sunset) sunset = t; if (ps >= -18 && sa < -18 && !dusk) dusk = t; if (sunset && ps < -18 && sa >= -18 && !dawn) dawn = t; if (sunset && ps < 0 && sa >= 0 && !sunrise) sunrise = t; ps = sa;
      const p = objPos(t, lat, lng); if (!seen(p.altitude, p.azimuth, ext)) continue;
      if (maxMag !== null && magnitudeFor(currentBody, t) > maxMag) continue;
      if (tmode == 'afterSunset' && sa >= 0) continue; if (tmode == 'afterDark' && sa >= -18) continue;
      if (tmode == 'window') { const f = fa == 'time' ? fc : fa == 'sunset' ? sunset : dusk, u = ua == 'time' ? uc : ua == 'dawn' ? dawn : sunrise; if (!f || t < f) continue; if (u && t > u) continue; }
      if (useDir && !dirs.has(compass8(p.azimuth))) continue;
      const il = illumFor(currentBody, t).fraction * 100; if (il < imn || il > imx) continue;
      cnt++; if (!first) first = t; last = t; if (p.altitude > pk) { pk = p.altitude; paz = p.azimuth; pill = il; pmag = magnitudeFor(currentBody, t); }
    }
    if (cnt > 0 && cnt * 15 >= minDur) res.push({ ds, first, last, dur: cnt * 15, pk, paz, pill, pmag });
  }
  if (!res.length) { status.textContent = 'No nights in this window match. Relax the illumination, direction or clearance, or check that the object clears the horizon you drew.'; out.innerHTML = ''; return; }
  const sh = res.slice(0, 60); status.textContent = `${res.length} matching night${res.length == 1 ? '' : 's'} in the next ${days} days${res.length > sh.length ? ' (showing the first ' + sh.length + ')' : ''}, as seen from ${L.name}. Times are in ${TZ.replace(/_/g, ' ')}.`;
  out.innerHTML = `<div class="rr hd"><div>Night of</div><div>Meets criteria</div><div>Peak alt.</div><div>Direction</div><div>Illum.</div><div>Mag</div></div>` + sh.map(r => `<div class="rr"><div class="dt" data-l="Night of">${fmtDate(r.ds, { weekday: 'short', month: 'short', day: 'numeric' })}</div><div data-l="Meets criteria">${fmtTime(r.first)}–${fmtTime(r.last)} <span class="msg">(${r.dur} min)</span></div><div data-l="Peak alt.">${r.pk.toFixed(0)}°</div><div data-l="Direction">${compass(r.paz)}</div><div data-l="Illum.">${r.pill.toFixed(0)}%</div><div data-l="Mag">${r.pmag.toFixed(1)}</div></div>`).join('');
}

function render() {
  build(); ctx = window.Planner && Planner._ctx ? Planner._ctx() : null; L = ctx && ctx.L; uiBody = q('body').value;
  const lab = BODY_META[uiBody].label; q('ch').textContent = lab + ' visibility calculator';
  q('cd').textContent = uiBody == 'moon' ? 'Find upcoming nights that match your shooting criteria. The Moon counts as visible only when it is above the horizon you drew for this location.' : `Find upcoming nights when ${lab} is well placed. It counts as visible only when it is above the horizon you drew for this location.`;
  if (!L) { q('where').textContent = 'Add a location first (the New button at the top). Its horizon is used here.'; q('chart').innerHTML = ''; q('stats').innerHTML = ''; PANELS.forEach(id => document.getElementById(id).innerHTML = ''); return; }
  TZ = safeTz(L.tz); q('where').textContent = `${L.name}: ${L.lat.toFixed(3)}, ${L.lon.toFixed(3)}, with the horizon you drew. Change the location and the date at the top.`;
  q('cs').textContent = ''; q('cr').innerHTML = ''; renderNight(); renderTrends();
}
window.Solar = { render };
})();
