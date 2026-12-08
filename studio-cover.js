(() => {
  const root = document.querySelector('.studio-cover');
  if (!root) return;
  const panels = [...root.querySelectorAll('[data-cover-panel]')];
  const links = [...root.querySelectorAll('[data-cover-select]')];
  if (!panels.length || !links.length) return;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const connection = navigator.connection;

  function preparePreview(panel) {
    const video = panel.querySelector('[data-cover-preview]');
    const toggle = panel.querySelector('[data-cover-motion]');
    if (!video || !toggle || !('IntersectionObserver' in window)) return () => {};

    const portrait = video.dataset.portraitSrc && window.matchMedia('(max-aspect-ratio: 4/5)');
    let inView = false;
    let pausedByVisitor = false;
    let loadedSource;
    let failedSource;
    let generation = 0;

    function sync() {
      const attempt = ++generation;
      const source = portrait?.matches ? video.dataset.portraitSrc : video.dataset.src;
      if (source !== loadedSource) video.classList.remove('has-frame');
      const allowed = source !== failedSource && !reduced.matches && !connection?.saveData &&
        !['2g', 'slow-2g'].includes(connection?.effectiveType) && document.documentElement.dataset.pageMotion !== 'off';
      toggle.hidden = !allowed;
      toggle.classList.toggle('is-paused', pausedByVisitor);
      toggle.title = pausedByVisitor ? 'Play cover motion' : 'Pause cover motion';
      toggle.setAttribute('aria-label', toggle.title);

      if (panel.hidden || !allowed || pausedByVisitor || !inView || document.hidden || document.querySelector('dialog[open]')) {
        video.pause();
        return;
      }
      if (source !== loadedSource) {
        const playhead = video.currentTime;
        loadedSource = source;
        video.src = source;
        if (playhead > 0) video.currentTime = playhead;
      }
      video.play().catch(error => {
        if (attempt !== generation || error.name === 'AbortError') return;
        pausedByVisitor = true;
        sync();
      });
    }
    video.addEventListener('playing', () => video.classList.add('has-frame'));
    video.addEventListener('error', () => {
      failedSource = loadedSource;
      video.classList.remove('has-frame');
      sync();
    });
    toggle.addEventListener('click', () => { pausedByVisitor = !pausedByVisitor; sync(); });
    portrait?.addEventListener('change', sync);
    new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      sync();
    }, { threshold: .05 }).observe(video);
    return sync;
  }

  const previews = panels.map(preparePreview);
  const syncPreviews = () => previews.forEach(sync => sync());
  let current;
  function select(name) {
    if (name === current || !panels.some(panel => panel.dataset.coverPanel === name)) return;
    current = name;
    for (const panel of panels) panel.hidden = panel.dataset.coverPanel !== name;
    for (const link of links) {
      if (link.dataset.coverSelect === name) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
    }
    root.dataset.coverReady = 'true';
    syncPreviews();
  }

  function readLocation() {
    const hash = window.location.hash;
    const choice = links.find(link => link.hash === hash);
    if (choice) select(choice.dataset.coverSelect);
    else if (hash === '#project-studio-reel' || hash === '#flag-football') select('flag');
    else if (!current || !hash) select('wedding');
  }
  for (const link of links) link.addEventListener('click', event => {
    if (!event.defaultPrevented && !event.button && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
      select(link.dataset.coverSelect);
    }
  });
  window.addEventListener('hashchange', readLocation);
  document.addEventListener('visibilitychange', syncPreviews);
  document.addEventListener('chicagoshots:motion-change', syncPreviews);
  reduced.addEventListener('change', syncPreviews);
  connection?.addEventListener?.('change', syncPreviews);
  readLocation();
})();
