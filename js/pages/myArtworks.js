// ============================================================
// My Artworks page (artists only): see, edit, publish/unpublish and delete own artworks.
// Loaded a batch at a time, so it stays fast even with hundreds of artworks.
// ============================================================
import { setupPage } from "../components/pageSetup.js";
import { createPager } from "../components/pager.js";
import { isSafeImageUrl } from "../components/artworkCard.js";
import { getMyArtworks, updateArtworkStatus, deleteArtwork, getArtworkThumbUrl, getMyModerationNotes } from "../services/artworkService.js";
import { formatPrice, getStockLabel } from "../utils/formatters.js";
import { ROLES, ROUTES, LOW_STOCK_THRESHOLD, PAGE_SIZE } from "../config/constants.js";

const errorMessage = document.getElementById("list-error");
let pager = null;
let notes = [];

// Small helper to build an element.
function el(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text) element.textContent = text;
  return element;
}

// Build one artwork card: picture with status badge, title, price, stock and action buttons.
function createRow(artwork) {
  const isPublished = artwork.status === "published";
  const item = el("li", "my-artwork" + (isPublished ? "" : " my-artwork--draft"));

  // Picture (a soft gold box with words if there is no picture)
  const media = el("div", "my-artwork-media");
  const imageUrl = getArtworkThumbUrl(artwork);
  if (isSafeImageUrl(imageUrl)) {
    const image = document.createElement("img");
    image.src = imageUrl;
    image.alt = artwork.alt_text || artwork.title;
    image.loading = "lazy";
    image.decoding = "async";
    image.className = "my-artwork-image";
    media.appendChild(image);
  } else {
    media.appendChild(el("span", "my-artwork-noimage", "No picture yet"));
  }
  // The database allows three states: draft, published and hidden (hidden is shown like a draft)
  const statusLabel = isPublished ? "Published" : artwork.status === "hidden" ? "Hidden" : "Draft";
  media.appendChild(el("span", "mya-pill " + (isPublished ? "mya-pill--published" : "mya-pill--draft"), statusLabel));
  item.appendChild(media);

  // Title, price and stock
  const body = el("div", "my-artwork-body");
  body.appendChild(el("h2", "my-artwork-title", artwork.title));
  body.appendChild(el("p", "my-artwork-price", formatPrice(artwork.price)));

  const meta = el("p", "my-artwork-meta");
  meta.appendChild(el("span", "my-artwork-stock", "Stock: " + artwork.stock));
  const stockWarning = getStockLabel(artwork.stock, LOW_STOCK_THRESHOLD);
  if (stockWarning) {
    meta.appendChild(el("span", "mya-pill " + (artwork.stock <= 0 ? "mya-pill--out" : "mya-pill--low"), stockWarning));
  }
  body.appendChild(meta);
  body.appendChild(el("span", "visually-hidden",
    isPublished ? "Published: buyers can see it." : statusLabel + ": hidden from buyers."));
  const note = artwork.status === "hidden" && notes.find((entry) => entry.artwork_id === artwork.id);
  if (note) body.appendChild(el("p", "my-artwork-note", "Unpublished by an admin: " + note.reason));
  item.appendChild(body);

  // Actions
  const actions = el("div", "my-artwork-actions");

  const editLink = el("a", "btn btn-primary btn-edit", "Edit");
  editLink.href = ROUTES.editArtwork + "?id=" + encodeURIComponent(artwork.id);
  editLink.setAttribute("aria-label", "Edit " + artwork.title);

  const toggleButton = el("button", "btn btn-secondary btn-toggle", isPublished ? "Unpublish" : "Publish");
  toggleButton.type = "button";
  toggleButton.setAttribute("aria-label", (isPublished ? "Unpublish " : "Publish ") + artwork.title);
  toggleButton.addEventListener("click", () => handleToggle(artwork, toggleButton));

  const deleteButton = el("button", "btn btn-secondary btn-delete", "Delete");
  deleteButton.type = "button";
  deleteButton.setAttribute("aria-label", "Delete " + artwork.title);
  deleteButton.addEventListener("click", () => handleDelete(artwork, deleteButton));

  actions.append(editLink, toggleButton, deleteButton);
  item.appendChild(actions);

  return item;
}

// Show an error and bring it into view (the card may be far below the message).
function showError(message) {
  errorMessage.textContent = message;
  errorMessage.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

async function handleToggle(artwork, button) {
  errorMessage.textContent = "";
  button.disabled = true;
  const newStatus = artwork.status === "published" ? "draft" : "published";
  const { error } = await updateArtworkStatus(artwork.id, newStatus);

  if (error) {
    showError(error);
    button.disabled = false;
    return;
  }
  // Redraw just this card (reloading the whole list would collapse "Show more" and lose the
  // scroll position), and keep keyboard focus on the same button.
  const card = button.closest("li");
  artwork.status = newStatus;
  const fresh = createRow(artwork);
  card.replaceWith(fresh);
  fresh.querySelector(".btn-toggle").focus();
}

async function handleDelete(artwork, button) {
  errorMessage.textContent = "";
  if (!window.confirm('Delete "' + artwork.title + '"? This cannot be undone.')) return;

  button.disabled = true;
  const { error } = await deleteArtwork(artwork);

  if (error) {
    showError(error);
    button.disabled = false;
    return;
  }
  await pager.reset();
  // The button that had focus is gone: move focus to the page title so keyboard and screen reader users are not lost
  document.getElementById("mya-title").focus();
}

// Removed artworks no longer have a card, so their reasons are listed above the grid.
function showRemovedNotes() {
  const removed = notes.filter((note) => note.action === "remove");
  if (removed.length === 0) return;
  const box = el("section", "mya-notes");
  box.appendChild(el("h2", "", "Removed by an admin"));
  const list = el("ul");
  removed.forEach((note) => list.appendChild(el("li", "", note.artwork_title + ": " + note.reason)));
  box.appendChild(list);
  document.getElementById("my-artworks-list").before(box);
}

async function fetchPage({ from, limit }) {
  const result = await getMyArtworks({ from, limit });
  return { items: result.artworks, hasMore: result.hasMore, error: result.error };
}

async function init() {
  // Only artists can open this page; others go to their own page
  const profile = await setupPage([ROLES.ARTIST], ROUTES.myArtworks);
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
    emptyText: "You have not uploaded any artworks yet. Use \"Upload New Artwork\" to add your first one.",
    countText: (shown, hasMore) => "Showing " + shown + " artwork" + (shown === 1 ? "" : "s") + (hasMore ? ". Use \"Show more\" to see more." : "."),
  });
  notes = await getMyModerationNotes();
  showRemovedNotes();
  await pager.reset();
}

init();
