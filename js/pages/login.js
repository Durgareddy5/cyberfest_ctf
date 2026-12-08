import { injectBrandEmblems, startISTFooterClock } from '../common.js';
import { initLattice } from '../fx/lattice-canvas.js';
import { initReticle } from '../fx/reticle.js';
import { initScrollReveals } from '../fx/scramble.js';
import { bindSoundToggleButton, soundFX } from '../fx/audio-synth.js';
import { escapeHtml } from '../fx/celebrations.js';
import { initFirebaseClient, signInWithGoogle, signOutUser, subscribeAuth } from '../firebase-client.js';
import { apiRequest } from '../api-client.js';

injectBrandEmblems();
startISTFooterClock();
bindSoundToggleButton(document.getElementById('cf-sfx-btn'));
initLattice('ambient');
initReticle();
initScrollReveals();

const googleBtn = document.getElementById('google-signin-btn');
const statusEl = document.getElementById('login-status');
const sessionCard = document.getElementById('session-card');
const envWarn = document.getElementById('login-env-warning');

function setStatus(msg, color = 'var(--text-muted)') {
  statusEl.style.color = color;
  statusEl.textContent = msg;
}

async function resolveSession(user) {
  if (!user) {
    sessionCard.style.display = 'none';
    googleBtn.style.display = 'inline-flex';
    return;
  }

  googleBtn.style.display = 'none';
  setStatus(`Signed in as ${user.email}. Verifying CTF team binding...`, 'var(--ice)');

  try {
    const me = await apiRequest('/api/team/me');
    sessionCard.style.display = 'block';

    const roleBadges = [];
    if (me.isAdmin) roleBadges.push(`<span class="cf-pill cf-pill-gold">ADMIN CLEARANCE</span>`);
    if (me.team && !me.team.banned) roleBadges.push(`<span class="cf-pill cf-pill-mint">TEAM VERIFIED</span>`);
    if (me.team?.banned) roleBadges.push(`<span class="cf-pill cf-pill-crimson">DISQUALIFIED</span>`);

    let teamBlock = '';
    if (me.team) {
      teamBlock = `
        <div style="margin-top:14px;padding-top:14px;border-top:1px solid var(--hairline)">
          <div class="font-mono muted" style="font-size:0.68rem;letter-spacing:0.12em">BOUND TEAM</div>
          <div class="font-display" style="font-size:1.3rem;margin-top:4px">${escapeHtml(me.team.name)}</div>
          <div class="font-mono" style="font-size:0.78rem;color:var(--ice);margin-top:4px">
            SCORE: ${me.team.score} PTS · SOLVES: ${me.team.solveCount} ${me.rank ? `· RANK #${me.rank}` : ''}
          </div>
          ${me.team.institution ? `<div class="muted" style="font-size:0.82rem;margin-top:4px">${escapeHtml(me.team.institution)}</div>` : ''}
        </div>
      `;
    } else if (!me.isAdmin) {
      teamBlock = `
        <div style="margin-top:14px;padding:12px 14px;border-radius:var(--r-sm);border:1px solid var(--crimson-border);background:var(--crimson-dim);font-size:0.84rem;color:var(--text-primary)">
          <strong>No CTF team linked to ${escapeHtml(user.email)}.</strong><br/>
          Ensure you signed in with the exact Google email registered on <strong>cyberfest.in</strong> (CTF track), or ask the DDC Admin Desk to sync your team.
        </div>
      `;
    }

    const actions = [];
    if (me.team && !me.team.banned) {
      actions.push(`<a href="/arena.html" class="cf-btn cf-ice-btn" style="flex:1">Enter CTF Arena →</a>`);
    }
    if (me.isAdmin) {
      actions.push(`<a href="/admin.html" class="cf-btn cf-solid" style="flex:1">Open Admin War Room →</a>`);
      if (!me.team) {
        actions.push(`<a href="/arena.html" class="cf-btn cf-ghost">Preview Arena</a>`);
      }
    }

    sessionCard.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">
        <div>
          <div style="font-weight:600">${escapeHtml(me.user.name)}</div>
          <div class="font-mono muted" style="font-size:0.76rem">${escapeHtml(me.user.email)}</div>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">${roleBadges.join('')}</div>
      </div>
      ${teamBlock}
      <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:18px">
        ${actions.join('')}
        <button type="button" id="cf-signout-btn" class="cf-btn cf-ghost">Sign out</button>
      </div>
    `;

    document.getElementById('cf-signout-btn').addEventListener('click', async () => {
      await signOutUser();
      setStatus('Signed out cleanly.');
    });

    setStatus('Authentication verified.', 'var(--mint)');
    soundFX.flagCorrect();
  } catch (err) {
    setStatus(err?.message || 'Could not resolve team binding.', 'var(--crimson)');
    sessionCard.style.display = 'block';
    sessionCard.innerHTML = `
      <div style="font-size:0.88rem;color:var(--crimson)">${escapeHtml(err?.message || 'Verification failed')}</div>
      <div style="margin-top:14px">
        <button type="button" id="cf-signout-btn" class="cf-btn cf-btn-sm cf-ghost">Switch Google Account</button>
      </div>
    `;
    document.getElementById('cf-signout-btn').addEventListener('click', async () => {
      await signOutUser();
      setStatus('Signed out.');
    });
  }
}

async function boot() {
  const client = await initFirebaseClient();
  if (!client.configured) {
    envWarn.style.display = 'block';
    googleBtn.disabled = true;
    setStatus('Awaiting Firebase environment credentials in .env', 'var(--amber)');
    return;
  }

  googleBtn.addEventListener('click', async () => {
    googleBtn.disabled = true;
    setStatus('Opening Google Sign-In...', 'var(--ice)');
    try {
      await signInWithGoogle();
    } catch (err) {
      googleBtn.disabled = false;
      setStatus(err?.message || 'Google Sign-In cancelled.', 'var(--crimson)');
    }
  });

  await subscribeAuth((user) => {
    googleBtn.disabled = false;
    resolveSession(user);
  });
}

boot();
