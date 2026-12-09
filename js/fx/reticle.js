/**
 * CyberFest 2027 — Native OS Cursor Interaction Audio Feedback.
 * Preserves the default OS cursor everywhere (no custom cursor override).
 */
import { soundFX } from './audio-synth.js';

const INTERACTIVE_SELECTOR = 'a, button, [role="button"], .domain-card, .chal-card, .cf-nav-link';

export function initReticle() {
  let lastHoverTarget = null;

  window.addEventListener(
    'mousemove',
    (e) => {
      const interactive = e.target?.closest?.(INTERACTIVE_SELECTOR) || null;
      if (interactive !== lastHoverTarget) {
        lastHoverTarget = interactive;
        if (interactive) soundFX.hover();
      }
    },
    { passive: true }
  );

  window.addEventListener('mousedown', (e) => {
    if (e.target?.closest?.(INTERACTIVE_SELECTOR)) {
      soundFX.click();
    }
  });
}
