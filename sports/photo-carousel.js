for (const gallery of document.querySelectorAll("[data-photo-carousel]")) {
  const track = gallery.querySelector("[data-photo-track]");
  const slides = [...track.querySelectorAll("[data-photo-slide]")];
  if (slides.length < 2) continue;

  const photos = slides.map((slide) => ({
    slide,
    link: slide.querySelector("a"),
    image: slide.querySelector("img"),
    title: slide.querySelector("figcaption strong").textContent.trim(),
  }));
  const navigation = gallery.querySelector("[data-photo-navigation]");
  const previous = navigation.querySelector("[data-photo-prev]");
  const next = navigation.querySelector("[data-photo-next]");
  const counter = navigation.querySelector("[data-photo-count]");
  const announcement = gallery.querySelector("[data-photo-announcement]");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const sheet = document.createElement("div");
  sheet.className = "photo-contact-strip";
  sheet.setAttribute("role", "group");
  sheet.setAttribute("aria-label", "Jump to a photo");

  let active = -1;
  let showOriginal = false;
  let pending = null;
  let viewer;

  const contactButtons = photos.map(({ image, title }, index) => {
    const button = document.createElement("button");
    const thumbnail = document.createElement("img");
    button.type = "button";
    button.setAttribute("aria-label", "Show photo " + (index + 1) + ": " + title);
    button.setAttribute("aria-controls", track.id);
    thumbnail.alt = "";
    thumbnail.src = image.currentSrc || image.src;
    thumbnail.loading = "lazy";
    thumbnail.decoding = "async";
    button.append(thumbnail);
    button.addEventListener("click", () => go(index));
    sheet.append(button);
    return button;
  });

  function position(index) {
    return Math.min(slides[index].offsetLeft, track.scrollWidth - track.clientWidth);
  }

  function setBoundaries(back, forward) {
    back.setAttribute("aria-disabled", String(active === 0));
    forward.setAttribute("aria-disabled", String(active === slides.length - 1));
  }

  function select(index) {
    if (active === index) return;
    active = index;
    showOriginal = false;
    photos.forEach(({ link, slide }, i) => {
      const selected = i === active;
      slide.toggleAttribute("data-photo-active", selected);
      link.tabIndex = selected ? 0 : -1;
      if (selected) contactButtons[i].setAttribute("aria-current", "true");
      else contactButtons[i].removeAttribute("aria-current");
    });
    setBoundaries(previous, next);
    counter.textContent = String(active + 1).padStart(2, "0") + " / " + String(slides.length).padStart(2, "0");
    announcement.textContent = "Photo " + (active + 1) + " of " + slides.length + ". " + photos[active].title;
    if (viewer?.dialog.open) showPhoto();
  }

  function go(index, focusPhoto = false) {
    if (index < 0 || index >= slides.length) return;
    const left = position(index);
    pending = Math.abs(left - track.scrollLeft) > 2 ? index : null;
    select(index);
    track.scrollTo({ left, behavior: reducedMotion.matches ? "instant" : "smooth" });
    if (focusPhoto) photos[index].link.focus({ preventScroll: true });
  }

  function syncScroll() {
    const left = track.scrollLeft;
    if (pending !== null) {
      if (Math.abs(position(pending) - left) > 2) return;
      pending = null;
    }

    let closest = 0;
    for (let index = 1; index < slides.length; index++) {
      if (Math.abs(position(index) - left) < Math.abs(position(closest) - left)) closest = index;
    }
    select(closest);
  }

  function showPhoto() {
    const photo = photos[active];
    const original = photo.link.dataset.photoOriginal?.trim();
    if (!original) showOriginal = false;
    viewer.title.textContent = photo.title;
    viewer.image.alt = showOriginal ? photo.link.dataset.photoOriginalAlt || "Original photograph: " + photo.title : photo.image.alt;
    for (const dimension of ["width", "height"]) {
      const value = showOriginal ? photo.link.dataset[dimension === "width" ? "photoOriginalWidth" : "photoOriginalHeight"] : photo.image.getAttribute(dimension);
      if (Number.isFinite(Number(value)) && Number(value) > 0) viewer.image.setAttribute(dimension, String(Math.round(Number(value))));
      else viewer.image.removeAttribute(dimension);
    }
    viewer.image.src = showOriginal ? original : photo.link.href;
    viewer.compare.hidden = viewer.compare.disabled = !original;
    viewer.compare.setAttribute("aria-pressed", String(showOriginal));
    viewer.compare.textContent = showOriginal ? "Show creative edit" : "Show original";
    viewer.composite.hidden = !original || showOriginal;
    if (!original && document.activeElement === viewer.compare) viewer.title.focus({ preventScroll: true });
    viewer.count.textContent = (active + 1) + " of " + slides.length;
    setBoundaries(viewer.back, viewer.forward);
  }

  function createViewer() {
    const dialog = document.createElement("dialog");
    dialog.className = "photo-lightbox";
    const titleId = track.id + "-lightbox-title";
    dialog.setAttribute("aria-labelledby", titleId);
    dialog.innerHTML = `
      <header class="photo-lightbox-header">
        <h3 class="photo-lightbox-title"></h3>
        <button class="button button-quiet photo-lightbox-close" type="button" autofocus>Close</button>
      </header>
      <img class="photo-lightbox-image" alt="">
      <div class="photo-lightbox-comparison">
        <p class="photo-lightbox-composite" hidden>Creative composite</p>
        <button class="button button-quiet photo-lightbox-compare" type="button" aria-pressed="false" hidden>Show original</button>
      </div>
      <div class="photo-lightbox-controls" role="group" aria-label="Browse full-size photos">
        <button type="button" aria-label="Previous photo" data-photo-back>←</button>
        <span aria-live="polite"></span>
        <button type="button" aria-label="Next photo" data-photo-forward>→</button>
      </div>`;
    const title = dialog.querySelector("h3");
    const image = dialog.querySelector("img");
    const count = dialog.querySelector("[aria-live]");
    const close = dialog.querySelector(".photo-lightbox-close");
    const back = dialog.querySelector("[data-photo-back]");
    const forward = dialog.querySelector("[data-photo-forward]");
    const compare = dialog.querySelector(".photo-lightbox-compare");
    const composite = dialog.querySelector(".photo-lightbox-composite");
    title.id = titleId;
    title.tabIndex = -1;
    image.id = track.id + "-lightbox-image";
    compare.setAttribute("aria-controls", image.id);
    close.addEventListener("click", () => dialog.close());
    back.addEventListener("click", () => go(active - 1));
    forward.addEventListener("click", () => go(active + 1));
    compare.addEventListener("click", () => {
      if (!photos[active].link.dataset.photoOriginal?.trim()) return;
      showOriginal = !showOriginal;
      showPhoto();
    });
    dialog.addEventListener("click", (event) => {
      if (event.target !== dialog) return;
      const bounds = dialog.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right
        || event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
    });
    dialog.addEventListener("close", () => {
      image.removeAttribute("src");
      photos[active].link.focus({ preventScroll: true });
    });
    gallery.append(dialog);
    return { dialog, title, image, count, back, forward, compare, composite };
  }

  if (typeof HTMLDialogElement !== "undefined" && HTMLDialogElement.prototype.showModal) {
    photos.forEach(({ link }, index) => {
      link.setAttribute("aria-haspopup", "dialog");
      link.addEventListener("click", (event) => {
        if (event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        event.preventDefault();
        viewer ??= createViewer();
        go(index);
        showPhoto();
        viewer.dialog.showModal();
      });
    });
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

  track.addEventListener("scroll", syncScroll, { passive: true });
  track.addEventListener("scrollend", () => {
    pending = null;
    syncScroll();
  });
  for (const event of ["pointerdown", "wheel"]) {
    track.addEventListener(event, () => { pending = null; }, { passive: true });
  }

  gallery.classList.add("is-enhanced");
  gallery.setAttribute("role", "group");
  gallery.setAttribute("aria-roledescription", "carousel");
  gallery.setAttribute("aria-label", "ChicagoShots photos");
  track.after(sheet);
  select(0);
  navigation.hidden = false;
  new ResizeObserver(() => {
    pending = null;
    track.scrollTo({ left: position(active), behavior: "instant" });
  }).observe(track);
}
