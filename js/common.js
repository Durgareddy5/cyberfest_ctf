/**
 * Shared UI helpers, CyberFest 2027 bird-wing emblem SVG, IST live clock & countdown formatter.
 */

export const BIRD_EMBLEM_IMG = `<img class="cf-emblem" src="/assets/cyberfest-emblem.webp" alt="CyberFest 2027" decoding="async" />`;

export const DOMAINS = [
  { id: 'web', code: '01', name: 'Web Exploitation', short: 'WEB', subtitle: 'SQLi, XSS, SSRF, IDOR, auth bypass & server-side chains.' },
  { id: 'crypto', code: '02', name: 'Cryptography', short: 'CRYPTO', subtitle: 'Ciphers, hashes, RSA, ECC, lattices & custom protocols.' },
  { id: 'pwn', code: '03', name: 'Binary Exploitation', short: 'PWN', subtitle: 'Memory corruption, overflows, ROP chains, heap & own the box.' },
  { id: 'rev', code: '04', name: 'Reverse Engineering', short: 'REV', subtitle: 'Disassemble, decompile, defeat obfuscation & uncover logic.' },
  { id: 'forensics', code: '05', name: 'Digital Forensics', short: 'FORENSICS', subtitle: 'Memory dumps, disk images, timelines & covert artifacts.' },
  { id: 'network', code: '06', name: 'Network Security', short: 'NETWORK', subtitle: 'Packet forensics, protocol abuse, C2 traffic & lateral movement.' },
  { id: 'osint', code: '07', name: 'OSINT', short: 'OSINT', subtitle: 'Track digital footprints, geolocation & open-source threat intel.' },
];

export const DOMAIN_MAP = Object.fromEntries(DOMAINS.map((d) => [d.id, d]));

export const DIFFICULTY_META = {
  hard: { label: 'HARD', est: '≥ 30 MIN', cls: 'cf-pill-ice', pts: 300, fb: 50 },
  very_hard: { label: 'VERY HARD', est: '≥ 1 HR', cls: 'cf-pill-amber', pts: 500, fb: 100 },
  intense: { label: 'INTENSE', est: '≥ 1 HR 30 MIN', cls: 'cf-pill-crimson', pts: 800, fb: 150 },
};

export function isDemoMode() {
  const params = new URLSearchParams(window.location.search);
  return params.get('demo') === '1' || sessionStorage.getItem('cf27_demo') === '1';
}

export function setDemoMode(enabled) {
  if (enabled) sessionStorage.setItem('cf27_demo', '1');
  else sessionStorage.removeItem('cf27_demo');
}

export function formatCountdownParts(ms) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return {
    days: pad(days),
    hours: pad(hours),
    minutes: pad(minutes),
    seconds: pad(seconds),
    compact: days > 0 ? `${days}D ${pad(hours)}:${pad(minutes)}:${pad(seconds)}` : `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`,
  };
}

export function formatTimeAgo(ts) {
  if (!ts) return '—';
  const diff = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diff < 60) return `${diff}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return new Date(ts).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
}

export function formatISTTime(ts = Date.now()) {
  return new Date(ts).toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function startISTFooterClock(selector = '#cf-ist-clock') {
  const el = document.querySelector(selector);
  if (!el) return;
  const tick = () => {
    el.textContent = `HYDERABAD, IN · ${formatISTTime()} IST`;
  };
  tick();
  setInterval(tick, 1000);
}

export function injectBrandEmblems() {
  document.querySelectorAll('[data-cf-emblem]').forEach((el) => {
    el.innerHTML = BIRD_EMBLEM_IMG;
  });
}

export function renderStatusPill(el, status) {
  if (!el) return;
  const map = {
    live: { cls: 'cf-pill cf-pill-mint', dot: 'live-dot mint', text: 'ARENA LIVE' },
    paused: { cls: 'cf-pill cf-pill-amber', dot: 'live-dot amber', text: 'PAUSED' },
    ended: { cls: 'cf-pill cf-pill-crimson', dot: 'live-dot crimson', text: 'CTF ENDED' },
    pre_event: { cls: 'cf-pill cf-pill-ice', dot: 'live-dot', text: 'STANDBY · PRE-EVENT' },
  };
  const cfg = map[status] || map.pre_event;
  el.className = cfg.cls;
  el.innerHTML = `<span class="${cfg.dot}"></span>${cfg.text}`;
}
