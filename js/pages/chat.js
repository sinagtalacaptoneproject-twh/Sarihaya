// ============================================================
// Chat page: one conversation between a buyer and an artist.
//   chat.html?id=<conversation id>   opens an existing conversation
//   chat.html?artist=<artist id>     (buyers) opens the conversation with that artist,
//                                    or starts a new one when the first message is sent
// New messages are checked every few seconds while the page is open.
// ============================================================
import { setupPage } from "../components/pageSetup.js";
import {
  getConversationById,
  findConversationWithArtist,
  findConversationWithBuyer,
  getMessages,
  sendMessage,
  markConversationRead,
} from "../services/messageService.js";
import { isSafeImageUrl } from "../components/artworkCard.js";
import { getPublicArtistProfile } from "../services/artistProfileService.js";
import { formatDateTime } from "../utils/formatters.js";
import { validateMessage, isValidUuid } from "../utils/validators.js";
import { ROLES, ROUTES } from "../config/constants.js";

const POLL_MS = 8000;

const status = document.getElementById("chat-status");
const errorMessage = document.getElementById("chat-error");
const chatArea = document.getElementById("chat-area");
const list = document.getElementById("message-list");
const noMessages = document.getElementById("no-messages");
const form = document.getElementById("message-form");
const bodyInput = document.getElementById("message-body");
const bodyError = document.getElementById("message-error");
const formMessage = document.getElementById("form-message");
const sendButton = document.getElementById("send-button");

let myId = null;
let myRole = null;
let otherName = "";
let otherAvatarUrl = null;
let conversationId = null; // null until the first message is sent in a new conversation
let artistId = null;       // only used to start a new conversation
let lastRenderKey = "";

// Show an error instead of the chat.
function showFatalError(message) {
  status.textContent = "";
  errorMessage.textContent = message;
}

// Build a highlighted card for commission updates ("accepted" or "declined") posted by the system.
function createCommissionUpdateItem(message) {
  const accepted = message.kind === "commission_accepted";
  const item = document.createElement("li");
  item.className = accepted ? "message message--system message--accepted" : "message message--system";

  const heading = document.createElement("p");
  heading.className = "message-heading";
  heading.textContent = accepted ? "Commission accepted" : "Commission update";
  item.appendChild(heading);

  const body = document.createElement("p");
  body.className = "message-body";
  body.textContent = message.body;
  item.appendChild(body);

  const meta = document.createElement("p");
  meta.className = "message-meta";
  meta.textContent = formatDateTime(message.created_at);
  item.appendChild(meta);

  const link = document.createElement("a");
  link.href = myRole === ROLES.ARTIST ? ROUTES.artistCommissions : ROUTES.myCommissions;
  link.textContent = myRole === ROLES.ARTIST ? "View commission requests" : "View my commission requests";
  item.appendChild(link);

  return item;
}

// Build one message bubble (textContent keeps message text safe from HTML injection).
function createMessageItem(message) {
  if (message.kind === "commission_accepted" || message.kind === "commission_declined") {
    return createCommissionUpdateItem(message);
  }

  const mine = message.sender_id === myId;
  const item = document.createElement("li");
  item.className = mine ? "message message--mine" : "message message--theirs";

  const meta = document.createElement("p");
  meta.className = "message-meta";
  let metaText = (mine ? "You" : otherName) + " · " + formatDateTime(message.created_at);
  if (mine && message.read_at) metaText += " · Seen";
  meta.textContent = metaText;
  item.appendChild(meta);

  const body = document.createElement("p");
  body.className = "message-body";
  body.textContent = message.body;
  item.appendChild(body);

  return item;
}

// Load messages and redraw only when something changed.
async function refreshMessages(scrollToEnd = false) {
  if (!conversationId) return;

  const { messages, error } = await getMessages(conversationId);
  if (error) {
    if (!lastRenderKey) formMessage.textContent = error; // only complain on first load
    return;
  }

  const last = messages[messages.length - 1];
  const readStates = messages.map((m) => (m.read_at ? "1" : "0")).join("");
  const key = messages.length + ":" + (last ? last.id : "") + ":" + readStates;

  if (key !== lastRenderKey) {
    lastRenderKey = key;
    list.replaceChildren(...messages.map(createMessageItem));
    noMessages.hidden = messages.length > 0;
    if (scrollToEnd && list.lastElementChild) list.lastElementChild.scrollIntoView({ block: "end" });
  }

  // Messages from the other person that are still unread
  const hasUnread = messages.some((m) => m.sender_id !== myId && !m.read_at);
  if (hasUnread) await markConversationRead(conversationId);
}

async function handleSend(event) {
  event.preventDefault();
  bodyError.textContent = "";
  formMessage.textContent = "";
  bodyInput.removeAttribute("aria-invalid");

  const body = bodyInput.value.trim();

  // 1. Validate before sending
  const problem = validateMessage(body);
  if (problem) {
    bodyError.textContent = problem;
    bodyInput.setAttribute("aria-invalid", "true");
    return;
  }

  // 2. Send
  sendButton.disabled = true;
  sendButton.textContent = "Sending...";

  const result = await sendMessage({ conversationId, artistId, body });

  sendButton.disabled = false;
  sendButton.textContent = "Send Message";

  if (result.conversationId && !conversationId) {
    // The first message created the conversation: keep using it from now on
    conversationId = result.conversationId;
    window.history.replaceState(null, "", ROUTES.chat + "?id=" + encodeURIComponent(conversationId));
  }

  if (result.error) {
    formMessage.textContent = result.error;
    return;
  }

  bodyInput.value = "";
  await refreshMessages(true);
  bodyInput.focus();
}

async function init() {
  // Admins have no messages: they are redirected to their own page
  const profile = await setupPage([ROLES.BUYER, ROLES.ARTIST], ROUTES.inbox);
  if (!profile) return;

  myId = profile.id;
  myRole = profile.role;
  document.getElementById("back-link").href = ROUTES.inbox;

  const params = new URLSearchParams(window.location.search);
  const idParam = params.get("id");
  const artistParam = params.get("artist");
  const buyerParam = params.get("buyer");

  // Work out which conversation to show
  if (isValidUuid(idParam)) {
    const { conversation, error } = await getConversationById(idParam);
    if (error) return showFatalError(error);
    if (!conversation) return showFatalError("This conversation could not be found.");
    conversationId = conversation.id;
    otherName = conversation.other_name || "Unknown user";
    otherAvatarUrl = conversation.other_avatar_url;
  } else if (isValidUuid(artistParam)) {
    if (profile.role !== ROLES.BUYER) return showFatalError("Only buyers can start a conversation with an artist.");

    const { conversation, error } = await findConversationWithArtist(artistParam);
    if (error) return showFatalError(error);

    if (conversation) {
      conversationId = conversation.id;
      otherName = conversation.other_name || "this artist";
      otherAvatarUrl = conversation.other_avatar_url;
    } else {
      // No conversation yet: it is created when the first message is sent
      const { artist, error: artistError } = await getPublicArtistProfile(artistParam);
      if (artistError) return showFatalError(artistError);
      if (!artist) return showFatalError("This artist could not be found.");
      artistId = artist.id;
      otherName = artist.full_name || "this artist";
      otherAvatarUrl = artist.avatar_url;
    }
  } else if (isValidUuid(buyerParam) && profile.role === ROLES.ARTIST) {
    // Artists open the chat with a customer from the Orders page
    const { conversation, error } = await findConversationWithBuyer(buyerParam);
    if (error) return showFatalError(error);
    if (!conversation) return showFatalError("There is no conversation with this customer yet.");
    conversationId = conversation.id;
    otherName = conversation.other_name || "this customer";
    otherAvatarUrl = conversation.other_avatar_url;
  } else {
    return showFatalError("No conversation was selected. Please open one from your Messages.");
  }

  document.title = "Chat with " + otherName + " | Sarihaya";
  document.getElementById("chat-title").textContent = "Conversation with " + otherName;
  if (isSafeImageUrl(otherAvatarUrl)) {
    const avatar = document.getElementById("chat-avatar");
    avatar.src = otherAvatarUrl;
    avatar.alt = "Profile photo of " + otherName;
    avatar.hidden = false;
  }
  status.textContent = "";
  chatArea.hidden = false;
  form.addEventListener("submit", handleSend);

  if (conversationId) {
    await refreshMessages(true);
  } else {
    noMessages.hidden = false;
  }

  // Check for new messages every few seconds while the tab is visible
  window.setInterval(() => {
    if (!document.hidden) refreshMessages();
  }, POLL_MS);
}

init();
