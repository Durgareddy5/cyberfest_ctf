// One request at a time, including manual refreshes and focus changes. Failures
// always schedule recovery; hidden pages stop polling until they become visible.
export function createRefreshLoop(task, {
  intervalMs = 3000, maxDelayMs = 30000, onError = () => {}, onSuccess = () => {},
  page = globalThis.document, window: win = globalThis.window,
} = {}) {
  let stopped = true, timer = null, running = null, failures = 0;
  const visible = () => !page || page.visibilityState !== 'hidden';
  const cancel = () => { clearTimeout(timer); timer = null; };
  function schedule() {
    cancel();
    if (stopped || !visible()) return;
    const delay = failures ? Math.min(maxDelayMs, intervalMs * 2 ** Math.min(failures, 5) * (0.9 + Math.random() * 0.2)) : intervalMs;
    timer = setTimeout(run, delay);
  }
  function run() {
    if (stopped || !visible()) return Promise.resolve();
    if (running) return running;
    cancel();
    running = Promise.resolve().then(task).then(value => {
      failures = 0;
      onSuccess(value);
      return value;
    }).catch(err => {
      failures++;
      if (onError(err) === false) stop();
    }).finally(() => { running = null; schedule(); });
    return running;
  }
  const wake = () => { cancel(); if (visible()) void run(); };
  function stop() {
    stopped = true;
    cancel();
    page?.removeEventListener('visibilitychange', wake);
    win?.removeEventListener('focus', wake);
    win?.removeEventListener('online', wake);
  }
  return {
    start() {
      if (!stopped) return running || Promise.resolve();
      stopped = false;
      page?.addEventListener('visibilitychange', wake);
      win?.addEventListener('focus', wake);
      win?.addEventListener('online', wake);
      return run();
    },
    async refresh() {
      cancel();
      if (running) await running;
      return run();
    },
    stop,
  };
}
