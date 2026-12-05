// ============================================================
// Builds one artwork card for the buyer pages (Home, Shop, artist portfolios).
// textContent is used everywhere so artwork text can never inject HTML.
// ============================================================
import { ROUTES, LOW_STOCK_THRESHOLD, getCategoryLabel } from "../config/constants.js";
import { formatPrice, getStockLabel } from "../utils/formatters.js";
import { getArtworkThumbUrl } from "../services/artworkService.js";
import { createRating } from "./rating.js";

// Only allow normal web image addresses (blocks things like "javascript:" links).
export function isSafeImageUrl(url) {
  return typeof url === "string" && /^https?:\/\//i.test(url);
}

// Returns a <li> containing the card. The picture and title link to the artwork's detail page.
export function createArtworkCard(artwork) {
  const detailUrl = ROUTES.productDetail + "?id=" + encodeURIComponent(artwork.id);

  const item = document.createElement("li");
  const card = document.createElement("article");
  card.className = "artwork-card";

  // Picture (the title link below already names it, so this link is skipped by keyboards and screen readers)
  const media = document.createElement("a");
  media.className = "artwork-card-media";
  media.href = detailUrl;
  media.tabIndex = -1;
  media.setAttribute("aria-hidden", "true");
  const imageUrl = getArtworkThumbUrl(artwork); // small preview: fast to load
  if (isSafeImageUrl(imageUrl)) {
    const image = document.createElement("img");
    image.src = imageUrl;
    image.alt = "";
    image.loading = "lazy";
    image.decoding = "async";
    media.appendChild(image);
  }
  if (artwork.stock !== undefined && artwork.stock <= 0) {
    const badge = document.createElement("span");
    badge.className = "badge badge--out";
    badge.textContent = "Out of stock";
    media.appendChild(badge);
  }
  card.appendChild(media);

  const body = document.createElement("div");
  body.className = "artwork-card-body";

  const categoryLabel = getCategoryLabel(artwork.category);
  if (categoryLabel) {
    const tag = document.createElement("p");
    tag.className = "tag";
    tag.textContent = categoryLabel;
    body.appendChild(tag);
  }

  const heading = document.createElement("h3");
  const link = document.createElement("a");
  link.href = detailUrl;
  link.textContent = artwork.title;
  heading.appendChild(link);
  body.appendChild(heading);

  const artist = document.createElement("p");
  artist.className = "artwork-card-artist";
  artist.append("by ");
  if (artwork.artist_id) {
    const artistLink = document.createElement("a");
    artistLink.href = ROUTES.artistProfile + "?id=" + encodeURIComponent(artwork.artist_id);
    artistLink.textContent = artwork.artist_name || "Unknown artist";
    artist.appendChild(artistLink);
  } else {
    artist.append(artwork.artist_name || "Unknown artist");
  }
  body.appendChild(artist);

  // Stars and number of reviews (only when there are reviews)
  const rating = createRating(artwork.rating_avg, artwork.rating_count);
  if (rating) {
    const ratingLine = document.createElement("p");
    ratingLine.className = "artwork-card-rating";
    ratingLine.appendChild(rating);
    body.appendChild(ratingLine);
  }

  const price = document.createElement("p");
  price.className = "price";
  price.textContent = formatPrice(artwork.price);
  body.appendChild(price);

  // "Only N left" (out of stock is shown on the picture)
  const stockText = getStockLabel(artwork.stock, LOW_STOCK_THRESHOLD);
  if (stockText && artwork.stock > 0) {
    const stock = document.createElement("p");
    stock.className = "stock-note stock-note--low";
    stock.textContent = stockText;
    body.appendChild(stock);
  }

  card.appendChild(body);
  item.appendChild(card);
  return item;
}
