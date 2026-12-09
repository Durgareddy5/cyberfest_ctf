import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'chronos-foundry',
  node: 'gates',
  entryLabel: 'Wafer Reticle',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Combinational Gate Netlist', 360);
  document.getElementById('gate-count').textContent = String(ctx.data.gateCount || '--');
  document.getElementById('gate-target').textContent = `0x${ctx.data.targetOutHex || '--'}`;

  document.getElementById('btn-dl-netlist').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    btn.disabled = true;
    btn.textContent = 'Exporting chronos_netlist.json...';
    try {
      const blob = await ctx.missionFetch(ctx.data.downloadUrl, {
        passToken: ctx.passToken,
        binary: true,
      });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'chronos_netlist.json';
      a.click();
    } catch (err) {
      showToast({ title: 'DOWNLOAD ERROR', message: err.message, severity: 'error' });
    } finally {
      btn.disabled = false;
      btn.textContent = '⬇ Download chronos_netlist.json';
    }
  });

  document.getElementById('gate-probe-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const inputHex = document.getElementById('gate-probe-in').value.trim();
    const outEl = document.getElementById('gate-probe-out');
    const btn = document.getElementById('gate-probe-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/chronos-foundry?node=gates&action=probe', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { inputHex },
      });
      soundFX.click?.();
      outEl.style.color = res.matchesTarget ? 'var(--mint)' : 'var(--ice-bright)';
      outEl.textContent = `IN 0x${res.inputHex}  ==>  OUT 0x${res.outputHex}  ${res.matchesTarget ? '[EXACT TARGET MATCH!]' : `[TARGET 0x${ctx.data.targetOutHex}]`}`;
    } catch (err) {
      soundFX.flagWrong();
      outEl.style.color = 'var(--crimson)';
      outEl.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });

  document.getElementById('gate-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const gateKey = document.getElementById('gate-key-input').value.trim();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('gate-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/chronos-foundry?node=gates', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { gateKey },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'BootROM');
      if (res.gateKeyHex) ctx.setNote('GATE KEY', res.gateKeyHex);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Chronos-16 BootROM →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
