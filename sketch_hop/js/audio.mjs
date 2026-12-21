export function createAudio(initialMuted = false) {
  let muted = Boolean(initialMuted);
  let ctx = null;

  function ensureContext() {
    if (muted) return null;
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!ctx) {
      ctx = new AudioCtx();
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function tone({ type = 'sine', f0, f1 = f0, duration = 0.14, gain = 0.12, delay = 0 }) {
    const c = ensureContext();
    if (!c) return;
    const t0 = c.currentTime + delay;
    const osc = c.createOscillator();
    const amp = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t0);
    if (f1 !== f0) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t0 + duration);
    }
    amp.gain.setValueAtTime(0.0001, t0);
    amp.gain.linearRampToValueAtTime(gain, t0 + 0.012);
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(amp);
    amp.connect(c.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  function playEvent(event) {
    if (muted || !event) return;
    switch (event.type) {
      case 'jump':
        tone({ type: 'triangle', f0: 290, f1: 540, duration: 0.14, gain: 0.12 });
        break;
      case 'double-hop':
        tone({ type: 'triangle', f0: 420, f1: 760, duration: 0.13, gain: 0.11 });
        tone({ type: 'sine', f0: 560, f1: 920, duration: 0.1, gain: 0.06, delay: 0.03 });
        break;
      case 'puddle-slip':
        tone({ type: 'sine', f0: 360, f1: 150, duration: 0.22, gain: 0.11 });
        tone({ type: 'sine', f0: 220, f1: 310, duration: 0.11, gain: 0.07, delay: 0.1 });
        break;
      case 'sticker-bounce':
        tone({ type: 'sine', f0: 240, f1: 680, duration: 0.19, gain: 0.13 });
        tone({ type: 'triangle', f0: 480, f1: 880, duration: 0.12, gain: 0.07, delay: 0.04 });
        break;
      case 'sticker-bump':
        tone({ type: 'sawtooth', f0: 190, f1: 105, duration: 0.15, gain: 0.08 });
        break;
      case 'sticker-smash':
        tone({ type: 'square', f0: 520, f1: 1040, duration: 0.09, gain: 0.08 });
        tone({ type: 'triangle', f0: 780, f1: 1320, duration: 0.14, gain: 0.1, delay: 0.04 });
        break;
      case 'doodle-match': {
        const ring = event.ring || 1;
        const scale = [523.25, 587.33, 659.25, 783.99, 1046.5];
        const freq = scale[Math.min(scale.length - 1, Math.max(0, ring - 1))];
        tone({ type: 'sine', f0: freq, f1: freq * 1.06, duration: 0.18, gain: 0.11 });
        tone({ type: 'triangle', f0: freq * 1.5, f1: freq * 1.5, duration: 0.14, gain: 0.05, delay: 0.04 });
        break;
      }
      case 'doodle-off':
        tone({ type: 'sine', f0: 440, f1: 520, duration: 0.1, gain: 0.07 });
        break;
      case 'boost-dash':
        [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
          tone({ type: 'triangle', f0: f, f1: f * 1.18, duration: 0.28, gain: 0.09, delay: idx * 0.045 });
        });
        break;
      case 'gameover':
        tone({ type: 'triangle', f0: 360, f1: 260, duration: 0.2, gain: 0.1 });
        tone({ type: 'triangle', f0: 250, f1: 160, duration: 0.3, gain: 0.1, delay: 0.14 });
        break;
      default:
        break;
    }
  }

  return {
    unlock() {
      ensureContext();
    },
    isMuted() {
      return muted;
    },
    setMuted(next) {
      muted = Boolean(next);
    },
    toggleMute() {
      muted = !muted;
      if (!muted) ensureContext();
      return muted;
    },
    playEvent,
  };
}
