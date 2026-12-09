import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'dns-labyrinth',
  node: 'wire',
  entryLabel: 'CIDR LPM',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'RFC 1035 DNS Wire Capture', 360);
  document.getElementById('wire-apex').textContent = ctx.data.zoneApex || '--';

  document.getElementById('btn-dl-dns').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    btn.disabled = true;
    btn.textContent = 'Exporting dns_capture.bin...';
    try {
      const blob = await ctx.missionFetch(ctx.data.downloadUrl, {
        passToken: ctx.passToken,
        binary: true,
      });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'dns_capture.bin';
      a.click();
    } catch (err) {
      showToast({ title: 'DOWNLOAD ERROR', message: err.message, severity: 'error' });
    } finally {
      btn.disabled = false;
      btn.textContent = '⬇ Download dns_capture.bin';
    }
  });

  document.getElementById('wire-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const dnsWireToken = document.getElementById('wire-token').value.trim();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('wire-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/dns-labyrinth?node=wire', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { dnsWireToken },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'TLS 1.3');
      if (res.dnsWireToken) ctx.setNote('DNS WIRE TOKEN', res.dnsWireToken);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter TLS 1.3 ClientHello Parser →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
