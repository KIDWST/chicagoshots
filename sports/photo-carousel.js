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
  }

  function go(index, focusPhoto = false) {
    if (index < 0 || index >= slides.length) return;
    const left = position(index);
    pending = Math.abs(left - track.scrollLeft) > 2 ? index : null;
    select(index);
    track.scrollTo({ left, behavior: reducedMotion.matches ? "instant" : "smooth" });
    if (focusPhoto) photos[index].link.focus({ preventScroll: true });
    if (viewer?.dialog.open) showPhoto();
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
    viewer.title.textContent = photo.title;
    viewer.image.alt = photo.image.alt;
    viewer.image.width = photo.image.getAttribute("width");
    viewer.image.height = photo.image.getAttribute("height");
    viewer.image.src = photo.link.href;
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
      <div class="photo-lightbox-controls" role="group" aria-label="Browse full-size photos">
        <button type="button" aria-label="Previous photo">←</button>
        <span aria-live="polite"></span>
        <button type="button" aria-label="Next photo">→</button>
      </div>`;
    const title = dialog.querySelector("h3");
    const image = dialog.querySelector("img");
    const count = dialog.querySelector("[aria-live]");
    const [close, back, forward] = dialog.querySelectorAll("button");
    title.id = titleId;
    close.addEventListener("click", () => dialog.close());
    back.addEventListener("click", () => go(active - 1));
    forward.addEventListener("click", () => go(active + 1));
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
    return { dialog, title, image, count, back, forward };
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
