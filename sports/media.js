const players = [...document.querySelectorAll(".sports-film video, [data-sports-reel-video]")];
function pauseOtherPlayers(activePlayer) {
  for (const player of players) if (player !== activePlayer) player.pause();
}
const films = [...document.querySelectorAll(".sports-film")];
const filmMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
function setTheater(film, expanded) {
  film.classList.toggle("is-theater", expanded);
  const toggle = film.querySelector("[data-film-theater]");
  toggle.setAttribute("aria-pressed", String(expanded));
  toggle.textContent = expanded ? "Exit theater view" : "Theater view";
}
for (const player of players) {
  player.addEventListener("play", () => pauseOtherPlayers(player));
  const film = player.closest(".sports-film");
  if (film) {
    const start = film.querySelector("[data-film-start]");
    const theater = film.querySelector("[data-film-theater]");
    const retry = film.querySelector("[data-film-retry]");
    const status = film.querySelector("[data-film-status]");
    const media = film.querySelector(".sports-film-media");
    const source = player.querySelector("source");
    const direct = film.querySelector("[data-film-source]");
    let failed = false;
    let requested = false;
    let retryTime = null;

    function setStatus(message, error = false) {
      if (status.textContent !== message) status.textContent = message;
      status.classList.toggle("is-error", error);
      retry.hidden = !error;
    }
    function setState(state) {
      film.dataset.playbackState = state;
      media.setAttribute("aria-busy", String(state === "loading"));
    }
    function enableControls() {
      player.controls = true;
      start.hidden = true;
    }
    function showError() {
      failed = true;
      requested = false;
      enableControls();
      film.classList.remove("is-playing");
      setState("error");
      setStatus("This film couldn’t load. Retry it, or open the video directly.", true);
    }
    async function playFilm(reload = false) {
      failed = false;
      requested = true;
      enableControls();
      setState("loading");
      setStatus("Loading film…");
      player.focus({ preventScroll: true });
      if (reload) {
        // A failed retry may reset currentTime before metadata returns.
        if (retryTime === null) retryTime = Number.isFinite(player.currentTime) ? player.currentTime : null;
        player.load();
      }
      try {
        await player.play();
      } catch (error) {
        if (error.name === "AbortError") return;
        if (error.name === "NotAllowedError") {
          requested = false;
          setState("paused");
          setStatus("Press Play in the video controls to start this film.");
        } else showError();
      }
    }
    // Keep the outside fallback in sync when a film's source is replaced.
    if (source?.src) direct.href = source.src;
    player.controls = false;
    start.hidden = false;
    theater.hidden = false;
    setState("idle");
    start.addEventListener("click", () => void playFilm());
    retry.addEventListener("click", () => void playFilm(true));
    theater.addEventListener("click", () => {
      const expanded = !film.classList.contains("is-theater");
      if (expanded) for (const other of films) if (other !== film) setTheater(other, false);
      // Only layout changes: retain this exact video element, source and playhead.
      setTheater(film, expanded);
      film.scrollIntoView({ block: "start", behavior: filmMotion.matches ? "instant" : "smooth" });
    });
    film.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || event.defaultPrevented || document.fullscreenElement || !film.classList.contains("is-theater")) return;
      setTheater(film, false);
      theater.focus({ preventScroll: true });
      film.scrollIntoView({ block: "start", behavior: filmMotion.matches ? "instant" : "smooth" });
    });
    player.addEventListener("loadstart", () => {
      failed = false;
      if (requested) {
        setState("loading");
        setStatus("Loading film…");
      }
    });
    player.addEventListener("loadedmetadata", () => {
      if (retryTime !== null) {
        if (retryTime > 0) {
          try { player.currentTime = Math.min(retryTime, Number.isFinite(player.duration) ? player.duration : retryTime); } catch {}
        }
        retryTime = null;
      }
    });
    player.addEventListener("play", () => {
      enableControls();
      failed = false;
      requested = true;
    });
    player.addEventListener("playing", () => {
      failed = false;
      film.classList.add("is-playing");
      setState("playing");
      setStatus("");
    });
    player.addEventListener("waiting", () => {
      if (failed || player.paused) return;
      setState("loading");
      setStatus("Buffering film…");
    });
    player.addEventListener("stalled", () => {
      if (failed || (!requested && player.paused) || player.readyState >= 3) return;
      setState("loading");
      setStatus("Loading is taking longer. You can also open the video directly.");
    });
    player.addEventListener("canplay", () => {
      if (!failed && !player.paused) {
        setState("playing");
        setStatus("");
      }
    });
    player.addEventListener("pause", () => {
      film.classList.remove("is-playing");
      requested = false;
      if (!failed) {
        setState(player.ended ? "ended" : "paused");
        setStatus("");
      }
    });
    player.addEventListener("ended", () => {
      film.classList.remove("is-playing");
      requested = false;
      setState("ended");
      setStatus("");
    });
    player.addEventListener("error", showError);
    source?.addEventListener("error", showError);
  }
}

function enhanceReelCarousel(carousel, onSelect, onPlay) {
  if (!carousel) return null;
  const track = carousel.querySelector("[data-reel-track]");
  const cards = [...track.querySelectorAll("[data-reel-card]")];
  const links = cards.map((card) => card.querySelector("[data-reel-id]"));
  const count = links.length;
  if (count < 2) return null;
  const navigation = carousel.querySelector("[data-reel-navigation]");
  const playButton = navigation.querySelector("[data-reel-play]");
  const counter = carousel.querySelector("[data-reel-count]");
  const announcement = carousel.querySelector("[data-reel-announcement]");
  const ambient = [...carousel.querySelectorAll("[data-reel-ambient]")];
  const indexRail = carousel.querySelector("[data-reel-index]");
  const titles = links.map((link) => link.querySelector("strong").textContent);
  const posters = links.map((link) => link.querySelector("img").src);
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const markers = titles.map((title, index) => {
    const button = document.createElement("button");
    const image = document.createElement("img");
    button.type = "button";
    button.setAttribute("aria-label", `Select ${title}`);
    image.alt = "";
    image.loading = "lazy";
    image.src = posters[index];
    button.append(image);
    button.addEventListener("click", () => select(index));
    return button;
  });
  indexRail.append(...markers);
  let active = -1;
  let ambientLayer = 0;
  let pointer;
  let suppressClickUntil = 0;

  function select(index) {
    const selected = (index + count) % count;
    if (selected === active) return;
    const trackHadFocus = track.contains(document.activeElement);
    const indexHadFocus = indexRail.contains(document.activeElement);
    const half = Math.floor(count / 2);
    active = selected;
    cards.forEach((card, i) => {
      const offset = ((i - active + count + half) % count) - half;
      card.dataset.reelOffset = String(offset);
      card.setAttribute("aria-hidden", String(Math.abs(offset) > 1));
      links[i].tabIndex = i === active ? 0 : -1;
      markers[i].tabIndex = i === active ? 0 : -1;
      markers[i].setAttribute("aria-pressed", String(i === active));
      if (i === active) links[i].setAttribute("aria-current", "true");
      else links[i].removeAttribute("aria-current");
    });
    counter.textContent = `${active + 1} / ${count}`;
    announcement.textContent = `Reel ${active + 1} of ${count}. ${titles[active]}`;
    playButton.setAttribute("aria-label", `Play ${titles[active]}`);
    ambient[ambientLayer].classList.remove("is-current");
    ambientLayer = 1 - ambientLayer;
    ambient[ambientLayer].style.backgroundImage = `url("${posters[active]}")`;
    ambient[ambientLayer].classList.add("is-current");

    const selectedMarker = markers[active];
    const from = selectedMarker.offsetLeft;
    const to = from + selectedMarker.offsetWidth;
    const currentScroll = indexRail.scrollLeft;
    const visibleTo = currentScroll + indexRail.clientWidth;
    if (from < currentScroll || to > visibleTo) {
      indexRail.scrollTo({ left: from - (indexRail.clientWidth - selectedMarker.offsetWidth) / 2, behavior: reducedMotion.matches ? "instant" : "smooth" });
    }
    if (trackHadFocus) links[active].focus({ preventScroll: true });
    if (indexHadFocus) selectedMarker.focus({ preventScroll: true });
    onSelect(links[active]);
  }

  navigation.querySelector("[data-reel-prev]").addEventListener("click", () => select(active - 1));
  navigation.querySelector("[data-reel-next]").addEventListener("click", () => select(active + 1));
  playButton.addEventListener("click", () => onPlay(links[active], playButton));
  carousel.addEventListener("keydown", (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const destination = { ArrowLeft: active - 1, ArrowRight: active + 1, Home: 0, End: count - 1 };
    if (!Object.hasOwn(destination, event.key)) return;
    event.preventDefault();
    select(destination[event.key]);
  });

  track.addEventListener("dragstart", (event) => event.preventDefault());
  track.addEventListener("pointerdown", (event) => {
    if (!event.isPrimary || event.button !== 0) return;
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, axis: "" };
  });
  track.addEventListener("pointermove", (event) => {
    if (pointer?.id !== event.pointerId) return;
    const deltaX = event.clientX - pointer.x;
    const deltaY = event.clientY - pointer.y;
    if (!pointer.axis && Math.max(Math.abs(deltaX), Math.abs(deltaY)) >= 9) {
      pointer.axis = Math.abs(deltaX) > Math.abs(deltaY) ? "x" : "y";
      if (pointer.axis === "x") {
        track.setPointerCapture(event.pointerId);
        track.classList.add("is-dragging");
      }
    }
    if (pointer.axis === "x") {
      const progress = reducedMotion.matches ? 0 : Math.min(1, Math.abs(deltaX) / (track.clientWidth * .31));
      track.style.setProperty("--reel-drag", `${Math.max(-110, Math.min(110, deltaX * .72))}px`);
      track.style.setProperty("--reel-drag-left", deltaX > 0 ? progress : 0);
      track.style.setProperty("--reel-drag-right", deltaX < 0 ? progress : 0);
    }
  });

  function finishGesture(event) {
    if (pointer?.id !== event.pointerId) return;
    const horizontal = pointer.axis === "x";
    const delta = event.clientX - pointer.x;
    pointer = null;
    track.classList.remove("is-dragging");
    track.style.removeProperty("--reel-drag");
    track.style.removeProperty("--reel-drag-left");
    track.style.removeProperty("--reel-drag-right");
    if (horizontal && event.type === "pointerup") {
      suppressClickUntil = performance.now() + 230;
      if (Math.abs(delta) >= Math.min(62, track.clientWidth * .12)) select(active + Math.sign(-delta));
    }
  }
  track.addEventListener("pointerup", finishGesture);
  track.addEventListener("pointercancel", finishGesture);
  track.addEventListener("lostpointercapture", (event) => {
    if (event.target === track) finishGesture(event);
  });
  track.addEventListener("click", (event) => {
    if (event.detail && performance.now() < suppressClickUntil) {
      event.preventDefault();
      event.stopPropagation();
    }
  }, true);

  carousel.classList.add("is-enhanced");
  carousel.setAttribute("role", "group");
  carousel.setAttribute("aria-roledescription", "carousel");
  carousel.setAttribute("aria-label", "Featured reel covers");
  navigation.hidden = false;
  indexRail.hidden = false;
  select(0);
  return {
    center(link) {
      const index = links.indexOf(link);
      if (index < 0 || index === active) return false;
      select(index);
      return true;
    },
  };
}

const reelPlayer = document.querySelector("[data-sports-reel-player]");
if (reelPlayer) {
  const reel = reelPlayer.querySelector("[data-sports-reel-video]");
  const reelTitle = reelPlayer.querySelector("[data-sports-reel-title]");
  const status = reelPlayer.querySelector("[data-sports-reel-status]");
  const stop = reelPlayer.querySelector("[data-sports-reel-stop]");
  let openLink;
  let opener;

  function closeReel(restoreFocus) {
    reel.pause();
    reel.removeAttribute("src");
    reel.load();
    reelPlayer.hidden = true;
    openLink?.setAttribute("aria-expanded", "false");
    opener?.setAttribute("aria-expanded", "false");
    if (restoreFocus) opener?.focus();
    openLink = null;
    opener = null;
  }

  function openReel(link, trigger = link) {
    openLink?.setAttribute("aria-expanded", "false");
    opener?.setAttribute("aria-expanded", "false");
    openLink = link;
    opener = trigger;
    openLink.setAttribute("aria-expanded", "true");
    opener.setAttribute("aria-expanded", "true");
    reelTitle.textContent = link.querySelector("strong").textContent;
    status.textContent = "";
    pauseOtherPlayers(reel);
    reelPlayer.hidden = false;
    if (reel.error || reel.src !== link.href) reel.src = link.href;
    void reel.play().catch(() => {});
    reelTitle.focus({ preventScroll: true });
    reelPlayer.scrollIntoView({ block: "start" });
  }

  const carousel = enhanceReelCarousel(document.querySelector("[data-reel-carousel]"), (selected) => {
    if (openLink && openLink !== selected) closeReel(false);
  }, openReel);

  for (const link of document.querySelectorAll("[data-reel-id]")) {
    link.setAttribute("aria-controls", reelPlayer.id);
    link.setAttribute("aria-expanded", "false");
    link.addEventListener("click", (event) => {
      if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      if (carousel?.center(link)) return;
      openReel(link);
    });
  }

  reel.addEventListener("error", () => {
    if (!reelPlayer.hidden) status.textContent = "The reel couldn't play. Select it again to retry.";
  });
  stop.addEventListener("click", () => closeReel(true));
  reelPlayer.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !event.defaultPrevented) stop.click();
  });
}
