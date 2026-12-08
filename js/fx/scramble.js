/**
 * CyberFest 2027 — Cryptographic Scramble-Decode Typography & Numeric Odometers.
 */

const GLYPHS = '0123456789ABCDEF#$%ΔΞΨΩ/*<>';

export function scrambleText(el, targetText = null, durationMs = 680) {
  if (!el) return;
  const finalStr = targetText !== null ? String(targetText) : (el.dataset.scramble || el.textContent || '');
  const len = finalStr.length;
  const start = performance.now();

  function frame(now) {
    const progress = Math.min(1, (now - start) / durationMs);
    const settledCount = Math.floor(progress * len);
    let out = '';
    for (let i = 0; i < len; i++) {
      const ch = finalStr[i];
      if (ch === ' ' || ch === '\n' || i < settledCount) {
        out += ch;
      } else {
        out += GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
      }
    }
    el.textContent = out;
    if (progress < 1) {
      requestAnimationFrame(frame);
    } else {
      el.textContent = finalStr;
    }
  }
  requestAnimationFrame(frame);
}

export function animateNumber(el, targetVal, suffix = '', durationMs = 700) {
  if (!el) return;
  const from = Number(String(el.dataset.numVal ?? el.textContent).replace(/[^\d.-]/g, '')) || 0;
  const to = Number(targetVal || 0);
  el.dataset.numVal = String(to);
  if (from === to) {
    el.textContent = `${to.toLocaleString('en-IN')}${suffix}`;
    return;
  }
  const start = performance.now();
  function step(now) {
    const t = Math.min(1, (now - start) / durationMs);
    const eased = 1 - Math.pow(1 - t, 3);
    const cur = Math.round(from + (to - from) * eased);
    el.textContent = `${cur.toLocaleString('en-IN')}${suffix}`;
    if (t < 1) requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}

export function initScrollReveals() {
  const els = document.querySelectorAll('.reveal-up, [data-scramble]');
  if (!els.length) return;

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        const el = entry.target;
        el.classList.add('is-visible');
        if (el.hasAttribute('data-scramble') && !el.dataset.scrambledDone) {
          el.dataset.scrambledDone = '1';
          scrambleText(el, el.dataset.scramble || el.textContent);
        }
        observer.unobserve(el);
      });
    },
    { threshold: 0.14 }
  );

  els.forEach((el) => observer.observe(el));
}
