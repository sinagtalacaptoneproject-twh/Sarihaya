// ============================================================
// Messages: conversation list (left) and the open chat (right) on one page.
// Used by inbox.html and chat.html. Addresses still work:
//   ?id=<conversation id>   ?artist=<artist id> (buyers; a new chat starts with the first message)
//   ?buyer=<buyer id> (artists)
// The open chat and the list are refreshed every few seconds while the tab is visible.
// ============================================================
import { setupPage } from "../components/pageSetup.js";
import { createAvatarImage, applyAvatar } from "../components/avatar.js";
import {
  getMyConversations,
  getConversationById,
  findConversationWithArtist,
  findConversationWithBuyer,
  getMessages,
  getMessageImageUrls,
  sendMessage,
  markConversationRead,
} from "../services/messageService.js";
import { getPublicArtistProfile } from "../services/artistProfileService.js";
import { formatDateTime } from "../utils/formatters.js";
import { validateMessage, isValidUuid } from "../utils/validators.js";
import { ROLES, ROUTES } from "../config/constants.js";

const POLL_MS = 8000;
// Phones show a compact chat like a messaging app (time only, no names in every bubble)
const phoneQuery = window.matchMedia("(max-width: 640px)");
const PREVIEW_LENGTH = 80;
const $ = (id) => document.getElementById(id);

const layout = $("msg-layout");
const listEl = $("conversation-list");
const status = $("inbox-status");
const pageError = $("inbox-error");
const hint = $("inbox-hint");
const chatEmpty = $("chat-empty");
const chatPanel = $("chat-panel");
const chatError = $("chat-error");
const messageList = $("message-list");
const noMessages = $("no-messages");
const form = $("message-form");
const bodyInput = $("message-body");
const bodyError = $("message-error");
const formMessage = $("form-message");
const sendButton = $("send-button");
const replyBar = $("reply-bar");
const attachButton = $("attach-button");
const attachInput = $("attach-input");
const attachPreview = $("attach-preview");
const attachThumb = $("attach-thumb");

let myId = null;
let myRole = null;
let conversations = [];
let current = null; // { id (null for a new chat), buyerId, artistId, name, avatar }
let lastRenderKey = "";
let lastListKey = "";
let messagesById = new Map();   // messages of the open chat, so a reply can show the message it answers
let imageUrls = {};             // private picture path -> temporary link
let replyTo = null;             // message being replied to
let attachedFile = null;        // picture waiting to be sent
let attachedUrl = null;

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // before resizing; the saved copy is limited to 5 MB

/* ---------------- Conversation list ---------------- */

function createConversationItem(conversation) {
  const item = document.createElement("li");
  if (current && current.id === conversation.id) item.className = "is-active";

  // Their photo, or the default profile picture when they have not added one
  item.appendChild(createAvatarImage(conversation.other_avatar_url, "", "inbox-avatar"));

  const link = document.createElement("a");
  link.href = ROUTES.chat + "?id=" + encodeURIComponent(conversation.id);
  link.textContent = conversation.other_name || "Unknown user";
  if (current && current.id === conversation.id) link.setAttribute("aria-current", "true");
  link.addEventListener("click", (event) => {
    event.preventDefault();
    openConversation(toCurrent(conversation));
  });
  item.appendChild(link);

  if (conversation.unread_count > 0) {
    const unread = document.createElement("strong");
    unread.textContent = conversation.unread_count + " new";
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

function renderList(force = false) {
  const key = (current ? current.id : "") + "|" +
    conversations.map((c) => c.id + c.last_message_at + c.unread_count + (c.last_message || "")).join(",");
  if (!force && key === lastListKey) return;
  lastListKey = key;
  listEl.replaceChildren(...conversations.map(createConversationItem));

  hint.hidden = conversations.length > 0;
  if (conversations.length === 0) {
    status.textContent = "You have no messages yet.";
    hint.textContent = myRole === ROLES.BUYER
      ? "Open an artist's portfolio from the Artists page and choose \"Message this artist\" to start a conversation."
      : "When a buyer messages you, the conversation will appear here.";
  } else {
    status.textContent = conversations.length + " conversation(s).";
  }
}

async function refreshList(showError = false) {
  const { conversations: rows, error } = await getMyConversations();
  if (error) {
    if (showError) pageError.textContent = error;
    return;
  }
  conversations = rows;
  renderList();
}

/* ---------------- Messages ---------------- */

function dayLabel(value) {
  const date = new Date(value);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return "Today";
  if (date.toDateString() === yesterday.toDateString()) return "Yesterday";
  return date.toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" });
}

function createDayItem(value) {
  const item = document.createElement("li");
  item.className = "message-day";
  item.setAttribute("role", "separator");
  item.textContent = dayLabel(value);
  return item;
}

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
  link.href = myRole === ROLES.ARTIST ? ROUTES.artistCommissionInbox : ROUTES.myCommissions;
  link.textContent = myRole === ROLES.ARTIST ? "View commission requests" : "View my commission requests";
  item.appendChild(link);
  return item;
}

// What a message looks like in a short quote (reply bar and the quote inside a bubble)
function messageSnippet(message) {
  const text = (message.body || "").trim();
  if (text) return text.length > 90 ? text.slice(0, 90) + "..." : text;
  return message.image_path ? "Photo" : "";
}

function senderName(message) {
  return message.sender_id === myId ? "You" : current.name;
}

function createReplyQuote(message) {
  const original = messagesById.get(message.reply_to_id);
  const quote = document.createElement("div");
  quote.className = "message-quote";

  const who = document.createElement("p");
  who.className = "message-quote__name";
  const text = document.createElement("p");
  text.className = "message-quote__body";

  if (original) {
    who.textContent = senderName(original);
    text.textContent = messageSnippet(original);
  } else {
    who.textContent = "Reply";
    text.textContent = "Original message not available";
  }
  quote.append(who, text);
  return quote;
}

function createMessageImage(message) {
  const url = imageUrls[message.image_path];
  if (!url) {
    const missing = document.createElement("p");
    missing.className = "message-image-missing";
    missing.textContent = "Picture unavailable";
    return missing;
  }
  const link = document.createElement("a");
  link.className = "message-image-link";
  link.href = url;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.setAttribute("aria-label", "Open picture in a new tab");
  const image = document.createElement("img");
  image.className = "message-image";
  image.src = url;
  image.alt = "Picture sent by " + senderName(message).toLowerCase();
  image.loading = "lazy";
  link.appendChild(image);
  return link;
}

// Long messages show 6 lines, with a "Read more" button for the rest.
// The button is only shown once the message is in the page and really is longer than 6 lines.
function createReadMore(body) {
  body.classList.add("message-body--clamped");
  const button = document.createElement("button");
  button.type = "button";
  button.className = "message-readmore";
  button.textContent = "Read more";
  button.hidden = true;
  button.setAttribute("aria-expanded", "false");
  button.addEventListener("click", () => {
    const open = body.classList.toggle("message-body--clamped") === false;
    button.textContent = open ? "Show less" : "Read more";
    button.setAttribute("aria-expanded", String(open));
  });
  const check = () => {
    if (!body.classList.contains("message-body--clamped")) return;
    button.hidden = body.scrollHeight <= body.clientHeight + 1;
  };
  // Wait until the bubble is laid out; measure again if the chat is resized (rotating a phone, text size)
  window.requestAnimationFrame(() => {
    check();
    if (window.ResizeObserver) new ResizeObserver(check).observe(body);
  });
  return button;
}

function createMessageItem(message) {
  if (message.kind === "commission_accepted" || message.kind === "commission_declined") {
    return createCommissionUpdateItem(message);
  }
  const mine = message.sender_id === myId;
  const item = document.createElement("li");
  item.className = mine ? "message message--mine" : "message message--theirs";

  if (message.reply_to_id) item.appendChild(createReplyQuote(message));
  if (message.image_path) item.appendChild(createMessageImage(message));

  if ((message.body || "").trim()) {
    const body = document.createElement("p");
    body.className = "message-body";
    // The text sits in an inner span so the 6-line clamp is not affected by the bubble's padding
    const text = document.createElement("span");
    text.className = "message-text";
    text.textContent = message.body;
    body.appendChild(text);
    item.appendChild(body);
    item.appendChild(createReadMore(text));
  }

  const meta = document.createElement("p");
  meta.className = "message-meta";
  const time = new Date(message.created_at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  const ticks = message.read_at ? "Read ✓✓" : "Sent ✓"; // two ticks once the other person has read it
  if (phoneQuery.matches) {
    meta.textContent = mine ? time + " " + ticks : time;
  } else if (mine) {
    meta.textContent = time + " · " + ticks;
  } else {
    meta.textContent = current.name + " · " + time;
  }
  item.appendChild(meta);

  // Reply arrow: hidden until the message is hovered, focused or long-pressed
  const reply = document.createElement("button");
  reply.type = "button";
  reply.className = "message-reply-btn";
  reply.setAttribute("aria-label", "Reply to this message");
  reply.appendChild(createReplyIcon());
  reply.addEventListener("click", () => {
    hideReplyButtons();
    startReply(message);
  });
  item.appendChild(reply);
  return item;
}

function createReplyIcon() {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "18");
  svg.setAttribute("height", "18");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  const head = document.createElementNS(ns, "polyline");
  head.setAttribute("points", "9 14 4 9 9 4");
  const tail = document.createElementNS(ns, "path");
  tail.setAttribute("d", "M20 20v-7a4 4 0 0 0-4-4H4");
  svg.append(head, tail);
  return svg;
}

/* Long press (touch screens) shows the reply arrow. Mouse users just hover. */
const LONG_PRESS_MS = 450;
let pressTimer = null;
let pressItem = null;

function hideReplyButtons() {
  if (pressItem) pressItem.classList.remove("show-reply");
  pressItem = null;
}

function setupLongPress() {
  messageList.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "mouse") return;
    const item = event.target.closest(".message--mine, .message--theirs");
    if (!item) { hideReplyButtons(); return; }
    if (event.target.closest(".message-reply-btn")) return;
    window.clearTimeout(pressTimer);
    pressTimer = window.setTimeout(() => {
      hideReplyButtons();
      item.classList.add("show-reply");
      pressItem = item;
    }, LONG_PRESS_MS);
  });
  ["pointerup", "pointercancel", "pointermove"].forEach((name) =>
    messageList.addEventListener(name, () => window.clearTimeout(pressTimer)));
  // The long press should not also open the phone's text menu
  messageList.addEventListener("contextmenu", (event) => {
    if (pressItem) event.preventDefault();
  });
  document.addEventListener("pointerdown", (event) => {
    if (pressItem && !pressItem.contains(event.target)) hideReplyButtons();
  });
}

/* ---------------- Reply and picture in the message box ---------------- */

function startReply(message) {
  replyTo = message;
  $("reply-bar-name").textContent = "Replying to " + senderName(message);
  $("reply-bar-body").textContent = messageSnippet(message);
  replyBar.hidden = false;
  bodyInput.focus();
}

function cancelReply() {
  replyTo = null;
  replyBar.hidden = true;
}

function clearAttachment() {
  if (attachedUrl) URL.revokeObjectURL(attachedUrl);
  attachedFile = null;
  attachedUrl = null;
  attachInput.value = "";
  attachPreview.hidden = true;
  attachThumb.removeAttribute("src");
}

function handleAttach() {
  const file = attachInput.files && attachInput.files[0];
  if (!file) return;
  formMessage.textContent = "";
  if (!IMAGE_TYPES.includes(file.type)) {
    formMessage.textContent = "Choose a JPG, PNG or WebP picture.";
    attachInput.value = "";
    return;
  }
  if (file.size > MAX_IMAGE_BYTES) {
    formMessage.textContent = "That picture is too large. Choose one under 10 MB.";
    attachInput.value = "";
    return;
  }
  if (attachedUrl) URL.revokeObjectURL(attachedUrl);
  attachedFile = file;
  attachedUrl = URL.createObjectURL(file);
  attachThumb.src = attachedUrl;
  attachPreview.hidden = false;
}

async function refreshMessages(scrollToEnd = false) {
  const chat = current;
  if (!chat || !chat.id) return;

  const { messages, error } = await getMessages(chat.id);
  if (chat !== current) return; // the person opened another chat meanwhile
  if (error) {
    if (!lastRenderKey) chatError.textContent = error;
    return;
  }

  // Pictures are private: get temporary links for the ones we do not have yet
  const missingPaths = messages.filter((m) => m.image_path && !imageUrls[m.image_path]).map((m) => m.image_path);
  if (missingPaths.length > 0) {
    const { urls } = await getMessageImageUrls(missingPaths);
    if (chat !== current) return;
    Object.assign(imageUrls, urls);
  }
  messagesById = new Map(messages.map((m) => [m.id, m]));

  const last = messages[messages.length - 1];
  const key = messages.length + ":" + (last ? last.id : "") + ":" +
    messages.map((m) => (m.read_at ? "1" : "0") + (m.image_path && imageUrls[m.image_path] ? "p" : "")).join("");
  if (key !== lastRenderKey) {
    lastRenderKey = key;
    const items = [];
    let day = "";
    messages.forEach((m) => {
      const label = new Date(m.created_at).toDateString();
      if (label !== day) { day = label; items.push(createDayItem(m.created_at)); }
      items.push(createMessageItem(m));
    });
    messageList.replaceChildren(...items);
    noMessages.hidden = messages.length > 0;
    if (scrollToEnd) messageList.scrollTop = messageList.scrollHeight;
  }

  if (messages.some((m) => m.sender_id !== myId && !m.read_at)) {
    await markConversationRead(chat.id);
    await refreshList();
  }
}

/* ---------------- Opening and closing a chat ---------------- */

function toCurrent(conversation) {
  return {
    id: conversation.id,
    buyerId: conversation.buyer_id,
    artistId: conversation.artist_id,
    name: conversation.other_name || (myRole === ROLES.BUYER ? "this artist" : "this customer"),
    avatar: conversation.other_avatar_url,
  };
}

async function openConversation(chat) {
  current = chat;
  lastRenderKey = "";
  messagesById = new Map();
  cancelReply();
  clearAttachment();
  chatError.textContent = "";
  formMessage.textContent = "";
  bodyError.textContent = "";

  $("chat-title").textContent = chat.name;
  $("chat-sub").textContent = myRole === ROLES.BUYER ? "Artist" : "Customer";
  $("chat-initial").textContent = chat.name.charAt(0).toUpperCase();
  // Their photo, or the default profile picture when they have not added one
  applyAvatar($("chat-avatar"), chat.avatar, "Profile photo of " + chat.name);
  $("chat-initial").hidden = true;

  const shop = $("visit-shop");
  shop.hidden = !(myRole === ROLES.BUYER && chat.artistId);
  if (!shop.hidden) shop.href = ROUTES.artistProfile + "?id=" + encodeURIComponent(chat.artistId);

  document.title = "Chat with " + chat.name + " | Sarihaya";
  chatEmpty.hidden = true;
  chatPanel.hidden = false;
  layout.classList.add("is-chat-open");
  document.body.classList.add("chat-open"); // phones: full-screen chat with the back arrow on top
  messageList.replaceChildren();
  noMessages.hidden = true;
  if (chat.id) window.history.replaceState(null, "", ROUTES.chat + "?id=" + encodeURIComponent(chat.id));

  renderList(true);
  if (chat.id) await refreshMessages(true);
  else noMessages.hidden = false;
}

function closeChat() {
  current = null;
  chatPanel.hidden = true;
  chatEmpty.hidden = false;
  layout.classList.remove("is-chat-open");
  document.body.classList.remove("chat-open");
  document.title = "Messages | Sarihaya";
  window.history.replaceState(null, "", ROUTES.inbox);
  renderList(true);
}

/* ---------------- Sending ---------------- */

async function handleSend(event) {
  event.preventDefault();
  if (!current) return;
  bodyError.textContent = "";
  formMessage.textContent = "";
  bodyInput.removeAttribute("aria-invalid");

  const body = bodyInput.value.trim();
  // A picture can be sent without any text
  const problem = attachedFile ? (body ? validateMessage(body) : "") : validateMessage(body);
  if (problem) {
    bodyError.textContent = problem;
    bodyInput.setAttribute("aria-invalid", "true");
    return;
  }

  const chat = current;
  sendButton.disabled = true;
  sendButton.textContent = "Sending...";
  const result = await sendMessage({
    conversationId: chat.id,
    artistId: chat.artistId,
    body,
    replyToId: replyTo ? replyTo.id : null,
    imageFile: attachedFile,
  });
  sendButton.disabled = false;
  sendButton.textContent = "Send";

  if (result.conversationId && !chat.id) {
    chat.id = result.conversationId; // the first message created the conversation
    window.history.replaceState(null, "", ROUTES.chat + "?id=" + encodeURIComponent(chat.id));
  }
  if (result.error) {
    formMessage.textContent = result.error;
    return;
  }

  bodyInput.value = "";
  cancelReply();
  clearAttachment();
  await refreshList();
  renderList(true);
  await refreshMessages(true);
  bodyInput.focus();
}

/* ---------------- Start ---------------- */

async function openFromAddress(profile) {
  const params = new URLSearchParams(window.location.search);
  const idParam = params.get("id");
  const artistParam = params.get("artist");
  const buyerParam = params.get("buyer");

  if (isValidUuid(idParam)) {
    const known = conversations.find((c) => c.id === idParam);
    if (known) return openConversation(toCurrent(known));
    const { conversation, error } = await getConversationById(idParam);
    if (error) { pageError.textContent = error; return; }
    if (!conversation) { pageError.textContent = "This conversation could not be found."; return; }
    return openConversation(toCurrent(conversation));
  }

  if (isValidUuid(artistParam)) {
    if (profile.role !== ROLES.BUYER) { pageError.textContent = "Only buyers can start a conversation with an artist."; return; }
    const { conversation, error } = await findConversationWithArtist(artistParam);
    if (error) { pageError.textContent = error; return; }
    if (conversation) return openConversation(toCurrent(conversation));
    // No conversation yet: it is created when the first message is sent
    const { artist, error: artistError } = await getPublicArtistProfile(artistParam);
    if (artistError) { pageError.textContent = artistError; return; }
    if (!artist) { pageError.textContent = "This artist could not be found."; return; }
    return openConversation({ id: null, buyerId: myId, artistId: artist.id, name: artist.full_name || "this artist", avatar: artist.avatar_url });
  }

  if (isValidUuid(buyerParam) && profile.role === ROLES.ARTIST) {
    const { conversation, error } = await findConversationWithBuyer(buyerParam);
    if (error) { pageError.textContent = error; return; }
    if (!conversation) { pageError.textContent = "There is no conversation with this customer yet."; return; }
    return openConversation(toCurrent(conversation));
  }

  // On a wide screen the newest conversation opens by itself; on a phone the list comes first
  if (conversations.length > 0 && window.matchMedia("(min-width: 801px)").matches) {
    return openConversation(toCurrent(conversations[0]));
  }
}

async function init() {
  // Admins have no messages: they are redirected to their own page
  const profile = await setupPage([ROLES.BUYER, ROLES.ARTIST], ROUTES.inbox);
  if (!profile) return;
  myId = profile.id;
  myRole = profile.role;

  await refreshList(true);
  renderList(true);

  $("back-link").addEventListener("click", closeChat);
  // The back arrow in the phone header goes back to the list of conversations
  const phoneBack = document.querySelector(".m-back-btn");
  if (phoneBack) phoneBack.addEventListener("click", closeChat);
  form.addEventListener("submit", handleSend);
  $("reply-cancel").addEventListener("click", cancelReply);
  setupLongPress();
  attachButton.addEventListener("click", () => attachInput.click());
  attachInput.addEventListener("change", handleAttach);
  $("attach-remove").addEventListener("click", clearAttachment);
  // Enter sends, Shift+Enter adds a new line
  bodyInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      form.requestSubmit();
    }
  });

  await openFromAddress(profile);

  window.setInterval(() => {
    if (document.hidden) return;
    refreshList();
    refreshMessages();
  }, POLL_MS);
}

init();
