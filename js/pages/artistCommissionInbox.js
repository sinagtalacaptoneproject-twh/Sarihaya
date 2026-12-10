// ============================================================
// Commission Requests (artists): read incoming requests, then accept or decline.
// Accepting posts a message in the customer's Messages saying the artist is willing to cooperate.
// ============================================================
import { setupPage } from "../components/pageSetup.js";
import { createCommissionDetails } from "../components/commissionDetails.js";
import { getIncomingCommissionRequests, respondToCommission } from "../services/commissionService.js";
import { validateResponseNote } from "../utils/validators.js";
import { ROLES, ROUTES } from "../config/constants.js";

const list = document.getElementById("request-list");
const status = document.getElementById("list-status");
const errorMessage = document.getElementById("list-error");
const answerSuccess = document.getElementById("answer-success");

// Build one request card with Accept and Decline buttons (only for waiting requests).
function createRequestItem(request) {
  const item = document.createElement("li");
  item.className = "request-card";

  const title = document.createElement("h2");
  title.textContent = request.title;
  item.appendChild(title);

  const buyer = document.createElement("p");
  buyer.textContent = "From: " + (request.buyer_name || "A customer");
  item.appendChild(buyer);

  item.appendChild(createCommissionDetails(request));

  if (request.status === "pending") {
    const accept = document.createElement("button");
    accept.type = "button";
    accept.className = "btn btn-primary";
    accept.textContent = "Accept";
    accept.setAttribute("aria-label", "Accept request " + request.title);
    accept.addEventListener("click", () => handleAnswer(request, true, accept));
    item.appendChild(accept);

    const decline = document.createElement("button");
    decline.type = "button";
    decline.className = "btn btn-secondary";
    decline.textContent = "Decline";
    decline.setAttribute("aria-label", "Decline request " + request.title);
    decline.addEventListener("click", () => handleAnswer(request, false, decline));
    item.appendChild(decline);
  }

  // Accepted commissions get a progress timeline (post updates, move the stage)
  if (["accepted", "in_progress", "completed"].includes(request.status)) {
    const updates = document.createElement("a");
    updates.className = "btn btn-primary";
    updates.href = ROUTES.commissionUpdates + "?id=" + encodeURIComponent(request.id);
    updates.textContent = request.status === "completed" ? "View updates" : "Post progress update";
    updates.setAttribute("aria-label", updates.textContent + " for " + request.title);
    item.appendChild(updates);
  }

  return item;
}

async function loadRequests() {
  errorMessage.textContent = "";
  const { requests, error } = await getIncomingCommissionRequests();

  if (error) {
    status.textContent = "";
    errorMessage.textContent = error;
    return;
  }

  // Requests waiting for an answer come first
  const waiting = requests.filter((r) => r.status === "pending");
  const answered = requests.filter((r) => r.status !== "pending");
  list.replaceChildren(...[...waiting, ...answered].map(createRequestItem));

  status.textContent = requests.length === 0
    ? "No commission requests yet. Make sure \"I am open for commissions\" is ticked in your public profile."
    : requests.length + " request(s), " + waiting.length + " waiting for your answer.";
}

// Accept (with an optional note) or decline (with an optional reason).
async function handleAnswer(request, accept, button) {
  errorMessage.textContent = "";
  answerSuccess.textContent = "";

  let note = "";
  if (accept) {
    if (!window.confirm('Accept "' + request.title + '"? The customer will be told you are willing to cooperate.')) return;
  } else {
    const reason = window.prompt('Decline "' + request.title + '". You can write a short reason for the customer (optional):');
    if (reason === null) return; // cancelled
    note = reason.trim();
    const problem = validateResponseNote(note);
    if (problem) {
      errorMessage.textContent = problem;
      return;
    }
  }

  button.disabled = true;
  const { conversationId, error } = await respondToCommission(request.id, accept, note);

  if (error) {
    errorMessage.textContent = error;
    button.disabled = false;
    return;
  }

  answerSuccess.textContent = accept
    ? "Accepted! " + (request.buyer_name || "The customer") + " was told in their Messages that you are willing to cooperate. "
    : "Declined. " + (request.buyer_name || "The customer") + " was told in their Messages.";

  if (conversationId) {
    const link = document.createElement("a");
    link.href = ROUTES.chat + "?id=" + encodeURIComponent(conversationId);
    link.textContent = "Open the conversation";
    answerSuccess.appendChild(link);
  }

  await loadRequests();
}

async function init() {
  const profile = await setupPage([ROLES.ARTIST], ROUTES.artistCommissionInbox);
  if (!profile) return;

  document.getElementById("profile-editor-link").href = ROUTES.artistEditProfile;
  await loadRequests();
}

init();
