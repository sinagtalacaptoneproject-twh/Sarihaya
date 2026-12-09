// ============================================================
// My Commissions (buyers): the requests the buyer sent, with their status
// ============================================================
import { setupPage } from "../components/pageSetup.js";
import { createCommissionDetails } from "../components/commissionDetails.js";
import { getMyCommissionRequests, cancelCommissionRequest } from "../services/commissionService.js";
import { ROLES, ROUTES } from "../config/constants.js";

const list = document.getElementById("request-list");
const status = document.getElementById("list-status");
const errorMessage = document.getElementById("list-error");

// Build one request card with its actions.
function createRequestItem(request) {
  const item = document.createElement("li");
  item.className = "request-card";

  const title = document.createElement("h2");
  title.textContent = request.title;
  item.appendChild(title);

  const artist = document.createElement("p");
  artist.append("To: ");
  const artistLink = document.createElement("a");
  artistLink.href = ROUTES.artistProfile + "?id=" + encodeURIComponent(request.artist_id);
  artistLink.textContent = request.artist_name || "Unknown artist";
  artist.appendChild(artistLink);
  item.appendChild(artist);

  item.appendChild(createCommissionDetails(request));

  if (request.status === "pending") {
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "btn btn-secondary";
    cancel.textContent = "Cancel request";
    cancel.setAttribute("aria-label", "Cancel request " + request.title);
    cancel.addEventListener("click", () => handleCancel(request, cancel));
    item.appendChild(cancel);
  }

  if (["accepted", "in_progress", "completed"].includes(request.status)) {
    const updates = document.createElement("a");
    updates.className = "btn btn-primary";
    updates.href = ROUTES.commissionUpdates + "?id=" + encodeURIComponent(request.id);
    updates.textContent = "View progress updates";
    updates.setAttribute("aria-label", "View progress updates for " + request.title);
    item.appendChild(updates);
  }

  if (request.status === "accepted" || request.status === "in_progress") {
    const chat = document.createElement("a");
    chat.className = "btn btn-secondary";
    chat.href = ROUTES.chat + "?artist=" + encodeURIComponent(request.artist_id);
    chat.textContent = "Open the conversation";
    item.appendChild(chat);
  }

  return item;
}

async function loadRequests() {
  errorMessage.textContent = "";
  const { requests, error } = await getMyCommissionRequests();

  if (error) {
    status.textContent = "";
    errorMessage.textContent = error;
    return;
  }

  list.replaceChildren(...requests.map(createRequestItem));
  status.textContent = requests.length === 0
    ? "You have not sent any commission requests yet."
    : requests.length + " request(s).";
}

async function handleCancel(request, button) {
  if (!window.confirm('Cancel your request "' + request.title + '"?')) return;

  button.disabled = true;
  const { error } = await cancelCommissionRequest(request.id);

  if (error) {
    errorMessage.textContent = error;
    button.disabled = false;
    return;
  }
  window.dispatchEvent(new Event("commissions-changed"));
  await loadRequests();
}

async function init() {
  // Artists and admins are sent Home: only buyers send requests
  const profile = await setupPage([ROLES.BUYER]);
  if (!profile) return;

  document.getElementById("artists-link").href = ROUTES.artists;

  if (new URLSearchParams(window.location.search).get("sent") === "1") {
    document.getElementById("sent-message").textContent =
      "Your request was sent! You will get a message in your Messages when the artist answers.";
  }
  await loadRequests();
}

init();
