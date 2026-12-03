(() => {
  const video = document.querySelector('[data-cover-preview]');
  const toggle = document.querySelector('[data-cover-motion]');
  if (!video || !toggle || !('IntersectionObserver' in window)) return;

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const connection = navigator.connection;
  let inView = false;
  let pausedByVisitor = false;
  let failed = false;
  let request = 0;

  function sync() {
    const currentRequest = ++request;
    const allowed = !failed && !reduced.matches && !connection?.saveData &&
      !['2g', 'slow-2g'].includes(connection?.effectiveType) && document.documentElement.dataset.pageMotion !== 'off';
    toggle.hidden = !allowed;
    toggle.classList.toggle('is-paused', pausedByVisitor);
    toggle.title = pausedByVisitor ? 'Play cover motion' : 'Pause cover motion';
    toggle.setAttribute('aria-label', toggle.title);

    if (!allowed || pausedByVisitor || !inView || document.hidden || document.querySelector('dialog[open]')) {
      video.pause();
      return;
    }
    if (!video.hasAttribute('src')) video.src = video.dataset.src;
    video.play().catch(error => {
      if (currentRequest !== request || error.name === 'AbortError') return;
      pausedByVisitor = true;
      sync();
    });
  }
  video.addEventListener('playing', () => video.classList.add('has-frame'));
  video.addEventListener('error', () => {
    failed = true;
    video.classList.remove('has-frame');
    sync();
  });
  toggle.addEventListener('click', () => { pausedByVisitor = !pausedByVisitor; sync(); });
  document.addEventListener('visibilitychange', sync);
  document.addEventListener('chicagoshots:motion-change', sync);
  reduced.addEventListener('change', sync);
  connection?.addEventListener?.('change', sync);
  new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting;
    sync();
  }, { threshold: .05 }).observe(video.closest('.studio-poster'));
})();
