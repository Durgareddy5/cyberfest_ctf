export function bindDialog(backdrop, initialFocus = null) {
  let previousFocus = null;
  const panel = backdrop.querySelector('[role="dialog"]') || backdrop;
  panel.tabIndex = -1;
  backdrop.setAttribute('aria-hidden', 'true');
  backdrop.addEventListener('keydown', event => {
    if (event.key !== 'Tab' || !backdrop.classList.contains('open')) return;
    const items = [...panel.querySelectorAll('button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]')]
      .filter(el => el.getClientRects().length && !el.closest('[hidden]'));
    const first = items[0] || panel, last = items.at(-1) || panel;
    if (!items.length || (event.shiftKey && document.activeElement === first) || (!event.shiftKey && document.activeElement === last)) {
      event.preventDefault(); (event.shiftKey ? last : first).focus();
    }
  });
  return {
    open() {
      if (backdrop.classList.contains('open')) return;
      previousFocus = document.activeElement;
      backdrop.classList.add('open');
      backdrop.setAttribute('aria-hidden', 'false');
      const target = typeof initialFocus === 'function' ? initialFocus() : initialFocus;
      (target || panel.querySelector('button') || panel).focus();
    },
    close() {
      if (!backdrop.classList.contains('open')) return;
      const restore = backdrop.contains(document.activeElement);
      backdrop.classList.remove('open');
      backdrop.setAttribute('aria-hidden', 'true');
      if (restore && previousFocus?.isConnected) previousFocus.focus();
    },
  };
}
