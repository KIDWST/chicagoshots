const header = document.querySelector("[data-header]");
const menu = document.querySelector("[data-menu]");
const nav = document.querySelector("[data-nav]");
const form = document.querySelector("[data-inquiry]");
const status = document.querySelector("[data-form-status]");
const isLiveSite = location.origin === "https://chicagoshots.com";
const incomingProject = new URLSearchParams(location.search).get("project");
let formStartedAt = Date.now();
let pendingInquiryKey = inquiryId();
let inquiryStarted = false;

function syncHeader() {
  header?.classList.toggle("is-scrolled", window.scrollY > 18);
}

function closeMenu() {
  menu?.setAttribute("aria-expanded", "false");
  nav?.classList.remove("is-open");
  document.body.classList.remove("menu-open");
}

if (menu) menu.hidden = false;
form?.querySelector?.(".form-submit")?.removeAttribute("disabled");
if (incomingProject === "sports" && form) {
  form.elements.namedItem("project_type").value = "Sports or athlete";
}
menu?.addEventListener("click", () => {
  const open = menu.getAttribute("aria-expanded") !== "true";
  menu.setAttribute("aria-expanded", String(open));
  nav?.classList.toggle("is-open", open);
  document.body.classList.toggle("menu-open", open);
});

nav?.querySelectorAll("a").forEach((link) => link.addEventListener("click", closeMenu));
window.addEventListener("scroll", syncHeader, { passive: true });
window.matchMedia?.("(min-width: 681px)").addEventListener("change", (event) => {
  if (event.matches) closeMenu();
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && menu?.getAttribute("aria-expanded") === "true") {
    closeMenu();
    menu.focus();
  }
});
const year = document.querySelector("[data-year]");
if (year) year.textContent = String(new Date().getFullYear());
syncHeader();

const siteScore = document.querySelector("[data-site-score]");
const scoreToggle = document.querySelector("[data-score-toggle]");
const scoreLabel = document.querySelector("[data-score-label]");
const scoreStatus = document.querySelector("[data-score-status]");
if (siteScore?.dataset.src && scoreToggle) {
  scoreToggle.hidden = false;
  const syncScore = () => {
    scoreToggle.setAttribute("aria-pressed", String(!siteScore.paused));
    scoreToggle.title = siteScore.paused ? "Play original orchestral score" : "Pause original orchestral score";
    if (scoreLabel) scoreLabel.textContent = siteScore.paused ? "Sound off" : "Sound on";
  };
  syncScore();
  siteScore.addEventListener("play", syncScore);
  siteScore.addEventListener("pause", syncScore);
  document.addEventListener("play", (event) => {
    const player = event.target;
    if (player?.tagName === "VIDEO" && !player.hasAttribute("data-stage-preview")) siteScore.pause();
  }, true);
  scoreToggle.addEventListener("click", async () => {
    if (!siteScore.paused) {
      siteScore.pause();
      return;
    }
    const filmPlaying = [...document.querySelectorAll("video:not([data-stage-preview])")].some((player) => !player.paused && !player.ended);
    if (filmPlaying) {
      if (scoreStatus) scoreStatus.textContent = "Pause the film before playing the orchestral score.";
      return;
    }
    if (scoreStatus) scoreStatus.textContent = "";
    if (!siteScore.hasAttribute("src")) siteScore.src = siteScore.dataset.src;
    try {
      await siteScore.play();
    } catch (error) {
      if (error.name !== "AbortError") {
        if (scoreStatus) scoreStatus.textContent = "The orchestral score could not play. Try again.";
        siteScore.removeAttribute("src");
      }
      syncScore();
    }
  });
}

const showcase = document.querySelector(".showcase");
const stageScreen = document.querySelector("[data-stage-screen]");
const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)");
if (showcase && stageScreen) {
  const stageButtons = [...showcase.querySelectorAll("[data-stage-select]")];
  const stagePanels = [...showcase.querySelectorAll("[data-stage-panel]")];
  const stageImages = [...showcase.querySelectorAll("[data-stage-image]")];
  const stagePicker = showcase.querySelector("[data-stage-picker]");
  const motionToggle = showcase.querySelector("[data-stage-motion-toggle]");
  const preview = showcase.querySelector("[data-stage-preview]");
  const frame = showcase.querySelector(".showcase-frame");
  const stageVideo = stageScreen.querySelector("[data-stage-video]");
  const stageTitle = stageScreen.querySelector("[data-stage-title]");
  const stageStatus = stageScreen.querySelector("[data-stage-status]");
  const connection = navigator.connection;
  let inView = !("IntersectionObserver" in window);
  let backdropPaused = false;
  let activeProject = "wedding";
  let stageOpener;
  try {
    backdropPaused = localStorage.getItem("chicagoshots-backdrop") === "paused";
  } catch {}

  function syncBackdrop() {
    const source = stageImages.find((image) => image.dataset.stageImage === activeProject)?.dataset.stageMotion;
    const motionAllowed = !reducedMotion?.matches && !connection?.saveData && !["2g", "slow-2g"].includes(connection?.effectiveType);
    const label = backdropPaused ? "Play backdrop motion" : "Pause backdrop motion";
    motionToggle.hidden = !source || !motionAllowed || !stageScreen.hidden;
    motionToggle.dataset.paused = String(backdropPaused);
    motionToggle.setAttribute("aria-label", label);
    motionToggle.title = label;

    if (preview.hasAttribute("src") && (preview.getAttribute("src") !== source || !motionAllowed)) {
      preview.pause();
      preview.classList.remove("is-ready");
      preview.removeAttribute("src");
      preview.load();
    }
    if (!source || !motionAllowed || !inView || document.hidden || backdropPaused || !stageScreen.hidden) {
      preview.pause();
      return;
    }
    if (!preview.hasAttribute("src")) {
      preview.dataset.stageProject = activeProject;
      preview.src = source;
    }
    void preview.play().catch(() => {});
  }

  preview.addEventListener("playing", () => {
    if (preview.dataset.stageProject === activeProject && preview.readyState >= 2) preview.classList.add("is-ready");
  });
  preview.addEventListener("error", () => preview.classList.remove("is-ready"));
  motionToggle.addEventListener("click", () => {
    backdropPaused = !backdropPaused;
    try { localStorage.setItem("chicagoshots-backdrop", backdropPaused ? "paused" : "playing"); } catch {}
    syncBackdrop();
  });
  reducedMotion?.addEventListener("change", syncBackdrop);
  connection?.addEventListener?.("change", syncBackdrop);
  document.addEventListener("visibilitychange", syncBackdrop);
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(([entry]) => {
      inView = entry.intersectionRatio >= .23;
      syncBackdrop();
    }, { threshold: .23 }).observe(showcase);
  }

  function closeStage(restoreFocus) {
    if (stageScreen.hidden) return;
    stageVideo.pause();
    stageVideo.removeAttribute("src");
    stageVideo.load();
    stageVideo.style.removeProperty("--stage-ratio");
    stageScreen.hidden = true;
    showcase.classList.remove("is-playing");
    if (restoreFocus) {
      syncBackdrop();
      stageOpener?.focus();
    }
    stageOpener = null;
  }

  function selectStage(project) {
    const panel = stagePanels.find((item) => item.dataset.stagePanel === project);
    if (!panel) return;
    const changed = project !== activeProject;
    closeStage(false);
    activeProject = project;
    for (const item of stagePanels) item.hidden = item !== panel;
    for (const image of stageImages) image.classList.toggle("is-current", image.dataset.stageImage === project);
    for (const button of stageButtons) button.setAttribute("aria-pressed", String(button.dataset.stageSelect === project));
    if (changed && !reducedMotion?.matches) {
      panel.animate([{ opacity: .3, transform: "translateY(9px)" }, { opacity: 1, transform: "none" }], {
        duration: 330, easing: "cubic-bezier(.2,.65,.2,1)",
      });
      frame.animate([{ opacity: .72 }, { opacity: .21 }], { duration: 500, easing: "ease-out" });
    }
    syncBackdrop();
    return panel;
  }

  function focusStage(index, moveFocus = false) {
    const button = stageButtons[(index + stageButtons.length) % stageButtons.length];
    selectStage(button.dataset.stageSelect);
    stagePicker.scrollTo({
      left: button.offsetLeft - (stagePicker.clientWidth - button.offsetWidth) / 2,
      behavior: reducedMotion?.matches ? "instant" : "smooth",
    });
    if (moveFocus) button.focus({ preventScroll: true });
  }

  function playStage(link, opener = link) {
    stageOpener = opener;
    siteScore?.pause();
    stageTitle.textContent = link.dataset.stagePlay;
    stageStatus.textContent = "";
    stageScreen.hidden = false;
    showcase.classList.add("is-playing");
    syncBackdrop();
    stageVideo.src = link.href;
    stageTitle.focus({ preventScroll: true });
    void stageVideo.play().catch(() => {});
  }

  function isPlaybackClick(event) {
    return !event.button && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
  }

  for (const button of stageButtons) {
    button.hidden = false;
    button.addEventListener("click", () => selectStage(button.dataset.stageSelect));
  }
  const activeIndex = () => stageButtons.findIndex((button) => button.dataset.stageSelect === activeProject);
  showcase.querySelector("[data-stage-tools]").hidden = false;
  showcase.querySelector("[data-stage-previous]").addEventListener("click", () => focusStage(activeIndex() - 1));
  showcase.querySelector("[data-stage-next]").addEventListener("click", () => focusStage(activeIndex() + 1));
  stagePicker.addEventListener("keydown", (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const current = stageButtons.indexOf(event.target);
    if (current === -1) return;
    const destinations = { ArrowLeft: current - 1, ArrowRight: current + 1, Home: 0, End: stageButtons.length - 1 };
    if (!Object.hasOwn(destinations, event.key)) return;
    event.preventDefault();
    focusStage(destinations[event.key], true);
  });
  for (const link of showcase.querySelectorAll("[data-stage-play]")) {
    link.addEventListener("click", (event) => {
      if (!isPlaybackClick(event)) return;
      event.preventDefault();
      playStage(link);
      if (stageScreen.getBoundingClientRect().top < (header?.getBoundingClientRect().bottom || 0)) {
        showcase.scrollIntoView({ block: "start" });
      }
    });
  }
  for (const link of document.querySelectorAll("[data-show-project]")) {
    link.addEventListener("click", (event) => {
      if (!isPlaybackClick(event)) return;
      const media = selectStage(link.dataset.showProject)?.querySelector("[data-stage-play]");
      if (!media) return;
      event.preventDefault();
      showcase.scrollIntoView({ block: "start" });
      playStage(media, link);
    });
  }
  stageScreen.querySelector("[data-stage-close]").addEventListener("click", () => closeStage(true));
  showcase.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !stageScreen.hidden && !document.fullscreenElement) closeStage(true);
  });
  stageVideo.addEventListener("play", () => siteScore?.pause());
  stageVideo.addEventListener("loadedmetadata", () => {
    if (stageVideo.videoHeight) stageVideo.style.setProperty("--stage-ratio", stageVideo.videoWidth / stageVideo.videoHeight);
  });
  stageVideo.addEventListener("error", () => {
    if (stageVideo.hasAttribute("src")) stageStatus.textContent = "The video could not load. Close it and try again.";
  });

  const featuredProject = new URLSearchParams(location.search).get("work");
  const featuredIndex = stageButtons.findIndex((button) => button.dataset.stageSelect === featuredProject);
  if (featuredIndex >= 0) focusStage(featuredIndex);
  else syncBackdrop();
}

if ("IntersectionObserver" in window && !reducedMotion?.matches) {
  const reveals = new IntersectionObserver((entries, observer) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      observer.unobserve(entry.target);
      if (reducedMotion?.matches) continue;
      entry.target.classList.add("has-entered");
      entry.target.animate([{ opacity: .42, transform: "translateY(18px)" }, { opacity: 1, transform: "none" }], {
        duration: 530, easing: "cubic-bezier(.19,.75,.2,1)",
      });
    }
  }, { threshold: .16 });
  for (const target of document.querySelectorAll("[data-reveal]")) reveals.observe(target);
}

function inquiryId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `web-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function setStatus(message, isError = false) {
  if (!status) return;
  status.textContent = message;
  status.classList.toggle("is-error", isError);
}

function attributionFields() {
  const params = new URLSearchParams(window.location.search);
  return {
    campaign_tag: params.get("pf_campaign") || "",
    utm_source: params.get("utm_source") || "",
    utm_medium: params.get("utm_medium") || "",
    utm_campaign: params.get("utm_campaign") || "",
    landing_url: `${window.location.origin}${window.location.pathname}`,
    referrer_url: document.referrer ? (() => {
      try {
        const referrer = new URL(document.referrer);
        return `${referrer.origin}${referrer.pathname}`;
      } catch { return ""; }
    })() : "",
  };
}

form?.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (form.classList.contains("is-sending") || !form.reportValidity()) return;
  if (!isLiveSite) {
    setStatus("Preview complete. Your project details stayed in this browser.");
    return;
  }
  const data = new FormData(form);
  const payload = Object.fromEntries(data.entries());
  payload.idempotency_key = pendingInquiryKey;
  payload.started_at = formStartedAt;
  Object.assign(payload, attributionFields());
  form.classList.add("is-sending");
  form.setAttribute?.("aria-busy", "true");
  setStatus("Sending your project inquiry…");
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);
  try {
    const response = await fetch(form.dataset.endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.ok) throw new Error(result.error || "The production queue did not respond.");
    trackWebsiteEvent("inquiry_submit");
    form.reset();
    pendingInquiryKey = inquiryId();
    inquiryStarted = false;
    formStartedAt = Date.now();
    setStatus("We received your project details. We’ll follow up about availability and next steps.");
  } catch (error) {
    setStatus("We couldn’t confirm your inquiry. Your details are still here. Try again or use the email link.", true);
  } finally {
    clearTimeout(timeout);
    form.classList.remove("is-sending");
    form.removeAttribute?.("aria-busy");
  }
});

// First-party, allowlisted counters. Never transmit form fields, full referrers, or query strings.
function analyticsSource() {
  const allowed=["instagram","facebook","tiktok","youtube","linkedin","google","email","direct","referral","other"];
  const explicit=(new URLSearchParams(location.search).get("utm_source")||"").toLowerCase();
  if(explicit)return allowed.includes(explicit)?explicit:"other";
  if(!document.referrer)return "direct";
  try{const host=new URL(document.referrer).hostname;return allowed.find(source=>source!=="other"&&source!=="direct"&&source!=="referral"&&host.split('.').includes(source))||"referral";}catch{return "other";}
}
function trackWebsiteEvent(event) {
  if (!isLiveSite) return;
  if(navigator.doNotTrack==="1"||window.doNotTrack==="1"||navigator.globalPrivacyControl===true)return;
  let visit;
  try{visit=sessionStorage.getItem("chicagoshots-visit");if(!visit){visit=inquiryId();sessionStorage.setItem("chicagoshots-visit",visit);}}catch{return;}
  const rawCampaign=new URLSearchParams(location.search).get("pf_campaign")||new URLSearchParams(location.search).get("utm_campaign")||"";
  const campaign=/^[a-zA-Z0-9_-]{0,80}$/.test(rawCampaign)?rawCampaign:"";
  const pages=["/","/sports","/events","/podcasts","/weddings"];
  const payload={id:inquiryId(),session:visit,event,page:pages.includes(location.pathname)?location.pathname:"/",source:analyticsSource(),campaign};
  void fetch("https://app.phantomforce.online/api/public/chicagoshots/website-events",{method:"POST",credentials:"omit",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload),keepalive:true}).catch(()=>{});
}
trackWebsiteEvent("page_view");
document.addEventListener("click",event=>{
  const link=event.target.closest?.("a");if(!link)return;
  const href=link.getAttribute("href")||"";
  const projectType = link.dataset.projectType;
  if (projectType && form) form.elements.namedItem("project_type").value = projectType;
  if(href==="#contact"||href.startsWith("mailto:booking@chicagoshots.com")||href.startsWith("https://calendar.app.google/"))trackWebsiteEvent("cta_click");
});
form?.addEventListener("input",()=>{if(!inquiryStarted){inquiryStarted=true;trackWebsiteEvent("inquiry_start");}});
