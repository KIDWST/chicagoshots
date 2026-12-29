const header = document.querySelector("[data-header]");
const menu = document.querySelector("[data-menu]");
const nav = document.querySelector("[data-nav]");
const form = document.querySelector("[data-inquiry]");
const status = document.querySelector("[data-form-status]");
const isLiveSite = location.origin === "https://chicagoshots.com";
const incomingProject = new URLSearchParams(location.search).get("project");
let formStartedAt = Date.now();
let pendingInquiryKey = inquiryId();
let pendingInquirySignature = "";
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
if (!form?.hasAttribute?.("data-project-booking")) form?.querySelector?.(".form-submit")?.removeAttribute("disabled");
const projectAliases = {
  wedding: "Wedding or milestone", sports: "Sports or athlete",
  "sports-business": "Brand or business content",
  podcast: "Podcast or expert series", brand: "Brand or business content",
  event: "Conference or event", portrait: "Other production", family: "Other production",
};
if (Object.hasOwn(projectAliases, incomingProject) && form) {
  const projectField = form.elements.namedItem("project_type");
  if (projectField) projectField.value = projectAliases[incomingProject];
}
menu?.addEventListener("click", () => {
  const open = menu.getAttribute("aria-expanded") !== "true";
  menu.setAttribute("aria-expanded", String(open));
  nav?.classList.toggle("is-open", open);
  document.body.classList.toggle("menu-open", open);
});

nav?.querySelectorAll("a").forEach((link) => link.addEventListener("click", closeMenu));
header?.addEventListener("focusout", (event) => {
  if (menu?.getAttribute("aria-expanded") === "true" && (!event.relatedTarget || !header.contains(event.relatedTarget))) closeMenu();
});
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
    if (player?.tagName === "VIDEO" && !player.hasAttribute("data-stage-preview") && !player.hasAttribute("data-card-preview") && !player.hasAttribute("data-cover-preview")) siteScore.pause();
  }, true);
  scoreToggle.addEventListener("click", async () => {
    if (!siteScore.paused) {
      siteScore.pause();
      return;
    }
    const filmPlaying = [...document.querySelectorAll("video:not([data-stage-preview]):not([data-card-preview]):not([data-cover-preview])")].some((player) => !player.paused && !player.ended);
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

const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)");
const revealAnimations = new Set();
function stopReveals() {
  for (const animation of revealAnimations) animation.cancel();
  revealAnimations.clear();
}
document.addEventListener("chicagoshots:motion-change", (event) => { if (!event.detail?.enabled) stopReveals(); });
document.addEventListener("visibilitychange", () => { if (document.hidden) stopReveals(); });
reducedMotion?.addEventListener?.("change", () => { if (reducedMotion.matches) stopReveals(); });

if ("IntersectionObserver" in window && !reducedMotion?.matches) {
  const reveals = new IntersectionObserver((entries, observer) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      observer.unobserve(entry.target);
      if (reducedMotion?.matches || document.documentElement?.dataset?.pageMotion === "off") continue;
      entry.target.classList.add("has-entered");
      const animation = entry.target.animate?.([{ opacity: .42, transform: "translateY(18px)" }, { opacity: 1, transform: "none" }], {
        duration: 530, easing: "cubic-bezier(.19,.75,.2,1)",
      });
      if (animation) {
        revealAnimations.add(animation);
        for (const event of ["finish", "cancel"]) animation.addEventListener?.(event, () => revealAnimations.delete(animation), { once: true });
      }
    }
  }, { threshold: .16 });
  for (const target of document.querySelectorAll("[data-reveal]")) {
    // Letter choreography owns these headings and their adjacent copy.
    if (!target.matches?.("[data-magic-title]") && !target.querySelector?.("[data-magic-title]")) reveals.observe(target);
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
  return window.ChicagoShotsMeasurement?.attributionFields() || {};
}

function inquiryPayloadSignature(payload) {
  return JSON.stringify(Object.entries(payload).sort(([left], [right]) => left.localeCompare(right)));
}

form?.addEventListener("submit", async (event) => {
  event.preventDefault();
  // The single versioned project form is owned by project-booking.js. The
  // legacy inquiry path remains available to older pages, never a fallback
  // that could silently skip newly required owner questions.
  if (form.hasAttribute?.("data-project-booking")) return;
  if (form.classList.contains("is-sending") || !form.reportValidity()) return;
  if (!isLiveSite) {
    setStatus("Preview complete. Your project details stayed in this browser.");
    return;
  }
  const data = new FormData(form);
  const payload = Object.fromEntries(data.entries());
  Object.assign(payload, attributionFields());
  const signature = inquiryPayloadSignature(payload);
  if (signature !== pendingInquirySignature) {
    pendingInquiryKey = inquiryId();
    pendingInquirySignature = signature;
  }
  payload.idempotency_key = pendingInquiryKey;
  payload.started_at = formStartedAt;
  // Capture the complete request before disabling successful form controls.
  const controls = [...form.querySelectorAll("input, select, textarea, button")].map((control) => [control, control.disabled]);
  const unlockControls = () => {
    for (const [control, wasDisabled] of controls) control.disabled = wasDisabled;
  };
  for (const [control] of controls) control.disabled = true;
  form.classList.add("is-sending");
  form.setAttribute?.("aria-busy", "true");
  setStatus("Sending your project inquiry…");
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);
  try {
    const response = await fetch(form.dataset.endpoint, {
      method: "POST",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.ok) throw new Error(result.error || "The production queue did not respond.");
    trackWebsiteEvent("inquiry_submit");
    unlockControls();
    const currentPayload = Object.assign(Object.fromEntries(new FormData(form).entries()), attributionFields());
    const newerEdits = inquiryPayloadSignature(currentPayload) !== signature;
    if (!newerEdits) form.reset();
    pendingInquiryKey = inquiryId();
    pendingInquirySignature = "";
    inquiryStarted = false;
    formStartedAt = Date.now();
    setStatus(newerEdits
      ? "We received your project details. Your newer edits are still in the form; send them as a new inquiry if needed."
      : "We received your project details. We’ll follow up about availability and next steps.");
  } catch (error) {
    setStatus("We couldn’t confirm your inquiry. Your details are still here. Try again or use the email link.", true);
  } finally {
    clearTimeout(timeout);
    unlockControls();
    form.classList.remove("is-sending");
    form.removeAttribute?.("aria-busy");
  }
});

function trackWebsiteEvent(event) {
  window.ChicagoShotsMeasurement?.track(event);
}
function startInquiry(event) {
  if (inquiryStarted) return;
  if (event?.type === "focusin" && (!event.isTrusted ||
      !event.target?.matches?.('input:not([type="hidden"]):not([name="website"]), select, textarea'))) return;
  inquiryStarted = true;
  trackWebsiteEvent("inquiry_start");
}
document.addEventListener("click",event=>{
  const link=event.target.closest?.("a");if(!link)return;
  const projectType = link.dataset.projectType;
  if (projectType && form) {
    if (form.hasAttribute?.("data-project-booking")) form.dispatchEvent(new CustomEvent("chicagoshots:project-select", { detail: { projectType } }));
    else { const projectField = form.elements.namedItem("project_type"); if (projectField) projectField.value = projectType; }
  }
});
form?.addEventListener("focusin", startInquiry);
form?.addEventListener("input", startInquiry);
