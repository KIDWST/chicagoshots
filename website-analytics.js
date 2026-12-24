(() => {
  "use strict";
  const live = location.origin === "https://chicagoshots.com";
  const storageKey = "chicagoshots-attribution-v1";
  const visitKey = "chicagoshots-visit";
  const lifetime = 30 * 60 * 1000;
  const sources = ["instagram", "facebook", "tiktok", "youtube", "linkedin", "google", "bing", "email", "direct", "referral", "other"];
  const pages = ["/", "/sports", "/sports/elgin-steelers-playoffs", "/sports/football-coverage", "/sports/basketball-coverage", "/brands", "/events", "/podcasts", "/weddings", "/request"];
  const landingRoutes = new Set([...pages, "/portfolio", "/reviews"]);
  const route = location.pathname.replace(/\/index\.html$/, "/").replace(/\/+$/, "") || "/";
  const landingUrl = location.origin + (route === "/" ? "/" : route + "/");
  const events = ["page_view", "cta_click", "inquiry_start", "inquiry_submit"];
  const requestProjects = new URLSearchParams(location.search).getAll("project");
  const sportsBusinessEntry = route === "/request" && requestProjects.length === 1 && requestProjects[0] === "sports-business";
  const brandBusinessEntry = route === "/request" && requestProjects.length === 1 && requestProjects[0] === "brand";
  const campaignFields = { campaign_tag: "pf_campaign", utm_source: "utm_source", utm_medium: "utm_medium", utm_campaign: "utm_campaign", utm_content: "utm_content" };
  let attribution;

  function privateVisit() {
    return navigator.doNotTrack === "1" || window.doNotTrack === "1" || navigator.globalPrivacyControl === true;
  }
  function token(value) {
    return typeof value === "string" && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/.test(value) ? value : "";
  }
  function sourceFromReferrer(referrer) {
    if (!referrer) return "direct";
    try {
      const url = new URL(referrer);
      if (url.origin === location.origin) return "direct";
      const domains = { instagram: ["instagram.com"], facebook: ["facebook.com", "fb.com"], tiktok: ["tiktok.com"], youtube: ["youtube.com", "youtu.be"], linkedin: ["linkedin.com"], google: ["google.com"], bing: ["bing.com"] };
      return Object.entries(domains).find(([, names]) => names.some(name => url.hostname === name || url.hostname.endsWith(`.${name}`)))?.[0] || "referral";
    } catch { return "other"; }
  }
  function referrerOrigin() {
    try {
      const url = new URL(document.referrer);
      return ["https:", "http:"].includes(url.protocol) && url.origin !== location.origin ? url.origin : "";
    } catch { return ""; }
  }
  function campaignInput() {
    const params = new URLSearchParams(location.search);
    const fields = Object.fromEntries(Object.entries(campaignFields).map(([field, param]) => [field, token(params.get(param))]));
    return { fields, tagged: Object.values(campaignFields).some(param => params.has(param)) };
  }
  function campaignSignature(value) {
    return JSON.stringify(Object.keys(campaignFields).map(field => value[field]));
  }
  function freshAttribution(fields) {
    return {
      version: 1, updated: Date.now(), ...fields,
      source: fields.utm_source ? (sources.includes(fields.utm_source.toLowerCase()) ? fields.utm_source.toLowerCase() : "other") : sourceFromReferrer(document.referrer),
      landing_url: landingUrl,
      referrer_url: referrerOrigin(),
    };
  }
  function savedAttribution() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(storageKey));
      if (!saved || saved.version !== 1 || !Number.isFinite(saved.updated) || saved.updated > Date.now() || Date.now() - saved.updated >= lifetime || !sources.includes(saved.source)) return null;
      if (Object.keys(campaignFields).some(field => typeof saved[field] !== "string" || (saved[field] && token(saved[field]) !== saved[field]))) return null;
      const landing = new URL(saved.landing_url);
      if (landing.origin !== location.origin || landing.search || landing.hash || !landingRoutes.has(landing.pathname.replace(/\/+$/, "") || "/")) return null;
      const referrer = saved.referrer_url ? new URL(saved.referrer_url) : null;
      if (referrer && (!["http:", "https:"].includes(referrer.protocol) || referrer.href !== `${referrer.origin}/`)) return null;
      return { ...Object.fromEntries(Object.keys(campaignFields).map(field => [field, saved[field]])), version: 1, updated: saved.updated, source: saved.source, landing_url: `${landing.origin}${landing.pathname}`, referrer_url: referrer?.origin || "" };
    } catch { return null; }
  }
  function currentAttribution() {
    const incoming = campaignInput();
    let changed = false;
    if (!attribution) {
      const saved = savedAttribution();
      // A reload of the same tagged landing keeps its original external referrer.
      const sameLanding = saved && saved.landing_url === landingUrl && campaignSignature(incoming.fields) === campaignSignature(saved);
      const newTouch = !saved || referrerOrigin() || (incoming.tagged && !sameLanding);
      attribution = newTouch ? freshAttribution(incoming.fields) : saved;
      changed = true;
    } else if (incoming.tagged && campaignSignature(incoming.fields) !== campaignSignature(attribution)) {
      // A deliberate new tagged campaign starts a new attribution touch.
      attribution = freshAttribution(incoming.fields);
      changed = true;
    }
    if (changed) {
      attribution.updated = Date.now();
      try { sessionStorage.setItem(storageKey, JSON.stringify(attribution)); } catch { /* Booking remains usable when storage is blocked. */ }
    }
    return attribution;
  }
  function attributionFields() {
    if (!live || privateVisit() || !landingRoutes.has(route)) return {};
    const current = currentAttribution();
    return Object.fromEntries([...Object.keys(campaignFields), "landing_url", "referrer_url"].map(field => [field, current[field]]));
  }
  function id() {
    return globalThis.crypto?.randomUUID?.();
  }
  function record(event, intent) {
    if (!live || privateVisit() || !pages.includes(route)) return;
    const current = currentAttribution();
    let session;
    try {
      session = sessionStorage.getItem(visitKey);
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(session || "")) {
        session = id();
        if (!session) return;
        sessionStorage.setItem(visitKey, session);
      }
    } catch { return; }
    const eventId = id();
    if (!eventId) return;
    const payload = { id: eventId, session, event, page: route, source: current.source, campaign: current.campaign_tag || current.utm_campaign };
    if (intent === "sports_business" || intent === "brand_business") payload.intent = intent;
    if (event === "page_view" && sportsOpeningLink) payload.sports_opening_available = true;
    void fetch("https://app.phantomforce.online/api/public/chicagoshots/website-events", { method: "POST", credentials: "omit", referrerPolicy: "no-referrer", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload), keepalive: true }).catch(() => {});
  }
  function track(event, intent) {
    const routeIntent = sportsBusinessEntry ? "sports_business"
      : brandBusinessEntry || (route === "/brands" && event === "page_view") ? "brand_business" : undefined;
    if (events.includes(event)) record(event, intent || routeIntent);
  }

  function isBookingLink(href) {
    try {
      const url = new URL(href, `${location.origin}${location.pathname}`);
      return (url.origin === location.origin && ["/", "/request/", "/request/index.html"].includes(url.pathname) && url.hash === "#contact") ||
        (url.protocol === "mailto:" && url.pathname.toLowerCase() === "booking@chicagoshots.com") ||
        (url.protocol === "https:" && url.hostname === "calendar.app.google");
    } catch { return false; }
  }
  function isSportsBusinessLink(href) {
    try {
      const url = new URL(href, `${location.origin}${location.pathname}`);
      const projects = url.searchParams.getAll("project");
      return url.origin === location.origin && ["/request/", "/request/index.html"].includes(url.pathname)
        && projects.length === 1 && projects[0] === "sports-business";
    } catch { return false; }
  }
  function isBrandBusinessLink(href) {
    try {
      const url = new URL(href, `${location.origin}${location.pathname}`);
      const projects = url.searchParams.getAll("project");
      return url.origin === location.origin && ["/request/", "/request/index.html"].includes(url.pathname)
        && projects.length === 1 && projects[0] === "brand";
    } catch { return false; }
  }

  const sportsOpeningLink = live && !privateVisit() && route === "/"
    ? document.querySelector('.cover-scroll-rail a.cover-sports-link[href="sports/"]') : null;
  window.ChicagoShotsMeasurement = Object.freeze({ attributionFields, track });
  if (!live || privateVisit() || !landingRoutes.has(route)) return;
  currentAttribution();
  track("page_view");
  document.addEventListener("click", event => {
    const link = event.target?.closest?.("a");
    if (!link) return;
    const href = link.getAttribute("href") || "";
    if (link === sportsOpeningLink && href === "sports/" && event.isTrusted && !event.defaultPrevented) {
      record("sports_opening_click");
    } else if (isBookingLink(href)) {
      const clickIntent = route === "/sports" && isSportsBusinessLink(href) ? "sports_business"
        : route === "/brands" && isBrandBusinessLink(href) ? "brand_business" : undefined;
      track("cta_click", clickIntent);
    }
  });
})();
