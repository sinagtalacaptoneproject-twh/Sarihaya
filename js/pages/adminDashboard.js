// ============================================================
// Admin Dashboard: pending seller applications, platform totals, user list and shortcuts.
// Only admins can open this page.
// ============================================================
import { setupPage } from "../components/pageSetup.js";
import { createPager } from "../components/pager.js";
import { el, createAvatar, createBadge } from "../components/adminList.js";
import { getPendingApplicationCount } from "../services/sellerApplicationService.js";
import { getPlatformTotals } from "../services/adminService.js";
import { getAllProfiles } from "../services/profileService.js";
import { ADMIN_ROLES, ROLES, ROUTES, ROLE_LABELS, PAGE_SIZE, isAdminRole } from "../config/constants.js";

const dashboardError = document.getElementById("dashboard-error");

const ROLE_TONES = { [ROLES.SUPER_ADMIN]: "dark", [ROLES.ADMIN]: "dark", [ROLES.ARTIST]: "warn" };

function showNumber(id, value) {
  document.getElementById(id).textContent = value === null || value === undefined ? "–" : String(value);
}

// One table row: avatar + name + email, then a role pill. (textContent keeps user text safe from HTML injection.)
function createUserRow(user) {
  const row = document.createElement("tr");
  const name = (user.full_name || "").trim();

  const userCell = document.createElement("td");
  const wrap = el("div", "user-cell");
  wrap.appendChild(createAvatar(name || user.email));
  const text = el("div", "user-cell-text");
  text.appendChild(el("span", "user-cell-name", name || user.email || "-"));
  if (name && user.email) text.appendChild(el("span", "user-cell-sub", user.email));
  wrap.appendChild(text);
  userCell.appendChild(wrap);

  const roleCell = document.createElement("td");
  roleCell.appendChild(createBadge(ROLE_LABELS[user.role] || user.role || "-", ROLE_TONES[user.role] || ""));

  row.append(userCell, roleCell);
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
  document.getElementById("pending-label").textContent = count === 0
    ? "applications waiting. You are all caught up."
    : count === 1 ? "application waiting for review" : "applications waiting for review";
}

async function loadTotals() {
  const totals = await getPlatformTotals();
  showNumber("total-users", totals.users);
  showNumber("total-artists", totals.artists);
  showNumber("total-artworks", totals.artworks);
  if (totals.error) dashboardError.textContent = totals.error;
}

async function init() {
  const profile = await setupPage(ADMIN_ROLES, ROUTES.adminDashboard);
  if (!profile) return;

  document.getElementById("review-link").href = ROUTES.adminApplications;
  document.getElementById("link-applications").href = ROUTES.adminApplications;
  document.getElementById("link-users").href = ROUTES.adminUsers;
  document.getElementById("link-artworks").href = ROUTES.adminArtworks;
  document.getElementById("link-reviews").href = ROUTES.adminReviews;
  document.getElementById("all-users-link").href = ROUTES.adminUsers;
  document.getElementById("link-newsletter").href = ROUTES.adminNewsletter;
  document.getElementById("link-reports").href = ROUTES.adminReports;

  // Governance shortcuts are for the super admin only
  if (profile.role === ROLES.SUPER_ADMIN) {
    document.getElementById("link-manage-admins").href = ROUTES.adminManageAdmins;
    document.getElementById("link-branding").href = ROUTES.adminBranding;
    document.getElementById("link-curation").href = ROUTES.adminHomepageCuration;
    document.getElementById("link-settings").href = ROUTES.adminSettings;
    document.getElementById("link-audit").href = ROUTES.adminAuditLogs;
    document.getElementById("governance-section").hidden = false;
  }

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