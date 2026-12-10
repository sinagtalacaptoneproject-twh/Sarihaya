// ============================================================
// Home page (PUBLIC): hero, categories, featured artworks and artists.
// Anyone can browse; logging in is only needed for actions (cart, messages...).
// Featured crafts and makers come from the database; the category shortcuts keep their fixed pictures.
// ============================================================
import { setupPublicPage } from "../components/pageSetup.js";
import { createDiscoverCard } from "../components/discoverCard.js";
import { createQuickAdd } from "../components/quickAdd.js";
import { createRating } from "../components/rating.js";
import { createAvatarImage } from "../components/avatar.js";
import { getPublishedArtworks, getArtists } from "../services/artworkService.js";
import { mountChatLauncher } from "../components/chatLauncher.js";
import { ROUTES } from "../config/constants.js";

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
async function showFeatured(profile, request) {
  const { artworks } = await request;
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

  // The very same card as the Discover page (gold frame, ribbon, heart, quick "Add to cart")
  const renderCard = createDiscoverCard({ onAddToCart: createQuickAdd(profile) });
  artworks.forEach((artwork) => list.appendChild(renderCard(artwork)));

  section.append(header, list);
  document.querySelector(".category-section").after(section);
}

// ---------- Meet the Makers (most popular artists with published work) ----------
async function showMakers(request) {
  const { artists } = await request;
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

  artists.forEach((artist, index) => {
    const displayName = artist.full_name || "Unnamed artist";
    const profileUrl = ROUTES.artistProfile + "?id=" + encodeURIComponent(artist.id);

    const item = document.createElement("li");
    item.className = "dcard-item";
    item.style.setProperty("--i", String(index));

    const card = document.createElement("article");
    card.className = "dcard maker-dcard";

    // Picture: the artist's photo, or the default profile picture
    const media = document.createElement("div");
    media.className = "dcard-media";
    const mediaLink = document.createElement("a");
    mediaLink.className = "dcard-media-link";
    mediaLink.href = profileUrl;
    mediaLink.tabIndex = -1;
    mediaLink.setAttribute("aria-hidden", "true");
    const image = createAvatarImage(artist.avatar_url, "");
    image.addEventListener("load", () => image.classList.add("is-loaded"));
    image.addEventListener("error", () => image.classList.add("is-loaded"));
    mediaLink.appendChild(image);
    if (image.complete) image.classList.add("is-loaded");
    media.appendChild(mediaLink);

    // Bar that slides up on hover/focus (always visible on touch screens), like "Add to cart"
    const bar = document.createElement("a");
    bar.className = "dcard-add";
    bar.href = profileUrl;
    bar.tabIndex = -1;
    bar.setAttribute("aria-hidden", "true");
    bar.textContent = "View studio →";
    media.appendChild(bar);
    card.appendChild(media);

    // Text
    const body = document.createElement("div");
    body.className = "dcard-body";

    const role = artist.specialty || artist.tagline;
    if (role) {
      const tag = document.createElement("p");
      tag.className = "dcard-tag";
      tag.textContent = role;
      body.appendChild(tag);
    }

    const heading = document.createElement("h3");
    heading.className = "dcard-title";
    const link = document.createElement("a");
    link.href = profileUrl;
    link.textContent = displayName;
    heading.appendChild(link);
    body.appendChild(heading);

    if (artist.location) {
      const where = document.createElement("p");
      where.className = "dcard-artist";
      where.textContent = artist.location;
      body.appendChild(where);
    }

    const rating = createRating(artist.rating_avg, artist.review_count);
    if (rating) {
      const line = document.createElement("p");
      line.className = "dcard-rating";
      line.appendChild(rating);
      body.appendChild(line);
    }

    const foot = document.createElement("div");
    foot.className = "dcard-foot";
    const count = document.createElement("p");
    count.className = "dcard-price";
    const total = Number(artist.artwork_count) || 0;
    count.textContent = total + (total === 1 ? " artwork" : " artworks");
    foot.appendChild(count);
    if (artist.open_for_commission) {
      const open = document.createElement("p");
      open.className = "dcard-stock maker-open";
      open.textContent = "Open for commissions";
      foot.appendChild(open);
    }
    body.appendChild(foot);

    card.appendChild(body);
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
  // Start the database requests right away so they run side by side with the login check
  // (they are drawn in order further down).
  const featuredRequest = getPublishedArtworks({ limit: FEATURED_ARTWORKS, sort: "best-selling" });
  const makersRequest = getArtists({ limit: FEATURED_MAKERS, sort: "popular" });

  const profile = await setupPublicPage(ROUTES.home);

  document.getElementById("hero-shop").href = ROUTES.shop;
  document.getElementById("hero-artists").href = ROUTES.artists;
  document.getElementById("categories-see-all").href = ROUTES.shop;

  // The floating Help button (the chat itself only loads when someone opens it)
  mountChatLauncher(profile);

  // A friendly greeting for logged-in users
  if (profile) {
    document.getElementById("welcome").textContent =
      "Welcome back, " + (profile.full_name || profile.email) + "! Discover new artworks from Filipino artists with disabilities.";
  }

  showCategories();
  // Database-driven sections, placed in order once loaded
  await showFeatured(profile, featuredRequest);
  await showMakers(makersRequest);
  showCommission();
}

init();