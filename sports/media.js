const players = [...document.querySelectorAll(".sports-film video, [data-sports-reel-video]")];
function pauseOtherPlayers(activePlayer) {
  for (const player of players) if (player !== activePlayer) player.pause();
}
for (const player of players) {
  player.addEventListener("play", () => pauseOtherPlayers(player));
}

function enhanceReelCarousel(carousel, onSelect) {
  if (!carousel) return null;
  const track = carousel.querySelector("[data-reel-track]");
  const cards = [...track.querySelectorAll("[data-reel-card]")];
  const links = cards.map((card) => card.querySelector("[data-reel-id]"));
  const count = links.length;
  if (count < 2) return null;
  const navigation = carousel.querySelector("[data-reel-navigation]");
  const counter = carousel.querySelector("[data-reel-count]");
  const announcement = carousel.querySelector("[data-reel-announcement]");
  let active = -1;
  let pointer;
  let suppressClickUntil = 0;

  function select(index) {
    const selected = (index + count) % count;
    if (selected === active) return;
    const trackHadFocus = track.contains(document.activeElement);
    const half = Math.floor(count / 2);
    active = selected;
    cards.forEach((card, i) => {
      const offset = ((i - active + count + half) % count) - half;
      card.dataset.reelOffset = String(offset);
      card.setAttribute("aria-hidden", String(Math.abs(offset) > 1));
      links[i].tabIndex = i === active ? 0 : -1;
      if (i === active) links[i].setAttribute("aria-current", "true");
      else links[i].removeAttribute("aria-current");
    });
    counter.textContent = `${active + 1} / ${count}`;
    announcement.textContent = `Reel ${active + 1} of ${count}. ${links[active].querySelector("strong").textContent}`;
    if (trackHadFocus) links[active].focus({ preventScroll: true });
    onSelect(links[active]);
  }

  navigation.querySelector("[data-reel-prev]").addEventListener("click", () => select(active - 1));
  navigation.querySelector("[data-reel-next]").addEventListener("click", () => select(active + 1));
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
      track.style.setProperty("--reel-drag", `${Math.max(-85, Math.min(85, deltaX * .65))}px`);
    }
  });

  function finishGesture(event) {
    if (pointer?.id !== event.pointerId) return;
    const horizontal = pointer.axis === "x";
    const delta = event.clientX - pointer.x;
    pointer = null;
    track.classList.remove("is-dragging");
    track.style.removeProperty("--reel-drag");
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
  select(0);
  navigation.hidden = false;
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
  let opener;

  function closeReel(restoreFocus) {
    reel.pause();
    reel.removeAttribute("src");
    reel.load();
    reelPlayer.hidden = true;
    opener?.setAttribute("aria-expanded", "false");
    if (restoreFocus) opener?.focus();
    opener = null;
  }

  const carousel = enhanceReelCarousel(document.querySelector("[data-reel-carousel]"), (selected) => {
    if (opener && opener !== selected) closeReel(false);
  });

  for (const link of document.querySelectorAll("[data-reel-id]")) {
    link.setAttribute("aria-controls", reelPlayer.id);
    link.setAttribute("aria-expanded", "false");
    link.addEventListener("click", (event) => {
      if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      if (carousel?.center(link)) return;
      opener?.setAttribute("aria-expanded", "false");
      opener = link;
      opener.setAttribute("aria-expanded", "true");
      reelTitle.textContent = link.querySelector("strong").textContent;
      status.textContent = "";
      pauseOtherPlayers(reel);
      reelPlayer.hidden = false;
      if (reel.error || reel.src !== link.href) reel.src = link.href;
      void reel.play().catch(() => {});
      reelTitle.focus({ preventScroll: true });
      reelPlayer.scrollIntoView({ block: "start" });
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
