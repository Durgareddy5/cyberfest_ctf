/**
 * CyberFest 2027 — Built-In Functional Command Terminal (`Ctrl+K` or `` ` ``).
 * Pages can register real live handlers (ls, open, submit, hint, score, view, etc.).
 */
import { soundFX } from './fx/audio-synth.js';

export class ConclaveTerminal {
  constructor(opts = {}) {
    this.promptLabel = opts.prompt || 'operator@cyberfest27:~$';
    this.handlers = new Map();
    this.history = [];
    this.histIdx = -1;
    this.isOpen = false;

    this.mount();
    this.registerCoreCommands();
    this.bindHotkeys();
  }

  mount() {
    const backdrop = document.createElement('div');
    backdrop.className = 'cf-term-backdrop';
    backdrop.id = 'cf-terminal-modal';
    backdrop.innerHTML = `
      <div class="cf-term-window" role="dialog" aria-modal="true" aria-label="CyberFest Conclave Terminal">
        <div class="cf-term-head">
          <div class="cf-term-dots"><span></span><span></span><span></span></div>
          <span>CONCLAVE TERMINAL · CYBERFEST 2027 · DDC CBIT</span>
          <button type="button" id="cf-term-close" style="background:none;border:none;color:var(--text-muted);cursor:pointer;font-family:var(--font-mono)">[ESC]</button>
        </div>
        <div class="cf-term-output" id="cf-term-output"></div>
        <div class="cf-term-input-row">
          <span class="cf-term-prompt">${this.promptLabel}</span>
          <input type="text" class="cf-term-input" id="cf-term-input" autocomplete="off" spellcheck="false" placeholder="Type 'help' to list commands..." />
        </div>
      </div>
    `;
    document.body.appendChild(backdrop);

    this.backdrop = backdrop;
    this.outputEl = backdrop.querySelector('#cf-term-output');
    this.inputEl = backdrop.querySelector('#cf-term-input');

    backdrop.querySelector('#cf-term-close').addEventListener('click', () => this.close());
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) this.close();
    });

    this.inputEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const val = this.inputEl.value.trim();
        this.inputEl.value = '';
        if (val) {
          this.history.unshift(val);
          this.histIdx = -1;
          this.execute(val);
        }
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (this.histIdx + 1 < this.history.length) {
          this.histIdx += 1;
          this.inputEl.value = this.history[this.histIdx];
        }
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (this.histIdx > 0) {
          this.histIdx -= 1;
          this.inputEl.value = this.history[this.histIdx];
        } else {
          this.histIdx = -1;
          this.inputEl.value = '';
        }
      } else {
        soundFX.key();
      }
    });

    this.print('CYBERFEST 2027 · DIGITAL DEFENCE CLUB · CBIT HYDERABAD', 'ice');
    this.print('Tactical CLI online. Type "help" for available commands.', 'muted');
    this.print('');
  }

  register(name, desc, fn) {
    this.handlers.set(name.toLowerCase(), { desc, fn });
  }

  registerCoreCommands() {
    this.register('help', 'List available commands', () => {
      this.print('AVAILABLE COMMANDS:', 'ice');
      for (const [cmd, { desc }] of this.handlers.entries()) {
        this.print(`  ${cmd.padEnd(14)} ${desc}`);
      }
    });

    this.register('clear', 'Clear terminal buffer', () => {
      this.outputEl.innerHTML = '';
    });

    this.register('cat', 'Inspect mission intel (try: cat mission.txt)', (args) => {
      const target = (args[0] || '').toLowerCase();
      if (target === 'mission.txt' || !target) {
        this.print('MISSION  ··· CyberFest 2027 National-Level CTF (Offline)', 'ice');
        this.print('HOST     ··· Digital Defence Club · CBIT Hyderabad (17.392° N, 78.317° E)');
        this.print('WINDOW   ··· 29–30 Jan 2027 · 3:30 PM Day 1 -> 9:00 AM Day 2 (17.5h)');
        this.print('DOMAINS  ··· Web · Crypto · Pwn · Rev · Forensics · Network · OSINT');
        this.print('TIERS    ··· Hard (>=30m) · Very Hard (>=1h) · Intense (>=1h30m)');
        this.print('FLAG FMT ··· DDC{...}', 'gold');
      } else {
        this.print(`cat: ${target}: No such file or directory`, 'crimson');
      }
    });

    this.register('sound', 'Toggle Web Audio SFX (sound on|off|toggle)', (args) => {
      const mode = (args[0] || 'toggle').toLowerCase();
      if ((mode === 'on' && !soundFX.isEnabled()) || (mode === 'off' && soundFX.isEnabled()) || mode === 'toggle') {
        soundFX.toggle();
      }
      this.print(`Audio synth: ${soundFX.isEnabled() ? 'ENABLED' : 'MUTED'}`, 'ice');
    });

    this.register('goto', 'Navigate pages (goto home|login|arena|scoreboard|admin)', (args) => {
      const map = {
        home: '/index.html',
        login: '/login.html',
        arena: '/arena.html',
        scoreboard: '/scoreboard.html',
        admin: '/admin.html',
      };
      const dest = map[(args[0] || '').toLowerCase()];
      if (!dest) {
        this.print('Usage: goto home | login | arena | scoreboard | admin', 'muted');
        return;
      }
      this.print(`Routing to ${dest}...`, 'mint');
      window.location.href = dest;
    });

    this.register('exit', 'Close terminal', () => this.close());
  }

  print(text, cls = '') {
    const div = document.createElement('div');
    div.className = `cf-term-line ${cls}`;
    div.textContent = text;
    this.outputEl.appendChild(div);
    this.outputEl.scrollTop = this.outputEl.scrollHeight;
  }

  async execute(raw) {
    this.print(`${this.promptLabel} ${raw}`, 'cmd');
    const parts = raw.match(/(?:[^\s"]+|"[^"]*")+/g) || [];
    const cmd = (parts[0] || '').toLowerCase();
    const args = parts.slice(1).map((a) => a.replace(/^"|"$/g, ''));

    const entry = this.handlers.get(cmd);
    if (!entry) {
      this.print(`bash: ${cmd}: command not found. Type "help".`, 'crimson');
      return;
    }
    try {
      await entry.fn(args, raw);
    } catch (err) {
      this.print(`Error: ${err?.message || err}`, 'crimson');
    }
  }

  open() {
    this.isOpen = true;
    this.backdrop.classList.add('open');
    soundFX.click();
    setTimeout(() => this.inputEl.focus(), 40);
  }

  close() {
    this.isOpen = false;
    this.backdrop.classList.remove('open');
  }

  toggle() {
    if (this.isOpen) this.close();
    else this.open();
  }

  bindHotkeys() {
    window.addEventListener('keydown', (e) => {
      const tag = (e.target?.tagName || '').toLowerCase();
      const inInput = tag === 'input' || tag === 'textarea' || tag === 'select';

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        this.toggle();
      } else if (e.key === '`' && !inInput) {
        e.preventDefault();
        this.toggle();
      } else if (e.key === 'Escape' && this.isOpen) {
        this.close();
      }
    });
  }
}

export function initTerminal(opts = {}) {
  const term = new ConclaveTerminal(opts);
  document.querySelectorAll('[data-open-terminal]').forEach((btn) => {
    btn.addEventListener('click', () => term.open());
  });
  window.__cfTerminal = term;
  return term;
}
