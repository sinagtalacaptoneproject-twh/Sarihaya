// ============================================================
// Artist portfolio page (PUBLIC to view): artist-profile.html?id=<artist id>
// One scrolling page: hero, About, Selected works (in stock), Full collection (everything
// published, including sold out), How I started, More stories, Reviews and a call to action.
// Long lists load a batch at a time, and the collection and reviews load only when scrolled near.
// Messaging the artist and requesting a commission need a login.
// ============================================================
import { setupPublicPage } from "../components/pageSetup.js";
import { createArtworkCard, isSafeImageUrl } from "../components/artworkCard.js";
import { createPager } from "../components/pager.js";
import { createRating } from "../components/rating.js";
import { createReviewItem } from "../components/reviewParts.js";
import { getPublicArtistProfile } from "../services/artistProfileService.js";
import { getPublishedArtworks, getArtworkThumbUrl } from "../services/artworkService.js";
import { getArtistReviews } from "../services/reviewService.js";
import { buildLoginUrl } from "../auth/authGuard.js";
import { formatPrice } from "../utils/formatters.js";
import { isValidUuid } from "../utils/validators.js";
import { ROLES, ROUTES, PAGE_SIZE, getCategoryLabel } from "../config/constants.js";

let artistData = null;
let canContact = false; // visitors and buyers can message / commission; artists and admins cannot
const loaded = new Set();

const $ = (id) => document.getElementById(id);

// Show a text line only when there is something to show.
function setText(id, text) {
  const element = $(id);
  element.textContent = text || "";
  element.hidden = !text;
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// ---------- Hero ----------

function showHeader(artist, profile) {
  const name = artist.full_name || "Unnamed artist";
  document.title = name + " | " + document.title.split("|").pop().trim();
  $("artist-name").textContent = name;
  setText("artist-specialty", artist.specialty ? artist.specialty : "Artist and shop owner");
  setText("artist-location", artist.location ? "Based in " + artist.location : "");

  // Short intro: the first part of the bio (the full text is in the About section)
  const bio = (artist.bio || "").replace(/\s+/g, " ").trim();
  setText("artist-tagline", bio.length > 190 ? bio.slice(0, 187).trimEnd() + "..." : bio);

  const ratingElement = $("artist-rating");
  ratingElement.replaceChildren(createRating(artist.rating_avg, artist.review_count, { showEmpty: true }));
  ratingElement.hidden = false;

  $("artist-commission").textContent = artist.open_for_commission ? "Open for commissions" : "Not taking commissions right now";

  if (isSafeImageUrl(artist.avatar_url)) {
    const avatar = $("artist-avatar");
    avatar.src = artist.avatar_url;
    avatar.alt = "Profile photo of " + name;
    avatar.hidden = false;
  }

  // Message: buyers go to the chat, visitors log in first, artists and admins do not see it
  canContact = !profile || profile.role === ROLES.BUYER;
  if (canContact) {
    const chatUrl = ROUTES.chat + "?artist=" + encodeURIComponent(artist.id);
    const href = profile ? chatUrl : buildLoginUrl(chatUrl);
    const label = profile ? "Message" : "Log in to message";
    for (const [linkId, rowId] of [["message-link", "message-row"], ["cta-message", "cta-message-row"]]) {
      $(linkId).href = href;
      if (linkId === "message-link") $(linkId).textContent = label;
      $(rowId).hidden = false;
    }
  }

  // Commission: only for artists open for commissions
  if (artist.open_for_commission && canContact) {
    const requestUrl = ROUTES.commissionRequest + "?artist=" + encodeURIComponent(artist.id);
    const href = profile ? requestUrl : buildLoginUrl(requestUrl);
    for (const [linkId, rowId] of [["commission-link", "commission-row"], ["cta-commission", "cta-commission-row"]]) {
      $(linkId).href = href;
      $(rowId).hidden = false;
    }
    if (!profile) $("commission-link").textContent = "Log in to commission";
  }

  $("cta-text").textContent = "Message " + name + (artist.open_for_commission ? ", follow the studio or request something made just for you." : " or follow the studio.");
  setupFollow(artist);
}

// "Follow" is a personal bookmark kept in this browser only (there is no followers table yet).
function setupFollow(artist) {
  const key = "sarihaya-followed-artists";
  const read = () => { try { return JSON.parse(localStorage.getItem(key)) || []; } catch { return []; } };
  const button = $("follow-btn");
  const paint = () => {
    const on = read().includes(artist.id);
    button.setAttribute("aria-pressed", String(on));
    button.textContent = on ? "Following" : "Follow";
  };
  button.addEventListener("click", () => {
    const list = read();
    const next = list.includes(artist.id) ? list.filter((id) => id !== artist.id) : [...list, artist.id];
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* storage blocked: toggle is skipped */ }
    paint();
  });
  paint();
}

// ---------- About + facts ----------

function showAbout(artist) {
  const name = artist.full_name || "this artist";
  setText("about-title", artist.tagline || "About " + name);
  $("about-title").hidden = false;
  $("story-about-text").textContent = artist.bio || "";
  $("story-empty").hidden = Boolean(artist.bio || artist.journey || artist.inspirations || artist.achievements);

  const facts = [
    ["Based in", artist.location],
    ["Specialty", artist.specialty],
    ["Artworks", artist.artwork_count ? String(artist.artwork_count) : ""],
    ["Sold", artist.sold_count > 0 ? String(artist.sold_count) : ""],
    ["Commission", artist.open_for_commission ? "Accepting" : "Not right now"],
    ["Shipping", Number(artist.shipping_fee) > 0 ? formatPrice(artist.shipping_fee) + " per order" : "Free"],
    ["Creating art", artist.years_active ? artist.years_active + (artist.years_active === 1 ? " year" : " years") : ""],
    ["Here since", artist.member_since ? String(new Date(artist.member_since).getFullYear()) : ""],
  ].filter(([, value]) => value);

  $("artist-facts").replaceChildren(
    ...facts.map(([label, value]) => {
      const row = el("div", "ap-fact");
      row.append(el("dt", "", label), el("dd", "", value));
      return row;
    })
  );

  // Links (only normal web addresses are allowed)
  const links = [["Website", artist.website_url], ["Facebook", artist.facebook_url], ["Instagram", artist.instagram_url]]
    .filter(([, url]) => url && /^https?:\/\//i.test(url));
  $("story-links-list").replaceChildren(
    ...links.map(([label, url]) => {
      const item = el("li");
      const link = el("a", "", label);
      link.href = url;
      link.rel = "noopener noreferrer nofollow";
      item.appendChild(link);
      return item;
    })
  );

  const shipping = Number(artist.shipping_fee) > 0
    ? "This artist charges " + formatPrice(artist.shipping_fee) + " shipping per order."
    : "This artist offers free shipping.";
  $("story-shipping-text").textContent = shipping;
}

// ---------- Stories and milestones ----------

const dialog = $("story-dialog");

function openStory(story, name) {
  $("story-dialog-title").textContent = story.title;
  $("story-dialog-by").textContent = "A story by " + name;
  $("story-dialog-text").textContent = story.text;
  if (typeof dialog.showModal === "function") dialog.showModal();
  else dialog.setAttribute("open", "");
}

function createStoryCard(story, name) {
  const item = el("li");
  const card = el("article", "ap-story");
  card.appendChild(el("div", "ap-story-banner"));
  card.lastChild.setAttribute("aria-hidden", "true");

  const body = el("div", "ap-story-body");
  body.append(el("h3", "", story.title), el("p", "ap-story-by", "A story by " + name));

  const foot = el("div", "ap-story-foot");
  const entries = story.text.split(/\n+/).filter((line) => line.trim()).length;
  foot.appendChild(el("span", "ap-story-count", entries + (entries === 1 ? " entry" : " entries")));
  const read = el("button", "ap-story-read", "Read story");
  read.type = "button";
  read.setAttribute("aria-label", "Read story: " + story.title);
  read.addEventListener("click", () => openStory(story, name));
  foot.appendChild(read);

  body.appendChild(foot);
  card.appendChild(body);
  item.appendChild(card);
  return item;
}

// "2008 - Started weaving" becomes a year + text; lines without a year are shown as plain text.
function parseMilestones(artist) {
  const lines = [artist.journey, artist.achievements]
    .filter(Boolean)
    .flatMap((text) => text.split(/\n+/))
    .map((line) => line.trim())
    .filter(Boolean);

  const items = lines.length > 1 ? lines : lines.flatMap((line) => line.split(/(?<=[.!?])\s+/)).filter(Boolean);
  return items.slice(0, 6).map((line) => {
    const match = line.match(/^((?:19|20)\d{2})\s*[-–—:.)]?\s*(.+)$/);
    return match ? { year: match[1], text: match[2] } : { year: "", text: line };
  });
}

function showStories(artist) {
  const name = artist.full_name || "the artist";
  const milestones = parseMilestones(artist);

  const stories = [
    { title: "The threads we carry", text: artist.journey },
    { title: "What inspires me", text: artist.inspirations },
    { title: "Exhibits and awards", text: artist.achievements },
    {
      title: "Work made for you",
      text: artist.open_for_commission
        ? [
            "Open for custom commissions.",
            artist.commission_note,
            artist.commission_starting_price !== null && artist.commission_starting_price !== undefined
              ? "Starting from " + formatPrice(artist.commission_starting_price) + "." : "",
            artist.commission_turnaround_days ? "Usually takes about " + artist.commission_turnaround_days + " days." : "",
          ].filter(Boolean).join(" ")
        : "",
    },
  ].filter((story) => story.text && story.text.trim());

  if (milestones.length === 0 && stories.length === 0) return;

  // How I started
  $("started").hidden = false;
  if (milestones.length > 0) {
    $("milestone-list").replaceChildren(
      ...milestones.map((m) => {
        const item = el("li");
        if (m.year) item.appendChild(el("span", "ap-year", m.year));
        item.appendChild(el("span", "", m.text));
        return item;
      })
    );
    $("milestones-card").hidden = false;
  }

  // Featured story (the first one) next to the milestones, the rest in "More stories"
  const [featured, ...rest] = stories;
  if (featured) {
    $("explore-title").textContent = "Explore " + name + "'s stories and works";
    $("featured-story").replaceChildren(createStoryCard(featured, name));
    $("story-explore").hidden = false;
  }
  if (rest.length > 0) {
    $("story-list").replaceChildren(...rest.map((story) => createStoryCard(story, name)));
    $("more-stories").hidden = false;
  }
}

// ---------- Selected works (in stock) ----------

const shopItems = [];
let activeCategory = "all";

function applyFilter() {
  for (const { element, category } of shopItems) {
    element.dataset.filtered = activeCategory === "all" || category === activeCategory ? "show" : "hide";
    element.style.display = element.dataset.filtered === "hide" ? "none" : "";
  }
}

function buildChips() {
  const categories = [...new Set(shopItems.map((item) => item.category).filter(Boolean))];
  const box = $("work-filters");
  if (categories.length < 2) { box.hidden = true; return; }

  const options = [["all", "All"], ...categories.map((value) => [value, getCategoryLabel(value) || value])];
  box.replaceChildren(
    ...options.map(([value, label]) => {
      const chip = el("button", "ap-chip", label);
      chip.type = "button";
      chip.setAttribute("aria-pressed", String(value === activeCategory));
      chip.addEventListener("click", () => {
        activeCategory = value;
        box.querySelectorAll(".ap-chip").forEach((other) => other.setAttribute("aria-pressed", String(other === chip)));
        applyFilter();
      });
      return chip;
    })
  );
  box.hidden = false;
}

function showFeatured(artwork) {
  const detailUrl = ROUTES.productDetail + "?id=" + encodeURIComponent(artwork.id);
  const box = $("featured");

  const media = el("a", "ap-featured-media");
  media.href = detailUrl;
  media.tabIndex = -1;
  media.setAttribute("aria-hidden", "true");
  const imageUrl = getArtworkThumbUrl(artwork);
  if (isSafeImageUrl(imageUrl)) {
    const image = document.createElement("img");
    image.src = imageUrl;
    image.alt = "";
    media.appendChild(image);
  }

  const heading = el("h3", "", artwork.title);
  const actions = el("div", "ap-featured-actions");
  const view = el("a", "ap-btn ap-btn--dark", "View product");
  view.href = detailUrl;
  actions.appendChild(view);
  if (artistData.open_for_commission && canContact) {
    const similar = el("a", "ap-btn ap-btn--light", "Commission something similar");
    similar.href = $("commission-link").href;
    actions.appendChild(similar);
  }

  box.replaceChildren(
    media,
    el("p", "ap-eyebrow", getCategoryLabel(artwork.category) || "Featured work"),
    heading,
    ...(artwork.description ? [el("p", "", String(artwork.description).slice(0, 180))] : []),
    el("p", "price", formatPrice(artwork.price)),
    actions
  );
  box.hidden = false;
}

function makeShopPager() {
  let first = true;
  return createPager({
    listElement: $("shop-list"),
    statusElement: $("shop-status"),
    errorElement: $("shop-error"),
    moreButton: $("shop-more"),
    pageSize: PAGE_SIZE.artworks,
    fetchPage: async ({ from, limit, signal }) => {
      const result = await getPublishedArtworks({ artistId: artistData.id, inStockOnly: true, from, limit, signal });
      return { items: result.artworks, hasMore: result.hasMore, error: result.error, aborted: result.aborted };
    },
    renderItem: (artwork) => {
      const item = createArtworkCard(artwork);
      shopItems.push({ element: item, category: artwork.category });
      if (first) { first = false; showFeatured(artwork); item.hidden = true; } // the newest piece is shown large, so it is left out of the grid
      queueMicrotask(() => { buildChips(); applyFilter(); });
      return item;
    },
    emptyText: "Nothing is available right now. See the Full collection for past work.",
    countText: (shown, hasMore) => "Showing " + shown + " artwork" + (shown === 1 ? "" : "s") + (hasMore ? ". Use \"Show more\" to see more." : "."),
  });
}

// ---------- Full collection and reviews ----------

function makeGalleryPager() {
  return createPager({
    listElement: $("gallery-list"),
    statusElement: $("gallery-status"),
    errorElement: $("gallery-error"),
    moreButton: $("gallery-more"),
    pageSize: PAGE_SIZE.artworks,
    fetchPage: async ({ from, limit, signal }) => {
      const result = await getPublishedArtworks({ artistId: artistData.id, inStockOnly: false, from, limit, signal });
      return { items: result.artworks, hasMore: result.hasMore, error: result.error, aborted: result.aborted };
    },
    renderItem: createArtworkCard,
    emptyText: "This artist has not published any artworks yet.",
    countText: (shown, hasMore) => "Showing " + shown + " artwork" + (shown === 1 ? "" : "s") + (hasMore ? ". Use \"Show more\" to see more." : "."),
  });
}

function makeReviewPager() {
  return createPager({
    listElement: $("review-list"),
    statusElement: $("reviews-status"),
    errorElement: $("reviews-error"),
    moreButton: $("reviews-more"),
    pageSize: PAGE_SIZE.reviews,
    fetchPage: async ({ from, limit }) => {
      const result = await getArtistReviews({ artistId: artistData.id, from, limit });
      return { items: result.reviews, hasMore: result.hasMore, error: result.error };
    },
    renderItem: (review) => createReviewItem(review, { showArtwork: true }),
    emptyText: "No reviews yet. Reviews appear here after customers receive their orders.",
    countText: (shown) => "Showing " + shown + " review" + (shown === 1 ? "" : "s") + ".",
  });
}

function loadSection(name) {
  if (loaded.has(name)) return;
  loaded.add(name);
  if (name === "shop") makeShopPager().reset();
  else if (name === "collection") makeGalleryPager().reset();
  else if (name === "reviews") {
    $("reviews-summary").replaceChildren(createRating(artistData.rating_avg, artistData.review_count, { showEmpty: true }));
    makeReviewPager().reset();
  }
}

// Load the lower sections only when the visitor scrolls near them (so the page opens fast).
function loadWhenNear(sectionId) {
  const section = $(sectionId);
  if (!("IntersectionObserver" in window)) { loadSection(sectionId); return; }
  const observer = new IntersectionObserver((entries) => {
    if (entries.some((entry) => entry.isIntersecting)) {
      observer.disconnect();
      loadSection(sectionId);
    }
  }, { rootMargin: "400px 0px" });
  observer.observe(section);
}

// Highlight the pill of the section being viewed.
function setupPills() {
  const pills = [...document.querySelectorAll(".ap-pill")];
  const mark = (target) => pills.forEach((pill) => {
    if (pill === target) pill.setAttribute("aria-current", "true");
    else pill.removeAttribute("aria-current");
  });
  pills.forEach((pill) => pill.addEventListener("click", () => {
    mark(pill);
    // make sure a lazy section is loaded before scrolling to it
    const id = pill.getAttribute("href").slice(1);
    if (id === "collection") loadSection("collection");
  }));
  mark(pills[0]);
}

async function init() {
  // Highlight "Artists" in the menu while viewing a portfolio
  const profile = await setupPublicPage(ROUTES.artists);

  $("back-link").href = ROUTES.artists;
  $("story-dialog-close").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", (event) => { if (event.target === dialog) dialog.close(); });

  const status = $("artist-status");
  const errorMessage = $("artist-error");

  const id = new URLSearchParams(window.location.search).get("id");
  if (!isValidUuid(id)) {
    status.textContent = "";
    errorMessage.textContent = "This artist could not be found.";
    return;
  }

  const { artist, error } = await getPublicArtistProfile(id);
  status.textContent = "";

  if (error) { errorMessage.textContent = error; return; }
  if (!artist) { errorMessage.textContent = "This artist could not be found."; return; }

  artistData = artist;

  showHeader(artist, profile);
  showAbout(artist);
  showStories(artist);
  $("artist-profile").hidden = false;

  setupPills();
  loadSection("shop");
  loadWhenNear("collection");
  loadWhenNear("reviews");
}

init();
