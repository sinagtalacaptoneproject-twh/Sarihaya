// ============================================================
// Admin: Manage Artworks, grouped by artist. Selecting an artist shows their information and a table
// of their artworks (drafts included), where they can be unpublished, restored or removed.
// ============================================================
import { setupPage } from "../components/pageSetup.js";
import { el, createBadge } from "../components/adminList.js";
import { confirmDialog, promptDialog } from "../components/adminDialog.js";
import {
    createTable, setupTableFilters, matchesUser, userCell, statusBadge, showUserPanel, showDetailHeading,
    shortDate, iconButton, byDate,
} from "../components/adminTable.js";
import {
    getAllUsers, getArtworkIndex, getArtworksByArtist, getModerationNotes, hideArtwork, restoreArtwork, removeArtwork,
} from "../services/adminService.js";
import { getArtworkThumbUrl } from "../services/artworkService.js";
import { formatPrice } from "../utils/formatters.js";
import { ROLES, ROUTES, getCategoryLabel, ADMIN_ROLES } from "../config/constants.js";

const userId = new URLSearchParams(window.location.search).get("user");
const form = document.getElementById(userId ? "detail-form" : "filter-form");
const errorMessage = document.getElementById("list-error");
const status = document.getElementById("list-status");
let rows = [];
let people = new Map();
let records = []; // every artwork, before grouping by artist
let notes = new Map(); // artwork id -> latest reason it was unpublished
let table = null;

const STATUS_LABELS = { published: "Published", draft: "Draft", hidden: "Hidden" };
const STATUS_TONES = { published: "good", hidden: "bad", draft: "" };

// ---------- All artists ----------
async function loadArtists() {
    const [users, artworks] = await Promise.all([getAllUsers(), getArtworkIndex()]);
    const error = users.error || artworks.error;
    if (error) return error;

    records = artworks.rows;
    people = new Map(users.rows.map((user) => [user.id, user]));
    return null;
}

function renderArtists() {
    const { q, has } = form.elements;
    const groups = new Map();
    records.forEach((artwork) => {
        let group = groups.get(artwork.artist_id);
        if (!group) {
            group = { user: people.get(artwork.artist_id) || { id: artwork.artist_id }, total: 0, published: 0, draft: 0, hidden: 0, latest: artwork.created_at };
            groups.set(artwork.artist_id, group);
        }
        group.total += 1;
        group[artwork.status] += 1;
    });
    table.show(byDate([...groups.values()]
        .filter((group) => matchesUser(group.user, q.value) && (!has.value || group[has.value] > 0)), form));
}

// ---------- One artist's artworks ----------
function artworkCell(artwork) {
    const wrap = el("div", "user-cell");
    const url = getArtworkThumbUrl(artwork);
    if (url) {
        const img = el("img", "thumb");
        img.src = url;
        img.alt = artwork.alt_text || "";
        img.loading = "lazy";
        wrap.appendChild(img);
    } else {
        wrap.appendChild(el("span", "thumb thumb--empty", "No photo"));
    }
    wrap.appendChild(el("span", "user-cell-name", artwork.title));
    return wrap;
}

const checkReason = (text) => (text.trim().length < 5 ? "Please write a reason (at least 5 characters)." : "");

function actionsCell(artwork) {
    const wrap = el("div", "row-actions");
    // ask() resolves to false/null when cancelled; otherwise its answer is passed to the action
    const add = (icon, className, label, ask, action) => {
        const button = iconButton(icon, label, className, async () => {
            const answer = await ask();
            if (!answer) return;
            button.disabled = true;
            const { error } = await action(artwork.id, typeof answer === "string" ? answer.trim() : undefined);
            if (error) {
                errorMessage.textContent = error;
                button.disabled = false;
                return;
            }
            const failed = await loadArtworks();
            errorMessage.textContent = failed || "";
            if (!failed) renderArtworks();
        });
        wrap.appendChild(button);
    };
    const quoted = "\"" + artwork.title + "\"";
    if (artwork.status === "published") {
        add("unpublish", "btn-secondary", "Unpublish " + artwork.title, () => promptDialog({
            title: "Unpublish " + quoted + "?",
            message: "It will leave the shop until you restore it. The artist will see your reason.",
            label: "Reason", confirmText: "Unpublish", validate: checkReason,
        }), hideArtwork);
    }
    if (artwork.status === "hidden") {
        add("restore", "btn-primary", "Restore " + artwork.title + " as a draft", () => confirmDialog({
            title: "Restore " + quoted + "?",
            message: "It goes back to its artist as a draft. They can publish it again.",
            confirmText: "Restore as draft",
        }), restoreArtwork);
    }
    add("trash", "btn-danger-outline", "Remove " + artwork.title, () => promptDialog({
        title: "Remove " + quoted + " for good?",
        message: "This also deletes its pictures and cannot be undone. The artist will see your reason.",
        label: "Reason", confirmText: "Remove artwork", danger: true, validate: checkReason,
    }), removeArtwork);
    return wrap;
}

function statusCell(artwork) {
    const wrap = el("div", "status-cell");
    wrap.appendChild(createBadge(STATUS_LABELS[artwork.status] || artwork.status, STATUS_TONES[artwork.status] || ""));
    const reason = artwork.status === "hidden" && notes.get(artwork.id);
    if (reason) wrap.appendChild(el("span", "review-reply", "Reason: " + reason));
    return wrap;
}

async function loadArtworks() {
    const [result, history] = await Promise.all([getArtworksByArtist(userId), getModerationNotes(userId)]);
    if (!result.error) rows = result.rows;
    // Newest first, so keep the first reason seen for each artwork. Missing notes never block the list.
    notes = new Map();
    history.rows.forEach((note) => { if (!notes.has(note.artwork_id)) notes.set(note.artwork_id, note.reason); });
    return result.error;
}

function renderArtworks() {
    const { title, status: wanted, category } = form.elements;
    const text = title.value.trim().toLowerCase();
    table.show(byDate(rows.filter((artwork) =>
        artwork.title.toLowerCase().includes(text) &&
        (!wanted.value || artwork.status === wanted.value) &&
        (!category.value || artwork.category === category.value)
    ), form));
}

async function initDetail() {
    showDetailHeading("Artist's artworks", ROUTES.adminArtworks);
    document.getElementById("filter-form").hidden = true;
    form.hidden = false;

    const [users, failed] = await Promise.all([getAllUsers(), loadArtworks()]);
    const user = users.rows.find((entry) => entry.id === userId);
    errorMessage.textContent = users.error || failed || (user ? "" : "That user was not found.");
    if (errorMessage.textContent) {
        status.textContent = "";
        return;
    }
    showUserPanel(user, [["Artworks", String(rows.length)]]);

    // Only offer the categories this artist actually has
    const categories = [...new Set(rows.map((artwork) => artwork.category).filter(Boolean))];
    categories.forEach((value) => form.elements.category.add(new Option(getCategoryLabel(value), value)));

    table = createTable({
        noun: "artwork",
        emptyText: "No artworks match your filters.",
        columns: [
            { label: "Artwork", cell: artworkCell },
            { label: "Status", cell: statusCell },
            { label: "Category", cell: (a) => getCategoryLabel(a.category) },
            { label: "Price", cell: (a) => formatPrice(a.price) },
            { label: "Stock", cell: (a) => a.stock },
            { label: "Added", cell: (a) => shortDate(a.created_at) },
            { label: "Actions", cell: actionsCell },
        ],
    });
    setupTableFilters(form, renderArtworks);
    renderArtworks();
}

async function init() {
    const profile = await setupPage(ADMIN_ROLES, ROUTES.adminArtworks);
    if (!profile) return;
    document.getElementById("back-link").href = ROUTES.adminDashboard;
    if (userId) return initDetail();

    table = createTable({
        noun: "artist",
        emptyText: "No artists match your filters.",
        columns: [
            { label: "Artist", cell: (g) => userCell(g.user, ROUTES.adminArtworks + "?user=" + encodeURIComponent(g.user.id)) },
            { label: "Account", cell: (g) => statusBadge(g.user) },
            { label: "Artworks", cell: (g) => g.total },
            { label: "Published", cell: (g) => g.published },
            { label: "Draft", cell: (g) => g.draft },
            { label: "Hidden", cell: (g) => g.hidden },
            { label: "Latest", cell: (g) => shortDate(g.latest) },
        ],
    });
    setupTableFilters(form, renderArtists);
    const error = await loadArtists();
    errorMessage.textContent = error || "";
    if (error) status.textContent = "";
    else renderArtists();
}

init();
