/**
 * CyberFest 2027 — Zero-Dependency Web Audio Procedural Synth Engine.
 * Produces crisp, subtle sci-fi tactile UI & competition sounds offline.
 */

const STORAGE_KEY = 'cf27_sound_enabled';

class SoundSynth {
  constructor() {
    this.ctx = null;
    this.enabled = localStorage.getItem(STORAGE_KEY) === '1';
    this.listeners = new Set();
  }

  ensureCtx() {
    if (!this.enabled) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  isEnabled() {
    return this.enabled;
  }

  toggle() {
    this.enabled = !this.enabled;
    localStorage.setItem(STORAGE_KEY, this.enabled ? '1' : '0');
    if (this.enabled) {
      this.ensureCtx();
      this.tone(520, 0.06, 'sine', 0.045);
      setTimeout(() => this.tone(780, 0.09, 'sine', 0.04), 55);
    }
    this.listeners.forEach((fn) => fn(this.enabled));
    return this.enabled;
  }

  onChange(fn) {
    this.listeners.add(fn);
    fn(this.enabled);
    return () => this.listeners.delete(fn);
  }

  tone(freq, duration = 0.08, type = 'sine', gainVal = 0.05, delay = 0) {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainVal, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  hover() {
    this.tone(920, 0.028, 'sine', 0.014);
  }

  click() {
    this.tone(420, 0.04, 'triangle', 0.032);
    this.tone(680, 0.035, 'sine', 0.018, 0.02);
  }

  key() {
    this.tone(620 + Math.random() * 140, 0.022, 'square', 0.01);
  }

  hintUnlock() {
    this.tone(440, 0.08, 'triangle', 0.038, 0);
    this.tone(587.3, 0.09, 'sine', 0.036, 0.07);
    this.tone(880, 0.16, 'sine', 0.034, 0.15);
  }

  flagCorrect() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, idx) => {
      this.tone(f, 0.22, 'triangle', 0.05, idx * 0.07);
    });
  }

  firstBlood() {
    const chord = [261.63, 392.0, 523.25, 659.25, 783.99, 1046.5, 1318.5];
    chord.forEach((f, idx) => {
      this.tone(f, 0.38, idx < 2 ? 'sawtooth' : 'triangle', 0.045, idx * 0.06);
    });
  }

  flagWrong() {
    this.tone(185, 0.12, 'sawtooth', 0.042, 0);
    this.tone(145, 0.18, 'sawtooth', 0.04, 0.09);
  }

  broadcast() {
    this.tone(740, 0.09, 'sine', 0.04, 0);
    this.tone(988, 0.14, 'sine', 0.045, 0.11);
  }
}

export const soundFX = new SoundSynth();

export function bindSoundToggleButton(btn) {
  if (!btn) return;
  const update = (on) => {
    btn.classList.toggle('is-on', on);
    btn.setAttribute('aria-pressed', String(on));
    btn.innerHTML = on
      ? `<span style="color:var(--ice)">◉</span> SFX ON`
      : `<span>◎</span> SFX OFF`;
  };
  soundFX.onChange(update);
  btn.addEventListener('click', () => soundFX.toggle());
}
