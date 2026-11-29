const players = [...document.querySelectorAll(".sports-film video, [data-sports-reel-video]")];
function pauseOtherPlayers(activePlayer) {
  for (const player of players) if (player !== activePlayer) player.pause();
}
for (const player of players) {
  player.addEventListener("play", () => pauseOtherPlayers(player));
}

const reelPlayer = document.querySelector("[data-sports-reel-player]");
if (reelPlayer) {
  const reel = reelPlayer.querySelector("[data-sports-reel-video]");
  const reelTitle = reelPlayer.querySelector("[data-sports-reel-title]");
  const status = reelPlayer.querySelector("[data-sports-reel-status]");
  const stop = reelPlayer.querySelector("[data-sports-reel-stop]");
  let opener;

  for (const link of document.querySelectorAll("[data-reel-id]")) {
    link.setAttribute("aria-controls", reelPlayer.id);
    link.setAttribute("aria-expanded", "false");
    link.addEventListener("click", (event) => {
      if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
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
  stop.addEventListener("click", () => {
    reel.pause();
    reel.removeAttribute("src");
    reel.load();
    reelPlayer.hidden = true;
    opener?.setAttribute("aria-expanded", "false");
    opener?.focus();
    opener = null;
  });
  reelPlayer.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !event.defaultPrevented) stop.click();
  });
}
