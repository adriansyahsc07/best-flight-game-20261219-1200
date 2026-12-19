// audio.js — procedural sound, no files: twin-engine drone that follows the
// throttles, wind that rises with airspeed, ash grit on the airframe, and short
// cues for rings, drops, warnings and the graded touchdown.

export function createAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineGain = null;
  let windGain = null;
  let gritGain = null;

  function ensureStarted() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    const master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);

    // Twin props: two detuned saws through a lowpass, beating against each other.
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 420;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineFilter.connect(engineGain).connect(master);
    engineOsc = [0, 7].map((detune) => {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = 62;
      osc.detune.value = detune;
      osc.connect(engineFilter);
      osc.start();
      return osc;
    });

    const noiseBuffer = makeNoiseBuffer(ctx);
    const wind = ctx.createBufferSource();
    wind.buffer = noiseBuffer;
    wind.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 900;
    windGain = ctx.createGain();
    windGain.gain.value = 0;
    wind.connect(windFilter).connect(windGain).connect(master);
    wind.start();

    const grit = ctx.createBufferSource();
    grit.buffer = noiseBuffer;
    grit.loop = true;
    grit.playbackRate.value = 1.7;
    const gritFilter = ctx.createBiquadFilter();
    gritFilter.type = 'highpass';
    gritFilter.frequency.value = 3200;
    gritGain = ctx.createGain();
    gritGain.gain.value = 0;
    grit.connect(gritFilter).connect(gritGain).connect(master);
    grit.start();
    createAudio.master = master;
    return true;
  }

  function makeNoiseBuffer(audioCtx) {
    const buffer = audioCtx.createBuffer(1, audioCtx.sampleRate * 2, audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    let seed = 1234567;
    for (let i = 0; i < data.length; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      data[i] = seed / 2147483648 - 1;
    }
    return buffer;
  }

  // Called every frame with the live flight state.
  function updateEngineSound(plane, flying) {
    if (!ctx) return;
    const t = ctx.currentTime;
    const rpm = flying ? 0.25 + plane.throttle * 0.95 : 0;
    engineOsc.forEach((osc) => osc.frequency.setTargetAtTime(48 + rpm * 88, t, 0.08));
    engineGain.gain.setTargetAtTime(flying ? 0.05 + plane.throttle * 0.11 : 0, t, 0.1);
    windGain.gain.setTargetAtTime(flying ? Math.min(0.16, plane.speedKt / 1400) : 0, t, 0.15);
    gritGain.gain.setTargetAtTime(flying ? (plane.inAsh || 0) * 0.13 : 0, t, 0.1);
  }

  function tone(freq, seconds, type = 'sine', gain = 0.16, slideTo = null) {
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + seconds);
    g.gain.setValueAtTime(gain, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + seconds);
    osc.connect(g).connect(createAudio.master);
    osc.start();
    osc.stop(ctx.currentTime + seconds + 0.02);
  }

  return {
    ensureStarted,
    updateEngineSound,
    ringChime() { tone(880, 0.22); setTimeout(() => tone(1318, 0.3), 90); },
    crateAway() { tone(420, 0.35, 'triangle', 0.14, 180); },
    warningBeep() { tone(1180, 0.13, 'square', 0.07); },
    touchdownThud(grade) {
      tone(grade === 'PERFECT' ? 190 : 110, 0.4, 'sine', 0.3, 52);
      if (grade === 'PERFECT') setTimeout(() => tone(784, 0.35), 160);
      if (grade === 'GEAR DAMAGE') tone(2400, 0.5, 'sawtooth', 0.06, 700);
    },
    refitClunk() { tone(160, 0.18, 'triangle', 0.22, 80); setTimeout(() => tone(660, 0.2), 110); },
    divertAlarm() { tone(980, 0.16, 'square', 0.09); setTimeout(() => tone(980, 0.16, 'square', 0.09), 220); },
  };
}
