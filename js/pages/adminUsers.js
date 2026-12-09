// ============================================================
// Admin: Manage Users (search, filter by role, view details, suspend or reactivate).
// Roles are never changed here: a customer becomes an artist only when a seller application is approved.
// ============================================================
import { setupPage } from "../components/pageSetup.js";
import { createPager } from "../components/pager.js";
import { addLine, makeButton, setupFilters } from "../components/adminList.js";
import { getUsers, getArtworkCountForArtist, setUserSuspended } from "../services/adminService.js";
import { formatDateTime } from "../utils/formatters.js";
import { ROLES, ROUTES, ROLE_LABELS, PAGE_SIZE } from "../config/constants.js";

const list = document.getElementById("user-list");
const status = document.getElementById("list-status");
const errorMessage = document.getElementById("list-error");
const filterForm = document.getElementById("filter-form");
let pager = null;
let myId = null;

function createUserItem(user) {
    const item = document.createElement("li");
    item.className = "application";

    const name = (user.full_name || "").trim() || user.email || "Unnamed user";
    const title = document.createElement("h2");
    title.textContent = name;
    item.appendChild(title);

    const badges = document.createElement("p");
    const role = document.createElement("span");
    role.className = "badge-status";
    role.textContent = ROLE_LABELS[user.role] || user.role;
    badges.appendChild(role);
    if (user.suspended) {
        const suspended = document.createElement("span");
        suspended.className = "badge-status badge-status--bad";
        suspended.textContent = "Suspended";
        badges.append(" ", suspended);
    }
    item.appendChild(badges);

    addLine(item, "Email", user.email);

    // Details open on request; an artist's artwork count loads the first time they are opened
    const details = document.createElement("details");
    details.className = "admin-details";
    const summary = document.createElement("summary");
    summary.textContent = "View details";
    summary.setAttribute("aria-label", "View details of " + name);
    details.appendChild(summary);
    addLine(details, "Joined", formatDateTime(user.created_at));
    addLine(details, "Account status", user.suspended ? "Suspended" + (user.suspended_at ? " since " + formatDateTime(user.suspended_at) : "") : "Active");
    addLine(details, "User ID", user.id);
    if (user.role === ROLES.ARTIST) {
        const artworks = addLine(details, "Artworks", "Loading...");
        details.addEventListener("toggle", async () => {
            if (!details.open || details.dataset.loaded) return;
            details.dataset.loaded = "yes";
            const count = await getArtworkCountForArtist(user.id);
            artworks.textContent = "Artworks: " + (count === null ? "could not load" : count);
        });
    }
    item.appendChild(details);

    // Admin accounts cannot be suspended (not even your own)
    if (user.role !== ROLES.ADMIN && user.id !== myId) {
        const suspend = !user.suspended;
        const button = makeButton(
            suspend ? "Suspend" : "Reactivate",
            suspend ? "btn-secondary" : "btn-primary",
            (suspend ? "Suspend " : "Reactivate ") + name,
            () => handleSuspend(user, suspend, name, button)
        );
        item.appendChild(button);
    }
    return item;
}

async function fetchPage({ from, limit }) {
    const result = await getUsers({
        from,
        limit,
        search: filterForm.elements.search.value,
        role: filterForm.elements.role.value,
    });
    return { items: result.users, hasMore: result.hasMore, error: result.error };
}

async function handleSuspend(user, suspend, name, button) {
    const question = suspend
        ? "Suspend " + name + "? They will be signed out and cannot log in until you reactivate the account."
        : "Reactivate " + name + "? They will be able to log in again.";
    if (!window.confirm(question)) return;

    button.disabled = true;
    const { error } = await setUserSuspended(user.id, suspend);
    if (error) {
        errorMessage.textContent = error;
        button.disabled = false;
        return;
    }
    errorMessage.textContent = "";
    await pager.refresh();
}

async function init() {
    const profile = await setupPage([ROLES.ADMIN], ROUTES.adminUsers);
    if (!profile) return;
    myId = profile.id;

    document.getElementById("back-link").href = ROUTES.adminDashboard;

    pager = createPager({
        listElement: list,
        statusElement: status,
        errorElement: errorMessage,
        moreButton: document.getElementById("more-button"),
        pageSize: PAGE_SIZE.list,
        fetchPage,
        renderItem: createUserItem,
        emptyText: "No users match your search.",
        countText: (shown, hasMore) => "Showing " + shown + " user" + (shown === 1 ? "" : "s") + (hasMore ? ". Use \"Show more\" to see more." : "."),
    });
    setupFilters(filterForm, () => pager.reset());
    await pager.reset();
}

init();