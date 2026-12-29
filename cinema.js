// Native cinema viewer and the featured-project stage. Media loads on demand.
(() => {
  const showcase = document.querySelector('.showcase');
  const dialog = document.querySelector('[data-stage-screen]');
  if (!showcase || !dialog) return;
  const archive = showcase.closest('[data-studio-archive]');

  const buttons = [...showcase.querySelectorAll('[data-stage-select]')];
  const panels = [...showcase.querySelectorAll('[data-stage-panel]')];
  const images = [...showcase.querySelectorAll('[data-stage-image]')];
  const picker = showcase.querySelector('[data-stage-picker]');
  const preview = showcase.querySelector('[data-stage-preview]');
  const motionButton = showcase.querySelector('[data-stage-motion-toggle]');
  const featureOpen = showcase.querySelector('[data-feature-open]');
  const featureLabel = featureOpen?.querySelector('[data-feature-open-label]');
  const player = dialog.querySelector('[data-stage-video]');
  const title = dialog.querySelector('[data-stage-title]');
  const media = dialog.querySelector('.stage-screen-media');
  const status = dialog.querySelector('[data-stage-status]');
  const closeButton = dialog.querySelector('[data-stage-close]');
  const shareButton = dialog.querySelector('[data-share-project]');
  const score = document.querySelector('[data-site-score]');
  if (!buttons.length || !player || !title || !status || !preview || !motionButton) return;

  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const connection = navigator.connection;
  const canOpenDialog = typeof dialog.showModal === 'function';
  const filmByUrl = new Map();
  const films = [];
  let project = 'wedding';
  let currentFilm = null;
  let opener = null;
  let openingScroll = null;
  let portal = null;
  let generation = 0;
  let inView = !('IntersectionObserver' in window);
  let motionPaused = false;
  let contextAnimations = [];
  let panelAnimation = null;
  try { motionPaused = localStorage.getItem('chicagoshots-backdrop') === 'paused'; } catch {}

  function pageMotionAllowed() {
    return document.documentElement?.dataset?.pageMotion !== 'off';
  }
  function stopContextMotion() {
    for (const animation of contextAnimations) animation?.cancel();
    contextAnimations = [];
  }
  function stopPanelMotion() {
    panelAnimation?.cancel();
    panelAnimation = null;
  }

  function portalAllowed() {
    const preference = document.documentElement.dataset.chicagoEffects;
    return preference !== 'soft' && preference !== 'off' && !reducedMotion?.matches
      && !document.hidden && decorationAllowed() && typeof dialog.animate === 'function';
  }

  function posterAt(trigger) {
    const image = trigger?.querySelector('.project-art > img, img')
      || trigger?.closest('[data-cover-panel]')?.querySelector('.wedding-frame img, .cover-frame img')
      || trigger?.closest('[data-hero-explorer]')?.querySelector('.showcase-cover.is-current');
    if (!image?.naturalWidth || !image.naturalHeight || !image.currentSrc) return null;
    const frame = image.closest('.project-art, .wedding-frame, .cover-frame') || image;
    const rect = frame.getBoundingClientRect();
    if (rect.width < 12 || rect.height < 12 || rect.bottom <= 0 || rect.right <= 0
      || rect.top >= window.innerHeight || rect.left >= window.innerWidth) return null;
    const style = getComputedStyle(image);
    return { image, rect, fit: style.objectFit, position: style.objectPosition, radius: getComputedStyle(frame).borderTopLeftRadius };
  }

  function imageBox(image, frame, fit, position = '50% 50%') {
    const scaleX = frame.width / image.naturalWidth;
    const scaleY = frame.height / image.naturalHeight;
    const scale = fit === 'cover' ? Math.max(scaleX, scaleY) : Math.min(scaleX, scaleY);
    const width = image.naturalWidth * scale;
    const height = image.naturalHeight * scale;
    const [horizontal, vertical] = position.split(' ');
    const offset = (value, gap) => value?.endsWith('%') ? gap * parseFloat(value) / 100
      : value?.endsWith('px') ? parseFloat(value) : gap / 2;
    return { left: frame.left + offset(horizontal, frame.width - width), top: frame.top + offset(vertical, frame.height - height), width, height };
  }

  function settlePortal(close = true) {
    if (!portal) return;
    const active = portal;
    portal = null;
    for (const animation of active.animations) animation.cancel();
    active.layer.remove();
    delete dialog.dataset.cinemaPortal;
    if (active.closing && close && dialog.open) dialog.close();
  }

  function playPortal(anchor, closing = false) {
    const screen = player.getBoundingClientRect();
    if (screen.width < 12 || screen.height < 12) return false;
    const poster = imageBox(anchor.image, anchor.rect, anchor.fit, anchor.position);
    const destination = imageBox(anchor.image, screen, 'contain');
    const layer = element('div', 'cinema-portal-layer');
    const shade = element('div', 'cinema-portal-shade');
    const frame = element('div', 'cinema-portal-frame');
    const art = element('img', 'cinema-portal-poster');
    layer.setAttribute('aria-hidden', 'true');
    art.alt = '';
    art.src = anchor.image.currentSrc;
    art.style.left = `${destination.left}px`;
    art.style.top = `${destination.top}px`;
    art.style.width = `${destination.width}px`;
    art.style.height = `${destination.height}px`;
    frame.append(art);
    layer.append(shade, frame);
    dialog.dataset.cinemaPortal = closing ? 'closing' : 'opening';
    dialog.dataset.cinemaPortalUsed = '';
    dialog.append(layer);

    const clip = (rect, radius) => `inset(${rect.top}px ${layer.clientWidth - rect.right}px ${layer.clientHeight - rect.bottom}px ${rect.left}px round ${radius})`;
    const travel = 'cubic-bezier(.22,.82,.24,1)';
    const options = { duration: closing ? 310 : 470, fill: 'both', direction: closing ? 'reverse' : 'normal' };
    const atScreen = clip(screen, '0px');
    const frameAnimation = frame.animate([
      { clipPath: clip(anchor.rect, anchor.radius), opacity: 1, easing: travel },
      { clipPath: atScreen, opacity: 1, offset: .86 },
      { clipPath: atScreen, opacity: 0 },
    ], options);
    const artAnimation = art.animate([
      { transform: `translate3d(${poster.left - destination.left}px, ${poster.top - destination.top}px, 0) scale(${poster.width / destination.width})`, easing: travel },
      { transform: 'none', offset: .86 },
      { transform: 'none' },
    ], options);
    const shadeAnimation = shade.animate([{ opacity: 0 }, { opacity: .82, offset: .33 }, { opacity: 1 }], options);
    const reveal = [dialog.querySelector('.stage-screen-bar'), projectContext, media, status, afterFilm, toolbar, shareStatus]
      .filter(Boolean).map(control => control.animate([
        { opacity: 0 }, { opacity: 0, offset: .77 }, { opacity: 1 },
      ], { ...options, easing: 'linear' }));
    const active = { animations: [frameAnimation, artAnimation, shadeAnimation, ...reveal], layer, closing };
    portal = active;
    frameAnimation.finished.then(() => { if (portal === active) settlePortal(); }, () => {});
    return true;
  }

  function resolvedSource(source) {
    try {
      const url = new URL(source, location.href);
      if (location.protocol === 'file:' && url.protocol === 'file:' && String(source).startsWith('assets/')) return url.href;
      return ['http:', 'https:'].includes(url.protocol) ? url.href : null;
    } catch { return null; }
  }

  function registerFilm(link, metadata = {}) {
    const url = resolvedSource(link.dataset.filmSrc || link.getAttribute('href'));
    if (!url) return null;
    let film = filmByUrl.get(url);
    if (!film) {
      film = { url, title: link.dataset.filmTitle || link.dataset.stagePlay || 'ChicagoShots film', poster: link.dataset.filmPoster || '', contextId: link.dataset.filmId || metadata.project || '', service: link.dataset.filmService?.trim() || '', note: link.dataset.filmNote?.trim() || '', ...metadata };
      films.push(film);
      filmByUrl.set(url, film);
    } else {
      if (!film.poster && link.dataset.filmPoster) film.poster = link.dataset.filmPoster;
      if (!film.anchorId && link.id) film.anchorId = link.id;
      if (!film.contextId && link.dataset.filmId) film.contextId = link.dataset.filmId;
      if (!film.service && link.dataset.filmService) film.service = link.dataset.filmService.trim();
      if (!film.note && link.dataset.filmNote) film.note = link.dataset.filmNote.trim();
    }
    return film;
  }

  // The main five films lead the playlist; the photography project stays a gallery.
  for (const panel of panels) {
    const link = panel.querySelector('[data-stage-play]');
    if (!link) continue;
    const key = panel.dataset.stagePanel;
    const image = images.find(item => item.dataset.stageImage === key);
    registerFilm(link, { project: key, primary: true, poster: image?.dataset.stageSrc || image?.getAttribute('src') || '' });
  }
  for (const link of document.querySelectorAll('[data-film-src]')) {
    registerFilm(link, { anchorId: link.id || (link.dataset.filmId ? 'project-' + link.dataset.filmId : '') });
  }
  // Preserve the alternate campaign films and give each an exact deep link.
  for (const link of showcase.querySelectorAll('[data-stage-play]')) {
    const panel = link.closest('[data-stage-panel]');
    const url = resolvedSource(link.getAttribute('href'));
    if (!url || filmByUrl.has(url)) continue;
    if (!link.id) {
      const basename = new URL(url).pathname.split('/').pop().replace(/\.[^.]+$/, '');
      link.id = 'project-' + panel.dataset.stagePanel + '-' + basename;
    }
    registerFilm(link, { project: panel.dataset.stagePanel, primary: false, anchorId: link.id });
  }

  const services = {
    wedding: { label: 'Weddings & milestones', value: 'Wedding or milestone', query: 'wedding', action: 'Plan a wedding film' },
    sports: { label: 'Sports & athletes', value: 'Sports or athlete', query: 'sports', action: 'Plan a sports shoot' },
    podcast: { label: 'Podcasts & expert media', value: 'Podcast or expert series', query: 'podcast', action: 'Plan a podcast shoot' },
    brand: { label: 'Brand & business content', value: 'Brand or business content', query: 'brand', action: 'Plan a brand film' },
    other: { label: 'Film production', value: 'Other production', query: 'other', action: 'Plan your film' },
  };
  const projectFacts = {
    wedding: { service: 'wedding', color: '#e7bd94', note: 'A 14-second moment from The Reinhofers wedding film.' },
    training: { service: 'sports', color: '#b3dfcf', note: 'Mount Carmel football in the Training Day athlete film.' },
    flag: { service: 'sports', color: '#eab1d9', note: 'Lady Raiders Elite, on the flag football field.' },
    podcast: { service: 'podcast', color: '#efb9a2', note: 'The Hot Flash Docs conversation on strength training and cardiac rehabilitation.' },
    ultimate: { service: 'brand', color: '#d2b8f5', note: 'A 14-second excerpt from the Ultimate Treasures holiday retail spot.' },
    hawks: { service: 'sports', color: '#b1ccff', note: 'The complete Hawks 2025 football mix.' },
    'soldier-field': { service: 'sports', color: '#9edee5', note: 'The full Soldier Field 2026 football film.' },
  };
  function contextFor(film) {
    const key = film.contextId || film.project;
    const facts = Object.hasOwn(projectFacts, key) ? projectFacts[key] : {
      service: Object.hasOwn(services, film.service) ? film.service : 'other', color: '#b1ccff', note: film.note || '',
    };
    return { ...facts, ...services[facts.service] };
  }
  function nextFilm() {
    return currentFilm ? films[(films.indexOf(currentFilm) + 1) % films.length] : null;
  }

  function element(tag, className, text) {
    const item = document.createElement(tag);
    if (className) item.className = className;
    if (text) item.textContent = text;
    return item;
  }
  function control(label, attribute) {
    const item = element('button', 'cinema-control', label);
    item.type = 'button';
    item.setAttribute(attribute, '');
    return item;
  }
  const toolbar = element('div', 'cinema-toolbar');
  const navigation = element('div', 'cinema-film-navigation');
  navigation.setAttribute('role', 'group');
  navigation.setAttribute('aria-label', 'Browse films');
  const previous = control('Previous film', 'data-cinema-previous');
  const next = control('Next film', 'data-cinema-next');
  const count = element('span', 'cinema-count');
  count.setAttribute('aria-live', 'polite');
  navigation.append(previous, count, next);
  const nextSummary = element('span', 'cinema-next-summary');
  navigation.append(nextSummary);
  const recovery = element('div', 'cinema-recovery');
  const retry = control('Try again', 'data-cinema-retry');
  retry.hidden = true;
  const original = element('a', 'cinema-control', 'Open video');
  original.setAttribute('data-cinema-original', '');
  original.href = films[0].url;
  original.target = '_blank';
  original.rel = 'noopener';
  recovery.append(retry, original);
  toolbar.append(navigation, recovery);
  const shareStatus = element('p', 'cinema-share-status');
  shareStatus.setAttribute('role', 'status');
  shareStatus.hidden = true;
  const ambient = element('img', 'cinema-ambient');
  ambient.alt = '';
  ambient.decoding = 'async';
  ambient.setAttribute('aria-hidden', 'true');
  ambient.hidden = true;
  const projectContext = element('section', 'cinema-project-context');
  projectContext.setAttribute('aria-label', 'About this project');
  const contextCopy = element('div', 'cinema-context-copy');
  const contextMeta = element('p', 'cinema-context-meta');
  const category = element('span', 'cinema-category');
  const duration = element('span', 'cinema-duration');
  duration.hidden = true;
  contextMeta.append(category, duration);
  const projectNote = element('p', 'cinema-project-note');
  contextCopy.append(contextMeta, projectNote);
  const inquiry = element('a', 'cinema-control cinema-inquiry');
  inquiry.setAttribute('data-cinema-inquiry', '');
  inquiry.href = '#contact';
  projectContext.append(contextCopy, inquiry);
  const afterFilm = element('section', 'cinema-end-card');
  afterFilm.setAttribute('aria-label', 'After this film');
  afterFilm.hidden = true;
  const nextArt = element('img', 'cinema-next-art');
  nextArt.alt = '';
  nextArt.decoding = 'async';
  const nextCopy = element('div', 'cinema-end-copy');
  const endLabel = element('p', 'cinema-end-label', 'Up next');
  const nextTitle = element('h3', 'cinema-next-title');
  const nextCategory = element('p', 'cinema-next-category');
  nextCopy.append(endLabel, nextTitle, nextCategory);
  const endActions = element('div', 'cinema-end-actions');
  const replay = control('Replay film', 'data-cinema-replay');
  const watchNext = control('Watch next film', 'data-cinema-watch-next');
  endActions.append(replay, watchNext);
  afterFilm.append(nextArt, nextCopy, endActions);
  if (media) dialog.insertBefore(projectContext, media);
  else dialog.append(projectContext);
  dialog.append(ambient, afterFilm, toolbar, shareStatus);

  function decorationAllowed() {
    return !connection?.saveData && !['2g', 'slow-2g'].includes(connection?.effectiveType);
  }
  function syncCinemaArt() {
    const allowed = decorationAllowed();
    dialog.dataset.lowData = String(!allowed);
    const poster = dialog.open && allowed ? currentFilm?.poster : '';
    ambient.hidden = !poster;
    if (poster) {
      if (ambient.getAttribute('src') !== poster) ambient.src = poster;
    } else ambient.removeAttribute('src');
    const upcoming = nextFilm();
    const nextPoster = dialog.open && !afterFilm.hidden && allowed ? upcoming?.poster : '';
    nextArt.hidden = !nextPoster;
    if (nextPoster) {
      if (nextArt.getAttribute('src') !== nextPoster) nextArt.src = nextPoster;
    } else nextArt.removeAttribute('src');
  }
  function updateProjectContext(film) {
    const context = contextFor(film);
    dialog.style.setProperty('--cinema-accent', context.color);
    category.textContent = context.label;
    projectNote.textContent = context.note;
    projectNote.hidden = !context.note;
    inquiry.textContent = context.action;
    inquiry.dataset.projectType = context.value;
    const home = location.protocol === 'file:' ? 'index.html' : '/';
    inquiry.setAttribute('href', home + '?project=' + context.query + '#contact');
    inquiry.setAttribute('aria-label', context.action + ' with ChicagoShots');
    duration.hidden = true;
    duration.textContent = '';
    const upcoming = nextFilm();
    nextSummary.textContent = 'Up next: ' + upcoming.title;
    next.setAttribute('aria-label', 'Next film: ' + upcoming.title);
    previous.setAttribute('aria-label', 'Previous film: ' + films[(films.indexOf(film) - 1 + films.length) % films.length].title);
    nextTitle.textContent = upcoming.title;
    nextCategory.textContent = contextFor(upcoming).label;
    watchNext.setAttribute('aria-label', 'Watch next film: ' + upcoming.title);
    afterFilm.hidden = true;
    syncCinemaArt();
    stopContextMotion();
    if (!dialog.dataset.cinemaPortal && pageMotionAllowed() && !document.hidden && !reducedMotion?.matches && decorationAllowed()) {
      contextAnimations.push(contextCopy.animate?.([{ opacity: .35, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }], { duration: 240, easing: 'ease-out' }));
      contextAnimations.push(media?.animate?.([{ opacity: .6 }, { opacity: 1 }], { duration: 280, easing: 'ease-out' }));
    }
  }

  function setStatus(message, state) {
    status.textContent = message;
    if (state) dialog.dataset.playback = state;
    retry.hidden = state !== 'error' && state !== 'stalled';
  }

  function syncBackdrop() {
    const image = images.find(item => item.dataset.stageImage === project);
    const source = image?.dataset.stageMotion;
    const motionAllowed = pageMotionAllowed() && !reducedMotion?.matches && !connection?.saveData && !['2g', 'slow-2g'].includes(connection?.effectiveType);
    motionButton.hidden = !source || !motionAllowed || dialog.open;
    motionButton.dataset.paused = String(motionPaused);
    const label = motionPaused ? 'Play backdrop motion' : 'Pause backdrop motion';
    motionButton.setAttribute('aria-label', label);
    motionButton.title = label;
    if (preview.hasAttribute('src') && (preview.getAttribute('src') !== source || !motionAllowed)) {
      preview.pause();
      preview.classList.remove('is-ready');
      preview.removeAttribute('src');
      preview.load();
    }
    if (!source || !motionAllowed || !inView || document.hidden || motionPaused || dialog.open) {
      preview.pause();
      return;
    }
    if (!preview.hasAttribute('src')) {
      preview.dataset.stageProject = project;
      preview.src = source;
    }
    void preview.play().catch(() => {});
  }

  function primaryFilm(key) {
    return films.find(film => film.primary && film.project === key);
  }

  function selectProject(key, { writeHistory = true, animate = true, source = 'manual', direction: intent } = {}) {
    const panel = panels.find(item => item.dataset.stagePanel === key);
    if (!panel) return null;
    const previous = project;
    const changed = key !== previous;
    const previousIndex = buttons.findIndex(button => button.dataset.stageSelect === previous);
    const nextIndex = buttons.findIndex(button => button.dataset.stageSelect === key);
    const direction = !changed ? 'none' : ['forward', 'backward'].includes(intent) ? intent : nextIndex < previousIndex ? 'backward' : 'forward';
    stopPanelMotion();
    project = key;
    showcase.dataset.sceneDirection = direction;
    for (const item of panels) item.hidden = item !== panel;
    for (const image of images) {
      const selected = image.dataset.stageImage === key;
      if (selected) {
        if (image.dataset.stageSrcset) image.srcset = image.dataset.stageSrcset;
        if (image.dataset.stageSrc) image.src = image.dataset.stageSrc;
      }
      image.classList.toggle('is-current', selected);
    }
    for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.stageSelect === key));
    showcase.dataset.currentProject = key;
    const film = primaryFilm(key);
    if (featureOpen) {
      featureOpen.dataset.kind = film ? 'film' : 'photo';
      featureOpen.setAttribute('href', film?.url || '#photo-carousel');
      featureOpen.setAttribute('aria-label', film ? 'Play ' + film.title : 'Browse sports photographs');
      if (featureLabel) featureLabel.textContent = film ? 'Play film' : 'View photos';
    }
    if (changed && animate && showcase.dataset.storyReady !== 'true' && pageMotionAllowed() && !document.hidden && !reducedMotion?.matches) {
      panelAnimation = panel.animate?.([{ opacity: .3, transform: 'translateY(9px)' }, { opacity: 1, transform: 'none' }], { duration: 330, easing: 'cubic-bezier(.2,.65,.2,1)' });
    }
    // The browser can pass through the film stage on its way to a booking deep link.
    if (writeHistory && !(source === 'scroll' && location.hash === '#contact')) {
      const url = new URL(location.href);
      if (url.protocol !== 'file:') url.searchParams.set('work', key);
      url.hash = 'top';
      history.replaceState(history.state, '', url.href);
    }
    showcase.dispatchEvent(new CustomEvent('chicagoshots:project-change', { bubbles: true, detail: { project: key, previous, direction, changed, source } }));
    syncBackdrop();
    return panel;
  }

  function focusProject(index, moveFocus = false) {
    const button = buttons[(index + buttons.length) % buttons.length];
    const currentIndex = buttons.findIndex(item => item.dataset.stageSelect === project);
    selectProject(button.dataset.stageSelect, { direction: index < currentIndex ? 'backward' : 'forward' });
    picker?.scrollTo({ left: button.offsetLeft - (picker.clientWidth - button.offsetWidth) / 2, behavior: reducedMotion?.matches ? 'instant' : 'smooth' });
    if (moveFocus) button.focus({ preventScroll: true });
  }

  // The scroll/swipe explorer requests the same selection used by the buttons.
  // Keeping media ownership here prevents competing players and eager downloads.
  showcase.addEventListener('chicagoshots:select-project', event => {
    const key = event.detail?.project;
    if (!panels.some(panel => panel.dataset.stagePanel === key) || dialog.open) return;
    selectProject(key, { source: event.detail.source || 'manual' });
    const button = buttons.find(item => item.dataset.stageSelect === key);
    picker?.scrollTo({ left: button.offsetLeft - (picker.clientWidth - button.offsetWidth) / 2, behavior: reducedMotion?.matches ? 'instant' : 'smooth' });
  });

  function shareUrl(film) {
    const url = new URL('https://chicagoshots.com/');
    if (film.primary) {
      url.searchParams.set('work', film.project);
      url.hash = 'top';
    } else {
      if (film.project) url.searchParams.set('work', film.project);
      url.hash = film.anchorId || 'work';
    }
    return url.href;
  }

  function loadFilm(film) {
    if (!film) return;
    currentFilm = film;
    const loadGeneration = ++generation;
    score?.pause();
    player.pause();
    title.textContent = film.title;
    updateProjectContext(film);
    shareStatus.hidden = true;
    shareStatus.replaceChildren();
    original.href = film.url;
    original.setAttribute('aria-label', 'Open ' + film.title + ' video in a new tab');
    count.textContent = `${films.indexOf(film) + 1} / ${films.length}`;
    if (film.poster) player.setAttribute('poster', film.poster);
    else player.removeAttribute('poster');
    player.style.removeProperty('--stage-ratio');
    player.querySelector('track')?.remove();
    if (new URL(film.url, document.baseURI).pathname.endsWith('/podcast-feature/strength-training.mp4')) {
      const captions = document.createElement('track');
      captions.kind = 'captions';
      captions.srclang = 'en';
      captions.label = 'English';
      captions.src = 'assets/podcast-feature/strength-training.en.vtt';
      player.append(captions);
    }
    player.src = film.url;
    setStatus('Loading film…', 'loading');
    if (film.project) selectProject(film.project, { writeHistory: false, source: 'cinema' });
    syncBackdrop();
    const playRequest = player.play();
    playRequest?.catch(error => {
      if (loadGeneration !== generation || !dialog.open || error.name === 'AbortError') return;
      if (player.error) setStatus('This film could not load. Try again or open the video.', 'error');
      else setStatus('Press play to watch the film.', 'ready');
    });
  }

  function openFilm(film, trigger) {
    if (!canOpenDialog || !film) return false;
    if (!dialog.open) {
      opener = trigger;
      openingScroll = { x: window.scrollX, y: window.scrollY };
      const anchor = portalAllowed() ? posterAt(trigger) : null;
      if (anchor) {
        dialog.dataset.cinemaPortal = 'opening';
        dialog.dataset.cinemaPortalUsed = '';
      }
      dialog.hidden = false;
      try { dialog.showModal(); }
      catch {
        dialog.hidden = true;
        opener = openingScroll = null;
        delete dialog.dataset.cinemaPortal;
        delete dialog.dataset.cinemaPortalUsed;
        return false;
      }
      document.body.classList.add('cinema-open');
      loadFilm(film);
      if (anchor && !playPortal(anchor)) {
        delete dialog.dataset.cinemaPortal;
        delete dialog.dataset.cinemaPortalUsed;
      }
    } else {
      if (portal?.closing) return false;
      settlePortal(false);
      loadFilm(film);
    }
    title.focus({ preventScroll: true });
    return true;
  }

  function returnToPoster() {
    if (!dialog.open || document.fullscreenElement || player.webkitDisplayingFullscreen) return false;
    if (portal?.closing) return true;
    if (portal) {
      settlePortal(false);
      return false;
    }
    const anchor = portalAllowed() ? posterAt(opener) : null;
    if (!anchor || !playPortal(anchor, true)) return false;
    player.pause();
    return true;
  }

  function releaseFilm() {
    if (dialog.open) return;
    ++generation;
    settlePortal(false);
    stopContextMotion();
    stopPanelMotion();
    player.pause();
    player.querySelector('track')?.remove();
    player.removeAttribute('src');
    player.removeAttribute('poster');
    player.load();
    player.style.removeProperty('--stage-ratio');
    afterFilm.hidden = true;
    ambient.removeAttribute('src');
    ambient.hidden = true;
    nextArt.removeAttribute('src');
    nextArt.hidden = true;
    dialog.hidden = true;
    dialog.dataset.playback = 'closed';
    delete dialog.dataset.cinemaPortalUsed;
    document.body.classList.remove('cinema-open');
    currentFilm = null;
    const restore = opener && [opener, featureOpen, buttons.find(button => button.getAttribute('aria-pressed') === 'true')].find(item =>
      item && !item.disabled && !item.hidden && item.isConnected !== false && !item.closest('[hidden]') && !item.closest('[inert]'));
    opener = null;
    if (openingScroll && (openingScroll.x !== window.scrollX || openingScroll.y !== window.scrollY)) {
      window.scrollTo?.({ left: openingScroll.x, top: openingScroll.y, behavior: 'instant' });
    }
    openingScroll = null;
    restore?.focus({ preventScroll: true });
    syncBackdrop();
  }

  function plainClick(event) {
    return !event.defaultPrevented && !event.button && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
  }

  for (const button of buttons) {
    button.hidden = false;
    button.addEventListener('click', () => selectProject(button.dataset.stageSelect));
  }
  showcase.querySelector('[data-stage-tools]')?.removeAttribute('hidden');
  showcase.querySelector('[data-stage-previous]')?.addEventListener('click', () => focusProject(buttons.findIndex(button => button.dataset.stageSelect === project) - 1));
  showcase.querySelector('[data-stage-next]')?.addEventListener('click', () => focusProject(buttons.findIndex(button => button.dataset.stageSelect === project) + 1));
  picker?.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const index = buttons.indexOf(event.target);
    if (index < 0) return;
    const destinations = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: buttons.length - 1 };
    if (!Object.hasOwn(destinations, event.key)) return;
    event.preventDefault();
    focusProject(destinations[event.key], true);
  });
  for (const link of document.querySelectorAll('[data-stage-play], [data-film-src]')) {
    link.addEventListener('click', event => {
      if (!plainClick(event)) return;
      const film = filmByUrl.get(resolvedSource(link.dataset.filmSrc || link.getAttribute('href')));
      if (openFilm(film, link)) event.preventDefault();
    });
  }
  featureOpen?.addEventListener('click', event => {
    if (!plainClick(event)) return;
    if (openFilm(primaryFilm(project), featureOpen)) event.preventDefault();
  });
  for (const link of document.querySelectorAll('[data-show-project]')) {
    link.addEventListener('click', event => {
      if (!plainClick(event)) return;
      const film = primaryFilm(link.dataset.showProject);
      if (openFilm(film, link)) event.preventDefault();
    });
  }

  closeButton?.addEventListener('click', () => { if (!returnToPoster()) dialog.close(); });
  dialog.addEventListener('close', releaseFilm);
  dialog.addEventListener('cancel', event => { if (event.cancelable && returnToPoster()) event.preventDefault(); });
  window.addEventListener('resize', () => settlePortal());
  previous.addEventListener('click', () => {
    if (currentFilm) loadFilm(films[(films.indexOf(currentFilm) - 1 + films.length) % films.length]);
  });
  next.addEventListener('click', () => {
    if (currentFilm) loadFilm(films[(films.indexOf(currentFilm) + 1) % films.length]);
  });
  retry.addEventListener('click', () => loadFilm(currentFilm));
  watchNext.addEventListener('click', () => {
    loadFilm(nextFilm());
    title.focus({ preventScroll: true });
  });
  replay.addEventListener('click', () => {
    if (!currentFilm) return;
    const replayGeneration = generation;
    afterFilm.hidden = true;
    syncCinemaArt();
    try { player.currentTime = 0; }
    catch { loadFilm(currentFilm); return; }
    setStatus('', 'ready');
    player.focus({ preventScroll: true });
    const request = player.play();
    request?.catch(error => {
      if (replayGeneration !== generation || !dialog.open || error.name === 'AbortError') return;
      setStatus('Press play to watch the film.', 'ready');
    });
  });
  inquiry.addEventListener('click', event => {
    if (!plainClick(event) || !currentFilm) return;
    const form = document.querySelector('[data-inquiry]');
    const field = form?.elements?.namedItem('project_type');
    const contact = document.querySelector('#contact');
    if (!form || !contact) return;
    const context = contextFor(currentFilm);
    if (form.hasAttribute?.('data-project-booking')) form.dispatchEvent(new CustomEvent('chicagoshots:project-select', { detail: { projectType: context.value } }));
    else if (field) field.value = context.value;
    // Keep an existing inquiry draft intact; this only chooses its service.
    const url = new URL(location.href);
    if (url.protocol !== 'file:') url.searchParams.set('project', context.query);
    url.hash = 'contact';
    history.replaceState(history.state, '', url.href);
    event.preventDefault();
    opener = null;
    openingScroll = null;
    dialog.close();
    document.body.classList.remove('cinema-open');
    // Immediate section navigation also prevents the hero's close alignment from
    // taking the visitor back to the film stage after an inquiry was requested.
    contact.scrollIntoView({ block: 'start', behavior: 'instant' });
    contact.focus({ preventScroll: true });
  });
  player.addEventListener('loadedmetadata', () => {
    if (player.videoHeight) player.style.setProperty('--stage-ratio', player.videoWidth / player.videoHeight);
    if (Number.isFinite(player.duration) && player.duration > 0) {
      const seconds = Math.round(player.duration);
      const hours = Math.floor(seconds / 3600);
      const minutes = Math.floor(seconds % 3600 / 60);
      const text = (hours ? hours + ':' + String(minutes).padStart(2, '0') : String(minutes)) + ':' + String(seconds % 60).padStart(2, '0');
      duration.textContent = text;
      duration.setAttribute('aria-label', 'Runtime ' + text);
      duration.hidden = false;
    }
  });
  function mayBuffer() {
    return dialog.open && player.hasAttribute('src') && !player.paused && !player.ended && !player.error && dialog.dataset.playback !== 'error';
  }
  player.addEventListener('playing', () => { if (mayBuffer()) setStatus('', 'playing'); });
  player.addEventListener('waiting', () => { if (mayBuffer()) setStatus('Buffering film…', 'buffering'); });
  player.addEventListener('stalled', () => {
    if (mayBuffer() && player.readyState < 3) setStatus('The film is buffering. Try again or open the video if it does not resume.', 'stalled');
  });
  player.addEventListener('pause', () => {
    // Queued pauses from a previous load must not erase the next film's state.
    if (!dialog.open || !player.hasAttribute('src') || !player.paused || player.ended || player.error || ['error', 'ended'].includes(dialog.dataset.playback)) return;
    setStatus('', 'paused');
  });
  player.addEventListener('canplay', () => {
    if (dialog.open && player.hasAttribute('src') && !player.error && ['buffering', 'stalled'].includes(dialog.dataset.playback)) setStatus('', player.paused ? 'paused' : 'ready');
  });
  player.addEventListener('ended', () => {
    if (!dialog.open || !currentFilm) return;
    setStatus('Film complete. Replay it, choose the next film, or plan your own shoot.', 'ended');
    afterFilm.hidden = false;
    syncCinemaArt();
  });
  player.addEventListener('error', () => {
    if (dialog.open && player.hasAttribute('src')) setStatus('This film could not load. Try again or open the video.', 'error');
  });
  player.addEventListener('play', () => {
    score?.pause();
    afterFilm.hidden = true;
    syncCinemaArt();
  });
  if (shareButton && canOpenDialog) {
    shareButton.hidden = false;
    shareButton.addEventListener('click', async () => {
      if (!currentFilm) return;
      const film = currentFilm;
      const url = shareUrl(film);
      try {
        await navigator.clipboard.writeText(url);
        if (film !== currentFilm || !dialog.open) return;
        shareStatus.textContent = 'Film link copied.';
        shareStatus.hidden = false;
      } catch {
        if (film !== currentFilm || !dialog.open) return;
        const link = element('a', '', url);
        link.href = url;
        shareStatus.replaceChildren('Copy this film link: ', link);
        shareStatus.hidden = false;
      }
    });
  }
  preview.addEventListener('playing', () => {
    if (preview.dataset.stageProject === project && preview.readyState >= 2) preview.classList.add('is-ready');
  });
  preview.addEventListener('error', () => preview.classList.remove('is-ready'));
  motionButton.addEventListener('click', () => {
    motionPaused = !motionPaused;
    try { localStorage.setItem('chicagoshots-backdrop', motionPaused ? 'paused' : 'playing'); } catch {}
    syncBackdrop();
  });
  function syncMotion() {
    if (portal && !portalAllowed()) settlePortal();
    if (!pageMotionAllowed() || reducedMotion?.matches || document.hidden) { stopContextMotion(); stopPanelMotion(); }
    syncBackdrop();
  }
  reducedMotion?.addEventListener('change', syncMotion);
  connection?.addEventListener?.('change', syncMotion);
  connection?.addEventListener?.('change', syncCinemaArt);
  document.addEventListener('visibilitychange', syncMotion);
  document.addEventListener('chicagoshots:motion-change', syncMotion);
  window.addEventListener('chicagoshots:effectschange', syncMotion);
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => { inView = entry.intersectionRatio >= .23; syncBackdrop(); }, { threshold: .23 }).observe(showcase);
  }
  function readDeepLink() {
    const requested = new URLSearchParams(location.search).get('work');
    const hashFilm = films.find(film => '#' + film.anchorId === location.hash);
    // A film may also have an older link inside a featured scene. Keep that
    // alias working when its canonical playlist entry comes from the collection.
    const stageLink = [...showcase.querySelectorAll('[data-stage-play]')].find(link => link.id && '#' + link.id === location.hash);
    const requestedScene = panels.some(panel => panel.dataset.stagePanel === requested);
    if (archive && (stageLink || (requestedScene && (!location.hash || location.hash === '#top')))) {
      archive.open = true;
    }
    const hashProject = stageLink?.closest('[data-stage-panel]')?.dataset.stagePanel || hashFilm?.project;
    const key = requestedScene ? requested : hashProject || 'wedding';
    selectProject(key, { writeHistory: false, animate: false, source: 'deeplink' });
  }
  window.addEventListener('popstate', readDeepLink);
  window.addEventListener('hashchange', readDeepLink);
  readDeepLink();
})();
