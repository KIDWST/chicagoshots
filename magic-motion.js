// Choreography belongs to the lettering and interface. Media keeps its own framing.
(() => {
  const root = document.documentElement;
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const connection = navigator.connection;
  const toggles = [...document.querySelectorAll('[data-page-motion-toggle]')];
  const effectsMenus = [...document.querySelectorAll('[data-chicago-effects-menu]')];
  const profileButtons = [...document.querySelectorAll('[data-chicago-profile]')];
  const gravityButtons = [...document.querySelectorAll('[data-chicago-gravity]')];
  const replay = document.querySelector('[data-replay-title]');
  const stage = document.querySelector('[data-hero-explorer]');
  const hero = document.querySelector('[data-magic-hero]');
  const active = new Set();
  const heroAnimations = new Set();
  const titleAnimations = new WeakMap();
  const glyphAnimations = new WeakMap();
  const entered = new WeakSet();
  const splitTitles = new WeakSet();
  const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
  let paused = false, enabled, introGeneration = 0, heroBusyUntil = 0, heroVisible = true, lastWave = 0, fontGate;
  let profile = 'full';
  try {
    paused = localStorage.getItem('chicagoshots-page-motion') === 'paused';
    if (localStorage.getItem('chicagoshots-effects-profile') === 'soft') profile = 'soft';
  } catch {}

  const preference = () => paused || reduced?.matches || connection?.saveData ? 'off' : profile;

  const allowed = () => !paused && !reduced?.matches && !connection?.saveData && !document.hidden
    && !document.querySelector('dialog[open]') && !document.body.classList.contains('menu-open');
  function stop(collection = active) {
    for (const animation of [...collection]) animation.cancel();
    collection.clear();
  }
  function animate(element, frames, options, collection) {
    if (!enabled || typeof element?.animate !== 'function') return;
    const animation = element.animate(frames, options);
    active.add(animation);
    collection?.add(animation);
    const release = () => { active.delete(animation); collection?.delete(animation); };
    animation.addEventListener('finish', release, { once: true });
    animation.addEventListener('cancel', release, { once: true });
    return animation;
  }
  function syncMotion() {
    const next = allowed();
    const mode = preference();
    const modeChanged = root.dataset.chicagoEffects !== mode;
    root.dataset.chicagoEffects = mode;
    root.dataset.pageMotion = next ? 'on' : 'off';
    for (const toggle of toggles) {
      toggle.hidden = false;
      toggle.disabled = Boolean(reduced?.matches || connection?.saveData);
      toggle.setAttribute('aria-pressed', String(!paused && !toggle.disabled));
      toggle.textContent = reduced?.matches ? 'Reduced motion' : mode === 'off' ? 'Effects off' : mode === 'soft' ? 'Effects soft' : 'Effects on';
      toggle.setAttribute('aria-label', toggle.textContent + (toggle.disabled ? '' : paused ? ' · Resume page effects' : ' · Pause page effects'));
    }
    for (const menu of effectsMenus) menu.hidden = Boolean(reduced?.matches || connection?.saveData);
    for (const button of profileButtons) button.setAttribute('aria-pressed', String(button.dataset.chicagoProfile === mode));
    for (const button of gravityButtons) button.disabled = mode !== 'full';
    if (replay) replay.hidden = !next;
    if (modeChanged) window.dispatchEvent?.(new CustomEvent('chicagoshots:effectschange', { detail: { mode } }));
    if (next === enabled) return;
    enabled = next;
    if (!next) { introGeneration++; stop(); }
    document.dispatchEvent(new CustomEvent('chicagoshots:motion-change', { detail: { enabled: next } }));
  }
  function savePreference() {
    try {
      localStorage.setItem('chicagoshots-page-motion', paused ? 'paused' : 'playing');
      localStorage.setItem('chicagoshots-effects-profile', profile);
    } catch {}
    syncMotion();
  }
  toggles.forEach(toggle => toggle.addEventListener('click', () => {
    paused = !paused;
    savePreference();
  }));
  profileButtons.forEach(button => button.addEventListener('click', () => {
    paused = button.dataset.chicagoProfile === 'off';
    if (!paused) profile = button.dataset.chicagoProfile;
    savePreference();
  }));
  reduced?.addEventListener('change', syncMotion);
  connection?.addEventListener?.('change', syncMotion);
  document.addEventListener('visibilitychange', syncMotion);
  // Only watch modal and menu state, not the style changes made by animation.
  if (typeof MutationObserver === 'function') {
    new MutationObserver(syncMotion).observe(document.body, { attributes: true, attributeFilter: ['class'] });
    new MutationObserver(records => {
      if (records.some(record => record.target.tagName === 'DIALOG')) syncMotion();
    }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['open'] });
  }
  syncMotion();

  function readableText(element) {
    const read = node => node.nodeType === 3 ? node.textContent
      : node.nodeName?.toUpperCase() === 'BR' ? ' '
      : [...node.childNodes].map(read).join('');
    return read(element).replace(/\s+/g, ' ').trim();
  }
  function split(element) {
    // Keep real word boundaries and inline emphasis. The heading retains one
    // complete accessible name; visual letters never become separate utterances.
    const text = readableText(element);
    element.setAttribute('aria-label', text);
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    for (const node of nodes) {
      if (!node.textContent.trim() || node.parentElement.closest('svg, .magic-word')) continue;
      const fragment = document.createDocumentFragment();
      for (const token of node.textContent.match(/\S+|\s+/gu) || []) {
        if (/^\s+$/u.test(token)) { fragment.append(document.createTextNode(token)); continue; }
        const word = document.createElement('span');
        word.className = 'magic-word';
        word.setAttribute('aria-hidden', 'true');
        const glyphs = segmenter ? [...segmenter.segment(token)].map(part => part.segment) : Array.from(token);
        for (const glyph of glyphs) {
          const letter = document.createElement('span');
          letter.className = 'magic-letter';
          letter.textContent = glyph;
          word.append(letter);
        }
        fragment.append(word);
      }
      node.replaceWith(fragment);
    }
    element.classList.add('magic-title');
    return [...element.querySelectorAll('.magic-letter')];
  }

  function enterLetters(letters, { hero: leading = false, delay = 0, project = '', direction = 1, collection } = {}) {
    if (profile === 'soft') {
      for (const letter of letters) {
        glyphAnimations.get(letter)?.cancel();
        glyphAnimations.set(letter, animate(letter, [{ opacity: .55 }, { opacity: 1 }], { duration: 180, easing: 'ease-out' }, collection));
      }
      return;
    }
    const soft = project === 'wedding' || project === 'podcast';
    letters.forEach((letter, index) => {
      glyphAnimations.get(letter)?.cancel();
      const turn = leading ? direction * (soft ? -4 : (index % 2 ? 5 : -5)) : -2;
      const frames = [
        { opacity: 0, transform: `translate3d(${leading ? direction * (index % 2 ? 18 : -10) : 0}px,${leading ? '.95' : '.38'}em,${leading ? '-100px' : '0'}) rotateX(${leading ? 65 : 0}deg) rotate(${turn}deg) scale(.9,1.1)`, offset: 0 },
        { opacity: .3, transform: `translate3d(0,${leading ? '1.02' : '.4'}em,0) rotateX(${leading ? 35 : 0}deg) rotate(${turn}deg) scale(.96,1.06)`, offset: .16 },
        { opacity: 1, transform: `translate3d(0,${leading ? '-.13' : '-.025'}em,0) rotate(${turn * -.18}deg) scale(1.035,.965)`, offset: .7 },
        { opacity: 1, transform: 'translate3d(0,.012em,0) rotate(0deg) scale(1)', offset: .88 },
        { opacity: 1, transform: 'none', offset: 1 },
      ];
      const animation = animate(letter, frames, {
        duration: leading ? (soft ? 1250 : 1100) : 780,
        delay: delay + Math.min(index * (leading ? 35 : 18), leading ? 480 : 380),
        easing: 'cubic-bezier(.22,.68,.22,1)', fill: 'backwards',
      }, leading ? heroAnimations : collection);
      if (animation) glyphAnimations.set(letter, animation);
    });
  }

  function prepareHero() {
    if (!hero) return [];
    const lines = [...hero.querySelectorAll('[data-scene-line]')];
    // Scene direction replaces each line with plain text before this call.
    lines.forEach(line => {
      if (!line.querySelector('.magic-letter')) split(line);
      line.removeAttribute('aria-label');
    });
    hero.setAttribute('aria-label', lines.length ? lines.map(readableText).join(' ') : readableText(hero));
    if (!lines.length && !splitTitles.has(hero)) { split(hero); splitTitles.add(hero); }
    hero.classList.add('magic-title');
    return lines.length ? lines.map(line => [...line.querySelectorAll('.magic-letter')]) : [[...hero.querySelectorAll('.magic-letter')]];
  }
  function playHero() {
    if (!hero || !enabled || !heroVisible) return;
    const bounds = hero.getBoundingClientRect?.();
    if (bounds && (bounds.bottom <= 0 || bounds.top >= window.innerHeight)) return;
    stop(heroAnimations);
    const groups = prepareHero();
    heroBusyUntil = performance.now() + 2500;
    const lines = [...hero.querySelectorAll('[data-scene-line]')];
    const direction = stage?.dataset.sceneDirection === 'backward' ? -1 : 1;
    groups.forEach((letters, index) => {
      const plane = lines[index];
      if (plane && stage?.dataset.storyReady === 'true') animate(plane, [
        { opacity: 0, transform: `translate3d(${direction * (index ? 105 : -70)}px,${index ? 25 : -15}px,-100px) rotateY(${direction * (index ? -16 : 12)}deg)` },
        { opacity: 1, transform: `translate3d(${direction * (index ? -5 : 4)}px,0,0) rotateY(0deg)`, offset: .8 },
        { opacity: 1, transform: 'none' },
      ], { duration: 1350, delay: index * 200, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'backwards' }, heroAnimations);
      enterLetters(letters, { hero: true, delay: 120 + index * 240, project: stage?.dataset.currentProject, direction });
    });
    for (const [index, item] of [...document.querySelectorAll('.hero-kicker, .hero-description, .hero-actions, .sports-intro, .sports-opening-actions')].entries()) {
      animate(item, [{ opacity: .2, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }],
        { duration: 850, delay: 180 + index * 110, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'backwards' }, heroAnimations);
    }
  }
  function queueIntro() {
    const token = ++introGeneration;
    const queueFrames = () => {
      if (token !== introGeneration) return;
      requestAnimationFrame(() => { if (token === introGeneration) requestAnimationFrame(() => { if (token === introGeneration) playHero(); }); });
    };
    // Let the intended font arrive, with a short bound. Content stays visible.
    if (!document.fonts?.ready) { queueFrames(); return; }
    fontGate ??= new Promise(resolve => {
      const timeout = setTimeout(resolve, 350);
      const finish = () => { clearTimeout(timeout); resolve(); };
      Promise.resolve(document.fonts.ready).then(finish, finish);
    });
    fontGate.then(queueFrames);
  }
  if (hero) {
    if (stage) stage.dataset.magicReady = 'true';
    prepareHero();
    stage?.addEventListener('chicagoshots:scene-text', () => { stop(heroAnimations); prepareHero(); queueIntro(); });
    queueIntro();
    replay?.addEventListener('click', playHero);
    hero.addEventListener('pointerover', event => {
      if (event.pointerType === 'touch' || !enabled || !heroVisible || performance.now() < heroBusyUntil || performance.now() - lastWave < 450) return;
      const target = event.target.closest('.magic-letter');
      if (!target || !hero.contains(target)) return;
      lastWave = performance.now();
      const letters = [...hero.querySelectorAll('.magic-letter')];
      const center = letters.indexOf(target);
      letters.forEach((letter, index) => {
        const distance = Math.abs(center - index);
        if (distance > 3) return;
        glyphAnimations.get(letter)?.cancel();
        const animation = animate(letter, [{ transform: 'none' }, { transform: `translateY(${-0.16 / (distance + 1)}em) rotate(${index < center ? -3 : 3}deg)`, offset: .4 }, { transform: 'none' }],
          { duration: 560, delay: distance * 35, easing: 'cubic-bezier(.2,.8,.2,1)' }, heroAnimations);
        if (animation) glyphAnimations.set(letter, animation);
      });
    });
  }

  const titles = [...document.querySelectorAll('[data-magic-title]')].filter(title => title !== hero);
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.target === hero) {
          heroVisible = entry.isIntersecting;
          if (!heroVisible) { introGeneration++; stop(heroAnimations); }
          continue;
        }
        if (!entry.isIntersecting) {
          const animations = titleAnimations.get(entry.target);
          if (animations) stop(animations);
          continue;
        }
        if (entered.has(entry.target) || !enabled) continue;
        entered.add(entry.target);
        const letters = split(entry.target);
        splitTitles.add(entry.target);
        const animations = new Set();
        titleAnimations.set(entry.target, animations);
        enterLetters(letters, { collection: animations });
      }
    }, { threshold: .22, rootMargin: '0px 0px -3% 0px' });
    titles.forEach(title => observer.observe(title));
    if (hero) observer.observe(hero);
  }
})();
