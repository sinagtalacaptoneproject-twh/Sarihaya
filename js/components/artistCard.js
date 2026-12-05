// ============================================================
// Builds one artist card (used on Home and on the Artists page).
// textContent is used everywhere so profile text can never inject HTML.
// ============================================================
import { ROUTES } from "../config/constants.js";
import { isSafeImageUrl } from "./artworkCard.js";
import { createRating } from "./rating.js";

// artist = { id, full_name, specialty, location, avatar_url, artwork_count, open_for_commission }
export function createArtistCard(artist) {
  const displayName = artist.full_name || "Unnamed artist";
  const profileUrl = ROUTES.artistProfile + "?id=" + encodeURIComponent(artist.id);

  const item = document.createElement("li");
  const card = document.createElement("article");
  card.className = "artist-card";

  // Photo, or the artist's first letter when they have no photo
  const photo = document.createElement("div");
  photo.className = "artist-card-photo";
  if (isSafeImageUrl(artist.avatar_url)) {
    const image = document.createElement("img");
    image.src = artist.avatar_url;
    image.alt = "Profile photo of " + displayName;
    image.loading = "lazy";
    image.decoding = "async";
    photo.appendChild(image);
  } else {
    photo.setAttribute("aria-hidden", "true");
    photo.textContent = displayName.charAt(0).toUpperCase();
  }
  card.appendChild(photo);

  const body = document.createElement("div");
  body.className = "artist-card-body";

  const heading = document.createElement("h3");
  const link = document.createElement("a");
  link.href = profileUrl;
  link.textContent = displayName;
  heading.appendChild(link);
  body.appendChild(heading);

  if (artist.tagline) {
    const tagline = document.createElement("p");
    tagline.className = "artist-card-tagline";
    tagline.textContent = artist.tagline;
    body.appendChild(tagline);
  }
  if (artist.specialty) {
    const specialty = document.createElement("p");
    specialty.textContent = artist.specialty;
    body.appendChild(specialty);
  }
  if (artist.location) {
    const location = document.createElement("p");
    location.className = "muted";
    location.textContent = artist.location;
    body.appendChild(location);
  }

  const rating = createRating(artist.rating_avg, artist.review_count);
  if (rating) {
    const ratingLine = document.createElement("p");
    ratingLine.appendChild(rating);
    body.appendChild(ratingLine);
  }

  const meta = document.createElement("p");
  meta.className = "artist-card-meta";
  const count = document.createElement("span");
  count.className = "tag";
  count.textContent = artist.artwork_count + (artist.artwork_count === 1 ? " artwork" : " artworks");
  meta.appendChild(count);
  if (artist.open_for_commission) {
    const commission = document.createElement("span");
    commission.className = "tag tag--accent";
    commission.textContent = "Open for commissions";
    meta.appendChild(commission);
  }
  body.appendChild(meta);

  card.appendChild(body);
  item.appendChild(card);
  return item;
}
