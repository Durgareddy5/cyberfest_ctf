import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'blackbox-telemetry',
  node: 'image',
  entryLabel: 'Flash Sectors',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Optical Frame Forensics', 360);

  let cachedBlob = null;
  let cachedUrl = null;

  async function ensurePngBlob() {
    if (cachedBlob) return cachedBlob;
    cachedBlob = await ctx.missionFetch(ctx.data.downloadUrl, {
      passToken: ctx.passToken,
      binary: true,
    });
    cachedUrl = URL.createObjectURL(cachedBlob);
    return cachedBlob;
  }

  // Render authenticated PNG preview inline
  ensurePngBlob()
    .then(() => {
      const box = document.getElementById('png-preview-box');
      box.innerHTML = '';
      const img = document.createElement('img');
      img.src = cachedUrl;
      img.alt = 'Optical Horizon Frame';
      box.appendChild(img);
    })
    .catch(() => {
      document.getElementById('png-preview-box').innerHTML =
        '<span class="font-mono muted" style="font-size:0.72rem">Preview unavailable — download file</span>';
    });

  document.getElementById('btn-dl-png').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    btn.disabled = true;
    btn.textContent = 'Downloading optical_frame.png...';
    try {
      await ensurePngBlob();
      const a = document.createElement('a');
      a.href = cachedUrl;
      a.download = 'optical_frame.png';
      a.click();
    } catch (err) {
      showToast({ title: 'DOWNLOAD ERROR', message: err.message, severity: 'error' });
    } finally {
      btn.disabled = false;
      btn.textContent = '⬇ Download optical_frame.png';
    }
  });

  document.getElementById('image-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const frameToken = document.getElementById('image-token').value.trim();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('image-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/blackbox-telemetry?node=image', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { frameToken },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'MicroFS Disk');
      if (res.frameToken) ctx.setNote('FRAME TOKEN', res.frameToken);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter MicroFS Disk Carving →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
