// ============================================================
// Admin: Manage Reviews, grouped by user (the customer who wrote them, or the artist who received them).
// Selecting a user shows their information and a table of those reviews.
// ============================================================
import { setupPage } from "../components/pageSetup.js";
import { el, createStars, personName } from "../components/adminList.js";
import { confirmDialog } from "../components/adminDialog.js";
import {
    createTable, setupTableFilters, matchesUser, userCell, roleBadge, showUserPanel, showDetailHeading,
    shortDate, iconButton, byDate,
} from "../components/adminTable.js";
import { getAllUsers, getReviewIndex, getReviewsByUser, removeReview } from "../services/adminService.js";
import { ROLES, ROUTES, ADMIN_ROLES } from "../config/constants.js";

const params = new URLSearchParams(window.location.search);
const userId = params.get("user");
const detailBy = params.get("by") === "artist" ? "artist" : "buyer";
const form = document.getElementById(userId ? "detail-form" : "filter-form");
const errorMessage = document.getElementById("list-error");
const status = document.getElementById("list-status");
let users = [];
let rows = [];
let table = null;

const average = (ratings) => (ratings.length ? (ratings.reduce((sum, n) => sum + n, 0) / ratings.length).toFixed(1) : "-");

// ---------- All users who have reviews ----------
function renderUsers() {
    const { q, by, has } = form.elements;
    const column = by.value + "_id";
    const groups = new Map();
    rows.forEach((review) => {
        const id = review[column];
        if (!groups.has(id)) groups.set(id, { user: users.find((u) => u.id === id) || { id }, ratings: [], latest: review.created_at });
        groups.get(id).ratings.push(review.rating);
    });
    table.show(byDate([...groups.values()]
        .filter((g) => matchesUser(g.user, q.value) && (!has.value || g.ratings.includes(Number(has.value)))), form));
}

// ---------- One user's reviews ----------
function reviewCell(review) {
    const wrap = el("div", "review-cell");
    if (review.title) wrap.appendChild(el("strong", "", review.title));
    wrap.appendChild(el("span", "review-text", review.body || "(no written review)"));
    if (review.artist_reply) wrap.appendChild(el("span", "review-reply", "Artist reply: " + review.artist_reply));
    return wrap;
}

const artworkTitle = (review) => (review.artwork ? review.artwork.title : "Removed artwork");

function removeCell(review) {
    const button = iconButton("trash", "Remove the review of " + artworkTitle(review), "btn-danger-outline", async () => {
        const ok = await confirmDialog({
            title: "Remove this review?",
            message: "The review of \"" + artworkTitle(review) + "\" is deleted for good and the artwork's rating updates. This cannot be undone.",
            confirmText: "Remove review",
            danger: true,
        });
        if (!ok) return;
        button.disabled = true;
        const { error } = await removeReview(review.id);
        if (error) {
            errorMessage.textContent = error;
            button.disabled = false;
            return;
        }
        errorMessage.textContent = "";
        rows = rows.filter((row) => row.id !== review.id);
        renderReviews();
    });
    return button;
}

function renderReviews() {
    const { title, rating } = form.elements;
    const text = title.value.trim().toLowerCase();
    table.show(byDate(rows.filter((review) =>
        artworkTitle(review).toLowerCase().includes(text) &&
        (!rating.value || review.rating === Number(rating.value))
    ), form));
}

async function initDetail() {
    const listHref = ROUTES.adminReviews + "?by=" + detailBy;
    showDetailHeading(detailBy === "artist" ? "Reviews received" : "Reviews written", listHref);
    document.getElementById("filter-form").hidden = true;
    form.hidden = false;

    const [allUsers, reviews] = await Promise.all([getAllUsers(), getReviewsByUser(detailBy + "_id", userId)]);
    const user = allUsers.rows.find((entry) => entry.id === userId);
    errorMessage.textContent = allUsers.error || reviews.error || (user ? "" : "That user was not found.");
    if (errorMessage.textContent) {
        status.textContent = "";
        return;
    }
    rows = reviews.rows;
    showUserPanel(user, [["Reviews", String(rows.length)], ["Average rating", average(rows.map((r) => r.rating))]]);

    const other = detailBy === "artist" ? "buyer" : "artist";
    table = createTable({
        noun: "review",
        emptyText: "No reviews match your filters.",
        columns: [
            { label: "Artwork", cell: artworkTitle },
            { label: "Rating", cell: (r) => createStars(r.rating) },
            { label: "Review", cell: reviewCell },
            { label: other === "buyer" ? "Written by" : "Artist", cell: (r) => personName(r[other]) },
            { label: "Date", cell: (r) => shortDate(r.created_at) },
            { label: "Actions", cell: removeCell },
        ],
    });
    setupTableFilters(form, renderReviews);
    renderReviews();
}

async function init() {
    const profile = await setupPage(ADMIN_ROLES, ROUTES.adminReviews);
    if (!profile) return;
    document.getElementById("back-link").href = ROUTES.adminDashboard;
    if (userId) return initDetail();

    table = createTable({
        noun: "user",
        emptyText: "No reviews match your filters.",
        columns: [
            { label: "User", cell: (g) => userCell(g.user, ROUTES.adminReviews + "?by=" + form.elements.by.value + "&user=" + encodeURIComponent(g.user.id)) },
            { label: "Role", cell: (g) => roleBadge(g.user) },
            { label: "Reviews", cell: (g) => g.ratings.length },
            { label: "Average rating", cell: (g) => average(g.ratings) },
            { label: "Latest", cell: (g) => shortDate(g.latest) },
        ],
    });
    setupTableFilters(form, renderUsers);

    const [allUsers, reviews] = await Promise.all([getAllUsers(), getReviewIndex()]);
    errorMessage.textContent = allUsers.error || reviews.error || "";
    if (errorMessage.textContent) {
        status.textContent = "";
        return;
    }
    users = allUsers.rows;
    rows = reviews.rows;
    renderUsers();
}

init();
