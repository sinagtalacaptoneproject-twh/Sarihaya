// ============================================================
// Home page (PUBLIC): hero, categories, featured artworks and artists.
// Anyone can browse; logging in is only needed for actions (cart, messages...).
// ============================================================
import { setupPublicPage } from "../components/pageSetup.js";
import { createArtworkCard } from "../components/artworkCard.js";
import { createArtistCard } from "../components/artistCard.js";
import { getPublishedArtworks, getArtists } from "../services/artworkService.js";
import { ROUTES, ARTWORK_CATEGORIES } from "../config/constants.js";

const FEATURED_ARTWORKS = 8;
const FEATURED_ARTISTS = 4;

// Category shortcuts: each one opens the Shop filtered by that category.
function showCategories() {
  const list = document.getElementById("category-list");
  const items = ARTWORK_CATEGORIES.filter((category) => category.value !== "other").map((category) => {
    const item = document.createElement("li");
    const link = document.createElement("a");
    link.className = "category-chip";
    link.href = ROUTES.shop + "?category=" + encodeURIComponent(category.value);
    link.textContent = category.label;
    item.appendChild(link);
    return item;
  });
  list.replaceChildren(...items);
}

async function showArtworks() {
  const status = document.getElementById("artworks-status");
  const errorMessage = document.getElementById("artworks-error");

  const { artworks, error } = await getPublishedArtworks({ limit: FEATURED_ARTWORKS, sort: "best-selling" });
  if (error) {
    status.textContent = "";
    errorMessage.textContent = error;
    return;
  }
  document.getElementById("artwork-list").replaceChildren(...artworks.map(createArtworkCard));
  status.textContent = artworks.length === 0 ? "No artworks have been published yet. Please check back soon." : "";
}

async function showArtists() {
  const status = document.getElementById("artists-status");

  const { artists, error } = await getArtists({ limit: FEATURED_ARTISTS, sort: "popular" });
  if (error) {
    status.textContent = error;
    return;
  }
  document.getElementById("artist-list").replaceChildren(...artists.map(createArtistCard));
  status.textContent = artists.length === 0 ? "No artists have published artworks yet." : "";
}

async function init() {
  const profile = await setupPublicPage(ROUTES.home);

  document.getElementById("hero-shop").href = ROUTES.shop;
  document.getElementById("hero-artists").href = ROUTES.artists;
  document.getElementById("shop-link").href = ROUTES.shop;
  document.getElementById("artists-link").href = ROUTES.artists;
  document.getElementById("about-link").href = ROUTES.about;

  // A friendly greeting for logged-in users
  if (profile) {
    document.getElementById("welcome").textContent =
      "Welcome back, " + (profile.full_name || profile.email) + "! Discover new artworks from Filipino artists with disabilities.";
  }

  showCategories();
  await Promise.all([showArtworks(), showArtists()]);
}

init();
