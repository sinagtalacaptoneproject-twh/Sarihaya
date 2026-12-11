// ============================================================
// One product card for the Discover page: gold frame, bestseller ribbon, heart, quick "Add to cart".
// textContent is used everywhere so artwork text can never inject HTML.
// createDiscoverCard(options) returns a function the pager can call for each artwork.
// ============================================================
import { ROUTES, LOW_STOCK_THRESHOLD, BESTSELLER_MIN_SOLD, getCategoryLabel } from "../config/constants.js";
import { formatPrice, getStockLabel } from "../utils/formatters.js";
import { getArtworkThumbUrl } from "../services/artworkService.js";
import { isSafeImageUrl } from "./artworkCard.js";
import { createRating } from "./rating.js";
import { isSaved, toggleSaved } from "../utils/wishlist.js";

const HEART =
  '<svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20.5s-7.5-4.6-9.2-9.4C1.7 7.9 3.6 4.5 7 4.5c2 0 3.5 1.1 5 3 1.5-1.9 3-3 5-3 3.4 0 5.3 3.4 4.2 6.6C19.5 15.9 12 20.5 12 20.5z"/></svg>';
const BAG =
  '<svg aria-hidden="true" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M5 8h14l-1 12H6L5 8z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/></svg>';
const IMAGE_FALLBACK =
  '<svg aria-hidden="true" viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M21 16l-5-5-8 8"/></svg>';

function el(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text) element.textContent = text;
  return element;
}

// onAddToCart(artwork, button) and onSavedChange(artwork, isNowSaved) are supplied by the page.
export function createDiscoverCard({ onAddToCart, onSavedChange }) {
  let index = 0;

  return function renderCard(artwork) {
    const detailUrl = ROUTES.productDetail + "?id=" + encodeURIComponent(artwork.id);
    const outOfStock = artwork.stock !== undefined && artwork.stock <= 0;

    const item = el("li", "dcard-item");
    item.style.setProperty("--i", String(index++ % 12)); // staggers the entrance of each batch

    const card = el("article", "dcard");

    // ----- Picture -----
    const media = el("div", "dcard-media");
    const mediaLink = el("a", "dcard-media-link");
    mediaLink.href = detailUrl;
    mediaLink.tabIndex = -1;
    mediaLink.setAttribute("aria-hidden", "true");

    const imageUrl = getArtworkThumbUrl(artwork);
    if (isSafeImageUrl(imageUrl)) {
      const image = document.createElement("img");
      image.alt = "";
      image.loading = "lazy";
      image.decoding = "async";
      image.addEventListener("load", () => image.classList.add("is-loaded"));
      image.addEventListener("error", () => {
        image.remove();
        const fallback = el("span", "dcard-fallback");
        fallback.innerHTML = IMAGE_FALLBACK;
        mediaLink.appendChild(fallback);
      });
      image.src = imageUrl;
      mediaLink.appendChild(image);
      if (image.complete && image.naturalWidth > 0) image.classList.add("is-loaded");
    } else {
      const fallback = el("span", "dcard-fallback");
      fallback.innerHTML = IMAGE_FALLBACK;
      mediaLink.appendChild(fallback);
    }
    media.appendChild(mediaLink);

    if (outOfStock) {
      media.appendChild(el("span", "dcard-ribbon dcard-ribbon--out", "Out of stock"));
    } else if ((Number(artwork.sold_count) || 0) >= BESTSELLER_MIN_SOLD) {
      media.appendChild(el("span", "dcard-ribbon", "Bestseller"));
    }

    // ----- Heart -----
    const heart = el("button", "dcard-heart");
    heart.type = "button";
    heart.innerHTML = HEART;
    function paintHeart(saved) {
      heart.classList.toggle("is-saved", saved);
      heart.setAttribute("aria-pressed", String(saved));
      heart.setAttribute("aria-label", (saved ? "Remove " : "Save ") + artwork.title + (saved ? " from saved" : " to saved"));
    }
    paintHeart(isSaved(artwork.id));
    // Favorites load from the database a moment after the cards appear: repaint when they arrive
    const repaintHeart = () => {
      if (!heart.isConnected) return;
      paintHeart(isSaved(artwork.id));
    };
    window.addEventListener("wishlist-changed", repaintHeart);
    heart.addEventListener("click", () => {
      const saved = toggleSaved(artwork.id);
      paintHeart(saved);
      heart.classList.remove("is-popping");
      void heart.offsetWidth; // restart the pop animation
      heart.classList.add("is-popping");
      if (onSavedChange) onSavedChange(artwork, saved);
    });
    media.appendChild(heart);

    // ----- Quick add (slides up on hover/focus; always visible on touch screens) -----
    if (!outOfStock) {
      const add = el("button", "dcard-add");
      add.type = "button";
      add.innerHTML = BAG;
      add.append(" Add to cart");
      add.setAttribute("aria-label", "Add " + artwork.title + " to cart");
      add.addEventListener("click", () => onAddToCart && onAddToCart(artwork, add));
      media.appendChild(add);
    }
    card.appendChild(media);

    // ----- Text -----
    const body = el("div", "dcard-body");
    const label = getCategoryLabel(artwork.category);
    if (label) body.appendChild(el("p", "dcard-tag", label));

    const heading = el("h3", "dcard-title");
    const link = el("a");
    link.href = detailUrl;
    link.textContent = artwork.title;
    heading.appendChild(link);
    body.appendChild(heading);

    const by = el("p", "dcard-artist");
    by.append("by ");
    if (artwork.artist_id) {
      const artistLink = el("a");
      artistLink.href = ROUTES.artistProfile + "?id=" + encodeURIComponent(artwork.artist_id);
      artistLink.textContent = artwork.artist_name || "Unknown artist";
      by.appendChild(artistLink);
    } else {
      by.append(artwork.artist_name || "Unknown artist");
    }
    body.appendChild(by);

    const rating = createRating(artwork.rating_avg, artwork.rating_count);
    if (rating) {
      const line = el("p", "dcard-rating");
      line.appendChild(rating);
      body.appendChild(line);
    }

    const foot = el("div", "dcard-foot");
    foot.appendChild(el("p", "dcard-price", formatPrice(artwork.price)));
    const stockText = getStockLabel(artwork.stock, LOW_STOCK_THRESHOLD);
    if (stockText && !outOfStock) foot.appendChild(el("p", "dcard-stock", stockText));
    body.appendChild(foot);

    card.appendChild(body);
    item.appendChild(card);
    return item;
  };
}