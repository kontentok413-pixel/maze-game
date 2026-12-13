// Procedural WebAudio sound effects engine with zero external audio assets.

export function createAudio() {
  let ctx = null;
  let muted = false;

  function ensureContext() {
    if (muted) return null;
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      ctx = new AudioCtx();
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function tone(freq, duration, type = 'sine', gain = 0.08, endFreq = null, delay = 0) {
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime + delay;
    const osc = c.createOscillator();
    const amp = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }
    amp.gain.setValueAtTime(0.0001, now);
    amp.gain.exponentialRampToValueAtTime(gain, now + 0.012);
    amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(amp);
    amp.connect(c.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  function playStep(combo = 0) {
    tone(145 + Math.min(40, combo * 4), 0.045, 'triangle', 0.035, 95);
  }

  function playShard(combo = 1) {
    const base = 520 + Math.min(8, combo) * 45;
    tone(base, 0.11, 'sine', 0.08, base * 1.25);
    tone(base * 1.5, 0.12, 'triangle', 0.05, base * 1.75, 0.04);
  }

  function playKey() {
    tone(440, 0.14, 'triangle', 0.09);
    tone(659.25, 0.16, 'sine', 0.09, null, 0.07);
    tone(880, 0.24, 'sine', 0.1, null, 0.14);
  }

  function playSwitch() {
    tone(320, 0.12, 'square', 0.05, 640);
    tone(640, 0.16, 'triangle', 0.06, 780, 0.08);
  }

  function playSonar() {
    tone(980, 0.42, 'sine', 0.09, 340);
    tone(1460, 0.3, 'sine', 0.04, 520, 0.06);
  }

  function playDash() {
    tone(260, 0.18, 'sawtooth', 0.06, 760);
    tone(520, 0.14, 'sine', 0.06, 1020, 0.03);
  }

  function playWarp() {
    tone(340, 0.22, 'sine', 0.08, 920);
    tone(680, 0.25, 'triangle', 0.06, 1280, 0.05);
  }

  function playHit() {
    tone(180, 0.22, 'sawtooth', 0.12, 65);
    tone(120, 0.28, 'square', 0.07, 48, 0.04);
  }

  function playDeadEnd() {
    tone(110, 0.18, 'triangle', 0.05, 78);
  }

  function playBeacon() {
    tone(740, 0.1, 'sine', 0.05, 880);
  }

  function playFloorClear() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, idx) => {
      tone(f, 0.22, 'triangle', 0.09, null, idx * 0.075);
    });
  }

  function playGameOver() {
    const notes = [330, 277.18, 220, 146.83];
    notes.forEach((f, idx) => {
      tone(f, 0.25, 'sawtooth', 0.07, f * 0.88, idx * 0.1);
    });
  }

  function toggleMute() {
    muted = !muted;
    return muted;
  }

  function isMuted() {
    return muted;
  }

  return {
    unlock: ensureContext,
    playStep,
    playShard,
    playKey,
    playSwitch,
    playSonar,
    playDash,
    playWarp,
    playHit,
    playDeadEnd,
    playBeacon,
    playFloorClear,
    playGameOver,
    toggleMute,
    isMuted,
  };
}
