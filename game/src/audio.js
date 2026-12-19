// Procedural sound with WebAudio: wind rush tied to airspeed, a variometer
// beep that quickens in a thermal, ring chimes, gust whoosh and touchdown
// thud. No audio files: everything is synthesized, and nothing starts until
// the player first interacts (browser autoplay rules).

export function createAudio() {
  let ctx = null;
  let windGain = null;
  let windFilter = null;
  let varioTimer = 0;

  function ensure() {
    if (ctx) return true;
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
    } catch {
      return false;
    }
    // Looping filtered noise = wind.
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = last * 0.72 + white * 0.28;
      data[i] = last * 1.6;
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 480;
    windFilter.Q.value = 0.6;
    windGain = ctx.createGain();
    windGain.gain.value = 0;
    src.connect(windFilter).connect(windGain).connect(ctx.destination);
    src.start();
    return true;
  }

  function tone(freq, dur, type, gain, slideTo) {
    if (!ensure()) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  return {
    unlock() {
      if (ensure() && ctx.state === 'suspended') ctx.resume();
    },
    // Per-frame: wind loudness/pitch from airspeed, vario beeps in lift.
    update(flight, dt) {
      if (!ctx || !windGain) return;
      const speedFrac = Math.min(1, flight.speed / 55);
      windGain.gain.value = 0.015 + speedFrac * 0.075 + (flight.gustActive ? 0.05 : 0);
      windFilter.frequency.value = 320 + speedFrac * 700;
      if (flight.inThermal && flight.vy > 0.3) {
        varioTimer -= dt;
        if (varioTimer <= 0) {
          tone(660 + flight.vy * 70, 0.09, 'sine', 0.06);
          varioTimer = Math.max(0.14, 0.55 - flight.vy * 0.05);
        }
      }
    },
    ring(centreQuality) {
      tone(880, 0.16, 'sine', 0.12);
      tone(1318, 0.22, 'sine', 0.1);
      if (centreQuality > 0.8) tone(1760, 0.3, 'triangle', 0.1);
    },
    clip() {
      tone(180, 0.2, 'sawtooth', 0.12, 90);
    },
    gust() {
      tone(240, 0.5, 'sine', 0.05, 520);
    },
    stall() {
      tone(440, 0.14, 'square', 0.05);
      tone(440, 0.14, 'square', 0.05);
    },
    touchdown(smooth) {
      tone(smooth ? 320 : 140, 0.25, 'sine', 0.14, 70);
      if (smooth) tone(660, 0.3, 'triangle', 0.08);
    },
    crash() {
      tone(120, 0.6, 'sawtooth', 0.16, 40);
    },
    win() {
      tone(523, 0.18, 'triangle', 0.1);
      tone(659, 0.18, 'triangle', 0.1);
      tone(784, 0.34, 'triangle', 0.12);
    },
  };
}
