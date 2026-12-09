import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  scrambleText,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'phantom-mesh',
  node: 'topology',
  entryLabel: 'Crossbar Matrix',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'BGP Policy Constraints', 360);

  const policy = ctx.data.policy || {};
  document.getElementById('pol-endpoints').textContent = `${policy.src || 'R00'} → ${policy.dst || 'R13'}`;
  document.getElementById('pol-hops').textContent = `≤ ${policy.maxHops ?? '--'} hops`;
  document.getElementById('pol-bw').textContent = `≥ ${policy.minBandwidthMbps ?? '--'} Mbps`;
  document.getElementById('pol-asns').textContent = Array.isArray(policy.blacklistedAsns)
    ? policy.blacklistedAsns.map((a) => `AS${a}`).join(', ')
    : '--';

  document.getElementById('topology-verify-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const pathNodes = document.getElementById('topo-path').value.trim();
    const totalLatency = Number(document.getElementById('topo-latency').value);
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('topo-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/phantom-mesh?node=topology', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { pathNodes, totalLatency },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Mesh Core');
      if (res.pathString) ctx.setNote('OPTIMAL PATH', res.pathString);
      if (res.totalLatency !== undefined) ctx.setNote('TOTAL LATENCY', `${res.totalLatency} ms`);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Mesh Core Handshake →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
