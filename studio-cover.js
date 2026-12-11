(() => {
  const root = document.querySelector('.studio-cover');
  const details = document.querySelector('.cover-details');
  if (!root || !details) return;
  const panels = [...root.querySelectorAll('[data-cover-panel]')];
  const links = [...details.querySelectorAll('[data-cover-select]')];
  const credits = [...details.querySelectorAll('[data-cover-details]')];
  if (!panels.length || !links.length) return;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const connection = navigator.connection;

  function preparePreview(panel) {
    const video = panel.querySelector('[data-cover-preview]');
    if (!video || !('IntersectionObserver' in window)) return () => {};

    const portrait = video.dataset.portraitSrc && window.matchMedia('(max-aspect-ratio: 4/5)');
    let inView = false;
    let loadedSource;
    let failedSource;
    let generation = 0;

    function sync() {
      const attempt = ++generation;
      const source = portrait?.matches ? video.dataset.portraitSrc : video.dataset.src;
      if (source !== loadedSource) video.classList.remove('has-frame');
      const allowed = source !== failedSource && !reduced.matches && !connection?.saveData &&
        !['2g', 'slow-2g'].includes(connection?.effectiveType) && document.documentElement.dataset.pageMotion !== 'off';

      if (panel.hidden || !allowed || !inView || document.hidden || document.querySelector('dialog[open]')) {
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
        video.pause();
        video.classList.remove('has-frame');
      });
    }
    video.addEventListener('playing', () => video.classList.add('has-frame'));
    video.addEventListener('error', () => {
      failedSource = loadedSource;
      video.classList.remove('has-frame');
      sync();
    });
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
  function select(name, announceCut = false) {
    const selected = panels.find(panel => panel.dataset.coverPanel === name);
    if (!selected || name === current) return;
    const previous = current;
    current = name;
    for (const panel of panels) panel.hidden = panel !== selected;
    for (const credit of credits) credit.hidden = credit.dataset.coverDetails !== name;
    for (const link of links) {
      if (link.dataset.coverSelect === name) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
    }
    root.dataset.coverReady = 'true';
    if (announceCut && previous && typeof window.CustomEvent === 'function') {
      root.dispatchEvent(new CustomEvent('chicagoshots:cover-change'));
    }
    syncPreviews();
    return selected;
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
      const selected = select(link.dataset.coverSelect, true);
      if (typeof window.history?.pushState === 'function') {
        try {
          if (window.location.hash !== link.hash) window.history.pushState(null, '', link.hash);
        } catch { return; }
        event.preventDefault();
        if (selected) {
          window.scrollTo({ top: 0, behavior: 'instant' });
          selected.focus({ preventScroll: true });
        }
      }
    }
  });
  window.addEventListener('hashchange', readLocation);
  window.addEventListener('popstate', readLocation);
  document.addEventListener('visibilitychange', syncPreviews);
  document.addEventListener('chicagoshots:motion-change', syncPreviews);
  reduced.addEventListener('change', syncPreviews);
  connection?.addEventListener?.('change', syncPreviews);
  readLocation();
})();
