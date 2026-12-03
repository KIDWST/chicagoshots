// Keep the campaign that brought a visitor into the studio through the booking handoff.
(() => {
  const site = 'https://chicagoshots.com';
  const storageKey = 'chicagoshots-entry-v1';
  const privacyEnabled = () => navigator.doNotTrack === '1' || window.doNotTrack === '1' || navigator.globalPrivacyControl === true;
  if (location.origin !== site || privacyEnabled()) return;

  const routes = new Set(['/', '/portfolio/', '/sports/', '/reviews/']);
  const cleanTag = value => typeof value === 'string' && /^[a-z\d][a-z\d_-]{0,79}$/i.test(value) ? value : '';
  function externalOrigin(value) {
    try {
      const url = new URL(value);
      return /^https?:$/.test(url.protocol) && url.origin !== site ? url.origin : '';
    } catch {
      return '';
    }
  }

  const params = new URLSearchParams(location.search);
  const path = location.pathname.replace(/\/index\.html$/, '/');
  const landing = path.endsWith('/') ? path : path + '/';
  if (!routes.has(landing)) return;
  const tags = {
    campaign_tag: cleanTag(params.get('pf_campaign')),
    utm_source: cleanTag(params.get('utm_source')),
    utm_medium: cleanTag(params.get('utm_medium')),
    utm_campaign: cleanTag(params.get('utm_campaign')),
  };
  const entry = { ...tags, landing_url: site + landing, referrer_url: externalOrigin(document.referrer) };
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey) || 'null');
    const savedRoute = saved && [...routes].some(route => site + route === saved.landing_url);
    const sameCampaign = savedRoute && saved.landing_url === entry.landing_url && Object.keys(tags).every(key => saved[key] === tags[key]);
    if (savedRoute && !entry.referrer_url && (sameCampaign || !Object.values(tags).some(Boolean))) {
      for (const key of Object.keys(tags)) entry[key] = cleanTag(saved[key]);
      entry.landing_url = saved.landing_url;
      entry.referrer_url = externalOrigin(saved.referrer_url);
    }
    sessionStorage.setItem(storageKey, JSON.stringify(entry));
  } catch { /* Attribution on the landing page still works when storage is unavailable. */ }
  window.chicagoShotsEntry = () => privacyEnabled() ? {} : { ...entry };
})();
