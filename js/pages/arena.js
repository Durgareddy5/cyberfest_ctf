import {
  DOMAINS,
  DOMAIN_MAP,
  DIFFICULTY_META,
  injectBrandEmblems,
  startISTFooterClock,
  formatCountdownParts,
  formatTimeAgo,
  renderStatusPill,
} from '../common.js';
import { initLattice } from '../fx/lattice-canvas.js';
import { initReticle } from '../fx/reticle.js';
import { animateNumber, scrambleText } from '../fx/scramble.js';
import { bindSoundToggleButton, soundFX } from '../fx/audio-synth.js';
import { triggerFlagBurst, showToast, showFirstBloodOverlay, showConfirmDialog, escapeHtml } from '../fx/celebrations.js';
import { initTerminal } from '../terminal.js';
import { waitForAuthUser, signOutUser } from '../firebase-client.js';
import { apiRequest } from '../api-client.js';
import { createRefreshLoop } from '../refresh-loop.js';
import { bindDialog } from '../dialog.js';

injectBrandEmblems();
startISTFooterClock();
bindSoundToggleButton(document.getElementById('cf-sfx-btn'));
initLattice('ambient');
initReticle();
const terminal = initTerminal({ prompt: 'arena@cyberfest27:~$' });

const state = {
  me: null,
  event: null,
  lastSyncMs: Date.now(),
  locked: false,
  lockReason: '',
  challenges: [],
  announcements: [],
  seenAnnIds: new Set(),
  filters: { domain: 'all', difficulty: 'all', status: 'all', search: '' },
  viewMode: 'grid', // 'grid' | 'graph'
  openChalId: null,
};
let stateRevision = 0;
let authReady = false;

// Render Domain Filter Pills
const domainFiltersEl = document.getElementById('domain-filters');
function renderFilterPills() {
  const pills = [{ id: 'all', label: 'ALL (07)' }, ...DOMAINS.map((d) => ({ id: d.id, label: `${d.code} ${d.short}` }))];
  domainFiltersEl.innerHTML = pills
    .map(
      (p) =>
        `<button type="button" class="f-pill ${state.filters.domain === p.id ? 'active' : ''}" data-dom="${p.id}">${p.label}</button>`
    )
    .join('');

  domainFiltersEl.querySelectorAll('.f-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.filters.domain = btn.dataset.dom;
      renderFilterPills();
      renderChallenges();
      if (window.__cfLattice) window.__cfLattice.focusDomain(btn.dataset.dom === 'all' ? null : btn.dataset.dom);
    });
  });
}
renderFilterPills();

document.getElementById('diff-filter').addEventListener('change', (e) => {
  state.filters.difficulty = e.target.value;
  renderChallenges();
});
document.getElementById('status-filter').addEventListener('change', (e) => {
  state.filters.status = e.target.value;
  renderChallenges();
});
document.getElementById('search-filter').addEventListener('input', (e) => {
  state.filters.search = e.target.value.trim().toLowerCase();
  renderChallenges();
});

// View Switcher (Grid <-> Interactive Node Graph)
const viewGridBtn = document.getElementById('view-grid-btn');
const viewGraphBtn = document.getElementById('view-graph-btn');
function setViewMode(mode) {
  state.viewMode = mode;
  viewGridBtn.classList.toggle('active', mode === 'grid');
  viewGraphBtn.classList.toggle('active', mode === 'graph');
  document.getElementById('chal-grid').style.display = mode === 'grid' && !state.locked ? 'grid' : 'none';
  document.getElementById('graph-view').style.display = mode === 'graph' && !state.locked ? 'block' : 'none';
  if (mode === 'graph') {
    requestAnimationFrame(() => arenaGraph.resize());
  }
}
viewGridBtn.addEventListener('click', () => setViewMode('grid'));
viewGraphBtn.addEventListener('click', () => setViewMode('graph'));

// Sign Out
document.getElementById('btn-signout').addEventListener('click', async () => {
  await signOutUser().catch(() => {});
  window.location.href = '/login.html';
});

// Announcements Drawer
const annDrawer = document.getElementById('ann-drawer');
const announcementDialog = bindDialog(annDrawer);
document.getElementById('btn-announcements').addEventListener('click', () => {
  announcementDialog.open();
});
document.getElementById('ann-close').addEventListener('click', () => announcementDialog.close());
annDrawer.addEventListener('click', (e) => {
  if (e.target === annDrawer) announcementDialog.close();
});

// Challenge Drawer
const chalDrawer = document.getElementById('chal-drawer');
const challengeDialog = bindDialog(chalDrawer, () => {
  const input = document.getElementById('drawer-flag-input');
  return input.disabled ? document.getElementById('drawer-close') : input;
});
function closeChallengeDrawer() {
  state.openChalId = null;
  challengeDialog.close();
}
document.getElementById('drawer-close').addEventListener('click', closeChallengeDrawer);
chalDrawer.addEventListener('click', (e) => {
  if (e.target === chalDrawer) closeChallengeDrawer();
});
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (window.__cfTerminal?.isOpen) return;
    closeChallengeDrawer();
    announcementDialog.close();
  }
});

function renderMarkdownSafe(md) {
  let safe = escapeHtml(md || 'No description provided.');
  safe = safe.replace(/```([\s\S]*?)```/g, '<pre><code>$1</code></pre>');
  safe = safe.replace(/`([^`]+)`/g, '<code>$1</code>');
  safe = safe.replace(/\*\*([^*]+)\*\*/g, '<strong style="color:var(--text-primary)">$1</strong>');
  safe = safe.replace(/\n/g, '<br/>');
  return safe;
}

function getFilteredChallenges() {
  return state.challenges.filter((c) => {
    if (state.filters.domain !== 'all' && c.domain !== state.filters.domain) return false;
    if (state.filters.difficulty !== 'all' && c.difficulty !== state.filters.difficulty) return false;
    if (state.filters.status === 'solved' && !c.solved) return false;
    if (state.filters.status === 'unsolved' && c.solved) return false;
    if (state.filters.search) {
      const hay = `${c.title} ${c.slug} ${c.domain} ${(c.tags || []).join(' ')}`.toLowerCase();
      if (!hay.includes(state.filters.search)) return false;
    }
    return true;
  });
}

function renderHud() {
  const team = state.me?.team;
  const user = state.me?.user;
  document.getElementById('hud-team-name').textContent = team ? team.name : 'Unbound';
  document.getElementById('hud-operator-meta').textContent = user
    ? `${user.name} (${user.email})${team?.institution ? ` · ${team.institution}` : ''}`
    : '';
  document.getElementById('hud-rank').textContent = state.me?.rank ? `#${state.me.rank}` : '#—';
  animateNumber(document.getElementById('hud-score'), team?.score ?? 0);
  document.getElementById('hud-solves').textContent = `${team?.solveCount ?? 0} / ${state.challenges.length || 20}`;
  document.getElementById('hud-hint-spend').textContent = team?.hintSpend ? `-${team.hintSpend}` : '0';

  if (state.me?.isAdmin) {
    document.getElementById('nav-admin-link').style.display = 'inline-block';
  }
  if (state.event) {
    renderStatusPill(document.getElementById('hud-event-pill'), state.event.effectiveStatus);
  }
}

function renderChallenges() {
  const lockedEl = document.getElementById('arena-locked');
  const gridEl = document.getElementById('chal-grid');
  const graphEl = document.getElementById('graph-view');

  if (state.locked) {
    lockedEl.style.display = 'block';
    gridEl.style.display = 'none';
    graphEl.style.display = 'none';
    renderStatusPill(document.getElementById('locked-pill'), state.event?.effectiveStatus || 'pre_event');
    document.getElementById('locked-title').textContent =
      state.event?.effectiveStatus === 'paused' ? 'COMPETITION PAUSED' : 'ARENA STANDBY';
    document.getElementById('locked-reason').textContent = state.lockReason;
    return;
  }

  lockedEl.style.display = 'none';
  gridEl.style.display = state.viewMode === 'grid' ? 'grid' : 'none';
  graphEl.style.display = state.viewMode === 'graph' ? 'block' : 'none';

  const list = getFilteredChallenges();
  if (!list.length) {
    gridEl.innerHTML = `
      <div class="cf-panel" style="grid-column:1/-1;padding:42px;text-align:center">
        <div class="font-display" style="font-size:1.3rem">No matching challenges</div>
        <p class="muted" style="margin-top:6px;font-size:0.9rem">
          ${state.challenges.length === 0 ? 'Challenges will appear here once published by CTF Administration.' : 'Adjust your domain, difficulty, or search filter.'}
        </p>
      </div>
    `;
    arenaGraph.setData([]);
    return;
  }

  gridEl.innerHTML = list
    .map((c) => {
      const dom = DOMAIN_MAP[c.domain] || { code: '00', short: c.domain.toUpperCase() };
      const diff = DIFFICULTY_META[c.difficulty] || DIFFICULTY_META.easy;
      const isMyFb = c.solveMeta?.isFirstBlood;
      return `
        <article class="chal-card ${c.solved ? 'is-solved' : ''} ${isMyFb ? 'is-fb' : ''}" data-chal-id="${escapeHtml(c.id)}" tabindex="0" role="button" aria-label="Open ${escapeHtml(c.title)}">
          <div class="chal-top">
            <span class="font-mono ice" style="font-size:0.72rem;letter-spacing:0.12em">${dom.code} // ${dom.short}</span>
            <span class="cf-pill ${diff.cls}">${diff.label}</span>
          </div>
          <h3 class="chal-title">${escapeHtml(c.title)}</h3>
          <div class="chal-pts-row">
            <div class="chal-pts">
              ${c.effectivePoints} <span class="font-mono muted" style="font-size:0.72rem">PTS</span>
              ${c.hintsSpent > 0 ? `<span class="font-mono" style="font-size:0.7rem;color:var(--amber)">(-${c.hintsSpent})</span>` : ''}
            </div>
            ${
              c.solved
                ? `<span class="cf-pill ${isMyFb ? 'cf-pill-gold' : 'cf-pill-mint'}">${isMyFb ? '⚡ FIRST BLOOD' : '✓ CAPTURED'}</span>`
                : !c.firstBloodTeamName
                ? `<span class="cf-pill cf-pill-gold">+${c.firstBloodBonus} FB OPEN</span>`
                : `<span class="font-mono muted" style="font-size:0.7rem">FB: ${escapeHtml(c.firstBloodTeamName)}</span>`
            }
          </div>
          <div class="chal-tags">
            ${(c.tags || []).slice(0, 4).map((t) => `<span class="chal-tag">${escapeHtml(t)}</span>`).join('')}
          </div>
          <div class="chal-foot">
            <span>${c.solveCount} ${c.solveCount === 1 ? 'SOLVE' : 'SOLVES'}</span>
            <span>ENTER MISSION →</span>
          </div>
        </article>
      `;
    })
    .join('');

  gridEl.querySelectorAll('.chal-card').forEach((card) => {
    card.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openChallenge(card.dataset.chalId); }
    });
    card.addEventListener('click', () => openChallenge(card.dataset.chalId));
  });

  arenaGraph.setData(list);
}

function openChallenge(chalId) {
  const c = state.challenges.find((x) => x.id === chalId || x.slug === chalId);
  if (!c) return;
  soundFX.click();

  // Launch full-screen challenge experience directly (no cramped side panel!)
  if (c.connectionInfo && c.connectionInfo.startsWith('/c/')) {
    window.location.href = c.connectionInfo;
    return;
  }

  // Fallback drawer only for standalone static challenges without a /c/ full-screen route
  state.openChalId = c.id;

  const dom = DOMAIN_MAP[c.domain] || { code: '00', name: c.domain };
  const diff = DIFFICULTY_META[c.difficulty] || DIFFICULTY_META.easy;

  document.getElementById('drawer-badges').innerHTML = `
    <span class="cf-pill cf-pill-ice">${dom.code} · ${dom.name}</span>
    <span class="cf-pill ${diff.cls}">${diff.label}</span>
    <span class="cf-pill">${c.effectivePoints} PTS</span>
    ${c.solved ? `<span class="cf-pill ${c.solveMeta?.isFirstBlood ? 'cf-pill-gold' : 'cf-pill-mint'}">${c.solveMeta?.isFirstBlood ? '⚡ FIRST BLOOD' : '✓ SOLVED'}</span>` : ''}
  `;

  const titleEl = document.getElementById('drawer-title');
  scrambleText(titleEl, c.title, 360);
  document.getElementById('drawer-meta').textContent = `AUTHOR: ${c.author} · SOLVES: ${c.solveCount} · SLUG: ${c.slug}`;

  const fbBanner = document.getElementById('drawer-fb-banner');
  if (c.firstBloodTeamName) {
    fbBanner.style.display = 'block';
    fbBanner.textContent = `⚡ FIRST BLOOD CLAIMED BY: ${c.firstBloodTeamName}`;
  } else {
    fbBanner.style.display = 'block';
    fbBanner.textContent = `⚡ FIRST BLOOD UNCLAIMED — FIRST SOLVER EARNS +${c.firstBloodBonus} BONUS PTS`;
  }

  document.getElementById('drawer-desc').innerHTML = renderMarkdownSafe(c.description);

  const connWrap = document.getElementById('drawer-conn-wrap');
  if (c.connectionInfo) {
    connWrap.style.display = 'block';
    const isPortalRoute = c.connectionInfo.startsWith('/c/');
    document.getElementById('drawer-conn-text').textContent = c.connectionInfo;
    const copyBtn = document.getElementById('drawer-conn-copy');
    if (isPortalRoute) {
      copyBtn.textContent = 'Launch Mission →';
      copyBtn.className = 'cf-btn cf-btn-sm cf-ice-btn';
      copyBtn.onclick = () => {
        window.location.href = c.connectionInfo;
      };
    } else {
      copyBtn.textContent = 'Copy';
      copyBtn.className = 'cf-btn cf-btn-sm cf-ghost';
      copyBtn.onclick = () => {
        navigator.clipboard?.writeText(c.connectionInfo);
        showToast({ title: 'COPIED', message: c.connectionInfo, severity: 'info', durationMs: 2200 });
      };
    }
  } else {
    connWrap.style.display = 'none';
  }

  const filesWrap = document.getElementById('drawer-files-wrap');
  const filesEl = document.getElementById('drawer-files');
  if (c.attachments?.length) {
    filesWrap.style.display = 'block';
    filesEl.innerHTML = c.attachments
      .map(
        (f) => `
        <a href="${escapeHtml(f.url || '#')}" target="_blank" rel="noopener" class="conn-box" style="border-color:var(--hairline)">
          <span>⬇ ${escapeHtml(f.name)}</span>
          <span class="muted" style="font-size:0.7rem">${f.sha256 ? `SHA256: ${escapeHtml(f.sha256.slice(0, 12))}…` : 'DOWNLOAD'}</span>
        </a>
      `
      )
      .join('');
  } else {
    filesWrap.style.display = 'none';
  }

  // Hints
  const hintsWrap = document.getElementById('drawer-hints-wrap');
  const hintsEl = document.getElementById('drawer-hints');
  if (c.hints?.length) {
    hintsWrap.style.display = 'block';
    hintsEl.innerHTML = c.hints
      .map((h) => {
        if (h.unlocked) {
          return `
            <div class="hint-item unlocked">
              <div style="display:flex;justify-content:space-between;font-family:var(--font-mono);font-size:0.74rem;color:var(--amber);margin-bottom:6px">
                <span>${escapeHtml(h.label)} · UNLOCKED</span>
                <span>-${h.cost} PTS</span>
              </div>
              <div style="font-size:0.88rem;color:var(--text-primary)">${escapeHtml(h.content || '')}</div>
            </div>
          `;
        }
        return `
          <div class="hint-item">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:12px">
              <div>
                <div style="font-weight:600;font-size:0.9rem">${escapeHtml(h.label)}</div>
                <div class="font-mono muted" style="font-size:0.72rem">Deducts ${h.cost} pts from team score immediately</div>
              </div>
              <button type="button" class="cf-btn cf-btn-sm cf-ghost" data-unlock-hint="${escapeHtml(h.id)}" data-hint-cost="${h.cost}">
                Unlock (-${h.cost})
              </button>
            </div>
          </div>
        `;
      })
      .join('');

    hintsEl.querySelectorAll('[data-unlock-hint]').forEach((btn) => {
      btn.addEventListener('click', () => handleHintUnlock(c.id, btn.dataset.unlockHint, Number(btn.dataset.hintCost)));
    });
  } else {
    hintsWrap.style.display = 'none';
  }

  // Flag input state
  const flagInput = document.getElementById('drawer-flag-input');
  const flagSubmit = document.getElementById('drawer-flag-submit');
  const feedback = document.getElementById('drawer-flag-feedback');
  flagInput.value = '';
  feedback.textContent = '';

  if (c.solved) {
    flagInput.disabled = true;
    flagSubmit.disabled = true;
    flagInput.placeholder = `Captured by ${c.solveMeta?.solvedByName || 'your team'} (+${c.solveMeta?.awardedPoints} pts)`;
  } else {
    flagInput.disabled = false;
    flagSubmit.disabled = false;
    flagInput.placeholder = 'DDC{...}';
  }

  challengeDialog.open();
}

async function handleHintUnlock(challengeId, hintId, cost) {
  const confirmed = await showConfirmDialog({
    eyebrow: 'TACTICAL INTEL UNLOCK',
    badge: `-${cost} PTS`,
    title: 'Unlock Challenge Hint?',
    message: `Unlocking this hint immediately deducts ${cost} points from your team score and reveals it for your whole team.`,
    detailLabel: 'SCORE PENALTY',
    detailValue: `-${cost} PTS`,
    confirmLabel: `Unlock Hint (-${cost} pts)`,
    cancelLabel: 'Cancel',
    tone: 'amber',
  });
  if (!confirmed) {
    return;
  }

  try {
    const res = await apiRequest('/api/team/hint', {
      method: 'POST',
      body: { challengeId, hintId },
    });

    soundFX.hintUnlock();
    showToast({
      title: 'HINT UNLOCKED',
      message: res.alreadyUnlocked ? `Already unlocked. Team score: ${res.newScore} pts.` : `-${res.cost} pts deducted. New score: ${res.newScore} pts.`,
      severity: 'warning',
    });
    stateRevision++;
    if (state.me?.team) {
      state.me.team.score = res.newScore;
      state.me.team.hintSpend = res.newHintSpend;
    }
    const challenge = state.challenges.find(c => c.id === challengeId);
    const hint = challenge?.hints.find(h => h.id === hintId);
    if (hint) { hint.unlocked = true; hint.content = res.content; }
    if (challenge && !res.alreadyUnlocked) {
      challenge.hintsSpent += res.cost;
      challenge.effectivePoints = Math.max(0, challenge.basePoints - challenge.hintsSpent);
    }
    renderHud();
    renderChallenges();
    openChallenge(challengeId);
    void refreshAll();
  } catch (err) {
    showToast({ title: 'HINT FAILED', message: err.message, severity: 'error' });
  }
}

async function submitFlag(challengeId, flag, originBtn = null) {
  const feedback = document.getElementById('drawer-flag-feedback');
  const flagInput = document.getElementById('drawer-flag-input');

  try {
    const res = await apiRequest('/api/team/submit', {
      method: 'POST',
      body: { challengeId, flag },
    });

    if (res.correct) {
      if (feedback) {
        feedback.style.color = res.isFirstBlood ? 'var(--gold)' : 'var(--mint)';
        feedback.textContent = `✓ ${res.message}`;
      }
      triggerFlagBurst(originBtn || document.getElementById('drawer-flag-submit'), res.isFirstBlood);
      if (res.isFirstBlood) {
        const c = state.challenges.find((x) => x.id === challengeId);
        showFirstBloodOverlay({
          teamName: state.me?.team?.name || 'YOUR TEAM',
          challengeTitle: c?.title || challengeId,
          points: res.awardedPoints,
          bonus: res.firstBloodBonus,
        });
      } else {
        soundFX.flagCorrect();
        showToast({ title: 'FLAG CAPTURED', message: res.message, severity: 'success' });
      }
      stateRevision++;
      if (!res.alreadySolved && state.me?.team) {
        state.me.team.score = res.newScore;
        state.me.team.solveCount = res.newSolveCount;
        const challenge = state.challenges.find(c => c.id === challengeId);
        if (challenge) {
          challenge.solved = true;
          challenge.solveMeta = { awardedPoints: res.awardedPoints, isFirstBlood: res.isFirstBlood, solvedAt: Date.now(), solvedByName: state.me.user?.name || '' };
        }
      }
      renderHud();
      renderChallenges();
      if (state.openChalId === challengeId) openChallenge(challengeId);
      void refreshAll();
      return res;
    } else {
      if (feedback) {
        feedback.style.color = 'var(--crimson)';
        feedback.textContent = `✕ ${res.message}`;
      }
      soundFX.flagWrong();
      if (flagInput) {
        flagInput.classList.remove('shake-error');
        void flagInput.offsetWidth;
        flagInput.classList.add('shake-error');
      }
      return res;
    }
  } catch (err) {
    if (feedback) {
      feedback.style.color = 'var(--crimson)';
      feedback.textContent = `✕ ${err.message}`;
    }
    soundFX.flagWrong();
    throw err;
  }
}

document.getElementById('drawer-flag-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!state.openChalId) return;
  const input = document.getElementById('drawer-flag-input');
  const btn = document.getElementById('drawer-flag-submit');
  const flag = input.value.trim();
  if (!flag) return;
  btn.disabled = true;
  try {
    await submitFlag(state.openChalId, flag, btn);
  } finally {
    const c = state.challenges.find((x) => x.id === state.openChalId);
    if (!c?.solved) btn.disabled = false;
  }
});

// Announcements rendering + live popup alerts
function renderAnnouncements(list, announceNew = false) {
  state.announcements = list;
  document.getElementById('ann-count-badge').textContent = String(list.length);
  const el = document.getElementById('ann-list');

  if (!list.length) {
    el.innerHTML = `<div class="muted font-mono" style="font-size:0.82rem">No broadcasts yet.</div>`;
    return;
  }

  if (announceNew) {
    for (const ann of list) {
      if (!state.seenAnnIds.has(ann.id)) {
        state.seenAnnIds.add(ann.id);
        showToast({
          title: ann.title,
          message: ann.message,
          severity: ann.severity || 'info',
          durationMs: 7000,
        });
      }
    }
  } else {
    list.forEach((a) => state.seenAnnIds.add(a.id));
  }

  el.innerHTML = list
    .map(
      (a) => `
      <div class="ann-item sev-${escapeHtml(a.severity || 'info')}">
        <div style="display:flex;justify-content:space-between;gap:8px;font-family:var(--font-mono);font-size:0.72rem;margin-bottom:6px">
          <strong style="color:var(--text-primary)">${a.pinned ? '📌 ' : ''}${escapeHtml(a.title)}</strong>
          <span class="muted">${formatTimeAgo(a.createdAt)}</span>
        </div>
        <div style="font-size:0.86rem;color:var(--text-secondary)">${escapeHtml(a.message)}</div>
      </div>
    `
    )
    .join('');
}

// Interactive Neural Attack-Surface Node Graph (2D Spatial Physics Canvas)
class ArenaNodeGraph {
  constructor(canvas, tooltip) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.tooltip = tooltip;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.nodes = [];
    this.hovered = null;
    this.time = 0;

    this.resize();
    window.addEventListener('resize', () => this.resize());
    canvas.addEventListener('mousemove', (e) => this.onMove(e));
    canvas.addEventListener('mouseleave', () => {
      this.hovered = null;
      this.tooltip.style.display = 'none';
    });
    canvas.addEventListener('click', () => {
      if (this.hovered) openChallenge(this.hovered.chal.id);
    });

    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  resize() {
    const rect = this.canvas.parentElement.getBoundingClientRect();
    this.w = Math.max(300, rect.width);
    this.h = Math.max(300, rect.height);
    this.canvas.width = this.w * this.dpr;
    this.canvas.height = this.h * this.dpr;
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.layout();
  }

  setData(challenges) {
    this.challenges = challenges;
    this.layout();
  }

  layout() {
    const cx = this.w / 2;
    const cy = this.h / 2;
    const Rdom = Math.min(this.w, this.h) * 0.24;
    const Rchal = Math.min(this.w, this.h) * 0.4;

    this.domainHubs = DOMAINS.map((d, i) => {
      const a = (i / DOMAINS.length) * Math.PI * 2 - Math.PI / 2;
      return { ...d, angle: a, x: cx + Math.cos(a) * Rdom, y: cy + Math.sin(a) * Rdom };
    });

    const grouped = new Map();
    (this.challenges || []).forEach((c) => {
      if (!grouped.has(c.domain)) grouped.set(c.domain, []);
      grouped.get(c.domain).push(c);
    });

    this.nodes = [];
    this.domainHubs.forEach((hub) => {
      const items = grouped.get(hub.id) || [];
      items.forEach((chal, idx) => {
        const spread = items.length > 1 ? (idx - (items.length - 1) / 2) * 0.27 : 0;
        const angle = hub.angle + spread;
        const dist = Rchal + (idx % 2) * 28;
        this.nodes.push({
          chal,
          hub,
          bx: cx + Math.cos(angle) * dist,
          by: cy + Math.sin(angle) * dist,
          x: cx + Math.cos(angle) * dist,
          y: cy + Math.sin(angle) * dist,
          phase: idx * 1.4 + hub.angle,
          r: chal.difficulty === 'hard' ? 14 : chal.difficulty === 'medium' ? 12 : 10,
        });
      });
    });
  }

  onMove(e) {
    const rect = this.canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    let found = null;
    for (const n of this.nodes) {
      const d = Math.hypot(mx - n.x, my - n.y);
      if (d <= n.r + 10) {
        found = n;
        break;
      }
    }
    this.hovered = found;
    this.canvas.style.cursor = found ? 'pointer' : 'default';
    if (found) {
      const c = found.chal;
      this.tooltip.style.display = 'block';
      this.tooltip.style.left = `${Math.min(this.w - 270, mx + 16)}px`;
      this.tooltip.style.top = `${Math.max(12, my - 18)}px`;
      this.tooltip.innerHTML = `
        <div class="ice">${escapeHtml(c.title)}</div>
        <div class="muted" style="margin-top:3px">${c.domain.toUpperCase()} · ${c.difficulty.replace('_', ' ').toUpperCase()} · ${c.effectivePoints} PTS</div>
        <div style="margin-top:4px;color:${c.solved ? 'var(--mint)' : 'var(--text-secondary)'}">${c.solved ? '✓ CAPTURED' : `${c.solveCount} solves · Click to inspect`}</div>
      `;
    } else {
      this.tooltip.style.display = 'none';
    }
  }

  loop(ts) {
    this.time = ts * 0.001;
    if (state.viewMode === 'graph' && !state.locked) {
      const ctx = this.ctx;
      ctx.clearRect(0, 0, this.w, this.h);
      const cx = this.w / 2;
      const cy = this.h / 2;

      // Radar rings
      ctx.strokeStyle = 'rgba(134, 190, 206, 0.08)';
      ctx.lineWidth = 1;
      [0.14, 0.24, 0.4].forEach((frac) => {
        ctx.beginPath();
        ctx.arc(cx, cy, Math.min(this.w, this.h) * frac, 0, Math.PI * 2);
        ctx.stroke();
      });

      // Core -> Domain Hubs
      for (const hub of this.domainHubs || []) {
        ctx.strokeStyle = 'rgba(134, 190, 206, 0.16)';
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(hub.x, hub.y);
        ctx.stroke();

        ctx.fillStyle = '#101113';
        ctx.strokeStyle = 'rgba(134, 190, 206, 0.5)';
        ctx.beginPath();
        ctx.arc(hub.x, hub.y, 18, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.font = '600 9px "IBM Plex Mono", monospace';
        ctx.fillStyle = '#86BECE';
        ctx.textAlign = 'center';
        ctx.fillText(hub.short, hub.x, hub.y + 3);
      }

      // Challenge nodes
      for (const n of this.nodes) {
        n.x = n.bx + Math.cos(this.time * 0.9 + n.phase) * 4;
        n.y = n.by + Math.sin(this.time * 1.1 + n.phase) * 4;
        const c = n.chal;
        const isHov = this.hovered === n;
        const color = c.solveMeta?.isFirstBlood
          ? '#E8C56B'
          : c.solved
          ? '#5CE1B8'
          : c.difficulty === 'hard'
          ? '#FF5470'
          : c.difficulty === 'medium'
          ? '#F0B45A'
          : '#86BECE';

        ctx.strokeStyle = c.solved ? 'rgba(92, 225, 184, 0.45)' : 'rgba(134, 190, 206, 0.2)';
        ctx.lineWidth = isHov ? 2 : 1;
        ctx.beginPath();
        ctx.moveTo(n.hub.x, n.hub.y);
        ctx.lineTo(n.x, n.y);
        ctx.stroke();

        if (isHov || c.solved) {
          ctx.strokeStyle = color;
          ctx.globalAlpha = 0.45;
          ctx.beginPath();
          ctx.arc(n.x, n.y, n.r + 7 + Math.sin(this.time * 4) * 2, 0, Math.PI * 2);
          ctx.stroke();
          ctx.globalAlpha = 1;
        }

        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(n.x, n.y, isHov ? n.r + 2 : n.r, 0, Math.PI * 2);
        ctx.fill();

        ctx.font = '500 10px "IBM Plex Mono", monospace';
        ctx.fillStyle = '#F0F0EB';
        ctx.textAlign = 'center';
        ctx.fillText(c.title.slice(0, 16), n.x, n.y + n.r + 14);
      }

      // Central DDC Core
      ctx.fillStyle = '#060709';
      ctx.strokeStyle = '#86BECE';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, 28, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.font = '700 11px "Space Grotesk", sans-serif';
      ctx.fillStyle = '#F0F0EB';
      ctx.textAlign = 'center';
      ctx.fillText('DDC', cx, cy + 4);
    }
    requestAnimationFrame(this.loop);
  }
}

const arenaGraph = new ArenaNodeGraph(
  document.getElementById('arena-graph-canvas'),
  document.getElementById('graph-tooltip')
);

// Data Sync
async function refreshArena() {
  if (!authReady) {
    const user = await waitForAuthUser();
    if (!user) throw Object.assign(new Error('Please sign in.'), { status: 401 });
    authReady = true;
  }
  const revision = stateRevision;
  const data = await apiRequest('/api/team/state');
  if (revision !== stateRevision) return; // A confirmed mutation supersedes this response.
  state.me = data.me;
  state.event = data.arena.event;
  state.lastSyncMs = Date.now();
  state.locked = Boolean(data.arena.locked);
  state.lockReason = data.arena.lockReason || '';
  const signature = JSON.stringify([data.arena.locked, data.arena.challenges]);
  state.challenges = data.arena.challenges || [];

  renderHud();
  if (signature !== state.challengeSignature) {
    state.challengeSignature = signature;
    renderChallenges();
  }
}
const syncMeta = document.getElementById('arena-sync-meta');
const retryButton = document.getElementById('arena-retry');
const arenaRefresh = createRefreshLoop(refreshArena, {
  intervalMs: 3000,
  onSuccess() { syncMeta.textContent = 'Live · syncing every 3s'; retryButton.hidden = true; },
  onError(err) {
    if (err.status === 401 || err.status === 403) { window.location.href = '/login.html'; return false; }
    syncMeta.textContent = state.me ? 'Connection interrupted · showing last received data · retrying…' : 'Could not load arena · retrying…';
    retryButton.hidden = false;
  },
});
let announcementsLoaded = false;
const announcementRefresh = createRefreshLoop(async () => {
  const data = await apiRequest('/api/team/announcements', { auth: false });
  renderAnnouncements(data.announcements || [], announcementsLoaded);
  announcementsLoaded = true;
}, { intervalMs: 10000 });
const refreshAll = () => Promise.all([arenaRefresh.refresh(), announcementRefresh.refresh()]);
retryButton.addEventListener('click', () => void refreshAll());
window.addEventListener('pagehide', () => { arenaRefresh.stop(); announcementRefresh.stop(); });
window.addEventListener('pageshow', e => { if (e.persisted) { void arenaRefresh.start(); void announcementRefresh.start(); } });

// Live clock tick
setInterval(() => {
  if (!state.event) return;
  let rem = state.event.remainingMs || 0;
  if (state.event.effectiveStatus === 'live' || state.event.effectiveStatus === 'pre_event') {
    rem = Math.max(0, rem - (Date.now() - state.lastSyncMs));
  }
  const compact = formatCountdownParts(rem).compact;
  document.getElementById('hud-clock').textContent = compact;
  document.getElementById('locked-countdown').textContent = compact;
}, 500);

// Wire Functional Arena CLI Commands
terminal.register('ls', 'List challenges (optional: ls web|pwn|crypto|...)', (args) => {
  const dom = (args[0] || '').toLowerCase();
  const list = dom ? state.challenges.filter((c) => c.domain === dom) : state.challenges;
  if (!list.length) {
    terminal.print('No challenges visible.', 'muted');
    return;
  }
  list.forEach((c) => {
    const flag = c.solved ? '[SOLVED]' : '[OPEN]  ';
    terminal.print(`${flag} ${c.slug.padEnd(26)} ${c.domain.toUpperCase().padEnd(10)} ${String(c.effectivePoints).padStart(4)} pts`, c.solved ? 'mint' : '');
  });
});

terminal.register('open', 'Open challenge briefing (open <slug>)', (args) => {
  if (!args[0]) return terminal.print('Usage: open <slug>', 'muted');
  const c = state.challenges.find((x) => x.slug === args[0] || x.id === args[0]);
  if (!c) return terminal.print(`Challenge "${args[0]}" not found.`, 'crimson');
  terminal.close();
  openChallenge(c.id);
});

terminal.register('submit', 'Submit flag directly (submit <slug> DDC{...})', async (args) => {
  if (args.length < 2) return terminal.print('Usage: submit <slug> DDC{...}', 'muted');
  const c = state.challenges.find((x) => x.slug === args[0] || x.id === args[0]);
  if (!c) return terminal.print(`Challenge "${args[0]}" not found.`, 'crimson');
  terminal.print(`Verifying flag for ${c.slug}...`, 'ice');
  try {
    const res = await submitFlag(c.id, args.slice(1).join(' '));
    terminal.print(res.message, res.correct ? 'mint' : 'crimson');
  } catch (err) {
    terminal.print(err.message, 'crimson');
  }
});

terminal.register('view', 'Switch arena view (view grid | view graph)', (args) => {
  const mode = (args[0] || '').toLowerCase();
  if (mode === 'grid' || mode === 'graph') {
    setViewMode(mode);
    terminal.print(`Switched arena to ${mode.toUpperCase()} view.`, 'ice');
  } else {
    terminal.print('Usage: view grid | view graph', 'muted');
  }
});

terminal.register('score', 'Show team score and rank', () => {
  const t = state.me?.team;
  if (!t) return terminal.print('No bound team.', 'muted');
  terminal.print(`TEAM: ${t.name} | RANK: #${state.me.rank || '—'} | SCORE: ${t.score} PTS | SOLVES: ${t.solveCount} | HINTS: -${t.hintSpend}`, 'gold');
});

// Boot
async function boot() {
  void arenaRefresh.start();
  void announcementRefresh.start();
}

boot();
