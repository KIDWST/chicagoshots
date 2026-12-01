// Each project gets its own identity. The cinema still owns all media playback.
(() => {
  const stage = document.querySelector('[data-hero-explorer]');
  if (!stage?.dataset.currentProject) return;
  const lines = [...stage.querySelectorAll('[data-scene-line]')];
  const kicker = stage.querySelector('[data-scene-kicker]');
  const summary = stage.querySelector('[data-scene-summary]');
  const detail = stage.querySelector('[data-scene-detail]');
  const inquiry = stage.querySelector('[data-scene-inquiry]');
  const loading = stage.querySelector('[data-scene-loading]');
  const images = [...stage.querySelectorAll('[data-stage-image]')];
  if (lines.length !== 2 || !kicker || !summary || !detail) return;
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const scenes = {
    wedding: { lines: ['Made to', 'be felt.'], kicker: 'ChicagoShots. All feeling.', summary: 'The big day. The next play. Your story.', detail: 'Films and photographs that bring it all back.', service: 'Wedding or milestone', action: 'Plan a wedding film' },
    training: { lines: ['Built to', 'rise.'], kicker: 'ChicagoShots / Athlete films', summary: 'Training Day. Mount Carmel football.', detail: 'The work before the whistle.', service: 'Sports or athlete', action: 'Plan an athlete film' },
    podcast: { lines: ['Real', 'voices.'], kicker: 'ChicagoShots / Podcast production', summary: 'Hot Flash Docs.', detail: 'A conversation worth staying for.', service: 'Podcast or expert series', action: 'Plan a podcast shoot' },
    sports: { lines: ['Rise.', 'Above.'], kicker: 'ChicagoShots / Sports photography', summary: 'Right at the moment of the play.', detail: 'The catch. The reach. The reaction.', service: 'Sports or athlete', action: 'Plan a photo shoot' },
    flag: { lines: ['All heart.', 'All game.'], kicker: 'ChicagoShots / Team films', summary: 'Lady Raiders Elite.', detail: 'Game-day energy, from field level.', service: 'Sports or athlete', action: 'Plan a team film' },
    ultimate: { lines: ['Made to', 'stand out.'], kicker: 'ChicagoShots / Brand campaigns', summary: 'Ultimate Treasures.', detail: 'Small screen. Big personality.', service: 'Brand or business content', action: 'Plan a brand film' },
  };
  let project = '';
  let displayed = images.find(image => image.classList.contains('is-current') && image.complete && image.naturalWidth > 0) || null;
  let generation = 0;
  let animations = [];

  function showPoster(key, token) {
    const image = images.find(item => item.dataset.stageImage === key);
    if (!image) return;
    function finish(failed) {
      if (token !== generation) return;
      for (const other of images) other.classList.remove('is-lingering');
      if (failed) {
        // A failed poster must not retire the last complete photograph.
        if (displayed && displayed !== image) displayed.classList.add('is-lingering');
      } else displayed = image;
      if (loading) {
        loading.hidden = !failed;
        loading.textContent = failed ? 'Preview unavailable. Explore the project below.' : '';
      }
    }
    // Cached failures may already be complete before listeners can be attached.
    if (image.complete) { finish(image.naturalWidth === 0); return; }
    for (const other of images) other.classList.remove('is-lingering');
    // Keep the last complete photograph visible while the next poster downloads.
    if (displayed && displayed !== image) displayed.classList.add('is-lingering');
    if (loading) { loading.hidden = false; loading.textContent = 'Loading scene…'; }
    image.addEventListener('load', () => finish(false), { once: true });
    image.addEventListener('error', () => finish(true), { once: true });
  }

  function select(key, source = 'deeplink') {
    if (!Object.hasOwn(scenes, key) || key === project) return;
    const scene = scenes[key];
    const previous = project;
    project = key;
    const token = ++generation;
    for (const animation of animations) animation?.cancel();
    animations = [];
    if (stage.dataset.storyReady === 'true') {
      stage.dispatchEvent(new CustomEvent('chicagoshots:scene-will-change', { detail: { previous, project: key, source, direction: stage.dataset.sceneDirection } }));
    }
    kicker.textContent = scene.kicker;
    lines.forEach((line, index) => { line.textContent = scene.lines[index]; });
    summary.textContent = scene.summary;
    detail.textContent = ' ' + scene.detail;
    if (inquiry) { inquiry.textContent = scene.action; inquiry.dataset.projectType = scene.service; }
    showPoster(key, token);
    if (stage.dataset.magicReady === 'true') {
      stage.dispatchEvent(new CustomEvent('chicagoshots:scene-text', { detail: { project: key, previous, source, direction: stage.dataset.sceneDirection, initial: !previous } }));
    } else if (previous && source !== 'deeplink' && !reduced?.matches) {
      const direction = stage.dataset.sceneDirection === 'backward' ? -1 : 1;
      lines.forEach((line, index) => {
        animations.push(line.animate?.([
          { opacity: .2, transform: `translate3d(${direction * 18}px,${12 + index * 6}px,0)` },
          { opacity: 1, transform: 'none' },
        ], { duration: 620, delay: index * 55, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'backwards' }));
      });
      animations.push(summary.parentElement?.animate?.([{ opacity: .35 }, { opacity: 1 }], { duration: 500 }));
    }
  }
  stage.addEventListener('chicagoshots:project-change', event => select(event.detail?.project, event.detail?.source));
  reduced?.addEventListener('change', () => {
    if (reduced.matches) { for (const animation of animations) animation?.cancel(); animations = []; }
  });
  select(stage.dataset.currentProject);
})();
