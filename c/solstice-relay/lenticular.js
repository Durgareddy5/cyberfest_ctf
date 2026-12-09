import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  scrambleText,
} from '/c/_shared/mission-core.js';

function unpackBits(b64, len) {
  const bin = atob(b64 || '');
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    const bIdx = i >>> 3;
    if (bIdx < bin.length) out[i] = (bin.charCodeAt(bIdx) >>> (i & 7)) & 1;
  }
  return out;
}

const ctx = await createMissionContext({
  slug: 'solstice-relay',
  node: 'lenticular',
  entryLabel: 'Solar Map',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Lenticular Optical Loupe', 360);

  const rawW = Number(ctx.data.rawWidth || 240);
  const H = Number(ctx.data.height || 28);
  const rawBits = unpackBits(ctx.data.bitsB64, rawW * H);

  const canvas = document.getElementById('lenticular-canvas');
  const g = canvas.getContext('2d');

  const slPitch = document.getElementById('sl-pitch');
  const slPhase = document.getElementById('sl-phase');
  const slSkew = document.getElementById('sl-skew');
  const hudDims = document.getElementById('hud-dims');
  const hudPitch = document.getElementById('hud-pitch');
  const hudPhase = document.getElementById('hud-phase');
  const hudSkew = document.getElementById('hud-skew');

  hudDims.textContent = `${rawW}×${H} px`;

  let mode = 'raw'; // 'raw' | 'loupe'
  let pitch = 4;
  let phase = 0;
  let skew = 0;

  function renderLenticular() {
    hudPitch.textContent = String(pitch);
    hudPhase.textContent = String(phase);
    hudSkew.textContent = `${skew >= 0 ? '+' : ''}${skew}`;

    const CW = canvas.width;
    const CH = canvas.height;
    g.fillStyle = '#030508';
    g.fillRect(0, 0, CW, CH);

    if (mode === 'raw') {
      const sx = CW / rawW;
      const sy = CH / H;
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < rawW; x++) {
          if (rawBits[y * rawW + x]) {
            g.fillStyle = '#9fd3e3';
            g.fillRect(x * sx, y * sy, Math.ceil(sx), Math.ceil(sy));
          }
        }
      }
      return;
    }

    // Optical Loupe mode: sample 1 cylindrical rib column per pitch with row-band skew compensation
    const cols = Math.floor(rawW / pitch);
    const cellW = CW / cols;
    const cellH = CH / H;

    for (let y = 0; y < H; y++) {
      const bandShift = Math.floor(y / 4) * skew;
      for (let cx = 0; cx < cols; cx++) {
        const sub = (((phase + bandShift) % pitch) + pitch) % pitch;
        const physX = cx * pitch + sub;
        if (physX < rawW && rawBits[y * rawW + physX]) {
          g.fillStyle = '#5CE1B8';
          g.fillRect(cx * cellW + 0.5, y * cellH + 0.5, Math.max(1, cellW - 1), Math.max(1, cellH - 1));
        }
      }
    }

    // Subtle vertical lenticular rib sheen
    g.strokeStyle = 'rgba(134, 190, 206, 0.08)';
    g.lineWidth = 1;
    for (let cx = 0; cx <= cols; cx += 5) {
      g.beginPath();
      g.moveTo(cx * cellW, 0);
      g.lineTo(cx * cellW, CH);
      g.stroke();
    }
  }

  function setMode(m) {
    mode = m;
    document.querySelectorAll('#loupe-mode-grp .sr-seg-btn').forEach((b) => b.classList.toggle('is-active', b.dataset.mode === m));
    renderLenticular();
  }

  document.querySelectorAll('#loupe-mode-grp .sr-seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      soundFX.click?.();
      setMode(btn.dataset.mode);
    });
  });

  slPitch.addEventListener('input', () => {
    pitch = Number(slPitch.value);
    if (phase >= pitch) {
      phase = pitch - 1;
      slPhase.value = String(phase);
    }
    slPhase.max = String(pitch - 1);
    setMode('loupe');
  });

  slPhase.addEventListener('input', () => {
    phase = Number(slPhase.value);
    setMode('loupe');
  });

  slSkew.addEventListener('input', () => {
    skew = Number(slSkew.value);
    setMode('loupe');
  });

  slPhase.max = String(pitch - 1);
  renderLenticular();

  document.getElementById('lenticular-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const code = document.getElementById('lent-code-in').value.trim().toUpperCase();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('lenticular-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/solstice-relay?node=lenticular', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { code },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'FHSS Receiver');
      if (res.lentCode) ctx.setNote('LENTICULAR CODE', res.lentCode);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Open Wideband FHSS De-Hopper →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
