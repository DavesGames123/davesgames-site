// ============================================================================
//  pages/typewriter/sound.js — synthesized typewriter sounds (WebAudio, no files)
// ----------------------------------------------------------------------------
//  Nothing plays until unlock() runs inside a user gesture. All sounds are
//  noise bursts and short tones with a little random variation.
//
//  GREP MAP
//    grep -n 'clack'    a letter key    grep -n 'thunk'  the space bar
//    grep -n 'zip'      carriage return  grep -n 'bell'   the margin bell
//    grep -n 'lockClick' a locked key
// ============================================================================
export function createSound() {
  let ctx = null, master = null, noiseBuf = null, muted = false;
  const rnd = (a, b) => a + Math.random() * (b - a);
  function unlock() {
    try {
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return false;
        ctx = new AC(); master = ctx.createGain(); master.gain.value = muted ? 0 : 0.8; master.connect(ctx.destination);
        noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
        const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    } catch (e) { return false; }
  }
  const ready = () => ctx && ctx.state === 'running' && !muted;
  function burst(t, { freq, q = 1, dur = 0.05, gain = 0.5, type = 'bandpass' }) {
    const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    s.connect(f); f.connect(g); g.connect(master); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
  }
  function tone(t, { freq, to, dur = 0.1, gain = 0.4, type = 'sine' }) {
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
  }
  return {
    unlock,
    get muted() { return muted; },
    setMuted(m) { muted = !!m; if (master) master.gain.value = muted ? 0 : 0.8; },
    clack(pressure = 0.7, delay = 0) { // slug hits the platen, delay seconds from now
      if (!ready()) return; const t = ctx.currentTime + delay, v = 0.55 + pressure * 0.6;
      burst(t, { freq: rnd(2200, 3600), q: rnd(0.8, 1.6), dur: rnd(0.025, 0.04), gain: 0.5 * v });
      burst(t, { freq: rnd(700, 1100), q: 0.9, dur: 0.05, gain: 0.35 * v });
      tone(t, { freq: rnd(150, 210), to: 70, dur: 0.07, gain: 0.35 * v, type: 'triangle' });
      burst(t + 0.045, { freq: rnd(3500, 5000), q: 2, dur: 0.012, gain: 0.12 });   // key returns
    },
    thunk() {                          // space bar
      if (!ready()) return; const t = ctx.currentTime;
      tone(t, { freq: rnd(95, 120), to: 55, dur: 0.13, gain: 0.55, type: 'triangle' });
      burst(t, { freq: 500, q: 0.7, dur: 0.06, gain: 0.35 });
    },
    zip(seconds = 0.4) {               // carriage return: ratchet, then the stop
      if (!ready()) return; const t = ctx.currentTime, n = Math.max(6, Math.floor(seconds * 55));
      for (let i = 0; i < n; i++) burst(t + (i / n) * seconds, { freq: 2400 + i * 18, q: 3, dur: 0.014, gain: 0.16 });
      burst(t, { freq: 900, q: 0.5, dur: seconds, gain: 0.07, type: 'highpass' });
      const e = t + seconds;
      tone(e, { freq: 130, to: 45, dur: 0.16, gain: 0.7, type: 'triangle' });
      burst(e, { freq: 1200, q: 0.8, dur: 0.07, gain: 0.5 });
    },
    bell() {
      if (!ready()) return; const t = ctx.currentTime;
      for (const [f, g, d] of [[2093, 0.28, 1.3], [3135, 0.16, 0.9], [5230, 0.08, 0.5]]) tone(t, { freq: f, dur: d, gain: g });
      burst(t, { freq: 6000, q: 4, dur: 0.01, gain: 0.1 });
    },
    lockClick() {
      if (!ready()) return; const t = ctx.currentTime;
      burst(t, { freq: 1800, q: 2, dur: 0.015, gain: 0.3 }); tone(t, { freq: 240, to: 160, dur: 0.03, gain: 0.2, type: 'square' });
    },
    ding() { },
  };
}
