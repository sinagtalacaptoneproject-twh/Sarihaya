// ============================================================
// Artist dashboard (artists only): totals, things waiting for the artist, and stock alerts
// ============================================================
import { setupPage } from "../components/pageSetup.js";
import { getMyArtworkTotals, getLowStockArtworks } from "../services/artworkService.js";
import { getNewOrderCount } from "../services/orderService.js";
import { getUnansweredReviewCount } from "../services/reviewService.js";
import { getPendingCommissionCount } from "../services/commissionService.js";
import { ROLES, ROUTES, LOW_STOCK_THRESHOLD } from "../config/constants.js";

// Build one stock alert: the artwork name, a status pill (always words, never colour alone)
// and a button that opens the edit page so the artist can restock.
function createAlertItem(artwork) {
  const outOfStock = artwork.stock <= 0;

  const item = document.createElement("li");
  item.className = "dash-alert " + (outOfStock ? "dash-alert--out" : "dash-alert--low");

  const text = document.createElement("div");
  text.className = "dash-alert-text";

  const title = document.createElement("p");
  title.className = "dash-alert-title";
  title.textContent = artwork.title;

  const note = document.createElement("p");
  note.className = "dash-alert-note";
  note.textContent = outOfStock ? "Buyers cannot buy it." : "Time to restock!";
  text.append(title, note);

  const pill = document.createElement("span");
  pill.className = "dash-pill " + (outOfStock ? "dash-pill--out" : "dash-pill--low");
  pill.textContent = outOfStock ? "Out of stock" : "Only " + artwork.stock + " left";

  const link = document.createElement("a");
  link.className = "btn btn-secondary dash-alert-btn";
  link.href = ROUTES.editArtwork + "?id=" + encodeURIComponent(artwork.id);
  link.textContent = "Restock";
  link.setAttribute("aria-label", "Restock " + artwork.title);

  item.append(text, pill, link);
  return item;
}

// Fill one "Waiting for You" card. singular/plural/none are the sentences shown under the title.
function showTask(name, count, notes) {
  const card = document.getElementById("task-" + name);
  document.getElementById("task-" + name + "-count").textContent = count;
  document.getElementById("task-" + name + "-note").textContent =
    count === 0 ? notes.none : count === 1 ? notes.one : notes.many;
  card.classList.toggle("dash-task--active", count > 0);
}

async function loadTasks() {
  // These three never throw: they return 0 when something goes wrong.
  const [orders, reviews, commissions] = await Promise.all([
    getNewOrderCount(),
    getUnansweredReviewCount(),
    getPendingCommissionCount(),
  ]);

  showTask("orders", orders, {
    none: "No new orders right now.",
    one: "1 order is waiting for you to confirm.",
    many: orders + " orders are waiting for you to confirm.",
  });
  showTask("reviews", reviews, {
    none: "You have replied to every review.",
    one: "1 review is waiting for your reply.",
    many: reviews + " reviews are waiting for your reply.",
  });
  showTask("commissions", commissions, {
    none: "No requests waiting for an answer.",
    one: "1 request is waiting for your answer.",
    many: commissions + " requests are waiting for your answer.",
  });
}

async function loadTotals() {
  const message = document.getElementById("stats-message");
  const { total, published, error } = await getMyArtworkTotals();

  if (error) {
    message.textContent = error;
    return;
  }
  document.getElementById("stat-total").textContent = total;
  document.getElementById("stat-published").textContent = published;
  document.getElementById("stat-drafts").textContent = total - published;
  message.textContent = "";
}

// Stock alerts (published artworks with 3 or fewer left)
async function loadStockAlerts() {
  const alertsMessage = document.getElementById("alerts-message");
  const { artworks: lowStock, error } = await getLowStockArtworks();

  if (error) {
    alertsMessage.textContent = error;
    return;
  }
  document.getElementById("alerts-list").replaceChildren(...lowStock.map(createAlertItem));
  alertsMessage.textContent = lowStock.length === 0
    ? "All good! None of your published artworks are running low (alerts start at " + LOW_STOCK_THRESHOLD + " or fewer)."
    : lowStock.length + (lowStock.length === 1 ? " artwork needs" : " artworks need") + " attention:";
}

async function init() {
  // Buyers and admins are redirected to their own pages
  const profile = await setupPage([ROLES.ARTIST]);
  if (!profile) return;

  document.getElementById("user-name").textContent = profile.full_name || profile.email;
  document.getElementById("add-link").href = ROUTES.addArtwork;
  document.getElementById("my-artworks-link").href = ROUTES.myArtworks;
  document.getElementById("messages-link").href = ROUTES.inbox;
  document.getElementById("edit-profile-link").href = ROUTES.artistEditProfile;
  document.getElementById("task-orders").href = ROUTES.artistOrders;
  document.getElementById("task-reviews").href = ROUTES.artistReviews;
  document.getElementById("task-commissions").href = ROUTES.artistCommissions;

  // The three sections load at the same time, so the page fills in faster
  await Promise.all([loadTotals(), loadTasks(), loadStockAlerts()]);
}

init();
