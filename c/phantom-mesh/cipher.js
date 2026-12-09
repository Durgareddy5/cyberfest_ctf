import {
  createMissionContext,
  soundFX,
  triggerFlagBurst,
  showToast,
  scrambleText,
  escapeHtml,
} from '/c/_shared/mission-core.js';

const ctx = await createMissionContext({
  slug: 'phantom-mesh',
  node: 'cipher',
  entryLabel: 'Crossbar Matrix',
});

if (ctx) {
  scrambleText(document.getElementById('node-heading'), 'Stream Keystream Oracle', 360);

  const maxWords = Number(ctx.data.oracleWindowWords || 12);
  document.getElementById('cipher-modulus').textContent = ctx.data.modulus || '4294967291';
  document.getElementById('cipher-window-max').textContent = String(maxWords - 1);

  const oracleIdxEl = document.getElementById('oracle-idx');
  oracleIdxEl.max = String(maxWords - 1);

  const resultsByIndex = new Map();
  const tbody = document.getElementById('oracle-tbody');
  const statusEl = document.getElementById('oracle-status');
  const copyBtn = document.getElementById('oracle-copy-btn');

  function renderOracleRows() {
    const sorted = [...resultsByIndex.values()].sort((a, b) => a.wordIndex - b.wordIndex);
    if (!sorted.length) {
      tbody.innerHTML =
        '<tr><td colspan="4" class="muted">No oracle queries yet. Probe individual words or sweep the preamble window.</td></tr>';
      copyBtn.disabled = true;
      return;
    }
    copyBtn.disabled = false;
    tbody.innerHTML = sorted
      .map((r) => {
        const decVal = parseInt(r.ciphertextHex, 16) >>> 0;
        return `
          <tr>
            <td>k[${escapeHtml(String(r.wordIndex))}]</td>
            <td>0x${escapeHtml(r.plaintextHex)}</td>
            <td class="ice">0x${escapeHtml(r.ciphertextHex)}</td>
            <td>${escapeHtml(String(decVal))}</td>
          </tr>
        `;
      })
      .join('');
  }

  async function queryWord(wordIndex, plaintextHex) {
    return ctx.missionFetch('/api/challenges/phantom-mesh?node=cipher&action=oracle', {
      method: 'POST',
      passToken: ctx.passToken,
      body: { wordIndex, plaintextHex },
    });
  }

  document.getElementById('oracle-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const wordIndex = Number(oracleIdxEl.value);
    const plaintextHex = document.getElementById('oracle-pt').value.trim().toLowerCase().replace(/^0x/, '');
    const btn = document.getElementById('oracle-probe-btn');
    btn.disabled = true;
    statusEl.style.color = 'var(--text-muted)';
    statusEl.textContent = `Querying oracle word ${wordIndex}...`;
    try {
      const res = await queryWord(wordIndex, plaintextHex);
      resultsByIndex.set(res.wordIndex, res);
      renderOracleRows();
      soundFX.click?.();
      statusEl.style.color = 'var(--mint)';
      statusEl.textContent = `✓ word[${res.wordIndex}] -> 0x${res.ciphertextHex}`;
      if (wordIndex < maxWords - 1) oracleIdxEl.value = String(wordIndex + 1);
    } catch (err) {
      soundFX.flagWrong();
      statusEl.style.color = 'var(--crimson)';
      statusEl.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });

  document.getElementById('oracle-sweep-btn').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    const probeBtn = document.getElementById('oracle-probe-btn');
    btn.disabled = true;
    probeBtn.disabled = true;
    statusEl.style.color = 'var(--ice)';
    try {
      for (let i = 0; i < maxWords; i++) {
        statusEl.textContent = `Sweeping preamble window... (${i + 1}/${maxWords})`;
        const res = await queryWord(i, '00000000');
        resultsByIndex.set(res.wordIndex, res);
        renderOracleRows();
      }
      soundFX.flagCorrect();
      statusEl.style.color = 'var(--mint)';
      statusEl.textContent = `✓ Captured all ${maxWords} preamble keystream words (0..${maxWords - 1}).`;
    } catch (err) {
      soundFX.flagWrong();
      statusEl.style.color = 'var(--crimson)';
      statusEl.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
      probeBtn.disabled = false;
    }
  });

  copyBtn.addEventListener('click', () => {
    const sorted = [...resultsByIndex.values()].sort((a, b) => a.wordIndex - b.wordIndex);
    const payload = JSON.stringify(
      {
        modulus: Number(ctx.data.modulus || 4294967291),
        words: sorted.map((r) => ({
          index: r.wordIndex,
          plaintextHex: r.plaintextHex,
          ciphertextHex: r.ciphertextHex,
          uint32: parseInt(r.ciphertextHex, 16) >>> 0,
        })),
      },
      null,
      2
    );
    navigator.clipboard?.writeText(payload);
    showToast({ title: 'COPIED', message: `Copied ${sorted.length} oracle words as JSON.`, severity: 'info' });
  });

  document.getElementById('cipher-verify-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const verifyTag = document.getElementById('cipher-verify-tag').value.trim();
    const fb = document.getElementById('node-feedback');
    const btn = document.getElementById('cipher-verify-btn');
    btn.disabled = true;
    try {
      const res = await ctx.missionFetch('/api/challenges/phantom-mesh?node=cipher', {
        method: 'POST',
        passToken: ctx.passToken,
        body: { verifyTag },
      });
      if (!res.verified) {
        soundFX.flagWrong();
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${res.message}`;
        return;
      }
      ctx.unlockNextNode(res.nextNode, res.passToken, res.nextUrl, 'BGP Policy');
      if (res.cipherVerifyTag) ctx.setNote('VERIFY TAG', res.cipherVerifyTag);
      ctx.renderVisitedChips();
      soundFX.flagCorrect();
      triggerFlagBurst(btn, false);
      fb.style.color = 'var(--mint)';
      fb.textContent = `✓ ${res.message}`;
      ctx.showNextGateway(res.nextUrl, 'Enter BGP Policy Constraints →');
    } catch (err) {
      soundFX.flagWrong();
      fb.style.color = 'var(--crimson)';
      fb.textContent = `✕ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
