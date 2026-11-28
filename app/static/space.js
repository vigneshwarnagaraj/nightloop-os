'use strict';
// NIGHTLOOP Space - launch control: choose a spaceport and a rocket, run the countdown with a GO/NO-GO poll
// (including the airspace check that links it to air traffic control), fly the ascent, reach orbit, change
// the orbit and come back. 2-D flight physics in the launch plane: gravity, thrust that changes with air
// pressure, drag in a rotating atmosphere, staging, orbital mechanics.

(function () {
  const MU = 3.986004418e14, RE = 6371000, G0 = 9.80665, WE = 7.2921159e-5, D2R = Math.PI / 180;

  const SITES = [
    { id: 'slc40', name: 'Cape Canaveral SLC-40, Florida', short: 'CAPE SLC-40', lat: 28.5618, lon: -80.5772, az: 90 },
    { id: 'lc39a', name: 'Kennedy LC-39A, Florida', short: 'KSC 39A', lat: 28.6083, lon: -80.6041, az: 90 },
    { id: 'vsfb', name: 'Vandenberg SLC-4E, California (polar)', short: 'VSFB 4E', lat: 34.6321, lon: -120.6106, az: 180 },
    { id: 'starbase', name: 'Starbase, Boca Chica, Texas', short: 'STARBASE', lat: 25.9972, lon: -97.1560, az: 95 },
    { id: 'wallops', name: 'Wallops Island, Virginia', short: 'WALLOPS', lat: 37.8336, lon: -75.4880, az: 120 },
    { id: 'kourou', name: 'Kourou ELA, French Guiana', short: 'KOUROU', lat: 5.2390, lon: -52.7684, az: 90 },
    { id: 'baikonur', name: 'Baikonur, Kazakhstan', short: 'BAIKONUR', lat: 45.9200, lon: 63.3420, az: 64 },
    { id: 'shar', name: 'Sriharikota SDSC, India', short: 'SRIHARIKOTA', lat: 13.7199, lon: 80.2304, az: 102 },
    { id: 'tanegashima', name: 'Tanegashima, Japan', short: 'TANEGASHIMA', lat: 30.4009, lon: 130.9750, az: 100 },
    { id: 'jiuquan', name: 'Jiuquan, China', short: 'JIUQUAN', lat: 40.9581, lon: 100.2915, az: 135 },
    { id: 'mahia', name: 'Mahia LC-1, New Zealand', short: 'MAHIA', lat: -39.2615, lon: 177.8649, az: 100 },
  ];
  // generic rockets with realistic numbers (mass in kg, thrust in N, Isp in s, diameter in m)
  const ROCKETS = [
    { id: 'light', name: 'Light launcher (Electron class)', short: 'LIGHT', d: 1.2, fairing: 50, maxPay: 250, payload: 150,
      stages: [{ dry: 950, prop: 9250, tsl: 162000, tvac: 192000, ispsl: 303, ispvac: 311 },
               { dry: 250, prop: 2050, tsl: 25800, tvac: 25800, ispsl: 343, ispvac: 343 }] },
    { id: 'medium', name: 'Medium launcher (Falcon 9 class)', short: 'MEDIUM', d: 3.7, fairing: 1900, maxPay: 17000, payload: 8000,
      stages: [{ dry: 25600, prop: 395700, tsl: 7607000, tvac: 8227000, ispsl: 282, ispvac: 311 },
               { dry: 4000, prop: 92670, tsl: 981000, tvac: 981000, ispsl: 348, ispvac: 348 }] },
    { id: 'heavy', name: 'Heavy launcher (Falcon Heavy class)', short: 'HEAVY', d: 12.2, fairing: 1900, maxPay: 42000, payload: 20000,
      stages: [{ dry: 76800, prop: 1187100, tsl: 22819000, tvac: 24681000, ispsl: 282, ispvac: 311 },
               { dry: 4000, prop: 107500, tsl: 981000, tvac: 981000, ispsl: 348, ispvac: 348 }] },
  ];
  const PROF = { k: 62, h: 70000, e: 0.5, min: 4, max: 50, g: 1.3 };   // tuned: 300 km orbit within 10 km for all rockets
  window.NL_PROF = PROF;
  const CONSOLES = [
    ['RANGE', 'Range safety'], ['WX', 'Weather'], ['PROP', 'Propulsion'], ['GNC', 'Guidance and control'],
    ['FAA', 'Airspace (ATC)'], ['LD', 'Launch director'],
  ];

  // ---------- small helpers ----------
  const rho = (h) => (h > 150000 ? 0 : 1.225 * Math.exp(-h / 8500));
  const fmtT = (s) => { const a = Math.abs(Math.round(s)), m = Math.floor(a / 60), x = a % 60; return `T${s < 0 ? '-' : '+'}${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}`; };
  const km = (m) => (m / 1000).toFixed(m < 100000 ? 1 : 0);
  const say = (text, kind) => {
    SIM.log.push({ t: SIM.t, text, kind: kind || 'ev' });
    if (SIM.log.length > 80) SIM.log.shift();
    try { if (typeof speak === 'function' && SIM.voice) speak('LAUNCH', text); } catch (e) { /* no voice */ }
    renderLog();
  };
  function dest(lat, lon, brg, dNm) {          // great-circle destination
    const d = dNm / 3440.065, b = brg * D2R, p1 = lat * D2R, l1 = lon * D2R;
    const p2 = Math.asin(Math.sin(p1) * Math.cos(d) + Math.cos(p1) * Math.sin(d) * Math.cos(b));
    const l2 = l1 + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(p1), Math.cos(d) - Math.sin(p1) * Math.sin(p2));
    return [p2 / D2R, ((l2 / D2R + 540) % 360) - 180];
  }
  function inPoly(lat, lon, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [yi, xi] = poly[i], [yj, xj] = poly[j];
      if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }

  // ---------- simulation state (one launch at a time, kept while the window is closed) ----------
  const SIM = {
    phase: 'setup',            // setup, count, hold, flight, orbit, done
    site: SITES[0], rocket: ROCKETS[1], payload: 8000, target: 300, az: 90, voice: true,
    t: -600, warp: 1, paused: false, log: [], polled: null, holdAt: -120, pollDone: false,
    x: 0, y: RE, vx: 0, vy: 0, stage: 0, prop: [], mass: 0, thr: 1, pitch: 90, ap: true, eng: false,
    fairing: true, maxq: 0, maxqSaid: false, trail: [], ev: {}, mode: 'ascent', burn: null, omega: 0, ground: [],
  };
  window.NL_SPACE = SIM;
  setTimeout(() => { window.NL_SPACE_API = { resetVehicle, elements, poll, resume, groundPos, hazardPoly, ROCKETS, SITES }; }, 0);

  function resetVehicle() {
    const r = SIM.rocket;
    SIM.prop = r.stages.map((s) => s.prop);
    SIM.stage = 0; SIM.fairing = true; SIM.eng = false; SIM.thr = 1; SIM.pitch = 90; SIM.ap = true;
    SIM.maxq = 0; SIM.maxqSaid = false; SIM.trail = []; SIM.ev = {}; SIM.mode = 'ascent'; SIM.burn = null; SIM.ground = [];
    SIM.omega = 465.1 * Math.cos(SIM.site.lat * D2R) * Math.sin(SIM.az * D2R) / RE;     // Earth's spin along the launch direction
    SIM.x = 0; SIM.y = RE; SIM.vx = SIM.omega * SIM.y; SIM.vy = 0;
    SIM.capsule = false;
  }
  // rough performance check for the set-up screen: rocket speed capacity against what the orbit needs
  function capability() {
    const r = SIM.rocket, pay = SIM.payload;
    let dv = 0;
    for (let i = 0; i < r.stages.length; i++) {
      let m0 = pay + r.fairing * (i === 0 ? 1 : 0.4);
      for (let j = i; j < r.stages.length; j++) m0 += r.stages[j].dry + r.stages[j].prop;
      const isp = i === 0 ? (r.stages[i].ispsl + r.stages[i].ispvac) / 2 : r.stages[i].ispvac;
      dv += isp * G0 * Math.log(m0 / (m0 - r.stages[i].prop));
    }
    const spin = 465.1 * Math.cos(SIM.site.lat * D2R) * Math.sin(SIM.az * D2R);
    const need = 9300 + 1.6 * (SIM.target - 200) - spin;
    return { dv, need, margin: dv - need };
  }
  function vehMass() {
    const r = SIM.rocket;
    let m = SIM.payload + (SIM.fairing ? r.fairing : 0);
    for (let i = SIM.stage; i < r.stages.length; i++) m += r.stages[i].dry + SIM.prop[i];
    if (SIM.capsule) m = SIM.payload;
    return m;
  }
  function elements() {
    const r = Math.hypot(SIM.x, SIM.y), v2 = SIM.vx * SIM.vx + SIM.vy * SIM.vy;
    const eps = v2 / 2 - MU / r, hmom = SIM.x * SIM.vy - SIM.y * SIM.vx;
    const a = -MU / (2 * eps), e = Math.sqrt(Math.max(0, 1 + (2 * eps * hmom * hmom) / (MU * MU)));
    const rv = SIM.x * SIM.vx + SIM.y * SIM.vy;
    const ex = ((v2 - MU / r) * SIM.x - rv * SIM.vx) / MU, ey = ((v2 - MU / r) * SIM.y - rv * SIM.vy) / MU;
    const bound = eps < 0;
    return { r, a, e, apo: bound ? a * (1 + e) - RE : Infinity, peri: a * (1 - e) - RE, period: bound ? 2 * Math.PI * Math.sqrt(a * a * a / MU) : 0,
      w: Math.atan2(ey, ex), vr: rv / r, bound };
  }
  function hazardPoly() {
    const s = SIM.site, az = SIM.az, P = [];
    const back = dest(s.lat, s.lon, az + 180, 12);
    P.push(dest(back[0], back[1], az - 90, 10), dest(s.lat, s.lon, az - 90, 14));
    for (const d of [60, 150, 300]) P.push(dest(...dest(s.lat, s.lon, az, d), az - 90, 14 + d * 0.09));
    for (const d of [300, 150, 60]) P.push(dest(...dest(s.lat, s.lon, az, d), az + 90, 14 + d * 0.09));
    P.push(dest(s.lat, s.lon, az + 90, 14), dest(back[0], back[1], az + 90, 10));
    return P;
  }
  // position over the ground (3-D: launch plane, then the Earth turning underneath)
  function groundPos() {
    const s = SIM.site, la = s.lat * D2R, lo = s.lon * D2R, az = SIM.az * D2R;
    const S = [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)];
    const E = [-Math.sin(lo), Math.cos(lo), 0], N = [-Math.sin(la) * Math.cos(lo), -Math.sin(la) * Math.sin(lo), Math.cos(la)];
    const D = [0, 1, 2].map((i) => Math.sin(az) * E[i] + Math.cos(az) * N[i]);
    const psi = Math.atan2(SIM.x, SIM.y);
    const P = [0, 1, 2].map((i) => Math.cos(psi) * S[i] + Math.sin(psi) * D[i]);
    const lat = Math.asin(Math.max(-1, Math.min(1, P[2]))) / D2R;
    let lon = Math.atan2(P[1], P[0]) / D2R - (WE * Math.max(0, SIM.t)) / D2R;
    lon = ((lon + 540) % 360) - 180;
    return { lat, lon, alt_km: Math.max(0, (Math.hypot(SIM.x, SIM.y) - RE) / 1000) };
  }
  function airspaceTraffic() {
    const poly = hazardPoly(), out = [];
    try {
      for (const t of tgts.values()) if (!t.ground && t.alt < 60000 && inPoly(t.lat, t.lon, poly)) out.push(t.callsign.trim());
    } catch (e) { /* no traffic list */ }
    return out;
  }

  // ---------- flight physics ----------
  function step(dt) {
    if (SIM.t < 0) {                                   // held down on the pad until T-0
      if (SIM.eng) { const st0 = SIM.rocket.stages[0]; SIM.prop[0] -= (st0.tsl / (st0.ispsl * G0)) * dt; }
      SIM.x = 0; SIM.y = RE; SIM.vx = SIM.omega * RE; SIM.vy = 0; SIM.q = 0; SIM.gload = 1; return;
    }
    const r = Math.hypot(SIM.x, SIM.y), h = r - RE;
    const ux = SIM.x / r, uy = SIM.y / r, ex = uy, ey = -ux;          // up, east (clockwise in the drawing)
    const ax0 = (-MU * SIM.x) / (r * r * r), ay0 = (-MU * SIM.y) / (r * r * r);
    let ax = ax0, ay = ay0;
    const m = vehMass();
    // drag in the turning atmosphere
    const ro = rho(h);
    const rvx = SIM.vx - SIM.omega * SIM.y, rvy = SIM.vy + SIM.omega * SIM.x, vrel = Math.hypot(rvx, rvy);
    const area = SIM.capsule ? (SIM.chute ? 900 : 12) : Math.PI * (SIM.rocket.d / 2) ** 2, cd = SIM.capsule ? (SIM.chute ? 1.5 : 1.2) : 0.35;
    const q = 0.5 * ro * vrel * vrel;
    if (vrel > 0.1) { const f = (q * cd * area) / m; ax -= (f * rvx) / vrel; ay -= (f * rvy) / vrel; }
    SIM.q = q;
    // thrust
    let thrustAcc = 0;
    const st = SIM.rocket.stages[SIM.stage];
    if (SIM.eng && st && SIM.prop[SIM.stage] > 0 && !SIM.capsule) {
      const pr = ro / 1.225;
      const T = (st.tvac - (st.tvac - st.tsl) * pr) * SIM.thr;
      const isp = st.ispvac - (st.ispvac - st.ispsl) * pr;
      const mdot = T / (isp * G0);
      SIM.prop[SIM.stage] = Math.max(0, SIM.prop[SIM.stage] - mdot * dt);
      const dir = thrustDir(ux, uy, ex, ey, T / m, h);
      ax += (dir[0] * T) / m; ay += (dir[1] * T) / m;
      thrustAcc = T / m;
      if (SIM.prop[SIM.stage] <= 0) engineOut();
    }
    SIM.gload = Math.hypot(ax - ax0, ay - ay0) / G0;
    SIM.vx += ax * dt; SIM.vy += ay * dt;
    SIM.x += SIM.vx * dt; SIM.y += SIM.vy * dt;
    SIM.acc = thrustAcc;
    // on the pad before lift-off: hold down until thrust beats weight
    const r2 = Math.hypot(SIM.x, SIM.y);
    if (r2 < RE) {
      if (SIM.phase === 'flight' && SIM.t > 5) { touchdown(); return; }
      SIM.x *= RE / r2; SIM.y *= RE / r2;
      SIM.vx = SIM.omega * SIM.y; SIM.vy = -SIM.omega * SIM.x;
    }
  }
  function thrustDir(ux, uy, ex, ey, accT, h) {
    const el = elements();
    const vx = SIM.vx, vy = SIM.vy, v = Math.hypot(vx, vy);
    if (SIM.mode === 'burn' && SIM.burn) {                // orbit change: along or against the motion
      const s = SIM.burn.dir;
      return [(s * vx) / v, (s * vy) / v];
    }
    if (SIM.ap) {
      let th;
      const tgt = SIM.target * 1000;
      const r = el.r, vt = Math.abs(vx * ex + vy * ey), vrr = el.vr;
      const vs = Math.hypot(SIM.vx - SIM.omega * SIM.y, SIM.vy + SIM.omega * SIM.x);
      const prof = vs < 70 ? 90 : Math.max(PROF.min, 90 - PROF.k * Math.pow(h / PROF.h, PROF.e));   // gravity turn
      // upper stage: terminal guidance - reach the target height with zero vertical speed exactly when the
      // horizontal speed reaches orbital speed (time-to-go from the speed still missing)
      const vc = Math.sqrt(MU / r), aT = Math.max(accT, 0.5);
      const tgo = Math.max(8, (vc - vt) / (aT * PROF.g));
      const av = (6 * (tgt - h)) / (tgo * tgo) - (4 * vrr) / tgo;
      const need = av + MU / (r * r) - (vt * vt) / r;
      const law = Math.asin(Math.max(-0.5, Math.min(Math.sin(PROF.max * D2R), need / aT))) / D2R;
      th = SIM.stage === 0 ? prof : law;
      SIM.pitch += Math.max(-2.5, Math.min(2.5, th - SIM.pitch));     // smooth (2.5 degrees per step at most)
    }
    const p = SIM.pitch * D2R;
    return [Math.cos(p) * ex + Math.sin(p) * ux, Math.cos(p) * ey + Math.sin(p) * uy];
  }
  function engineOut() {
    const n = SIM.rocket.stages.length;
    if (SIM.mode === 'burn') { const asc = SIM.burn && SIM.burn.ascent; SIM.eng = false; SIM.mode = 'coast'; SIM.burn = null; say('Upper stage propellant depleted - burn ended early', 'warn'); if (asc) checkOrbit(true); return; }
    if (SIM.stage < n - 1) {
      SIM.eng = false;
      say(SIM.stage === 0 ? 'MECO - main engine cut-off' : 'Stage ' + (SIM.stage + 1) + ' burnout');
      SIM.sepAt = SIM.t + 3;
    } else {
      SIM.eng = false;
      say('Upper stage propellant depleted', 'warn');
      checkOrbit(true);
    }
  }
  function touchdown() {
    const g = groundPos();
    SIM.eng = false; SIM.phase = 'done';
    const spd = Math.hypot(SIM.vx - SIM.omega * SIM.y, SIM.vy + SIM.omega * SIM.x);
    say(SIM.chute && spd < 30 ? `Splashdown at ${g.lat.toFixed(2)}, ${g.lon.toFixed(2)} - welcome home!` : `Vehicle impact at ${g.lat.toFixed(2)}, ${g.lon.toFixed(2)} - mission lost`, SIM.chute ? 'ok' : 'warn');
    const rr = Math.hypot(SIM.x, SIM.y); SIM.x *= RE / rr; SIM.y *= RE / rr; SIM.vx = SIM.vy = 0;
    renderPanel();
  }
  function checkOrbit(final) {
    const el = elements();
    if (el.bound && el.peri > 140000) {
      if (SIM.phase !== 'orbit') {
        SIM.eng = false; SIM.phase = 'orbit'; SIM.mode = 'coast'; SIM.warp = Math.max(SIM.warp, 10);
        say(`SECO - orbit achieved: ${km(el.peri)} by ${km(el.apo)} km, ${(el.period / 60).toFixed(1)} minute orbit`, 'ok');
        renderPanel();
      }
      return true;
    }
    if (final) say(`Not enough speed for orbit - the vehicle will fall back (lowest point ${km(Math.max(-RE, el.peri))} km)`, 'warn');
    return false;
  }

  // ---------- events during the flight ----------
  function flightEvents() {
    const r = Math.hypot(SIM.x, SIM.y), h = r - RE, el = elements();
    if (!SIM.ev.liftoff && h > 3) { SIM.ev.liftoff = 1; say(`Liftoff! ${SIM.rocket.short} has cleared the tower`, 'ok'); }
    if (SIM.q > SIM.maxq) SIM.maxq = SIM.q;
    else if (!SIM.maxqSaid && SIM.maxq > 5000 && SIM.q < SIM.maxq * 0.97 && h > 5000) { SIM.maxqSaid = true; say(`Max-Q - maximum aerodynamic pressure, ${(SIM.maxq / 1000).toFixed(1)} kPa`); }
    if (SIM.sepAt && SIM.t >= SIM.sepAt) {
      SIM.sepAt = null; SIM.stage++; say('Stage separation confirmed');
      SIM.ignAt = SIM.t + 2;
    }
    if (SIM.ignAt && SIM.t >= SIM.ignAt) { SIM.ignAt = null; SIM.eng = true; say(`SES-1 - stage ${SIM.stage + 1} engine ignition`); }
    if (SIM.fairing && h > 110000 && SIM.ev.liftoff) { SIM.fairing = false; say('Fairing separation'); }
    if (SIM.phase === 'flight' && SIM.mode === 'ascent' && SIM.eng && SIM.stage === SIM.rocket.stages.length - 1 && SIM.ap && el.peri > 140000 && (el.peri > SIM.target * 1000 - 10000 || el.apo > SIM.target * 1000 + 40000)) {
      // SECO-1: the highest point now reaches the target; coast up to it and make the orbit round there (SES-2)
      SIM.eng = false; SIM.mode = 'coast';
      if (el.peri > SIM.target * 1000 - 15000) checkOrbit(true);
      else {
        SIM.burn = { km: SIM.target, dir: 1, stage: 'coast', lastVr: el.vr, ascent: true };
        say(`SECO-1 - in a ${km(el.peri)} by ${km(el.apo)} km parking orbit, coasting up for the circularisation burn`);
      }
    }
    if (SIM.phase === 'flight' && SIM.stage === 0 && SIM.eng && SIM.ap) {
      // keep the first stage below 4 g; throttle down for max-Q like the real thing
      SIM.thr = SIM.gload > 4 ? Math.max(0.55, SIM.thr - 0.02) : SIM.q > 30000 ? Math.max(0.7, SIM.thr - 0.01) : Math.min(1, SIM.thr + 0.01);
    }
    if (SIM.phase === 'flight' && !SIM.eng && h < 80000 && SIM.ev.liftoff && el.vr < 0 && !SIM.sepAt && !SIM.ignAt) reentry(h);
    if (SIM.phase === 'orbit' || SIM.mode === 'deorbit') reentry(h);
    // orbit change automation
    if (SIM.burn) burnLogic(el);
    if (!(SIM.t - (SIM.gT || -1e9) < (h < 200000 ? 5 : 30))) { SIM.gT = SIM.t; const g = groundPos(); SIM.ground.push([g.lat, g.lon]); if (SIM.ground.length > 400) SIM.ground.shift(); }
  }
  function reentry(h) {
    if (h < 100000 && h > 70000 && !SIM.ev.reentry && SIM.ev.liftoff && elements().vr < 0 && (SIM.mode === 'deorbit' || SIM.phase !== 'orbit')) {
      SIM.ev.reentry = 1; SIM.capsule = SIM.mode === 'deorbit'; SIM.eng = false; SIM.warp = Math.min(SIM.warp, 5);
      say(SIM.capsule ? 'Entry interface - plasma blackout, heat shield taking the load' : 'Vehicle re-entering the atmosphere', 'warn');
    }
    const spd = Math.hypot(SIM.vx - SIM.omega * SIM.y, SIM.vy + SIM.omega * SIM.x);
    if (SIM.capsule && !SIM.chute && h < 6000 && spd < 160) { SIM.chute = true; SIM.warp = Math.min(SIM.warp, 5); say('Main parachutes deployed', 'ok'); }
  }
  function burnLogic(el) {
    const b = SIM.burn, tgt = b.km * 1000;
    if (b.stage === 'first') {
      SIM.mode = 'burn'; SIM.eng = true; SIM.thr = 1;
      const done = b.dir > 0 ? el.apo >= tgt : el.peri <= tgt;
      if (done) { SIM.eng = false; SIM.mode = 'coast'; b.stage = 'coast'; b.lastVr = el.vr; say(`Burn 1 complete - now coasting to the ${b.dir > 0 ? 'highest' : 'lowest'} point of the new orbit`); }
    } else if (b.stage === 'coast') {
      if ((b.dir > 0 && b.lastVr > 0 && el.vr <= 0) || (b.dir < 0 && b.lastVr < 0 && el.vr >= 0)) { b.stage = 'second'; SIM.warp = Math.min(SIM.warp, 5); say(b.ascent ? 'SES-2 - circularisation burn' : 'Burn 2 - circularising'); }
      b.lastVr = el.vr;
    } else if (b.stage === 'second') {
      SIM.mode = 'burn'; SIM.eng = true; SIM.thr = 1;
      const done = b.dir > 0 ? el.peri >= tgt - 4000 : el.apo <= tgt + 4000;
      if (done || el.e < 0.0015) {
        SIM.eng = false; SIM.mode = 'coast'; SIM.burn = null;
        if (b.ascent) { say('SECO-2'); if (!checkOrbit(true)) SIM.phase = 'flight'; } else say(`New orbit: ${km(el.peri)} by ${km(el.apo)} km`, 'ok');
      }
    } else if (b.stage === 'deorbit') {
      SIM.mode = 'burn'; SIM.eng = true; SIM.thr = 1;
      if (el.peri <= 45000) { SIM.eng = false; SIM.burn = null; SIM.mode = 'deorbit'; SIM.phase = 'flight'; say('De-orbit burn complete - coming home. Entry in a few minutes'); renderPanel(); }
    }
    if (SIM.eng && SIM.prop[SIM.stage] <= 0) engineOut();
  }

  // ---------- countdown ----------
  const CALLS = { '-600': 'T minus 10 minutes and counting', '-300': 'T minus 5 minutes', '-60': 'T minus 60 seconds',
    '-45': 'Flight computer is in startup', '-30': 'T minus 30 seconds', '-10': '10, 9, 8, 7, 6, 5, 4', '-3': 'Ignition sequence start', '0': 'Zero' };
  function countdown(prevT) {
    for (const k of Object.keys(CALLS)) { const ks = +k; if (prevT < ks && SIM.t >= ks) say(CALLS[k]); }
    if (!SIM.pollDone && prevT < SIM.holdAt && SIM.t >= SIM.holdAt) {
      SIM.t = SIM.holdAt; SIM.phase = 'hold'; SIM.warp = 1;
      say('Built-in hold at T minus 2 minutes - Launch director: poll the team for GO / NO-GO');
      renderPanel();
    }
    if (prevT < -3 && SIM.t >= -3) SIM.eng = true;
    if (SIM.t >= 0 && SIM.phase === 'count') { SIM.phase = 'flight'; SIM.warp = 1; renderPanel(); }
  }
  function poll() {
    const traffic = airspaceTraffic();
    const wx = Math.random() < 0.93;
    SIM.polled = CONSOLES.map(([k, n]) => {
      let go = true, why = '';
      if (k === 'WX' && !wx) { go = false; why = 'upper-level winds out of limits'; }
      if (k === 'FAA' && traffic.length) { go = false; why = `${traffic.length} aircraft inside the hazard area: ${traffic.slice(0, 4).join(', ')}${traffic.length > 4 ? '...' : ''}`; }
      if (k === 'LD') go = true;
      return { k, n, go, why };
    });
    const bad = SIM.polled.filter((p) => !p.go && p.k !== 'LD');
    SIM.polled.find((p) => p.k === 'LD').go = !bad.length;
    for (const p of SIM.polled) say(`${p.n}: ${p.go ? 'GO' : 'NO-GO - ' + p.why}`, p.go ? 'ok' : 'warn');
    if (!bad.length) say('Launch director: we are GO for launch. Resume the count', 'ok');
    else say('Holding. Clear the problem and poll again, or waive it', 'warn');
    renderPanel();
  }
  function resume() { SIM.pollDone = true; SIM.phase = 'count'; say('Count resumed - T minus 2 minutes'); renderPanel(); }

  // ---------- main loop ----------
  let lastReal = performance.now(), shareT = 0;
  function tick() {
    const nowR = performance.now(), real = Math.min(0.25, (nowR - lastReal) / 1000);
    lastReal = nowR;
    if (SIM.paused || SIM.phase === 'setup' || SIM.phase === 'hold' || SIM.phase === 'done') { share(); return; }
    const wEff = SIM.eng ? Math.min(SIM.warp, SIM.mode === 'burn' ? 5 : 10) : SIM.warp;      // burns are checked often enough
    let left = real * wEff;
    const prevT = SIM.t;
    const dtMax = SIM.eng || Math.hypot(SIM.x, SIM.y) - RE < 120000 ? 0.05 : 1;
    let guard = 0;
    while (left > 1e-6 && guard++ < 4000) {
      const dt = Math.min(dtMax, left);
      if (SIM.t >= -3 || SIM.phase !== 'count') step(dt);
      SIM.t += dt; left -= dt;
      if (SIM.phase === 'done') break;
    }
    if (SIM.phase === 'count') countdown(prevT);
    if (SIM.phase === 'flight' || SIM.phase === 'orbit') {
      flightEvents();
      if (SIM.trail.length === 0 || SIM.t - SIM.trail[SIM.trail.length - 1][2] > Math.max(0.5, SIM.warp * 0.2)) {
        SIM.trail.push([SIM.x, SIM.y, SIM.t]); if (SIM.trail.length > 1500) SIM.trail.shift();
      }
    }
    share();
  }
  function shared() {
    if (SIM.phase === 'setup') return null;
    const g = groundPos();
    const hz = SIM.phase !== 'orbit' && SIM.t < 900 ? hazardPoly() : null;
    return { active: true, site: { lat: SIM.site.lat, lon: SIM.site.lon, name: SIM.site.name, short: SIM.site.short }, hazard: hz,
      rocket: SIM.phase === 'flight' || SIM.phase === 'orbit' ? g : null, phase: phaseText(), name: SIM.rocket.short, track: SIM.ground.slice(-200) };
  }
  window.SPACE_LOCAL = shared;
  let sentActive = false;
  function share() {
    const n = performance.now();
    if (n - shareT < 2000) return;
    shareT = n;
    const body = shared() || { active: false };
    if (!body.active && !sentActive) return;          // nothing to tell the other windows
    sentActive = body.active;
    fetch('/api/space', { method: 'POST', body: JSON.stringify(body) }).catch(() => {});
  }
  setInterval(tick, 40);

  function phaseText() {
    return { setup: 'SETUP', count: 'COUNTDOWN ' + fmtT(SIM.t), hold: 'HOLD ' + fmtT(SIM.t), flight: SIM.mode === 'deorbit' ? 'RETURN' : 'ASCENT ' + fmtT(SIM.t), orbit: 'IN ORBIT', done: 'MISSION ENDED' }[SIM.phase];
  }

  // ---------- window ----------
  let VIEW = null;
  class SpaceView {
    constructor(kind, el, idx) {
      this.kind = kind; this.el = el; this.idx = idx; this.cfg = KINDS[kind]; this.screenPts = []; this.airports = []; this.runways = []; this.navaids = [];
      el.className = 'pane space';
      const kindSel = SOLO ? '' : `<select class="pkind">${Object.keys(KINDS).map((k) => `<option value="${k}"${k === kind ? ' selected' : ''}>${KINDS[k].title}</option>`).join('')}</select>`;
      el.innerHTML = `<div class="phd">${kindSel}<span class="ptitle">${kindSel ? '' : this.cfg.title}<em></em></span>` +
        (SOLO ? '' : '<button class="pbtn ppop" title="Open in a new window">&#x29C9;</button><button class="pbtn pclosew" title="Close this window">&times;</button>') +
        '</div><canvas class="scv"></canvas><div class="shud"></div><div class="sside"><div class="spanel"></div><h3>Mission log</h3><div class="slog"></div></div>';
      const ksel = el.querySelector('.pkind'); if (ksel) ksel.onchange = () => setPaneKind(this.idx, ksel.value);
      const pop = el.querySelector('.ppop'); if (pop) pop.onclick = () => window.open('/?solo=space', `nightloop_space_${Date.now()}`, 'width=1200,height=800');
      const cls = el.querySelector('.pclosew'); if (cls) cls.onclick = () => closeView(this);
      el.addEventListener('mousedown', () => setFocus(this), true);
      this.cv = el.querySelector('.scv'); this.ctx = this.cv.getContext('2d');
      this.cam = { s: 0 };
      this.map = { invalidateSize() {}, getZoom() { return 0; }, flyTo() {}, panTo() {}, remove() {}, getCenter() { return { lng: 0 }; } };
      this.stars = Array.from({ length: 220 }, () => [Math.random(), Math.random(), Math.random()]);
      VIEW = this; this.alive = true;
      renderPanel(); renderLog();
      const loop = () => { if (!this.alive) return; this.draw(); requestAnimationFrame(loop); };
      requestAnimationFrame(loop);
    }
    applyStyle() {} fitMin() {} focusAirport() {} loadAirports() {}
    destroy() { this.alive = false; if (VIEW === this) VIEW = null; }
    bounds() { return null; }
    draw() {
      const cv = this.cv, ctx = this.ctx, dpr = window.devicePixelRatio || 1;
      const W = cv.clientWidth, H = cv.clientHeight;
      if (!W || !H) return;
      if (cv.width !== Math.round(W * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#04050c'; ctx.fillRect(0, 0, W, H);
      for (const [a, b, c] of this.stars) { ctx.fillStyle = `rgba(255,255,255,${0.2 + c * 0.6})`; ctx.fillRect(a * W, b * H, c > 0.8 ? 1.6 : 1, c > 0.8 ? 1.6 : 1); }
      const r = Math.hypot(SIM.x, SIM.y), h = r - RE, el = elements();
      // camera: close to the rocket during the climb, whole orbit once in space
      const wide = SIM.phase === 'orbit' || h > 160000 || (SIM.burn && SIM.burn.stage);
      let span = wide ? Math.max(RE * 1.25, (el.bound ? el.a * (1 + el.e) : r) * 1.15) : Math.max(4000, h * 2.4 + 3000);
      if (SIM.phase === 'setup' || SIM.phase === 'count' || SIM.phase === 'hold') span = 1600;
      const target = Math.log(span);
      this.cam.s = this.cam.s ? this.cam.s + (target - this.cam.s) * 0.06 : target;
      const half = Math.exp(this.cam.s), scale = Math.min(W, H) / (2 * half);
      const cxw = wide ? 0 : SIM.x, cyw = wide ? 0 : SIM.y;
      const ox = W * 0.42, oy = H * (wide ? 0.5 : 0.62);
      const P = (x, y) => [ox + (x - cxw) * scale, oy - (y - cyw) * scale];
      // atmosphere + Earth
      const [ex, ey] = P(0, 0);
      const ga = ctx.createRadialGradient(ex, ey, RE * scale * 0.98, ex, ey, (RE + 120000) * scale);
      ga.addColorStop(0, 'rgba(90,160,255,0.55)'); ga.addColorStop(1, 'rgba(90,160,255,0)');
      ctx.fillStyle = ga; ctx.beginPath(); ctx.arc(ex, ey, (RE + 120000) * scale, 0, Math.PI * 2); ctx.fill();
      const ge = ctx.createRadialGradient(ex - RE * scale * 0.3, ey - RE * scale * 0.4, RE * scale * 0.1, ex, ey, RE * scale);
      ge.addColorStop(0, '#2d6fb3'); ge.addColorStop(0.7, '#123e6e'); ge.addColorStop(1, '#0a2242');
      ctx.fillStyle = ge; ctx.beginPath(); ctx.arc(ex, ey, RE * scale, 0, Math.PI * 2); ctx.fill();
      // launch pad (turns with the Earth)
      const pa = Math.max(0, SIM.t) * SIM.omega;
      const [px, py] = P(RE * Math.sin(pa), RE * Math.cos(pa));
      if (!wide) {
        ctx.fillStyle = '#1d3b24'; ctx.fillRect(0, py, W, H - py);
        ctx.strokeStyle = '#7f8a99'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(px - 18 * Math.min(1, scale * 40), py); ctx.lineTo(px - 18 * Math.min(1, scale * 40), py - 70 * Math.min(1, scale * 12)); ctx.stroke();
      }
      ctx.fillStyle = '#ffd54a'; ctx.beginPath(); ctx.arc(px, py, 3, 0, Math.PI * 2); ctx.fill();
      // predicted orbit
      if (h > 20000 && el.bound && el.e < 0.98) {
        ctx.strokeStyle = 'rgba(120,220,255,0.75)'; ctx.lineWidth = 1.4; ctx.setLineDash([6, 5]); ctx.beginPath();
        for (let i = 0; i <= 180; i++) {
          const nu = (i / 180) * Math.PI * 2, rr = (el.a * (1 - el.e * el.e)) / (1 + el.e * Math.cos(nu)), ang = el.w + nu;
          const q = P(rr * Math.cos(ang), rr * Math.sin(ang));
          if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]);
        }
        ctx.stroke(); ctx.setLineDash([]);
        const ap = P(el.a * (1 + el.e) * Math.cos(el.w + Math.PI), el.a * (1 + el.e) * Math.sin(el.w + Math.PI));
        const pe = P(el.a * (1 - el.e) * Math.cos(el.w), el.a * (1 - el.e) * Math.sin(el.w));
        ctx.font = 'bold 11px Consolas, monospace'; ctx.fillStyle = '#7fe0ff';
        if (wide) { ctx.fillText(`Ap ${km(el.apo)} km`, ap[0] + 6, ap[1]); ctx.fillText(`Pe ${km(el.peri)} km`, pe[0] + 6, pe[1]); }
      }
      // flown path
      if (SIM.trail.length > 1) {
        ctx.strokeStyle = 'rgba(255,170,60,0.9)'; ctx.lineWidth = 2; ctx.beginPath();
        SIM.trail.forEach((p, i) => { const q = P(p[0], p[1]); if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); });
        const q = P(SIM.x, SIM.y); ctx.lineTo(q[0], q[1]); ctx.stroke();
      }
      // rocket
      if (SIM.phase !== 'setup') {
        const [rx, ry] = P(SIM.x, SIM.y);
        const ux = SIM.x / r, uy = SIM.y / r;
        let dx, dy;
        if (SIM.eng && SIM.mode === 'burn') { const v = Math.hypot(SIM.vx, SIM.vy); dx = (SIM.burn ? SIM.burn.dir : 1) * SIM.vx / v; dy = (SIM.burn ? SIM.burn.dir : 1) * SIM.vy / v; }
        else { const p = SIM.pitch * D2R; dx = Math.cos(p) * uy + Math.sin(p) * ux; dy = Math.cos(p) * -ux + Math.sin(p) * uy; }
        const ang = Math.atan2(-dy, dx);
        const sz = wide ? 7 : Math.max(9, Math.min(40, 50 * scale * 5));
        ctx.save(); ctx.translate(rx, ry); ctx.rotate(ang);
        if (SIM.eng && !SIM.capsule) {
          const fl = sz * (1.2 + Math.random() * 0.6) * (0.5 + SIM.thr * 0.5);
          const gf = ctx.createLinearGradient(-sz * 0.5, 0, -sz * 0.5 - fl, 0);
          gf.addColorStop(0, '#fff6c0'); gf.addColorStop(0.4, '#ffb347'); gf.addColorStop(1, 'rgba(255,80,40,0)');
          ctx.fillStyle = gf; ctx.beginPath(); ctx.moveTo(-sz * 0.5, -sz * 0.18); ctx.lineTo(-sz * 0.5 - fl, 0); ctx.lineTo(-sz * 0.5, sz * 0.18); ctx.closePath(); ctx.fill();
        }
        ctx.fillStyle = SIM.capsule ? '#d8d2c4' : '#eef2f7';
        ctx.beginPath(); ctx.moveTo(sz * 0.6, 0); ctx.lineTo(sz * 0.2, -sz * 0.16); ctx.lineTo(-sz * 0.5, -sz * 0.16); ctx.lineTo(-sz * 0.5, sz * 0.16); ctx.lineTo(sz * 0.2, sz * 0.16); ctx.closePath(); ctx.fill();
        if (SIM.capsule && SIM.ev.reentry && !SIM.chute && h < 90000 && h > 30000) { ctx.fillStyle = 'rgba(255,120,40,0.6)'; ctx.beginPath(); ctx.arc(sz * 0.6, 0, sz * 0.7, 0, Math.PI * 2); ctx.fill(); }
        ctx.restore();
      }
      this.hud(el, h);
    }
    hud(el, h) {
      const hud = this.el.querySelector('.shud');
      const vin = Math.hypot(SIM.vx, SIM.vy), vs = Math.hypot(SIM.vx - SIM.omega * SIM.y, SIM.vy + SIM.omega * SIM.x);
      const st = SIM.rocket.stages[SIM.stage];
      const pp = st ? Math.round((100 * SIM.prop[SIM.stage]) / st.prop) : 0;
      const g = groundPos();
      const rows = [
        ['CLOCK', SIM.phase === 'setup' ? '--' : fmtT(SIM.t)], ['PHASE', phaseText()],
        ['ALTITUDE', `${km(Math.max(0, h))} km`], ['SPEED', `${Math.round(vs).toLocaleString()} m/s`],
        ['ORBITAL SPEED', `${Math.round(vin).toLocaleString()} m/s`], ['DOWNRANGE', `${Math.round((Math.atan2(SIM.x, SIM.y) * RE) / 1000).toLocaleString()} km`],
        ['STAGE', `${SIM.capsule ? 'capsule' : SIM.stage + 1} - propellant ${SIM.capsule ? '-' : pp + '%'}`], ['ENGINE', SIM.eng ? `ON ${Math.round(SIM.thr * 100)}%` : 'off'],
        ['PITCH', `${Math.round(SIM.pitch)}° ${SIM.ap ? '(autopilot)' : '(manual)'}`], ['G-LOAD', `${(SIM.gload || 0).toFixed(1)} g`],
        ['DYN. PRESSURE', `${((SIM.q || 0) / 1000).toFixed(1)} kPa`],
        ['APOAPSIS', h > 1000 ? (el.bound ? `${km(el.apo)} km` : 'escape') : '-'], ['PERIAPSIS', h > 1000 ? `${km(el.peri)} km` : '-'],
        ['PERIOD', el.bound && el.peri > 0 ? `${(el.period / 60).toFixed(1)} min` : '-'], ['OVER', `${g.lat.toFixed(2)}, ${g.lon.toFixed(2)}`],
        ['TIME WARP', `${SIM.warp}x`],
      ];
      hud.innerHTML = rows.map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('');
    }
  }
  window.SpaceView = SpaceView;

  // ---------- control panel ----------
  function renderLog() {
    if (!VIEW) return;
    const box = VIEW.el.querySelector('.slog');
    box.innerHTML = SIM.log.slice(-40).map((l) => `<div class="sl ${l.kind}"><span>${SIM.phase === 'setup' ? '' : fmtT(l.t)}</span>${l.text.replace(/</g, '&lt;')}</div>`).join('');
    box.scrollTop = box.scrollHeight;
  }
  function warpBtns(list) { return `<div class="crow">Time ${list.map((w) => `<button data-w="${w}" class="${SIM.warp === w ? 'on' : ''}">${w}x</button>`).join('')}</div>`; }
  function renderPanel() {
    if (!VIEW) return;
    const p = VIEW.el.querySelector('.spanel');
    const ph = SIM.phase;
    let html = '';
    if (ph === 'setup') {
      html = `<h3>1. Mission set-up</h3>
        <label class="sel">Spaceport<select id="spSite">${SITES.map((s) => `<option value="${s.id}"${s.id === SIM.site.id ? ' selected' : ''}>${s.name}</option>`).join('')}</select></label>
        <label class="sel">Rocket<select id="spRocket">${ROCKETS.map((r) => `<option value="${r.id}"${r.id === SIM.rocket.id ? ' selected' : ''}>${r.name}</option>`).join('')}</select></label>
        <label class="sel">Payload <span class="row"><input id="spPay" type="number" min="0" max="${SIM.rocket.maxPay}" step="100" value="${SIM.payload}"> kg (max ${SIM.rocket.maxPay.toLocaleString()})</span></label>
        <label class="sel">Target orbit height <span class="row"><input id="spAlt" type="number" min="160" max="800" step="10" value="${SIM.target}"> km</span></label>
        <div class="muted capb"></div>
        <label class="sel">Launch direction <span class="row"><input id="spAz" type="number" min="0" max="359" step="1" value="${SIM.az}"> °</span></label>
        <div class="muted">East (90°) uses the Earth's spin for free speed. South (180°) from Vandenberg gives a polar orbit.</div>
        <label><input type="checkbox" id="spVoice"${SIM.voice ? ' checked' : ''}> Spoken launch call-outs</label>
        <div class="crow"><button class="primary" id="spRoll">Roll out to the pad and start the countdown</button></div>
        <div class="muted">The launch closes the airspace downrange (red area on the radar windows). Aircraft inside it make the Airspace console say NO-GO at the T-2 minute poll.</div>`;
    } else if (ph === 'count' || ph === 'hold') {
      html = `<h3>2. Countdown</h3><div class="big">${fmtT(SIM.t)}</div>
        ${ph === 'hold' ? `<div class="warnbox">HOLD - poll the launch team</div>
          <div class="crow"><button class="primary" id="spPoll">Poll the team (GO / NO-GO)</button></div>
          ${SIM.polled ? `<div class="polls">${SIM.polled.map((q) => `<div class="${q.go ? 'go' : 'nogo'}"><b>${q.go ? 'GO' : 'NO-GO'}</b> ${q.n}${q.why ? ' - ' + q.why : ''}</div>`).join('')}</div>
            <div class="crow">${SIM.polled.every((q) => q.go) ? '<button class="primary" id="spResume">Resume the count</button>' : '<button id="spWaive">Waive and resume</button>'}</div>` : ''}`
        : `${warpBtns([1, 10, 30])}<div class="crow"><button id="spSkip">Skip to T-2:00 hold</button></div>`}
        <div class="crow"><button id="spScrub">Scrub (stand down)</button></div>`;
    } else if (ph === 'flight' || ph === 'orbit') {
      const inOrbit = ph === 'orbit';
      html = `<h3>${inOrbit ? '4. In orbit' : SIM.mode === 'deorbit' ? '5. Coming home' : '3. Ascent'}</h3>
        ${warpBtns(inOrbit ? [1, 10, 50, 200, 1000] : [1, 2, 5, 10, 50])}
        ${!inOrbit && SIM.mode !== 'deorbit' ? `<label><input type="checkbox" id="spAp"${SIM.ap ? ' checked' : ''}> Autopilot (gravity turn and orbit insertion)</label>
          <div class="crow"><button id="spUp" ${SIM.ap ? 'disabled' : ''}>Pitch up</button><button id="spDn" ${SIM.ap ? 'disabled' : ''}>Pitch down</button></div>
          <label class="sel">Throttle <input id="spThr" type="range" min="40" max="100" value="${Math.round(SIM.thr * 100)}" ${SIM.ap ? 'disabled' : ''}></label>
          <div class="crow"><button id="spStage">Stage now</button><button id="spCut">Engine cut-off</button><button id="spTerm" class="danger">Terminate flight</button></div>` : ''}
        ${inOrbit ? `<label class="sel">Change orbit to <span class="row"><input id="spNew" type="number" min="160" max="36000" step="10" value="${Math.round(Math.max(200, SIM.target + 200))}"> km <button class="primary" id="spBurn">Plan and fly the burns</button></span></label>
          <div class="muted">Two burns (Hohmann transfer): one to stretch the orbit, one at the far point to make it round again.</div>
          <div class="crow"><button id="spDeorbit">De-orbit and return the payload capsule</button></div>` : ''}
        <div class="crow"><button id="spNewM">New mission</button></div>`;
    } else {
      html = `<h3>Mission ended</h3><div class="crow"><button class="primary" id="spNewM">New mission</button></div>`;
    }
    p.innerHTML = html;
    const on = (id, f) => { const e = p.querySelector('#' + id); if (e) e.onclick = f; };
    p.querySelectorAll('[data-w]').forEach((b) => { b.onclick = () => { SIM.warp = +b.dataset.w; renderPanel(); }; });
    if (ph === 'setup') {
      const capUpd = () => {
        SIM.payload = Math.max(0, +p.querySelector('#spPay').value || 0); SIM.target = Math.max(160, Math.min(800, +p.querySelector('#spAlt').value || 300));
        SIM.az = ((+p.querySelector('#spAz').value || 90) % 360 + 360) % 360;
        const c = capability();
        p.querySelector('.capb').innerHTML = `Rocket speed capacity <b>${Math.round(c.dv).toLocaleString()} m/s</b>, this orbit needs about <b>${Math.round(c.need).toLocaleString()} m/s</b> - ` +
          (c.margin > 300 ? '<span style="color:#39ff6a">enough</span>' : c.margin > 0 ? '<span style="color:#ffb300">just enough</span>' : '<span style="color:#ff7b72">too little: lighter payload or lower orbit</span>');
      };
      ['#spPay', '#spAlt', '#spAz'].forEach((q) => { p.querySelector(q).oninput = capUpd; });
      capUpd();
      p.querySelector('#spSite').onchange = (e) => { SIM.site = SITES.find((s) => s.id === e.target.value); SIM.az = SIM.site.az; renderPanel(); };
      p.querySelector('#spRocket').onchange = (e) => { SIM.rocket = ROCKETS.find((r) => r.id === e.target.value); SIM.payload = SIM.rocket.payload; renderPanel(); };
      p.querySelector('#spVoice').onchange = (e) => { SIM.voice = e.target.checked; };
      on('spRoll', () => {
        SIM.payload = Math.max(0, Math.min(SIM.rocket.maxPay * 1.3, +p.querySelector('#spPay').value || 0));
        SIM.target = Math.max(160, Math.min(800, +p.querySelector('#spAlt').value || 300));
        SIM.az = ((+p.querySelector('#spAz').value || 90) % 360 + 360) % 360;
        resetVehicle(); SIM.log = []; SIM.t = -600; SIM.warp = 1; SIM.phase = 'count'; SIM.pollDone = false; SIM.polled = null; SIM.chute = false;
        say(`${SIM.rocket.short} on the pad at ${SIM.site.name}. Payload ${SIM.payload.toLocaleString()} kg to a ${SIM.target} km orbit. Airspace hazard area active`);
        say('T minus 10 minutes and counting');
        renderPanel();
      });
    }
    on('spSkip', () => { if (SIM.t < SIM.holdAt) { SIM.t = SIM.holdAt - 0.01; } });
    on('spScrub', () => { SIM.phase = 'setup'; say('Scrub - standing down for today', 'warn'); renderPanel(); });
    on('spPoll', poll);
    on('spResume', resume);
    on('spWaive', () => { say('Launch director waives the NO-GO items', 'warn'); resume(); });
    const ap = p.querySelector('#spAp'); if (ap) ap.onchange = () => { SIM.ap = ap.checked; renderPanel(); };
    on('spUp', () => { SIM.pitch = Math.min(90, SIM.pitch + 3); });
    on('spDn', () => { SIM.pitch = Math.max(-20, SIM.pitch - 3); });
    const thr = p.querySelector('#spThr'); if (thr) thr.oninput = () => { SIM.thr = thr.value / 100; };
    on('spStage', () => { if (SIM.stage < SIM.rocket.stages.length - 1 && !SIM.sepAt) { SIM.eng = false; say('Manual staging'); SIM.sepAt = SIM.t + 1; } });
    on('spCut', () => { SIM.eng = !SIM.eng; say(SIM.eng ? 'Engine restart' : 'Engine cut-off commanded'); renderPanel(); });
    on('spTerm', () => { SIM.phase = 'done'; SIM.eng = false; say('Flight termination system activated - vehicle destroyed over the sea', 'warn'); renderPanel(); });
    on('spBurn', () => {
      const k = Math.max(160, Math.min(36000, +p.querySelector('#spNew').value || 400));
      const el = elements();
      const dir = k * 1000 > (el.apo + el.peri) / 2 ? 1 : -1;
      SIM.burn = { km: k, dir, stage: 'first' }; SIM.warp = Math.min(SIM.warp, 5);
      say(`Orbit change to ${k} km: burn 1 ${dir > 0 ? 'prograde' : 'retrograde'}`);
    });
    on('spDeorbit', () => { SIM.burn = { km: 0, dir: -1, stage: 'deorbit' }; SIM.warp = Math.min(SIM.warp, 5); say('De-orbit burn - retrograde'); });
    on('spNewM', () => { SIM.phase = 'setup'; SIM.t = -600; SIM.burn = null; SIM.mode = 'ascent'; SIM.eng = false; SIM.trail = []; SIM.ground = []; SIM.log = []; resetVehicle(); renderPanel(); renderLog(); });
  }
  resetVehicle();
})();
