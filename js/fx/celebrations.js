/**
 * CyberFest 2027 — Flag Capture Shatter-Burst, First Blood Overdrive & Live HUD Toasts.
 */
import { soundFX } from './audio-synth.js';

function getToastStack() {
  let stack = document.getElementById('cf-toast-stack');
  if (!stack) {
    stack = document.createElement('div');
    stack.id = 'cf-toast-stack';
    stack.className = 'cf-toast-stack';
    document.body.appendChild(stack);
  }
  return stack;
}

export function showToast({ title, message, severity = 'info', durationMs = 5200 }) {
  const stack = getToastStack();
  const el = document.createElement('div');
  el.className = `cf-toast sev-${severity}`;
  el.innerHTML = `
    <div class="cf-toast-title">
      <span>${escapeHtml(title)}</span>
      <button type="button" aria-label="Dismiss" style="background:none;border:none;color:var(--text-muted);cursor:pointer;font-family:var(--font-mono)">×</button>
    </div>
    <div class="cf-toast-body">${escapeHtml(message)}</div>
  `;
  el.querySelector('button').addEventListener('click', () => el.remove());
  stack.prepend(el);

  if (severity === 'first_blood') soundFX.firstBlood();
  else if (severity === 'urgent' || severity === 'warning') soundFX.broadcast();
  else if (severity === 'success') soundFX.flagCorrect();

  setTimeout(() => {
    el.style.transition = 'opacity 260ms, transform 260ms';
    el.style.opacity = '0';
    el.style.transform = 'translateX(20px)';
    setTimeout(() => el.remove(), 280);
  }, durationMs);
}

export function showFirstBloodOverlay({ teamName, challengeTitle, points, bonus = 0 }) {
  soundFX.firstBlood();
  if (window.__cfLattice) window.__cfLattice.pulse('#E8C56B');

  const wrap = document.createElement('div');
  wrap.className = 'cf-fb-overlay';
  wrap.innerHTML = `
    <div class="cf-fb-card">
      <div class="cf-fb-eyebrow">⚡ FIRST BLOOD CAPTURED ⚡</div>
      <div class="cf-fb-title">${escapeHtml(teamName)}</div>
      <div class="cf-fb-sub">${escapeHtml(challengeTitle)} · +${Number(points)} PTS${bonus ? ` (INCL. +${bonus} FB BONUS)` : ''}</div>
    </div>
  `;
  document.body.appendChild(wrap);
  setTimeout(() => wrap.remove(), 3500);
}

export function triggerFlagBurst(originEl, isFirstBlood = false) {
  const rect = originEl?.getBoundingClientRect?.() || {
    left: window.innerWidth / 2,
    top: window.innerHeight / 2,
    width: 0,
    height: 0,
  };
  const ox = rect.left + rect.width / 2;
  const oy = rect.top + rect.height / 2;

  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:210;';
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = window.innerWidth * dpr;
  canvas.height = window.innerHeight * dpr;
  document.body.appendChild(canvas);

  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const palette = isFirstBlood
    ? ['#E8C56B', '#FFF2C6', '#86BECE', '#F0F0EB']
    : ['#86BECE', '#B4E2EF', '#5CE1B8', '#F0F0EB'];

  const particles = Array.from({ length: isFirstBlood ? 72 : 46 }, () => {
    const angle = Math.random() * Math.PI * 2;
    const speed = 3 + Math.random() * (isFirstBlood ? 11 : 8);
    return {
      x: ox,
      y: oy,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 1.5,
      size: 2.5 + Math.random() * 4.5,
      rot: Math.random() * Math.PI,
      vrot: (Math.random() - 0.5) * 0.25,
      life: 1,
      decay: 0.014 + Math.random() * 0.015,
      color: palette[Math.floor(Math.random() * palette.length)],
    };
  });

  let ringR = 12;
  let ringAlpha = 0.9;

  if (window.__cfLattice) window.__cfLattice.pulse(isFirstBlood ? '#E8C56B' : '#5CE1B8');

  function step() {
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

    if (ringAlpha > 0.02) {
      ringR += 12;
      ringAlpha *= 0.9;
      ctx.strokeStyle = isFirstBlood ? '#E8C56B' : '#86BECE';
      ctx.globalAlpha = ringAlpha;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(ox, oy, ringR, 0, Math.PI * 2);
      ctx.stroke();
    }

    let alive = 0;
    for (const p of particles) {
      p.x += p.vx;
      p.y += p.vy;
      p.vx *= 0.96;
      p.vy = p.vy * 0.96 + 0.16;
      p.rot += p.vrot;
      p.life -= p.decay;
      if (p.life <= 0) continue;
      alive += 1;

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.65);
      ctx.restore();
    }

    if (alive > 0 || ringAlpha > 0.02) {
      requestAnimationFrame(step);
    } else {
      canvas.remove();
    }
  }
  requestAnimationFrame(step);
}

export function showConfirmDialog({
  eyebrow = 'CONFIRM ACTION',
  title = 'Are you sure?',
  message = '',
  detailLabel = '',
  detailValue = '',
  badge = '',
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'amber', // 'amber' | 'danger' | 'ice'
} = {}) {
  return new Promise((resolve) => {
    const existing = document.getElementById('cf-confirm-overlay');
    if (existing) existing.remove();

    const confirmBtnClass =
      tone === 'danger' ? 'cf-btn cf-btn-sm cf-danger' : tone === 'ice' ? 'cf-btn cf-btn-sm cf-ice-btn' : 'cf-btn cf-btn-sm cf-amber-btn';

    const overlay = document.createElement('div');
    overlay.id = 'cf-confirm-overlay';
    overlay.className = 'cf-confirm-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.innerHTML = `
      <div class="cf-confirm-dialog tone-${escapeHtml(tone)}">
        <div class="cf-confirm-top">
          <span class="cf-confirm-eyebrow">${escapeHtml(eyebrow)}</span>
          ${badge ? `<span class="cf-confirm-badge">${escapeHtml(badge)}</span>` : ''}
        </div>
        <div class="cf-confirm-title">${escapeHtml(title)}</div>
        ${message ? `<p class="cf-confirm-msg">${escapeHtml(message)}</p>` : ''}
        ${
          detailLabel || detailValue
            ? `<div class="cf-confirm-detail"><span class="muted">${escapeHtml(detailLabel)}</span><strong>${escapeHtml(detailValue)}</strong></div>`
            : ''
        }
        <div class="cf-confirm-actions">
          <button type="button" class="cf-btn cf-btn-sm cf-ghost" data-dialog-cancel>${escapeHtml(cancelLabel)}</button>
          <button type="button" class="${confirmBtnClass}" data-dialog-confirm>${escapeHtml(confirmLabel)}</button>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);
    soundFX.click?.();

    const cancelBtn = overlay.querySelector('[data-dialog-cancel]');
    const confirmBtn = overlay.querySelector('[data-dialog-confirm]');

    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      document.removeEventListener('keydown', onKeyDown);
      overlay.classList.remove('is-open');
      setTimeout(() => overlay.remove(), 190);
      resolve(result);
    };

    const onKeyDown = (ev) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        finish(false);
      }
    };

    cancelBtn.addEventListener('click', () => {
      soundFX.click?.();
      finish(false);
    });
    confirmBtn.addEventListener('click', () => {
      soundFX.click?.();
      finish(true);
    });
    overlay.addEventListener('click', (ev) => {
      if (ev.target === overlay) finish(false);
    });
    document.addEventListener('keydown', onKeyDown);

    requestAnimationFrame(() => {
      overlay.classList.add('is-open');
      confirmBtn.focus();
    });
  });
}

export function showPromptDialog({
  eyebrow = 'INPUT REQUIRED',
  title = 'Enter Value',
  message = '',
  badge = '',
  fields = [{ name: 'value', label: 'Value', defaultValue: '', placeholder: '', type: 'text', required: true }],
  confirmLabel = 'Submit',
  cancelLabel = 'Cancel',
  tone = 'ice', // 'ice' | 'amber' | 'danger'
} = {}) {
  return new Promise((resolve) => {
    const existing = document.getElementById('cf-confirm-overlay');
    if (existing) existing.remove();

    const confirmBtnClass =
      tone === 'danger' ? 'cf-btn cf-btn-sm cf-danger' : tone === 'amber' ? 'cf-btn cf-btn-sm cf-amber-btn' : 'cf-btn cf-btn-sm cf-ice-btn';

    const fieldsHtml = fields
      .map(
        (f, i) => `
        <div style="margin-top:${i === 0 ? 16 : 12}px">
          <label class="cf-label" for="cf-prompt-field-${i}">${escapeHtml(f.label || f.name)}</label>
          <input
            id="cf-prompt-field-${i}"
            name="${escapeHtml(f.name)}"
            type="${escapeHtml(f.type || 'text')}"
            class="cf-input mono"
            value="${escapeHtml(f.defaultValue ?? '')}"
            placeholder="${escapeHtml(f.placeholder || '')}"
            autocomplete="off"
            ${f.required !== false ? 'required' : ''}
          />
        </div>
      `
      )
      .join('');

    const overlay = document.createElement('div');
    overlay.id = 'cf-confirm-overlay';
    overlay.className = 'cf-confirm-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.innerHTML = `
      <form class="cf-confirm-dialog tone-${escapeHtml(tone)}" data-prompt-form>
        <div class="cf-confirm-top">
          <span class="cf-confirm-eyebrow">${escapeHtml(eyebrow)}</span>
          ${badge ? `<span class="cf-confirm-badge">${escapeHtml(badge)}</span>` : ''}
        </div>
        <div class="cf-confirm-title">${escapeHtml(title)}</div>
        ${message ? `<p class="cf-confirm-msg">${escapeHtml(message)}</p>` : ''}
        ${fieldsHtml}
        <div class="cf-confirm-actions">
          <button type="button" class="cf-btn cf-btn-sm cf-ghost" data-dialog-cancel>${escapeHtml(cancelLabel)}</button>
          <button type="submit" class="${confirmBtnClass}" data-dialog-confirm>${escapeHtml(confirmLabel)}</button>
        </div>
      </form>
    `;

    document.body.appendChild(overlay);
    soundFX.click?.();

    const form = overlay.querySelector('[data-prompt-form]');
    const cancelBtn = overlay.querySelector('[data-dialog-cancel]');
    const firstInput = overlay.querySelector('input');

    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      document.removeEventListener('keydown', onKeyDown);
      overlay.classList.remove('is-open');
      setTimeout(() => overlay.remove(), 190);
      resolve(result);
    };

    const onKeyDown = (ev) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        finish(null);
      }
    };

    cancelBtn.addEventListener('click', () => {
      soundFX.click?.();
      finish(null);
    });
    overlay.addEventListener('click', (ev) => {
      if (ev.target === overlay) finish(null);
    });
    form.addEventListener('submit', (ev) => {
      ev.preventDefault();
      soundFX.click?.();
      const out = {};
      fields.forEach((f, i) => {
        const el = overlay.querySelector(`#cf-prompt-field-${i}`);
        out[f.name] = el ? el.value : '';
      });
      finish(out);
    });
    document.addEventListener('keydown', onKeyDown);

    requestAnimationFrame(() => {
      overlay.classList.add('is-open');
      if (firstInput) {
        firstInput.focus();
        firstInput.select();
      }
    });
  });
}

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
