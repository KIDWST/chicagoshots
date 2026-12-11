// Brief light cues and collection glides. Only card wrappers move; media framing stays intact.
(() => {
  const root = document.documentElement;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const finePointer = matchMedia('(hover: hover) and (pointer: fine)');
  const records = [];
  const byHost = new Map();
  const dialogs = new Set();
  const observedDialogs = new WeakSet();
  const revealQueue = new Map();
  const pointerQueue = new Map();
  const collectionStates = new Map();
  const managedScopes = new WeakSet();
  let revealFrame = 0;
  let pointerFrame = 0;

  function motionAllowed() {
    return root.dataset.pageMotion === 'on' && !reduced.matches && !document.hidden &&
      !document.body.classList.contains('menu-open') && ![...dialogs].some(dialog => dialog.open);
  }
  function fullEffects() {
    return root.dataset.chicagoEffects !== 'soft' && root.dataset.chicagoEffects !== 'off';
  }
  function eligible(record) {
    if (!motionAllowed() || record.host.closest('[hidden], [inert]')) return false;
    if (record.kind === 'photo' && record.scope.dataset.photoView !== 'grid') return false;
    if (record.kind === 'reel' && record.scope.dataset.reelView !== 'wall') return false;
    const film = record.kind === 'film' ? record.card.querySelector('video') : null;
    if (film && !film.paused && !film.ended) return false;
    const bounds = record.card.getBoundingClientRect();
    return bounds.width > 0 && bounds.height > 0 && bounds.bottom > 0 && bounds.right > 0 &&
      bounds.top < window.innerHeight && bounds.left < window.innerWidth;
  }
  function cancel(record) {
    for (const animation of [...record.animations]) animation.cancel();
    record.animations.clear();
    record.hovered = record.focused = false;
    record.light.style.setProperty('--magic-fade-time', '0s');
    record.light.style.setProperty('--magic-presence', '0');
    pointerQueue.delete(record);
  }
  function play(record, target, frames, options) {
    if (!eligible(record) || typeof target.animate !== 'function') return null;
    const animation = target.animate(frames, options);
    record.animations.add(animation);
    const release = () => record.animations.delete(animation);
    animation.addEventListener('finish', release, { once: true });
    animation.addEventListener('cancel', release, { once: true });
    return animation;
  }
  function sweep(record, delay = 0, duration = 620) {
    record.sweepAnimation?.cancel();
    record.sweepAnimation = play(record, record.sweep, [
      { backgroundPosition: '150% 0%', opacity: 0, offset: 0 },
      { backgroundPosition: '105% 0%', opacity: .9, offset: .24 },
      { backgroundPosition: '-10% 0%', opacity: .65, offset: .76 },
      { backgroundPosition: '-55% 0%', opacity: 0, offset: 1 },
    ], { duration, delay, easing: 'ease-out' });
  }
  function setPresence(record) {
    record.light.style.setProperty('--magic-fade-time', '.16s');
    record.light.style.setProperty('--magic-presence', record.hovered || record.focused ? '1' : '0');
  }
  function flushPointers() {
    pointerFrame = 0;
    for (const [record, point] of pointerQueue) {
      if (!eligible(record)) { cancel(record); continue; }
      const bounds = record.host.getBoundingClientRect();
      const x = Math.max(0, Math.min(100, (point.x - bounds.left) / bounds.width * 100));
      const y = Math.max(0, Math.min(100, (point.y - bounds.top) / bounds.height * 100));
      record.light.style.setProperty('--magic-x', x + '%');
      record.light.style.setProperty('--magic-y', y + '%');
    }
    pointerQueue.clear();
  }
  function queuePointer(record, event) {
    pointerQueue.set(record, { x: event.clientX, y: event.clientY });
    if (!pointerFrame) pointerFrame = requestAnimationFrame(flushPointers);
  }
  function attach(card, host, kind, scope = card) {
    if (!host || byHost.has(host) || host.closest('dialog')) return;
    const light = document.createElement('span');
    light.className = 'magic-card-light';
    light.setAttribute('aria-hidden', 'true');
    const edge = document.createElement('span');
    edge.className = 'magic-edge-sweep';
    light.append(edge);
    host.append(light);
    host.classList.add('magic-surface');
    const record = { card, host, scope: scope || card, kind, light, sweep: edge, animations: new Set(), seen: false,
      hovered: false, focused: false, lastReveal: -Infinity, order: records.length };
    records.push(record);
    byHost.set(host, record);

    host.addEventListener('pointerenter', event => {
      if (!finePointer.matches || event.pointerType === 'touch' || !eligible(record)) return;
      record.hovered = true;
      queuePointer(record, event);
      setPresence(record);
      sweep(record, 0, 460);
    });
    host.addEventListener('pointermove', event => {
      if (record.hovered && finePointer.matches && eligible(record)) queuePointer(record, event);
    }, { passive: true });
    host.addEventListener('pointerleave', () => { record.hovered = false; setPresence(record); });
    host.addEventListener('focusin', event => {
      if (!eligible(record) || !event.target.matches(':focus-visible')) return;
      record.focused = true;
      record.light.style.setProperty('--magic-x', '50%');
      record.light.style.setProperty('--magic-y', '15%');
      setPresence(record);
      sweep(record, 0, 520);
    });
    host.addEventListener('focusout', event => {
      if (host.contains(event.relatedTarget)) return;
      record.focused = false;
      setPresence(record);
    });
    host.addEventListener('pointerdown', event => {
      if (event.isPrimary !== false && !event.button && eligible(record)) sweep(record, 0, 300);
    }, { passive: true });
    host.addEventListener('keydown', event => {
      if ((event.key === 'Enter' || event.key === ' ') && !event.repeat && eligible(record)) sweep(record, 0, 300);
    });
  }

  for (const card of document.querySelectorAll('[data-work-card]')) attach(card, card.querySelector('.project-link'), 'project', card.closest('[data-project-wall]'));
  for (const card of document.querySelectorAll('.sports-film')) attach(card, card, 'film');
  for (const card of document.querySelectorAll('[data-reel-card]')) attach(card, card.querySelector('a'), 'reel', card.closest('[data-reel-carousel]'));
  for (const card of document.querySelectorAll('[data-photo-slide]')) attach(card, card.querySelector('figure a'), 'photo', card.closest('[data-photo-carousel]'));
  for (const button of document.querySelectorAll('.nav .button-hot, .hero-actions .button-hot, .inquiry-form .form-submit, .sports-nav .sports-book, .sports-opening .sports-book, .sports-booking .sports-book')) attach(button, button, 'cta');

  function flushReveals() {
    revealFrame = 0;
    const queued = [...revealQueue].sort((a, b) => a[0].order - b[0].order);
    revealQueue.clear();
    if (!motionAllowed()) return;
    let order = 0;
    for (const [record, force] of queued) {
      if (record.kind === 'cta' || !eligible(record) || (record.seen && !force)) continue;
      const now = performance.now();
      if (now - record.lastReveal < 320) continue;
      const entering = !force && !record.seen;
      record.lastReveal = now;
      record.seen = true;
      const delay = Math.min(order++, 5) * 55;
      record.revealAnimation?.cancel();
      record.revealAnimation = play(record, record.card, [{ opacity: .58 }, { opacity: 1 }],
        { duration: 440, delay, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'backwards' });
      if (entering && fullEffects() && record.kind === 'project' && record.order > 0 && record.order < 5 && record.scope.dataset.scope === 'featured') {
        // Keep the lead poster level for the cover transition and let the next few pieces settle into their frames.
        const poster = record.card.querySelector('.project-art');
        const direction = record.order % 2 === 0 ? 1 : -1;
        if (poster) record.tumbleAnimation = play(record, poster, [
          { transform: `perspective(840px) translate3d(${direction * 24}px, 34px, 0) rotateX(18deg) rotateY(${direction * 22}deg) rotateZ(${direction * 8}deg) scale(.89)` },
          { transform: `perspective(840px) translate3d(${-direction * 5}px, -5px, 0) rotateX(-3deg) rotateY(${-direction * 5}deg) rotateZ(${-direction}deg) scale(.99)`, offset: .71 },
          { transform: 'none' },
        ], { duration: 650, delay, easing: 'cubic-bezier(.17,.77,.26,1)', fill: 'backwards' });
      }
      sweep(record, delay + 30, 660);
    }
  }
  function queueReveal(record, force = false) {
    if (record.kind === 'cta') return;
    revealQueue.set(record, force || revealQueue.get(record) || false);
    if (!revealFrame) revealFrame = requestAnimationFrame(flushReveals);
  }
  function refreshMotion() {
    if (!motionAllowed()) {
      if (revealFrame) cancelAnimationFrame(revealFrame);
      if (pointerFrame) cancelAnimationFrame(pointerFrame);
      revealFrame = pointerFrame = 0;
      revealQueue.clear(); pointerQueue.clear();
      collectionStates.clear();
      records.forEach(cancel);
      return;
    }
    for (const record of records) {
      if (!eligible(record)) cancel(record);
      else if (!record.seen) queueReveal(record);
    }
  }
  function queueScope(scope) {
    for (const record of records) {
      if (record.scope !== scope) continue;
      if (!eligible(record)) cancel(record);
      else queueReveal(record, true);
    }
  }

  function collectionFor(event) {
    return event.target.closest?.('.work-library') || null;
  }
  document.addEventListener('chicagoshots:collection-before', event => {
    const collection = collectionFor(event);
    if (!collection) return;
    const members = records.filter(record => record.kind === 'project' && collection.contains(record.card));
    const boxes = new Map();
    // Measure the current visual position before canceling an in-flight glide.
    // Rapid searches then continue from what the visitor is actually seeing.
    for (const record of members) {
      if (eligible(record)) boxes.set(record, record.card.getBoundingClientRect());
      managedScopes.add(record.scope);
    }
    for (const record of members) {
      record.flipAnimation?.cancel();
      record.revealAnimation?.cancel();
      record.tumbleAnimation?.cancel();
      revealQueue.delete(record);
    }
    collectionStates.set(collection, { members, boxes });
  });
  document.addEventListener('chicagoshots:collection-change', event => {
    const collection = collectionFor(event);
    if (!collection) return;
    const previous = collectionStates.get(collection);
    collectionStates.delete(collection);
    if (!motionAllowed()) return;
    const members = previous?.members || records.filter(record => record.kind === 'project' && collection.contains(record.card));
    for (const record of members) {
      if (!eligible(record)) { cancel(record); continue; }
      const before = previous?.boxes.get(record);
      if (!before) { queueReveal(record, true); continue; }
      const after = record.card.getBoundingClientRect();
      const dx = before.left - after.left, dy = before.top - after.top;
      record.seen = true;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
      record.flipAnimation = play(record, record.card, [
        { transform: `translate3d(${dx}px, ${dy}px, 0)` },
        { transform: 'translate3d(0, 0, 0)' },
      ], fullEffects()
        ? { duration: Math.min(660, 410 + Math.hypot(dx, dy) * .18), easing: 'cubic-bezier(.18,.9,.31,1.055)', fill: 'backwards' }
        : { duration: 250, easing: 'ease-out', fill: 'backwards' });
    }
  });

  const mutations = new MutationObserver(changes => {
    const scopes = new Set();
    let stateChanged = false;
    for (const change of changes) {
      if (change.type === 'childList') {
        for (const node of change.addedNodes) if (node.tagName === 'DIALOG') { watchDialog(node); stateChanged = true; }
      } else if (change.target.tagName === 'DIALOG' || change.target === document.body) stateChanged = true;
      else scopes.add(change.target.closest('[data-project-wall], [data-reel-carousel], [data-photo-carousel]') || change.target);
    }
    if (stateChanged) refreshMotion();
    // Explicit before/after events own measured collection transitions. The
    // observer remains the fallback for other collections and layout controls.
    if (motionAllowed()) scopes.forEach(scope => { if (!managedScopes.has(scope)) queueScope(scope); });
  });
  function watchDialog(dialog) {
    dialogs.add(dialog);
    if (observedDialogs.has(dialog)) return;
    observedDialogs.add(dialog);
    mutations.observe(dialog, { attributes: true, attributeFilter: ['open', 'hidden'] });
  }
  document.querySelectorAll('dialog').forEach(watchDialog);
  mutations.observe(document.body, { attributes: true, attributeFilter: ['class'] });
  for (const scope of document.querySelectorAll('[data-project-wall], [data-reel-carousel], [data-photo-carousel]')) {
    mutations.observe(scope, { attributes: true, attributeFilter: ['data-count', 'data-filtered', 'data-scope', 'data-reel-view', 'data-photo-view'], childList: scope.matches('[data-photo-carousel]') });
  }
  for (const record of records) if (record.kind !== 'cta') mutations.observe(record.card, { attributes: true, attributeFilter: ['hidden'] });

  if ('IntersectionObserver' in window) {
    const intersection = new IntersectionObserver(entries => {
      for (const entry of entries) {
        for (const record of records) if (record.card === entry.target) {
          if (entry.isIntersecting) queueReveal(record);
          else cancel(record);
        }
      }
    }, { threshold: .12 });
    for (const record of records) intersection.observe(record.card);
  } else window.addEventListener('scroll', refreshMotion, { passive: true });
  document.addEventListener('chicagoshots:motion-change', refreshMotion);
  document.addEventListener('visibilitychange', refreshMotion);
  reduced.addEventListener('change', refreshMotion);
  document.addEventListener('play', event => {
    const film = event.target.closest?.('.sports-film');
    if (film) records.filter(record => record.card === film).forEach(cancel);
  }, true);
  refreshMotion();
})();
