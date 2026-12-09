import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'phantom-mesh',
  node: 'pcap',
  entryLabel: 'Crossbar Matrix',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Backbone Capture', 360);

  document.getElementById('btn-dl-pcap').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    btn.textContent = 'Synthesizing & Downloading .pcap...';
    try {
      const blob = await ctx.missionFetch(ctx.data.downloadUrl, {
        passToken: ctx.passToken,
        binary: true,
      });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'backbone_capture.pcap';
      a.click();
    } catch (err) {
      showToast({ title: 'DOWNLOAD ERROR', message: err.message, severity: 'error' });
    } finally {
      btn.disabled = false;
      btn.textContent = '⬇ Download backbone_capture.pcap';
    }
  });

  document.getElementById('pcap-verify-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const blobSha256 = document.getElementById('pcap-sha').value.trim();
    const blobIv = document.getElementById('pcap-iv').value.trim();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('pcap-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/phantom-mesh?node=pcap', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { blobSha256, blobIv },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Keystream Oracle');
      if (res.blobIv) ctx.setNote('BLOB IV', res.blobIv);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Stream Keystream Oracle →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
