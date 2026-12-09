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
  node: 'firmware',
  entryLabel: 'Wafer Reticle',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Chronos-16 BootROM', 360);
  document.getElementById('rom-size').textContent = `${ctx.data.romSizeBytes || '--'} bytes`;
  document.getElementById('rom-ins').textContent = String(ctx.data.instructionCount || '--');
  document.getElementById('rom-rodata').textContent = String(ctx.data.rodataWordsCount || '--');

  document.getElementById('btn-dl-rom').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    btn.disabled = true;
    btn.textContent = 'Exporting chronos_rom.bin...';
    try {
      const blob = await ctx.missionFetch(ctx.data.downloadUrl, {
        passToken: ctx.passToken,
        binary: true,
      });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'chronos_rom.bin';
      a.click();
    } catch (err) {
      showToast({ title: 'DOWNLOAD ERROR', message: err.message, severity: 'error' });
    } finally {
      btn.disabled = false;
      btn.textContent = '⬇ Download chronos_rom.bin';
    }
  });

  const probeHistory = [];
  const tbody = document.getElementById('rom-probe-tbody');

  function renderProbes() {
    tbody.innerHTML = probeHistory
      .map(
        (p) => `
          <tr>
            <td class="ice">${escapeHtml(p.opcodeHex)}</td>
            <td>0x${escapeHtml(p.r0In)}</td>
            <td>0x${escapeHtml(p.r1In)}</td>
            <td>0x${escapeHtml(p.immIn)}</td>
            <td class="mint">0x${escapeHtml(p.r0Out)}</td>
          </tr>
        `
      )
      .join('');
  }

  document.getElementById('rom-probe-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const opcode = Number(document.getElementById('probe-op').value);
    const r0 = document.getElementById('probe-r0').value.trim();
    const r1 = document.getElementById('probe-r1').value.trim();
    const imm16 = document.getElementById('probe-imm').value.trim();
    const btn = document.getElementById('rom-probe-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/chronos-foundry?node=firmware&action=probe', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { opcode, r0, r1, imm16 },
      });
      probeHistory.unshift(res);
      if (probeHistory.length > 25) probeHistory.pop();
      renderProbes();
      soundFX.click?.();
    } catch (err) {
      soundFX.flagWrong();
      showToast({ title: 'PROBE ERROR', message: err.message, severity: 'error' });
    } finally {
      btn.disabled = false;
    }
  });

  document.getElementById('rom-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const bootPasscode = document.getElementById('rom-passcode').value.trim();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('rom-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/chronos-foundry?node=firmware', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { bootPasscode },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Power Trace');
      if (res.bootPasscodeHex) ctx.setNote('BOOT PASSCODE', res.bootPasscodeHex);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Power Trace CPA Lab →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
