const reviewForm = document.querySelector(".review-form");
const nameField = document.querySelector("#review-name");
const projectField = document.querySelector("#review-project");
const feedbackField = document.querySelector("#review-message");
const consentField = document.querySelector("#review-consent");
const emailLink = document.querySelector("#review-email");
const copyButton = document.querySelector("#review-copy");
const copyPanel = document.querySelector("#review-manual-copy");
const copyField = document.querySelector("#review-copy-text");
const reviewStatus = document.querySelector("#review-status");

function reviewBody() {
  const publishPermission = consentField.checked
    ? "ChicagoShots may quote this feedback on its website using the name I provided."
    : "Please keep my feedback private.";
  const lines = [`Name: ${nameField.value.trim()}`];
  if (projectField.value) lines.push(`Project: ${projectField.value}`);
  return [...lines, "", feedbackField.value.trim(), "", publishPermission]
    .join("\n")
    .replace(/\r?\n/g, "\r\n");
}

function checkReview() {
  nameField.setCustomValidity(nameField.value.trim() ? "" : "Enter your name.");
  feedbackField.setCustomValidity(feedbackField.value.trim() ? "" : "Enter your feedback.");
  return reviewForm.reportValidity();
}

function showCopyPanel(body, message) {
  copyField.value = body;
  copyPanel.hidden = false;
  reviewStatus.textContent = message;
  copyField.focus();
  copyField.select();
}

reviewForm.addEventListener("input", (event) => {
  if (event.target === nameField || event.target === feedbackField) {
    event.target.setCustomValidity("");
  }
  copyPanel.hidden = true;
  reviewStatus.textContent = "";
});

reviewForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!checkReview()) return;

  const body = reviewBody();
  const message = new URL(emailLink.href);
  const query = message.searchParams;
  query.set("body", body);
  const draft = `${message.protocol}${message.pathname}?${query.toString().replace(/\+/g, "%20")}`;

  // Keep long drafts out of mailto URLs, which some desktop mail handlers truncate.
  if (draft.length > 1800) {
    showCopyPanel(body, "Your feedback is ready to copy. Open a blank email using the link above and paste it there.");
    return;
  }

  reviewStatus.textContent = "Your email app should open with the draft ready to send.";
  window.location.href = draft;
});

copyButton.addEventListener("click", async () => {
  if (!checkReview()) return;
  const body = reviewBody();

  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(body);
      copyPanel.hidden = true;
      reviewStatus.textContent = "Copied. Paste your feedback into an email to ChicagoShots.";
      return;
    } catch {
      // A browser may deny clipboard access even when its clipboard API is present.
    }
  }
  showCopyPanel(body, "Copy the selected text, then paste it into an email to ChicagoShots.");
});

copyButton.hidden = false;
