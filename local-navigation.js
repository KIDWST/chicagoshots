// Browsers need an explicit index file when following a directory link on disk.
(() => {
  if (location.protocol !== 'file:') return;
  const root = new URL('.', document.currentScript.src);
  for (const link of document.querySelectorAll('a[href]')) {
    const href = link.getAttribute('href');
    if (/^(?:[a-z][\w+.-]*:|\/\/)/i.test(href)) continue;
    const path = href.split(/[?#]/, 1)[0];
    if (!path.endsWith('/')) continue;
    const url = path.startsWith('/') ? new URL('.' + href, root) : new URL(href, location.href);
    url.pathname += 'index.html';
    link.href = url.href;
  }
})();
