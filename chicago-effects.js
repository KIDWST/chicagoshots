(() => {
  const root = document.documentElement;
  const cover = document.querySelector('.studio-cover');
  const workHeader = document.querySelector('.work-library-heading');
  const workImage = workHeader?.querySelector('.portfolio-entry-art');
  const footer = document.querySelector('.footer-wordmark');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const coverArt = '.wedding-frame img, .cover-frame img';
  const sceneArt = '.showcase-backdrop [data-stage-image].is-current';

  function surface(name, count) {
    const box = document.createElement('div');
    box.className = name;
    box.hidden = true;
    const images = Array.from({ length: count }, () => {
      const image = new Image();
      image.alt = '';
      image.decoding = 'async';
      return image;
    });
    box.append(...images);
    return { box, images };
  }

  const ghosts = [surface('chicago-ghost', 1), surface('chicago-ghost', 1)];
  const slate = cover?.querySelector('[data-cover-slate]')?.content.firstElementChild.cloneNode(true);
  const clapper = slate?.querySelector('.cover-slate-clapper');
  const flyover = document.createElement('div');
  flyover.className = 'chicago-flyover';
  flyover.setAttribute('aria-hidden', 'true');
  flyover.inert = true;
  flyover.hidden = true;
  flyover.append(...ghosts.map(({ box }) => box));
  document.body.append(flyover);

  let frame = 0;
  let lastY = scrollY;
  let lastTime = performance.now();
  let speed = 0;
  let slateAnimation;
  let clapperAnimation;
  let floating = [];
  let footerAnimations = [];

  const cap = (n, min = 0, max = 1) => Math.max(min, Math.min(max, n));
  const between = (a, b, progress) => a + (b - a) * progress;
  const smooth = n => { const x = cap(n); return x * x * (3 - 2 * x); };
  const picture = image => image?.complete && image.naturalWidth > 1 ? image.currentSrc || image.src : '';
  const full = () => root.dataset.chicagoEffects === 'full' && root.dataset.pageMotion === 'on' && !reduced.matches && !document.hidden;
  const activeArtwork = () => cover?.querySelector('[data-cover-panel]:not([hidden])')?.querySelector(coverArt);
  const translate = (x, y, z = 0) => 'translate3d(' + x + 'px,' + y + 'px,' + z + 'px)';

  function copyPicture(target, source) {
    const url = picture(source);
    if (url && target.src !== url) {
      target.src = url;
      target.style.objectPosition = getComputedStyle(source).objectPosition;
    }
    return Boolean(url);
  }

  function size(box, width, height) {
    if (box.style.width !== width + 'px') box.style.width = width + 'px';
    if (box.style.height !== height + 'px') box.style.height = height + 'px';
  }

  function place(box, rect, offset = 0) {
    size(box, rect.width, rect.height);
    box.style.transform = translate(rect.left, rect.top + offset);
  }

  function clearGhosts() {
    for (const { box } of ghosts) box.hidden = true;
  }

  function syncFlyover() {
    flyover.hidden = ghosts.every(({ box }) => box.hidden);
  }

  function renderCoverCut() {
    const artwork = activeArtwork()?.getBoundingClientRect();
    const imageTop = workImage?.getBoundingClientRect().top;
    const viewport = window.innerHeight;
    const filmHeight = Math.min(artwork?.height || 0, viewport);
    if (!filmHeight || imageTop === undefined) return;

    // Keep the live media in its frame and draw the cut inside the artwork.
    const shade = smooth((.75 * filmHeight - artwork.bottom) / (.47 * filmHeight));
    const reveal = smooth((.98 * viewport - imageTop) / (.43 * viewport));
    cover.style.setProperty('--cover-cut-shade', shade.toFixed(3));
    workHeader.style.setProperty('--work-cut', reveal.toFixed(3));
  }

  function renderGhosts() {
    const strength = cap((Math.abs(speed) - .95) / 3.2);
    if (!strength) return clearGhosts();
    const image = document.querySelector(sceneArt);
    if (!picture(image)) return clearGhosts();
    const rect = image.getBoundingClientRect();
    if (rect.bottom <= innerHeight * .18 || rect.top >= innerHeight * .82) return clearGhosts();
    ghosts.forEach(({ box, images: [copy] }, i) => {
      copyPicture(copy, image);
      place(box, rect, -Math.sign(speed) * strength * (12 + i * 12));
      box.style.opacity = strength * (i ? .13 : .22);
      box.hidden = false;
    });
  }

  function render(time) {
    frame = 0;
    const y = scrollY;
    const dt = Math.max(time - lastTime, 8);
    const delta = y - lastY;
    const impulse = Math.abs(delta) < innerHeight * 1.35 ? delta / Math.min(dt, 36) : 0;
    speed = delta ? between(speed, impulse, .67) : speed * Math.pow(.76, dt / 16);
    lastY = y;
    lastTime = time;
    if (full() && !floating.length) {
      renderCoverCut();
      renderGhosts();
    } else {
      clearGhosts();
    }
    syncFlyover();
    if (Math.abs(speed) >= .95 && full()) schedule();
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(render);
  }

  function clearSlate() {
    slateAnimation?.cancel();
    clapperAnimation?.cancel();
    slateAnimation = clapperAnimation = undefined;
    slate?.remove();
  }

  function playSlate() {
    clearSlate();
    if (!full() || floating.length || !clapper || typeof slate.animate !== 'function') return;
    const frame = cover.querySelector('[data-cover-panel]:not([hidden]) :is(.wedding-frame, .cover-frame)');
    if (!frame) return;

    frame.append(slate);
    const animation = slate.animate([
      { opacity: 0, offset: 0 },
      { opacity: 1, offset: .10 },
      { opacity: 1, offset: .69 },
      { opacity: 0, offset: 1 }
    ], { duration: 320, fill: 'both' });
    slateAnimation = animation;
    clapperAnimation = clapper.animate([
      { transform: 'rotate(-18deg)', offset: 0 },
      { transform: 'rotate(-18deg)', offset: .12 },
      { transform: 'rotate(1.7deg)', offset: .68 },
      { transform: 'rotate(0)', offset: 1 }
    ], { duration: 170, easing: 'cubic-bezier(.47,.02,.73,.96)', fill: 'both' });
    animation.onfinish = () => {
      if (slateAnimation === animation) clearSlate();
    };
  }

  function clearGravity() {
    const old = floating;
    floating = [];
    for (const animation of old) animation.cancel();
  }

  function visible(element) {
    const rect = element.getBoundingClientRect();
    return rect.width && rect.height && rect.bottom > 0 && rect.top < innerHeight;
  }

  function zeroGravity(button) {
    clearGravity();
    if (!full()) return;
    clearSlate();
    clearGhosts();
    syncFlyover();
    const menu = button.closest('details');
    menu.open = false;
    menu.querySelector('summary')?.focus({ preventScroll: true });
    const local = button.closest('footer')
      ? [...footer.children]
      : [...document.querySelectorAll('.story-visual, [data-stage-select] img')];
    const candidates = local.filter(visible).slice(0, 5);
    if (!candidates.length) return;
    for (const animation of footerAnimations) animation.cancel();
    footerAnimations = [];
    floating = candidates.map((element, i) => {
      const direction = i % 2 ? 1 : -1;
      return element.animate([
        { translate: '0 0', rotate: '0deg', offset: 0 },
        { translate: direction * (22 + i * 5) + 'px ' + (-39 - i * 7) + 'px', rotate: direction * (8 + i * 2) + 'deg', offset: .45 },
        { translate: direction * 8 + 'px -33px', rotate: direction * 4 + 'deg', offset: .65 },
        { translate: '0 4px', rotate: '0deg', offset: .85 },
        { translate: '0 0', rotate: '0deg', offset: 1 }
      ], { duration: 1090, delay: i * 43, easing: 'cubic-bezier(.21,.73,.31,1)' });
    });
    const last = floating.at(-1);
    last.onfinish = () => {
      if (floating.at(-1) !== last) return;
      clearGravity();
      schedule();
    };
  }

  if (footer && 'IntersectionObserver' in window) {
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      if (!full()) return;
      footerAnimations = [...footer.children].map((part, i) => {
        const side = i ? 1 : -1;
        return part.animate([
          { transform: 'translate3d(' + side * 32 + '%,' + side * 64 + '%,0) rotate(' + side * 9 + 'deg) scale(1.14)', opacity: .52, offset: 0 },
          { transform: 'translate3d(' + -side * 2 + '%,' + -side * 7 + '%,0) rotate(' + -side * 2 + 'deg)', opacity: 1, offset: .67 },
          { transform: 'none', opacity: 1, offset: 1 }
        ], { duration: 680, delay: i * 55, easing: 'cubic-bezier(.19,.76,.32,1)', fill: 'backwards' });
      });
    }, { threshold: .32 });
    observer.observe(footer);
  }

  for (const button of document.querySelectorAll('[data-chicago-gravity]')) button.addEventListener('click', () => zeroGravity(button));
  for (const menu of document.querySelectorAll('[data-chicago-effects-menu]')) {
    menu.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || !menu.open) return;
      menu.open = false;
      menu.querySelector('summary')?.focus({ preventScroll: true });
    });
  }

  function syncMotion() {
    if (!full()) {
      clearSlate();
      clearGravity();
      for (const animation of footerAnimations) animation.cancel();
      footerAnimations = [];
    }
    schedule();
  }

  cover?.addEventListener('chicagoshots:cover-change', playSlate);
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', () => { clearSlate(); clearGravity(); schedule(); }, { passive: true });
  window.addEventListener('keydown', event => {
    if (event.key === 'Escape' && floating.length) { clearGravity(); schedule(); }
  });
  document.addEventListener('chicagoshots:motion-change', syncMotion);
  window.addEventListener('chicagoshots:effectschange', syncMotion);
  schedule();
})();
