// ============================================================
// Home page (PUBLIC).
//   - Visitors (not logged in): the landing page (hero, categories, featured crafts, makers).
//   - Logged-in customers: a Shopee-style home (moving banner, shortcuts, categories, product rows,
//     makers, commission steps). Banners, category pictures and empty product slots show
//     "... not available" until real content is added in the SETTINGS block below.
// Anyone can browse; logging in is only needed for actions (cart, messages...).
// ============================================================
import { setupPublicPage } from "../components/pageSetup.js";
import { createDiscoverCard } from "../components/discoverCard.js";
import { createQuickAdd } from "../components/quickAdd.js";
import { createRating } from "../components/rating.js";
import { createAvatarImage } from "../components/avatar.js";
import { getPublishedArtworks, getArtists, getMarketplaceStats } from "../services/artworkService.js";
import { mountChatLauncher } from "../components/chatLauncher.js";
import { createBannerCarousel, createBannerContent } from "../components/bannerCarousel.js";
import { getCachedProfile } from "../auth/profileCache.js";
import { ROUTES, ROLES, DISCOVER_GROUPS } from "../config/constants.js";
import { supabase } from "../supabase/supabaseClient.js";
import { getSystemSettings } from "../services/adminService.js";

const FEATURED_ARTWORKS = 4;
const FEATURED_MAKERS = 3;

// ============================================================
// SETTINGS for the logged-in (customer) home page: change the content here later.
// ============================================================

// Moving banner. To fill one in: image = picture address, href = where a click goes, alt = what the picture says.
// Add or remove lines to change the number of slides. An empty image shows "Banner not available".
const BANNER_SLIDES = [
  { image: "../assets/images/banners/Main Banner/1.svg", mobileImage: "../assets/images/banners/Mobile Banner/1.svg", href: "", alt: "" },
  { image: "../assets/images/banners/Main Banner/2.svg", mobileImage: "../assets/images/banners/Mobile Banner/2.svg", href: "", alt: "" },
  { image: "../assets/images/banners/Main Banner/4.svg", mobileImage: "../assets/images/banners/Mobile Banner/4.svg", href: "", alt: "" },
  { image: "../assets/images/banners/Main Banner/3.svg", mobileImage: "../assets/images/banners/Mobile Banner/2.svg", href: "", alt: "" },
];
const BANNER_SECONDS = 5; // how long each banner stays before moving on by itself

// The two small banners beside the moving banner (same fields as above).
const SIDE_BANNERS = [
  { image: "../assets/images/banners/Side Banner/1.svg", href: "", alt: "" },
  { image: "../assets/images/banners/Side Banner/2.svg", href: "", alt: "" },
];

// Category pictures, by category value from DISCOVER_GROUPS (pottery, jewelry, weaving, art, woodwork).
// Example: { pottery: "../assets/images/Landing Page/pottery.svg" }. Missing ones show "Visual not available".
const categoryPicture = (file) => new URL("../../assets/images/Landing Page/" + file, import.meta.url).pathname;
const CATEGORY_IMAGES = {
  pottery: categoryPicture("pottery.svg"),
  jewelry: categoryPicture("jewelry.svg"),
  weaving: categoryPicture("weavingAndTextile.svg"),
  art: categoryPicture("artsAndPrints.svg"),
  woodwork: categoryPicture("woodcarving.svg"),
};

// true  = show real artworks from the database and fill any empty slots with "Item not available".
// false = show "Item not available" in every slot (nothing is loaded).
const SHOW_LIVE_ITEMS = true;
const ITEMS_PER_ROW = 5;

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
// One artist card for "Meet the makers": round photo on a warm band, name, craft, place, quick facts.
// The name link is stretched over the whole card by CSS, so the card is one big tap target.
function createMakerCard(artist, index) {
  const displayName = artist.full_name || "Unnamed artist";
  const profileUrl = ROUTES.artistProfile + "?id=" + encodeURIComponent(artist.id);

  const item = document.createElement("li");
  item.className = "mk-item";
  item.style.setProperty("--i", String(index));

  const card = document.createElement("article");
  card.className = "mk-card";

  // Top band with the artist's photo (or the default profile picture)
  const band = document.createElement("div");
  band.className = "mk-band";
  const photo = document.createElement("div");
  photo.className = "mk-photo";
  photo.appendChild(createAvatarImage(artist.avatar_url, "", "mk-photo-img"));
  band.appendChild(photo);
  card.appendChild(band);

  const body = document.createElement("div");
  body.className = "mk-body";

  const heading = document.createElement("h3");
  heading.className = "mk-name";
  const link = document.createElement("a");
  link.className = "mk-link";
  link.href = profileUrl;
  link.textContent = displayName;
  heading.appendChild(link);
  body.appendChild(heading);

  const craft = artist.specialty || artist.tagline;
  if (craft) {
    const craftLine = document.createElement("p");
    craftLine.className = "mk-craft";
    craftLine.textContent = craft;
    body.appendChild(craftLine);
  }

  if (artist.location) {
    const where = document.createElement("p");
    where.className = "mk-place";
    const pin = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    pin.setAttribute("viewBox", "0 0 24 24");
    pin.setAttribute("width", "14");
    pin.setAttribute("height", "14");
    pin.setAttribute("fill", "none");
    pin.setAttribute("stroke", "currentColor");
    pin.setAttribute("stroke-width", "2");
    pin.setAttribute("stroke-linecap", "round");
    pin.setAttribute("stroke-linejoin", "round");
    pin.setAttribute("aria-hidden", "true");
    const pinPath = document.createElementNS("http://www.w3.org/2000/svg", "path");
    pinPath.setAttribute("d", "M12 21s7-6.2 7-11.5a7 7 0 0 0-14 0C5 14.8 12 21 12 21z");
    const pinDot = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    pinDot.setAttribute("cx", "12");
    pinDot.setAttribute("cy", "9.5");
    pinDot.setAttribute("r", "2.5");
    pin.append(pinPath, pinDot);
    const place = document.createElement("span");
    place.textContent = artist.location;
    where.append(pin, place);
    body.appendChild(where);
  }

  // Quick facts: artworks, and the rating when there are reviews
  const facts = document.createElement("ul");
  facts.className = "mk-facts";
  const total = Number(artist.artwork_count) || 0;
  const works = document.createElement("li");
  const worksNumber = document.createElement("strong");
  worksNumber.textContent = String(total);
  works.append(worksNumber, total === 1 ? " artwork" : " artworks");
  facts.appendChild(works);
  const rating = createRating(artist.rating_avg, artist.review_count);
  if (rating) {
    const ratingItem = document.createElement("li");
    ratingItem.appendChild(rating);
    facts.appendChild(ratingItem);
  }
  body.appendChild(facts);

  if (artist.open_for_commission) {
    const open = document.createElement("p");
    open.className = "mk-open";
    open.textContent = "Open for commissions";
    body.appendChild(open);
  }

  const cta = document.createElement("span");
  cta.className = "mk-cta";
  cta.setAttribute("aria-hidden", "true");
  cta.textContent = "View studio \u2192";
  body.appendChild(cta);

  card.appendChild(body);
  item.appendChild(card);
  return item;
}

async function showMakers(request, anchorOverride) {
  const { artists } = await request;
  if (artists.length === 0) return;

  const anchor = anchorOverride || document.querySelector(".feature-section") || document.querySelector(".category-section");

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
    list.appendChild(createMakerCard(artist, index));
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
function showCommission(anchorOverride) {
  const anchor =
    document.querySelector(".makers-section") ||
    anchorOverride ||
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

// ============================================================
// LOGGED-IN CUSTOMER HOME (Shopee style)
// ============================================================

function el(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text) element.textContent = text;
  return element;
}

// Moving banner on the left, two small banners stacked on the right.
function showBuyerBanners(settings) {
  const root = new URL("../../", import.meta.url); // site folder, for links like "pages/shop.html"
  const curated = (settings?.hero_banners || [])
    .map((banner, index) => ({ ...banner, order: banner.order ?? index }))
    .filter((banner) => banner.active !== false && banner.desktop_image_url)
    .sort((a, b) => a.order - b.order);
  const slides = curated.length
    ? curated.map((banner) => ({
      image: banner.desktop_image_url,
      mobileImage: banner.mobile_image_url,
      alt: banner.alt_text,
      headline: banner.headline,
      href: banner.cta_url ? new URL(banner.cta_url, root).href : "",
    }))
    : BANNER_SLIDES;

  const top = document.getElementById("bh-top");
  const main = createBannerCarousel(slides, { interval: BANNER_SECONDS * 1000, label: "Featured banners", placeholder: "Banner not available" });
  main.classList.add("bh-main");

  // The carousel has no headline of its own. With 2+ slides it adds a copy at each end.
  main.querySelectorAll(".bh-slide").forEach((node, position) => {
    const index = slides.length > 1 ? (position - 1 + slides.length) % slides.length : 0;
    const frame = node.querySelector(".bh-banner-link");
    if (!frame || !slides[index].headline) return;
    const headline = el("span", null, slides[index].headline);
    headline.style.cssText = "position:absolute;left:1rem;bottom:2.5rem;max-width:80%;padding:0.4rem 0.8rem;border-radius:6px;background:rgba(0,0,0,0.75);color:#fff;font-weight:700;";
    frame.style.position = "relative";
    frame.appendChild(headline);
  });

  const side = el("div", "bh-side");
  SIDE_BANNERS.slice(0, 2).forEach((banner, index) => {
    const tile = el("div", "bh-side-item");
    tile.appendChild(createBannerContent(banner, { placeholder: "Banner not available", tone: index + 1 }));
    side.appendChild(tile);
  });

  top.append(main, side);
}
// The "default featured query", or the curated ids in the order the Super Admin chose.
async function loadFeatured(settingsRequest, limit) {
  const { settings } = await settingsRequest;
  const ids = settings?.featured_artwork_ids || [];
  if (ids.length) {
    const { data, error } = await supabase.from("public_artworks").select("*").in("id", ids);
    if (error) console.error("Could not load curated artworks:", error.message);
    const artworks = ids.map((id) => data?.find((item) => item.id === id)).filter(Boolean);
    if (artworks.length) return { artworks };
  }
  return getPublishedArtworks({ limit, sort: "best-selling" });
}

async function loadMakers(settingsRequest) {
  const { settings } = await settingsRequest;
  const ids = settings?.featured_artist_ids || [];
  if (ids.length) {
    const { data, error } = await supabase.from("public_artist_profiles").select("*")
      .in("id", ids).gt("artwork_count", 0);
    if (error) console.error("Could not load curated makers:", error.message);
    const artists = ids.map((id) => data?.find((item) => item.id === id)).filter(Boolean);
    if (artists.length) return { artists };
  }
  return getArtists({ limit: FEATURED_MAKERS, sort: "popular" });
}

// One tile per category group of the Discover page; each opens the Shop filtered by that category.
function showBuyerCategories() {
  const list = document.getElementById("bh-category-list");
  document.getElementById("bh-categories-all").href = ROUTES.shop;

  const tiles = DISCOVER_GROUPS.map((group) => {
    const item = el("li", "bh-category-item");
    const link = el("a", "bh-category");
    link.href = ROUTES.shop + "?category=" + encodeURIComponent(group.value);

    const media = el("span", "bh-category-media");
    const picture = CATEGORY_IMAGES[group.value];
    if (picture) {
      const img = document.createElement("img");
      img.src = picture;
      img.alt = "";
      img.loading = "lazy";
      media.appendChild(img);
    } else {
      media.classList.add("is-empty");
      media.appendChild(el("span", "bh-category-missing", "Visual not available"));
    }

    link.append(media, el("span", "bh-category-label", group.label));
    item.appendChild(link);
    return item;
  });
  list.replaceChildren(...tiles);
}

// A product slot with nothing in it yet.
function createEmptyItem() {
  const item = el("li", "dcard-item");
  const card = el("article", "dcard bh-empty-card");

  const media = el("div", "dcard-media bh-empty-media");
  media.appendChild(el("span", "bh-empty-text", "Item not available"));
  card.appendChild(media);

  const body = el("div", "dcard-body bh-empty-body");
  body.setAttribute("aria-hidden", "true");
  body.append(el("span", "bh-empty-line"), el("span", "bh-empty-line bh-empty-line--short"));
  card.appendChild(body);

  item.appendChild(card);
  return item;
}

function createEmptyItems(count) {
  return Array.from({ length: count }, () => createEmptyItem());
}

// A titled row of products. It starts full of "Item not available" and is replaced by real artworks if there are any.
function createProductRow({ id, title, sort, request }, profile) {
  const section = el("section", "bh-panel bh-row");
  section.setAttribute("aria-labelledby", id);

  const head = el("div", "bh-panel-head");
  const heading = el("h2", "bh-panel-title", title);
  heading.id = id;
  const seeAll = el("a", "bh-see-all");
  seeAll.href = ROUTES.shop;
  const arrow = el("span", null, "→");
  arrow.setAttribute("aria-hidden", "true");
  seeAll.append("See all ", arrow);
  head.append(heading, seeAll);

  const list = el("ul", "bh-grid");
  list.append(...createEmptyItems(ITEMS_PER_ROW));
  section.append(head, list);

  if (SHOW_LIVE_ITEMS) {
    (request || getPublishedArtworks({ limit: ITEMS_PER_ROW, sort })).then(({ artworks }) => {
      if (!artworks || artworks.length === 0) return;
      const renderCard = createDiscoverCard({ onAddToCart: createQuickAdd(profile) });
      const cards = artworks.map((artwork) => renderCard(artwork));
      const gaps = (ITEMS_PER_ROW - (cards.length % ITEMS_PER_ROW)) % ITEMS_PER_ROW;
      list.replaceChildren(...cards, ...createEmptyItems(gaps));
    });
  }
  return section;
}

// Builds the whole customer home. Returns the last section, so makers and commission steps can follow it.
function showBuyerHome(profile, settings, featuredRequest) {
  document.getElementById("buyer-welcome").textContent =
    "Welcome back, " + (profile.full_name || profile.email) + "!";

  showBuyerBanners(settings);
  showBuyerCategories();

  const holder = document.getElementById("bh-products");
  const featured = createProductRow({ id: "bh-featured-heading", title: "Featured Crafts", sort: "best-selling", request: featuredRequest }, profile);
  const fresh = createProductRow({ id: "bh-new-heading", title: "New Arrivals", sort: "newest" }, profile);
  holder.append(featured, fresh);

  const more = el("div", "bh-more");
  const moreLink = el("a", "bh-more-btn", "See more crafts");
  moreLink.href = ROUTES.shop;
  more.appendChild(moreLink);
  holder.appendChild(more);
  return more;
}

// The strip under the landing hero. It starts with the general message and, once the totals load,
// changes to the real numbers ("Supporting 12 Filipino artists · 48 artworks available").
// If the totals cannot load, or there is nothing published yet, the general message stays.
async function showSupportBanner(request) {
  const banner = document.querySelector(".hero-banner");
  if (!banner) return;
  const stats = await request;
  if (!stats || stats.artists < 1) return;
  const plural = (n, one, many) => n.toLocaleString() + " " + (n === 1 ? one : many);
  banner.textContent = "Your purchase supports " + plural(stats.artists, "Filipino artist", "Filipino artists") +
    " \u00b7 " + plural(stats.artworks, "artwork", "artworks") + " available now";
}

async function init() {
  // One settings request, shared by banners, artworks and makers.
  const settingsRequest = getSystemSettings();
  const makersRequest = loadMakers(settingsRequest);

  const profile = await setupPublicPage(ROUTES.home);

  const isCustomer = Boolean(profile) && profile.role === ROLES.BUYER;
  const visitorHome = document.getElementById("visitor-home");
  const buyerHome = document.getElementById("buyer-home");

  mountChatLauncher(profile);

  if (isCustomer) {
    visitorHome.remove();
    buyerHome.hidden = false;
    const { settings } = await settingsRequest;
    const last = showBuyerHome(profile, settings, loadFeatured(settingsRequest, ITEMS_PER_ROW));
    await showMakers(makersRequest, last);
    showCommission(last);
    return;
  }

  buyerHome.remove();
  visitorHome.hidden = false;

  document.getElementById("hero-shop").href = ROUTES.shop;
  document.getElementById("hero-artists").href = ROUTES.artists;
  document.getElementById("categories-see-all").href = ROUTES.shop;

  showSupportBanner(getMarketplaceStats()); // only visitors see this strip
  showCategories();
  await showFeatured(profile, loadFeatured(settingsRequest, FEATURED_ARTWORKS));
  await showMakers(makersRequest);
  showCommission();
}

init();