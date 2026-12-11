/**
 * CyberFest 2027 CTF — Shared Mission Plumbing (Auth, Tokens, Per-Page Hints, Notes, Flag Capture).
 * Contains ZERO challenge-specific UI so every challenge page stays 100% bespoke and modular.
 */
import { injectBrandEmblems, startISTFooterClock } from '/js/common.js';
import { initLattice } from '/js/fx/lattice-canvas.js';
import { initReticle } from '/js/fx/reticle.js';
import { scrambleText } from '/js/fx/scramble.js';
import { bindSoundToggleButton, soundFX } from '/js/fx/audio-synth.js';
import { triggerFlagBurst, showToast, showFirstBloodOverlay, showConfirmDialog, escapeHtml } from '/js/fx/celebrations.js';
import { initTerminal } from '/js/terminal.js';
import { waitForAuthUser, getIdToken } from '/js/firebase-client.js';
import { requestJSON, readWithRetry } from '/js/request.js';

export { soundFX, triggerFlagBurst, showToast, showFirstBloodOverlay, showConfirmDialog, scrambleText, escapeHtml };

export async function createMissionContext({ slug, node, entryLabel = 'Ingress' }) {
  injectBrandEmblems();
  startISTFooterClock();
  bindSoundToggleButton(document.getElementById('cf-sfx-btn'));
  initLattice('ambient');
  initReticle();
  initTerminal({ prompt: `${slug}@cyberfest27:~$` });

  const retryNotice = () => {
    let notice = document.getElementById('mission-sync-notice');
    if (!notice) {
      notice = document.createElement('p');
      notice.id = 'mission-sync-notice';
      notice.className = 'font-mono muted';
      notice.setAttribute('role', 'status');
      document.getElementById('mission-main')?.prepend(notice);
    }
    notice.textContent = 'Connection interrupted · retrying this read…';
  };
  let user;
  try { user = await readWithRetry(() => waitForAuthUser(), retryNotice); }
  catch (err) { renderAccessError(err); return null; }
  if (!user) {
    window.location.href = '/login.html';
    return null;
  }

  let teamId = 'anon';
  let teamName = '';

  const storageKey = () => `cf27_nodes_${slug}_${teamId}`;

  function loadProgress() {
    try {
      const p = JSON.parse(localStorage.getItem(storageKey()) || '{}');
      return {
        tokensByNode: p.tokensByNode || {},
        visited: Array.isArray(p.visited)
          ? p.visited
          : [{ node: 'ingress', url: `/c/${slug}`, label: entryLabel }],
        notes: p.notes || {},
      };
    } catch {
      return {
        tokensByNode: {},
        visited: [{ node: 'ingress', url: `/c/${slug}`, label: entryLabel }],
        notes: {},
      };
    }
  }

  function saveProgress(prog) {
    localStorage.setItem(storageKey(), JSON.stringify(prog));
  }

  function getPassToken(targetNode = node) {
    if (targetNode === 'ingress') return '';
    return loadProgress().tokensByNode[targetNode] || '';
  }

  function unlockNextNode(nextNode, passToken, nextUrl, label) {
    const prog = loadProgress();
    prog.tokensByNode[nextNode] = passToken;
    if (!prog.visited.some((v) => v.node === nextNode)) {
      prog.visited.push({ node: nextNode, url: nextUrl, label: label || nextNode });
    }
    saveProgress(prog);
  }

  function setNote(key, val) {
    const prog = loadProgress();
    prog.notes[key] = val;
    saveProgress(prog);
    renderNotebook();
  }

  async function missionFetch(url, { method = 'GET', body = undefined, passToken = '', binary = false } = {}) {
    const idToken = await getIdToken();
    if (!idToken) throw Object.assign(new Error('Please sign in with Google first.'), { status: 401 });

    const headers = { Authorization: `Bearer ${idToken}` };
    if (passToken) headers['X-Stage-Token'] = passToken;
    if (body !== undefined) headers['Content-Type'] = 'application/json';

    const options = {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      cache: 'no-store',
    };

    if (binary) {
      const res = await fetch(url, { ...options, signal: AbortSignal.timeout(20000) });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw Object.assign(new Error(errData.error || `Download failed (${res.status})`), { status: res.status });
      }
      return res.blob();
    }

    return requestJSON(url, options);
  }

  function renderNotebook() {
    const el = document.getElementById('notebook-list');
    if (!el) return;
    const entries = Object.entries(loadProgress().notes || {});
    if (!entries.length) {
      el.innerHTML = `<div class="muted font-mono" style="font-size:0.74rem">No notes recorded yet.</div>`;
      return;
    }
    el.innerHTML = entries
      .map(
        ([k, v]) => `
        <div class="notebook-item">
          <div class="muted" style="font-size:0.64rem;letter-spacing:0.1em">${escapeHtml(k)}</div>
          <div class="ice" style="margin-top:4px;word-break:break-all;user-select:all">${escapeHtml(v)}</div>
        </div>
      `
      )
      .join('');
  }

  function renderVisitedChips(containerId = 'visited-trail') {
    const el = document.getElementById(containerId);
    if (!el) return;
    const visited = loadProgress().visited;
    if (visited.length <= 1) {
      el.innerHTML = '';
      return;
    }
    el.innerHTML = visited
      .map(
        (v) =>
          `<a href="${escapeHtml(v.url)}" class="trail-chip ${v.node === node ? 'is-current' : ''}">${escapeHtml(v.label)}</a>`
      )
      .join('');
  }

  function renderPageHints(hints) {
    const listEl = document.getElementById('page-hints-list');
    if (!listEl) return;
    if (!hints || !hints.length) {
      listEl.innerHTML = `<div class="muted font-mono" style="font-size:0.74rem;margin-top:10px">No hints configured for this node.</div>`;
      return;
    }
    listEl.innerHTML = hints
      .map((h) => {
        if (h.unlocked) {
          return `
            <div class="page-hint-box is-unlocked">
              <div style="display:flex;justify-content:space-between;font-family:var(--font-mono);font-size:0.7rem;color:var(--amber);margin-bottom:6px">
                <span>${escapeHtml(h.label)} · UNLOCKED</span>
                <span>-${h.cost} PTS</span>
              </div>
              <div style="font-size:0.84rem;color:var(--text-primary);line-height:1.55">${escapeHtml(h.content || '')}</div>
            </div>
          `;
        }
        return `
          <div class="page-hint-box">
            <div style="font-weight:600;font-size:0.86rem">${escapeHtml(h.label)}</div>
            <div class="font-mono muted" style="font-size:0.7rem;margin:4px 0 10px">Immediate penalty: -${h.cost} pts</div>
            <button type="button" class="cf-btn cf-btn-sm cf-ghost" style="width:100%" data-unlock-hint="${escapeHtml(h.id)}" data-hint-cost="${h.cost}" data-hint-label="${escapeHtml(h.label)}">
              Unlock Hint (-${h.cost} pts)
            </button>
          </div>
        `;
      })
      .join('');

    listEl.querySelectorAll('[data-unlock-hint]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const hintId = btn.dataset.unlockHint;
        const cost = Number(btn.dataset.hintCost || 0);
        const label = btn.dataset.hintLabel || 'Node Hint';
        const confirmed = await showConfirmDialog({
          eyebrow: 'TACTICAL INTEL UNLOCK',
          badge: `-${cost} PTS`,
          title: 'Unlock Node Hint?',
          message: 'This penalty deducts immediately from your team score and permanently reveals this node hint for all team members.',
          detailLabel: 'TARGET HINT',
          detailValue: label,
          confirmLabel: `Unlock Hint (-${cost} pts)`,
          cancelLabel: 'Keep Solving',
          tone: 'amber',
        });
        if (!confirmed) return;
        btn.disabled = true;
        try {
          const res = await missionFetch('/api/team/hint', {
            method: 'POST',
            body: { challengeId: slug, hintId },
          });
          soundFX.hintUnlock();
          showToast({
            title: 'NODE HINT UNLOCKED',
            message: res.alreadyUnlocked ? `Already unlocked. Team score: ${res.newScore} pts.` : `-${res.cost} pts deducted. Team score: ${res.newScore} pts.`,
            severity: 'warning',
          });
          const scoreEl = document.getElementById('nav-team-score');
          if (scoreEl) scoreEl.textContent = `${res.newScore} PTS`;
          renderPageHints(hints.map((x) => (x.id === hintId ? { ...x, unlocked: true, content: res.content } : x)));
        } catch (err) {
          btn.disabled = false;
          showToast({ title: 'HINT FAILED', message: err.message, severity: 'error' });
        }
      });
    });
  }

  async function submitFlag(flagStr, originBtn) {
    const fb = document.getElementById('direct-flag-feedback');
    try {
      const res = await missionFetch('/api/team/submit', {
        method: 'POST',
        body: { challengeId: slug, flag: flagStr.trim() },
      });
      if (res.correct) {
        if (fb) {
          fb.style.color = res.isFirstBlood ? 'var(--gold)' : 'var(--mint)';
          fb.textContent = `✓ ${res.message}`;
        }
        const scoreEl = document.getElementById('nav-team-score');
        if (scoreEl && res.newScore !== undefined) scoreEl.textContent = `${res.newScore} PTS`;
        triggerFlagBurst(originBtn, res.isFirstBlood);
        if (res.isFirstBlood) {
          showFirstBloodOverlay({
            teamName: teamName || 'YOUR TEAM',
            challengeTitle: slug.toUpperCase(),
            points: res.awardedPoints,
            bonus: res.firstBloodBonus,
          });
        } else {
          soundFX.flagCorrect();
          showToast({ title: 'FLAG CAPTURED', message: res.message, severity: 'success' });
        }
      } else {
        soundFX.flagWrong();
        if (fb) {
          fb.style.color = 'var(--crimson)';
          fb.textContent = `✕ ${res.message}`;
        }
      }
      return res;
    } catch (err) {
      soundFX.flagWrong();
      if (fb) {
        fb.style.color = 'var(--crimson)';
        fb.textContent = `✕ ${err.message}`;
      }
      throw err;
    }
  }

  function bindDirectFlagForm() {
    const form = document.getElementById('direct-flag-form');
    if (!form) return;
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const input = document.getElementById('direct-flag-input');
      const btn = document.getElementById('direct-flag-btn');
      if (!input.value.trim()) return;
      btn.disabled = true;
      try {
        await submitFlag(input.value, btn);
      } finally {
        btn.disabled = false;
      }
    });
  }

  function renderAccessError(err) {
    const panel = document.getElementById('mission-main');
    if (!panel) return;
    const hintsEl = document.getElementById('page-hints-list');
    if (hintsEl) hintsEl.innerHTML = `<div class="muted font-mono" style="font-size:0.74rem;margin-top:10px">Unlock this node first.</div>`;

    if (err.code === 'STAGE_LOCKED') {
      const visited = loadProgress().visited;
      const last = visited[visited.length - 1] || { url: `/c/${slug}`, label: entryLabel };
      panel.innerHTML = `
        <span class="cf-pill cf-pill-crimson">🔒 ACCESS DENIED</span>
        <h1 class="font-display" style="font-size:1.95rem;margin:16px 0 10px">Node Cryptolocked</h1>
        <p class="mission-briefing">${escapeHtml(err.message)}</p>
        <div style="margin-top:24px;display:flex;gap:12px;flex-wrap:wrap">
          <a href="${escapeHtml(last.url)}" class="cf-btn cf-ice-btn">Return to ${escapeHtml(last.label)} →</a>
          <a href="/arena.html" class="cf-btn cf-ghost">Back to Arena</a>
        </div>
      `;
    } else {
      const badge =
        err.code === 'TEAM_NOT_FOUND'
          ? 'TEAM NOT ONBOARDED'
          : err.code === 'EVENT_NOT_LIVE'
          ? 'ARENA STANDBY'
          : 'ACCESS ERROR';
      panel.innerHTML = `
        <span class="cf-pill cf-pill-crimson">${badge}</span>
        <p class="mission-briefing" style="margin-top:14px">${escapeHtml(err.message)}</p>
        <div style="margin-top:20px;display:flex;gap:10px;flex-wrap:wrap">
          <a href="/login.html" class="cf-btn cf-ice-btn">Switch Account</a>
          <a href="/arena.html" class="cf-btn cf-ghost">← Back to Arena</a>
        </div>
      `;
    }
    if (!err.status || [408, 429, 500, 502, 503, 504].includes(err.status)) {
      const retry = document.createElement('button');
      retry.className = 'cf-btn cf-ice-btn';
      retry.textContent = 'Retry this page';
      retry.addEventListener('click', () => window.location.reload());
      panel.appendChild(retry);
    }
  }

  function showNextGateway(nextUrl, titleText = 'Enter Next Node →') {
    const mount = document.getElementById('next-gateway-mount');
    if (!mount) return;
    mount.innerHTML = `
      <div class="next-gateway">
        <div>
          <div class="font-mono mint" style="font-size:0.72rem;letter-spacing:0.14em">GATEWAY UNLOCKED</div>
          <div style="font-weight:600;margin-top:3px">New route discovered: <code class="ice">${escapeHtml(nextUrl)}</code></div>
        </div>
        <a href="${escapeHtml(nextUrl)}" class="cf-btn cf-ice-btn">${escapeHtml(titleText)}</a>
      </div>
    `;
  }

  // Resolve current player/team first
  try {
    const me = await readWithRetry(() => missionFetch('/api/team/me'), retryNotice);
    teamId = me.team?.id || (me.isAdmin ? `admin_${me.user?.uid}` : me.user?.uid || 'anon');
    teamName = me.team?.name || '';
    const scoreEl = document.getElementById('nav-team-score');
    if (scoreEl && me.team) scoreEl.textContent = `${me.team.score ?? 0} PTS`;
    renderNotebook();
    bindDirectFlagForm();
  } catch (err) {
    renderAccessError(err);
    return null;
  }

  // Load this node's authenticated data
  let nodeData = null;
  const passToken = getPassToken(node);
  try {
    nodeData = await readWithRetry(() => missionFetch(`/api/challenges/${slug}?node=${encodeURIComponent(node)}`, { passToken }), retryNotice);
    document.getElementById('mission-sync-notice')?.remove();
    const prog = loadProgress();
    const visit = prog.visited.find((v) => v.node === node);
    if (visit && nodeData.nodeTitle) {
      visit.label = nodeData.nodeTitle;
      saveProgress(prog);
    }
    const scoreEl = document.getElementById('nav-team-score');
    if (scoreEl && nodeData.teamScore !== undefined) scoreEl.textContent = `${nodeData.teamScore} PTS`;
    const teamMetaEl = document.getElementById('node-team-name');
    if (teamMetaEl) teamMetaEl.textContent = `TEAM: ${nodeData.teamName}`;
    renderVisitedChips();
    renderPageHints(nodeData.hints || []);
  } catch (err) {
    renderAccessError(err);
    return null;
  }

  return {
    slug,
    node,
    passToken,
    data: nodeData,
    teamId,
    teamName: nodeData.teamName || teamName,
    missionFetch,
    unlockNextNode,
    setNote,
    submitFlag,
    showNextGateway,
    renderNotebook,
    renderVisitedChips,
  };
}
