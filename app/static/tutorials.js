'use strict';
// NIGHTLOOP interactive tutorials: one guided tour per mode. Each step explains a feature, points at it on the
// screen and - where it makes sense - waits until you have actually done it (then moves on by itself).

(function () {
  const T = { cmds: [], cur: null, step: 0, since: 0, timer: null };
  window.NL_TUT = T;

  // ---------- helpers used by the step checks ----------
  const q = (s) => document.querySelector(s);
  const open = (k) => views.some((v) => v.kind === k);
  const sel = () => (selected ? tgts.get(selected) : null);
  const pos = (p) => !!(typeof positions !== 'undefined' && positions[p]);
  const said = (re) => T.cmds.some((c) => c.t >= T.since && re.test(c.text));
  const sp = () => window.NL_SPACE || {};
  const hook = () => {       // see every command you send (typed, buttons or voice)
    if (window.__tutHooked || typeof sendCmd !== 'function') return;
    const orig = sendCmd;
    window.sendCmd = function (text, id) { T.cmds.push({ text: String(text || '').toUpperCase(), t: Date.now() }); if (T.cmds.length > 200) T.cmds.shift(); return orig.apply(this, arguments); };
    window.__tutHooked = true;
  };

  // ---------- the tutorials ----------
  const TUTS = [
    { id: 'start', name: 'Getting started', icon: '★', about: 'The screen, windows, positions, settings and the command box - 5 minutes', steps: [
      { t: 'Welcome to NIGHTLOOP', x: 'This tour shows the main parts of the screen. Each step points at something with a pink frame. Steps marked <b>Try it</b> wait until you do it; you can always press <b>Skip</b>.' },
      { t: 'Task bar (left)', x: 'Each icon opens a <b>mode</b>: World radar, Center, Approach, Ground, Tower, Space launch. A mode opens full screen.', at: '#rail' },
      { t: 'Try it: open the World radar', x: 'Click the globe icon at the top of the left bar.', at: '.rb.task[data-kind=world]', done: () => open('world') },
      { t: 'Split the screen', x: 'The <b>Windows</b> buttons split the screen into 1, 2, 3 or 4 windows. Every window has a menu at its top-left to choose what it shows, and a button to pop it out to a second monitor.', at: '#layouts' },
      { t: 'Try it: two windows', x: 'Click the second Windows button (two side-by-side windows).', at: '#layouts [data-n="2"]', done: () => views.length >= 2 },
      { t: 'Positions you work', x: '<b>You work</b> chooses which controller positions are yours: DEL (clearances), GND (ground), TWR (tower), APP (approach), CTR (center). Positions you do not work are run by AI controllers - you hear them talking when their window is open.', at: '#positions' },
      { t: 'The command box', x: 'Instructions go here. Click a plane first (or start with its callsign), then type e.g. <b>H270 A050</b> = fly heading 270, climb/descend to 5,000 ft. Pilots read back; a green <b>read back</b> tag appears on your line.', at: '#comms' },
      { t: 'Talk instead of typing', x: 'Hold the <b>`</b> key (left of 1) or the microphone button and speak the instruction. You can choose another push-to-talk key or a headset button in Settings &gt; Voice.', at: '#micBtn' },
      { t: 'Search', x: 'Find a flight (callsign, type, from/to) or an airport. Ctrl+F jumps here.', at: '#searchBox' },
      { t: 'Weather and ATIS', x: 'Live weather of your home airport: ATIS letter, wind and altimeter. Hover it for the full report and the runway the wind favours.', at: '#wxChip' },
      { t: 'Settings', x: 'The gear opens Settings: General, Map, Traffic sources, AI, Display, Voice, Updates. The book icon (bottom of the left bar) opens the <b>Learn ATC</b> guide, the cap icon above it these tutorials.', at: '#gear' },
      { t: 'Done!', x: 'Next: try the tutorial for the mode you want to work - Clearance Delivery and Ground are the easiest start.' },
    ] },
    { id: 'world', name: 'World radar', icon: '🌍', about: 'Traffic sources, worldwide real flights, search and tracking, shadow mode', steps: [
      { t: 'Open the World radar', x: 'The World radar shows traffic all over the world.', at: '.rb.task[data-kind=world]', done: () => open('world') },
      { t: 'Colours = sources', x: '<b>Green</b> AI planes (you can control them), <b>cyan</b> VATSIM and <b>amber</b> IVAO (real people flying simulators), <b>magenta</b> real airliners from ADS-B receivers.' },
      { t: 'Traffic for this window', x: 'Settings &gt; Traffic: the <b>2nd box</b> of each source decides what the World radar shows; the 1st box is for the task windows. Example: real flights only on the World radar, AI only in your tower.', at: '#gear' },
      { t: 'Try it: zoom out', x: 'Zoom out with the mouse wheel until you see a whole continent. NIGHTLOOP now scans the world area by area for real flights (it fills up within a few minutes).', done: () => views.some((v) => v.kind === 'world' && v.map.getZoom() < 5) },
      { t: 'Try it: select a plane', x: 'Click any aircraft. Its card shows callsign, type, route, height and speed; its route is drawn on the map.', done: () => !!sel() },
      { t: 'Try it: search a real flight', x: 'Type an airline flight in the search box, e.g. <b>UAL1</b>, <b>BA</b> or <b>DL</b> with a number. After a moment flights from anywhere in the world appear under <b>REAL FLIGHTS WORLDWIDE</b>.', at: '#searchBox', done: () => !!q('#results:not([hidden]) .res') },
      { t: 'Track a flight', x: 'On the card of a magenta (real) flight press <b>Track this flight</b>: it stays updated wherever it is and the World radar follows it. <b>Stop tracking</b> ends it.', at: '#card' },
      { t: 'Shadow mode', x: 'Real and network flights cannot be controlled. <b>Shadow this flight</b> makes an AI copy at the same position, height and speed that you can control - good for practice with real traffic patterns.' },
      { t: 'Done!', x: 'Tip: the round "Fix it" bar at the top warns about conflicts (planes too close) between AI flights and suggests a fix.' },
    ] },
    { id: 'delivery', name: 'Clearance Delivery (DEL)', icon: '📋', about: 'IFR clearances: route, altitude, squawk, departure frequency', steps: [
      { t: 'What Delivery does', x: 'Before engine start, every IFR flight needs a <b>clearance</b>: where it may fly, initial altitude, departure frequency and a <b>squawk code</b> (transponder number). Memory aid: <b>CRAFT</b> - Clearance limit, Route, Altitude, Frequency, Transponder.' },
      { t: 'Try it: work DEL', x: 'Click <b>DEL</b> in "You work" so the clearances are yours.', at: '#positions [data-p=delivery]', done: () => pos('delivery') },
      { t: 'Try it: open Ground', x: 'Clearance Delivery uses the Ground window (same airport). Open it from the left bar.', at: '.rb.task[data-kind=ground]', done: () => open('ground') },
      { t: 'Wait for a call', x: 'Departing flights call: "<i>Clearance, United 123, gate B12, IFR to KJFK, information Bravo, request clearance</i>". They show <b>CLEARANCE?</b> in the Ground list.', at: '.tside' },
      { t: 'Try it: give a clearance', x: 'Select the flight and press <b>Clearance</b> (or type <b>CLR</b>). You can set the initial altitude, cruise level and squawk on the plane card, or type e.g. <b>CLR A050 FL350 SQ4521</b>.', done: () => said(/\b(CLR|CLEARANCE|CD)\b/) },
      { t: 'The read-back', x: 'The pilot reads the clearance back. Check it: altitude, frequency and squawk must be exactly what you said. Then the flight calls Ground for pushback.' },
      { t: 'Squawk codes', x: 'Squawk codes use digits 0-7 only. Never give 7500 (hijack), 7600 (radio failure) or 7700 (emergency) - NIGHTLOOP picks a safe unique code for you if you leave it empty.' },
      { t: 'Done!', x: 'Next: the Ground tutorial - push back and taxi the flight you just cleared.' },
    ] },
    { id: 'ground', name: 'Ground (GND)', icon: '🛞', about: 'Pushback, taxi routes, choosing taxiways by clicking, holding and crossing', steps: [
      { t: 'Try it: work GND', x: 'Click <b>GND</b> in "You work".', at: '#positions [data-p=ground]', done: () => pos('ground') },
      { t: 'Try it: open the Ground window', x: 'Open Ground from the left bar. You see your home airport with gates, taxiways and runways.', at: '.rb.task[data-kind=ground]', done: () => open('ground') },
      { t: 'The Ground list', x: 'The panel lists every flight on the ground and what it wants: <b>AT GATE</b>, <b>READY TO TAXI</b>, <b>HOLDING SHORT</b>... Each row has the buttons for its next step.', at: '.tside' },
      { t: 'Try it: push back', x: 'Select a departure at its gate and press <b>Push back</b> (or type <b>PB</b>). If DEL is yours, it needs a clearance first.', done: () => said(/\bPB\b|PUSH/) },
      { t: 'Taxi the simple way', x: '<b>Taxi</b> (or <b>TAXI</b>) sends the plane to its departure runway on the shortest route; NIGHTLOOP reads the taxiways out phonetically ("via Bravo, Charlie One").' },
      { t: 'Try it: choose the taxiways', x: 'Press <b>Route</b>, then click the taxiway <b>labels</b> on the map in order, then <b>Send</b>. Or type <b>TAXI 10L VIA B A</b>.', done: () => said(/TAXI/) },
      { t: 'Arrivals', x: 'Landed flights call when they vacate the runway: taxi them to a gate with <b>TAXI C17</b> (gate) or the Taxi button.' },
      { t: 'Hold and cross', x: '<b>HOLD</b> stops a plane, <b>CONT</b> continues. A taxi route that crosses a runway stops at the hold line: <b>CROSS</b> (or the Tower does it if Tower is AI).' },
      { t: 'Views', x: 'Settings &gt; Display chooses how airports look: <b>Realistic</b>, <b>Satellite photo</b>, Chart or Radar.' },
      { t: 'Done!', x: 'Next: the Tower tutorial - the departures you taxied are waiting at the runway.' },
    ] },
    { id: 'tower', name: 'Tower (TWR)', icon: '🗼', about: 'Line up, takeoff clearance with wind, landing clearance, go-around, handoff', steps: [
      { t: 'Try it: work TWR', x: 'Click <b>TWR</b> in "You work".', at: '#positions [data-p=tower]', done: () => pos('tower') },
      { t: 'Try it: open the Tower window', x: 'Open Tower from the left bar: runways close up, the final approach and the Tower panel.', at: '.rb.task[data-kind=tower]', done: () => open('tower') },
      { t: 'The Tower panel', x: 'Departures holding short, arrivals on final with their distance, the wind and the runway the wind favours.', at: '.tside' },
      { t: 'Try it: line up and wait', x: 'Select a departure holding short and type <b>LUAW</b> (or press the button): it enters the runway and waits.', done: () => said(/LUAW|LINE UP/) },
      { t: 'Try it: cleared for takeoff', x: 'Type <b>CTO</b>. NIGHTLOOP says the full clearance: "<i>wind 270 at 10, runway 10L, cleared for takeoff</i>". Only one plane on the runway at a time!', done: () => said(/\bCTO\b|TAKEOFF/) },
      { t: 'Hand the departure on', x: 'After takeoff press <b>HO</b>: "<i>contact Departure 125.4</i>". If you forget, NIGHTLOOP does it after a minute.' },
      { t: 'Try it: landing clearance', x: 'Arrivals call you on final. Select one and type <b>CL</b> - cleared to land, with the wind.', done: () => said(/\bCL\b|CLEARED TO LAND/) },
      { t: 'Go around', x: 'If the runway is not clear when an arrival is close: <b>GA</b> (go around). It climbs out and comes back for another approach.' },
      { t: 'Done!', x: 'Next: the Approach tutorial - bring arrivals down to the runway yourself.' },
    ] },
    { id: 'approach', name: 'Approach (APP)', icon: '🎯', about: 'Vectors, descents, speed control, ILS, spacing, handoff to Tower', steps: [
      { t: 'Try it: work APP', x: 'Click <b>APP</b> in "You work".', at: '#positions [data-p=approach]', done: () => pos('approach') },
      { t: 'Try it: open Approach', x: 'Open the Approach window: about 60 NM around the airport, with range rings and the extended runway centrelines.', at: '.rb.task[data-kind=approach]', done: () => open('approach') },
      { t: 'The inbound list', x: 'Arrivals in order with distance and height. Arrivals check in: "<i>Approach, Delta 45, descending FL110, information Bravo</i>".', at: '.tside' },
      { t: 'Try it: give a heading', x: 'Select an arrival and type a heading, e.g. <b>H090</b> (L090 / R090 to choose the turn direction).', done: () => said(/\b[HLR]\d{3}\b/) },
      { t: 'Try it: descend', x: 'Type an altitude, e.g. <b>A040</b> = 4,000 ft. Combine: <b>H090 A040 S210</b>.', done: () => said(/\bA\d{3}\b|\bFL\d{3}\b/) },
      { t: 'Speed', x: '<b>S210</b> = 210 knots, <b>SR</b> = resume normal speed. Slow planes down early to keep 3-5 NM between them on final.' },
      { t: 'Try it: clear the ILS', x: 'Turn the plane to meet the centreline at about 30°, 10-15 NM out, at 3,000-4,000 ft, then type <b>ILS 10L</b> (your runway).', done: () => said(/\bILS\b/) },
      { t: 'Hand off to Tower', x: 'Established on the ILS: <b>HO</b> - "<i>contact Tower 118.3</i>".' },
      { t: 'Separation', x: 'Keep 3 NM or 1,000 ft between planes. If two get too close, a conflict warning appears with a <b>Fix it</b> suggestion.' },
      { t: 'Done!', x: 'Next: Center - the high-level traffic between airports.' },
    ] },
    { id: 'center', name: 'Center (CTR)', icon: '🗺', about: 'En-route traffic, check-ins, directs, flight levels, handoffs', steps: [
      { t: 'Try it: work CTR', x: 'Click <b>CTR</b> in "You work".', at: '#positions [data-p=center]', done: () => pos('center') },
      { t: 'Try it: open Center', x: 'Open the Center window: the big sector with airways, beacons and traffic at flight levels.', at: '.rb.task[data-kind=center]', done: () => open('center') },
      { t: 'Check-ins', x: 'Flights entering your sector check in: "<i>Center, United 22, FL350</i>". The Center panel lists them with their sector times.', at: '.tside' },
      { t: 'Try it: flight levels', x: 'Above 18,000 ft heights are flight levels: <b>FL370</b>. Select a plane and give one.', done: () => said(/\bFL\d{3}\b|\bA\d{3}\b/) },
      { t: 'Try it: direct', x: 'Shorten a route: <b>D KORD</b> (direct to an airport) or <b>D OBK</b> (a radio beacon). <b>RON</b> = back to the flight plan.', done: () => said(/^(\S+\s+)?D\s+\w+|\bRON\b/) },
      { t: 'Descents for arrivals', x: 'Start arrivals down about 100 NM before their airport (FL240, then FL110), then <b>HO</b> to Approach.' },
      { t: 'Done!', x: 'You have seen every ATC position. Try working several at once, e.g. GND + TWR, and listen to the AI Approach and Center.' },
    ] },
    { id: 'voice', name: 'Voice and radio', icon: '🎙', about: 'Push-to-talk, voice commands, phraseology, AI voices', steps: [
      { t: 'Push-to-talk', x: 'Hold the <b>`</b> key or the microphone button while you speak, release to send. Settings &gt; Voice: choose another key, a headset/gamepad button, and the microphone.', at: '#micBtn' },
      { t: 'Try it: say a command', x: 'Select a plane, hold the key and say e.g. "<i>turn left heading two seven zero, descend and maintain five thousand</i>". The words appear and are sent.', done: () => T.cmds.length > 0 && said(/./) },
      { t: 'Phraseology', x: 'Numbers digit by digit ("one two five decimal four"), "niner" for 9, letters with the phonetic alphabet (Alpha, Bravo...). The Learn ATC guide has the full list.' },
      { t: 'AI voices', x: 'Pilots and AI controllers talk with natural voices and a radio sound. Settings &gt; Voice: volume, speed, and "hear the AI controllers of the windows you have open".' },
      { t: 'Done!', x: 'Tip: the Learn ATC guide chapter "Voice commands" lists every phrase NIGHTLOOP understands.' },
    ] },
    { id: 'space', name: 'Space launch', icon: '🚀', about: 'Set-up, countdown and GO/NO-GO poll, ascent, orbit, orbit change, return', steps: [
      { t: 'Try it: open Space launch', x: 'Click the rocket icon in the left bar.', at: '.rb.task[data-kind=space]', done: () => open('space') },
      { t: 'Mission set-up', x: 'Choose a real spaceport, a rocket class, the payload and the orbit height. The panel checks if the rocket is strong enough ("speed capacity" vs. what the orbit needs). Launching east borrows speed from the Earth\'s spin.', at: '.sside' },
      { t: 'Try it: roll out', x: 'Press <b>Roll out to the pad and start the countdown</b>.', at: '#spRoll', done: () => ['count', 'hold', 'flight', 'orbit'].includes(sp().phase) },
      { t: 'Countdown', x: 'T-10:00 counts down; use the time buttons or <b>Skip to T-2:00 hold</b>. The red <b>launch hazard area</b> now shows on every radar window.' },
      { t: 'Try it: GO / NO-GO poll', x: 'At the T-2:00 hold press <b>Poll the team</b>. Every console answers GO or NO-GO - Airspace says NO-GO while aircraft are inside the hazard area.', done: () => !!sp().polled },
      { t: 'Try it: launch', x: 'All GO: <b>Resume the count</b> (or <b>Waive and resume</b>). Watch: ignition at T-3 s, liftoff at T-0.', done: () => sp().phase === 'flight' || sp().phase === 'orbit' },
      { t: 'The ascent', x: 'Watch the HUD: altitude, speed, pitch, g-load, apoapsis (highest point) and periapsis (lowest point). Events: Max-Q, MECO, stage separation, SES-1, fairing. Use 5x/10x to speed up. Untick Autopilot to fly pitch and throttle yourself.', at: '.shud' },
      { t: 'Orbit', x: 'When both apoapsis and periapsis are above the atmosphere you are in <b>orbit</b> (SECO). One orbit at 300 km takes about 90 minutes - use 200x or 1000x.', done: () => sp().phase === 'orbit' },
      { t: 'Change the orbit', x: 'Enter a new height and press <b>Plan and fly the burns</b>: burn 1 stretches the orbit, burn 2 at the far point makes it round (Hohmann transfer).' },
      { t: 'Come home', x: '<b>De-orbit</b>: a backwards burn lowers the orbit into the air, the capsule re-enters, parachutes open, splashdown.' },
      { t: 'Done!', x: 'The Learn ATC guide has the chapter "Space launch: from the pad to orbit" with all terms explained.' },
    ] },
  ];
  window.NL_TUTS = TUTS;

  // ---------- user interface ----------
  const css = document.createElement('style');
  css.textContent = `
  #tutMenu { position: fixed; inset: 0; z-index: 3000; background: rgba(0,0,0,.55); display: flex; align-items: center; justify-content: center; }
  #tutMenu .tm { background: #0d111a; border: 1px solid #2a3245; border-radius: 14px; width: min(760px, 94vw); max-height: 88vh; overflow: auto; padding: 18px 20px; color: #dfe6f2; }
  #tutMenu h2 { margin: 0 0 4px; font-size: 18px; color: #ff6fb1; letter-spacing: 1px; } #tutMenu .sub { color: #8b97ab; font-size: 13px; margin-bottom: 12px; }
  #tutMenu .tg { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 10px; }
  #tutMenu .tc { background: #121827; border: 1px solid #222c40; border-radius: 10px; padding: 10px 12px; cursor: pointer; text-align: left; color: inherit; font: inherit; }
  #tutMenu .tc:hover { border-color: #ff6fb1; } #tutMenu .tc b { display: block; margin: 2px 0 4px; font-size: 14px; } #tutMenu .tc span { color: #8b97ab; font-size: 12px; }
  #tutMenu .tc i { font-style: normal; font-size: 20px; } #tutMenu .tc em { float: right; font-style: normal; color: #39ff6a; font-size: 11px; }
  #tutMenu .tx { float: right; background: none; border: 0; color: #8b97ab; font-size: 22px; cursor: pointer; }
  #tutCard { position: fixed; left: 60px; bottom: 18px; z-index: 2900; width: min(380px, 90vw); background: #0d111a; border: 1px solid #ff6fb1; border-radius: 12px;
    box-shadow: 0 10px 40px rgba(0,0,0,.6); padding: 12px 14px; color: #dfe6f2; font-size: 13px; line-height: 1.45; }
  #tutCard .th { display: flex; justify-content: space-between; align-items: center; font-size: 11px; color: #ff6fb1; letter-spacing: 1px; margin-bottom: 4px; }
  #tutCard h4 { margin: 0 0 6px; font-size: 15px; color: #fff; } #tutCard .tb { display: flex; gap: 6px; margin-top: 10px; align-items: center; }
  #tutCard .tb .sp { flex: 1; } #tutCard .wait { color: #ffcf7a; font-size: 12px; } #tutCard .ok { color: #39ff6a; font-size: 12px; }
  #tutCard .dots { display: flex; gap: 3px; margin-top: 8px; } #tutCard .dots s { width: 14px; height: 3px; background: #2a3245; border-radius: 2px; text-decoration: none; }
  #tutCard .dots s.on { background: #ff6fb1; } #tutCard button { cursor: pointer; }
  #tutRing { position: fixed; z-index: 2800; border: 2px solid #ff6fb1; border-radius: 10px; pointer-events: none; box-shadow: 0 0 0 4px rgba(255,111,177,.25), 0 0 22px rgba(255,111,177,.6);
    transition: all .25s; animation: tutPulse 1.4s infinite; }
  @keyframes tutPulse { 50% { box-shadow: 0 0 0 9px rgba(255,111,177,.08), 0 0 30px rgba(255,111,177,.8); } }`;
  document.head.appendChild(css);

  const doneSet = () => { try { return new Set(JSON.parse(localStorage.getItem('nl_tut_done') || '[]')); } catch (e) { return new Set(); } };
  const markDone = (id) => { try { const s = doneSet(); s.add(id); localStorage.setItem('nl_tut_done', JSON.stringify([...s])); } catch (e) { /* private mode */ } };

  function menu() {
    hook();
    close();
    const d = doneSet();
    const m = document.createElement('div');
    m.id = 'tutMenu';
    m.innerHTML = `<div class="tm"><button class="tx" title="Close">&times;</button><h2>TUTORIALS</h2><div class="sub">Short guided tours with things to try. Pick a mode - the tour points at each part of the screen and waits until you have tried it.</div>
      <div class="tg">${TUTS.map((t) => `<button class="tc" data-id="${t.id}"><i>${t.icon}</i>${d.has(t.id) ? '<em>done ✓</em>' : ''}<b>${t.name}</b><span>${t.about} · ${t.steps.length} steps</span></button>`).join('')}</div></div>`;
    document.body.appendChild(m);
    m.onclick = (e) => { if (e.target === m || e.target.classList.contains('tx')) m.remove(); };
    m.querySelectorAll('.tc').forEach((b) => { b.onclick = () => { m.remove(); start(b.dataset.id); }; });
  }
  function start(id) {
    hook();
    T.cur = TUTS.find((t) => t.id === id); T.step = 0;
    show();
    clearInterval(T.timer);
    T.timer = setInterval(tick, 500);
  }
  function close() {
    clearInterval(T.timer); T.cur = null;
    ['tutCard', 'tutRing'].forEach((i) => { const e = document.getElementById(i); if (e) e.remove(); });
  }
  function show() {
    const tut = T.cur, st = tut.steps[T.step];
    T.since = Date.now(); T.ok = false;
    let c = document.getElementById('tutCard');
    if (!c) { c = document.createElement('div'); c.id = 'tutCard'; document.body.appendChild(c); }
    const last = T.step === tut.steps.length - 1;
    c.innerHTML = `<div class="th"><span>${tut.icon} ${tut.name.toUpperCase()} · ${T.step + 1}/${tut.steps.length}</span><button class="pbtn tclose" title="End tutorial">&times;</button></div>
      <h4>${st.t}</h4><div>${st.x}</div>
      <div class="tb">${T.step ? '<button class="tback">Back</button>' : ''}<span class="sp">${st.done ? '<span class="wait">Waiting for you to try it…</span>' : ''}</span>
      ${st.done ? '<button class="tskip">Skip</button>' : ''}<button class="primary tnext"${st.done ? ' hidden' : ''}>${last ? 'Finish' : 'Next'}</button></div>
      <div class="dots">${tut.steps.map((_, i) => `<s class="${i <= T.step ? 'on' : ''}"></s>`).join('')}</div>`;
    c.querySelector('.tclose').onclick = close;
    const nx = () => { if (last) { markDone(tut.id); close(); try { addLocal(`Tutorial "${tut.name}" finished. More tutorials: the cap icon in the top bar.`, 'event'); } catch (e) { /* */ } } else { T.step++; show(); } };
    c.querySelector('.tnext').onclick = nx;
    const sk = c.querySelector('.tskip'); if (sk) sk.onclick = nx;
    const bk = c.querySelector('.tback'); if (bk) bk.onclick = () => { T.step--; show(); };
    ring();
  }
  function ring() {
    const st = T.cur && T.cur.steps[T.step];
    let r = document.getElementById('tutRing');
    const el = st && st.at ? [...document.querySelectorAll(st.at)].find((e) => e.offsetParent !== null || e.getClientRects().length) : null;
    if (!el) { if (r) r.remove(); return; }
    if (!r) { r = document.createElement('div'); r.id = 'tutRing'; document.body.appendChild(r); }
    const b = el.getBoundingClientRect();
    Object.assign(r.style, { left: b.left - 5 + 'px', top: b.top - 5 + 'px', width: b.width + 10 + 'px', height: b.height + 10 + 'px' });
  }
  function tick() {
    if (!T.cur) return;
    ring();
    const st = T.cur.steps[T.step];
    if (st.done && !T.ok) {
      let ok = false;
      try { ok = !!st.done(); } catch (e) { ok = false; }
      if (ok) {
        T.ok = true;
        const c = document.getElementById('tutCard');
        const w = c && c.querySelector('.wait'); if (w) { w.className = 'ok'; w.textContent = 'Well done ✓'; }
        const sk = c && c.querySelector('.tskip'); if (sk) sk.hidden = true;
        const n = c && c.querySelector('.tnext'); if (n) n.hidden = false;
        setTimeout(() => { if (T.cur && T.cur.steps[T.step] === st) { if (T.step < T.cur.steps.length - 1) { T.step++; show(); } } }, 1300);
      }
    }
  }
  window.NL_TUT_MENU = menu;
  window.NL_TUT_START = start;

  // first visit: offer the tutorials once
  window.addEventListener('load', () => {
    setTimeout(() => {
      hook();
      try {
        if (!localStorage.getItem('nl_tut_offer') && typeof SOLO !== 'undefined' && !SOLO) {
          localStorage.setItem('nl_tut_offer', '1');
          addLocal('New here? Press the cap icon in the left bar for guided tutorials of every mode (World radar, Delivery, Ground, Tower, Approach, Center, Voice, Space).', 'event');
        }
      } catch (e) { /* */ }
    }, 2500);
  });
})();
