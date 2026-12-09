// ============================================================
// Admin Dashboard: pending seller applications, platform totals, user list and shortcuts.
// Only admins can open this page.
// ============================================================
import { setupPage } from "../components/pageSetup.js";
import { createPager } from "../components/pager.js";
import { getPendingApplicationCount } from "../services/sellerApplicationService.js";
import { getPlatformTotals } from "../services/adminService.js";
import { getAllProfiles } from "../services/profileService.js";
import { ROLES, ROUTES, ROLE_LABELS, PAGE_SIZE } from "../config/constants.js";

const dashboardError = document.getElementById("dashboard-error");

function showNumber(id, value) {
  document.getElementById(id).textContent = value === null || value === undefined ? "–" : String(value);
}

function createUserRow(user) {
  const row = document.createElement("tr");
  [user.email, user.full_name, ROLE_LABELS[user.role] || user.role].forEach((text) => {
    const cell = document.createElement("td");
    cell.textContent = text || "-"; // textContent keeps user text safe from HTML injection
    row.appendChild(cell);
  });
  return row;
}

async function fetchUsers({ from, limit }) {
  const result = await getAllProfiles({ from, limit });
  return { items: result.profiles, hasMore: result.hasMore, error: result.error };
}

async function loadPending() {
  const { count, error } = await getPendingApplicationCount();
  if (error) {
    dashboardError.textContent = error;
    return;
  }
  showNumber("pending-count", count);
  document.getElementById("pending-label").textContent = count === 1 ? "application waiting for review" : "applications waiting for review";
}

async function loadTotals() {
  const totals = await getPlatformTotals();
  showNumber("total-users", totals.users);
  showNumber("total-artists", totals.artists);
  showNumber("total-artworks", totals.artworks);
  if (totals.error) dashboardError.textContent = totals.error;
}

async function init() {
  const profile = await setupPage([ROLES.ADMIN], ROUTES.adminDashboard);
  if (!profile) return;

  document.getElementById("review-link").href = ROUTES.adminApplications;
  document.getElementById("link-applications").href = ROUTES.adminApplications;
  document.getElementById("link-users").href = ROUTES.adminUsers;
  document.getElementById("link-artworks").href = ROUTES.adminArtworks;
  document.getElementById("link-reviews").href = ROUTES.adminReviews;

  loadPending();
  loadTotals();

  const pager = createPager({
    listElement: document.getElementById("user-list"),
    statusElement: document.getElementById("users-status"),
    errorElement: document.getElementById("users-error"),
    moreButton: document.getElementById("more-button"),
    pageSize: PAGE_SIZE.list,
    fetchPage: fetchUsers,
    renderItem: createUserRow,
    emptyText: "No users yet.",
    countText: (shown, hasMore) => "Showing " + shown + " user" + (shown === 1 ? "" : "s") + (hasMore ? ". Use \"Show more\" to see more." : "."),
  });
  await pager.reset();
}

init();