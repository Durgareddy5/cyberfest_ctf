import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
  escapeHtml,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'chronos-foundry',
  node: 'trace',
  entryLabel: 'Wafer Reticle',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Power Trace CPA Lab', 360);
  document.getElementById('cpa-traces').textContent = String(ctx.data.numTraces || 48);
  document.getElementById('cpa-samples').textContent = String(ctx.data.numSamples || 120);

  const previews = ctx.data.previewTraces || [];
  const select = document.getElementById('scope-trace-select');
  select.innerHTML = previews
    .map((tr) => `<option value="${tr.index}">Trace #${tr.index} · PT ${escapeHtml(tr.ptHex)}</option>`)
    .join('');

  const canvas = document.getElementById('scope-canvas');
  const g2d = canvas.getContext('2d');

  function drawScope(selectedIdx) {
    const w = canvas.width;
    const h = canvas.height;
    g2d.clearRect(0, 0, w, h);

    // Grid lines
    g2d.strokeStyle = 'rgba(134, 190, 206, 0.09)';
    g2d.lineWidth = 1;
    for (let x = 0; x <= w; x += 75) {
      g2d.beginPath();
      g2d.moveTo(x, 0);
      g2d.lineTo(x, h);
      g2d.stroke();
    }
    for (let y = 0; y <= h; y += 48) {
      g2d.beginPath();
      g2d.moveTo(0, y);
      g2d.lineTo(w, y);
      g2d.stroke();
    }

    const mapY = (v) => h / 2 - (v / 3600) * (h * 0.44);

    // Draw background overlay traces faintly
    for (const tr of previews) {
      if (tr.index === selectedIdx) continue;
      g2d.strokeStyle = 'rgba(134, 190, 206, 0.16)';
      g2d.lineWidth = 1;
      g2d.beginPath();
      tr.samples.forEach((v, i) => {
        const x = (i / (tr.samples.length - 1)) * w;
        const y = mapY(v);
        if (i === 0) g2d.moveTo(x, y);
        else g2d.lineTo(x, y);
      });
      g2d.stroke();
    }

    // Draw active trace sharply
    const active = previews.find((t) => t.index === selectedIdx) || previews[0];
    if (active) {
      g2d.strokeStyle = '#5ce1b8';
      g2d.lineWidth = 2;
      g2d.beginPath();
      active.samples.forEach((v, i) => {
        const x = (i / (active.samples.length - 1)) * w;
        const y = mapY(v);
        if (i === 0) g2d.moveTo(x, y);
        else g2d.lineTo(x, y);
      });
      g2d.stroke();

      g2d.font = '500 11px "IBM Plex Mono", monospace';
      g2d.fillStyle = '#86bece';
      g2d.fillText(`CH1 VDD CURRENT · TRACE #${active.index} · PT=0x${active.ptHex}`, 12, 20);
    }
  }

  select.addEventListener('change', () => drawScope(Number(select.value)));
  if (previews.length) drawScope(previews[0].index);

  document.getElementById('btn-dl-traces').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    btn.disabled = true;
    btn.textContent = 'Synthesizing & Downloading power_traces.bin...';
    try {
      const blob = await ctx.missionFetch(ctx.data.downloadUrl, {
        passToken: ctx.passToken,
        binary: true,
      });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'power_traces.bin';
      a.click();
    } catch (err) {
      showToast({ title: 'DOWNLOAD ERROR', message: err.message, severity: 'error' });
    } finally {
      btn.disabled = false;
      btn.textContent = '⬇ Download power_traces.bin';
    }
  });

  document.getElementById('btn-copy-sbox').addEventListener('click', () => {
    navigator.clipboard?.writeText(JSON.stringify(ctx.data.sbox || []));
    showToast({ title: 'COPIED', message: 'Copied 256-byte AES S-Box JSON array.', severity: 'info' });
  });

  document.getElementById('trace-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const aesSubkey = document.getElementById('trace-subkey').value.trim();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('trace-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/chronos-foundry?node=trace', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { aesSubkey },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Galois S-Box');
      if (res.aesSubkeyHex) ctx.setNote('AES SUBKEY', res.aesSubkeyHex);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Galois S-Box Co-Processor →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
