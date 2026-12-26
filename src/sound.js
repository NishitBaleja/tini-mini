// Birds and a soft sitar, as soon as the site opens. Where the browser forbids sound before a touch,
// a glowing sign waits on the picture of the room: one touch opens the room and starts the music.
export function sound(btn, gate) {
  let on = false, wanted = true, enter; const entered = new Promise(r => { enter = r; });
  if (navigator.audioSession) try { navigator.audioSession.type = 'playback'; } catch { /* older iPhones */ }
  const ac = new (window.AudioContext || window.webkitAudioContext)(), master = ac.createGain(); master.gain.value = 0; master.connect(ac.destination);
  const loaded = Promise.all([['birds', .95], ['music', .6]].map(async ([n, v]) => {
    const b = await ac.decodeAudioData(await (await fetch(n + '.mp3')).arrayBuffer()), s = ac.createBufferSource(), q = ac.createGain();
    s.buffer = b; s.loop = true; s.loopStart = .25; s.loopEnd = 64.25; q.gain.value = v; s.connect(q).connect(master); s.start(0, .5);
  })).catch(e => console.error('sound', e));
  function show() {
    on = wanted && ac.state === 'running'; btn.setAttribute('aria-pressed', on);
    master.gain.cancelScheduledValues(ac.currentTime); master.gain.setTargetAtTime(on ? 1 : 0, ac.currentTime, on ? .7 : .15);
  }
  ac.addEventListener('statechange', () => { show(); if (ac.state === 'running') open(); });
  const ev = ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'];
  const touch = e => { if (!btn.contains(e.target) && wanted) ac.resume().catch(() => {}); };            // stays until the sound really runs
  ev.forEach(n => addEventListener(n, touch, { passive: true, capture: true }));
  function open() { ev.forEach(n => removeEventListener(n, touch, { capture: true })); gate.classList.remove('wait'); gate.inert = true; enter(); }
  for (const n of ['wheel', 'touchmove']) gate.addEventListener(n, e => e.preventDefault(), { passive: false });
  gate.addEventListener('click', () => { ac.resume().catch(() => {}); setTimeout(open, 500); });          // the room opens even if a device has no sound
  btn.addEventListener('click', () => { wanted = !on; if (wanted) ac.resume().catch(() => {}); show(); });
  document.addEventListener('visibilitychange', () => { document.hidden ? ac.suspend() : (on || wanted) && ac.resume().catch(() => {}); });
  ac.resume().catch(() => {}); if (ac.state === 'running') { show(); open(); } else setTimeout(() => { if (ac.state !== 'running') { gate.classList.add('wait'); gate.focus({ preventScroll: true }); } }, 350);
  return { entered, loaded, get state() { return { on, st: ac.state, gate: gate.classList.contains('wait') }; } };
}
