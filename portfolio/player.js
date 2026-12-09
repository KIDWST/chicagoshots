(() => {
  const dialog = document.querySelector('dialog');
  if (typeof dialog?.showModal !== 'function') return;
  const player = dialog.querySelector('video');
  const title = dialog.querySelector('#film-title');
  const error = dialog.querySelector('.playback-error');
  const directLink = error.querySelector('a');

  for (const link of document.querySelectorAll('a[data-film]')) {
    link.addEventListener('click', event => {
      if (event.defaultPrevented || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      title.textContent = link.dataset.title;
      directLink.href = link.href;
      error.hidden = true;
      const image = link.querySelector('img') || link.closest('.feature')?.querySelector('.film-still img');
      player.poster = image?.currentSrc || image?.src || '';
      dialog.showModal();
      event.preventDefault();
      player.src = link.href;
      player.play().catch(() => { /* The native controls remain available for manual playback. */ });
    });
  }
  player.addEventListener('error', () => {
    if (dialog.open && player.error) error.hidden = false;
  });
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    player.pause();
    player.removeAttribute('src');
    player.removeAttribute('poster');
    player.load();
  });
})();
