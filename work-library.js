(() => {
  const library = document.querySelector('.work-library');
  if (!library) return;
  const cards = [...library.querySelectorAll('[data-work-card]')];
  const filters = library.querySelector('[data-work-filters]');
  const wall = library.querySelector('[data-project-wall]');
  const result = library.querySelector('[data-work-result]');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const pointer = matchMedia('(hover: hover) and (pointer: fine)');
  const connection = navigator.connection;
  const viewer = document.querySelector('[data-stage-screen]');
  const pause = card => {
    card.querySelector('[data-card-preview]')?.pause();
    card.classList.remove('is-previewing');
  };
  const pauseAll = () => cards.forEach(pause);

  for (const button of filters.querySelectorAll('[data-work-filter]')) {
    button.addEventListener('click', () => {
      const filter = button.dataset.workFilter;
      for (const other of filters.querySelectorAll('button')) other.setAttribute('aria-pressed', String(other === button));
      let count = 0;
      cards.forEach(card => {
        const visible = filter === 'all' || card.dataset.category.split(' ').includes(filter);
        pause(card);
        card.hidden = !visible;
        if (visible) count++;
      });
      wall.dataset.filtered = String(filter !== 'all');
      wall.dataset.count = String(count);
      result.textContent = `${count} ${count === 1 ? 'project' : 'projects'}`;
    });
  }
  filters.hidden = false;

  function allowed() {
    return !motion.matches && !connection?.saveData && !['2g','slow-2g'].includes(connection?.effectiveType) && !document.hidden && (!viewer || viewer.hidden);
  }
  cards.forEach(card => {
    const preview = card.querySelector('[data-card-preview]');
    if (!preview) return;
    function start() {
      if (!allowed() || card.hidden) return;
      cards.forEach(other => { if (other !== card) pause(other); });
      if (!preview.hasAttribute('src')) preview.src = preview.dataset.src;
      void preview.play().catch(() => {});
    }
    card.addEventListener('pointerenter', () => { if (pointer.matches) start(); });
    card.addEventListener('pointerleave', () => pause(card));
    card.addEventListener('focusin', start);
    card.addEventListener('focusout', event => { if (!card.contains(event.relatedTarget)) pause(card); });
    preview.addEventListener('playing', () => { if (allowed() && !card.hidden) card.classList.add('is-previewing'); else pause(card); });
    preview.addEventListener('error', () => pause(card));
  });
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(entries => {
      entries.forEach(entry => { if (!entry.isIntersecting) pause(entry.target); });
    }, { threshold: .05 });
    cards.forEach(card => observer.observe(card));
  }
  if (viewer) new MutationObserver(() => { if (!viewer.hidden) pauseAll(); }).observe(viewer, { attributes: true, attributeFilter: ['hidden','open'] });
  document.addEventListener('visibilitychange', pauseAll);
  motion.addEventListener('change', pauseAll);
  connection?.addEventListener?.('change', pauseAll);
})();
