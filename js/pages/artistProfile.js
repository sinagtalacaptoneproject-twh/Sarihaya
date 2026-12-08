// ============================================================
// Artist portfolio page (PUBLIC to view): artist-profile.html?id=<artist id>
// Tabs: Shop (available now) | Gallery (all published work) | Story | Reviews.
// Each tab loads only when it is first opened, and lists load a batch at a time, so the page opens fast.
// Messaging the artist and requesting a commission need a login.
// ============================================================
import { setupPublicPage } from "../components/pageSetup.js";
import { createArtworkCard, isSafeImageUrl } from "../components/artworkCard.js";
import { createPager } from "../components/pager.js";
import { createRating } from "../components/rating.js";
import { createReviewItem } from "../components/reviewParts.js";
import { getPublicArtistProfile } from "../services/artistProfileService.js";
import { getPublishedArtworks } from "../services/artworkService.js";
import { getArtistReviews } from "../services/reviewService.js";
import { buildLoginUrl } from "../auth/authGuard.js";
import { formatPrice } from "../utils/formatters.js";
import { isValidUuid } from "../utils/validators.js";
import { ROLES, ROUTES, PAGE_SIZE } from "../config/constants.js";

const TABS = ["shop", "gallery", "story", "reviews"];
const loadedTabs = new Set();
let artistId = null;
let artistData = null;
const pagers = {};

// Show a text line only when there is something to show.
function setText(id, text) {
  const element = document.getElementById(id);
  element.textContent = text || "";
  element.hidden = !text;
}

// ---------- Header ----------

function showHeader(artist, profile) {
  const name = artist.full_name || "Unnamed artist";
  document.title = name + " | " + document.title.split("|").pop().trim();
  document.getElementById("artist-name").textContent = name;
  setText("artist-tagline", artist.tagline);
  setText("artist-specialty", artist.specialty ? "Art style: " + artist.specialty : "");
  setText("artist-location", artist.location ? "Location: " + artist.location : "");

  // Rating
  const ratingElement = document.getElementById("artist-rating");
  const rating = createRating(artist.rating_avg, artist.review_count, { showEmpty: true });
  ratingElement.replaceChildren(rating);
  ratingElement.hidden = false;

  // Key numbers
  const stats = [];
  stats.push(artist.artwork_count + (artist.artwork_count === 1 ? " artwork" : " artworks"));
  if (artist.sold_count > 0) stats.push(artist.sold_count + " sold");
  if (artist.years_active) stats.push(artist.years_active + (artist.years_active === 1 ? " year" : " years") + " creating art");
  if (artist.member_since) stats.push("On the platform since " + new Date(artist.member_since).getFullYear());
  document.getElementById("artist-stats").replaceChildren(
    ...stats.map((stat) => {
      const item = document.createElement("li");
      item.textContent = stat;
      return item;
    })
  );

  // Commission status
  document.getElementById("artist-commission").textContent =
    artist.open_for_commission ? "Open for commissions" : "Not taking commissions right now";

  if (isSafeImageUrl(artist.avatar_url)) {
    const avatar = document.getElementById("artist-avatar");
    avatar.src = artist.avatar_url;
    avatar.alt = "Profile photo of " + name;
    avatar.hidden = false;
  }

  // Message button: buyers go to the chat, visitors log in first, artists and admins do not see it
  if (!profile || profile.role === ROLES.BUYER) {
    const chatUrl = ROUTES.chat + "?artist=" + encodeURIComponent(artist.id);
    const link = document.getElementById("message-link");
    link.href = profile ? chatUrl : buildLoginUrl(chatUrl);
    link.textContent = profile ? "Message this artist" : "Log in to message this artist";
    document.getElementById("message-row").hidden = false;
  }

  // Commission request: only for artists open for commissions
  if (artist.open_for_commission && (!profile || profile.role === ROLES.BUYER)) {
    const requestUrl = ROUTES.commissionRequest + "?artist=" + encodeURIComponent(artist.id);
    const link = document.getElementById("commission-link");
    link.href = profile ? requestUrl : buildLoginUrl(requestUrl);
    link.textContent = profile ? "Request a commission" : "Log in to request a commission";
    document.getElementById("commission-row").hidden = false;
  }
}

// ---------- Story tab ----------

function showStoryBlock(blockId, text) {
  const block = document.getElementById("story-" + blockId);
  document.getElementById("story-" + blockId + "-text").textContent = text || "";
  block.hidden = !text;
  return Boolean(text);
}

function showStory(artist) {
  const hasContent = [
    showStoryBlock("about", artist.bio),
    showStoryBlock("journey", artist.journey),
    showStoryBlock("inspirations", artist.inspirations),
    showStoryBlock("achievements", artist.achievements),
  ].some(Boolean);

  // Commission details
  const parts = [];
  if (artist.open_for_commission) {
    parts.push("Open for custom commissions.");
    if (artist.commission_note) parts.push(artist.commission_note);
    if (artist.commission_starting_price !== null && artist.commission_starting_price !== undefined) {
      parts.push("Starting from " + formatPrice(artist.commission_starting_price) + ".");
    }
    if (artist.commission_turnaround_days) parts.push("Usually takes about " + artist.commission_turnaround_days + " days.");
  }
  const hasCommission = showStoryBlock("commissions", parts.join(" "));

  // Links (only normal web addresses are allowed)
  const links = [
    ["Website", artist.website_url],
    ["Facebook", artist.facebook_url],
    ["Instagram", artist.instagram_url],
  ].filter(([, url]) => url && /^https?:\/\//i.test(url));

  document.getElementById("story-links-list").replaceChildren(
    ...links.map(([label, url]) => {
      const item = document.createElement("li");
      const link = document.createElement("a");
      link.href = url;
      link.textContent = label;
      link.rel = "noopener noreferrer nofollow";
      item.appendChild(link);
      return item;
    })
  );
  document.getElementById("story-links").hidden = links.length === 0;

  document.getElementById("story-shipping-text").textContent =
    Number(artist.shipping_fee) > 0
      ? "This artist charges " + formatPrice(artist.shipping_fee) + " shipping per order."
      : "This artist offers free shipping.";

  document.getElementById("story-empty").hidden = hasContent || hasCommission || links.length > 0;
}

// ---------- Lists (loaded when a tab is first opened) ----------

function makeArtworkPager(prefix, inStockOnly) {
  return createPager({
    listElement: document.getElementById(prefix + "-list"),
    statusElement: document.getElementById(prefix + "-status"),
    errorElement: document.getElementById(prefix + "-error"),
    moreButton: document.getElementById(prefix + "-more"),
    pageSize: PAGE_SIZE.artworks,
    fetchPage: async ({ from, limit, signal }) => {
      const result = await getPublishedArtworks({ artistId, inStockOnly, from, limit, signal });
      return { items: result.artworks, hasMore: result.hasMore, error: result.error, aborted: result.aborted };
    },
    renderItem: createArtworkCard,
    emptyText: inStockOnly ? "Nothing is available right now. See the Gallery for past work." : "This artist has not published any artworks yet.",
    countText: (shown, hasMore) => "Showing " + shown + " artwork" + (shown === 1 ? "" : "s") + (hasMore ? ". Use \"Show more\" to see more." : "."),
  });
}

function makeReviewPager() {
  return createPager({
    listElement: document.getElementById("review-list"),
    statusElement: document.getElementById("reviews-status"),
    errorElement: document.getElementById("reviews-error"),
    moreButton: document.getElementById("reviews-more"),
    pageSize: PAGE_SIZE.reviews,
    fetchPage: async ({ from, limit }) => {
      const result = await getArtistReviews({ artistId, from, limit });
      return { items: result.reviews, hasMore: result.hasMore, error: result.error };
    },
    renderItem: (review) => createReviewItem(review, { showArtwork: true }),
    emptyText: "No reviews yet. Reviews appear here after customers receive their orders.",
    countText: (shown, hasMore) => "Showing " + shown + " review" + (shown === 1 ? "" : "s") + (hasMore ? "." : "."),
  });
}

function loadTab(name) {
  if (loadedTabs.has(name)) return;
  loadedTabs.add(name);

  if (name === "shop") {
    pagers.shop = makeArtworkPager("shop", true);
    pagers.shop.reset();
  } else if (name === "gallery") {
    pagers.gallery = makeArtworkPager("gallery", false);
    pagers.gallery.reset();
  } else if (name === "story") {
    showStory(artistData);
  } else if (name === "reviews") {
    const summary = document.getElementById("reviews-summary");
    const rating = createRating(artistData.rating_avg, artistData.review_count, { showEmpty: true });
    summary.replaceChildren(rating);
    pagers.reviews = makeReviewPager();
    pagers.reviews.reset();
  }
}

// ---------- Tabs ----------

function selectTab(name, moveFocus = false) {
  TABS.forEach((tabName) => {
    const tab = document.getElementById("tab-" + tabName);
    const panel = document.getElementById("panel-" + tabName);
    const selected = tabName === name;
    tab.setAttribute("aria-selected", String(selected));
    tab.tabIndex = selected ? 0 : -1;
    panel.hidden = !selected;
  });
  if (moveFocus) document.getElementById("tab-" + name).focus();
  loadTab(name);
}

// Tabs work with the mouse and with the arrow keys (Left/Right, Home, End).
function setupTabs() {
  TABS.forEach((name, index) => {
    const tab = document.getElementById("tab-" + name);
    tab.addEventListener("click", () => selectTab(name));
    tab.addEventListener("keydown", (event) => {
      let target = null;
      if (event.key === "ArrowRight") target = TABS[(index + 1) % TABS.length];
      else if (event.key === "ArrowLeft") target = TABS[(index - 1 + TABS.length) % TABS.length];
      else if (event.key === "Home") target = TABS[0];
      else if (event.key === "End") target = TABS[TABS.length - 1];
      if (!target) return;
      event.preventDefault();
      selectTab(target, true);
    });
  });
}

async function init() {
  // Highlight "Artists" in the menu while viewing a portfolio
  const profile = await setupPublicPage(ROUTES.artists);

  document.getElementById("back-link").href = ROUTES.artists;

  const status = document.getElementById("artist-status");
  const errorMessage = document.getElementById("artist-error");

  const id = new URLSearchParams(window.location.search).get("id");
  if (!isValidUuid(id)) {
    status.textContent = "";
    errorMessage.textContent = "This artist could not be found.";
    return;
  }

  const { artist, error } = await getPublicArtistProfile(id);
  status.textContent = "";

  if (error) {
    errorMessage.textContent = error;
    return;
  }
  if (!artist) {
    errorMessage.textContent = "This artist could not be found.";
    return;
  }

  artistId = artist.id;
  artistData = artist;

  showHeader(artist, profile);
  document.getElementById("artist-profile").hidden = false;

  setupTabs();
  const requestedTab = new URLSearchParams(window.location.search).get("tab");
  selectTab(TABS.includes(requestedTab) ? requestedTab : "shop"); // open requested tab or default to shop
}

init();
