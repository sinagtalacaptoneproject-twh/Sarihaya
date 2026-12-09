// ============================================================
// Commission updates (buyers and artists): the progress timeline of an accepted commission.
//   - No ?id in the address: a list of the person's accepted / in progress / completed commissions.
//   - ?id=<request id>: the stage steps, the timeline of updates (text + up to 3 pictures) and a form
//     to post a new one. Only the artist can move the stage (accepted -> in progress -> completed).
// The database function post_commission_update (database/commission_updates.sql) is the real guard.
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
import { formatDateTime } from "../utils/formatters.js";
import { ROLES, ROUTES, COMMISSION_STATUS_LABELS, getCommissionUpdatesUrl } from "../config/constants.js";

const $ = (id) => document.getElementById(id);
const ACTIVE = ["accepted", "in_progress", "completed"];
const STEPS = [
    { value: "accepted", label: "Accepted" },
    { value: "in_progress", label: "In progress" },
    { value: "completed", label: "Completed" },
];
const MAX_PICTURES = 3;

let profile = null;
let isArtist = false;
let request = null;

function el(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text) element.textContent = text;
    return element;
}

// ---------- List of commissions ----------

function createListItem(item) {
    const card = el("li", "request-card");
    card.appendChild(el("h2", "", item.title));
    card.appendChild(el("p", "", isArtist
        ? "From: " + (item.buyer_name || "A customer")
        : "With: " + (item.artist_name || "The artist")));
    card.appendChild(el("p", "", "Stage: " + (COMMISSION_STATUS_LABELS[item.status] || item.status)));

    const link = el("a", "btn btn-primary", item.status === "completed" ? "View updates" : isArtist ? "Post an update" : "View updates");
    link.href = getCommissionUpdatesUrl(item.id);
    link.setAttribute("aria-label", "Updates for " + item.title);
    card.appendChild(link);
    return card;
}

async function showList() {
    const { requests, error } = isArtist ? await getIncomingCommissionRequests() : await getMyCommissionRequests();
    if (error) {
        $("page-status").textContent = "";
        $("page-error").textContent = error;
        return;
    }

    const active = requests.filter((item) => ACTIVE.includes(item.status));
    const list = $("commission-list");
    list.replaceChildren(...active.map(createListItem));
    list.hidden = active.length === 0;

    $("page-status").textContent = active.length === 0
        ? "No accepted commissions yet. Updates start once an artist accepts a request."
        : active.length + (active.length === 1 ? " commission" : " commissions") + " with updates.";
}

// ---------- One commission ----------

function renderSteps() {
    const currentIndex = STEPS.findIndex((step) => step.value === request.status);
    $("stage-steps").replaceChildren(...STEPS.map((step, index) => {
        const item = el("li", index < currentIndex ? "is-done" : index === currentIndex ? "is-current" : "", step.label);
        if (index === currentIndex) item.setAttribute("aria-current", "step");
        return item;
    }));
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
    const item = el("li", "update-item" + (authorIsArtist ? " update-item--artist" : ""));

    item.appendChild(el("p", "update-meta",
        (mine ? "You" : update.author_name || (authorIsArtist ? "The artist" : "The customer")) +
        (authorIsArtist ? " (artist)" : "") + " · " + formatDateTime(update.created_at)));

    if (update.status_after) {
        item.appendChild(el("p", "update-stage", "Moved to: " + (COMMISSION_STATUS_LABELS[update.status_after] || update.status_after)));
    }
    item.appendChild(el("p", "update-body", update.body));

    if (update.image_paths && update.image_paths.length > 0) {
        const gallery = el("ul", "update-gallery");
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

// Marking a commission as completed needs a second press. This is shown on the page itself
// (the browser's confirm box can be blocked, which made the button seem to do nothing).
let confirmingCompleted = false;

function resetCompletedConfirm() {
    confirmingCompleted = false;
    $("update-button").textContent = "Post update";
}

async function handleSubmit(event) {
    event.preventDefault();
    if (!request) return;
    $("update-error").textContent = "";
    $("images-error").textContent = "";
    $("form-message").textContent = "";
    $("form-success").textContent = "";

    const body = $("update-body").value.trim();
    const files = Array.from($("update-images").files);

    if (body.length < 1 || body.length > 1000) {
        $("update-error").textContent = "Write an update between 1 and 1000 characters.";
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
        $("form-message").textContent = "Something went wrong while posting your update. Please try again.";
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
        $("page-error").textContent = "We could not find this commission.";
        return;
    }
    request = row;

    $("page-status").textContent = "";
    $("page-title").textContent = "Commission updates";
    $("page-intro").hidden = true;
    $("thread").hidden = false;
    $("back-link").href = ROUTES.commissionUpdates;
    $("thread-title").textContent = request.title;
    $("thread-party").textContent = isArtist
        ? "Customer: " + (request.buyer_name || "A customer")
        : "Artist: " + (request.artist_name || "The artist");

    // Updates only exist after the artist accepts
    if (!ACTIVE.includes(request.status)) {
        $("stage-steps").hidden = true;
        $("update-list").hidden = true;
        $("update-form").hidden = true;
        $("page-error").textContent = "";
        $("page-status").textContent = "Updates start once the artist accepts this commission. Current status: " +
            (COMMISSION_STATUS_LABELS[request.status] || request.status) + ".";
        return;
    }

    renderSteps();
    renderStageField();
    await loadUpdates();
}

async function init() {
    // Artists keep "Commission Requests" highlighted in their menu
    profile = await setupPage([ROLES.BUYER, ROLES.ARTIST], undefined);
    if (!profile) return;
    isArtist = profile.role === ROLES.ARTIST;

    if (isArtist) {
        const inbox = $("inbox-link");
        inbox.href = ROUTES.artistCommissionInbox;
        $("inbox-row").hidden = false;

        // setupPage already drew the menu; mark the right link for artists
        const link = document.querySelector('.main-nav a[href$="artist/commissions.html"], .main-nav a[href$="artist/commissions"]');
        if (link) link.setAttribute("aria-current", "page");
    }

    // Attach the form handlers right away, so a press can never fall back to a plain page reload
    $("update-form").addEventListener("submit", handleSubmit);
    $("update-stage").addEventListener("change", resetCompletedConfirm);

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
