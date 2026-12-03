const reviewForm = document.querySelector(".review-form");
const nameField = document.querySelector("#review-name");
const projectField = document.querySelector("#review-project");
const feedbackField = document.querySelector("#review-message");
const consentField = document.querySelector("#review-consent");
const websiteField = document.querySelector("#review-website");
const sendButton = document.querySelector("#review-send");
const draftButton = document.querySelector("#review-draft");
const emailLink = document.querySelector("#review-email");
const copyButton = document.querySelector("#review-copy");
const copyPanel = document.querySelector("#review-manual-copy");
const copyField = document.querySelector("#review-copy-text");
const reviewStatus = document.querySelector("#review-status");
const FEEDBACK_ENDPOINT = "https://app.phantomforce.online/api/public/chicagoshots/feedback";
let startedAt = Date.now();
let pendingKey = "";
let pendingSignature = "";
let confirmedSignature = "";
let submitting = false;

function feedbackKey() {
  return globalThis.crypto?.randomUUID?.() || `feedback-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function feedbackFields() {
  return { name: nameField.value.trim(), projectType: projectField.value.trim(), message: feedbackField.value.trim(), quoteConsent: consentField.checked === true };
}

function feedbackSignature() { return JSON.stringify(feedbackFields()); }

function reviewBody() {
  const fields = feedbackFields();
  const publishPermission = fields.quoteConsent
    ? "ChicagoShots may quote this feedback on its website using the name I provided."
    : "Please keep my feedback private.";
  const lines = [`Name: ${fields.name}`];
  if (fields.projectType) lines.push(`Project: ${fields.projectType}`);
  return [...lines, "", fields.message, "", publishPermission].join("\n").replace(/\r?\n/g, "\r\n");
}

function checkReview() {
  const fields = feedbackFields();
  nameField.setCustomValidity(!fields.name ? "Enter your name." : fields.name.length > 120 ? "Use no more than 120 characters for your name." : "");
  feedbackField.setCustomValidity(!fields.message ? "Enter your feedback." : fields.message.length > 1200 ? "Use no more than 1,200 characters for your feedback." : "");
  return reviewForm.reportValidity();
}

function showCopyPanel(body, message) {
  copyField.value = body;
  copyPanel.hidden = false;
  reviewStatus.textContent = message;
  copyField.focus();
  copyField.select();
}

function setSubmissionState(busy) {
  submitting = busy;
  reviewForm.setAttribute("aria-busy", String(busy));
  for (const field of [nameField, projectField, feedbackField, consentField, websiteField, draftButton, copyButton]) field.disabled = busy;
  const received = confirmedSignature && feedbackSignature() === confirmedSignature;
  sendButton.disabled = busy || Boolean(received);
  sendButton.textContent = busy ? "Sending…" : received ? "Feedback received" : "Send feedback";
}

reviewForm.addEventListener("input", (event) => {
  if (event.target === nameField || event.target === feedbackField) event.target.setCustomValidity("");
  copyPanel.hidden = true;
  reviewStatus.textContent = "";
  if (!submitting) setSubmissionState(false);
});

reviewForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (submitting || !checkReview()) return;
  if (window.location.protocol === "file:" || ["localhost", "127.0.0.1"].includes(window.location.hostname)) {
    reviewStatus.textContent = "Preview complete. Your feedback stayed in this browser and was not sent.";
    return;
  }
  const fields = feedbackFields(), signature = JSON.stringify(fields);
  if (signature === confirmedSignature) {
    reviewStatus.textContent = "Your feedback has already been received. Nothing has been posted publicly.";
    return;
  }
  if (Date.now() - startedAt < 1500) {
    reviewStatus.textContent = "Take a moment to review your feedback, then send it.";
    return;
  }
  if (Date.now() - startedAt > 24 * 60 * 60 * 1000) {
    startedAt = Date.now();
    reviewStatus.textContent = "This form has been open a while. Review your feedback once more, then send it.";
    return;
  }
  if (pendingSignature !== signature) { pendingKey = feedbackKey(); pendingSignature = signature; }
  const payload = { ...fields, idempotencyKey: pendingKey, startedAt, website: websiteField.value.trim() };
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20_000);
  setSubmissionState(true);
  reviewStatus.textContent = "Sending your feedback…";
  try {
    if (reviewForm.dataset.endpoint !== FEEDBACK_ENDPOINT) throw new Error("feedback_endpoint_unavailable");
    const response = await fetch(FEEDBACK_ENDPOINT, {
      method: "POST", credentials: "omit", referrerPolicy: "no-referrer", signal: controller.signal,
      headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
    });
    const receipt = await response.json().catch(() => ({}));
    if (!response.ok || receipt?.ok !== true || receipt.received !== true || receipt.quotePublished !== false
      || typeof receipt.feedbackId !== "string" || !receipt.feedbackId.trim() || receipt.feedbackId.length > 180) {
      if (response.status === 429) {
        reviewStatus.textContent = "Please wait a little before trying again. Your feedback is still here, and you can also use an email draft.";
        return;
      }
      throw new Error("feedback_receipt_unconfirmed");
    }
    confirmedSignature = signature;
    pendingKey = ""; pendingSignature = ""; startedAt = Date.now();
    reviewStatus.textContent = "Thank you. ChicagoShots received your feedback privately. Nothing has been posted publicly.";
  } catch {
    reviewStatus.textContent = "We couldn’t confirm receipt. Your feedback is still here. Retry, open an email draft, or copy it below.";
  } finally { clearTimeout(timeout); setSubmissionState(false); }
});

draftButton.addEventListener("click", () => {
  if (submitting || !checkReview()) return;
  const body = reviewBody();
  const message = new URL(emailLink.href);
  message.searchParams.set("body", body);
  const draft = `${message.protocol}${message.pathname}?${message.searchParams.toString().replace(/\+/g, "%20")}`;
  // Some desktop mail handlers truncate long URLs. Preserve the complete copy.
  if (draft.length > 1800) {
    showCopyPanel(body, "Your feedback is ready to copy. Open a blank email using the link above and paste it there.");
    return;
  }
  reviewStatus.textContent = "Your email app should open with the draft ready to send.";
  window.location.href = draft;
});

copyButton.addEventListener("click", async () => {
  if (submitting || !checkReview()) return;
  const body = reviewBody();
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(body);
      copyPanel.hidden = true;
      reviewStatus.textContent = "Copied. Paste your feedback into an email to ChicagoShots.";
      return;
    } catch { /* A denied clipboard falls back to selectable text. */ }
  }
  showCopyPanel(body, "Copy the selected text, then paste it into an email to ChicagoShots.");
});

sendButton.hidden = false;
draftButton.type = "button";
draftButton.classList.remove("button-hot");
draftButton.classList.add("review-copy-button");
copyButton.hidden = false;
