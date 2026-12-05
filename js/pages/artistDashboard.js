// ============================================================
// Artist dashboard (artists only): totals and stock alerts
// ============================================================
import { setupPage } from "../components/pageSetup.js";
import { getMyArtworkTotals, getLowStockArtworks } from "../services/artworkService.js";
import { ROLES, ROUTES, LOW_STOCK_THRESHOLD } from "../config/constants.js";

// Build one stock alert with a link to edit that artwork.
function createAlertItem(artwork) {
  const item = document.createElement("li");
  const link = document.createElement("a");
  link.href = ROUTES.editArtwork + "?id=" + encodeURIComponent(artwork.id);
  link.textContent = artwork.title;
  item.appendChild(link);

  item.append(artwork.stock <= 0 ? ": OUT OF STOCK. Buyers cannot buy it." : ": only " + artwork.stock + " left. Time to restock!");
  return item;
}

async function init() {
  // Buyers and admins are redirected to their own pages
  const profile = await setupPage([ROLES.ARTIST]);
  if (!profile) return;

  document.getElementById("user-name").textContent = profile.full_name || profile.email;
  document.getElementById("add-link").href = ROUTES.addArtwork;
  document.getElementById("my-artworks-link").href = ROUTES.myArtworks;
  document.getElementById("edit-profile-link").href = ROUTES.artistEditProfile;

  // Totals
  const message = document.getElementById("stats-message");
  const { total, published, error } = await getMyArtworkTotals();

  if (error) {
    message.textContent = error;
  } else {
    document.getElementById("stat-total").textContent = total;
    document.getElementById("stat-published").textContent = published;
    document.getElementById("stat-drafts").textContent = total - published;
    message.textContent = "";
  }

  // Stock alerts (published artworks with 3 or fewer left)
  const alertsMessage = document.getElementById("alerts-message");
  const { artworks: lowStock, error: stockError } = await getLowStockArtworks();

  if (stockError) {
    alertsMessage.textContent = stockError;
    return;
  }
  document.getElementById("alerts-list").replaceChildren(...lowStock.map(createAlertItem));
  alertsMessage.textContent = lowStock.length === 0
    ? "All good! None of your published artworks are running low (alerts start at " + LOW_STOCK_THRESHOLD + " or fewer)."
    : lowStock.length + " artwork(s) need attention:";
}

init();
