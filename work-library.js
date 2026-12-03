(() => {
  const library = document.querySelector('.work-library');
  if (!library) return;
  const cards = [...library.querySelectorAll('[data-work-card]')];
  const filters = library.querySelector('[data-work-filters]');
  const wall = library.querySelector('[data-project-wall]');
  const result = library.querySelector('[data-work-result]');
  const browser = library.querySelector('[data-work-browser]');
  const index = library.querySelector('[data-film-index]');
  const scopes = [...library.querySelectorAll('[data-work-scope]')];
  const search = library.querySelector('[data-work-search]');
  const empty = library.querySelector('[data-work-empty]');
  const reset = library.querySelector('[data-work-reset]');
  if (!filters || !wall || !result) return;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const pointer = matchMedia('(hover: hover) and (pointer: fine)');
  const connection = navigator.connection;
  const viewer = document.querySelector('[data-stage-screen]');
  let scope = 'featured', category = 'all', query = '';
  const normalize = value => String(value).normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const pause = card => { card.querySelector('[data-card-preview]')?.pause(); card.classList.remove('is-previewing'); };
  const pauseAll = () => cards.forEach(pause);
  function apply() {
    if (typeof CustomEvent === 'function') library.dispatchEvent(new CustomEvent('chicagoshots:collection-before', { bubbles: true }));
    const terms = normalize(query.trim()).split(/\s+/).filter(Boolean);
    let count = 0;
    cards.forEach(card => {
      const inScope = scope === 'featured' ? card.hasAttribute('data-featured') : card.dataset.workKind === 'film';
      const inCategory = category === 'all' || card.dataset.category.split(' ').includes(category);
      const text = normalize(card.dataset.searchText || card.textContent);
      const visible = inScope && inCategory && terms.every(term => text.includes(term));
      if (!visible) pause(card);
      card.hidden = !visible;
      if (visible) count++;
    });
    scopes.forEach(button => button.setAttribute('aria-pressed',String(button.dataset.workScope === scope)));
    for (const button of filters.querySelectorAll('[data-work-filter]')) button.setAttribute('aria-pressed',String(button.dataset.workFilter === category));
    wall.dataset.scope = scope;
    wall.dataset.count = String(count);
    wall.dataset.filtered = String(category !== 'all' || terms.length > 0);
    result.textContent = scope === 'featured' ? `${count} selected projects` : `${count} ${count === 1 ? 'film' : 'films'}`;
    if (empty) empty.hidden = count > 0;
    if (typeof CustomEvent === 'function') library.dispatchEvent(new CustomEvent('chicagoshots:collection-change', { bubbles: true }));
  }
  function allFilms() { scope='films'; category='all'; query=''; if(search) search.value=''; apply(); }
  for (const button of scopes) button.addEventListener('click',() => {
    scope=button.dataset.workScope==='films'?'films':'featured'; category='all'; query='';
    if(search) search.value=''; apply();
  });
  for (const button of filters.querySelectorAll('[data-work-filter]')) button.addEventListener('click',() => {
    scope='films'; category=button.dataset.workFilter; apply();
  });
  search?.addEventListener('input',() => { query=search.value; scope='films'; apply(); });
  reset?.addEventListener('click',() => { allFilms(); search?.focus({preventScroll:true}); });
  function revealHash() {
    let id;
    try { id=decodeURIComponent(location.hash.slice(1)); } catch { return false; }
    const card=cards.find(item => item.querySelector('.project-link')?.id===id);
    if (index && (card || id === 'work-browser' || id === 'work-projects')) index.open = true;
    if(!card) return false;
    scope=card.dataset.workKind==='film'?'films':'featured'; category='all'; query='';
    if(search) search.value=''; apply(); return true;
  }
  if(!revealHash()) apply();
  window.addEventListener('hashchange',revealHash);
  filters.hidden=false;
  if(browser) browser.hidden=false;
  function allowed() {
    return document.documentElement?.dataset?.pageMotion !== 'off' && !motion.matches && !connection?.saveData && !['2g','slow-2g'].includes(connection?.effectiveType) && !document.hidden && (!viewer || viewer.hidden);
  }
  cards.forEach(card => {
    const preview=card.querySelector('[data-card-preview]');
    if(!preview) return;
    function start() {
      if(!allowed() || card.hidden) return;
      cards.forEach(other => { if(other!==card) pause(other); });
      if(!preview.hasAttribute('src')) preview.src=preview.dataset.src;
      void preview.play().catch(() => {});
    }
    card.addEventListener('pointerenter',() => { if(pointer.matches) start(); });
    card.addEventListener('pointerleave',() => pause(card));
    card.addEventListener('focusin',start);
    card.addEventListener('focusout',event => { if(!card.contains(event.relatedTarget)) pause(card); });
    preview.addEventListener('playing',() => { if(allowed() && !card.hidden) card.classList.add('is-previewing'); else pause(card); });
    preview.addEventListener('error',() => pause(card));
  });
  if('IntersectionObserver' in window) {
    const observer=new IntersectionObserver(entries => { entries.forEach(entry => { if(!entry.isIntersecting) pause(entry.target); }); },{threshold:.05});
    cards.forEach(card => observer.observe(card));
  }
  if(viewer) new MutationObserver(() => { if(!viewer.hidden) pauseAll(); }).observe(viewer,{attributes:true,attributeFilter:['hidden','open']});
  document.addEventListener('visibilitychange',pauseAll);
  document.addEventListener('chicagoshots:motion-change',pauseAll);
  motion.addEventListener('change',pauseAll);
  connection?.addEventListener?.('change',pauseAll);
})();
