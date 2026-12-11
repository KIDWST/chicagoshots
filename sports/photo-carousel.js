const openPhotoViewers = new Set();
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
  const viewSwitch = document.createElement("div");
  viewSwitch.className = "photo-view-switch";
  viewSwitch.setAttribute("role", "group");
  viewSwitch.setAttribute("aria-label", "Photo layout");
  const viewButtons = ["filmstrip", "grid"].map((layout) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = layout === "grid" ? "Grid" : "Filmstrip";
    button.setAttribute("aria-controls", track.id);
    button.addEventListener("click", () => changeView(layout, button));
    viewSwitch.append(button);
    return button;
  });
  navigation.prepend(viewSwitch);

  let active = -1;
  let view = "filmstrip";
  let showOriginal = false;
  let comparing = false;
  let reveal = 50;
  let comparisonUnavailable = false;
  let pending = null;
  let viewer;
  const photoAnimations = new Set();
  let motionRevision = 0;

  function fullMotion() {
    return !reducedMotion.matches && !document.hidden &&
      !["soft", "off"].includes(document.documentElement?.dataset?.chicagoEffects);
  }

  function animatePhoto(element, frames, timing) {
    const animation = element.animate?.(frames, timing);
    if (!animation) return;
    photoAnimations.add(animation);
    const release = () => photoAnimations.delete(animation);
    animation.addEventListener("finish", release, { once: true });
    animation.addEventListener("cancel", release, { once: true });
    return animation;
  }

  function stopPhotoMotion() {
    motionRevision++;
    for (const animation of photoAnimations) animation.cancel();
    photoAnimations.clear();
    if (!viewer?.shutter) return;
    viewer.shutter.remove();
    viewer.shutter = null;
  }

  function startShutter(image, bounds) {
    if (!bounds || !fullMotion() || !viewer.stage.animate) return;
    const frame = document.createElement("img");
    frame.className = "photo-shutter-source";
    frame.src = image.currentSrc || image.src;
    frame.alt = "";
    frame.setAttribute("aria-hidden", "true");
    Object.assign(frame.style, {
      left: bounds.left + "px", top: bounds.top + "px", width: bounds.width + "px", height: bounds.height + "px",
    });
    viewer.shutter = frame;
    viewer.dialog.classList.add("has-photo-shutter");
    viewer.dialog.append(frame);
    animatePhoto(frame, [
      { clipPath: "circle(74% at 50% 50%)", opacity: 1 },
      { clipPath: "circle(0% at 50% 50%)", opacity: .95 },
    ], { duration: 135, easing: "cubic-bezier(.48,0,.73,1)", fill: "both" });
    const stageAnimation = animatePhoto(viewer.stage, [
      { clipPath: "circle(0% at 50% 50%)" },
      { clipPath: "circle(77% at 50% 50%)" },
    ], { delay: 105, duration: 340, easing: "cubic-bezier(.18,.76,.15,1)", fill: "backwards" });
    stageAnimation.addEventListener("finish", () => {
      if (viewer.shutter !== frame) return;
      frame.remove();
      viewer.shutter = null;
    }, { once: true });
  }

  function animateIncomingPhoto(direction) {
    if (!fullMotion()) return;
    const image = viewer.image;
    const source = image.src;
    const revision = motionRevision;
    const enter = () => {
      if (revision !== motionRevision || !viewer.dialog.open || source !== image.src || comparing || !fullMotion()) return;
      animatePhoto(image, [
        { opacity: .72, transform: `perspective(750px) translateX(${direction * 12}%) translateZ(-70px) rotateY(${direction * -20}deg)` },
        { opacity: 1, transform: "perspective(750px) translateX(0) translateZ(0) rotateY(0)" },
      ], { duration: 345, easing: "cubic-bezier(.17,.84,.28,1)" });
    };
    if (!image.complete && image.decode) image.decode().then(enter, () => {});
    else enter();
  }

  const contactButtons = photos.map(({ image, title }, index) => {
    const button = document.createElement("button");
    const thumbnail = document.createElement("img");
    button.type = "button";
    button.setAttribute("aria-label", "Show photo " + (index + 1) + ": " + title);
    button.setAttribute("aria-controls", track.id);
    thumbnail.alt = "";
    thumbnail.src = image.dataset?.thumbnail || image.currentSrc || image.src;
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

  function applyView() {
    const grid = view === "grid";
    gallery.dataset.photoView = view;
    previous.hidden = next.hidden = counter.hidden = sheet.hidden = grid;
    if (grid) gallery.removeAttribute("aria-roledescription");
    else gallery.setAttribute("aria-roledescription", "carousel");
    gallery.setAttribute("aria-label", grid ? "ChicagoShots photo grid" : "ChicagoShots photos");
    photos.forEach(({ link }, index) => { link.tabIndex = grid || index === active ? 0 : -1; });
    viewButtons.forEach((button, index) => button.setAttribute("aria-pressed", String((index === 1) === grid)));
  }

  function changeView(layout, button) {
    if (layout === view) return;
    view = layout;
    pending = null;
    applyView();
    if (view === "filmstrip") track.scrollTo({ left: position(active), behavior: "instant" });
    button.focus({ preventScroll: true });
    announcement.textContent = view === "grid" ? `${photos.length} photographs shown. Open any photograph full size.` : `Filmstrip. Photo ${active + 1} of ${photos.length}. ${photos[active].title}`;
  }

  function setBoundaries(back, forward) {
    back.setAttribute("aria-disabled", String(active === 0));
    forward.setAttribute("aria-disabled", String(active === slides.length - 1));
  }

  function select(index) {
    if (active === index) return;
    const direction = Math.sign(index - active);
    stopPhotoMotion();
    viewer?.resetBrowse();
    active = index;
    showOriginal = false;
    comparing = false;
    reveal = 50;
    comparisonUnavailable = false;
    if (viewer) viewer.status.textContent = "";
    photos.forEach(({ link, slide }, i) => {
      const selected = i === active;
      slide.toggleAttribute("data-photo-active", selected);
      const distance = Math.max(-2, Math.min(2, i - active));
      slide.style.setProperty("--photo-card-angle", `${-distance * 13}deg`);
      slide.style.setProperty("--photo-card-z", `${-Math.abs(distance) * 32}px`);
      link.tabIndex = view === "grid" || selected ? 0 : -1;
      if (selected) contactButtons[i].setAttribute("aria-current", "true");
      else contactButtons[i].removeAttribute("aria-current");
    });
    setBoundaries(previous, next);
    counter.textContent = String(active + 1).padStart(2, "0") + " / " + String(slides.length).padStart(2, "0");
    announcement.textContent = "Photo " + (active + 1) + " of " + slides.length + ". " + photos[active].title;
    if (viewer?.dialog.open) {
      showPhoto();
      animateIncomingPhoto(direction);
    }
  }

  function go(index, focusPhoto = false) {
    if (index < 0 || index >= slides.length) return;
    const left = view === "filmstrip" ? position(index) : 0;
    pending = view === "filmstrip" && Math.abs(left - track.scrollLeft) > 2 ? index : null;
    select(index);
    if (view === "filmstrip") track.scrollTo({ left, behavior: fullMotion() ? "smooth" : "instant" });
    if (focusPhoto) photos[index].link.focus({ preventScroll: true });
  }

  function syncScroll() {
    if (view === "grid") return;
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

  function setImage(image, source, alt, width, height) {
    image.alt = alt;
    for (const [dimension, value] of [["width", width], ["height", height]]) {
      if (Number.isFinite(Number(value)) && Number(value) > 0) image.setAttribute(dimension, String(Math.round(Number(value))));
      else image.removeAttribute(dimension);
    }
    if (image.getAttribute("src") !== source) image.src = source;
  }

  function setReveal(value) {
    reveal = Math.min(100, Math.max(0, Number(value) || 0));
    viewer.stage.style.setProperty("--photo-reveal", reveal + "%");
    viewer.range.value = String(reveal);
    const amount = Math.round(reveal);
    viewer.range.setAttribute("aria-valuetext", `${amount}% before edit, ${100 - amount}% edited photo`);
    viewer.amount.textContent = amount + "%";
    viewer.labels.children[0].hidden = reveal === 0;
    viewer.labels.children[1].hidden = reveal === 100;
    viewer.compare.setAttribute("aria-pressed", String(showOriginal));
    viewer.compare.textContent = showOriginal ? "Show edited photo" : "Show original";
    viewer.editLabel.hidden = !photos[active].link.dataset.photoOriginal?.trim() || showOriginal || (comparing && reveal === 100);
  }

  function showPhoto() {
    const photo = photos[active];
    const original = photo.link.dataset.photoOriginal?.trim();
    const aligned = photo.link.dataset.photoComparison?.trim();
    if (!original) showOriginal = false;
    if (!aligned || comparisonUnavailable) comparing = false;
    const originalAlt = photo.link.dataset.photoOriginalAlt || "Original photograph: " + photo.title;
    const originalWidth = photo.link.dataset.photoOriginalWidth;
    const originalHeight = photo.link.dataset.photoOriginalHeight;
    viewer.title.textContent = photo.title;
    setImage(viewer.image, showOriginal ? original : photo.link.href,
      showOriginal ? originalAlt : photo.image.alt,
      showOriginal ? originalWidth : photo.image.getAttribute("width"),
      showOriginal ? originalHeight : photo.image.getAttribute("height"));
    if (comparing) setImage(viewer.originalImage, aligned, photo.link.dataset.photoComparisonAlt || "Before editing: " + photo.title,
      photo.image.getAttribute("width"), photo.image.getAttribute("height"));
    viewer.originalImage.hidden = viewer.labels.hidden = viewer.divider.hidden = !comparing;
    viewer.stage.classList.toggle("is-comparing", comparing);
    viewer.viewLabel.hidden = comparing;
    viewer.viewLabel.textContent = original ? (showOriginal ? "Original" : "Edited photo") : "Photograph";
    viewer.compare.hidden = viewer.compare.disabled = !original;
    viewer.compareMode.hidden = !aligned;
    viewer.compareMode.disabled = !aligned || comparisonUnavailable;
    viewer.compareMode.setAttribute("aria-pressed", String(comparing));
    viewer.compareMode.textContent = comparisonUnavailable ? "Comparison unavailable" : comparing ? "Close comparison" : "Compare";
    viewer.revealControls.hidden = viewer.range.disabled = !comparing;
    setReveal(reveal);
    if ((!original && document.activeElement === viewer.compare)
      || ((!aligned || comparisonUnavailable) && document.activeElement === viewer.compareMode)
      || (!comparing && document.activeElement === viewer.range)) viewer.title.focus({ preventScroll: true });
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
      <div class="photo-lightbox-stage">
        <img class="photo-lightbox-image" alt="" draggable="false">
        <img class="photo-lightbox-original" alt="" draggable="false" hidden>
        <span class="photo-view-label" aria-hidden="true"></span>
        <div class="photo-reveal-labels" aria-hidden="true" hidden><span>Before edit</span><span>Edited photo</span></div>
        <div class="photo-reveal-divider" aria-hidden="true" hidden><span></span></div>
      </div>
      <div class="photo-reveal-controls" hidden>
        <label class="photo-reveal-label">Before edit <output class="photo-reveal-amount">50%</output></label>
        <input class="photo-reveal-range" type="range" min="0" max="100" step="1" value="50" aria-label="Before edit reveal amount">
        <p>Drag to compare the same framing before and after editing. Show original opens the full photograph.</p>
      </div>
      <div class="photo-lightbox-comparison">
        <p class="photo-lightbox-edit-label" hidden>Edited photo</p>
        <div class="photo-comparison-actions">
          <button class="button button-quiet photo-lightbox-compare" type="button" aria-pressed="false" hidden>Show original</button>
          <button class="button button-quiet photo-lightbox-reveal" type="button" aria-pressed="false" hidden>Compare</button>
        </div>
      </div>
      <p class="photo-comparison-status" role="status"></p>
      <div class="photo-lightbox-controls" role="group" aria-label="Browse full-size photos">
        <button type="button" aria-label="Previous photo" data-photo-back>←</button>
        <span aria-live="polite"></span>
        <button type="button" aria-label="Next photo" data-photo-forward>→</button>
      </div>`;
    const title = dialog.querySelector("h3");
    const image = dialog.querySelector(".photo-lightbox-image");
    const originalImage = dialog.querySelector(".photo-lightbox-original");
    const stage = dialog.querySelector(".photo-lightbox-stage");
    const neighbor = document.createElement("img");
    neighbor.className = "photo-lightbox-neighbor";
    neighbor.alt = "";
    neighbor.hidden = true;
    neighbor.draggable = false;
    neighbor.setAttribute("aria-hidden", "true");
    stage.prepend(neighbor);
    const viewLabel = dialog.querySelector(".photo-view-label");
    const labels = dialog.querySelector(".photo-reveal-labels");
    const divider = dialog.querySelector(".photo-reveal-divider");
    const revealControls = dialog.querySelector(".photo-reveal-controls");
    const range = dialog.querySelector(".photo-reveal-range");
    const amount = dialog.querySelector(".photo-reveal-amount");
    const status = dialog.querySelector(".photo-comparison-status");
    const count = dialog.querySelector("[aria-live]");
    const close = dialog.querySelector(".photo-lightbox-close");
    const back = dialog.querySelector("[data-photo-back]");
    const forward = dialog.querySelector("[data-photo-forward]");
    const compare = dialog.querySelector(".photo-lightbox-compare");
    const compareMode = dialog.querySelector(".photo-lightbox-reveal");
    const editLabel = dialog.querySelector(".photo-lightbox-edit-label");
    title.id = titleId;
    title.tabIndex = -1;
    image.id = track.id + "-lightbox-image";
    stage.id = track.id + "-comparison-stage";
    range.id = track.id + "-comparison-range";
    dialog.querySelector(".photo-reveal-label").htmlFor = range.id;
    compare.setAttribute("aria-controls", image.id);
    compareMode.setAttribute("aria-controls", stage.id);
    range.setAttribute("aria-controls", stage.id);
    close.addEventListener("click", () => dialog.close());
    back.addEventListener("click", () => go(active - 1));
    forward.addEventListener("click", () => go(active + 1));
    compare.addEventListener("click", () => {
      if (!photos[active].link.dataset.photoOriginal?.trim()) return;
      comparing = false;
      showOriginal = !showOriginal;
      showPhoto();
    });
    compareMode.addEventListener("click", () => {
      if (!photos[active].link.dataset.photoComparison?.trim() || comparisonUnavailable) return;
      comparing = !comparing;
      showOriginal = false;
      showPhoto();
      if (comparing) range.focus({ preventScroll: true });
    });
    range.addEventListener("input", () => { if (comparing) setReveal(range.value); });
    let drag;

    function resetBrowse() {
      if (drag?.mode === "browse") drag = null;
      stage.classList.remove("is-photo-browsing");
      stage.style.setProperty("--photo-slide-x", "0px");
      stage.style.setProperty("--photo-slide-angle", "0deg");
      stage.style.setProperty("--photo-slide-scale", "1");
      neighbor.hidden = true;
      neighbor.removeAttribute("src");
    }

    function browseAt(dx, width) {
      if (!fullMotion()) return;
      const direction = Math.sign(dx);
      const adjacent = photos[active - direction];
      const distance = adjacent ? Math.min(width * .8, Math.abs(dx)) : Math.abs(dx) / (1 + Math.abs(dx) / 65);
      stage.classList.add("is-photo-browsing");
      stage.style.setProperty("--photo-slide-x", `${direction * distance}px`);
      stage.style.setProperty("--photo-slide-angle", `${direction * Math.min(16, distance / 8)}deg`);
      stage.style.setProperty("--photo-slide-scale", adjacent ? "1" : String(1 + Math.min(.075, distance / 800)));
      neighbor.hidden = !adjacent;
      if (adjacent) {
        const source = adjacent.image.currentSrc || adjacent.image.src;
        if (neighbor.getAttribute("src") !== source) neighbor.src = source;
        stage.style.setProperty("--photo-neighbor-x", `${-direction * (width * .18 - Math.min(width * .12, distance / 3))}px`);
        stage.style.setProperty("--photo-neighbor-angle", `${direction * 23}deg`);
      }
    }

    function revealAt(event) {
      const bounds = stage.getBoundingClientRect();
      if (bounds.width > 0) setReveal((event.clientX - bounds.left) / bounds.width * 100);
    }
    stage.addEventListener("pointerdown", (event) => {
      if (event.isPrimary === false || event.button > 0) return;
      const mode = comparing ? "compare" : "browse";
      drag = {
        id: event.pointerId, x: event.clientX, y: event.clientY, photo: active, mode,
        axis: mode === "compare" && event.pointerType !== "touch" ? "x" : "",
        width: stage.clientWidth,
      };
      if (drag.axis === "x") {
        stage.setPointerCapture?.(event.pointerId);
        stage.classList.add("is-revealing");
        revealAt(event);
        event.preventDefault();
      }
    });
    stage.addEventListener("pointermove", (event) => {
      if (!drag || drag.id !== event.pointerId || drag.photo !== active || (drag.mode === "compare") !== comparing) return;
      const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
      if (!drag.axis && Math.max(Math.abs(dx), Math.abs(dy)) >= 8) {
        drag.axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
        if (drag.axis === "x") {
          stage.setPointerCapture?.(event.pointerId);
          if (drag.mode === "compare") stage.classList.add("is-revealing");
          else stopPhotoMotion();
        }
      }
      if (drag.axis !== "x") return;
      if (drag.mode === "compare") revealAt(event);
      else browseAt(dx, drag.width);
      event.preventDefault();
    });
    function endDrag(event) {
      // Touch begins with implicit capture on the image. Its loss bubbles while
      // the stage takes over capture, so only a loss from the stage ends a drag.
      if (event.type === "lostpointercapture" && event.target !== stage) return;
      if (!drag || drag.id !== event.pointerId) return;
      const gesture = drag;
      drag = null;
      if (gesture.mode === "compare" && comparing && gesture.photo === active && event.type === "pointerup" && gesture.axis !== "y") revealAt(event);
      stage.classList.remove("is-revealing");
      if (stage.hasPointerCapture?.(event.pointerId)) stage.releasePointerCapture(event.pointerId);
      if (gesture.mode !== "browse") return;
      resetBrowse();
      if (gesture.photo === active && event.type === "pointerup" && gesture.axis === "x") {
        const distance = event.clientX - gesture.x;
        if (Math.abs(distance) >= Math.min(104, Math.max(44, gesture.width * .13))) go(active - Math.sign(distance));
      }
    }
    for (const event of ["pointerup", "pointercancel", "lostpointercapture"]) stage.addEventListener(event, endDrag);
    stage.addEventListener("dragstart", (event) => { if (comparing) event.preventDefault(); });
    function comparisonFailed(failedImage) {
      const aligned = photos[active].link.dataset.photoComparison?.trim();
      if (!aligned || failedImage.getAttribute("src") !== aligned) return;
      comparisonUnavailable = true;
      comparing = false;
      showPhoto();
      status.textContent = "The comparison couldn’t load. You can still view the edited photo and the full original.";
    }
    originalImage.addEventListener("error", () => comparisonFailed(originalImage));
    image.addEventListener("error", () => {
      if (showOriginal) {
        showOriginal = false;
        showPhoto();
        status.textContent = "The original couldn’t load. The edited photo is still available; use Show original to try again.";
      } else status.textContent = "This image couldn’t load. Close it and open the photograph again to retry.";
    });
    for (const candidate of [image, originalImage]) candidate.addEventListener("load", () => {
      const aligned = photos[active].link.dataset.photoComparison?.trim();
      if (comparisonUnavailable && aligned && candidate.getAttribute("src") === aligned) {
        comparisonUnavailable = false;
        status.textContent = "";
        showPhoto();
      }
    });
    dialog.addEventListener("click", (event) => {
      if (event.target !== dialog) return;
      const bounds = dialog.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right
        || event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
    });
    dialog.addEventListener("close", () => {
      stopPhotoMotion();
      resetBrowse();
      dialog.classList.remove("has-photo-shutter");
      openPhotoViewers.delete(dialog);
      if (!openPhotoViewers.size) document.body.classList.remove("photo-viewer-open");
      image.removeAttribute("src");
      originalImage.removeAttribute("src");
      drag = null;
      stage.classList.remove("is-revealing");
      status.textContent = "";
      photos[active].link.focus({ preventScroll: true });
      if (view === "grid") photos[active].link.scrollIntoView({ block: "nearest", inline: "nearest", behavior: reducedMotion.matches ? "instant" : "smooth" });
    });
    gallery.append(dialog);
    return { dialog, title, image, originalImage, stage, viewLabel, labels, divider, range, revealControls,
      amount, status, count, back, forward, compare, compareMode, editLabel, resetBrowse };
  }

  if (typeof HTMLDialogElement !== "undefined" && HTMLDialogElement.prototype.showModal) {
    photos.forEach(({ link, image }, index) => {
      link.setAttribute("aria-haspopup", "dialog");
      link.addEventListener("click", (event) => {
        if (event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        event.preventDefault();
        const bounds = fullMotion() && image.naturalWidth > 0 ? image.getBoundingClientRect() : null;
        viewer ??= createViewer();
        if (viewer.dialog.open) return;
        stopPhotoMotion();
        go(index);
        showPhoto();
        viewer.dialog.showModal();
        openPhotoViewers.add(viewer.dialog);
        document.body.classList.add("photo-viewer-open");
        startShutter(image, bounds);
      });
    });
  }

  previous.addEventListener("click", () => go(active - 1));
  next.addEventListener("click", () => go(active + 1));

  gallery.addEventListener("keydown", (event) => {
    if (event.target === viewer?.range) return;
    if (view === "grid" && !viewer?.dialog.open) return;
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

  function cancelViewingMotion() {
    stopPhotoMotion();
    viewer?.resetBrowse();
  }

  function syncMotion() {
    const motion = fullMotion();
    gallery.classList.toggle("has-photo-depth", motion);
    if (!motion) cancelViewingMotion();
  }

  window.addEventListener?.("chicagoshots:effectschange", syncMotion);
  window.addEventListener?.("resize", cancelViewingMotion, { passive: true });
  reducedMotion.addEventListener?.("change", syncMotion);
  document.addEventListener?.("visibilitychange", syncMotion);

  gallery.classList.add("is-enhanced");
  gallery.setAttribute("role", "group");
  gallery.setAttribute("aria-roledescription", "carousel");
  gallery.setAttribute("aria-label", "ChicagoShots photos");
  track.after(sheet);
  select(0);
  applyView();
  syncMotion();
  navigation.hidden = false;
  new ResizeObserver(() => {
    if (view === "grid") return;
    pending = null;
    track.scrollTo({ left: position(active), behavior: "instant" });
  }).observe(track);
}
