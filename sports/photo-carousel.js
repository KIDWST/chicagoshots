for (const gallery of document.querySelectorAll("[data-photo-carousel]")) {
  const track = gallery.querySelector("[data-photo-track]");
  const slides = [...track.querySelectorAll("[data-photo-slide]")];
  if (slides.length < 2) continue;
  const links = slides.map((slide) => slide.querySelector("a"));
  const navigation = gallery.querySelector("[data-photo-navigation]");
  const previous = navigation.querySelector("[data-photo-prev]");
  const next = navigation.querySelector("[data-photo-next]");
  const counter = navigation.querySelector("[data-photo-count]");
  const announcement = gallery.querySelector("[data-photo-announcement]");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let active = -1;
  let pending = null;
  let frame = 0;

  function position(index) {
    return Math.min(slides[index].offsetLeft, track.scrollWidth - track.clientWidth);
  }

  function select(index) {
    if (active === index) return;
    active = index;
    links.forEach((link, i) => { link.tabIndex = i === active ? 0 : -1; });
    previous.setAttribute("aria-disabled", String(active === 0));
    next.setAttribute("aria-disabled", String(active === slides.length - 1));
    counter.textContent = `${active + 1} / ${slides.length}`;
    announcement.textContent = `Photo ${active + 1} of ${slides.length}. ${slides[active].querySelector("figcaption strong").textContent}`;
  }

  function go(index, focusPhoto = false) {
    if (index < 0 || index >= slides.length) return;
    pending = index;
    select(index);
    track.scrollTo({ left: position(index), behavior: reducedMotion.matches ? "instant" : "smooth" });
    if (focusPhoto) links[index].focus({ preventScroll: true });
  }

  function syncScroll() {
    frame = 0;
    const left = track.scrollLeft;
    if (pending !== null) {
      if (Math.abs(position(pending) - left) > 2) return;
      pending = null;
      return;
    }
    if (left > 0 && Math.abs(track.scrollWidth - track.clientWidth - left) <= 2) {
      select(slides.length - 1);
      return;
    }
    let closest = 0;
    for (let i = 1; i < slides.length; i++) {
      if (Math.abs(position(i) - left) < Math.abs(position(closest) - left)) closest = i;
    }
    select(closest);
  }

  previous.addEventListener("click", () => go(active - 1));
  next.addEventListener("click", () => go(active + 1));
  gallery.addEventListener("keydown", (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const destinations = { ArrowLeft: active - 1, ArrowRight: active + 1, Home: 0, End: slides.length - 1 };
    if (!Object.hasOwn(destinations, event.key)) return;
    event.preventDefault();
    go(destinations[event.key], track.contains(document.activeElement));
  });
  track.addEventListener("scroll", () => {
    if (!frame) frame = requestAnimationFrame(syncScroll);
  }, { passive: true });
  for (const event of ["pointerdown", "wheel"]) {
    track.addEventListener(event, () => { pending = null; }, { passive: true });
  }

  gallery.classList.add("is-enhanced");
  gallery.setAttribute("role", "group");
  gallery.setAttribute("aria-roledescription", "carousel");
  gallery.setAttribute("aria-label", "ChicagoShots photos");
  select(0);
  navigation.hidden = false;
  new ResizeObserver(() => {
    pending = null;
    track.scrollLeft = position(active);
  }).observe(track);
}
