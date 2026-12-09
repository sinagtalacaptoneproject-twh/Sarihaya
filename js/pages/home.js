// ============================================================
// Home page (PUBLIC): hero, categories, featured artworks and artists.
// Anyone can browse; logging in is only needed for actions (cart, messages...).
// Featured crafts and makers come from the database; the category shortcuts keep their fixed pictures.
// ============================================================
import { setupPublicPage } from "../components/pageSetup.js";
import { isSafeImageUrl } from "../components/artworkCard.js";
import { getPublishedArtworks, getArtists, getArtworkThumbUrl } from "../services/artworkService.js";
import { ROUTES, getCategoryLabel } from "../config/constants.js";
import { formatPrice } from "../utils/formatters.js";
import { isSaved, toggleSaved } from "../utils/wishlist.js";

const FEATURED_ARTWORKS = 4;
const FEATURED_MAKERS = 3;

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

// ---------- Featured Crafts (best-selling published artworks) ----------
async function showFeatured() {
  const { artworks } = await getPublishedArtworks({ limit: FEATURED_ARTWORKS, sort: "best-selling" });
  if (artworks.length === 0) return;

  const section = document.createElement("section");
  section.className = "section category-section feature-section";
  section.setAttribute("aria-labelledby", "feature-heading");

  const header = document.createElement("div");
  header.className = "section-header category-section-header";

  const heading = document.createElement("h2");
  heading.id = "feature-heading";
  heading.textContent = "Featured Crafts";

  const seeAll = document.createElement("a");
  seeAll.className = "section-link-underlined";
  seeAll.href = ROUTES.shop;
  seeAll.textContent = "See all →";

  header.append(heading, seeAll);

  const list = document.createElement("ul");
  list.className = "feature-grid";

  artworks.forEach((artwork) => {
    const detailUrl = ROUTES.productDetail + "?id=" + encodeURIComponent(artwork.id);
    const title = artwork.title;

    const item = document.createElement("li");
    item.className = "feature-item";

    const link = document.createElement("a");
    link.className = "feature-card feature-card--photo";
    link.href = detailUrl;

    // Picture area, with the FEATURED badge on the upper left
    const media = document.createElement("div");
    media.className = "feature-card-media";
    const imageUrl = getArtworkThumbUrl(artwork);
    if (isSafeImageUrl(imageUrl)) {
      const img = document.createElement("img");
      img.src = imageUrl;
      img.alt = artwork.alt_text || "";
      img.loading = "lazy";
      media.appendChild(img);
    }
    const badge = document.createElement("span");
    badge.className = "feature-badge";
    badge.textContent = "Featured";
    media.appendChild(badge);

    // Text area under the picture
    const body = document.createElement("div");
    body.className = "feature-card-body";

    const categoryText = document.createElement("p");
    categoryText.className = "feature-card-category";
    categoryText.textContent = getCategoryLabel(artwork.category);

    const name = document.createElement("h3");
    name.className = "feature-card-title";
    name.textContent = title;

    const by = document.createElement("p");
    by.className = "feature-card-artist";
    by.textContent = "by " + (artwork.artist_name || "Unknown artist");

    const price = document.createElement("p");
    price.className = "feature-card-desc";
    price.textContent = formatPrice(artwork.price);

    body.append(categoryText, name, by, price);
    link.append(media, body);

    // Heart button: sibling of the link so it stays on top and clickable. Saved in this browser (same list as Discover).
    const heart = document.createElement("button");
    heart.type = "button";
    heart.className = "feature-heart";
    const icon = document.createElement("span");
    icon.setAttribute("aria-hidden", "true");
    heart.appendChild(icon);
    const paintHeart = (on) => {
      heart.setAttribute("aria-pressed", String(on));
      heart.setAttribute("aria-label", (on ? "Remove " : "Add ") + title + (on ? " from favorites" : " to favorites"));
      icon.textContent = on ? "♥" : "♡";
    };
    paintHeart(isSaved(artwork.id));
    heart.addEventListener("click", () => paintHeart(toggleSaved(artwork.id)));

    item.append(link, heart);
    list.appendChild(item);
  });

  section.append(header, list);
  document.querySelector(".category-section").after(section);
}

// ---------- Meet the Makers (most popular artists with published work) ----------
async function showMakers() {
  const { artists } = await getArtists({ limit: FEATURED_MAKERS, sort: "popular" });
  if (artists.length === 0) return;

  const anchor = document.querySelector(".feature-section") || document.querySelector(".category-section");

  const section = document.createElement("section");
  section.className = "makers-section";
  section.setAttribute("aria-labelledby", "makers-heading");

  const inner = document.createElement("div");
  inner.className = "makers-inner";

  // Left side: text and buttons
  const intro = document.createElement("div");
  intro.className = "makers-intro";

  const eyebrow = document.createElement("p");
  eyebrow.className = "makers-eyebrow";
  eyebrow.textContent = "Meet the makers";

  const title = document.createElement("h2");
  title.id = "makers-heading";
  title.className = "makers-title";
  title.textContent = "Every artist has a story.";

  const text = document.createElement("p");
  text.className = "makers-text";
  text.textContent =
    "Meet Filipino artists who create with passion, skill and resilience, and discover the people behind each handmade piece.";

  const actions = document.createElement("div");
  actions.className = "makers-actions";

  const story = document.createElement("a");
  story.className = "makers-btn makers-btn--primary";
  story.href = ROUTES.about;
  story.append("Read their story ");
  const arrow = document.createElement("span");
  arrow.className = "makers-btn-arrow";
  arrow.setAttribute("aria-hidden", "true");
  arrow.textContent = "→";
  story.appendChild(arrow);

  const catalog = document.createElement("a");
  catalog.className = "makers-btn makers-btn--secondary";
  catalog.href = ROUTES.artists;
  catalog.textContent = "Artist catalog";

  actions.append(story, catalog);
  intro.append(eyebrow, title, text, actions);

  // Right side: one card per artist
  const list = document.createElement("ul");
  list.className = "makers-grid";

  artists.forEach((artist) => {
    const displayName = artist.full_name || "Unnamed artist";

    const item = document.createElement("li");

    const card = document.createElement("a");
    card.className = "maker-card maker-card--photo";
    card.href = ROUTES.artistProfile + "?id=" + encodeURIComponent(artist.id);

    const media = document.createElement("div");
    media.className = "maker-card-media";
    if (isSafeImageUrl(artist.avatar_url)) {
      const img = document.createElement("img");
      img.src = artist.avatar_url;
      img.alt = "";
      img.loading = "lazy";
      media.appendChild(img);
    } else {
      // No photo yet: the artist's first letter
      media.classList.add("maker-card-media--initial");
      media.textContent = displayName.charAt(0).toUpperCase();
    }

    const body = document.createElement("div");
    body.className = "maker-card-body";

    const nameText = document.createElement("h3");
    nameText.className = "maker-card-name";
    nameText.textContent = displayName;

    body.appendChild(nameText);

    const role = artist.specialty || artist.tagline;
    if (role) {
      const roleText = document.createElement("p");
      roleText.className = "maker-card-role";
      roleText.textContent = role;
      body.appendChild(roleText);
    }

    const studio = document.createElement("span");
    studio.className = "maker-card-link";
    studio.append("View studio ");
    const studioArrow = document.createElement("span");
    studioArrow.className = "maker-card-arrow";
    studioArrow.setAttribute("aria-hidden", "true");
    studioArrow.textContent = "→";
    studio.appendChild(studioArrow);

    body.appendChild(studio);
    card.append(media, body);
    item.appendChild(card);
    list.appendChild(item);
  });

  inner.append(intro, list);
  section.appendChild(inner);
  anchor.after(section);
}

const COMMISSION_STEPS = [
  { label: "Step 1", title: "Describe\nyour idea", text: "Add reference images, preferred style and the budget you have in mind." },
  { label: "Step 2", title: "Artist\nreplies", text: "The artist reviews your request and responds with availability and a plan." },
  { label: "Step 3", title: "Receive\nyour piece", text: "Track progress in your orders and leave a review once it arrives." },
];

// "Request a Commission" block: call-to-action card and three step cards.
function showCommission() {
  const anchor =
    document.querySelector(".makers-section") ||
    document.querySelector(".feature-section") ||
    document.getElementById("category-list").closest("section, .category-section");

  const section = document.createElement("section");
  section.className = "commission-section";
  section.setAttribute("aria-labelledby", "commission-heading");

  // Left: call to action
  const cta = document.createElement("div");
  cta.className = "commission-cta";

  const eyebrow = document.createElement("p");
  eyebrow.className = "commission-eyebrow";
  eyebrow.textContent = "Made just for you";

  const title = document.createElement("h2");
  title.id = "commission-heading";
  title.className = "commission-title";
  title.textContent = "Request a commission";

  const text = document.createElement("p");
  text.className = "commission-text";
  text.textContent = "Have an idea in mind? Share your vision, budget and timeline with an artist and they will bring it to life.";

  const button = document.createElement("a");
  button.className = "commission-btn";
  button.href = ROUTES.artists;
  button.textContent = "Start a request";

  cta.append(eyebrow, title, text, button);

  // Right: the three steps
  const steps = document.createElement("ol");
  steps.className = "commission-steps";

  COMMISSION_STEPS.forEach(({ label, title: stepTitle, text: stepText }) => {
    const item = document.createElement("li");
    item.className = "commission-step";

    const stepLabel = document.createElement("p");
    stepLabel.className = "commission-step-label";
    stepLabel.textContent = label;

    const heading = document.createElement("h3");
    heading.className = "commission-step-title";
    heading.textContent = stepTitle;

    const description = document.createElement("p");
    description.className = "commission-step-text";
    description.textContent = stepText;

    item.append(stepLabel, heading, description);
    steps.appendChild(item);
  });

  section.append(cta, steps);
  anchor.after(section);
}

async function init() {
  const profile = await setupPublicPage(ROUTES.home);

  document.getElementById("hero-shop").href = ROUTES.shop;
  document.getElementById("hero-artists").href = ROUTES.artists;
  document.getElementById("categories-see-all").href = ROUTES.shop;

  // A friendly greeting for logged-in users
  if (profile) {
    document.getElementById("welcome").textContent =
      "Welcome back, " + (profile.full_name || profile.email) + "! Discover new artworks from Filipino artists with disabilities.";
  }

  showCategories();
  // Database-driven sections, placed in order once loaded
  await showFeatured();
  await showMakers();
  showCommission();
}

init();