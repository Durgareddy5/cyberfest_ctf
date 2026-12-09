import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'prism-gateway',
  node: 'hpack',
  entryLabel: 'Edge Pipeline',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'HTTP/2 HPACK Stream', 360);

  document.getElementById('btn-dl-h2').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    btn.disabled = true;
    btn.textContent = 'Exporting h2_capture.bin...';
    try {
      const blob = await ctx.missionFetch(ctx.data.downloadUrl, {
        passToken: ctx.passToken,
        binary: true,
      });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'h2_capture.bin';
      a.click();
    } catch (err) {
      showToast({ title: 'DOWNLOAD ERROR', message: err.message, severity: 'error' });
    } finally {
      btn.disabled = false;
      btn.textContent = '⬇ Download h2_capture.bin';
    }
  });

  document.getElementById('hpack-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const hpackToken = document.getElementById('hpack-token').value.trim();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('hpack-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/prism-gateway?node=hpack', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { hpackToken },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'WebAuthn CBOR');
      if (res.hpackToken) ctx.setNote('HPACK TOKEN', res.hpackToken);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter WebAuthn CBOR Attestation →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
