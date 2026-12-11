// Native page scrolling reveals the projects; horizontal swipes use the same stage.
// No wheel interception, automatic timers, or competing media players.
(() => {
  const track = document.querySelector('[data-hero-track]');
  const stage = document.querySelector('[data-hero-explorer]');
  if (!track || !stage || !stage.dataset.currentProject) return;
  const buttons = [...stage.querySelectorAll('[data-stage-select]')];
  if (buttons.length < 2) return;
  const header = document.querySelector('[data-header]');
  const dialog = document.querySelector('[data-stage-screen]');
  const archive = track.closest('[data-studio-archive]');
  const menu = document.querySelector('[data-menu]');
  const inner = stage.querySelector('.hero-inner');
  const work = stage.querySelector('.showcase-work');
  const rail = stage.querySelector('.hero-chapter-progress');
  const hint = stage.querySelector('[data-hero-scroll-hint]');
  const swipeHint = stage.querySelector('.hero-swipe-hint');
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  let index = Math.max(0, buttons.findIndex(button => button.getAttribute('aria-pressed') === 'true'));
  let enabled = false;
  let step = 320;
  let travel = 0;
  let start = 0;
  let anchorOffset = 0;
  let anchorIndex = index;
  let pending = false;
  let measurePending = false;
  let lastLayout = null;
  let touch = null;
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const offset = () => clamp(window.scrollY - start, 0, travel);

  function blocked() {
    const active = document.activeElement;
    return dialog?.open || document.hidden || menu?.getAttribute('aria-expanded') === 'true' ||
      (active && stage.contains(active) && active.matches(':focus-visible'));
  }

  function draw() {
    if (!rail) return;
    [...rail.children].forEach((mark, position) => {
      mark.classList.toggle('is-current', position === index);
      mark.classList.toggle('is-complete', position < index);
    });
  }

  function request(next, source) {
    next = clamp(next, 0, buttons.length - 1);
    if (next === index) return;
    stage.dataset.sceneDirection = next > index ? 'forward' : 'backward';
    stage.dispatchEvent(new CustomEvent('chicagoshots:select-project', {
      detail: { project: buttons[next].dataset.stageSelect, source },
    }));
  }

  function alignSelection() {
    if (!enabled || dialog?.open || window.scrollY < start - 2 || window.scrollY > start + travel + 2) return false;
    // Inside the pinned stage this changes only its native scroll progress.
    // A swipe to the last scene therefore leaves just the final beat to scroll.
    anchorIndex = 0;
    anchorOffset = 0;
    window.scrollTo({ top: start + index * step, behavior: 'instant' });
    return true;
  }

  function update() {
    pending = false;
    if (!enabled || blocked() || window.scrollY < start || window.scrollY > start + travel) return;
    const position = anchorIndex + (offset() - anchorOffset) / step;
    stage.style?.setProperty('--scene-drift', String(Math.min(1,Math.abs(position-index))));
    // A small dead band prevents trackpad jitter from reloading media at boundaries.
    if (position > index + .62 || position < index - .62) request(Math.round(position), 'scroll');
  }

  function schedule() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(update);
  }

  function measure() {
    const top = header?.getBoundingClientRect().height || 0;
    // Filtering the film catalog can move the whole stage without resizing it.
    start = track.getBoundingClientRect().top + window.scrollY - top;
    if (!lastLayout || Math.abs(lastLayout.top - top) > .5) track.style.setProperty('--hero-top', top + 'px');
    const available = window.innerHeight - top;
    // Include overflowing content when a compact viewport gives the inner grid a
    // fixed height. An expanded project panel must not be pinned below the fold.
    const height = archive && !archive.open ? 0 : Math.max(stage.getBoundingClientRect().height, inner?.scrollHeight || 0);
    const motionReduced = Boolean(reduced?.matches);
    if (lastLayout && Math.abs(lastLayout.top - top) <= .5 && Math.abs(lastLayout.height - height) <= .5 && Math.abs(lastLayout.available - available) <= .5 && lastLayout.motionReduced === motionReduced) return;
    lastLayout = { top, height, available, motionReduced };
    // Short viewports and reduced motion keep a normal, unpinned hero with swipes.
    enabled = height > 0 && !motionReduced && available >= height - 2;
    step = Math.max(230, Math.min(430, available * .55));
    travel = enabled ? step * (buttons.length - .2) : 0;
    track.style.setProperty('--hero-travel', travel + 'px');
    track.style.setProperty('--hero-height', height + 'px');
    track.classList.toggle('is-scroll-story', enabled);
    anchorOffset = offset();
    anchorIndex = index;
    alignSelection();
    if (hint) hint.textContent = enabled ? 'Scroll to change the scene' : 'Choose a scene below';
    if (swipeHint) swipeHint.textContent = enabled ? 'Scroll or swipe to change the scene' : 'Swipe to change the scene';
    draw();
  }

  function scheduleMeasure() {
    if (measurePending) return;
    measurePending = true;
    requestAnimationFrame(() => { measurePending = false; measure(); });
  }

  function mountCoverFlow() {
    const picker = stage.querySelector('[data-stage-picker]');
    if (!picker?.scrollTo) return;
    picker.classList.add('has-cover-flow');
    let manualStart = null;
    let settleTimer;
    let paintPending = false;

    const centerOf = button => button.offsetLeft + button.offsetWidth / 2;
    const railCenter = () => picker.scrollLeft + picker.clientWidth / 2;
    const fullMotion = () => !reduced?.matches &&
      !['soft', 'off'].includes(document.documentElement.dataset.chicagoEffects);

    function paint() {
      paintPending = false;
      if (!picker.clientWidth || !fullMotion()) return;
      const center = railCenter();
      const depths = buttons.map(button => clamp((centerOf(button) - center) / button.offsetWidth, -2.4, 2.4));
      buttons.forEach((button, position) => {
        const depth = depths[position];
        button.style.setProperty('--flow-angle', `${-depth * 32}deg`);
        button.style.setProperty('--flow-z', `${-Math.abs(depth) * 65}px`);
        button.style.setProperty('--flow-light', String(1 - Math.min(Math.abs(depth) * .23, .52)));
      });
    }

    function schedulePaint() {
      if (paintPending) return;
      paintPending = true;
      requestAnimationFrame(paint);
    }

    function stopCoasting() {
      window.clearTimeout(settleTimer);
      manualStart = null;
    }

    function settle() {
      const moved = manualStart !== null && Math.abs(picker.scrollLeft - manualStart) > 8;
      stopCoasting();
      if (!moved || dialog?.open || document.hidden) return;
      const center = railCenter();
      const nearest = buttons.reduce((closest, button, position) =>
        Math.abs(centerOf(button) - center) < Math.abs(centerOf(buttons[closest]) - center) ? position : closest, 0);
      request(nearest, 'cover-flow');
    }

    function onScroll() {
      schedulePaint();
      if (manualStart === null) return;
      window.clearTimeout(settleTimer);
      settleTimer = window.setTimeout(settle, 160);
    }

    function centerSelected(behavior = 'instant') {
      if (!picker.clientWidth) return;
      picker.scrollTo({ left: centerOf(buttons[index]) - picker.clientWidth / 2, behavior });
      schedulePaint();
    }

    function syncMotion() {
      picker.classList.toggle('has-flow-depth', fullMotion());
      schedulePaint();
    }

    picker.addEventListener('pointerdown', event => {
      if (event.isPrimary && event.button === 0) manualStart = picker.scrollLeft;
    }, { passive: true });
    picker.addEventListener('wheel', event => {
      if (Math.abs(event.deltaX) > Math.abs(event.deltaY) || event.shiftKey) manualStart ??= picker.scrollLeft;
    }, { passive: true });
    picker.addEventListener('click', stopCoasting, true);
    picker.addEventListener('pointerup', () => {
      if (manualStart !== null) {
        window.clearTimeout(settleTimer);
        settleTimer = window.setTimeout(settle, 160);
      }
    }, { passive: true });
    picker.addEventListener('scroll', onScroll, { passive: true });
    picker.addEventListener('scrollend', settle);
    stage.addEventListener('chicagoshots:project-change', () => {
      stopCoasting();
      // Run after the player handles selection, including its keyboard navigation.
      requestAnimationFrame(() => centerSelected(fullMotion() ? 'smooth' : 'instant'));
    });
    archive?.addEventListener('toggle', () => requestAnimationFrame(() => centerSelected()));
    window.addEventListener('resize', () => { stopCoasting(); centerSelected(); }, { passive: true });
    window.addEventListener('chicagoshots:effectschange', syncMotion);
    reduced?.addEventListener('change', syncMotion);
    syncMotion();
    centerSelected();
  }
  archive?.addEventListener('toggle', scheduleMeasure);

  stage.addEventListener('chicagoshots:project-change', event => {
    const next = buttons.findIndex(button => button.dataset.stageSelect === event.detail?.project);
    if (next < 0) return;
    index = next;
    if (event.detail.source !== 'scroll') {
      stage.style?.setProperty('--scene-drift', '0');
      anchorOffset = offset();
      anchorIndex = index;
      if (!['cinema', 'cover-flow'].includes(event.detail.source)) alignSelection();
    }
    draw();
  });

  stage.addEventListener('pointerdown', event => {
    touch = null;
    if (!event.isPrimary || !['touch', 'pen'].includes(event.pointerType) || blocked()) return;
    if (event.target.closest('a,button,input,textarea,select,video,[data-stage-picker],[data-stage-screen]')) return;
    touch = { id: event.pointerId, x: event.clientX, y: event.clientY };
  }, { passive: true });
  stage.addEventListener('pointerup', event => {
    const origin = touch;
    touch = null;
    if (!origin || event.pointerId !== origin.id || blocked()) return;
    const dx = event.clientX - origin.x;
    const dy = event.clientY - origin.y;
    if (Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(dy) * 1.35) request(index + (dx < 0 ? 1 : -1), 'swipe');
  }, { passive: true });
  stage.addEventListener('pointercancel', () => { touch = null; }, { passive: true });
  dialog?.addEventListener('close', alignSelection);
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', measure, { passive: true });
  document.addEventListener('chicagoshots:collection-change', scheduleMeasure);
  reduced?.addEventListener('change', measure);
  document.fonts?.ready.then(measure);
  measure();
  mountCoverFlow();
  if ('ResizeObserver' in window) {
    const resize = new ResizeObserver(scheduleMeasure);
    // Observe the content, never the track whose height measure() writes. The
    // cached geometry also makes observer notifications after our writes no-ops.
    for (const element of new Set([stage, inner, work, header])) if (element) resize.observe(element);
    for (const section of document.querySelectorAll('.studio-cover, .work-library')) resize.observe(section);
  }
})();
