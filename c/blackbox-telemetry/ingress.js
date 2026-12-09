import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
  escapeHtml,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'blackbox-telemetry',
  node: 'ingress',
  entryLabel: 'Flash Sectors',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Flash Sector Chain', 360);

  const sectors = ctx.data.sectors || [];
  let bayOrder = []; // up to 6 sectorId strings

  const bayEl = document.getElementById('sector-bay');
  const poolEl = document.getElementById('sector-pool');
  const countLabel = document.getElementById('bay-count-label');

  function formatHexSpaced(hex) {
    return (hex.match(/.{1,2}/g) || []).join(' ').toUpperCase();
  }

  function render() {
    bayEl.innerHTML = Array.from({ length: 6 }, (_, i) => {
      const sid = bayOrder[i];
      if (!sid) {
        return `<div class="bay-slot" data-slot="${i}"><span class="muted">SLOT ${i + 1}</span><span class="muted" style="font-size:0.65rem">EMPTY</span></div>`;
      }
      const secObj = sectors.find((s) => s.sectorId === sid);
      const prevByte = secObj ? secObj.hex.slice(6, 8).toUpperCase() : '--';
      const crcByte = secObj ? secObj.hex.slice(30, 32).toUpperCase() : '--';
      return `
        <button type="button" class="bay-slot is-filled" data-remove="${i}">
          <span class="ice" style="font-weight:600">${escapeHtml(sid)}</span>
          <span class="muted" style="font-size:0.64rem">prev:${prevByte} crc:${crcByte}</span>
        </button>
      `;
    }).join('');

    bayEl.querySelectorAll('[data-remove]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.remove);
        bayOrder.splice(idx, 1);
        soundFX.click?.();
        render();
      });
    });

    const chosenSet = new Set(bayOrder);
    poolEl.innerHTML = sectors
      .map((s) => {
        const disabled = chosenSet.has(s.sectorId) || bayOrder.length >= 6;
        return `
          <button type="button" class="sector-card" data-sid="${escapeHtml(s.sectorId)}" ${disabled ? 'disabled' : ''}>
            <div style="display:flex;justify-content:space-between;align-items:center">
              <span class="font-mono ice" style="font-size:0.8rem;font-weight:600">SECTOR ${escapeHtml(s.sectorId)}</span>
              <span class="font-mono muted" style="font-size:0.68rem">16 BYTES</span>
            </div>
            <div class="sector-hex">${escapeHtml(formatHexSpaced(s.hex))}</div>
          </button>
        `;
      })
      .join('');

    poolEl.querySelectorAll('[data-sid]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (bayOrder.length >= 6) return;
        bayOrder.push(btn.dataset.sid);
        soundFX.click?.();
        render();
      });
    });

    countLabel.textContent = `${bayOrder.length} / 6 slots loaded`;
  }

  document.getElementById('btn-clear-bay').addEventListener('click', () => {
    bayOrder = [];
    soundFX.click?.();
    render();
  });

  document.getElementById('btn-copy-sectors').addEventListener('click', () => {
    navigator.clipboard?.writeText(JSON.stringify(sectors, null, 2));
    showToast({ title: 'COPIED', message: 'Copied all 8 raw flash sectors JSON.', severity: 'info' });
  });

  document.getElementById('btn-verify-chain').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    const fb = document.getElementById('node-feedback');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/blackbox-telemetry?node=ingress', {
        method: 'POST',
        body: { sectorOrder: bayOrder },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'Optical Frame');
      if (res.flightId) ctx.setNote('FLIGHT ID', res.flightId);
      if (res.imageXorKeyHex) ctx.setNote('IMAGE XOR KEY', `0x${res.imageXorKeyHex}`);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter Optical Frame Forensics →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });

  render();
}
