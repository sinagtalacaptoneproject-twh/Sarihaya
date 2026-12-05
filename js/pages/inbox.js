// ============================================================
// Inbox: the logged-in buyer's or artist's list of conversations
// ============================================================
import { setupPage } from "../components/pageSetup.js";
import { isSafeImageUrl } from "../components/artworkCard.js";
import { getMyConversations } from "../services/messageService.js";
import { formatDateTime } from "../utils/formatters.js";
import { ROLES, ROUTES } from "../config/constants.js";

const PREVIEW_LENGTH = 80;

// Build one conversation row (textContent keeps names and messages safe from HTML injection).
function createConversationItem(conversation) {
  const item = document.createElement("li");

  // The other person's photo (decorative: their name is shown next to it)
  if (isSafeImageUrl(conversation.other_avatar_url)) {
    const photo = document.createElement("img");
    photo.src = conversation.other_avatar_url;
    photo.alt = "";
    photo.loading = "lazy";
    photo.className = "inbox-avatar";
    item.appendChild(photo);
  }

  const link = document.createElement("a");
  link.href = ROUTES.chat + "?id=" + encodeURIComponent(conversation.id);
  link.textContent = conversation.other_name || "Unknown user";
  item.appendChild(link);

  if (conversation.unread_count > 0) {
    const unread = document.createElement("strong");
    unread.textContent = " (" + conversation.unread_count + " new)";
    item.appendChild(unread);
  }

  if (conversation.last_message) {
    const preview = document.createElement("p");
    const text = conversation.last_message;
    preview.textContent = text.length > PREVIEW_LENGTH ? text.slice(0, PREVIEW_LENGTH) + "..." : text;
    item.appendChild(preview);
  }

  const time = document.createElement("p");
  time.textContent = formatDateTime(conversation.last_message_at);
  item.appendChild(time);

  return item;
}

async function init() {
  // Admins have no messages: they are redirected to their own page
  const profile = await setupPage([ROLES.BUYER, ROLES.ARTIST]);
  if (!profile) return;

  const status = document.getElementById("inbox-status");
  const errorMessage = document.getElementById("inbox-error");
  const hint = document.getElementById("inbox-hint");

  const { conversations, error } = await getMyConversations();

  if (error) {
    status.textContent = "";
    errorMessage.textContent = error;
    return;
  }

  document.getElementById("conversation-list").replaceChildren(...conversations.map(createConversationItem));

  if (conversations.length === 0) {
    status.textContent = "You have no messages yet.";
    hint.hidden = false;
    if (profile.role === ROLES.BUYER) {
      hint.textContent = "Open an artist's portfolio from the Artists page and choose \"Message this artist\" to start a conversation.";
    } else {
      hint.textContent = "When a buyer messages you, the conversation will appear here.";
    }
  } else {
    status.textContent = conversations.length + " conversation(s).";
  }
}

init();
