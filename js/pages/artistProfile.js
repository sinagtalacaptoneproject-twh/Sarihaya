// ============================================================
// Artist portfolio page (PUBLIC to view): artist-profile.html?id=<artist id>
// One hero, four tabs that swap the content below it (#portfolio, #products, #collection, #commissions):
//   Portfolio   - about, how they started, stories and reviews (this file)
//   Products    - what can be bought now, with filters / search / sort   (artistProducts.js)
//   Collection  - a gallery mosaic of every published piece              (artistCollection.js)
//   Commissions - the request form                                       (artistCommission.js)
// A tab loads only the first time it is opened, so the page opens fast.
// Messaging the artist needs a login; so does sending a commission request.
// ============================================================
import { setupPublicPage } from "../components/pageSetup.js";
import { applyAvatar } from "../components/avatar.js";
import { createPager } from "../components/pager.js";
import { createRating } from "../components/rating.js";
import { createReviewItem } from "../components/reviewParts.js";
import { getPublicArtistProfile } from "../services/artistProfileService.js";
import { getPublicStories, getCover } from "../services/storyService.js";
import { getArtistReviews } from "../services/reviewService.js";
import { buildLoginUrl } from "../auth/authGuard.js";
import { formatPrice } from "../utils/formatters.js";
import { isValidUuid } from "../utils/validators.js";
import { ROLES, ROUTES, PAGE_SIZE } from "../config/constants.js";
import { initProducts } from "./artistProducts.js";
import { initCollection } from "./artistCollection.js";
import { initCommission } from "./artistCommission.js";

let artistData = null;
let canContact = false; // visitors and buyers can message / commission; artists and admins cannot
let viewer = null;      // the logged-in profile, or null for a visitor
const loaded = new Set();
let productsApi = null;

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
  $("crumb-name").textContent = name;
  $("crumb-artists").href = ROUTES.artists;
  showOwnerBar(artist, profile);
  setText("artist-specialty", artist.specialty ? artist.specialty : "Artist and shop owner");
  setText("artist-location", artist.location ? "Based in " + artist.location : "");

  const ratingElement = $("artist-rating");
  ratingElement.replaceChildren(createRating(artist.rating_avg, artist.review_count, { showEmpty: true }));
  ratingElement.hidden = false;

  $("artist-commission").textContent = artist.open_for_commission ? "Open for commissions" : "Not taking commissions right now";

  // The artist's photo, or the default profile picture when they have not added one
  applyAvatar($("artist-avatar"), artist.avatar_url, "Profile photo of " + name);

  // Message: buyers go to the chat, visitors log in first, artists and admins do not see it
  // On your own page you see the same buttons visitors see; they are switched off (see ap-owner-view in the CSS)
  const ownerView = document.body.classList.contains("ap-owner-view");
  canContact = !profile || profile.role === ROLES.BUYER || ownerView;
  if (canContact) {
    const chatUrl = ROUTES.chat + "?artist=" + encodeURIComponent(artist.id);
    const href = profile ? chatUrl : buildLoginUrl(chatUrl);
    const label = profile ? "Message" : "Log in to message";
    for (const [linkId, rowId] of [["message-link", "message-row"], ["cta-message", "cta-message-row"]]) {
      $(linkId).href = href;
      if (linkId === "message-link") $(linkId).querySelector(".ap-btn-label").textContent = label;
      $(rowId).hidden = false;
    }
  }

  // Commission: opens the Commissions tab (the form is built into this page). Only for artists open for commissions;
  // visitors can write their request and are asked to log in when they send it.
  if (artist.open_for_commission && canContact) {
    for (const rowId of ["commission-row", "cta-commission-row"]) $(rowId).hidden = false;
  }

  if (ownerView) {
    // Display only: not clickable and skipped by the Tab key
    for (const id of ["follow-btn", "message-link", "commission-link", "cta-message", "cta-commission"]) {
      const node = $(id);
      node.tabIndex = -1;
      node.setAttribute("aria-disabled", "true");
    }
  }

  $("cta-text").textContent = "Message " + name + (artist.open_for_commission ? ", follow the studio or request something made just for you." : " or follow the studio.");
  setupFollow(artist);
}

// When an artist opens THEIR OWN public page, it shows exactly what visitors see (display only).
// The only extra is a small bar with a link to Manage Profile, and the buyer-only actions are hidden.
// Widths used for the Tablet and Phone previews (the page itself reacts to its own width, so it is loaded in a frame).
const DEVICE_WIDTHS = { tablet: 820, phone: 390 };

function setupDevicePreview(artist) {
  const root = $("artist-profile");
  const preview = $("device-preview");
  const frame = $("device-frame");
  const iframe = $("device-iframe");
  const note = $("device-preview-note");
  const buttons = Array.from(document.querySelectorAll("#device-switch .ap-device-btn"));

  const choose = (device) => {
    buttons.forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.device === device)));
    const width = DEVICE_WIDTHS[device];
    root.classList.toggle("is-previewing", Boolean(width));
    preview.hidden = !width;
    if (!width) { iframe.removeAttribute("src"); return; } // back to the normal page
    frame.dataset.device = device;
    frame.style.setProperty("--device-width", width + "px");
    // embed=1 turns off this bar inside the frame, so it shows the page the way visitors see it
    const url = new URL(window.location.href);
    url.search = "";
    url.hash = "";
    url.searchParams.set("id", artist.id);
    url.searchParams.set("embed", "1");
    const tab = new URLSearchParams(window.location.search).get("tab");
    if (tab) url.searchParams.set("tab", tab);
    iframe.src = url.toString();
    note.textContent = (device === "phone" ? "Phone" : "Tablet") + " view, " + width + " px wide. Scroll inside the frame to see the whole page.";
  };
  buttons.forEach((button) => button.addEventListener("click", () => choose(button.dataset.device)));
}

function showOwnerBar(artist, profile) {
  const isOwner = Boolean(profile && profile.role === ROLES.ARTIST && profile.id === artist.id);
  if (!isOwner) return;
  // Your own page shows the visitor view (all buttons visible but switched off), also inside the preview frame
  document.body.classList.add("ap-owner-view");
  // Inside the preview frame there is no owner bar and no nested preview
  if (new URLSearchParams(window.location.search).get("embed") === "1") return;
  setupDevicePreview(artist);
  document.body.classList.add("ap-owner");
  $("owner-bar").hidden = false;
  $("owner-manage-link").href = ROUTES.artistEditProfile;
  $("crumb-artists").href = ROUTES.artistDashboard;
  $("crumb-artists").textContent = "Dashboard";
}

// "Follow" is a personal bookmark kept in this browser only (there is no followers table yet).
function setupFollow(artist) {
  const key = "sarihaya-followed-artists";
  const read = () => { try { return JSON.parse(localStorage.getItem(key)) || []; } catch { return []; } };
  const button = $("follow-btn");
  const paint = () => {
    const on = read().includes(artist.id);
    button.setAttribute("aria-pressed", String(on));
    button.querySelector(".ap-btn-label").textContent = on ? "Following" : "Follow";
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

function showStories(artist, written) {
  const name = artist.full_name || "the artist";
  const milestones = parseMilestones(artist);

  const stories = [
    // Stories the artist wrote and published come first, newest at the top
    ...written.map((story) => ({ title: story.title, text: story.body })),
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

// ---------- Reviews ----------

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

// ---------- Story tab ----------

async function loadStories() {
  const name = artistData.full_name || "the artist";
  if (viewer && viewer.id === artistData.id) {
    $("written-edit").querySelector("a").href = ROUTES.artistEditProfile + "#stories";
    $("written-edit").hidden = false;
  }
  const { stories, error } = await getPublicStories({ artistId: artistData.id, size: 20 });
  $("written-status").textContent = error || (stories.length ? "" : "No stories have been published yet.");
  if (!stories.length) return;

  const read = (story) => {
    const minutes = Math.max(1, Math.round(story.body.trim().split(/\s+/).length / 200));
    $("written-title").textContent = story.title;
    $("written-by").textContent = "A story by " + name + " • " + minutes + " min. read";
    $("written-body").textContent = story.body;
    $("written").hidden = false;
    $("written-more").replaceChildren(...stories.filter((other) => other.id !== story.id).map((other) => {
      const item = el("li");
      const button = el("button", "", other.title);
      button.type = "button";
      button.addEventListener("click", () => { read(other); $("written").scrollIntoView(); });
      item.append(button);
      return item;
    }));
  };
  read(stories[0]);
  $("written-explore").textContent = "Explore " + name + "’s stories and works →";
  $("written-explore").hidden = false;
  // Jump to the matching "Explore ... stories and works" section on the Portfolio tab
  $("written-explore").onclick = (event) => {
    event.preventDefault();
    showTab("portfolio", { push: true });
    $("started").scrollIntoView();
  };
}

// ---------- Tabs ----------

const TABS = ["portfolio", "products", "collection", "story", "commissions"];
// Older links used these anchors
const LEGACY_TABS = { about: "portfolio", reviews: "portfolio", works: "products", commission: "commissions" };
let activeTab = null;

function tabFromAddress() {
  const hash = window.location.hash.replace("#", "").toLowerCase();
  const query = (new URLSearchParams(window.location.search).get("tab") || "").toLowerCase();
  const wanted = hash || query;
  if (TABS.includes(wanted)) return wanted;
  return LEGACY_TABS[wanted] || "portfolio";
}

function loadTab(name) {
  if (loaded.has(name)) return;
  loaded.add(name);
  if (name === "portfolio") {
    $("reviews-summary").replaceChildren(createRating(artistData.rating_avg, artistData.review_count, { showEmpty: true }));
    makeReviewPager().reset();
  } else if (name === "products") {
    productsApi = initProducts({ artist: artistData, profile: viewer });
  } else if (name === "collection") {
    initCollection({ artist: artistData });
  } else if (name === "story") {
    loadStories();
  } else if (name === "commissions") {
    initCommission({ artist: artistData, profile: viewer, goToTab: showTab });
  }
}

// Open a tab. options: { push: add a history entry (so Back works), scroll: bring the content into view, focusTab }
function showTab(name, { push = false, scroll = false, focusTab = false } = {}) {
  if (!TABS.includes(name)) name = "portfolio";
  const changed = name !== activeTab;
  activeTab = name;

  for (const tab of TABS) {
    const button = $("tab-" + tab);
    const selected = tab === name;
    button.setAttribute("aria-selected", String(selected));
    button.tabIndex = selected ? 0 : -1;
    $("panel-" + tab).hidden = !selected;
  }
  if (focusTab) $("tab-" + name).focus();

  // The "Interested in their work?" band is replaced by the form itself on the Commissions tab
  $("commission").hidden = name === "commissions";
  if (productsApi && name !== "products") productsApi.closeDrawer();

  loadTab(name);

  if (changed) {
    const url = window.location.pathname + window.location.search + "#" + name;
    if (push) window.history.pushState({ tab: name }, "", url);
    else window.history.replaceState({ tab: name }, "", url);
  }

  if (scroll) {
    // only scroll when the tab bar has been scrolled past, so the new content starts at the top
    const bar = document.querySelector(".ap-pills");
    const top = bar.getBoundingClientRect().top;
    if (top < 0 || top > window.innerHeight * 0.6) {
      const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.scrollTo({ top: window.scrollY + top, behavior: calm ? "auto" : "smooth" });
    }
  }
}

function setupTabs() {
  const buttons = TABS.map((name) => $("tab-" + name));

  buttons.forEach((button) => {
    button.addEventListener("click", () => showTab(button.dataset.tab, { push: true, scroll: true }));
    // Arrow keys move between tabs (Home and End jump to the first and last)
    button.addEventListener("keydown", (event) => {
      const index = buttons.indexOf(button);
      let next = null;
      if (event.key === "ArrowRight") next = buttons[(index + 1) % buttons.length];
      else if (event.key === "ArrowLeft") next = buttons[(index - 1 + buttons.length) % buttons.length];
      else if (event.key === "Home") next = buttons[0];
      else if (event.key === "End") next = buttons[buttons.length - 1];
      if (!next) return;
      event.preventDefault();
      showTab(next.dataset.tab, { push: true, focusTab: true });
    });
  });

  // Any link marked data-tab-link switches tab instead of leaving the page
  document.addEventListener("click", (event) => {
    const link = event.target.closest("[data-tab-link]");
    if (!link || event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    showTab(link.dataset.tabLink, { push: true, scroll: true });
  });

  // Back / Forward buttons
  const sync = () => showTab(tabFromAddress());
  window.addEventListener("popstate", sync);
  window.addEventListener("hashchange", sync);
}

async function init() {
  let id = new URLSearchParams(window.location.search).get("id");

  // Highlight "Artists" in the menu while viewing a portfolio. An artist may open their OWN page
  // (highlighted as "Public Profile"); other artists' pages still send artists to their dashboard.
  const profile = await setupPublicPage(ROUTES.artists, {
    ownArtistPage: { artistId: id, currentHref: ROUTES.artistProfile },
  });
  // An artist who opens this page without an ?id= is looking at their own public profile
  if (!id && profile && profile.role === ROLES.ARTIST) id = profile.id;

  $("back-link").href = ROUTES.artists;
  $("story-dialog-close").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", (event) => { if (event.target === dialog) dialog.close(); });

  const status = $("artist-status");
  const errorMessage = $("artist-error");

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

  viewer = profile;
  showHeader(artist, profile);
  showAbout(artist);
  const { stories: written } = await getPublicStories({ artistId: artist.id, size: 20 });
  showStories(artist, written);
  if (written.length) $("story-empty").hidden = true;
  getCover(artist.id).then((url) => {
    if (!url) return;
    const hero = document.querySelector(".ap-hero");
    hero.style.setProperty("--cover", "url(" + JSON.stringify(url) + ")");
    hero.classList.add("has-cover");
  });
  $("artist-profile").hidden = false;
  document.querySelector(".ap-state").hidden = true; // the breadcrumb in the hero replaces the back link

  setupTabs();
  showTab(tabFromAddress());
}

init();