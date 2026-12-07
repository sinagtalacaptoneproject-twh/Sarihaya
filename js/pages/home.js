// ============================================================
// Home page (PUBLIC): hero, categories, featured artworks and artists.
// Anyone can browse; logging in is only needed for actions (cart, messages...).
// ============================================================
import { setupPublicPage } from "../components/pageSetup.js";
import { createArtworkCard } from "../components/artworkCard.js";
import { createArtistCard } from "../components/artistCard.js";
import { getPublishedArtworks, getArtists } from "../services/artworkService.js";
import { ROLES, ROUTES } from "../config/constants.js";
import { validateEmail } from "../utils/validators.js";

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

const FEATURED_DESCRIPTION =
  "Every piece tells a story. Inspired by the beauty of Filipino culture and everyday life, each creation is handmade with care by a talented Filipino artist.";

// Order matches your tuned nth-child(1) to (4) CSS rules:
// 1: Wooden Hat | 2: Filipino Painting | 3: Wooden Bracelet | 4: Wooden Basket
const FEATURED_ITEMS = [
  { title: "Woven Hat", categoryLabel: "Weaving & Textile", category: "weaving", artist: "Amelito Tong", image: "woodenhat.svg" },
  { title: "Filipino Painting", categoryLabel: "Arts & Prints", category: "painting", artist: "Elio Martinez", image: "filipinopainting.svg" },
  { title: "Wooden Bracelet", categoryLabel: "Jewelry", category: "jewelry", artist: "Aika Ferrer", image: "woodenbracelet.svg" },
  { title: "Woven Basket", categoryLabel: "Weaving & Textile", category: "weaving", artist: "Crystal Jean Torres", image: "woodenbasket.svg" },
];

function showFeatured() {
  const categoryList = document.getElementById("category-list");
  const categorySection = categoryList.closest("section, .category-section") || categoryList.parentElement;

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

  FEATURED_ITEMS.forEach(({ title, categoryLabel, category, artist, image }) => {
    const item = document.createElement("li");
    item.className = "feature-item";

    const link = document.createElement("a");
    link.className = "feature-card";
    link.href = ROUTES.shop + "?category=" + encodeURIComponent(category);

    // Picture area, with the FEATURED badge on the upper left
    const media = document.createElement("div");
    media.className = "feature-card-media";
    const img = document.createElement("img");
    img.src = new URL("../../assets/images/Landing Page/" + image, import.meta.url).pathname;
    img.alt = "";
    img.loading = "lazy";
    const badge = document.createElement("span");
    badge.className = "feature-badge";
    badge.textContent = "Featured";
    media.append(img, badge);

    // Text area under the picture
    const body = document.createElement("div");
    body.className = "feature-card-body";

    const categoryText = document.createElement("p");
    categoryText.className = "feature-card-category";
    categoryText.textContent = categoryLabel;

    const name = document.createElement("h3");
    name.className = "feature-card-title";
    name.textContent = title;

    const by = document.createElement("p");
    by.className = "feature-card-artist";
    by.textContent = "by " + artist;

    const description = document.createElement("p");
    description.className = "feature-card-desc";
    description.textContent = FEATURED_DESCRIPTION;

    body.append(categoryText, name, by, description);
    link.append(media, body);

    // Heart button: sibling of the link so it stays on top and clickable
    const heart = document.createElement("button");
    heart.type = "button";
    heart.className = "feature-heart";
    heart.setAttribute("aria-label", "Add " + title + " to favorites");
    heart.setAttribute("aria-pressed", "false");
    const icon = document.createElement("span");
    icon.setAttribute("aria-hidden", "true");
    icon.textContent = "♡";
    heart.appendChild(icon);
    heart.addEventListener("click", () => {
      const on = heart.getAttribute("aria-pressed") !== "true";
      heart.setAttribute("aria-pressed", String(on));
      heart.setAttribute("aria-label", (on ? "Remove " : "Add ") + title + (on ? " from favorites" : " to favorites"));
      icon.textContent = on ? "♥" : "♡";
    });

    item.append(link, heart);
    list.appendChild(item);
  });

  section.append(header, list);
  categorySection.after(section);
}

const MAKERS = [
  { name: "Amelito Tong", role: "Weaver and Shop Owner" },
  { name: "Aika Ferrer", role: "Weaver and Painter" },
  { name: "Elio Martinez", role: "Artists and Painter" },
];

// "Meet the Makers" band. Added right after the Featured Crafts section.
function showMakers() {
  const anchor =
    document.querySelector(".feature-section") ||
    document.getElementById("category-list").closest("section, .category-section");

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
  title.textContent = "Every artists has a story.";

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

  // Right side: the three artist cards
  const list = document.createElement("ul");
  list.className = "makers-grid";

  MAKERS.forEach(({ name, role }) => {
    const item = document.createElement("li");

    const card = document.createElement("a");
    card.className = "maker-card";
    card.href = ROUTES.artists;

    const media = document.createElement("div");
    media.className = "maker-card-media";
    const img = document.createElement("img");
    img.src = new URL("../../assets/images/Landing Page/profilepicture.svg", import.meta.url).pathname;
    img.alt = "";
    img.loading = "lazy";
    media.appendChild(img);

    const body = document.createElement("div");
    body.className = "maker-card-body";

    const nameText = document.createElement("h3");
    nameText.className = "maker-card-name";
    nameText.textContent = name;

    const roleText = document.createElement("p");
    roleText.className = "maker-card-role";
    roleText.textContent = role;

    const studio = document.createElement("span");
    studio.className = "maker-card-link";
    studio.append("View studio ");
    const studioArrow = document.createElement("span");
    studioArrow.className = "maker-card-arrow";
    studioArrow.setAttribute("aria-hidden", "true");
    studioArrow.textContent = "→";
    studio.appendChild(studioArrow);

    body.append(nameText, roleText, studio);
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

const FOOTER_EXPLORE = [
  { label: "Shop all", href: ROUTES.shop },
  { label: "Meet the artists", href: ROUTES.artists },
  { label: "Our story", href: ROUTES.about },
  { label: "Commissions", href: ROUTES.artists },
  { label: "About us", href: ROUTES.about },
];

const FOOTER_HELP = [
  { label: "Shipping & returns", href: ROUTES.about },
  { label: "Care guide", href: ROUTES.about },
  { label: "FAQs", href: ROUTES.about },
  { label: "Contact us", href: ROUTES.about },
];

function createFooterColumn(heading, links) {
  const nav = document.createElement("nav");
  nav.className = "home-footer-col";
  nav.setAttribute("aria-label", heading);

  const title = document.createElement("h2");
  title.className = "home-footer-heading";
  title.textContent = heading;

  const list = document.createElement("ul");
  list.className = "home-footer-links";
  links.forEach(({ label, href }) => {
    const item = document.createElement("li");
    const link = document.createElement("a");
    link.className = "home-footer-link";
    link.href = href;
    link.textContent = label;
    item.appendChild(link);
    list.appendChild(item);
  });

  nav.append(title, list);
  return nav;
}

// Landing page footer. Replaces the site-wide footer on this page only.
function showFooter(profile) {
  document.querySelectorAll("body > footer, #site-footer").forEach((old) => old.remove());

  const footer = document.createElement("footer");
  footer.className = "home-footer";

  const inner = document.createElement("div");
  inner.className = "home-footer-inner";

  // Column 1: logo, tagline, Become a Seller
  const brand = document.createElement("div");
  brand.className = "home-footer-brand";

  const logo = document.createElement("img");
  logo.className = "home-footer-logo";
  logo.src = new URL("../../assets/images/Landing Page/footerlogo.svg", import.meta.url).pathname;
  logo.alt = "Sarihaya";

  const tagline = document.createElement("p");
  tagline.className = "home-footer-tagline";
  tagline.textContent = "Celebrating the artistry, stories, and strength of Filipino creators with disabilities.";

  brand.append(logo, tagline);

  if (!profile || profile.role === ROLES.BUYER) {
    const seller = document.createElement("a");
    seller.className = "home-footer-btn";
    seller.href = ROUTES.sellerApply;
    seller.textContent = "Become a Seller";
    brand.appendChild(seller);
  }

  // Column 4: newsletter
  const news = document.createElement("div");
  news.className = "home-footer-col home-footer-news";

  const newsTitle = document.createElement("h2");
  newsTitle.className = "home-footer-heading";
  newsTitle.textContent = "Notes from our community";

  const newsText = document.createElement("p");
  newsText.className = "home-footer-news-text";
  newsText.textContent = "Stories, new work, and quiet inspiration—sent with care.";

  const form = document.createElement("form");
  form.noValidate = true;

  const label = document.createElement("label");
  label.className = "visually-hidden";
  label.htmlFor = "footer-email";
  label.textContent = "Your email address";

  const field = document.createElement("div");
  field.className = "home-footer-field";

  const input = document.createElement("input");
  input.type = "email";
  input.id = "footer-email";
  input.name = "email";
  input.autocomplete = "email";
  input.placeholder = "Your email address";
  input.className = "home-footer-input";
  input.setAttribute("aria-describedby", "footer-email-message");

  const submit = document.createElement("button");
  submit.type = "submit";
  submit.className = "home-footer-submit";
  submit.setAttribute("aria-label", "Subscribe to notes from our community");
  const arrow = document.createElement("span");
  arrow.setAttribute("aria-hidden", "true");
  arrow.textContent = "→";
  submit.appendChild(arrow);

  field.append(input, submit);

  const message = document.createElement("p");
  message.id = "footer-email-message";
  message.className = "home-footer-message";
  message.setAttribute("role", "status");

  form.append(label, field, message);

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    message.classList.remove("is-error");
    input.removeAttribute("aria-invalid");

    const problem = validateEmail(input.value.trim());
    if (problem) {
      message.textContent = problem;
      message.classList.add("is-error");
      input.setAttribute("aria-invalid", "true");
      return;
    }
    message.textContent = "Thank you! We will be in touch.";
    form.reset();
  });

  news.append(newsTitle, newsText, form);

  inner.append(
    brand,
    createFooterColumn("Explore", FOOTER_EXPLORE),
    createFooterColumn("Help", FOOTER_HELP),
    news
  );

  // Bottom bar
  const bottom = document.createElement("div");
  bottom.className = "home-footer-bottom";

  const copy = document.createElement("p");
  copy.textContent = "© " + new Date().getFullYear() + " Sarihaya. Made for Tahanang Walang Hagdanan, Inc.";

  const legal = document.createElement("p");
  legal.textContent = "Privacy · Terms · Accessibility";

  bottom.append(copy, legal);

  footer.append(inner, bottom);
  document.body.appendChild(footer);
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

  // A friendly greeting for logged-in users
  if (profile) {
    document.getElementById("welcome").textContent =
      "Welcome back, " + (profile.full_name || profile.email) + "! Discover new artworks from Filipino artists with disabilities.";
  }

  showCategories();
  showFeatured();
  showMakers();
  showCommission();
  showFooter(profile);
}

init();