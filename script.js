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

const stageButtons = Array.from(document.querySelectorAll?.("[data-stage-select]") || []);
const stagePanels = Array.from(document.querySelectorAll?.("[data-stage-panel]") || []);
for (const button of stageButtons) {
  button.hidden = false;
  button.addEventListener("click", () => {
    const selected = button.dataset.stageSelect;
    if (!stagePanels.some((panel) => panel.dataset.stagePanel === selected)) return;
    for (const panel of stagePanels) {
      panel.hidden = panel.dataset.stagePanel !== selected;
      if (panel.hidden) panel.querySelector("[data-stage-video]")?.pause();
    }
    for (const control of stageButtons) control.setAttribute("aria-pressed", String(control === button));
  });
}
for (const link of document.querySelectorAll?.("[data-show-project]") || []) {
  link.addEventListener("click", (event) => {
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const project = link.dataset.showProject;
    stageButtons.find((button) => button.dataset.stageSelect === project)?.click();
    stagePanels.find((panel) => panel.dataset.stagePanel === project)?.querySelector("[data-stage-play]")?.click();
  });
}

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
  scoreToggle.addEventListener("click", async () => {
    if (!siteScore.paused) {
      siteScore.pause();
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

for (const panel of stagePanels) {
  const video = panel.querySelector("[data-stage-video]");
  if (!video) continue;

  const cover = panel.querySelector("[data-stage-cover]");
  const primary = panel.querySelector(".stage-action[data-stage-play]");
  const clipChoices = panel.querySelectorAll(".stage-clip-links a");
  video.addEventListener("play", () => siteScore?.pause());
  for (const link of panel.querySelectorAll("[data-stage-play]")) {
    link.addEventListener("click", (event) => {
      if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      siteScore?.pause();
      cover.hidden = true;
      primary.hidden = true;
      video.hidden = false;
      if (link.dataset.stagePlay) video.setAttribute("aria-label", link.dataset.stagePlay);
      if (video.error || video.src !== link.href) video.src = link.href;
      for (const choice of clipChoices) {
        if (choice.href === link.href) choice.setAttribute("aria-current", "true");
        else choice.removeAttribute("aria-current");
      }
      video.focus({ preventScroll: true });
      void video.play().catch(() => {});
    });
  }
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
  try {
    const response = await fetch(form.dataset.endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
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
    setStatus("We couldn’t send your inquiry. Your details are still here. Try again or use the email link.", true);
  } finally {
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
