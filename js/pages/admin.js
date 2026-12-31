import {
  DIFFICULTY_META,
  injectBrandEmblems,
  startISTFooterClock,
  formatCountdownParts,
  formatTimeAgo,
  renderStatusPill,
} from '../common.js';
import { initLattice } from '../fx/lattice-canvas.js';
import { initReticle } from '../fx/reticle.js';
import { bindSoundToggleButton, soundFX } from '../fx/audio-synth.js';
import { showToast, showConfirmDialog, showPromptDialog, escapeHtml } from '../fx/celebrations.js';
import { waitForAuthUser, signOutUser } from '../firebase-client.js';
import { apiRequest } from '../api-client.js';
import { createRefreshLoop } from '../refresh-loop.js';

injectBrandEmblems();
startISTFooterClock();
bindSoundToggleButton(document.getElementById('cf-sfx-btn'));
initLattice('ambient');
initReticle();

const state = {
  event: null,
  lastSyncMs: Date.now(),
  teams: [],
  teamSummary: {},
  challenges: [],
  announcements: [],
  analytics: null,
  teamSearch: '',
};
const configFields = ['cfg-duration', 'cfg-frozen', 'sc-easy-base', 'sc-easy-fb', 'sc-med-base', 'sc-med-fb', 'sc-hard-base', 'sc-hard-fb'];
const dirtyConfigFields = new Set();
let authReady = false;
configFields.forEach(id => {
  const input = document.getElementById(id);
  for (const event of ['input', 'change']) input.addEventListener(event, () => dirtyConfigFields.add(id));
});

// Tabs
document.querySelectorAll('.admin-tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.admin-tab').forEach((b) => b.classList.remove('active'));
    document.querySelectorAll('.tab-pane').forEach((p) => p.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById(`tab-${btn.dataset.tab}`)?.classList.add('active');
    soundFX.click();
  });
});

document.getElementById('admin-signout-btn').addEventListener('click', async () => {
  await signOutUser().catch(() => {});
  window.location.href = '/login.html';
});

document.getElementById('admin-refresh-btn').addEventListener('click', async (e) => {
  e.currentTarget.disabled = true;
  try { await refreshAll(); }
  finally { document.getElementById('admin-refresh-btn').disabled = false; }
});

// Auto-fill points when difficulty dropdown changes
document.getElementById('cf-diff').addEventListener('change', (e) => {
  const tier = DIFFICULTY_META[e.target.value];
  if (tier && !document.getElementById('cf-edit-id').value) {
    document.getElementById('cf-pts').value = tier.pts;
    document.getElementById('cf-fb').value = tier.fb;
  }
});

// Dynamic Hint Builder Rows
const hintListEl = document.getElementById('hint-builder-list');
function addHintRow(hint = { label: '', cost: 50, content: '' }) {
  const idx = hintListEl.children.length + 1;
  const row = document.createElement('div');
  row.dataset.hintId = hint.id || `hint-${crypto.randomUUID()}`;
  if (hint.stage !== undefined && hint.stage !== null) row.dataset.stage = hint.stage;
  if (hint.node) row.dataset.node = hint.node;
  row.className = 'hint-builder-row';
  row.innerHTML = `
    <input type="text" class="cf-input h-label" placeholder="Hint ${idx} label" value="${escapeHtml(hint.label || `Hint ${idx}`)}" />
    <input type="number" class="cf-input mono h-cost" placeholder="Cost" value="${Number(hint.cost ?? 50)}" min="0" />
    <input type="text" class="cf-input h-content" placeholder="Secret hint text..." value="${escapeHtml(hint.content || '')}" />
    <button type="button" class="cf-btn cf-btn-sm cf-danger h-del">×</button>
  `;
  row.querySelector('.h-del').addEventListener('click', () => row.remove());
  hintListEl.appendChild(row);
}

document.getElementById('btn-add-hint-row').addEventListener('click', () => addHintRow());

function collectHintRows() {
  return [...hintListEl.querySelectorAll('.hint-builder-row')]
    .map((row, idx) => ({
      id: row.dataset.hintId,
      stage: row.dataset.stage ? Number(row.dataset.stage) : null,
      node: row.dataset.node || null,
      label: row.querySelector('.h-label').value.trim() || `Hint ${idx + 1}`,
      cost: Math.max(0, Number(row.querySelector('.h-cost').value || 0)),
      content: row.querySelector('.h-content').value.trim(),
    }))
    .filter((h) => h.content);
}

// Event Timer Actions
document.querySelectorAll('[data-ev-action]').forEach((btn) => {
  btn.addEventListener('click', async () => {
    const action = btn.dataset.evAction;
    if (action === 'end') {
      const ok = await showConfirmDialog({
        eyebrow: 'WAR ROOM OVERRIDE',
        badge: 'FINAL LOCK',
        title: 'End CyberFest CTF Now?',
        message: 'This will immediately halt the live arena clock and lock all further flag submissions.',
        confirmLabel: 'End Event Now',
        cancelLabel: 'Cancel',
        tone: 'danger',
      });
      if (!ok) return;
    }
    const payload = { action };
    if (action === 'start') payload.durationMinutes = Number(document.getElementById('cfg-duration').value || 1050);
    if (action === 'extend') payload.addMinutes = 15;

    try {
      await apiRequest('/api/admin/event', { method: 'POST', body: payload });
      showToast({ title: 'EVENT UPDATED', message: `Executed: ${action.toUpperCase()}`, severity: 'success' });
      await refreshAll();
    } catch (err) {
      showToast({ title: 'EVENT ERROR', message: err.message, severity: 'error' });
    }
  });
});

// Save Scoring & Clock Config
document.getElementById('scoring-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const submitted = new Map(configFields.map(id => [id, document.getElementById(id).value]));
  const body = {
    action: 'update_config',
    durationMinutes: Number(document.getElementById('cfg-duration').value || 1050),
    scoreboardFrozen: document.getElementById('cfg-frozen').value === 'true',
    scoring: {
      easy: {
        basePoints: Number(document.getElementById('sc-easy-base').value || 300),
        firstBloodBonus: Number(document.getElementById('sc-easy-fb').value || 50),
      },
      medium: {
        basePoints: Number(document.getElementById('sc-med-base').value || 500),
        firstBloodBonus: Number(document.getElementById('sc-med-fb').value || 100),
      },
      hard: {
        basePoints: Number(document.getElementById('sc-hard-base').value || 800),
        firstBloodBonus: Number(document.getElementById('sc-hard-fb').value || 150),
      },
    },
  };
  try {
    await apiRequest('/api/admin/event', { method: 'POST', body });
    showToast({ title: 'CONFIG SAVED', message: 'Scoring tiers & freeze setting updated.', severity: 'success' });
    await refreshAll();
    for (const [id, value] of submitted) {
      if (document.getElementById(id).value === value) dirtyConfigFields.delete(id);
    }
    hydrateConfigControls();
  } catch (err) {
    showToast({ title: 'SAVE FAILED', message: err.message, severity: 'error' });
  }
});

// Sync registrations -> teams
document.getElementById('btn-sync-regs').addEventListener('click', async () => {
  try {
    const res = await apiRequest('/api/admin/teams', { method: 'POST', body: { action: 'sync_registrations' } });
    showToast({
      title: 'REGISTRATIONS SYNCED',
      message: `Onboarded ${res.syncedCount} new CTF teams (${res.skippedCount} already present).`,
      severity: 'success',
    });
    await refreshAll();
  } catch (err) {
    showToast({ title: 'SYNC FAILED', message: err.message, severity: 'error' });
  }
});

// Export CSV
document.getElementById('btn-export-csv').addEventListener('click', () => {
  const header = ['Rank', 'Team', 'Institution', 'Score', 'Solves', 'HintSpend', 'Banned', 'Emails'];
  const rows = state.teams.map((t, i) => [
    i + 1,
    `"${String(t.name).replace(/"/g, '""')}"`,
    `"${String(t.institution || '').replace(/"/g, '""')}"`,
    t.score,
    t.solveCount,
    t.hintSpend || 0,
    t.banned ? 'YES' : 'NO',
    `"${(t.memberEmails || []).join('; ')}"`,
  ]);
  const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `cyberfest-2027-ctf-standings-${Date.now()}.csv`;
  a.click();
});

// Manual Team Onboard
document.getElementById('create-team-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = document.getElementById('new-team-name').value.trim();
  const institution = document.getElementById('new-team-inst').value.trim();
  const memberEmails = document.getElementById('new-team-emails').value.trim();
  try {
    await apiRequest('/api/admin/teams', {
      method: 'POST',
      body: { action: 'create', name, institution, memberEmails },
    });
    e.target.reset();
    showToast({ title: 'TEAM ONBOARDED', message: `${name} added cleanly.`, severity: 'success' });
    await refreshAll();
  } catch (err) {
    showToast({ title: 'ERROR', message: err.message, severity: 'error' });
  }
});

document.getElementById('admin-team-search').addEventListener('input', (e) => {
  state.teamSearch = e.target.value.trim().toLowerCase();
  renderTeamsTable();
});

// Challenge Studio Submit
function resetChalForm() {
  document.getElementById('chal-form').reset();
  document.getElementById('cf-edit-id').value = '';
  document.getElementById('chal-form-heading').textContent = 'Create / Edit Challenge';
  hintListEl.innerHTML = '';
}
document.getElementById('chal-form-reset').addEventListener('click', resetChalForm);

document.getElementById('chal-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const editId = document.getElementById('cf-edit-id').value.trim();
  const payload = {
    id: editId || undefined,
    title: document.getElementById('cf-title').value.trim(),
    slug: document.getElementById('cf-slug').value.trim() || undefined,
    domain: document.getElementById('cf-domain').value,
    difficulty: document.getElementById('cf-diff').value,
    isActive: document.getElementById('cf-active').value === 'true',
    basePoints: Number(document.getElementById('cf-pts').value || 300),
    firstBloodBonus: Number(document.getElementById('cf-fb').value || 50),
    order: Number(document.getElementById('cf-order').value || 10),
    flag: document.getElementById('cf-flag').value.trim() || undefined,
    connectionInfo: document.getElementById('cf-conn').value.trim(),
    tags: document.getElementById('cf-tags').value.trim(),
    description: document.getElementById('cf-desc').value.trim(),
    hints: collectHintRows(),
  };

  try {
    await apiRequest('/api/admin/challenges', {
      method: editId ? 'PATCH' : 'POST',
      body: payload,
    });
    showToast({ title: 'CHALLENGE SAVED', message: payload.title, severity: 'success' });
    resetChalForm();
    await refreshAll();
  } catch (err) {
    showToast({ title: 'SAVE FAILED', message: err.message, severity: 'error' });
  }
});

// Live Broadcast Form
document.getElementById('ann-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const title = document.getElementById('ann-title').value.trim();
  const message = document.getElementById('ann-msg').value.trim();
  const severity = document.getElementById('ann-sev').value;
  const pinned = document.getElementById('ann-pin').checked;
  try {
    await apiRequest('/api/admin/announcements', {
      method: 'POST',
      body: { title, message, severity, pinned },
    });
    e.target.reset();
    showToast({ title: 'BROADCAST PUSHED', message: title, severity });
    await refreshAll();
  } catch (err) {
    showToast({ title: 'BROADCAST FAILED', message: err.message, severity: 'error' });
  }
});

// Renderers
function renderTeamsTable() {
  const tbody = document.getElementById('admin-teams-tbody');
  const filtered = state.teams.filter((t) => {
    if (!state.teamSearch) return true;
    return `${t.name} ${t.institution || ''} ${(t.memberEmails || []).join(' ')}`
      .toLowerCase()
      .includes(state.teamSearch);
  });
  document.getElementById('admin-teams-count').textContent = `${filtered.length} TEAMS`;

  tbody.innerHTML = filtered
    .map(
      (t) => `
      <tr>
        <td>
          <strong>${escapeHtml(t.name)}</strong>
          <div class="muted" style="font-size:0.75rem">${escapeHtml(t.institution || '—')}</div>
        </td>
        <td class="font-mono" style="font-size:0.74rem;color:var(--text-secondary)">${(t.memberEmails || []).map(escapeHtml).join('<br/>')}</td>
        <td class="font-mono">
          <span class="ice">${t.score} pts</span> · ${t.solveCount} solves
          ${t.hintSpend ? `<span style="color:var(--amber)">(-${t.hintSpend} hint)</span>` : ''}
        </td>
        <td>
          ${t.banned ? `<span class="cf-pill cf-pill-crimson">BANNED</span>` : `<span class="cf-pill cf-pill-mint">ACTIVE</span>`}
        </td>
        <td style="text-align:right;white-space:nowrap">
          <button type="button" class="cf-btn cf-btn-sm cf-ghost" data-adj-team="${escapeHtml(t.id)}">±Pts</button>
          <button type="button" class="cf-btn cf-btn-sm ${t.banned ? 'cf-ice-btn' : 'cf-danger'}" data-ban-team="${escapeHtml(t.id)}" data-is-banned="${t.banned ? '1' : '0'}">${t.banned ? 'Unban' : 'Ban'}</button>
          <button type="button" class="cf-btn cf-btn-sm cf-danger" data-remove-team="${escapeHtml(t.id)}">Remove</button>
        </td>
      </tr>
    `
    )
    .join('');

  tbody.querySelectorAll('[data-ban-team]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const teamId = btn.dataset.banTeam;
      const currentlyBanned = btn.dataset.isBanned === '1';
      let reason = '';
      if (currentlyBanned) {
        const ok = await showConfirmDialog({
          eyebrow: 'TEAM REINSTATEMENT',
          badge: 'RESTORE',
          title: 'Restore Disqualified Team?',
          message: 'This team will immediately regain arena access and reappear on the live scoreboard.',
          detailLabel: 'TEAM ID',
          detailValue: teamId,
          confirmLabel: 'Restore Team',
          cancelLabel: 'Cancel',
          tone: 'ice',
        });
        if (!ok) return;
      } else {
        const res = await showPromptDialog({
          eyebrow: 'DISQUALIFICATION PROTOCOL',
          badge: 'BAN TEAM',
          title: 'Disqualify Team?',
          message: 'Provide the disqualification reason shown to this team and logged in the audit trail.',
          fields: [
            {
              name: 'reason',
              label: 'Reason for Disqualification',
              defaultValue: 'Rule violation',
              placeholder: 'e.g. Flag sharing detected',
            },
          ],
          confirmLabel: 'Disqualify Team',
          cancelLabel: 'Cancel',
          tone: 'danger',
        });
        if (!res) return;
        reason = res.reason.trim() || 'Rule violation';
      }
      try {
        await apiRequest('/api/admin/teams', {
          method: 'PATCH',
          body: { teamId, banned: !currentlyBanned, banReason: reason },
        });
        showToast({ title: currentlyBanned ? 'TEAM RESTORED' : 'TEAM DISQUALIFIED', message: teamId, severity: currentlyBanned ? 'success' : 'warning' });
        await refreshAll();
      } catch (err) {
        showToast({ title: 'ERROR', message: err.message, severity: 'error' });
      }
    });
  });

  tbody.querySelectorAll('[data-remove-team]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const teamId = btn.dataset.removeTeam;
      const teamName = state.teams.find((t) => t.id === teamId)?.name || teamId;
      const ok = await showConfirmDialog({
        eyebrow: 'DESTRUCTIVE ACTION',
        badge: 'PERMANENT',
        title: 'Remove Team From CTF?',
        message:
          'This permanently deletes the team, its score, solves, hints and submissions from the CTF. It cannot be undone. The cyberfest.in registration is kept, so a team that is still registered will be added again with 0 points on the next sync or login. To block a team, use Ban instead.',
        detailLabel: 'TEAM',
        detailValue: teamName,
        confirmLabel: 'Remove Permanently',
        cancelLabel: 'Cancel',
        tone: 'danger',
      });
      if (!ok) return;
      btn.disabled = true;
      try {
        await apiRequest(`/api/admin/teams?id=${encodeURIComponent(teamId)}`, { method: 'DELETE' });
        showToast({ title: 'TEAM REMOVED', message: teamName, severity: 'warning' });
        await refreshAll();
      } catch (err) {
        btn.disabled = false;
        showToast({ title: 'REMOVE FAILED', message: err.message, severity: 'error' });
      }
    });
  });

  tbody.querySelectorAll('[data-adj-team]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const teamId = btn.dataset.adjTeam;
      const res = await showPromptDialog({
        eyebrow: 'SCOREBOARD ADJUSTMENT',
        badge: 'AUDIT LOGGED',
        title: 'Adjust Team Score',
        message: `Apply a manual point delta to team ${teamId}. Positive values add points; negative values deduct.`,
        fields: [
          {
            name: 'delta',
            label: 'Score Delta (e.g. +100 or -50)',
            defaultValue: '0',
            placeholder: '+100 or -50',
          },
          {
            name: 'reason',
            label: 'Audit Log Reason',
            defaultValue: 'Manual verification adjustment',
            placeholder: 'Reason for score adjustment',
          },
        ],
        confirmLabel: 'Apply Adjustment',
        cancelLabel: 'Cancel',
        tone: 'amber',
      });
      if (!res) return;
      const delta = Number(res.delta);
      if (!Number.isFinite(delta) || delta === 0) {
        showToast({ title: 'INVALID DELTA', message: 'Enter a non-zero numeric point delta.', severity: 'error' });
        return;
      }
      const reason = res.reason.trim() || 'Manual adjustment';
      try {
        await apiRequest('/api/admin/teams', {
          method: 'PATCH',
          body: { teamId, scoreDelta: delta, reason },
        });
        showToast({ title: 'SCORE ADJUSTED', message: `Applied ${delta > 0 ? '+' : ''}${delta} pts`, severity: 'success' });
        await refreshAll();
      } catch (err) {
        showToast({ title: 'ERROR', message: err.message, severity: 'error' });
      }
    });
  });
}

function renderChallengesTable() {
  document.getElementById('admin-chal-count').textContent = String(state.challenges.length);
  const tbody = document.getElementById('admin-chals-tbody');
  if (!state.challenges.length) {
    tbody.innerHTML = `<tr><td colspan="4" class="muted font-mono" style="text-align:center;padding:28px">No challenges created yet. Ready for Phase 2!</td></tr>`;
    return;
  }

  tbody.innerHTML = state.challenges
    .map(
      (c) => `
      <tr>
        <td>
          <strong>${escapeHtml(c.title)}</strong>
          <div class="font-mono muted" style="font-size:0.72rem">${escapeHtml(c.domain.toUpperCase())} · ${escapeHtml(c.slug)} · ${c.isActive !== false ? '<span class="mint">LIVE</span>' : '<span class="crimson">HIDDEN</span>'}</div>
        </td>
        <td class="font-mono">${escapeHtml((c.difficulty || '').toUpperCase())}<div class="ice">${c.basePoints} (+${c.firstBloodBonus} FB)</div></td>
        <td class="font-mono">${c.solveCount || 0}</td>
        <td style="text-align:right;white-space:nowrap">
          <button type="button" class="cf-btn cf-btn-sm cf-ghost" data-edit-chal="${escapeHtml(c.id)}">Edit</button>
          <button type="button" class="cf-btn cf-btn-sm cf-danger" data-del-chal="${escapeHtml(c.id)}">Del</button>
        </td>
      </tr>
    `
    )
    .join('');

  tbody.querySelectorAll('[data-edit-chal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const c = state.challenges.find((x) => x.id === btn.dataset.editChal);
      if (!c) return;
      document.getElementById('cf-edit-id').value = c.id;
      document.getElementById('chal-form-heading').textContent = `Editing: ${c.title}`;
      document.getElementById('cf-title').value = c.title || '';
      document.getElementById('cf-slug').value = c.slug || c.id;
      document.getElementById('cf-domain').value = c.domain || 'web';
      document.getElementById('cf-diff').value = c.difficulty || 'easy';
      document.getElementById('cf-active').value = c.isActive !== false ? 'true' : 'false';
      document.getElementById('cf-pts').value = c.basePoints || 300;
      document.getElementById('cf-fb').value = c.firstBloodBonus || 50;
      document.getElementById('cf-order').value = c.order ?? 10;
      document.getElementById('cf-flag').value = '';
      document.getElementById('cf-conn').value = c.connectionInfo || '';
      document.getElementById('cf-tags').value = (c.tags || []).join(', ');
      document.getElementById('cf-desc').value = c.description || '';
      hintListEl.innerHTML = '';
      (c.hints || []).forEach((h) => addHintRow(h));
      window.scrollTo({ top: 180, behavior: 'smooth' });
    });
  });

  tbody.querySelectorAll('[data-del-chal]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.delChal;
      const ok = await showConfirmDialog({
        eyebrow: 'DESTRUCTIVE ACTION',
        badge: 'PERMANENT',
        title: 'Delete Challenge?',
        message: 'This permanently removes the challenge document from Firestore.',
        detailLabel: 'CHALLENGE ID',
        detailValue: id,
        confirmLabel: 'Delete Permanently',
        cancelLabel: 'Cancel',
        tone: 'danger',
      });
      if (!ok) return;
      try {
        await apiRequest(`/api/admin/challenges?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
        showToast({ title: 'DELETED', message: id, severity: 'warning' });
        await refreshAll();
      } catch (err) {
        showToast({ title: 'DELETE FAILED', message: err.message, severity: 'error' });
      }
    });
  });
}

function renderAnnouncementsAdmin() {
  const el = document.getElementById('admin-ann-list');
  if (!state.announcements.length) {
    el.innerHTML = `<div class="muted font-mono" style="font-size:0.8rem">No broadcasts yet.</div>`;
    return;
  }
  el.innerHTML = state.announcements
    .map(
      (a) => `
      <div class="cf-panel" style="padding:14px 16px;border-left:3px solid ${a.severity === 'urgent' ? 'var(--crimson)' : a.severity === 'first_blood' ? 'var(--gold)' : 'var(--ice)'}">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px">
          <strong style="font-size:0.9rem">${a.pinned ? '📌 ' : ''}${escapeHtml(a.title)}</strong>
          <button type="button" class="cf-btn cf-btn-sm cf-danger" data-del-ann="${escapeHtml(a.id)}">Delete</button>
        </div>
        <div style="font-size:0.84rem;color:var(--text-secondary);margin-top:6px">${escapeHtml(a.message)}</div>
        <div class="font-mono muted" style="font-size:0.68rem;margin-top:6px">${escapeHtml(a.createdBy)} · ${formatTimeAgo(a.createdAt)}</div>
      </div>
    `
    )
    .join('');

  el.querySelectorAll('[data-del-ann]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.delAnn;
      await apiRequest(`/api/admin/announcements?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      await refreshAll();
    });
  });
}

function renderIntel() {
  const a = state.analytics;
  if (!a) return;

  document.getElementById('kpi-teams').textContent = String(a.metrics?.activeTeams ?? 0);
  document.getElementById('kpi-banned').textContent = String(a.metrics?.bannedTeams ?? 0);
  document.getElementById('kpi-challenges').textContent = `${a.metrics?.activeChallenges ?? 0} / 20`;
  document.getElementById('kpi-solves').textContent = String(a.metrics?.totalSolves ?? 0);
  document.getElementById('kpi-accuracy').textContent = `${a.metrics?.accuracyPct ?? 0}%`;

  const alertsEl = document.getElementById('anticheat-alerts');
  alertsEl.innerHTML = (a.alerts || [])
    .map(
      (al) => `
      <div class="cf-panel" style="padding:14px 16px;border-color:var(--crimson-border);background:var(--crimson-dim);font-family:var(--font-mono);font-size:0.8rem">
        ⚠ ${escapeHtml(al.message)}
      </div>
    `
    )
    .join('');

  const subsBody = document.getElementById('admin-subs-tbody');
  subsBody.innerHTML = (a.submissions || [])
    .slice(0, 30)
    .map(
      (s) => `
      <tr>
        <td><strong>${escapeHtml(s.teamName)}</strong><div class="muted font-mono" style="font-size:0.7rem">${escapeHtml(s.email)}</div></td>
        <td class="font-mono" style="font-size:0.78rem">${escapeHtml(s.challengeTitle)}</td>
        <td>${s.isCorrect ? '<span class="cf-pill cf-pill-mint">CORRECT</span>' : '<span class="cf-pill cf-pill-crimson">WRONG</span>'}</td>
        <td class="font-mono muted" style="font-size:0.72rem">${escapeHtml(s.ip)}<br/>${formatTimeAgo(s.createdAt)}</td>
      </tr>
    `
    )
    .join('');

  const auditBody = document.getElementById('admin-audit-tbody');
  auditBody.innerHTML = (a.auditLogs || [])
    .map(
      (l) => `
      <tr>
        <td class="font-mono ice" style="font-size:0.78rem">${escapeHtml(l.action)}</td>
        <td class="font-mono" style="font-size:0.74rem">${escapeHtml(l.adminEmail)}</td>
        <td class="font-mono muted" style="font-size:0.72rem">${formatTimeAgo(l.createdAt)}</td>
      </tr>
    `
    )
    .join('');
}

async function refreshAdmin() {
  if (!authReady) {
    const user = await waitForAuthUser();
    if (!user) throw Object.assign(new Error('Please sign in.'), { status: 401 });
    document.getElementById('admin-identity').textContent = `ADMIN: ${user.email}`;
    authReady = true;
  }
  const results = await Promise.allSettled([
    apiRequest('/api/admin/event'),
    apiRequest('/api/admin/teams'),
    apiRequest('/api/admin/challenges'),
    apiRequest('/api/admin/announcements'),
    apiRequest('/api/admin/analytics'),
  ]);
  const [evRes, teamsRes, chalRes, annRes, anaRes] = results.map(result => result.status === 'fulfilled' ? result.value : null);
  if (evRes) { state.event = evRes.event; state.lastSyncMs = Date.now(); }
  if (teamsRes) { state.teams = teamsRes.teams || []; state.teamSummary = teamsRes.summary || {}; }
  if (chalRes) state.challenges = chalRes.challenges || [];
  if (annRes) state.announcements = annRes.announcements || [];
  if (anaRes) state.analytics = anaRes;

  const sumEl = document.getElementById('sync-reg-summary');
  if (sumEl && state.teamSummary.ctfRegistrationsTotal !== undefined) {
    sumEl.textContent = `Shared registrations (track="ctf"): ${state.teamSummary.ctfRegistrationsTotal} total · ${state.teamSummary.unsyncedRegistrations} ready to sync.`;
  }

  hydrateConfigControls();
  if (teamsRes) renderTeamsTable();
  if (chalRes) renderChallengesTable();
  if (annRes) renderAnnouncementsAdmin();
  if (anaRes) renderIntel();
  const failure = results.find(result => result.status === 'rejected');
  if (failure) throw failure.reason;
}

function hydrateConfigControls() {
  if (state.event) {
    renderStatusPill(document.getElementById('admin-event-pill'), state.event.effectiveStatus);
    const values = {
      'cfg-duration': state.event.durationMinutes || 1050,
      'cfg-frozen': state.event.scoreboardFrozen ? 'true' : 'false',
      'sc-easy-base': state.event.scoring?.easy.basePoints,
      'sc-easy-fb': state.event.scoring?.easy.firstBloodBonus,
      'sc-med-base': state.event.scoring?.medium.basePoints,
      'sc-med-fb': state.event.scoring?.medium.firstBloodBonus,
      'sc-hard-base': state.event.scoring?.hard.basePoints,
      'sc-hard-fb': state.event.scoring?.hard.firstBloodBonus,
    };
    for (const [id, value] of Object.entries(values)) {
      if (!dirtyConfigFields.has(id) && value !== undefined) document.getElementById(id).value = value;
    }
  }
}
const syncMeta = document.createElement('span');
syncMeta.className = 'font-mono muted';
syncMeta.style.fontSize = '0.72rem';
syncMeta.setAttribute('role', 'status');
document.getElementById('admin-refresh-btn').insertAdjacentElement('afterend', syncMeta);
const adminRefresh = createRefreshLoop(refreshAdmin, {
  intervalMs: 20000,
  onSuccess() { syncMeta.textContent = 'Telemetry current'; },
  onError(err) {
    if (err.status === 401 || err.status === 403) { window.location.href = '/login.html'; return false; }
    syncMeta.textContent = 'Some telemetry unavailable · retrying…';
  },
});
const refreshAll = () => adminRefresh.refresh();
window.addEventListener('pagehide', () => adminRefresh.stop());
window.addEventListener('pageshow', e => { if (e.persisted) void adminRefresh.start(); });

setInterval(() => {
  if (!state.event) return;
  let rem = state.event.remainingMs || 0;
  if (state.event.effectiveStatus === 'live' || state.event.effectiveStatus === 'pre_event') {
    rem = Math.max(0, rem - (Date.now() - state.lastSyncMs));
  }
  document.getElementById('admin-clock').textContent = formatCountdownParts(rem).compact;
}, 500);

async function boot() {
  try {
    await adminRefresh.start();
  } catch (err) {
    showToast({ title: 'ADMIN ACCESS DENIED', message: err.message, severity: 'error', durationMs: 6000 });
    setTimeout(() => {
      if (err.status === 401 || err.status === 403) window.location.href = '/login.html';
    }, 2000);
  }
}

boot();
