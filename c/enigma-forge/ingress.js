import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  scrambleText,
  escapeHtml,
} from '/c/_shared/mission-core.js';

const ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

const ctx = await createMissionContext({
  slug: 'enigma-forge',
  node: 'ingress',
  entryLabel: 'Cipher Disk',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Concentric Brass Cipher Disk', 360);

  const wiringA = String(ctx.data.wiringA || ALPHA);
  const wiringB = String(ctx.data.wiringB || ALPHA);
  const cipherText = String(ctx.data.cipherText || '');

  let shiftA = 0;
  let shiftB = 0;
  let animA = 0;
  let animB = 0;

  const canvas = document.getElementById('disk-canvas');
  const g = canvas.getContext('2d');
  const slA = document.getElementById('sl-rot-a');
  const slB = document.getElementById('sl-rot-b');
  const hudA = document.getElementById('hud-rot-a');
  const hudB = document.getElementById('hud-rot-b');
  const ribbon = document.getElementById('decoder-ribbon');

  function updateRibbon() {
    slA.value = String(shiftA);
    slB.value = String(shiftB);
    hudA.textContent = String(shiftA);
    hudB.textContent = String(shiftB);

    ribbon.innerHTML = cipherText
      .split('')
      .map((ch, i) => {
        const isEven = i % 2 === 0;
        const w = isEven ? wiringA : wiringB;
        const sh = isEven ? shiftA : shiftB;
        const q = w.indexOf(ch);
        const dec = q >= 0 ? ALPHA[(q - sh + 26) % 26] : ch;
        return `
          <div class="ef-ribbon-cell ${isEven ? 'is-even' : 'is-odd'}">
            <span class="c-raw">${escapeHtml(ch)}</span>
            <span class="c-dec ${isEven ? 'amber' : 'ice'}">${escapeHtml(dec)}</span>
          </div>
        `;
      })
      .join('');
  }

  function setShift(which, val) {
    const n = ((val % 26) + 26) % 26;
    if (which === 'a') shiftA = n;
    else shiftB = n;
    soundFX.click?.();
    updateRibbon();
  }

  slA.addEventListener('input', () => setShift('a', Number(slA.value)));
  slB.addEventListener('input', () => setShift('b', Number(slB.value)));
  document.getElementById('btn-a-dec').addEventListener('click', () => setShift('a', shiftA - 1));
  document.getElementById('btn-a-inc').addEventListener('click', () => setShift('a', shiftA + 1));
  document.getElementById('btn-b-dec').addEventListener('click', () => setShift('b', shiftB - 1));
  document.getElementById('btn-b-inc').addEventListener('click', () => setShift('b', shiftB + 1));
  document.getElementById('btn-zero-rotors').addEventListener('click', () => {
    shiftA = 0; shiftB = 0; updateRibbon();
  });

  updateRibbon();

  function drawRingLetters(cx, cy, radius, letters, angleOffset, color, fontSize) {
    const step = (Math.PI * 2) / 26;
    g.fillStyle = color;
    g.font = `600 ${fontSize}px "IBM Plex Mono", monospace`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (let i = 0; i < 26; i++) {
      const a = -Math.PI / 2 + i * step + angleOffset;
      const x = cx + Math.cos(a) * radius;
      const y = cy + Math.sin(a) * radius;
      g.save();
      g.translate(x, y);
      g.rotate(a + Math.PI / 2);
      g.fillText(letters[i], 0, 0);
      g.restore();
    }
  }

  function renderDisk() {
    let da = shiftA - animA;
    if (da > 13) da -= 26;
    if (da < -13) da += 26;
    animA = ((animA + da * 0.22) % 26 + 26) % 26;

    let db = shiftB - animB;
    if (db > 13) db -= 26;
    if (db < -13) db += 26;
    animB = ((animB + db * 0.22) % 26 + 26) % 26;

    const W = canvas.width;
    const H = canvas.height;
    const cx = W * 0.5;
    const cy = H * 0.5;

    g.fillStyle = '#030508';
    g.fillRect(0, 0, W, H);

    // Fixed Outer Stator Ring (A..Z)
    g.beginPath(); g.arc(cx, cy, 198, 0, Math.PI * 2);
    g.fillStyle = '#0c0f15'; g.fill();
    g.strokeStyle = 'rgba(240, 240, 235, 0.25)'; g.lineWidth = 1.6; g.stroke();
    drawRingLetters(cx, cy, 178, ALPHA, 0, '#d8e0e6', 13);

    // Rotor A Ring (Amber Brass)
    g.beginPath(); g.arc(cx, cy, 155, 0, Math.PI * 2);
    g.fillStyle = '#15120c'; g.fill();
    g.strokeStyle = 'rgba(240, 180, 90, 0.55)'; g.lineWidth = 1.8; g.stroke();
    drawRingLetters(cx, cy, 134, wiringA, -(animA * Math.PI * 2) / 26, '#F0B45A', 12);

    // Rotor B Ring (Ice Steel)
    g.beginPath(); g.arc(cx, cy, 111, 0, Math.PI * 2);
    g.fillStyle = '#0a1218'; g.fill();
    g.strokeStyle = 'rgba(134, 190, 206, 0.55)'; g.lineWidth = 1.8; g.stroke();
    drawRingLetters(cx, cy, 90, wiringB, -(animB * Math.PI * 2) / 26, '#86BECE', 11);

    // Center hub + top alignment marker
    g.beginPath(); g.arc(cx, cy, 52, 0, Math.PI * 2);
    g.fillStyle = '#05070b'; g.fill();
    g.strokeStyle = 'rgba(232, 197, 107, 0.35)'; g.lineWidth = 1.4; g.stroke();
    g.fillStyle = '#e8c56b';
    g.font = '700 10px "IBM Plex Mono", monospace';
    g.textAlign = 'center';
    g.fillText('FORGE', cx, cy - 5);
    g.fillStyle = '#86BECE';
    g.font = '500 9px "IBM Plex Mono", monospace';
    g.fillText('DUAL-ROTOR', cx, cy + 10);

    // Top 12-o'clock index triangle
    g.fillStyle = '#5CE1B8';
    g.beginPath();
    g.moveTo(cx, 10);
    g.lineTo(cx - 7, 22);
    g.lineTo(cx + 7, 22);
    g.closePath();
    g.fill();

    requestAnimationFrame(renderDisk);
  }
  requestAnimationFrame(renderDisk);

  document.getElementById('ingress-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const code = document.getElementById('rotor-code-in').value.trim().toUpperCase();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('ingress-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/enigma-forge?node=ingress', {
        method: 'POST',
        body: { code },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Polarizer');
      if (res.rotorCode) ctx.setNote('ROTOR SUFFIX', res.rotorCode);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Malus Optical Polarizer →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
