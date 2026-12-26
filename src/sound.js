// birds and a soft sitar. Browsers allow sound only after the first touch, click or key
export function sound(btn) {
  let ac, master, on = false, wanted = true, booting;
  async function boot() {
    ac = new (window.AudioContext || window.webkitAudioContext)(); master = ac.createGain(); master.gain.value = 0; master.connect(ac.destination);
    await Promise.all([['birds', .95], ['music', .6]].map(async ([n, v]) => {
      const b = await ac.decodeAudioData(await (await fetch(n + '.mp3')).arrayBuffer()), s = ac.createBufferSource(), q = ac.createGain();
      s.buffer = b; s.loop = true; s.loopStart = .25; s.loopEnd = 64.25; q.gain.value = v; s.connect(q).connect(master); s.start(0, .5);
    }));
  }
  async function set(v) {
    wanted = v; booting ??= boot(); if (v) ac.resume(); await booting;
    if (wanted !== v) return; on = v && ac.state === 'running'; btn.setAttribute('aria-pressed', on);
    master.gain.cancelScheduledValues(ac.currentTime); master.gain.setTargetAtTime(on ? 1 : 0, ac.currentTime, on ? .9 : .15);
  }
  const first = e => { if (btn.contains(e.target)) return; stop(); set(true); };
  const ev = ['pointerup', 'touchend', 'keydown', 'click'], stop = () => ev.forEach(n => removeEventListener(n, first));
  ev.forEach(n => addEventListener(n, first, { passive: true }));
  btn.addEventListener('click', () => { stop(); set(!on); });
  document.addEventListener('visibilitychange', () => { if (ac) document.hidden ? ac.suspend() : on && ac.resume(); });
  return () => ({ on, st: ac?.state });
}
