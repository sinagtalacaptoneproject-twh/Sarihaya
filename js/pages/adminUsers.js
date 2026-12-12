// ============================================================
// Admin: Manage Users. A table of every account; selecting a user shows their information.
// A customer becomes an artist only when a seller application is approved. Only a super admin
// can make or remove admins.
// ============================================================
import { setupPage } from "../components/pageSetup.js";
import { makeButton } from "../components/adminList.js";
import { confirmDialog } from "../components/adminDialog.js";
import {
    createTable, setupTableFilters, matchesUser, userCell, roleBadge, statusBadge,
    showUserPanel, showDetailHeading, displayName, shortDate, byDate,
} from "../components/adminTable.js";
import { getAllUsers, getArtworkIndex, getReviewIndex, setUserSuspended, setUserRole } from "../services/adminService.js";
import { ROLES, ROUTES, ADMIN_ROLES, isAdminRole } from "../config/constants.js";

const userId = new URLSearchParams(window.location.search).get("user");
const form = document.getElementById("filter-form");
const errorMessage = document.getElementById("list-error");
const status = document.getElementById("list-status");
let users = [];
let table = null;
let myId = null;
let iAmSuperAdmin = false;

const detailHref = (user) => ROUTES.adminUsers + "?user=" + encodeURIComponent(user.id);

function render() {
    const { q, role, account } = form.elements;
    table.show(byDate(users.filter((user) =>
        matchesUser(user, q.value) &&
        (!role.value || user.role === role.value) &&
        (!account.value || (account.value === "suspended") === Boolean(user.suspended))
    ), form));
}

async function load() {
    const result = await getAllUsers();
    errorMessage.textContent = result.error || "";
    if (result.error) status.textContent = "";
    else users = result.rows;
    return !result.error;
}

async function handleSuspend(user, button) {
    const suspend = !user.suspended;
    const name = displayName(user);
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
    if (await load()) await showDetail();
}

async function handleRole(user, role, button) {
    const makeAdmin = role === ROLES.ADMIN;
    const name = displayName(user);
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
    if (await load()) await showDetail();
}

// One user: their information, plus how much they have on the site (linking to those tables).
async function showDetail() {
    const user = users.find((entry) => entry.id === userId);
    status.textContent = "";
    if (!user) {
        errorMessage.textContent = "That user was not found.";
        return;
    }
    const [artworks, reviews] = await Promise.all([getArtworkIndex(), getReviewIndex()]);
    errorMessage.textContent = artworks.error || reviews.error || "";

    const link = (text, href) => {
        const anchor = document.createElement("a");
        anchor.href = href;
        anchor.textContent = text;
        return anchor;
    };
    const id = encodeURIComponent(user.id);
    const count = (result, column) => result.rows.filter((row) => row[column] === user.id).length;

    // Admins can be suspended only by a super admin. Super admins and your own account never can.
    const isAdminAccount = user.role === ROLES.ADMIN;
    const actions = document.createDocumentFragment();

    // Only a super admin changes who is an admin: customers can be promoted, admins demoted
    const canPromote = iAmSuperAdmin && user.role === ROLES.BUYER && !user.suspended;
    if (canPromote || (iAmSuperAdmin && isAdminAccount)) {
        const roleButton = makeButton(
            canPromote ? "Make admin" : "Remove admin role",
            canPromote ? "btn-primary" : "btn-danger-outline",
            "",
            () => handleRole(user, canPromote ? ROLES.ADMIN : ROLES.BUYER, roleButton)
        );
        actions.appendChild(roleButton);
    }
    if (user.id !== myId && user.role !== ROLES.SUPER_ADMIN && (!isAdminAccount || iAmSuperAdmin)) {
        const button = makeButton(
            user.suspended ? "Reactivate account" : "Suspend account",
            user.suspended ? "btn-primary" : "btn-danger-outline",
            "",
            () => handleSuspend(user, button)
        );
        actions.appendChild(button);
    }
    showUserPanel(user, [], actions.childElementCount ? actions : null);

    // Counts are added as links under the information
    const links = document.createElement("p");
    links.className = "user-links";
    if (user.role === ROLES.ARTIST) {
        links.append(
            link("Artworks (" + count(artworks, "artist_id") + ")", ROUTES.adminArtworks + "?user=" + id),
            link("Reviews received (" + count(reviews, "artist_id") + ")", ROUTES.adminReviews + "?by=artist&user=" + id)
        );
    }
    if (!isAdminRole(user.role)) {
        links.append(link("Reviews written (" + count(reviews, "buyer_id") + ")", ROUTES.adminReviews + "?by=buyer&user=" + id));
    }
    document.querySelector("#user-panel .record-body").appendChild(links);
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

    if (userId) {
        showDetailHeading("User information", ROUTES.adminUsers);
        form.hidden = true;
        document.querySelector(".admin-table").closest(".panel").hidden = true;
        if (await load()) await showDetail();
        return;
    }

    table = createTable({
        noun: "user",
        emptyText: "No users match your filters.",
        columns: [
            { label: "User", cell: (user) => userCell(user, detailHref(user)) },
            { label: "Role", cell: roleBadge },
            { label: "Status", cell: statusBadge },
            { label: "Joined", cell: (user) => shortDate(user.created_at) },
        ],
    });
    setupTableFilters(form, render);
    if (await load()) render();
}

init();
