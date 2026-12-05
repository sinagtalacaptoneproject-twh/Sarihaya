// ============================================================
// Admin dashboard (admins only): lists all user profiles
// ============================================================
import { setupPage } from "../components/pageSetup.js";
import { createPager } from "../components/pager.js";
import { getAllProfiles } from "../services/profileService.js";
import { getPendingApplicationCount } from "../services/sellerApplicationService.js";
import { ROLES, ROUTES } from "../config/constants.js";

// Build one row of the users table (textContent keeps it safe from HTML injection).
function createUserRow(profile) {
  const row = document.createElement("tr");
  [profile.email, profile.full_name || "-", profile.role].forEach((value) => {
    const cell = document.createElement("td");
    cell.textContent = value;
    row.appendChild(cell);
  });
  return row;
}

async function init() {
  // Buyers and artists are redirected to their own pages
  const profile = await setupPage([ROLES.ADMIN]);
  if (!profile) return;

  document.getElementById("user-email").textContent = profile.email;
  document.getElementById("applications-link").href = ROUTES.adminApplications;

  const { count, error: countError } = await getPendingApplicationCount();
  document.getElementById("pending-message").textContent = countError
    ? countError
    : count === 0
      ? "No applications are waiting for review."
      : count + " application(s) waiting for review.";

  const tbody = document.getElementById("users-body");
  const pager = createPager({
    listElement: tbody,
    statusElement: document.getElementById("users-message"),
    errorElement: document.getElementById("users-message"),
    moreButton: document.getElementById("more-button"),
    pageSize: 25,
    fetchPage: async ({ from, limit }) => {
      const result = await getAllProfiles({ from, limit });
      return { items: result.profiles, hasMore: result.hasMore, error: result.error };
    },
    renderItem: createUserRow,
    emptyText: "No users yet.",
    countText: (shown, hasMore) => "Showing " + shown + " user" + (shown === 1 ? "" : "s") + (hasMore ? ". Use \"Show more\" to see more." : "."),
  });
  await pager.reset();
}

init();
