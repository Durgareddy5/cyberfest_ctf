import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
  escapeHtml,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'ring0-atlas',
  node: 'ingress',
  entryLabel: 'AMD64 ABI',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'AMD64 ABI Struct Alignment', 360);

  const fields = ctx.data.fields || [];
  const rawHex = ctx.data.rawStructHex || '';
  const bytes = rawHex.match(/.{1,2}/g) || [];

  const lines = ['struct ring0_frame {'];
  for (const f of fields) {
    if (f.cType === 'char[3]') lines.push(`  char     ${f.name}[3];`);
    else lines.push(`  ${f.cType.padEnd(8, ' ')} ${f.name};`);
  }
  lines.push('};');
  document.getElementById('abi-c-def').textContent = lines.join('\n');

  const marked = new Set();
  const gridEl = document.getElementById('abi-byte-grid');
  const infoEl = document.getElementById('abi-marked-info');

  function renderGrid() {
    gridEl.innerHTML = bytes
      .map(
        (b, idx) => `
          <button type="button" class="byte-cell ${marked.has(idx) ? 'is-marked' : ''}" data-idx="${idx}">
            <span>+${escapeHtml(idx.toString(16).padStart(2, '0'))}</span>
            ${escapeHtml(b.toUpperCase())}
          </button>
        `
      )
      .join('');

    gridEl.querySelectorAll('[data-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const i = Number(btn.dataset.idx);
        if (marked.has(i)) marked.delete(i);
        else marked.add(i);
        soundFX.click?.();
        renderGrid();
      });
    });

    infoEl.textContent = `${marked.size} / ${bytes.length} bytes marked in scratchpad`;
  }

  document.getElementById('btn-copy-abi').addEventListener('click', () => {
    navigator.clipboard?.writeText(JSON.stringify({ fields, rawStructHex: rawHex }, null, 2));
    showToast({ title: 'COPIED', message: 'Copied C struct fields & raw hex JSON.', severity: 'info' });
  });

  document.getElementById('abi-verify-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const structSize = Number(document.getElementById('abi-size').value);
    const activeShaPrefix = document.getElementById('abi-sha').value.trim();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('abi-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/ring0-atlas?node=ingress', {
        method: 'POST',
        body: { structSize, activeShaPrefix },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Page Walk');
      if (res.cr3PhysicalHex) ctx.setNote('CR3 PHYS', res.cr3PhysicalHex);
      if (res.targetVaddrHex) ctx.setNote('TARGET VA', `0x${res.targetVaddrHex}`);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter x86-64 Page Table Walk →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });

  renderGrid();
}
