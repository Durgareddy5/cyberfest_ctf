import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'blackbox-telemetry',
  node: 'memory',
  entryLabel: 'Flash Sectors',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Volatile RAM Heap Dump', 360);
  if (ctx.data.ramSizeBytes) {
    document.getElementById('ram-size').textContent = `${Number(ctx.data.ramSizeBytes).toLocaleString()} bytes`;
  }
  if (ctx.data.baseVaddrHex) {
    document.getElementById('ram-base').textContent = ctx.data.baseVaddrHex;
  }

  document.getElementById('btn-dl-ram').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    btn.disabled = true;
    btn.textContent = 'Exporting flight_ram.dmp...';
    try {
      const blob = await ctx.missionFetch(ctx.data.downloadUrl, {
        passToken: ctx.passToken,
        binary: true,
      });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'flight_ram.dmp';
      a.click();
    } catch (err) {
      showToast({ title: 'DOWNLOAD ERROR', message: err.message, severity: 'error' });
    } finally {
      btn.disabled = false;
      btn.textContent = '⬇ Download flight_ram.dmp';
    }
  });

  document.getElementById('memory-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const ramEvidenceHash = document.getElementById('ram-hash').value.trim();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('memory-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/blackbox-telemetry?node=memory', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { ramEvidenceHash },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Evidence Seal');
      if (res.ramEvidenceHash) ctx.setNote('RAM HASH', res.ramEvidenceHash);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Chain-of-Custody Seal →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
