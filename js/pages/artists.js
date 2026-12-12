// ============================================================
// Artists page (PUBLIC): artists who have published artworks.
// The database searches and pages the list, so only one small batch loads at a time.
// ============================================================
import { setupPublicPage } from "../components/pageSetup.js";
import { createPager } from "../components/pager.js";
import { isSafeImageUrl } from "../components/artworkCard.js";
import { getArtists } from "../services/artworkService.js";
import { ROUTES, PAGE_SIZE, DEFAULT_AVATAR } from "../config/constants.js";

const SEARCH_DELAY_MS = 350;

const ABAKA_DECOR = new URL("../../assets/images/Artist Page/abakaRed.svg", import.meta.url).pathname;

const searchInput = document.getElementById("search");
const commissionInput = document.getElementById("commission");
const statusEl = document.getElementById("artists-status");
const errorEl = document.getElementById("artists-error");
const listEl = document.getElementById("artist-list");
const moreButton = document.getElementById("more-button");

let pager = null;
let searchTimer = null;

function formatStars(rating) {
  const filled = Math.max(0, Math.min(5, Math.round(Number(rating) || 0)));
  return "★".repeat(filled) + "☆".repeat(5 - filled);
}

function buildArtistCard(artist) {
  const item = document.createElement("li");

  const card = document.createElement("article");
  card.className = "artist-catalog-card";

  // Left visual column: abakaRed.svg + circular profile picture
  const visual = document.createElement("div");
  visual.className = "artist-card-visual";

  const abaka = document.createElement("img");
  abaka.className = "artist-card-abaka";
  abaka.src = ABAKA_DECOR;
  abaka.alt = "";
  abaka.setAttribute("aria-hidden", "true");

  const ring = document.createElement("div");
  ring.className = "artist-card-avatar-ring";

  const avatar = document.createElement("img");
  avatar.className = "artist-card-avatar";
  avatar.src = isSafeImageUrl(artist.avatar_url) ? artist.avatar_url : DEFAULT_AVATAR;
  avatar.alt = (artist.full_name || "Artist") + " portrait";
  avatar.loading = "lazy";
  avatar.addEventListener("error", () => {
    if (avatar.src !== DEFAULT_AVATAR) avatar.src = DEFAULT_AVATAR;
  });

  ring.appendChild(avatar);
  visual.append(abaka, ring);

  // Right details column
  const info = document.createElement("div");
  info.className = "artist-card-info";

  const name = document.createElement("h2");
  name.className = "artist-card-name";
  // The name is the card's main link; CSS stretches it over the whole card so a click anywhere opens the profile
  const nameLink = document.createElement("a");
  nameLink.className = "artist-card-link";
  nameLink.href = ROUTES.artistProfile + "?id=" + encodeURIComponent(artist.id);
  nameLink.textContent = artist.full_name || "Filipino Artist";
  name.appendChild(nameLink);

  const role = document.createElement("p");
  role.className = "artist-card-role";
  role.textContent = artist.specialty
    ? "ARTIST · " + artist.specialty
    : "ARTIST AND SHOP OWNER";

  const ratingRow = document.createElement("p");
  ratingRow.className = "artist-card-rating";

  const avg = Number(artist.rating_avg || 0);
  const count = Number(artist.review_count || 0);

  const stars = document.createElement("span");
  stars.className = "artist-card-stars";
  stars.setAttribute("aria-hidden", "true");
  stars.textContent = formatStars(avg > 0 ? avg : 5);

  const ratingText = document.createElement("span");
  ratingText.textContent = count > 0
    ? `${avg.toFixed(1)} · ${count} customer ${count === 1 ? "review" : "reviews"}`
    : "New shop · 0 customer reviews";

  ratingRow.append(stars, ratingText);

  const bio = document.createElement("p");
  bio.className = "artist-card-bio";
  bio.textContent =
    artist.tagline ||
    artist.specialty ||
    "Handcrafted pieces made with care, heritage, and skill.";

  // Action buttons routed to the artist's database profile
  const profileBase = ROUTES.artistProfile + "?id=" + encodeURIComponent(artist.id);

  const actions = document.createElement("div");
  actions.className = "artist-card-actions";

  const productsBtn = document.createElement("a");
  productsBtn.className = "artist-card-btn artist-card-btn--primary";
  productsBtn.href = profileBase + "&tab=shop";
  productsBtn.textContent = "PRODUCTS";

  const collectionBtn = document.createElement("a");
  collectionBtn.className = "artist-card-btn artist-card-btn--outline";
  collectionBtn.href = profileBase + "&tab=gallery";
  collectionBtn.textContent = "COLLECTION";

  const storyBtn = document.createElement("a");
  storyBtn.className = "artist-card-btn artist-card-btn--outline";
  storyBtn.href = profileBase + "&tab=story";
  storyBtn.textContent = "STORY";

  actions.append(productsBtn, collectionBtn, storyBtn);
  info.append(name, role, ratingRow, bio, actions);
  card.append(visual, info);
  item.appendChild(card);

  return item;
}

function readOptions() {
  return {
    search: searchInput.value.trim(),
    commissionOnly: commissionInput.checked,
    sort: "popular",
  };
}

async function init() {
  await setupPublicPage(ROUTES.artists);

  const applyBtn = document.getElementById("apply-artist-btn");
  if (applyBtn) {
    applyBtn.href = ROUTES.sellerApply;
  }

  pager = createPager({
    pageSize: PAGE_SIZE.artists || PAGE_SIZE,
    listElement: listEl,
    moreButton,
    statusElement: statusEl,
    errorElement: errorEl,
    renderItem: buildArtistCard,
    emptyText: "No artists match your search right now.",
    countText: (count) => `Showing ${count} ${count === 1 ? "artist" : "artists"}`,
    fetchPage: async ({ from, limit, signal }) => {
      const result = await getArtists({
        ...readOptions(),
        from,
        limit,
        signal,
      });
      return {
        items: result.artists || [],
        hasMore: Boolean(result.hasMore),
        error: result.error || null,
        aborted: Boolean(result.aborted),
      };
    },
  });

  document.getElementById("artist-filters").addEventListener("submit", (event) => {
    event.preventDefault();
    pager.reset();
  });

  searchInput.addEventListener("input", () => {
    window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(() => pager.reset(), SEARCH_DELAY_MS);
  });

  commissionInput.addEventListener("change", () => {
    pager.reset();
  });

  pager.reset();
}

init();