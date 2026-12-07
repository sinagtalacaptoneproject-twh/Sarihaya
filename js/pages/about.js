// ============================================================
// About page (PUBLIC): our story, mission/vision, values and a
// "Meet the makers" strip that features real artists from the database.
// ============================================================
import { setupPublicPage } from "../components/pageSetup.js";
import { renderSiteFooter } from "../components/footer.js";
import { isSafeImageUrl } from "../components/artworkCard.js";
import { getArtists } from "../services/artworkService.js";
import { ROUTES } from "../config/constants.js";

// How many artists to feature. Artists are the top sellers / best rated, the same
// ordering the Home page uses, so the section refreshes itself as artists join.
const FEATURED_MAKERS = 4;

// Yellow head-and-shoulders picture shown when an artist has no profile photo yet.
const PLACEHOLDER_SVG =
  '<svg viewBox="0 0 120 120" aria-hidden="true" focusable="false">' +
  '<circle cx="60" cy="40" r="24"/>' +
  '<path d="M12 112c0-28 20-46 48-46s48 18 48 46z"/>' +
  "</svg>";

// One featured artist. textContent is used for all profile text so it can never inject HTML.
function createMakerCard(artist) {
  const name = artist.full_name || "Unnamed artist";
  const profileUrl = ROUTES.artistProfile + "?id=" + encodeURIComponent(artist.id);

  const item = document.createElement("li");
  const card = document.createElement("article");
  card.className = "maker-card";

  const photo = document.createElement("div");
  photo.className = "maker-photo";
  if (isSafeImageUrl(artist.avatar_url)) {
    const image = document.createElement("img");
    image.src = artist.avatar_url;
    image.alt = "Profile photo of " + name;
    image.loading = "lazy";
    image.decoding = "async";
    photo.appendChild(image);
  } else {
    photo.classList.add("maker-photo--empty");
    photo.setAttribute("aria-hidden", "true");
    photo.innerHTML = PLACEHOLDER_SVG; // constant markup above, no user text
  }

  const body = document.createElement("div");
  body.className = "maker-body";

  const heading = document.createElement("h3");
  heading.className = "maker-name";
  heading.textContent = name;
  body.appendChild(heading);

  const role = artist.specialty || artist.tagline;
  if (role) {
    const line = document.createElement("p");
    line.className = "maker-line";
    line.textContent = role;
    body.appendChild(line);
  }
  if (artist.location) {
    const place = document.createElement("p");
    place.className = "maker-line";
    place.textContent = artist.location;
    body.appendChild(place);
  }

  // The whole card is clickable through this link (see ::after in about.css).
  const link = document.createElement("a");
  link.className = "maker-link";
  link.href = profileUrl;
  link.append("View profile ");
  const arrow = document.createElement("span");
  arrow.setAttribute("aria-hidden", "true");
  arrow.textContent = "›";
  const hidden = document.createElement("span");
  hidden.className = "visually-hidden";
  hidden.textContent = " of " + name;
  link.append(arrow, hidden);
  body.appendChild(link);

  card.append(photo, body);
  item.appendChild(card);
  return item;
}

async function showMakers() {
  const status = document.getElementById("makers-status");
  const list = document.getElementById("makers-list");

  const { artists, error } = await getArtists({ limit: FEATURED_MAKERS, sort: "popular" });
  if (error) {
    status.textContent = error;
    return;
  }
  if (artists.length === 0) {
    status.textContent = "Our first featured makers are joining soon. Please check back.";
    return;
  }
  list.replaceChildren(...artists.map(createMakerCard));
  status.textContent = "";
  status.hidden = true;
}

async function init() {
  const profile = await setupPublicPage(ROUTES.about);
  renderSiteFooter();
  document.getElementById("makers-all").href = ROUTES.artists;
  document.getElementById("makers-join").href = ROUTES.sellerApply;
  await showMakers();
}

init();
