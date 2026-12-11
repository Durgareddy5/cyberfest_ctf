import {
  injectBrandEmblems,
  startISTFooterClock,
  formatCountdownParts,
  formatTimeAgo,
  renderStatusPill,
} from '../common.js';
import { initLattice } from '../fx/lattice-canvas.js';
import { initReticle } from '../fx/reticle.js';
import { initScrollReveals } from '../fx/scramble.js';
import { bindSoundToggleButton } from '../fx/audio-synth.js';
import { escapeHtml } from '../fx/celebrations.js';
import { initTerminal } from '../terminal.js';
import { createRefreshLoop } from '../refresh-loop.js';
import { requestJSON } from '../request.js';

injectBrandEmblems();
startISTFooterClock();
bindSoundToggleButton(document.getElementById('cf-sfx-btn'));
initLattice('ambient');
initReticle();
initScrollReveals();
initTerminal({ prompt: 'telemetry@cyberfest27:~$' });

// Projector mode support (?projector=1)
const params = new URLSearchParams(window.location.search);
let projectorOn = params.get('projector') === '1';

function applyProjectorMode(on) {
  projectorOn = on;
  document.body.classList.toggle('projector-mode', on);
  document.getElementById('btn-exit-projector').style.display = on ? 'inline-flex' : 'none';
  requestAnimationFrame(() => drawProgressionChart());
}
applyProjectorMode(projectorOn);

document.getElementById('btn-projector')?.addEventListener('click', () => applyProjectorMode(true));
document.getElementById('btn-exit-projector')?.addEventListener('click', () => applyProjectorMode(false));

const CHART_COLORS = [
  '#E8C56B',
  '#86BECE',
  '#5CE1B8',
  '#FF6B8A',
  '#B69CFF',
  '#F0B45A',
  '#6CE5FF',
  '#FF9B6A',
  '#A5F07A',
  '#D4D4CE',
];

let latestData = {
  event: null,
  lastSyncMs: Date.now(),
  rankings: [],
  firstBloods: [],
  timeline: [],
};
let searchQuery = '';

document.getElementById('sb-search')?.addEventListener('input', (e) => {
  searchQuery = e.target.value.trim().toLowerCase();
  renderTable();
});

function renderPodium() {
  const top3 = latestData.rankings.slice(0, 3);
  const el = document.getElementById('sb-podium');
  const prizes = ['₹50,000', '₹30,000', '₹20,000'];

  if (!top3.length) {
    el.innerHTML = `
      <div class="cf-panel" style="grid-column:1/-1;padding:28px;text-align:center;color:var(--text-muted);font-family:var(--font-mono);font-size:0.84rem">
        Awaiting first flag captures. Rankings will populate live once teams begin solving.
      </div>
    `;
    return;
  }

  el.innerHTML = top3
    .map(
      (t, i) => `
      <article class="cf-panel cf-panel-corners podium-card rank-${i + 1}">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <span class="cf-pill ${i === 0 ? 'cf-pill-gold' : i === 1 ? 'cf-pill-ice' : ''}">#${i + 1} · ${prizes[i]}</span>
          <span class="font-mono muted" style="font-size:0.72rem">${t.solveCount} SOLVES</span>
        </div>
        <div class="font-display" style="font-size:1.38rem;font-weight:700;margin-top:6px">${escapeHtml(t.name)}</div>
        <div class="muted" style="font-size:0.82rem">${escapeHtml(t.institution || 'CyberFest 2027 Competitor')}</div>
        <div style="display:flex;align-items:baseline;justify-content:space-between;margin-top:10px">
          <div class="podium-score ${i === 0 ? 'gold' : i === 1 ? 'ice' : ''}">${t.score.toLocaleString('en-IN')} <span class="font-mono muted" style="font-size:0.75rem">PTS</span></div>
          ${t.firstBloodCount ? `<span class="cf-pill cf-pill-gold">⚡ ${t.firstBloodCount} FB</span>` : ''}
        </div>
      </article>
    `
    )
    .join('');
}

function renderTable() {
  const tbody = document.getElementById('sb-tbody');
  const rows = latestData.rankings.filter((t) => {
    if (!searchQuery) return true;
    return `${t.name} ${t.institution || ''}`.toLowerCase().includes(searchQuery);
  });

  document.getElementById('sb-count-label').textContent = `${rows.length} TEAMS RANKED`;

  if (!rows.length) {
    tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;padding:32px;color:var(--text-muted);font-family:var(--font-mono)">No teams found.</td></tr>`;
    return;
  }

  // Record previous row positions for FLIP smooth rank-glide
  const prevTop = new Map();
  tbody.querySelectorAll('tr[data-team-id]').forEach((tr) => {
    prevTop.set(tr.dataset.teamId, tr.getBoundingClientRect().top);
  });

  tbody.innerHTML = rows
    .map(
      (t) => `
      <tr data-team-id="${escapeHtml(t.id)}">
        <td><span class="rank-num ${t.rank <= 3 ? `r${t.rank}` : ''}">#${t.rank}</span></td>
        <td>
          <div style="font-weight:600;color:var(--text-primary)">${escapeHtml(t.name)}</div>
          <div class="muted" style="font-size:0.76rem">${escapeHtml(t.institution || '—')}</div>
        </td>
        <td class="font-mono">${t.solveCount}</td>
        <td class="font-mono">${t.firstBloodCount ? `<span class="gold">⚡ ${t.firstBloodCount}</span>` : '<span class="muted">0</span>'}</td>
        <td class="font-mono" style="color:${t.hintSpend ? 'var(--amber)' : 'var(--text-muted)'}">${t.hintSpend ? `-${t.hintSpend}` : '0'}</td>
        <td class="font-mono muted" style="font-size:0.78rem">${formatTimeAgo(t.lastSolveAt)}</td>
        <td class="font-display" style="text-align:right;font-weight:700;font-size:1.08rem;color:var(--ice-bright)">${t.score.toLocaleString('en-IN')}</td>
      </tr>
    `
    )
    .join('');

  // Execute FLIP glide if rows changed rank
  if (prevTop.size) {
    tbody.querySelectorAll('tr[data-team-id]').forEach((tr) => {
      const oldY = prevTop.get(tr.dataset.teamId);
      if (oldY === undefined) return;
      const newY = tr.getBoundingClientRect().top;
      const delta = oldY - newY;
      if (Math.abs(delta) > 2) {
        tr.style.transition = 'none';
        tr.style.transform = `translateY(${delta}px)`;
        requestAnimationFrame(() => {
          tr.style.transition = 'transform 560ms cubic-bezier(0.22, 1, 0.36, 1)';
          tr.style.transform = 'translateY(0)';
        });
      }
    });
  }
}

function renderFirstBloods() {
  const list = latestData.firstBloods || [];
  document.getElementById('fb-count').textContent = String(list.length);
  const el = document.getElementById('fb-list');
  if (!list.length) {
    el.innerHTML = `<div class="muted font-mono" style="font-size:0.78rem">No First Bloods drawn yet.</div>`;
    return;
  }
  el.innerHTML = list
    .slice(0, 15)
    .map(
      (fb) => `
      <div class="fb-item">
        <div style="display:flex;justify-content:space-between;gap:8px;font-family:var(--font-mono);font-size:0.7rem">
          <span class="gold">⚡ ${escapeHtml(fb.teamName)}</span>
          <span class="muted">${formatTimeAgo(fb.solvedAt)}</span>
        </div>
        <div style="font-weight:600;font-size:0.9rem;margin-top:4px">${escapeHtml(fb.challengeTitle)}</div>
        <div class="font-mono muted" style="font-size:0.7rem;margin-top:3px">
          ${escapeHtml((fb.domain || '').toUpperCase())} · +${fb.awardedPoints} PTS (INCL. +${fb.bonus} BONUS)
        </div>
      </div>
    `
    )
    .join('');
}

function drawProgressionChart() {
  const canvas = document.getElementById('sb-chart-canvas');
  const legendEl = document.getElementById('sb-chart-legend');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const rect = canvas.parentElement.getBoundingClientRect();
  const w = Math.max(300, rect.width);
  const h = Math.max(200, rect.height);
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  const series = latestData.timeline || [];
  if (!series.length) {
    ctx.font = '500 13px "IBM Plex Mono", monospace';
    ctx.fillStyle = '#999895';
    ctx.textAlign = 'center';
    ctx.fillText('AWAITING LIVE SCORE TELEMETRY...', w / 2, h / 2);
    legendEl.innerHTML = '';
    return;
  }

  let minT = Infinity;
  let maxT = -Infinity;
  let maxScore = 100;
  for (const s of series) {
    for (const pt of s.points || []) {
      if (pt.ts < minT) minT = pt.ts;
      if (pt.ts > maxT) maxT = pt.ts;
      if (pt.score > maxScore) maxScore = pt.score;
    }
  }
  if (maxT <= minT) maxT = minT + 3600_000;
  maxScore = Math.ceil((maxScore * 1.12) / 100) * 100;

  const pad = { top: 18, right: 20, bottom: 32, left: 56 };
  const plotW = w - pad.left - pad.right;
  const plotH = h - pad.top - pad.bottom;

  const xOf = (t) => pad.left + ((t - minT) / (maxT - minT)) * plotW;
  const yOf = (sc) => pad.top + plotH - (sc / maxScore) * plotH;

  // Horizontal grid lines
  ctx.strokeStyle = 'rgba(240, 240, 235, 0.08)';
  ctx.lineWidth = 1;
  ctx.font = '400 10px "IBM Plex Mono", monospace';
  ctx.fillStyle = '#999895';
  ctx.textAlign = 'right';
  for (let i = 0; i <= 4; i++) {
    const val = Math.round((maxScore * i) / 4);
    const y = yOf(val);
    ctx.beginPath();
    ctx.moveTo(pad.left, y);
    ctx.lineTo(w - pad.right, y);
    ctx.stroke();
    ctx.fillText(String(val), pad.left - 8, y + 3);
  }

  // Time labels
  ctx.textAlign = 'center';
  for (let i = 0; i <= 4; i++) {
    const t = minT + ((maxT - minT) * i) / 4;
    const x = xOf(t);
    const lbl = new Date(t).toLocaleTimeString('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
    });
    ctx.fillText(lbl, x, h - 10);
  }

  // Draw each team trajectory (step-line glow)
  series.forEach((s, idx) => {
    const color = CHART_COLORS[idx % CHART_COLORS.length];
    const pts = s.points || [];
    if (!pts.length) return;

    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = idx === 0 ? 2.6 : 1.9;
    ctx.shadowColor = color;
    ctx.shadowBlur = idx < 3 ? 10 : 0;
    ctx.beginPath();
    pts.forEach((pt, i) => {
      const x = xOf(pt.ts);
      const y = yOf(pt.score);
      if (i === 0) {
        ctx.moveTo(x, y);
      } else {
        // Step horizontal then jump vertical
        ctx.lineTo(x, yOf(pts[i - 1].score));
        ctx.lineTo(x, y);
      }
    });
    ctx.stroke();

    const last = pts[pts.length - 1];
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(xOf(last.ts), yOf(last.score), 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });

  legendEl.innerHTML = series
    .map(
      (s, idx) => `
      <span class="legend-item">
        <span class="legend-swatch" style="background:${CHART_COLORS[idx % CHART_COLORS.length]}"></span>
        #${s.rank} ${escapeHtml(s.name)} (${s.score})
      </span>
    `
    )
    .join('');
}

window.addEventListener('resize', () => drawProgressionChart());

async function refreshScoreboard() {
  const data = await requestJSON('/api/scoreboard');
  const signature = JSON.stringify([data.rankings, data.firstBloods, data.timeline]);
  const changed = signature !== latestData.signature;
  latestData = {
    signature,
    event: data.event,
    lastSyncMs: Date.now(),
    frozen: Boolean(data.frozen),
    rankings: data.rankings || [],
    firstBloods: data.firstBloods || [],
    timeline: data.timeline || [],
  };

  if (latestData.event) {
    renderStatusPill(document.getElementById('sb-status-pill'), latestData.event.effectiveStatus);
  }
  document.getElementById('sb-frozen-pill').style.display = latestData.frozen ? 'inline-flex' : 'none';

  if (changed) {
    renderPodium();
    renderTable();
    renderFirstBloods();
    drawProgressionChart();
  }
  document.getElementById('sb-sync-meta').textContent = latestData.frozen ? 'Standings frozen · clock remains live' : 'Live · syncing every 2s';
  document.getElementById('sb-retry').hidden = true;
}

setInterval(() => {
  if (!latestData.event) return;
  let rem = latestData.event.remainingMs || 0;
  if (latestData.event.effectiveStatus === 'live' || latestData.event.effectiveStatus === 'pre_event') {
    rem = Math.max(0, rem - (Date.now() - latestData.lastSyncMs));
  }
  document.getElementById('sb-clock').textContent = formatCountdownParts(rem).compact;
}, 500);

const scoreboardRefresh = createRefreshLoop(refreshScoreboard, {
  intervalMs: 2000,
  onError() {
    document.getElementById('sb-sync-meta').textContent = latestData.signature ? 'Connection interrupted · showing last received standings · retrying…' : 'Could not load standings · retrying…';
    document.getElementById('sb-retry').hidden = false;
  },
});
document.getElementById('sb-retry').addEventListener('click', () => void scoreboardRefresh.refresh());
window.addEventListener('pagehide', () => scoreboardRefresh.stop());
window.addEventListener('pageshow', e => { if (e.persisted) void scoreboardRefresh.start(); });
void scoreboardRefresh.start();
