import {
  DOMAINS,
  injectBrandEmblems,
  startISTFooterClock,
  formatCountdownParts,
  renderStatusPill,
} from '../common.js';
import { initLattice } from '../fx/lattice-canvas.js';
import { initReticle } from '../fx/reticle.js';
import { initScrollReveals } from '../fx/scramble.js';
import { bindSoundToggleButton, soundFX } from '../fx/audio-synth.js';
import { triggerFlagBurst, showToast } from '../fx/celebrations.js';
import { initTerminal } from '../terminal.js';
import { subscribeAuth } from '../firebase-client.js';
import { requestJSON } from '../request.js';
import { createRefreshLoop } from '../refresh-loop.js';

injectBrandEmblems();
startISTFooterClock();
bindSoundToggleButton(document.getElementById('cf-sfx-btn'));

const lattice = initLattice('hero');
initReticle();
initScrollReveals();
const terminal = initTerminal();

// Render the 7 unified challenge domains & wire 3D lattice domain lock-on
const domainsGrid = document.getElementById('domains-grid');
if (domainsGrid) {
  domainsGrid.innerHTML = DOMAINS.map(
    (d) => `
    <article class="domain-card reveal-up" data-domain="${d.id}">
      <div class="domain-top">
        <span class="domain-idx">${d.code} // ${d.short}</span>
        <span class="font-mono muted" style="font-size:0.68rem">LOCK TARGET →</span>
      </div>
      <h3 class="domain-name">${d.name}</h3>
      <p class="domain-desc">${d.subtitle}</p>
    </article>
  `
  ).join('');

  domainsGrid.querySelectorAll('.domain-card').forEach((card) => {
    card.addEventListener('mouseenter', () => lattice.focusDomain(card.dataset.domain));
    card.addEventListener('mouseleave', () => lattice.focusDomain(null));
    card.addEventListener('click', () => {
      lattice.pulse('#86BECE');
      soundFX.click();
    });
  });
  initScrollReveals();
}

// Interactive Practice Warm-Up Flag (DDC{think_break_solve})
const WARMUP_B64 = 'RERDe3RoaW5rX2JyZWFrX3NvbHZlfQ==';
const WARMUP_EXPECTED = atob(WARMUP_B64);
let warmupHintIdx = 0;
const WARMUP_HINTS = [
  'Hint 1: Notice the `==` padding at the end — that is standard Base64 encoding.',
  'Hint 2: Run `echo "RERDe3RoaW5rX2JyZWFrX3NvbHZlfQ==" | base64 -d` (or decode it in browser DevTools via `atob(...)`).',
];

const warmupForm = document.getElementById('warmup-form');
const warmupInput = document.getElementById('warmup-input');
const warmupFeedback = document.getElementById('warmup-feedback');
const warmupHintBtn = document.getElementById('warmup-hint-btn');
const warmupSubmitBtn = document.getElementById('warmup-submit');

warmupHintBtn?.addEventListener('click', () => {
  const hint = WARMUP_HINTS[Math.min(warmupHintIdx, WARMUP_HINTS.length - 1)];
  warmupHintIdx += 1;
  soundFX.hintUnlock();
  warmupFeedback.style.color = 'var(--amber)';
  warmupFeedback.textContent = hint;
});

warmupForm?.addEventListener('submit', (e) => {
  e.preventDefault();
  const val = (warmupInput.value || '').trim();
  if (!val) return;
  if (val === WARMUP_EXPECTED) {
    warmupFeedback.style.color = 'var(--mint)';
    warmupFeedback.textContent = '✓ PRACTICE FLAG VERIFIED! You are ready for the CyberFest 2027 Arena.';
    soundFX.flagCorrect();
    triggerFlagBurst(warmupSubmitBtn, false);
    showToast({
      title: 'WARM-UP CAPTURED',
      message: `${WARMUP_EXPECTED} verified cleanly. Sign in with Google to enter the live Arena.`,
      severity: 'success',
    });
  } else {
    warmupFeedback.style.color = 'var(--crimson)';
    warmupFeedback.textContent = '✕ Incorrect flag. Expected format: DDC{...}';
    soundFX.flagWrong();
    warmupInput.classList.remove('shake-error');
    void warmupInput.offsetWidth;
    warmupInput.classList.add('shake-error');
  }
});

// Live server-authoritative countdown & telemetry polling
let serverEvent = null;
let lastSyncMs = Date.now();

async function fetchStatus() {
  try {
    const data = await requestJSON('/api/status');

    serverEvent = data.event;
    lastSyncMs = Date.now();

    renderStatusPill(document.getElementById('hero-status-pill'), serverEvent.effectiveStatus);

    const intelStatus = document.getElementById('intel-status-text');
    if (intelStatus) {
      const map = {
        live: 'LIVE · ARENA OPEN',
        paused: 'PAUSED BY ADMIN',
        ended: 'CONCLUDED · VERIFICATION',
        pre_event: 'STANDBY · AWAITING LAUNCH',
      };
      intelStatus.textContent = map[serverEvent.effectiveStatus] || 'STANDBY';
    }

    const cdHeading = document.getElementById('cd-heading');
    if (cdHeading) {
      cdHeading.textContent =
        serverEvent.effectiveStatus === 'live'
          ? 'TIME REMAINING IN LIVE ARENA'
          : serverEvent.effectiveStatus === 'paused'
          ? 'EVENT PAUSED — REMAINING CLOCK FROZEN'
          : serverEvent.effectiveStatus === 'ended'
          ? 'CYBERFEST 2027 CTF CONCLUDED'
          : 'COUNTDOWN TO ARENA LAUNCH (IST)';
    }

    const teamsEl = document.getElementById('hud-teams-count');
    const solvesEl = document.getElementById('hud-solves-count');
    if (teamsEl) teamsEl.textContent = String(data.stats?.teamsCount ?? 0);
    if (solvesEl) solvesEl.textContent = String(data.stats?.totalSolves ?? 0);
  } catch (err) {
    const status = document.getElementById('intel-status-text');
    if (status) status.textContent = serverEvent ? 'CONNECTION INTERRUPTED · RETRYING' : 'UNABLE TO CONNECT · RETRYING';
    throw err;
  }
}

function tickCountdown() {
  if (!serverEvent) return;
  let rem = serverEvent.remainingMs || 0;
  if (serverEvent.effectiveStatus === 'live' || serverEvent.effectiveStatus === 'pre_event') {
    rem = Math.max(0, rem - (Date.now() - lastSyncMs));
  }
  const parts = formatCountdownParts(rem);
  document.getElementById('cd-days').textContent = parts.days;
  document.getElementById('cd-hours').textContent = parts.hours;
  document.getElementById('cd-mins').textContent = parts.minutes;
  document.getElementById('cd-secs').textContent = parts.seconds;
}

const statusRefresh = createRefreshLoop(fetchStatus, { intervalMs: 5000 });
void statusRefresh.start();
window.addEventListener('pagehide', () => statusRefresh.stop());
window.addEventListener('pageshow', e => { if (e.persisted) void statusRefresh.start(); });
setInterval(tickCountdown, 250);

// Update nav/hero CTA if already signed in with Google
subscribeAuth((user) => {
  if (!user) return;
  const navBtn = document.getElementById('cf-nav-auth-btn');
  const heroBtn = document.getElementById('hero-primary-cta');
  if (navBtn) {
    navBtn.href = '/arena.html';
    navBtn.textContent = 'Enter Arena';
  }
  if (heroBtn) {
    heroBtn.href = '/arena.html';
    heroBtn.textContent = 'Enter Live Arena →';
  }
});

// Wire extra landing terminal commands
terminal.register('warmup', 'Decode hint for landing page warm-up challenge', () => {
  terminal.print(`Intercepted string: ${WARMUP_B64}`, 'ice');
  terminal.print('Tip: Try Base64 decoding to uncover DDC{...}', 'muted');
});

terminal.register('status', 'Check live CyberFest CTF event status', () => {
  if (!serverEvent) {
    terminal.print('Fetching server status...', 'muted');
    return;
  }
  terminal.print(`STATE: ${serverEvent.effectiveStatus.toUpperCase()}`, 'ice');
  terminal.print(`CLOCK: ${formatCountdownParts(serverEvent.remainingMs || 0).compact}`, 'gold');
});
