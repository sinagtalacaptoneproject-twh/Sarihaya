// ============================================================
// My Artworks page (artists only): see, edit, publish/unpublish and delete own artworks.
// Loaded a batch at a time, so it stays fast even with hundreds of artworks.
// ============================================================
import { setupPage } from "../components/pageSetup.js";
import { createPager } from "../components/pager.js";
import { isSafeImageUrl } from "../components/artworkCard.js";
import { getMyArtworks, updateArtworkStatus, deleteArtwork, getArtworkThumbUrl } from "../services/artworkService.js";
import { formatPrice, getStockLabel } from "../utils/formatters.js";
import { ROLES, ROUTES, LOW_STOCK_THRESHOLD, PAGE_SIZE } from "../config/constants.js";

const errorMessage = document.getElementById("list-error");
let pager = null;

// Build one artwork row with its action buttons.
function createRow(artwork) {
  const item = document.createElement("li");
  item.className = "my-artwork";

  const imageUrl = getArtworkThumbUrl(artwork);
  if (isSafeImageUrl(imageUrl)) {
    const image = document.createElement("img");
    image.src = imageUrl;
    image.alt = artwork.alt_text || artwork.title;
    image.loading = "lazy";
    image.decoding = "async";
    image.className = "my-artwork-image";
    item.appendChild(image);
  }

  const title = document.createElement("h2");
  title.textContent = artwork.title;
  item.appendChild(title);

  const price = document.createElement("p");
  price.textContent = formatPrice(artwork.price);
  item.appendChild(price);

  // Stock, with a warning when it is low or gone
  const stock = document.createElement("p");
  const stockWarning = getStockLabel(artwork.stock, LOW_STOCK_THRESHOLD);
  stock.textContent = "Stock: " + artwork.stock + (stockWarning ? " (" + (artwork.stock <= 0 ? "OUT OF STOCK" : "LOW STOCK") + ")" : "");
  if (stockWarning) stock.className = artwork.stock <= 0 ? "stock-note stock-note--out" : "stock-note stock-note--low";
  item.appendChild(stock);

  const isPublished = artwork.status === "published";
  const state = document.createElement("p");
  state.textContent = isPublished ? "Status: Published (buyers can see it)" : "Status: Draft (hidden from buyers)";
  item.appendChild(state);

  // Edit link (price, stock, details, pictures)
  const editLink = document.createElement("a");
  editLink.href = ROUTES.editArtwork + "?id=" + encodeURIComponent(artwork.id);
  editLink.className = "btn btn-primary";
  editLink.textContent = "Edit";
  editLink.setAttribute("aria-label", "Edit " + artwork.title);
  item.appendChild(editLink);

  // Publish / Unpublish button
  const toggleButton = document.createElement("button");
  toggleButton.type = "button";
  toggleButton.className = "btn btn-secondary";
  toggleButton.textContent = isPublished ? "Unpublish" : "Publish";
  toggleButton.setAttribute("aria-label", (isPublished ? "Unpublish " : "Publish ") + artwork.title);
  toggleButton.addEventListener("click", () => handleToggle(artwork, toggleButton));
  item.appendChild(toggleButton);

  // Delete button
  const deleteButton = document.createElement("button");
  deleteButton.type = "button";
  deleteButton.className = "btn btn-secondary";
  deleteButton.textContent = "Delete";
  deleteButton.setAttribute("aria-label", "Delete " + artwork.title);
  deleteButton.addEventListener("click", () => handleDelete(artwork, deleteButton));
  item.appendChild(deleteButton);

  return item;
}

async function handleToggle(artwork, button) {
  errorMessage.textContent = "";
  button.disabled = true;
  const newStatus = artwork.status === "published" ? "draft" : "published";
  const { error } = await updateArtworkStatus(artwork.id, newStatus);

  if (error) {
    errorMessage.textContent = error;
    button.disabled = false;
    return;
  }
  await pager.reset();
}

async function handleDelete(artwork, button) {
  errorMessage.textContent = "";
  if (!window.confirm('Delete "' + artwork.title + '"? This cannot be undone.')) return;

  button.disabled = true;
  const { error } = await deleteArtwork(artwork);

  if (error) {
    errorMessage.textContent = error;
    button.disabled = false;
    return;
  }
  await pager.reset();
}

async function fetchPage({ from, limit }) {
  const result = await getMyArtworks({ from, limit });
  return { items: result.artworks, hasMore: result.hasMore, error: result.error };
}

async function init() {
  // Only artists can open this page; others go to their own page
  const profile = await setupPage([ROLES.ARTIST], ROUTES.artistDashboard);
  if (!profile) return;

  document.getElementById("add-link").href = ROUTES.addArtwork;

  pager = createPager({
    listElement: document.getElementById("my-artworks-list"),
    statusElement: document.getElementById("list-status"),
    errorElement: errorMessage,
    moreButton: document.getElementById("more-button"),
    pageSize: PAGE_SIZE.list,
    fetchPage,
    renderItem: createRow,
    emptyText: "You have not uploaded any artworks yet.",
    countText: (shown, hasMore) => "Showing " + shown + " artwork" + (shown === 1 ? "" : "s") + (hasMore ? ". Use \"Show more\" to see more." : "."),
  });
  await pager.reset();
}

init();
