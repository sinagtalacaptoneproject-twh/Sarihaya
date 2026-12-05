// ============================================================
// Artwork detail page (PUBLIC to view): product-detail.html?id=<artwork id>
// Visitors can look at everything; adding to the cart and messaging the artist need a login.
// ============================================================
import { setupPublicPage } from "../components/pageSetup.js";
import { isSafeImageUrl } from "../components/artworkCard.js";
import { getPublishedArtworkById, getArtworkGallery, getArtworkImageUrl } from "../services/artworkService.js";
import { addToCart } from "../services/cartService.js";
import { getArtworkReviews } from "../services/reviewService.js";
import { createPager } from "../components/pager.js";
import { createRating } from "../components/rating.js";
import { createReviewItem } from "../components/reviewParts.js";
import { buildLoginUrl } from "../auth/authGuard.js";
import { formatPrice, getStockLabel } from "../utils/formatters.js";
import { isValidUuid, validateQuantity } from "../utils/validators.js";
import { ROLES, ROUTES, LOW_STOCK_THRESHOLD, PAGE_SIZE, getCategoryLabel } from "../config/constants.js";

// Show the main picture and, when there are several, small buttons to switch between them.
function showGallery(artwork, images) {
  const main = document.getElementById("detail-image");
  const thumbs = document.getElementById("gallery-thumbs");

  // Use the gallery; fall back to the cover for artworks that have no gallery rows
  const pictures = images.length > 0
    ? images.map((image) => ({ url: getArtworkImageUrl(image.path), alt: image.alt_text }))
    : artwork.image_path ? [{ url: getArtworkImageUrl(artwork.image_path), alt: artwork.alt_text || artwork.title }] : [];

  if (pictures.length === 0) return;

  function show(picture) {
    if (!isSafeImageUrl(picture.url)) return;
    main.src = picture.url;
    main.alt = picture.alt;
    main.hidden = false;
  }
  show(pictures[0]);

  if (pictures.length > 1) {
    thumbs.replaceChildren(
      ...pictures.map((picture, index) => {
        const item = document.createElement("li");
        const button = document.createElement("button");
        button.type = "button";
        button.className = "thumb-button";
        button.setAttribute("aria-label", "Show picture " + (index + 1) + " of " + pictures.length + ": " + picture.alt);
        const image = document.createElement("img");
        image.src = picture.url;
        image.alt = "";
        button.appendChild(image);
        button.addEventListener("click", () => show(picture));
        item.appendChild(button);
        return item;
      })
    );
  }
}

// Materials, size and weight, plus the tags (each tag searches the Shop).
function showSpecs(artwork) {
  const specs = [
    ["Materials", artwork.materials],
    ["Size", artwork.dimensions],
    ["Weight", artwork.weight_grams ? artwork.weight_grams + " g" : ""],
  ].filter(([, value]) => value);

  const list = document.getElementById("detail-specs");
  list.replaceChildren(
    ...specs.flatMap(([label, value]) => {
      const term = document.createElement("dt");
      term.textContent = label;
      const detail = document.createElement("dd");
      detail.textContent = value;
      return [term, detail];
    })
  );
  document.getElementById("specs-section").hidden = specs.length === 0;

  document.getElementById("detail-tags").replaceChildren(
    ...(artwork.tags || []).map((tag) => {
      const item = document.createElement("li");
      const link = document.createElement("a");
      link.className = "category-chip";
      link.href = ROUTES.shop + "?q=" + encodeURIComponent(tag);
      link.textContent = tag;
      item.appendChild(link);
      return item;
    })
  );
}

// Stars under the title, and the list of customer reviews (loaded a few at a time).
function showRatingAndReviews(artwork) {
  const ratingLine = document.getElementById("detail-rating");
  const rating = createRating(artwork.rating_avg, artwork.rating_count, { showEmpty: true });
  const parts = [rating];
  if (artwork.sold_count > 0) {
    const sold = document.createElement("span");
    sold.textContent = " · " + artwork.sold_count + " sold";
    parts.push(sold);
  }
  ratingLine.replaceChildren(...parts);

  document.getElementById("reviews-summary").replaceChildren(createRating(artwork.rating_avg, artwork.rating_count, { showEmpty: true }));

  const pager = createPager({
    listElement: document.getElementById("review-list"),
    statusElement: document.getElementById("reviews-status"),
    errorElement: document.getElementById("reviews-error"),
    moreButton: document.getElementById("reviews-more"),
    pageSize: PAGE_SIZE.reviews,
    fetchPage: async ({ from, limit }) => {
      const result = await getArtworkReviews({ artworkId: artwork.id, from, limit });
      return { items: result.reviews, hasMore: result.hasMore, error: result.error };
    },
    renderItem: (review) => createReviewItem(review),
    emptyText: "No reviews yet. Reviews appear here after customers receive this artwork.",
    countText: (shown) => "Showing " + shown + " review" + (shown === 1 ? "" : "s") + ".",
  });
  document.getElementById("reviews-section").hidden = false;
  pager.reset();
}

// Show the Add to Cart form, or the reason why the artwork cannot be bought, or the login prompt.
function setupCartSection(artwork, profile) {
  const section = document.getElementById("cart-section");
  const note = document.getElementById("cart-note");
  const form = document.getElementById("cart-form");

  // Visitors: ask them to log in (they come straight back to this artwork afterwards)
  if (!profile) {
    section.hidden = false;
    document.getElementById("login-link").href = buildLoginUrl();
    document.getElementById("register-link").href = ROUTES.register;
    document.getElementById("login-prompt").hidden = false;
    return;
  }

  if (profile.role === ROLES.ADMIN) return; // admins do not shop
  section.hidden = false;

  if (artwork.artist_id === profile.id) {
    note.textContent = "This is your own artwork, so you cannot buy it.";
    note.hidden = false;
    return;
  }
  if (artwork.stock <= 0) {
    note.textContent = "This artwork is out of stock right now.";
    note.hidden = false;
    return;
  }

  const quantityInput = document.getElementById("quantity");
  const quantityError = document.getElementById("quantity-error");
  const cartMessage = document.getElementById("cart-message");
  const cartSuccess = document.getElementById("cart-success");
  const addButton = document.getElementById("add-to-cart-button");
  const maxQuantity = Math.min(artwork.stock, 99);
  quantityInput.max = maxQuantity;
  form.hidden = false;
  document.getElementById("view-cart-link").href = ROUTES.cart;

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    quantityError.textContent = "";
    cartMessage.textContent = "";
    cartSuccess.textContent = "";
    quantityInput.removeAttribute("aria-invalid");

    // 1. Validate the quantity
    const quantity = quantityInput.value.trim();
    const problem = validateQuantity(quantity, maxQuantity);
    if (problem) {
      quantityError.textContent = problem;
      quantityInput.setAttribute("aria-invalid", "true");
      return;
    }

    // 2. Add to the cart
    addButton.disabled = true;
    addButton.textContent = "Adding...";

    const { error } = await addToCart({ artworkId: artwork.id, quantity: Number(quantity), stock: artwork.stock });

    addButton.disabled = false;
    addButton.textContent = "Add to Cart";

    if (error) {
      cartMessage.textContent = error;
      return;
    }
    cartSuccess.textContent = "Added to your cart.";
    document.getElementById("view-cart-row").hidden = false;
  });
}

// "Message the artist": buyers go to the chat, visitors go to log in first. Artists and admins do not see it.
function setupMessageLink(artwork, profile) {
  if (profile && profile.role !== ROLES.BUYER) return;

  const chatUrl = ROUTES.chat + "?artist=" + encodeURIComponent(artwork.artist_id);
  const link = document.getElementById("message-link");
  link.href = profile ? chatUrl : buildLoginUrl(chatUrl);
  link.textContent = profile ? "Message the artist" : "Log in to message the artist";
  document.getElementById("message-row").hidden = false;
}

async function init() {
  // Highlight "Shop" in the menu while viewing an artwork
  const profile = await setupPublicPage(ROUTES.shop);

  document.getElementById("back-link").href = ROUTES.shop;

  const status = document.getElementById("detail-status");
  const errorMessage = document.getElementById("detail-error");

  const id = new URLSearchParams(window.location.search).get("id");
  if (!isValidUuid(id)) {
    status.textContent = "";
    errorMessage.textContent = "This artwork could not be found.";
    return;
  }

  const { artwork, error } = await getPublishedArtworkById(id);
  status.textContent = "";

  if (error) {
    errorMessage.textContent = error;
    return;
  }
  if (!artwork) {
    errorMessage.textContent = "This artwork could not be found. It may have been removed.";
    return;
  }

  document.title = artwork.title + " | " + document.title.split("|").pop().trim();
  document.getElementById("detail-title").textContent = artwork.title;
  document.getElementById("detail-price").textContent = formatPrice(artwork.price);
  document.getElementById("detail-description").textContent = artwork.description || "";

  const categoryLabel = getCategoryLabel(artwork.category);
  const categoryElement = document.getElementById("detail-category");
  categoryElement.textContent = categoryLabel;
  categoryElement.hidden = !categoryLabel;

  const stockElement = document.getElementById("detail-stock");
  const stockText = getStockLabel(artwork.stock, LOW_STOCK_THRESHOLD);
  stockElement.textContent = stockText;
  stockElement.hidden = !stockText;
  if (stockText) stockElement.className = artwork.stock <= 0 ? "stock-note stock-note--out" : "stock-note stock-note--low";

  const artistLink = document.getElementById("detail-artist");
  artistLink.textContent = artwork.artist_name || "Unknown artist";
  artistLink.href = ROUTES.artistProfile + "?id=" + encodeURIComponent(artwork.artist_id);

  const { images } = await getArtworkGallery(artwork.id);
  showGallery(artwork, images);
  showSpecs(artwork);
  showRatingAndReviews(artwork);

  setupCartSection(artwork, profile);
  setupMessageLink(artwork, profile);

  document.getElementById("artwork-detail").hidden = false;
}

init();
