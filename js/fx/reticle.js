/**
 * CyberFest 2027 — Custom Bird Emblem Cursor.
 * Tracks at exact 1:1 native OS cursor speed (zero lerp lag) using the original CyberFest emblem.
 */
import { soundFX } from './audio-synth.js';

const INTERACTIVE_SELECTOR = 'a, button, [role="button"], .domain-card, .chal-card, .cf-nav-link';
const TEXT_INPUT_SELECTOR = 'input, textarea, select';

export function initReticle() {
  const finePointer = window.matchMedia('(pointer: fine)').matches;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!finePointer || reducedMotion) return;

  document.body.classList.add('has-reticle');

  const cursor = document.createElement('div');
  cursor.className = 'cf-bird-cursor';
  cursor.innerHTML = `<img src="/assets/cyberfest-emblem.webp" alt="" draggable="false" />`;
  document.body.appendChild(cursor);

  let lastHoverTarget = null;

  window.addEventListener(
    'mousemove',
    (e) => {
      // Exact 1:1 native pointer tracking (zero interpolation lag)
      cursor.style.transform = `translate3d(${e.clientX}px, ${e.clientY}px, 0) translate(-50%, -50%)`;

      const overText = Boolean(e.target?.closest?.(TEXT_INPUT_SELECTOR));
      cursor.style.opacity = overText ? '0' : '1';

      const interactive = e.target?.closest?.(INTERACTIVE_SELECTOR) || null;
      if (interactive !== lastHoverTarget) {
        lastHoverTarget = interactive;
        cursor.classList.toggle('is-hover', Boolean(interactive));
        if (interactive) soundFX.hover();
      }
    },
    { passive: true }
  );

  document.addEventListener('mouseleave', () => {
    cursor.style.opacity = '0';
  });

  window.addEventListener('mousedown', (e) => {
    cursor.classList.add('is-down');
    const ring = document.createElement('div');
    ring.className = 'cf-click-ring';
    ring.style.left = `${e.clientX}px`;
    ring.style.top = `${e.clientY}px`;
    document.body.appendChild(ring);
    setTimeout(() => ring.remove(), 480);
    if (e.target?.closest?.(INTERACTIVE_SELECTOR)) {
      soundFX.click();
    }
  });

  window.addEventListener('mouseup', () => {
    cursor.classList.remove('is-down');
  });
}
