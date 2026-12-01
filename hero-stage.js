// A coordinated title sequence around the actual film. No media is copied or reframed.
(() => {
  const stage = document.querySelector('[data-hero-explorer]');
  const heading = stage?.querySelector('[data-magic-hero]');
  const copy = stage?.querySelector('.hero-copy');
  const screen = stage?.querySelector('.showcase-backdrop');
  if (!stage || !heading || !copy || !screen || typeof heading.animate !== 'function') return;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const tiles = [...stage.querySelectorAll('[data-stage-select]')];
  const active = new Set();
  const depth = document.createElement('div');
  depth.className = 'story-screen-depth';
  depth.setAttribute('aria-hidden', 'true');
  screen.parentElement.insertBefore(depth, screen);
  stage.dataset.storyReady = 'true';
  let echo = null, inView = true;
  const allowed = () => document.documentElement.dataset.pageMotion === 'on' && !reduced.matches
    && !document.hidden && inView && !document.querySelector('dialog[open]');

  function cancel() {
    for (const animation of [...active]) animation.cancel();
    active.clear();
  }
  function clearEcho() { echo?.remove(); echo = null; }
  function stop() { cancel(); clearEcho(); }
  function play(element, frames, options, done) {
    if (!allowed() || !element) return;
    const animation = element.animate(frames, options);
    active.add(animation);
    animation.addEventListener('finish', () => { active.delete(animation); done?.(); }, { once: true });
    animation.addEventListener('cancel', () => active.delete(animation), { once: true });
    return animation;
  }
  function visible() {
    const bounds = stage.getBoundingClientRect();
    return bounds.bottom > 0 && bounds.top < window.innerHeight;
  }
  function unchanged(detail = {}) {
    return !detail.initial && (detail.changed === false || Boolean(detail.project && detail.project === detail.previous));
  }
  function captureTitle(event) {
    stop();
    if (!allowed() || !visible() || unchanged(event.detail) || !event.detail?.previous || event.detail.source === 'cinema') return;
    // The outgoing title is a temporary, inert text plane. Never clone a film.
    const bounds = heading.getBoundingClientRect();
    const parent = copy.getBoundingClientRect();
    const clone = heading.cloneNode(true);
    for (const element of [clone, ...clone.querySelectorAll('[id]')]) element.removeAttribute('id');
    clone.removeAttribute('data-magic-hero');
    clone.setAttribute('aria-hidden', 'true');
    const plane = document.createElement('div');
    plane.className = 'story-title-echo';
    plane.setAttribute('aria-hidden', 'true');
    plane.inert = true;
    plane.style.left = bounds.left - parent.left + 'px';
    plane.style.top = bounds.top - parent.top + 'px';
    plane.style.width = bounds.width + 'px';
    plane.append(clone);
    copy.append(plane);
    echo = plane;
  }
  function sequence(detail = {}) {
    cancel();
    if (!allowed() || !visible() || unchanged(detail) || detail.source === 'cinema') { clearEcho(); return; }
    const opening = Boolean(detail.initial);
    const direction = detail.direction === 'backward' ? -1 : 1;
    const ease = 'cubic-bezier(.16,1,.3,1)';
    if (echo) {
      const outgoing = echo;
      play(outgoing, [
        { opacity: .8, transform: 'translate3d(0,0,0) rotateY(0)' },
        { opacity: 0, transform: `translate3d(${-direction * 110}px,-14px,-130px) rotateY(${-direction * 18}deg)` },
      ], { duration: 540, easing: ease }, () => { outgoing.remove(); if (echo === outgoing) echo = null; });
    }
    play(depth, [
      { opacity: .2, transform: `translate3d(${direction * 55}px,${opening ? 45 : 12}px,-90px) rotateY(${direction * 12}deg)` },
      { opacity: 1, transform: 'none' },
    ], { duration: opening ? 1400 : 1000, easing: ease, fill: 'backwards' });
    // The screen stays at its final size and ratio throughout the entrance.
    play(screen, [{ opacity: .2 }, { opacity: 1 }], { duration: opening ? 1300 : 750, easing: 'ease-out', fill: 'backwards' });
    if (opening) {
      play(stage.querySelector('.hero-topline'), [{ opacity: 0, transform: 'translateY(-18px)' }, { opacity: 1, transform: 'none' }],
        { duration: 900, delay: 120, easing: ease, fill: 'backwards' });
      tiles.forEach((tile, index) => play(tile, [
        { opacity: 0, transform: `translate3d(${(index - (tiles.length - 1) / 2) * 18}px,70px,-120px) rotate(${(index - (tiles.length - 1) / 2) * 7}deg) scale(.8)` },
        { opacity: 1, transform: 'translate3d(0,-5px,0) rotate(0) scale(1.015)', offset: .78 },
        { opacity: 1, transform: 'none' },
      ], { duration: 1000, delay: 540 + index * 65, easing: ease, fill: 'backwards' }));
    } else {
      const selected = tiles.find(tile => tile.dataset.stageSelect === detail.project);
      play(selected, [{ transform: 'none' }, { transform: 'translateY(-7px) scale(1.04)', offset: .4 }, { transform: 'none' }],
        { duration: 650, easing: ease });
    }
    const panel = [...stage.querySelectorAll('[data-stage-panel]')].find(item => !item.hidden);
    play(panel, [{ opacity: 0, transform: `translate3d(${direction * 45}px,12px,0)` }, { opacity: 1, transform: 'none' }],
      { duration: 900, delay: opening ? 550 : 110, easing: ease, fill: 'backwards' });
    play(stage.querySelector('.hero-explore-guide'), [{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }],
      { duration: 800, delay: opening ? 1000 : 240, easing: ease, fill: 'backwards' });
  }
  stage.addEventListener('chicagoshots:scene-will-change', captureTitle);
  stage.addEventListener('chicagoshots:scene-text', event => sequence(event.detail));
  document.querySelector('[data-replay-title]')?.addEventListener('click', () => {
    stop(); sequence({ initial: true, project: stage.dataset.currentProject, source: 'replay' });
  });
  document.addEventListener('chicagoshots:motion-change', event => { if (!event.detail?.enabled) stop(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
  reduced.addEventListener('change', () => { if (reduced.matches) stop(); });
  if ('IntersectionObserver' in window) new IntersectionObserver(entries => {
    inView = entries[0].isIntersecting;
    if (!inView) stop();
  }, { threshold: .01 }).observe(stage);
})();
