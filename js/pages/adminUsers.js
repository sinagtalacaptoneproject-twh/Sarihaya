// ============================================================
// Admin: Manage Users (search, filter by role, view details, suspend or reactivate).
// Roles are never changed here: a customer becomes an artist only when a seller application is approved.
// ============================================================
import { setupPage } from "../components/pageSetup.js";
import { createPager } from "../components/pager.js";
import { el, addLine, createAvatar, createBadge, createMeta, createRecordHead, makeButton, setupFilters } from "../components/adminList.js";
import { confirmDialog } from "../components/adminDialog.js";
import { getUsers, getArtworkCountForArtist, setUserSuspended, setUserRole } from "../services/adminService.js";
import { formatDateTime } from "../utils/formatters.js";
import { ADMIN_ROLES, ROLES, ROLE_LABELS, ROUTES, PAGE_SIZE, isAdminRole } from "../config/constants.js";

const list = document.getElementById("user-list");
const status = document.getElementById("list-status");
const errorMessage = document.getElementById("list-error");
const filterForm = document.getElementById("filter-form");
let pager = null;
let myId = null;
let iAmSuperAdmin = false;

const ROLE_TONES = { [ROLES.SUPER_ADMIN]: "dark", [ROLES.ADMIN]: "dark", [ROLES.ARTIST]: "warn" };

function createUserItem(user) {
    const item = document.createElement("li");
    item.className = "application" + (user.suspended ? " application--hidden" : "");

    const name = (user.full_name || "").trim() || user.email || "Unnamed user";
    const badges = [createBadge(ROLE_LABELS[user.role] || user.role, ROLE_TONES[user.role] || "")];
    if (user.suspended) badges.push(createBadge("Suspended", "bad"));

    item.appendChild(createRecordHead({
        lead: createAvatar(name, { large: true, tone: user.suspended ? "red" : "" }),
        title: name,
        subtitle: user.email,
        badges,
    }));

    const body = el("div", "record-body");
    body.appendChild(createMeta([
        ["Joined", formatDateTime(user.created_at)],
        ["Account status", user.suspended ? "Suspended" + (user.suspended_at ? " since " + formatDateTime(user.suspended_at) : "") : "Active"],
    ]));

    // More details open on request; an artist's artwork count loads the first time they are opened
    const details = document.createElement("details");
    details.className = "admin-details";
    const summary = document.createElement("summary");
    summary.textContent = "More details";
    summary.setAttribute("aria-label", "More details of " + name);
    details.appendChild(summary);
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
    body.appendChild(details);
    item.appendChild(body);

    // Admin accounts can be suspended only by a super admin. Super admins and your own account never can.
    const isAdminAccount = user.role === ROLES.ADMIN;
    const canSuspend = user.id !== myId && user.role !== ROLES.SUPER_ADMIN && (!isAdminAccount || iAmSuperAdmin);
    // Only a super admin changes who is an admin: customers can be promoted, admins can be demoted
    const canPromote = iAmSuperAdmin && user.role === ROLES.BUYER && !user.suspended;
    const canDemote = iAmSuperAdmin && isAdminAccount;
    if (canSuspend || canPromote || canDemote) {
        const actions = el("div", "record-actions");
        if (canPromote || canDemote) {
            const makeAdmin = canPromote;
            const roleButton = makeButton(
                makeAdmin ? "Make admin" : "Remove admin role",
                makeAdmin ? "btn-primary" : "btn-danger-outline",
                (makeAdmin ? "Make " + name + " an admin" : "Remove the admin role from " + name),
                () => handleRole(user, makeAdmin ? ROLES.ADMIN : ROLES.BUYER, name, roleButton)
            );
            actions.appendChild(roleButton);
        }
        if (canSuspend) {
            const suspend = !user.suspended;
            const button = makeButton(
                suspend ? "Suspend account" : "Reactivate account",
                suspend ? "btn-danger-outline" : "btn-primary",
                (suspend ? "Suspend " : "Reactivate ") + name,
                () => handleSuspend(user, suspend, name, button)
            );
            actions.appendChild(button);
        }
        item.appendChild(actions);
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
    const ok = await confirmDialog(suspend
        ? { title: "Suspend " + name + "?", message: "They will be signed out and cannot log in until you reactivate the account.", confirmText: "Suspend", danger: true }
        : { title: "Reactivate " + name + "?", message: "They will be able to log in again.", confirmText: "Reactivate" });
    if (!ok) return;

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

async function handleRole(user, role, name, button) {
    const makeAdmin = role === ROLES.ADMIN;
    const ok = await confirmDialog(makeAdmin
        ? { title: "Make " + name + " an admin?", message: "They will be able to review seller applications and manage users, artworks and reviews. They will no longer be able to shop.", confirmText: "Make admin" }
        : { title: "Remove admin role from " + name + "?", message: "They will become a customer again.", confirmText: "Remove admin role", danger: true });
    if (!ok) return;

    button.disabled = true;
    const { error } = await setUserRole(user.id, role);
    if (error) {
        errorMessage.textContent = error;
        button.disabled = false;
        return;
    }
    errorMessage.textContent = "";
    await pager.refresh();
}

async function init() {
    const profile = await setupPage(ADMIN_ROLES, ROUTES.adminUsers);
    if (!profile) return;
    myId = profile.id;
    iAmSuperAdmin = profile.role === ROLES.SUPER_ADMIN;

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