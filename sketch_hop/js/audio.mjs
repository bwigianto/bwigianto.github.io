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
      case 'air-hop': {
        const pitch = event.hop >= 2 ? 1.24 : 1.0;
        tone({ type: 'triangle', f0: 420 * pitch, f1: 760 * pitch, duration: 0.13, gain: 0.11 });
        tone({ type: 'sine', f0: 560 * pitch, f1: 920 * pitch, duration: 0.1, gain: 0.06, delay: 0.03 });
        break;
      }
      case 'poo-slip':
        // Silly bubbly toot / splat
        tone({ type: 'sawtooth', f0: 160, f1: 78, duration: 0.19, gain: 0.09 });
        tone({ type: 'sine', f0: 120, f1: 68, duration: 0.15, gain: 0.1, delay: 0.06 });
        break;
      case 'spring-bounce':
        tone({ type: 'sine', f0: 220, f1: 820, duration: 0.24, gain: 0.14 });
        tone({ type: 'triangle', f0: 440, f1: 980, duration: 0.16, gain: 0.07, delay: 0.05 });
        break;
      case 'star-collect': {
        if (event.tier === 'rainbow') {
          [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
            tone({ type: 'sine', f0: f, f1: f * 1.08, duration: 0.19, gain: 0.1, delay: i * 0.035 });
          });
        } else if (event.tier === 'green') {
          tone({ type: 'sine', f0: 659.25, f1: 783.99, duration: 0.15, gain: 0.11 });
          tone({ type: 'triangle', f0: 987.77, f1: 1174.66, duration: 0.18, gain: 0.09, delay: 0.055 });
        } else if (event.tier === 'blue') {
          tone({ type: 'sine', f0: 587.33, f1: 659.25, duration: 0.15, gain: 0.1 });
        } else {
          tone({ type: 'sine', f0: 493.88, f1: 540, duration: 0.11, gain: 0.08 });
        }
        break;
      }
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
