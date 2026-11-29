const films = [...document.querySelectorAll(".sports-film video")];
for (const film of films) {
  film.addEventListener("play", () => {
    for (const other of films) if (film !== other) other.pause();
  });
}

const reelDialog = document.querySelector("[data-sports-reel-dialog]");
if (typeof reelDialog?.showModal === "function") {
  const frame = reelDialog.querySelector("[data-sports-reel-frame]");
  const reelTitle = reelDialog.querySelector("[data-sports-reel-title]");
  const original = reelDialog.querySelector("[data-sports-reel-original]");
  let opener;

  for (const link of document.querySelectorAll("[data-reel-id]")) {
    link.setAttribute("aria-haspopup", "dialog");
    link.addEventListener("click", (event) => {
      if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || reelDialog.open) return;
      event.preventDefault();
      opener = link;
      const title = link.querySelector("strong").textContent;
      reelTitle.textContent = title;
      original.href = link.href;
      frame.title = title + " on Instagram";
      for (const film of films) film.pause();
      reelDialog.showModal();
      frame.src = new URL("embed/", link.href).href;
    });
  }

  reelDialog.addEventListener("close", () => {
    frame.removeAttribute("src");
    opener?.focus({ preventScroll: true });
    opener = null;
  });
}
