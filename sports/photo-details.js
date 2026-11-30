// Inspect the already-loaded photograph without another asset or network request.
for (const gallery of document.querySelectorAll('[data-photo-carousel]')) {
  const navigation = gallery.querySelector('[data-photo-navigation]');
  if (!navigation) continue;
  const finePointer = matchMedia('(hover: hover) and (pointer: fine)');
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'photo-detail-toggle';
  toggle.textContent = 'Detail lens';
  toggle.setAttribute('aria-pressed', 'false');
  toggle.title = 'Move over a photograph to inspect details. Click the photograph to open it full size.';
  navigation.prepend(toggle);
  let enabled = false;
  const lenses = [];

  function sync() {
    toggle.hidden = !finePointer.matches;
    if (!finePointer.matches) enabled = false;
    toggle.setAttribute('aria-pressed', String(enabled));
    gallery.classList.toggle('has-detail-lens', enabled);
    if (!enabled) for (const { link } of lenses) link.removeAttribute('data-detail-active');
  }
  toggle.addEventListener('click', () => { enabled = !enabled; sync(); });
  finePointer.addEventListener('change', sync);

  for (const link of gallery.querySelectorAll('[data-photo-slide] figure a')) {
    const picture = link.querySelector('img');
    if (!picture) continue;
    const lens = document.createElement('span');
    lens.className = 'photo-detail-lens';
    lens.setAttribute('aria-hidden', 'true');
    link.append(lens);
    lenses.push({ link, lens });
    let pending = 0;
    let latest;
    function draw() {
      pending = 0;
      if (!enabled || !latest || !picture.naturalWidth) return;
      const bounds = picture.getBoundingClientRect();
      const linkBounds = link.getBoundingClientRect();
      const ratio = picture.naturalWidth / picture.naturalHeight;
      const width = Math.min(bounds.width, bounds.height * ratio);
      const height = width / ratio;
      const imageLeft = bounds.left + (bounds.width - width) / 2;
      const imageTop = bounds.top + (bounds.height - height) / 2;
      const x = latest.clientX - imageLeft;
      const y = latest.clientY - imageTop;
      if (x < 0 || y < 0 || x > width || y > height) {
        link.removeAttribute('data-detail-active');
        return;
      }
      const size = Math.min(180, width * .55, height * .7);
      lens.style.width = lens.style.height = `${size}px`;
      lens.style.left = `${latest.clientX - linkBounds.left - size / 2}px`;
      lens.style.top = `${latest.clientY - linkBounds.top - size / 2}px`;
      lens.style.backgroundImage = `url(${JSON.stringify(picture.currentSrc || picture.src)})`;
      lens.style.backgroundSize = `${width * 2.5}px ${height * 2.5}px`;
      lens.style.backgroundPosition = `${size / 2 - x * 2.5}px ${size / 2 - y * 2.5}px`;
      link.setAttribute('data-detail-active', '');
    }
    link.addEventListener('pointermove', event => {
      if (!enabled || event.pointerType === 'touch') return;
      latest = { clientX: event.clientX, clientY: event.clientY };
      if (!pending) pending = requestAnimationFrame(draw);
    }, { passive: true });
    function syncScroll() {
      if (enabled && latest && !pending) pending = requestAnimationFrame(draw);
    }
    window.addEventListener('scroll', syncScroll, { passive: true });
    gallery.addEventListener('scroll', syncScroll, { passive: true, capture: true });
    link.addEventListener('pointerleave', () => {
      latest = null;
      if (pending) cancelAnimationFrame(pending);
      pending = 0;
      link.removeAttribute('data-detail-active');
    });
    link.addEventListener('click', () => link.removeAttribute('data-detail-active'));
  }
  sync();
}
