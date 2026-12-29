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

  const control = root.querySelector?.('[data-preview-toggle]');
  const compact = window.matchMedia('(max-width: 900px)');
  // Small screens start with the still. Explicit play works with reduced motion.
  let manual;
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
      const compactSource = video.clientWidth && video.clientWidth <= 960 && video.dataset.compactSrc;
      const source = portrait?.matches ? video.dataset.portraitSrc : (compactSource || video.dataset.src);
      if (source !== loadedSource) video.classList.remove('has-frame');
      const autoplay = !compact.matches && !reduced.matches && !connection?.saveData &&
        !['2g', 'slow-2g'].includes(connection?.effectiveType) && document.documentElement.dataset.pageMotion !== 'off';
      const allowed = source !== failedSource && (manual ?? autoplay);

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
        updateControl();
      });
    }
    function updateControl() {
      if (!control || panel.hidden) return;
      control.hidden = false;
      control.toggleAttribute('data-playing', !video.paused);
      control.textContent = failedSource === loadedSource && failedSource ? 'Preview unavailable'
        : video.paused ? 'Play preview' : 'Pause preview';
      control.disabled = Boolean(failedSource && failedSource === loadedSource);
      control.setAttribute('aria-controls', panel.id);
    }
    control?.addEventListener('click', () => {
      if (panel.hidden) return;
      manual = video.paused;
      sync();
      updateControl();
    });
    video.addEventListener('playing', () => { video.classList.add('has-frame'); updateControl(); });
    video.addEventListener('pause', updateControl);
    video.addEventListener('error', () => {
      failedSource = loadedSource;
      updateControl();
      video.classList.remove('has-frame');
      sync();
    });
    portrait?.addEventListener('change', sync);
    compact.addEventListener('change', sync);
    new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      updateControl();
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
    if (manual === true) manual = undefined;
    if (control) {
      control.disabled = false;
      control.textContent = 'Play preview';
      control.setAttribute('aria-controls', selected.id);
    }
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
  document.addEventListener('chicagoshots:motion-change', event => {
    if (event.detail?.enabled === false) manual = undefined;
    syncPreviews();
  });
  reduced.addEventListener('change', () => { manual = undefined; syncPreviews(); });
  connection?.addEventListener?.('change', syncPreviews);
  readLocation();
})();
