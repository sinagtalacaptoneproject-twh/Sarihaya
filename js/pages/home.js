// ============================================================
// Home page (PUBLIC): hero, categories, featured artworks and artists.
// Anyone can browse; logging in is only needed for actions (cart, messages...).
// ============================================================
import { setupPublicPage } from "../components/pageSetup.js";
import { createArtworkCard } from "../components/artworkCard.js";
import { createArtistCard } from "../components/artistCard.js";
import { getPublishedArtworks, getArtists } from "../services/artworkService.js";
import { ROUTES } from "../config/constants.js";

const FEATURED_ARTWORKS = 8;
const FEATURED_ARTISTS = 4;

const LANDING_CATEGORIES = [
  { label: "Pottery", category: "pottery", image: "pottery.svg" },
  { label: "Jewelry", category: "jewelry", image: "jewelry.svg" },
  { label: "Weaving & Textile", category: "weaving", image: "weavingAndTextile.svg" },
  { label: "Arts & Prints", category: "painting", image: "artsAndPrints.svg" },
];

// Category shortcuts: each card opens the Shop filtered by that category.
function showCategories() {
  const list = document.getElementById("category-list");
  const items = LANDING_CATEGORIES.map(({ label, category, image }) => {
    const item = document.createElement("li");
    const link = document.createElement("a");
    link.className = "category-card";
    link.href = ROUTES.shop + "?category=" + encodeURIComponent(category);

    const media = document.createElement("div");
    media.className = "category-card-media";
    const img = document.createElement("img");
    img.src = new URL("../../assets/images/Landing Page/" + image, import.meta.url).pathname;
    img.alt = "";
    img.loading = "lazy";
    media.appendChild(img);

    const title = document.createElement("span");
    title.className = "category-card-label";
    title.textContent = label;

    link.append(media, title);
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
  document.getElementById("categories-see-all").href = ROUTES.shop;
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
