// ============================================================
// Admin: Manage Artworks (all artworks including drafts; unpublish, restore or remove).
// ============================================================
import { setupPage } from "../components/pageSetup.js";
import { createPager } from "../components/pager.js";
import { el, createBadge, createMeta, createRecordHead, makeButton, personText, personName, setupFilters } from "../components/adminList.js";
import { confirmDialog } from "../components/adminDialog.js";
import { getAllArtworks, hideArtwork, restoreArtwork, removeArtwork } from "../services/adminService.js";
import { getArtworkThumbUrl } from "../services/artworkService.js";
import { formatPrice, formatDateTime } from "../utils/formatters.js";
import { ADMIN_ROLES, ROLES, ROUTES, PAGE_SIZE, getCategoryLabel } from "../config/constants.js";

const list = document.getElementById("artwork-list");
const status = document.getElementById("list-status");
const errorMessage = document.getElementById("list-error");
const filterForm = document.getElementById("filter-form");
let pager = null;

const STATUS_LABELS = { published: "Published", draft: "Draft", hidden: "Hidden by admin" };
const STATUS_TONES = { published: "good", hidden: "bad", draft: "" };

// Small picture of the artwork (or a "No photo" box).
function createThumb(artwork) {
    const url = getArtworkThumbUrl(artwork);
    if (!url) return el("span", "thumb thumb--empty", "No photo");
    const img = document.createElement("img");
    img.className = "thumb";
    img.src = url;
    img.alt = artwork.alt_text || "";
    img.loading = "lazy";
    img.width = 67;
    img.height = 67;
    return img;
}

function createArtworkItem(artwork) {
    const item = document.createElement("li");
    item.className = "application" + (artwork.status === "hidden" ? " application--hidden" : "");

    item.appendChild(createRecordHead({
        lead: createThumb(artwork),
        title: artwork.title,
        subtitle: "by " + (personName(artwork.artist) || "unknown artist"),
        badges: [createBadge(STATUS_LABELS[artwork.status] || artwork.status, STATUS_TONES[artwork.status] || "")],
    }));

    const body = el("div", "record-body");
    body.appendChild(createMeta([
        ["Artist", personText(artwork.artist)],
        ["Category", getCategoryLabel(artwork.category)],
        ["Price", formatPrice(artwork.price)],
        ["In stock", String(artwork.stock)],
        ["Added", formatDateTime(artwork.created_at)],
    ]));
    item.appendChild(body);

    const actions = el("div", "record-actions");
    if (artwork.status === "published") {
        const button = makeButton("Unpublish", "btn-secondary", "Unpublish " + artwork.title, () => handleHide(artwork, button));
        actions.appendChild(button);
    }
    if (artwork.status === "hidden") {
        const button = makeButton("Restore as draft", "btn-primary", "Restore " + artwork.title + " as a draft", () => handleRestore(artwork, button));
        actions.appendChild(button);
    }
    const remove = makeButton("Remove", "btn-danger-outline push-right", "Remove " + artwork.title, () => handleRemove(artwork, remove));
    actions.appendChild(remove);
    item.appendChild(actions);
    return item;
}

async function fetchPage({ from, limit }) {
    const result = await getAllArtworks({
        from,
        limit,
        search: filterForm.elements.search.value,
        status: filterForm.elements.status.value,
    });
    return { items: result.artworks, hasMore: result.hasMore, error: result.error };
}

// Run an action, show any error, then refresh the list.
async function run(button, action) {
    button.disabled = true;
    const { error } = await action();
    if (error) {
        errorMessage.textContent = error;
        button.disabled = false;
        return;
    }
    errorMessage.textContent = "";
    await pager.refresh();
}

async function handleHide(artwork, button) {
    const ok = await confirmDialog({
        title: "Unpublish \"" + artwork.title + "\"?",
        message: "It will leave the shop and its artist cannot publish it again until you restore it.",
        confirmText: "Unpublish",
    });
    if (ok) await run(button, () => hideArtwork(artwork.id));
}

async function handleRestore(artwork, button) {
    const ok = await confirmDialog({
        title: "Restore \"" + artwork.title + "\"?",
        message: "It goes back to its artist as a draft. They can publish it again.",
        confirmText: "Restore as draft",
    });
    if (ok) await run(button, () => restoreArtwork(artwork.id));
}

async function handleRemove(artwork, button) {
    const ok = await confirmDialog({
        title: "Remove \"" + artwork.title + "\" for good?",
        message: "This also deletes its pictures and cannot be undone.",
        confirmText: "Remove artwork",
        danger: true,
    });
    if (ok) await run(button, () => removeArtwork(artwork.id));
}

async function init() {
    const profile = await setupPage(ADMIN_ROLES, ROUTES.adminArtworks);
    if (!profile) return;

    document.getElementById("back-link").href = ROUTES.adminDashboard;

    pager = createPager({
        listElement: list,
        statusElement: status,
        errorElement: errorMessage,
        moreButton: document.getElementById("more-button"),
        pageSize: PAGE_SIZE.list,
        fetchPage,
        renderItem: createArtworkItem,
        emptyText: "No artworks match your search.",
        countText: (shown, hasMore) => "Showing " + shown + " artwork" + (shown === 1 ? "" : "s") + (hasMore ? ". Use \"Show more\" to see more." : "."),
    });
    setupFilters(filterForm, () => pager.reset());
    await pager.reset();
}

init();