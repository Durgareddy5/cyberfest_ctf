import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  scrambleText,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'parallax-vault',
  node: 'ingress',
  entryLabel: 'Starfield',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Anamorphic Starfield', 360);

  const points = Array.isArray(ctx.data.points) ? ctx.data.points : [];
  const initYaw = Number(ctx.data.initYawDeg ?? 15);
  const initPitch = Number(ctx.data.initPitchDeg ?? 10);

  let yawDeg = initYaw;
  let pitchDeg = initPitch;
  let velYaw = 0;
  let velPitch = 0;

  const canvas = document.getElementById('starfield-canvas');
  const stage = document.getElementById('starfield-stage');
  const g = canvas.getContext('2d');
  const hudYaw = document.getElementById('hud-yaw');
  const hudPitch = document.getElementById('hud-pitch');
  const hudCount = document.getElementById('hud-count');
  const sensSlider = document.getElementById('orbit-sens');

  hudCount.textContent = String(points.length);

  let dragging = false;
  let lastX = 0;
  let lastY = 0;

  function clampPitch(p) {
    return Math.max(-85, Math.min(85, p));
  }

  function normYaw(y) {
    return ((y % 360) + 360) % 360;
  }

  stage.addEventListener('pointerdown', (e) => {
    dragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
    velYaw = 0;
    velPitch = 0;
    stage.style.cursor = 'grabbing';
    stage.setPointerCapture?.(e.pointerId);
  });

  stage.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    const mult = Number(sensSlider.value) / 165;
    velYaw = -dx * mult;
    velPitch = dy * mult;
    yawDeg = normYaw(yawDeg + velYaw);
    pitchDeg = clampPitch(pitchDeg + velPitch);
  });

  const endDrag = () => {
    dragging = false;
    stage.style.cursor = 'grab';
  };
  stage.addEventListener('pointerup', endDrag);
  stage.addEventListener('pointercancel', endDrag);

  window.addEventListener('keydown', (e) => {
    if (document.activeElement && ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;
    const step = e.shiftKey ? 0.5 : 2.0;
    if (e.key === 'ArrowLeft') { e.preventDefault(); yawDeg = normYaw(yawDeg - step); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); yawDeg = normYaw(yawDeg + step); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); pitchDeg = clampPitch(pitchDeg + step); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); pitchDeg = clampPitch(pitchDeg - step); }
  });

  document.getElementById('btn-reset-view').addEventListener('click', () => {
    yawDeg = initYaw;
    pitchDeg = initPitch;
    velYaw = 0;
    velPitch = 0;
  });

  function renderFrame() {
    if (!dragging) {
      if (Math.abs(velYaw) > 0.004 || Math.abs(velPitch) > 0.004) {
        yawDeg = normYaw(yawDeg + velYaw);
        pitchDeg = clampPitch(pitchDeg + velPitch);
        velYaw *= 0.91;
        velPitch *= 0.91;
      }
    }

    hudYaw.textContent = `${yawDeg.toFixed(1)}°`;
    hudPitch.textContent = `${pitchDeg.toFixed(1)}°`;

    const W = canvas.width;
    const H = canvas.height;
    const cx = W * 0.5;
    const cy = H * 0.5;
    const scale = Math.min(W, H) * 0.44;

    g.fillStyle = '#030508';
    g.fillRect(0, 0, W, H);

    // Subtle orbital reticle rings
    g.strokeStyle = 'rgba(134, 190, 206, 0.08)';
    g.lineWidth = 1;
    g.beginPath();
    g.arc(cx, cy, scale * 0.96, 0, Math.PI * 2);
    g.stroke();
    g.beginPath();
    g.moveTo(cx - 14, cy);
    g.lineTo(cx + 14, cy);
    g.moveTo(cx, cy - 14);
    g.lineTo(cx, cy + 14);
    g.stroke();

    const yaw = (yawDeg * Math.PI) / 180;
    const pitch = (pitchDeg * Math.PI) / 180;

    const fx = Math.cos(pitch) * Math.sin(yaw);
    const fy = Math.sin(pitch);
    const fz = Math.cos(pitch) * Math.cos(yaw);

    const rx = Math.cos(yaw);
    const rz = -Math.sin(yaw);

    const ux = -Math.sin(pitch) * Math.sin(yaw);
    const uy = Math.cos(pitch);
    const uz = -Math.sin(pitch) * Math.cos(yaw);

    // Project points via exact orthographic viewing basis
    const projected = new Array(points.length);
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      const sx = p[0] * rx + p[2] * rz;
      const sy = p[0] * ux + p[1] * uy + p[2] * uz;
      const sz = p[0] * fx + p[1] * fy + p[2] * fz;
      projected[i] = { x: cx + sx * scale, y: cy - sy * scale, z: sz };
    }

    // Back-to-front depth sort
    projected.sort((a, b) => a.z - b.z);

    for (let i = 0; i < projected.length; i++) {
      const pt = projected[i];
      const depthNorm = Math.max(0, Math.min(1, (pt.z + 2.0) / 4.0));
      const radius = 1.7 + depthNorm * 1.9;
      const alpha = 0.28 + depthNorm * 0.72;

      g.beginPath();
      g.arc(pt.x, pt.y, radius * 2.1, 0, Math.PI * 2);
      g.fillStyle = `rgba(134, 190, 206, ${(alpha * 0.16).toFixed(3)})`;
      g.fill();

      g.beginPath();
      g.arc(pt.x, pt.y, radius, 0, Math.PI * 2);
      g.fillStyle = `rgba(220, 244, 252, ${alpha.toFixed(3)})`;
      g.fill();
    }

    requestAnimationFrame(renderFrame);
  }

  requestAnimationFrame(renderFrame);

  document.getElementById('ingress-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const code = document.getElementById('star-code-in').value.trim().toUpperCase();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('ingress-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/parallax-vault?node=ingress', {
        method: 'POST',
        body: { code },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Kinetic Field');
      if (res.constellationCode) ctx.setNote('STARFIELD CODE', res.constellationCode);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Kinetic Strobe Field →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
