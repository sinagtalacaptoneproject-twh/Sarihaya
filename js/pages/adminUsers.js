// ============================================================
// Admin: Manage Users. A table of every account; selecting a user shows their information.
// Roles are never changed here: a customer becomes an artist only when a seller application is approved.
// ============================================================
import { setupPage } from "../components/pageSetup.js";
import { makeButton } from "../components/adminList.js";
import { confirmDialog } from "../components/adminDialog.js";
import {
    createTable, setupTableFilters, matchesUser, userCell, roleBadge, statusBadge,
    showUserPanel, showDetailHeading, displayName, shortDate, byDate,
} from "../components/adminTable.js";
import { getAllUsers, getArtworkIndex, getReviewIndex, setUserSuspended } from "../services/adminService.js";
import { ROLES, ROUTES } from "../config/constants.js";

const userId = new URLSearchParams(window.location.search).get("user");
const form = document.getElementById("filter-form");
const errorMessage = document.getElementById("list-error");
const status = document.getElementById("list-status");
let users = [];
let table = null;
let myId = null;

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

    // Admin accounts cannot be suspended (not even your own)
    let button = null;
    if (user.role !== ROLES.ADMIN && user.id !== myId) {
        button = makeButton(
            user.suspended ? "Reactivate account" : "Suspend account",
            user.suspended ? "btn-primary" : "btn-danger-outline",
            "",
            () => handleSuspend(user, button)
        );
    }
    showUserPanel(user, [], button);

    // Counts are added as links under the information
    const links = document.createElement("p");
    links.className = "user-links";
    if (user.role === ROLES.ARTIST) {
        links.append(
            link("Artworks (" + count(artworks, "artist_id") + ")", ROUTES.adminArtworks + "?user=" + id),
            link("Reviews received (" + count(reviews, "artist_id") + ")", ROUTES.adminReviews + "?by=artist&user=" + id)
        );
    }
    if (user.role !== ROLES.ADMIN) {
        links.append(link("Reviews written (" + count(reviews, "buyer_id") + ")", ROUTES.adminReviews + "?by=buyer&user=" + id));
    }
    document.querySelector("#user-panel .record-body").appendChild(links);
}

async function init() {
    const profile = await setupPage([ROLES.ADMIN], ROUTES.adminUsers);
    if (!profile) return;
    myId = profile.id;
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
