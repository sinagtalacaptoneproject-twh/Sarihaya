// ============================================================
// Commission updates (buyers and artists): the progress timeline of an accepted commission.
//   - No id in the address: a list of the person's accepted / in progress / completed commissions.
//   - #id=<request id> (or ?id=): the stage tracker, the timeline of updates (text + up to 3 pictures)
//     and a form to post a new one. Only the artist can move the stage (accepted -> in progress -> completed).
// The database function post_commission_update (database/commission_updates.sql) is the real guard.
// The markup built here is styled by css/pages/commission-updates.css (the .cu-* classes).
// ============================================================
import { setupPage } from "../components/pageSetup.js";
import { isSafeImageUrl } from "../components/artworkCard.js";
import {
    getMyCommissionRequests,
    getIncomingCommissionRequests,
    getCommissionRequest,
    getCommissionUpdates,
    postCommissionUpdate,
    getUpdateImageUrls,
} from "../services/commissionService.js";
import { isValidUuid } from "../utils/validators.js";
import { formatDate, formatDateTime, formatPrice } from "../utils/formatters.js";
import { ROLES, ROUTES, COMMISSION_STATUS_LABELS, getCommissionUpdatesUrl } from "../config/constants.js";

const $ = (id) => document.getElementById(id);
const ACTIVE = ["accepted", "in_progress", "completed"];
const OPEN = ["accepted", "in_progress"]; // only these can take new updates
// A commission has a timeline once the artist accepted it (a cancelled one keeps its timeline,
// but a request the customer cancelled before any answer never had one).
const hasTimeline = (item) => ACTIVE.includes(item.status) || (item.status === "cancelled" && Boolean(item.responded_at));
const STEPS = [
    { value: "accepted", label: "Accepted" },
    { value: "in_progress", label: "In progress" },
    { value: "completed", label: "Completed" },
];
const MAX_PICTURES = 3;
const MAX_BODY = 1000;

let profile = null;
let isArtist = false;
let request = null;

function el(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text) element.textContent = text;
    return element;
}

function statusLabel(status) {
    return COMMISSION_STATUS_LABELS[status] || status;
}

// A status written in words (never colour alone)
function pill(status) {
    return el("span", "cu-pill cu-pill--" + status, statusLabel(status));
}

// The one back link in the header panel
function setBackLink(href, text) {
    const link = $("back-link");
    link.href = href;
    link.textContent = text;
}

// ---------- List of commissions ----------

function createListItem(item) {
    const card = el("li", "cu-card");

    const head = el("div", "cu-card-head");
    const titles = el("div");
    titles.appendChild(el("h2", "cu-card-title", item.title));
    titles.appendChild(el("p", "cu-card-party", isArtist
        ? "Customer: " + (item.buyer_name || "A customer")
        : "Artist: " + (item.artist_name || "The artist")));
    head.append(titles, pill(item.status));

    const foot = el("div", "cu-card-foot");
    const link = el("a", "btn btn-primary", isArtist && OPEN.includes(item.status) ? "Post an update" : "View updates");
    link.href = getCommissionUpdatesUrl(item.id);
    link.setAttribute("aria-label", "Updates for " + item.title);
    foot.appendChild(link);

    card.append(head, foot);
    return card;
}

async function showList() {
    const { requests, error } = isArtist ? await getIncomingCommissionRequests() : await getMyCommissionRequests();
    if (error) {
        $("page-status").textContent = "";
        $("page-error").textContent = error;
        return;
    }

    const active = requests.filter(hasTimeline);
    const list = $("commission-list");
    list.replaceChildren(...active.map(createListItem));
    list.hidden = active.length === 0;

    $("page-status").textContent = active.length === 0
        ? "No accepted commissions yet. Updates start once an artist accepts a request."
        : active.length + (active.length === 1 ? " commission" : " commissions") + " with updates.";
}

// ---------- One commission ----------

// The header panel: title, stage, who it is with and the key facts
function renderThreadHead() {
    $("thread-title").textContent = request.title;
    const pillNode = pill(request.status);
    pillNode.id = "thread-pill";
    $("thread-pill").replaceWith(pillNode);
    $("thread-party").textContent = isArtist
        ? "Customer: " + (request.buyer_name || "A customer")
        : "Artist: " + (request.artist_name || "The artist");

    const facts = [["Budget", formatPrice(request.budget)]];
    facts.push(["Needed by", request.deadline ? formatDate(request.deadline) : "No deadline"]);
    if (request.responded_at) facts.push(["Accepted", formatDateTime(request.responded_at)]);
    $("thread-facts").replaceChildren(...facts.map(([label, value]) => {
        const group = el("div", "cu-fact");
        group.append(el("dt", "", label), el("dd", "", value));
        return group;
    }));
    $("thread-head").hidden = false;
}

// Closed commissions (completed or cancelled) take no more updates: hide the form and say why.
function applyState() {
    const canPost = OPEN.includes(request.status);
    $("update-form").hidden = !canPost;
    $("thread-layout").classList.toggle("cu-layout--single", !canPost);
    $("stage-steps").hidden = request.status === "cancelled";

    const note = $("closed-note");
    note.hidden = canPost;
    note.textContent = request.status === "completed"
        ? "This commission is completed, so no more updates can be posted."
        : request.status === "cancelled"
            ? "This commission was cancelled, so no more updates can be posted."
            : "";
}

function renderSteps() {
    const currentIndex = STEPS.findIndex((step) => step.value === request.status);
    // Completed is the end of the road: show it as done, not as "current"
    const finished = request.status === "completed";
    $("stage-steps").replaceChildren(...STEPS.map((step, index) => {
        const done = index < currentIndex || (finished && index === currentIndex);
        const current = index === currentIndex && !finished;
        const item = el("li", "cu-step" + (done ? " is-done" : current ? " is-current" : ""));
        if (index === currentIndex) item.setAttribute("aria-current", "step");

        const dot = el("span", "cu-step-dot", done ? "✓" : String(index + 1));
        dot.setAttribute("aria-hidden", "true");
        item.append(dot, el("span", "", step.label + (done ? " (done)" : current ? " (now)" : "")));
        return item;
    }));
    renderThreadHead();
    applyState();
}

// Pictures are private: links are made only after the update is on the page.
async function fillGallery(gallery, paths, title) {
    const { urls } = await getUpdateImageUrls(paths);
    gallery.replaceChildren(...urls.filter(isSafeImageUrl).map((url, index) => {
        const item = el("li");
        const link = el("a");
        link.href = url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        const image = el("img");
        image.src = url;
        image.alt = "Picture " + (index + 1) + " of the update on " + title + " (opens full size)";
        image.loading = "lazy";
        link.appendChild(image);
        item.appendChild(link);
        return item;
    }));
}

function createUpdateItem(update) {
    const mine = update.author_id === profile.id;
    const authorIsArtist = update.author_id === request.artist_id;
    const item = el("li", "cu-item" + (authorIsArtist ? " cu-item--artist" : ""));

    const head = el("div", "cu-item-head");
    head.append(
        el("p", "cu-author", mine ? "You" : update.author_name || (authorIsArtist ? "The artist" : "The customer")),
        el("span", "cu-role", authorIsArtist ? "Artist" : "Customer"),
    );
    const when = el("p", "cu-when", formatDateTime(update.created_at));
    head.appendChild(when);
    item.appendChild(head);

    if (update.status_after) {
        item.appendChild(el("p", "cu-stage", "Moved to: " + statusLabel(update.status_after)));
    }
    item.appendChild(el("p", "cu-body", update.body));

    if (update.image_paths && update.image_paths.length > 0) {
        const gallery = el("ul", "cu-gallery");
        item.appendChild(gallery);
        fillGallery(gallery, update.image_paths, request.title);
    }
    return item;
}

async function loadUpdates() {
    const { updates, error } = await getCommissionUpdates(request.id);
    if (error) {
        $("page-error").textContent = error;
        return;
    }
    $("update-list").replaceChildren(...updates.map(createUpdateItem));
    $("no-updates").hidden = updates.length > 0;
}

// Stage choices: only the artist, and only forward.
function renderStageField() {
    const select = $("update-stage");
    const choices = [];
    if (isArtist && request.status === "accepted") {
        choices.push({ value: "in_progress", label: "In progress (I started working)" }, { value: "completed", label: "Completed" });
    } else if (isArtist && request.status === "in_progress") {
        choices.push({ value: "completed", label: "Completed" });
    }

    $("stage-field").hidden = choices.length === 0;
    select.replaceChildren(new Option("Keep the stage as it is", ""), ...choices.map((choice) => new Option(choice.label, choice.value)));
}

// ---------- The form: character count and picture previews ----------

let chosenFiles = [];
let previewUrls = [];

function updateCount() {
    const length = $("update-body").value.length;
    $("body-count").textContent = length + " / " + MAX_BODY;
}

// Keep the real file input in step with the pictures shown (so the form posts exactly these)
function syncFileInput() {
    const transfer = new DataTransfer();
    chosenFiles.forEach((file) => transfer.items.add(file));
    $("update-images").files = transfer.files;
}

function renderPreviews() {
    previewUrls.forEach((url) => URL.revokeObjectURL(url));
    previewUrls = [];

    $("update-previews").replaceChildren(...chosenFiles.map((file, index) => {
        const url = URL.createObjectURL(file);
        previewUrls.push(url);

        const item = el("li", "cu-preview");
        const image = el("img");
        image.src = url;
        image.alt = "Chosen picture " + (index + 1) + ": " + file.name;
        const remove = el("button", "", "×");
        remove.type = "button";
        remove.setAttribute("aria-label", "Remove picture " + (index + 1) + ", " + file.name);
        remove.addEventListener("click", () => {
            chosenFiles.splice(index, 1);
            $("images-error").textContent = "";
            syncFileInput();
            renderPreviews();
            $("update-images").focus();
        });
        item.append(image, remove);
        return item;
    }));
}

function handlePicturesChosen() {
    const incoming = Array.from($("update-images").files);
    $("images-error").textContent = "";

    // Pictures chosen in several rounds are added together, up to the limit
    const merged = chosenFiles.concat(incoming.filter((file) => !chosenFiles.some((known) => known.name === file.name && known.size === file.size)));
    if (merged.length > MAX_PICTURES) {
        $("images-error").textContent = "You can add up to " + MAX_PICTURES + " pictures. The first " + MAX_PICTURES + " were kept.";
    }
    chosenFiles = merged.slice(0, MAX_PICTURES);
    syncFileInput();
    renderPreviews();
}

function clearPictures() {
    chosenFiles = [];
    syncFileInput();
    renderPreviews();
}

// Marking a commission as completed needs a second press. This is shown on the page itself
// (the browser's confirm box can be blocked, which made the button seem to do nothing).
let confirmingCompleted = false;

function resetCompletedConfirm() {
    confirmingCompleted = false;
    $("update-button").textContent = "Post update";
}

async function handleSubmit(event) {
    event.preventDefault();
    if (!request || !OPEN.includes(request.status)) return;
    $("update-error").textContent = "";
    $("images-error").textContent = "";
    $("form-message").textContent = "";
    $("form-success").textContent = "";

    const body = $("update-body").value.trim();
    const files = chosenFiles.slice();

    if (body.length < 1 || body.length > MAX_BODY) {
        $("update-error").textContent = "Write an update between 1 and " + MAX_BODY + " characters.";
        $("update-body").setAttribute("aria-invalid", "true");
        $("update-body").focus();
        return;
    }
    $("update-body").removeAttribute("aria-invalid");

    if (files.length > MAX_PICTURES) {
        $("images-error").textContent = "You can add up to " + MAX_PICTURES + " pictures.";
        return;
    }

    const newStatus = $("stage-field").hidden ? null : $("update-stage").value || null;
    if (newStatus === "completed" && !confirmingCompleted) {
        confirmingCompleted = true;
        $("update-button").textContent = "Yes, post and mark as completed";
        $("form-message").textContent = "Marking this commission as completed cannot be undone. Press the button again to confirm.";
        return;
    }

    const button = $("update-button");
    button.disabled = true;
    button.textContent = "Posting...";
    try {
        const { error } = await postCommissionUpdate({ requestId: request.id, body, files, newStatus });
        if (error) {
            $("form-message").textContent = error;
            return;
        }

        $("update-form").reset();
        clearPictures();
        updateCount();
        $("form-success").textContent = "Update posted.";

        if (newStatus) {
            const { request: fresh } = await getCommissionRequest(request.id);
            if (fresh) request = fresh;
            renderSteps();
            renderStageField();
        }
        await loadUpdates();
    } catch (problem) {
        console.error("Posting the update failed:", problem);
        $("form-message").textContent = "Your update wasn't posted. Try again.";
    } finally {
        button.disabled = false;
        resetCompletedConfirm();
    }
}

async function showThread(id) {
    const { request: row, error } = await getCommissionRequest(id);
    if (error) {
        $("page-status").textContent = "";
        $("page-error").textContent = error;
        return;
    }
    if (!row) {
        $("page-status").textContent = "";
        $("page-error").textContent = "We couldn’t find this commission.";
        return;
    }
    request = row;

    $("page-status").textContent = "";
    $("page-intro").hidden = true;
    setBackLink(ROUTES.commissionUpdates, "Back to all commissions");

    // Updates only exist after the artist accepts
    if (!hasTimeline(request)) {
        renderThreadHead();
        $("page-error").textContent = "";
        $("page-status").textContent = request.status === "pending"
            ? "Updates start once the artist accepts this commission."
            : "This commission has no updates. Current status: " + statusLabel(request.status) + ".";
        return;
    }

    $("thread").hidden = false;
    $("no-updates-text").textContent = "Nothing has been posted yet. Use the form to write the first one.";
    renderSteps();
    renderStageField();
    await loadUpdates();
}

async function init() {
    // Artists keep "Commission Requests" highlighted in their menu
    profile = await setupPage([ROLES.BUYER, ROLES.ARTIST], undefined);
    if (!profile) return;
    isArtist = profile.role === ROLES.ARTIST;

    // Back link for the list view (the thread view changes it in showThread)
    if (isArtist) {
        setBackLink(ROUTES.artistCommissionInbox, "Back to commission requests");

        // setupPage already drew the menu; mark the right link for artists
        const link = document.querySelector('.sb-nav a[href$="artist/commissions.html"], .sb-nav a[href$="artist/commissions"], .main-nav a[href$="artist/commissions.html"], .main-nav a[href$="artist/commissions"]');
        if (link) link.setAttribute("aria-current", "page");
    } else {
        setBackLink(ROUTES.myCommissions, "Back to my commissions");
    }

    // Attach the form handlers right away, so a press can never fall back to a plain page reload
    $("update-form").addEventListener("submit", handleSubmit);
    $("update-stage").addEventListener("change", resetCompletedConfirm);
    $("update-body").addEventListener("input", updateCount);
    $("update-images").addEventListener("change", handlePicturesChosen);
    updateCount();

    // The id comes from "#id=..." (kept by redirects) or from the older "?id=..." address
    const id = new URLSearchParams(window.location.search).get("id")
        || new URLSearchParams(window.location.hash.slice(1)).get("id");
    if (!id) {
        $("page-intro").textContent = isArtist
            ? "Post progress updates for the commissions you accepted. This is separate from Messages."
            : "Follow the progress of your accepted commissions here. This is separate from Messages.";
        await showList();
        return;
    }
    if (!isValidUuid(id)) {
        $("page-status").textContent = "";
        $("page-error").textContent = "This commission link is not valid.";
        return;
    }
    await showThread(id);
}

init();
