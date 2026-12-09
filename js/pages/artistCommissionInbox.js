// ============================================================
// Commission Requests (artists): read incoming requests, then accept or decline.
// Accepting posts a message in the customer's Messages saying the artist is willing to cooperate.
// Same look and behaviour as the artist Orders page: filter tabs, cards, dialogs instead of
// the browser's plain confirm/prompt boxes, and a toast after each answer.
// Everything saves quietly: no full-screen loading, no page change.
// ============================================================
import { setupPage } from "../components/pageSetup.js";
import { showToast } from "../components/toast.js";
import { isSafeImageUrl } from "../components/artworkCard.js";
import { getIncomingCommissionRequests, respondToCommission, cancelCommission, postCommissionUpdate, getCommissionUpdates, getReferenceImageUrls } from "../services/commissionService.js";
import { formatPrice, formatDate, formatDateTime } from "../utils/formatters.js";
import { validateResponseNote } from "../utils/validators.js";
import { COMMISSION_STATUS_LABELS, getCategoryLabel, getCommissionUpdatesUrl, ROLES, ROUTES } from "../config/constants.js";

const list = document.getElementById("request-list");
const status = document.getElementById("list-status");
const errorMessage = document.getElementById("list-error");
const filterTabs = document.getElementById("request-filter");
const emptyState = document.getElementById("empty-state");

// The shared label says "Waiting for the artist", which reads oddly to the artist themself.
const STATUS_LABELS = { ...COMMISSION_STATUS_LABELS, pending: "Waiting for your answer" };

const OPEN_STATUSES = ["accepted", "in_progress"];
const MAX_PICTURES = 3;
const FILTERS = {
  all: () => true,
  pending: (r) => r.status === "pending",
  active: (r) => OPEN_STATUSES.includes(r.status),
  completed: (r) => r.status === "completed",
  closed: (r) => ["declined", "cancelled"].includes(r.status),
};

let allRequests = [];
let currentFilter = "all";

// Small helper that builds elements (textContent only, so request text can never inject HTML).
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function pill(className, text) {
  return el("span", "ac-pill " + className, text);
}

function addDetail(parent, label, value, className) {
  if (!value) return;
  const group = el("div");
  group.append(el("dt", "", label), el("dd", className || "", value));
  parent.appendChild(group);
}

// "Due in 3 days" / "Due today" / "Overdue by 2 days" for requests that are still open.
// Returns { text, late } or null when there is nothing worth flagging.
function getDueInfo(request) {
  if (!request.deadline || !["pending", ...OPEN_STATUSES].includes(request.status)) return null;
  const [year, month, day] = String(request.deadline).split("-").map(Number);
  const due = new Date(year, month - 1, day);
  if (Number.isNaN(due.getTime())) return null;

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const days = Math.round((due - today) / 86400000);

  if (days < 0) return { text: "Overdue by " + Math.abs(days) + (days === -1 ? " day" : " days"), late: true };
  if (days === 0) return { text: "Due today", late: false };
  if (days <= 7) return { text: "Due in " + days + (days === 1 ? " day" : " days"), late: false };
  return null;
}

// Reference pictures are private, so links are only created when the artist asks to see them.
function createReferences(request) {
  const count = request.image_paths ? request.image_paths.length : 0;
  if (count === 0) return null;

  const area = el("div", "ac-refs");
  const button = el("button", "btn btn-secondary", "Show reference images (" + count + ")");
  button.type = "button";
  button.setAttribute("aria-label", "Show " + count + " reference images for " + request.title);

  const message = el("p", "field-error");
  message.setAttribute("role", "alert");
  const gallery = el("ul", "ac-gallery");

  button.addEventListener("click", async () => {
    button.disabled = true;
    message.textContent = "";
    const { urls, error } = await getReferenceImageUrls(request.image_paths);
    button.disabled = false;
    if (error) { message.textContent = error; return; }

    gallery.replaceChildren(
      ...urls.filter(isSafeImageUrl).map((url, index) => {
        const item = el("li");
        const link = document.createElement("a");
        link.href = url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        const image = document.createElement("img");
        image.src = url;
        image.alt = "Reference image " + (index + 1) + " for " + request.title + " (opens full size)";
        link.appendChild(image);
        item.appendChild(link);
        return item;
      })
    );
    button.hidden = true;
  });

  area.append(button, message, gallery);
  return area;
}

function addButton(parent, label, className, ariaSuffix, onClick) {
  const button = el("button", "btn " + className, label);
  button.type = "button";
  button.setAttribute("aria-label", label + " " + ariaSuffix);
  button.addEventListener("click", () => onClick(button));
  parent.appendChild(button);
}

// Build one request card.
function createRequestCard(request) {
  const isClosed = ["declined", "cancelled"].includes(request.status);
  const card = el("li", "ac-card" + (request.status === "pending" ? " ac-card--new" : "") + (isClosed ? " ac-card--closed" : ""));

  // Header: title, customer and date, status badges
  const head = el("div", "ac-card-head");
  const titleWrap = el("div", "ac-title-wrap");
  titleWrap.append(
    el("h2", "ac-title", request.title),
    el("p", "ac-from", "From " + (request.buyer_name || "A customer") + ", sent " + formatDateTime(request.created_at))
  );
  const badges = el("div", "ac-badges");
  badges.appendChild(pill("ac-pill--" + request.status, STATUS_LABELS[request.status] || request.status));
  const due = getDueInfo(request);
  if (due) badges.appendChild(pill(due.late ? "ac-pill--late" : "ac-pill--due", due.text));
  head.append(titleWrap, badges);

  // Body: what the customer wants | practical details
  const body = el("div", "ac-card-body");

  const wants = el("section", "ac-section");
  wants.setAttribute("aria-label", "What the customer wants for " + request.title);
  wants.appendChild(el("h3", "ac-section-title", "What the customer wants"));
  wants.appendChild(el("p", "ac-description", request.description || "No description given."));
  const wantsDetails = el("dl", "ac-details");
  addDetail(wantsDetails, "Size", request.size_details);
  addDetail(wantsDetails, "Extra notes", request.extra_notes, "ac-note");
  if (wantsDetails.children.length > 0) wants.appendChild(wantsDetails);
  const references = createReferences(request);
  if (references) wants.appendChild(references);

  const info = el("section", "ac-section");
  info.setAttribute("aria-label", "Details for " + request.title);
  info.appendChild(el("h3", "ac-section-title", "Details"));
  const details = el("dl", "ac-details");
  addDetail(details, "Category", getCategoryLabel(request.category));
  addDetail(details, "Needed by", request.deadline ? formatDate(request.deadline) : "No deadline");
  addDetail(details, "Delivery location", request.delivery_location);
  if (request.responded_at) addDetail(details, "Answered", formatDateTime(request.responded_at));
  if (request.response_note) {
    const accepted = ["accepted", "in_progress", "completed"].includes(request.status);
    addDetail(details, accepted ? "Your note to the customer" : "Reason you gave", request.response_note, accepted ? "ac-note" : "ac-reason");
  }
  info.appendChild(details);
  body.append(wants, info);

  // Footer: budget and the buttons that fit the status
  const foot = el("div", "ac-card-foot");
  const budget = el("p", "ac-budget");
  budget.append(el("span", "", "Budget"), el("strong", "", formatPrice(request.budget)));

  const actions = el("div", "ac-actions");
  const target = "for " + request.title;
  if (request.status === "pending") {
    addButton(actions, "Accept", "btn-primary", target, () => handleAnswer(request, true));
    addButton(actions, "Decline", "btn-secondary btn-decline", target, () => handleAnswer(request, false));
  }

  // Accepted commissions: post a progress update right here (a dialog, no page change)
  if (OPEN_STATUSES.includes(request.status)) {
    addButton(actions, "Post progress update", "btn-primary", target, () => handlePostUpdate(request));
    addButton(actions, "Cancel commission", "btn-secondary btn-decline", target, () => handleCancel(request));
  }
  // Finished commissions cannot take new posts, so they link to that one commission's updates
  if (request.status === "completed") {
    const timeline = el("a", "btn btn-secondary", "View updates");
    timeline.href = getCommissionUpdatesUrl(request.id);
    timeline.setAttribute("aria-label", "View updates " + target);
    actions.appendChild(timeline);
  }

  // A conversation exists once the request has been answered
  if (["accepted", "in_progress", "completed", "declined"].includes(request.status) || (request.status === "cancelled" && request.responded_at)) {
    const message = el("a", "btn btn-secondary", "Message the customer");
    message.href = ROUTES.chat + "?buyer=" + encodeURIComponent(request.buyer_id);
    actions.appendChild(message);
  }

  foot.append(budget, actions);
  card.append(head, body, foot);
  return card;
}

// ---------- Filters and counts ----------
function updateCounts() {
  Object.keys(FILTERS).forEach((key) => {
    const badge = filterTabs.querySelector('[data-count="' + key + '"]');
    if (!badge) return;
    const total = allRequests.filter(FILTERS[key]).length;
    badge.textContent = total;
    badge.classList.toggle("ac-tab-count--alert", key === "pending" && total > 0);
  });
}

const EMPTY_TEXT = {
  all: ["No commission requests yet", 'When a customer asks you for a custom artwork it will appear here. Make sure "I am open for commissions" is ticked in your <profile>.'],
  pending: ["Nothing is waiting for you", "You have answered every request. Well done."],
  active: ["No commissions in progress", "Accepted commissions show up here until you mark them as completed or cancel them."],
  completed: ["No completed commissions yet", "Finished commissions will be listed here."],
  closed: ["No declined or cancelled requests", "Requests you decline, or that customers cancel, will be listed here."],
};

function renderList() {
  const visible = allRequests.filter(FILTERS[currentFilter]);
  // Requests waiting for an answer come first (the list is already newest first)
  const waiting = visible.filter((r) => r.status === "pending");
  const answered = visible.filter((r) => r.status !== "pending");
  list.replaceChildren(...[...waiting, ...answered].map(createRequestCard));

  const isEmpty = visible.length === 0;
  emptyState.hidden = !isEmpty;
  if (isEmpty) {
    const [title, text] = EMPTY_TEXT[currentFilter];
    document.getElementById("empty-title").textContent = title;
    const paragraph = document.getElementById("empty-text");
    paragraph.replaceChildren();
    const [before, after] = text.split("<profile>");
    paragraph.append(before);
    if (after !== undefined) {
      const link = el("a", "", "public profile");
      link.href = ROUTES.artistEditProfile;
      paragraph.append(link, after);
    }
  }

  const waitingTotal = allRequests.filter(FILTERS.pending).length;
  status.textContent = allRequests.length === 0
    ? ""
    : "Showing " + visible.length + " of " + allRequests.length + " request" + (allRequests.length === 1 ? "" : "s") + ". " + waitingTotal + " waiting for your answer.";
}

async function loadRequests() {
  errorMessage.textContent = "";
  const { requests, error } = await getIncomingCommissionRequests();

  if (error) {
    status.textContent = "";
    errorMessage.textContent = error;
    return false;
  }
  allRequests = requests;
  updateCounts();
  renderList();
  return true;
}

// ---------- Dialog ----------
// A dialog built around the fields you give it. It saves quietly: only its own button changes
// ("Saving..."), errors show inside it, and it closes by itself when the save worked.
//   buildFields(form) adds the inputs and returns { read(), focus } where read() gives
//                     { values } or { problem, focus }.
//   onConfirm(values) saves and returns an error text, or "" when it worked.
// Returns a promise: true when saved, false when dismissed.
function openDialog({ title, message, confirmLabel, savingLabel, danger, buildFields, onConfirm }) {
  return new Promise((resolve) => {
    const dialog = el("dialog", "ac-dialog");
    dialog.setAttribute("aria-labelledby", "ac-dialog-title");

    const form = el("form", "ac-dialog-form");
    form.noValidate = true;
    const heading = el("h2", "ac-dialog-title", title);
    heading.id = "ac-dialog-title";
    form.append(heading, el("p", "ac-dialog-text", message));

    const fields = buildFields(form);
    const error = el("p", "form-message form-message--error ac-dialog-error");
    error.setAttribute("role", "alert");
    form.appendChild(error);

    const buttons = el("div", "ac-dialog-actions");
    const back = el("button", "btn btn-secondary", "Go back");
    back.type = "button";
    const confirm = el("button", "btn " + (danger ? "btn-danger" : "btn-primary"), confirmLabel);
    confirm.type = "submit";
    buttons.append(back, confirm);
    form.appendChild(buttons);
    dialog.appendChild(form);
    document.body.appendChild(dialog);

    form.addEventListener("input", () => { error.textContent = ""; });
    form.addEventListener("change", () => { error.textContent = ""; });

    let saving = false;
    let saved = false;
    const close = () => { if (!saving && dialog.open) dialog.close(); };
    back.addEventListener("click", close);
    dialog.addEventListener("click", (event) => { if (event.target === dialog) close(); }); // click on the backdrop
    dialog.addEventListener("cancel", (event) => { if (saving) event.preventDefault(); }); // Esc while saving

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (saving) return;
      error.textContent = "";

      const read = fields.read();
      if (read.problem) {
        error.textContent = read.problem;
        if (read.focus) read.focus.focus();
        return;
      }

      saving = true;
      confirm.disabled = true;
      back.disabled = true;
      confirm.textContent = savingLabel;
      const problem = await onConfirm(read.values);
      saving = false;
      confirm.disabled = false;
      back.disabled = false;
      confirm.textContent = confirmLabel;

      if (problem) { error.textContent = problem; return; }
      saved = true;
      dialog.close();
    });
    dialog.addEventListener("close", () => { dialog.remove(); resolve(saved); });

    dialog.showModal();
    if (fields.focus) fields.focus.focus();
  });
}

// An optional note with quick-pick chips (used by Accept and Decline).
function buildNoteFields({ label, placeholder, chips }) {
  return (form) => {
    const labelElement = el("label", "ac-dialog-label", label);
    labelElement.htmlFor = "ac-dialog-note";

    const textarea = document.createElement("textarea");
    textarea.id = "ac-dialog-note";
    textarea.className = "ac-dialog-textarea";
    textarea.rows = 4;
    textarea.maxLength = 500;
    textarea.placeholder = placeholder;
    const count = el("p", "ac-dialog-count", "0 / 500");
    const updateCount = () => { count.textContent = textarea.value.length + " / 500"; };
    textarea.addEventListener("input", updateCount);

    const chipRow = el("div", "ac-chips");
    chips.forEach((text) => {
      const chip = el("button", "ac-chip", text);
      chip.type = "button";
      chip.addEventListener("click", () => { textarea.value = text; textarea.focus(); updateCount(); });
      chipRow.appendChild(chip);
    });

    form.append(labelElement, chipRow, textarea, count);
    return {
      focus: textarea,
      read() {
        const note = textarea.value.trim();
        const problem = validateResponseNote(note);
        return problem ? { problem, focus: textarea } : { values: { note } };
      },
    };
  };
}

// The progress update form: text, up to 3 pictures and (artist only, forward only) a new stage.
function getStageChoices(request) {
  if (request.status === "accepted") return [["in_progress", "In progress (I started working)"], ["completed", "Completed"]];
  if (request.status === "in_progress") return [["completed", "Completed"]];
  return [];
}

// This commission's earlier updates (text only), loaded quietly while the dialog is open.
function buildHistory(request) {
  const box = el("div", "ac-history");
  const heading = el("h3", "ac-history-title", "Earlier updates");
  const items = el("ul", "ac-history-list");
  const empty = el("p", "ac-history-empty", "Loading earlier updates...");
  box.append(heading, empty, items);

  getCommissionUpdates(request.id).then(({ updates, error }) => {
    if (error) { empty.textContent = "Could not load the earlier updates."; return; }
    if (updates.length === 0) { empty.textContent = "No updates yet. This will be the first one."; return; }
    empty.hidden = true;
    heading.textContent = "Earlier updates (" + updates.length + ")";
    // newest first
    [...updates].reverse().forEach((update) => {
      const item = el("li", "ac-history-item");
      const pictures = update.image_paths && update.image_paths.length > 0
        ? ", " + update.image_paths.length + (update.image_paths.length === 1 ? " picture" : " pictures") : "";
      const who = update.author_id === request.artist_id ? "You" : (update.author_name || "The customer");
      item.append(el("p", "ac-history-meta", who + ", " + formatDateTime(update.created_at) + pictures));
      if (update.status_after) item.appendChild(el("p", "ac-history-stage", "Moved to: " + (STATUS_LABELS[update.status_after] || update.status_after)));
      item.appendChild(el("p", "ac-history-body", update.body));
      items.appendChild(item);
    });
  });
  return box;
}

function buildUpdateFields(request) {
  return (form) => {
    form.appendChild(buildHistory(request));

    const bodyField = el("div", "ac-dialog-field");
    const bodyLabel = el("label", "ac-dialog-label", "What is new?");
    bodyLabel.htmlFor = "ac-update-body";
    const body = document.createElement("textarea");
    body.id = "ac-update-body";
    body.className = "ac-dialog-textarea";
    body.rows = 4;
    body.maxLength = 1000;
    body.placeholder = "Tell the customer how the artwork is coming along.";
    const count = el("p", "ac-dialog-count", "0 / 1000");
    body.addEventListener("input", () => { count.textContent = body.value.length + " / 1000"; });
    bodyField.append(bodyLabel, body, count);

    const filesField = el("div", "ac-dialog-field");
    const filesLabel = el("label", "ac-dialog-label", "Pictures (optional, up to " + MAX_PICTURES + ")");
    filesLabel.htmlFor = "ac-update-images";
    const files = document.createElement("input");
    files.type = "file";
    files.id = "ac-update-images";
    files.accept = "image/jpeg,image/png,image/webp";
    files.multiple = true;
    filesField.append(filesLabel, files);
    form.append(bodyField, filesField);

    const choices = getStageChoices(request);
    let stage = null;
    if (choices.length > 0) {
      const stageField = el("div", "ac-dialog-field");
      const stageLabel = el("label", "ac-dialog-label", "Move the commission to (optional)");
      stageLabel.htmlFor = "ac-update-stage";
      stage = document.createElement("select");
      stage.id = "ac-update-stage";
      stage.append(new Option("Keep the stage as it is", ""), ...choices.map(([value, text]) => new Option(text, value)));
      const warning = el("p", "ac-dialog-warning", "Marking a commission as completed cannot be undone.");
      warning.hidden = true;
      stage.addEventListener("change", () => { warning.hidden = stage.value !== "completed"; });
      stageField.append(stageLabel, stage, warning);
      form.appendChild(stageField);
    }

    return {
      focus: body,
      read() {
        const text = body.value.trim();
        if (text.length < 1 || text.length > 1000) return { problem: "Write an update between 1 and 1000 characters.", focus: body };
        const chosen = Array.from(files.files);
        if (chosen.length > MAX_PICTURES) return { problem: "You can add up to " + MAX_PICTURES + " pictures.", focus: files };
        return { values: { body: text, files: chosen, newStatus: stage && stage.value ? stage.value : null } };
      },
    };
  };
}

// Accept or decline, each with an optional note the customer will see.
async function handleAnswer(request, accept) {
  errorMessage.textContent = "";
  const customer = request.buyer_name || "The customer";
  let conversationId = null;

  const saved = await openDialog({
    ...(accept
      ? {
        title: 'Accept "' + request.title + '"?',
        message: customer + " will be told in their Messages that you are willing to cooperate. You can add a short note (optional).",
        confirmLabel: "Yes, accept",
        savingLabel: "Accepting...",
        buildFields: buildNoteFields({
          label: "Note for the customer (optional)",
          placeholder: "For example: when you can start, or what you need from them.",
          chips: ["I would love to take this on.", "Let's talk about the details in the chat."],
        }),
      }
      : {
        title: 'Decline "' + request.title + '"?',
        message: customer + " will be told in their Messages. You can give a short reason (optional).",
        confirmLabel: "Decline request",
        savingLabel: "Declining...",
        danger: true,
        buildFields: buildNoteFields({
          label: "Reason for the customer (optional)",
          placeholder: "Tell the customer why. They will see this.",
          chips: ["I am fully booked right now.", "This is outside my specialty.", "The budget is too low for this work.", "I cannot finish by that date."],
        }),
      }),
    onConfirm: async ({ note }) => {
      const result = await respondToCommission(request.id, accept, note);
      if (result.error) return result.error;
      conversationId = result.conversationId;
      return "";
    },
  });
  if (!saved) return;

  await loadRequests(); // swaps the cards in place, nothing flashes
  const message = accept ? "Accepted. " + customer + " was told you are willing to cooperate." : "Declined. " + customer + " was told in their Messages.";
  showToast(message, conversationId ? { href: ROUTES.chat + "?id=" + encodeURIComponent(conversationId), linkText: "Open the conversation" } : {});
}

// Cancel a commission that was already accepted, with an optional reason the customer will see.
async function handleCancel(request) {
  errorMessage.textContent = "";
  const customer = request.buyer_name || "The customer";
  let conversationId = null;

  const saved = await openDialog({
    title: 'Cancel "' + request.title + '"?',
    message: customer + " will be told in their Messages that you cancelled this commission. This cannot be undone. You can give a short reason (optional).",
    confirmLabel: "Yes, cancel commission",
    savingLabel: "Cancelling...",
    danger: true,
    buildFields: buildNoteFields({
      label: "Reason for the customer (optional)",
      placeholder: "Tell the customer why. They will see this.",
      chips: ["I am no longer able to finish this work.", "I cannot get the materials I need.", "We could not agree on the details."],
    }),
    onConfirm: async ({ note }) => {
      const result = await cancelCommission(request.id, note);
      if (result.error) return result.error;
      conversationId = result.conversationId;
      return "";
    },
  });
  if (!saved) return;

  await loadRequests();
  showToast("Cancelled. " + customer + " was told in their Messages.",
    conversationId ? { href: ROUTES.chat + "?id=" + encodeURIComponent(conversationId), linkText: "Open the conversation" } : {});
}

// Post a progress update without leaving this page.
async function handlePostUpdate(request) {
  errorMessage.textContent = "";
  const saved = await openDialog({
    title: 'Update on "' + request.title + '"',
    message: "The customer sees this in the commission's updates. Add pictures to show your progress.",
    confirmLabel: "Post update",
    savingLabel: "Posting...",
    buildFields: buildUpdateFields(request),
    onConfirm: async ({ body, files, newStatus }) => {
      const { error } = await postCommissionUpdate({ requestId: request.id, body, files, newStatus });
      return error || "";
    },
  });
  if (!saved) return;

  await loadRequests(); // the stage pill and buttons refresh in place
  showToast("Update posted.");
}

async function init() {
  const profile = await setupPage([ROLES.ARTIST], ROUTES.artistCommissionInbox);
  if (!profile) return;

  document.querySelectorAll("[data-profile-link]").forEach((link) => { link.href = ROUTES.artistEditProfile; });

  filterTabs.addEventListener("click", (event) => {
    const tab = event.target.closest(".ac-tab");
    if (!tab || tab.dataset.filter === currentFilter) return;
    currentFilter = tab.dataset.filter;
    filterTabs.querySelectorAll(".ac-tab").forEach((t) => {
      const active = t === tab;
      t.classList.toggle("is-active", active);
      t.setAttribute("aria-pressed", String(active));
    });
    renderList();
  });

  await loadRequests();
}

init();
