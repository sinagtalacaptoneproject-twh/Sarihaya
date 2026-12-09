// ============================================================
// Admin: Manage Artworks (all artworks including drafts; unpublish, restore or remove).
// ============================================================
import { setupPage } from "../components/pageSetup.js";
import { createPager } from "../components/pager.js";
import { addLine, makeButton, personText, setupFilters } from "../components/adminList.js";
import { getAllArtworks, hideArtwork, restoreArtwork, removeArtwork } from "../services/adminService.js";
import { formatPrice, formatDateTime } from "../utils/formatters.js";
import { ROLES, ROUTES, PAGE_SIZE, getCategoryLabel } from "../config/constants.js";

const list = document.getElementById("artwork-list");
const status = document.getElementById("list-status");
const errorMessage = document.getElementById("list-error");
const filterForm = document.getElementById("filter-form");
let pager = null;

const STATUS_LABELS = { published: "Published", draft: "Draft", hidden: "Hidden by admin" };

function createArtworkItem(artwork) {
    const item = document.createElement("li");
    item.className = "application";

    const title = document.createElement("h2");
    title.textContent = artwork.title;
    item.appendChild(title);

    const badges = document.createElement("p");
    const badge = document.createElement("span");
    badge.className = "badge-status" + (artwork.status === "published" ? " badge-status--good" : artwork.status === "hidden" ? " badge-status--bad" : "");
    badge.textContent = STATUS_LABELS[artwork.status] || artwork.status;
    badges.appendChild(badge);
    item.appendChild(badges);

    addLine(item, "Artist", personText(artwork.artist));
    addLine(item, "Category", getCategoryLabel(artwork.category));
    addLine(item, "Price", formatPrice(artwork.price));
    addLine(item, "In stock", String(artwork.stock));
    addLine(item, "Added", formatDateTime(artwork.created_at));

    if (artwork.status === "published") {
        const button = makeButton("Unpublish", "btn-secondary", "Unpublish " + artwork.title, () => handleHide(artwork, button));
        item.appendChild(button);
    }
    if (artwork.status === "hidden") {
        const button = makeButton("Restore as draft", "btn-secondary", "Restore " + artwork.title + " as a draft", () => handleRestore(artwork, button));
        item.appendChild(button);
    }
    const remove = makeButton("Remove", "btn-primary", "Remove " + artwork.title, () => handleRemove(artwork, remove));
    item.appendChild(remove);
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

function handleHide(artwork, button) {
    if (!window.confirm("Unpublish \"" + artwork.title + "\"? It will leave the shop and its artist cannot publish it again until you restore it.")) return;
    return run(button, () => hideArtwork(artwork.id));
}

function handleRestore(artwork, button) {
    if (!window.confirm("Give \"" + artwork.title + "\" back to its artist as a draft?")) return;
    return run(button, () => restoreArtwork(artwork.id));
}

function handleRemove(artwork, button) {
    if (!window.confirm("Remove \"" + artwork.title + "\" for good? This also deletes its pictures and cannot be undone.")) return;
    return run(button, () => removeArtwork(artwork.id));
}

async function init() {
    const profile = await setupPage([ROLES.ADMIN], ROUTES.adminArtworks);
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