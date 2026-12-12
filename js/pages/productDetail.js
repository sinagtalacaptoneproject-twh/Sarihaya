// ============================================================
// Artwork detail page (PUBLIC to view): product-detail.html?id=<artwork id>
// Visitors can look at everything; adding to the cart, buying and messaging the artist need a login.
// Pictures: thumbnails under the main picture on large screens, a swipeable strip on phones.
// ============================================================
import { setupPublicPage } from "../components/pageSetup.js";
import { isSafeImageUrl } from "../components/artworkCard.js";
import { applyAvatar } from "../components/avatar.js";
import { createDiscoverCard } from "../components/discoverCard.js";
import { createQuickAdd } from "../components/quickAdd.js";
import { showToast } from "../components/toast.js";
import { openViewer } from "../components/pictureWindows.js";
import { chooseOption } from "../components/chooseOption.js";
import { getPublishedArtworkById, getPublishedArtworks, getArtworkGallery, getArtworkImageUrl } from "../services/artworkService.js";
import { getPublicArtistProfile } from "../services/artistProfileService.js";
import { addToCart, getOptionImages } from "../services/cartService.js";
import { getArtworkReviews } from "../services/reviewService.js";
import { createPager } from "../components/pager.js";
import { createRating, starsText } from "../components/rating.js";
import { buildLoginUrl } from "../auth/authGuard.js";
import { formatPrice, formatDate } from "../utils/formatters.js";
import { isValidUuid, validateQuantity } from "../utils/validators.js";
import { isSaved, toggleSaved } from "../utils/wishlist.js";
import { ROLES, ROUTES, LOW_STOCK_THRESHOLD, PAGE_SIZE, getCategoryLabel } from "../config/constants.js";

const $ = (id) => document.getElementById(id);
const isPhone = () => window.matchMedia("(max-width: 700px)").matches;
const reduceMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// ---------- Pictures ----------

// Builds the main picture area. Every picture is a slide: on large screens one slide shows at a time
// (thumbnails and arrows switch it); on phones the slides sit side by side and the person swipes.
function showGallery(artwork, images) {
  const track = $("gallery-track");
  const stage = $("gallery-stage");

  // Use the gallery; fall back to the cover for artworks that have no gallery rows
  const pictures = (images.length > 0
    ? images.map((image) => ({ url: getArtworkImageUrl(image.path), alt: image.alt_text }))
    : artwork.image_path ? [{ url: getArtworkImageUrl(artwork.image_path), alt: artwork.alt_text }] : []
  ).filter((picture) => isSafeImageUrl(picture.url))
    .map((picture) => ({ url: picture.url, alt: picture.alt || artwork.title }));

  if (pictures.length === 0) {
    const empty = document.createElement("li");
    empty.className = "gallery-slide is-active gallery-slide--empty";
    empty.textContent = "No picture yet";
    track.appendChild(empty);
    return;
  }

  const many = pictures.length > 1;
  let active = 0;

  const slides = pictures.map((picture, index) => {
    const slide = document.createElement("li");
    slide.className = "gallery-slide";
    slide.setAttribute("role", "group");
    slide.setAttribute("aria-roledescription", "slide");
    slide.setAttribute("aria-label", (index + 1) + " of " + pictures.length);
    const image = document.createElement("img");
    image.src = picture.url;
    image.alt = picture.alt;
    image.decoding = "async";
    if (index > 0) image.loading = "lazy";
    image.draggable = false;
    image.addEventListener("load", () => image.classList.add("is-loaded"));
    if (image.complete && image.naturalWidth > 0) image.classList.add("is-loaded");
    slide.appendChild(image);
    track.appendChild(slide);
    return slide;
  });

  const thumbButtons = [];
  const dots = [];

  // Thumbnail row: always shown (like the design), even when the artist uploaded only one picture
  const thumbs = $("gallery-thumbs");
  pictures.forEach((picture, index) => {
    const item = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.className = "thumb-button";
    button.setAttribute("aria-label", "Show picture " + (index + 1) + " of " + pictures.length + ": " + picture.alt);
    const image = document.createElement("img");
    image.src = picture.url;
    image.alt = "";
    image.loading = "lazy";
    button.appendChild(image);
    button.addEventListener("click", () => setActive(index, true));
    item.appendChild(button);
    thumbs.appendChild(item);
    thumbButtons.push(button);

    if (many) {
      const dot = document.createElement("li");
      $("gallery-dots").appendChild(dot);
      dots.push(dot);
    }
  });
  thumbs.hidden = false;

  // Arrows, counter and dots only make sense with more than one picture
  if (many) {
    $("gallery-dots").hidden = false;
    $("gallery-count").hidden = false;
    $("gallery-prev").hidden = false;
    $("gallery-next").hidden = false;
  }

  function setActive(index, scroll) {
    active = (index + pictures.length) % pictures.length;
    slides.forEach((slide, i) => {
      slide.classList.toggle("is-active", i === active);
      slide.toggleAttribute("aria-hidden", false);
    });
    thumbButtons.forEach((button, i) => {
      button.classList.toggle("is-active", i === active);
      button.setAttribute("aria-current", String(i === active));
    });
    dots.forEach((dot, i) => dot.classList.toggle("is-active", i === active));
    $("gallery-count").textContent = (active + 1) + " / " + pictures.length;
    $("gallery-live").textContent = many ? "Picture " + (active + 1) + " of " + pictures.length : "";
    if (scroll && isPhone()) {
      track.scrollTo({ left: active * track.clientWidth, behavior: reduceMotion() ? "auto" : "smooth" });
    }
  }
  setActive(0, false);

  // Click or tap the picture for a larger view (a swipe does not count as a click)
  const view = () => openViewer(pictures, active, (index) => setActive(index, true));
  track.classList.add("is-zoomable");
  track.addEventListener("click", view);
  stage.tabIndex = 0;
  stage.setAttribute("aria-label", "Picture of this artwork. Press Enter to view it larger.");
  stage.addEventListener("keydown", (event) => {
    if (event.target === stage && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      view();
    }
  });
  if (!many) return;

  $("gallery-prev").addEventListener("click", () => setActive(active - 1, true));
  $("gallery-next").addEventListener("click", () => setActive(active + 1, true));

  // Phones: swiping moves the strip; keep the counter, dots and thumbnails in step
  let ticking = false;
  track.addEventListener("scroll", () => {
    if (!isPhone() || ticking) return;
    ticking = true;
    window.requestAnimationFrame(() => {
      ticking = false;
      const index = Math.round(track.scrollLeft / Math.max(track.clientWidth, 1));
      if (index !== active && index >= 0 && index < pictures.length) setActive(index, false);
    });
  }, { passive: true });
  // Only when the width changes: phone browsers also "resize" when the address bar slides away
  let lastWidth = window.innerWidth;
  window.addEventListener("resize", () => {
    if (window.innerWidth === lastWidth) return;
    lastWidth = window.innerWidth;
    if (isPhone()) track.scrollLeft = active * track.clientWidth;
  });

  // Arrow keys on the picture
  stage.setAttribute("aria-label", pictures.length + " pictures. Use the left and right arrow keys to switch, or Enter to view larger.");
  stage.addEventListener("keydown", (event) => {
    if (event.key === "ArrowRight") { event.preventDefault(); setActive(active + 1, true); }
    if (event.key === "ArrowLeft") { event.preventDefault(); setActive(active - 1, true); }
  });

  // Large screens: swipe with a mouse/pen drag is not needed; touch tablets get a simple swipe
  let startX = null;
  stage.addEventListener("touchstart", (event) => { startX = event.touches[0].clientX; }, { passive: true });
  stage.addEventListener("touchend", (event) => {
    if (startX === null || isPhone()) return;
    const delta = event.changedTouches[0].clientX - startX;
    if (Math.abs(delta) > 40) setActive(active + (delta < 0 ? 1 : -1), true);
    startX = null;
  });
}

// ---------- Text, details and tags ----------

function showHeading(artwork) {
  document.title = artwork.title + " | " + document.title.split("|").pop().trim();
  $("detail-title").textContent = artwork.title;
  $("detail-price").textContent = formatPrice(artwork.price);
  $("detail-description").textContent = artwork.description || "";
  $("detail-description").hidden = !artwork.description;

  // Breadcrumb: Discover / Category / Artwork
  const label = getCategoryLabel(artwork.category);
  $("crumb-shop").href = ROUTES.shop;
  if (label) {
    $("crumb-category").textContent = label;
    $("crumb-category").href = ROUTES.shop + "?category=" + encodeURIComponent(artwork.category);
    $("crumb-category").hidden = false;
    $("crumb-sep").hidden = false;
  }
  $("crumb-title").textContent = artwork.title;

  // Pills
  const pills = ["Handmade"];
  if (label) pills.push(label);
  $("detail-pills").replaceChildren(...pills.map((text, index) => {
    const item = document.createElement("li");
    if (index === 1) {
      const link = document.createElement("a");
      link.href = ROUTES.shop + "?category=" + encodeURIComponent(artwork.category);
      link.textContent = text;
      item.appendChild(link);
    } else {
      item.textContent = text;
    }
    return item;
  }));

  // "Made by Artist · ★ 4.9"
  const artistLink = $("detail-artist");
  artistLink.textContent = artwork.artist_name || "Unknown artist";
  artistLink.href = ROUTES.artistProfile + "?id=" + encodeURIComponent(artwork.artist_id);
  const rating = $("detail-rating");
  if (Number(artwork.rating_count) > 0) {
    rating.textContent = " · ★ " + Number(artwork.rating_avg).toFixed(1);
    rating.setAttribute("aria-label", "Rated " + Number(artwork.rating_avg).toFixed(1) + " out of 5");
  } else {
    rating.textContent = " · No reviews yet";
  }
}

// Materials, size, weight and availability in the beige card, plus the tags.
function showSpecs(artwork) {
  const stock = Number(artwork.stock) || 0;
  const availability = stock <= 0 ? "Out of stock" : stock + (stock === 1 ? " piece" : " pieces") + " in stock";
  const specs = [
    ["Materials", artwork.materials],
    ["Size", artwork.dimensions],
    ["Weight", artwork.weight_grams ? artwork.weight_grams + " g" : ""],
    ["Availability", availability, stock <= 0 ? "out" : stock <= LOW_STOCK_THRESHOLD ? "low" : ""],
  ].filter(([, value]) => value);

  $("detail-specs").replaceChildren(
    ...specs.map(([label, value, state]) => {
      const row = document.createElement("div");
      row.className = "spec-row";
      const term = document.createElement("dt");
      term.textContent = label;
      const detail = document.createElement("dd");
      detail.textContent = value;
      if (state) detail.className = "spec-" + state;
      row.append(term, detail);
      return row;
    })
  );
  $("specs-section").hidden = false;

  $("detail-tags").replaceChildren(
    ...(artwork.tags || []).map((tag) => {
      const item = document.createElement("li");
      const link = document.createElement("a");
      link.className = "category-chip";
      link.href = ROUTES.shop + "?q=" + encodeURIComponent(tag);
      link.textContent = "#" + tag;
      item.appendChild(link);
      return item;
    })
  );
}

// ---------- Buying ----------

function setupBuySection(artwork, profile, images) {
  if (profile && profile.role !== ROLES.BUYER) return; // admins and artists do not shop
  const section = $("cart-section");
  section.hidden = false;

  const quantityInput = $("quantity");
  const quantityError = $("quantity-error");
  const message = $("cart-message");
  const success = $("cart-success");
  const addButton = $("add-to-cart-button");
  const buyButton = $("buy-now-button");
  const note = $("cart-note");
  const maxQuantity = Math.max(1, Math.min(artwork.stock, 99));
  quantityInput.max = maxQuantity;
  $("view-cart-link").href = ROUTES.cart;

  // The bookmark adds the artwork to My Favorites (saved to the account when logged in)
  const save = $("save-button");
  function paintSave() {
    const saved = isSaved(artwork.id);
    save.classList.toggle("is-saved", saved);
    save.setAttribute("aria-pressed", String(saved));
    save.setAttribute("aria-label", saved ? "Remove from saved" : "Save this artwork");
  }
  paintSave();
  window.addEventListener("wishlist-changed", paintSave); // favorites arrive from the database a moment later
  save.addEventListener("click", () => {
    const saved = toggleSaved(artwork.id);
    paintSave();
    save.classList.remove("is-popping");
    void save.offsetWidth;
    save.classList.add("is-popping");
    showToast(saved ? "Saved " + artwork.title + "." : "Removed from saved.");
  });

  // Reasons the artwork cannot be bought
  const own = profile && artwork.artist_id === profile.id;
  const soldOut = artwork.stock <= 0;
  if (own || soldOut) {
    note.textContent = own ? "This is your own artwork, so you cannot buy it." : "This artwork is out of stock right now.";
    note.hidden = false;
    $("qty-row").hidden = true;
    addButton.disabled = true;
    buyButton.disabled = true;
    return;
  }

  // Quantity stepper
  function setQuantity(value) {
    const clamped = Math.min(maxQuantity, Math.max(1, value));
    quantityInput.value = String(clamped);
    quantityError.textContent = "";
    quantityInput.removeAttribute("aria-invalid");
  }
  $("qty-minus").addEventListener("click", () => setQuantity((Number(quantityInput.value) || 1) - 1));
  $("qty-plus").addEventListener("click", () => setQuantity((Number(quantityInput.value) || 1) + 1));
  if (maxQuantity === 1) $("qty-row").hidden = true;

  // Returns true when the artwork is in the cart
  async function addSelected(button, busyText) {
    quantityError.textContent = "";
    message.textContent = "";
    success.textContent = "";
    quantityInput.removeAttribute("aria-invalid");

    const quantity = quantityInput.value.trim();
    const problem = validateQuantity(quantity, maxQuantity);
    if (problem) {
      quantityError.textContent = problem;
      quantityInput.setAttribute("aria-invalid", "true");
      return false;
    }

    let imageId = null;
    if (getOptionImages(images).length > 0) {
      imageId = await chooseOption(artwork, images, button === buyButton ? "Buy now" : "Add to cart");
      if (!imageId) return false; // the window was closed
    }

    const original = button.textContent;
    addButton.disabled = true;
    buyButton.disabled = true;
    button.textContent = busyText;
    const { error } = await addToCart({ artworkId: artwork.id, quantity: Number(quantity), stock: artwork.stock, imageId });
    addButton.disabled = false;
    buyButton.disabled = false;
    button.textContent = original;

    if (error) {
      message.textContent = error;
      return false;
    }
    return true;
  }

  function sendVisitorToLogin() {
    window.location.href = buildLoginUrl(window.location.pathname + window.location.search);
  }

  addButton.addEventListener("click", async () => {
    if (!profile) return sendVisitorToLogin();
    if (!(await addSelected(addButton, "Adding..."))) return;
    addButton.classList.add("is-done");
    addButton.textContent = "Added ✓";
    window.setTimeout(() => { addButton.classList.remove("is-done"); addButton.textContent = "Add to cart"; }, 2000);
    success.textContent = "Added to your cart.";
    $("view-cart-row").hidden = false;
    showToast(artwork.title + " is in your cart.", { href: ROUTES.cart, linkText: "View cart" });
  });

  buyButton.addEventListener("click", async () => {
    if (!profile) return sendVisitorToLogin();
    if (await addSelected(buyButton, "One moment...")) window.location.href = ROUTES.checkout;
  });
}

// ---------- Reviews ----------

function createDetailReview(review) {
  const item = document.createElement("li");
  item.className = "review";

  const top = document.createElement("p");
  top.className = "review-top";
  const name = document.createElement("strong");
  name.textContent = review.reviewer_name || "Customer";
  const date = document.createElement("span");
  date.textContent = formatDate(String(review.created_at).slice(0, 10));
  top.append(name, " ", date);

  const rate = document.createElement("p");
  rate.className = "review-stars";
  rate.setAttribute("role", "img");
  rate.setAttribute("aria-label", "Rated " + review.rating + " out of 5");
  const stars = document.createElement("span");
  stars.setAttribute("aria-hidden", "true");
  stars.textContent = starsText(review.rating);
  const number = document.createElement("span");
  number.setAttribute("aria-hidden", "true");
  number.textContent = " " + review.rating;
  rate.append(stars, number);

  item.append(top, rate);

  if (review.title) {
    const title = document.createElement("p");
    title.className = "review-title";
    title.textContent = review.title;
    item.appendChild(title);
  }
  if (review.body) {
    const body = document.createElement("p");
    body.className = "review-body";
    body.textContent = review.body;
    item.appendChild(body);
  }
  if (review.artist_reply) {
    const reply = document.createElement("div");
    reply.className = "review-reply";
    const heading = document.createElement("p");
    heading.className = "review-reply-heading";
    heading.textContent = "Reply from the artist";
    const text = document.createElement("p");
    text.textContent = review.artist_reply;
    reply.append(heading, text);
    item.appendChild(reply);
  }
  return item;
}

function showReviews(artwork) {
  const summary = $("reviews-summary");
  const rating = createRating(artwork.rating_avg, artwork.rating_count, { showEmpty: false });
  if (rating) summary.replaceChildren(rating);

  const pager = createPager({
    listElement: $("review-list"),
    statusElement: $("reviews-status"),
    errorElement: $("reviews-error"),
    moreButton: $("reviews-more"),
    pageSize: PAGE_SIZE.reviews,
    fetchPage: async ({ from, limit }) => {
      const result = await getArtworkReviews({ artworkId: artwork.id, from, limit });
      return { items: result.reviews, hasMore: result.hasMore, error: result.error };
    },
    renderItem: createDetailReview,
    emptyText: "No reviews yet. Reviews appear here after customers receive this artwork.",
    countText: () => "",
  });
  pager.reset();
}

// ---------- Artist card ----------

async function showArtistCard(artwork, profile) {
  const { artist } = await getPublicArtistProfile(artwork.artist_id);
  if (!artist) return;

  const name = artist.full_name || artwork.artist_name || "Artist";
  $("artist-card-name").textContent = name;
  $("artist-card-bio").textContent = artist.tagline || artist.bio || "";
  $("artist-card-bio").hidden = !(artist.tagline || artist.bio);

  const meta = [];
  if (artist.location) meta.push(artist.location);
  if (artist.artwork_count) meta.push(artist.artwork_count + (artist.artwork_count === 1 ? " artwork" : " artworks"));
  if (Number(artist.review_count) > 0) meta.push("★ " + Number(artist.rating_avg).toFixed(1));
  $("artist-card-meta").textContent = meta.join(" · ");

  // The artist's photo, or the default profile picture when they have not added one
  applyAvatar($("artist-avatar"), artist.avatar_url, "Profile photo of " + name);
  $("artist-avatar-fallback").hidden = true;

  $("visit-shop").href = ROUTES.artistProfile + "?id=" + encodeURIComponent(artwork.artist_id);

  // Commission and Message are for buyers (visitors are asked to log in first)
  const canContact = !profile || profile.role === ROLES.BUYER;
  if (canContact && artist.open_for_commission) {
    const url = ROUTES.commissionRequest + "?artist=" + encodeURIComponent(artwork.artist_id);
    $("commission-link").href = profile ? url : buildLoginUrl(url);
    $("commission-link").hidden = false;
  }
  if (canContact) {
    const chatUrl = ROUTES.chat + "?artist=" + encodeURIComponent(artwork.artist_id);
    $("message-link").href = profile ? chatUrl : buildLoginUrl(chatUrl);
    $("message-link").hidden = false;
  }
  $("artist-card").hidden = false;
}

// ---------- You may also like ----------

async function showRelated(artwork, profile) {
  const WANTED = 4;
  const seen = new Set([artwork.id]);
  const picks = [];

  function take(list) {
    list.forEach((item) => {
      if (picks.length < WANTED && !seen.has(item.id)) {
        seen.add(item.id);
        picks.push(item);
      }
    });
  }

  const sameCategory = await getPublishedArtworks({ categories: [artwork.category], limit: WANTED + 1, sort: "best-selling" });
  take(sameCategory.artworks || []);
  if (picks.length < WANTED) {
    const others = await getPublishedArtworks({ limit: WANTED * 2, sort: "newest" });
    take(others.artworks || []);
  }
  if (picks.length === 0) return;

  const render = createDiscoverCard({
    onAddToCart: createQuickAdd(profile),
    onSavedChange: (item, saved) => showToast(saved ? "Saved " + item.title + "." : "Removed " + item.title + " from saved."),
  });
  $("related-grid").replaceChildren(...picks.map(render));
  $("related-section").hidden = false;
}

// ---------- Start ----------

async function init() {
  // Highlight "Discover" in the menu while viewing an artwork
  // Artists may open their OWN artworks from their public profile (read only); the owner is checked below.
  const profile = await setupPublicPage(ROUTES.shop, { artistsMayView: true });
  const isArtistViewer = Boolean(profile && profile.role === ROLES.ARTIST);

  $("crumb-shop").href = ROUTES.shop;

  const status = $("detail-status");
  const errorMessage = $("detail-error");

  const id = new URLSearchParams(window.location.search).get("id");
  if (!isValidUuid(id)) {
    status.textContent = "";
    errorMessage.textContent = "This artwork could not be found.";
    return;
  }

  const { artwork, error } = await getPublishedArtworkById(id);
  status.textContent = "";

  if (error) {
    errorMessage.textContent = error;
    return;
  }
  if (!artwork) {
    errorMessage.textContent = "This artwork could not be found. It may have been removed.";
    return;
  }

  // An artist can only view their own artworks here; someone else's go back to the dashboard
  if (isArtistViewer && artwork.artist_id !== profile.id) {
    window.location.replace(ROUTES.artistDashboard);
    return;
  }

  showHeading(artwork);
  showSpecs(artwork);

  const { images } = await getArtworkGallery(artwork.id);
  showGallery(artwork, images);
  setupBuySection(artwork, profile, images);

  $("artwork-detail").hidden = false;
  $("pd-lower").hidden = false;

  showReviews(artwork);
  showArtistCard(artwork, profile);
  if (!isArtistViewer) showRelated(artwork, profile); // related works lead to other artists, so artists skip them
}

init();