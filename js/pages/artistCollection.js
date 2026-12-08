// ============================================================
// "Collection" tab of an artist portfolio: a gallery mosaic of EVERY published piece (sold out too).
// The first piece of each group is shown large, like the "Featured works" design. Selecting a
// piece opens a lightbox with arrows, swipe and keyboard support.
//   initCollection({ artist }) -> void   (call once, when the tab is first opened)
// ============================================================
import { getPublishedArtworks, getArtworkThumbUrl, getArtworkImageUrl } from "../services/artworkService.js";
import { isSafeImageUrl } from "../components/artworkCard.js";
import { ROUTES, LOW_STOCK_THRESHOLD, getCategoryLabel } from "../config/constants.js";
import { formatPrice, getStockLabel } from "../utils/formatters.js";

const $ = (id) => document.getElementById(id);

// 7 pieces make one "block" of the mosaic: [columns of 12, rows]. The block is 12 columns x 3 rows.
const BLOCK = 7;
const FULL_BLOCK = [[6, 2], [3, 1], [3, 1], [3, 1], [3, 1], [6, 1], [6, 1]];
// A last block with fewer pieces still fills its rectangle (no holes).
const PARTIAL_BLOCK = {
  1: [[12, 2]],
  2: [[6, 2], [6, 2]],
  3: [[6, 2], [6, 1], [6, 1]],
  4: [[6, 2], [6, 1], [3, 1], [3, 1]],
  5: [[6, 2], [3, 1], [3, 1], [3, 1], [3, 1]],
  6: [[6, 2], [3, 1], [3, 1], [3, 1], [3, 1], [12, 1]],
};
const PAGE = BLOCK * 2; // two blocks per batch, so a batch never ends in a half block

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

const EXPAND_ICON =
  '<svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>';

export function initCollection({ artist }) {
  const list = $("co-mosaic");
  const items = []; // { artwork, element }
  let hasMore = false;
  let loading = false;
  let requestId = 0;

  $("co-viewall-name").textContent = (artist.full_name || "this artist").split(" ")[0];

  // ---------- Layout ----------

  function placeTiles() {
    items.forEach((entry, index) => {
      const block = Math.floor(index / BLOCK);
      const inBlock = index % BLOCK;
      const blockSize = Math.min(BLOCK, items.length - block * BLOCK);
      const shape = (blockSize === BLOCK ? FULL_BLOCK : PARTIAL_BLOCK[blockSize])[inBlock];
      const [cols, rows] = shape;

      const li = entry.element;
      li.style.setProperty("--c", String(cols));
      li.style.setProperty("--r", String(rows));
      li.dataset.size = rows === 2 ? "big" : (cols >= 6 ? "wide" : "small");
      // every second block puts the big piece on the right, so the mosaic does not look stamped
      li.classList.toggle("is-flipped", inBlock === 0 && block % 2 === 1 && cols === 6);
    });
  }

  // ---------- Tiles ----------

  function createTile(artwork, index) {
    const outOfStock = artwork.stock !== undefined && artwork.stock <= 0;
    const li = el("li", "mosaic-item");
    li.style.setProperty("--i", String(index % PAGE));

    const button = el("button", "mosaic-tile");
    button.type = "button";
    button.setAttribute("aria-haspopup", "dialog");
    button.setAttribute("aria-label", "Look closer: " + artwork.title + ", " + formatPrice(artwork.price) + (outOfStock ? ", sold out" : ""));

    const imageUrl = getArtworkThumbUrl(artwork);
    if (isSafeImageUrl(imageUrl)) {
      const image = document.createElement("img");
      image.alt = "";
      image.loading = "lazy";
      image.decoding = "async";
      image.addEventListener("load", () => image.classList.add("is-loaded"));
      image.addEventListener("error", () => image.classList.add("is-broken"));
      image.src = imageUrl;
      button.appendChild(image);
      if (image.complete && image.naturalWidth > 0) image.classList.add("is-loaded");
    }

    if (outOfStock) button.appendChild(el("span", "mosaic-badge", "Sold out"));

    const caption = el("span", "mosaic-cap");
    const label = getCategoryLabel(artwork.category);
    if (label) caption.appendChild(el("span", "mosaic-cap-tag", label));
    caption.appendChild(el("span", "mosaic-cap-title", artwork.title));
    caption.appendChild(el("span", "mosaic-cap-price", formatPrice(artwork.price)));
    button.appendChild(caption);

    const zoom = el("span", "mosaic-zoom");
    zoom.setAttribute("aria-hidden", "true");
    zoom.innerHTML = EXPAND_ICON;
    button.appendChild(zoom);

    button.addEventListener("click", () => openLightbox(index));
    li.appendChild(button);
    return li;
  }

  // Tiles fade up as they scroll into view
  const revealer = "IntersectionObserver" in window
    ? new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) { entry.target.classList.add("is-in"); revealer.unobserve(entry.target); }
        });
      }, { rootMargin: "0px 0px -40px 0px", threshold: 0.08 })
    : null;

  // ---------- Loading ----------

  function setSkeletons(on) {
    const box = $("co-skeletons");
    if (on && box.children.length === 0) {
      [[6, 2], [3, 1], [3, 1], [3, 1], [3, 1], [6, 1], [6, 1]].forEach(([c, r]) => {
        const li = el("li", "mosaic-item");
        li.style.setProperty("--c", String(c));
        li.style.setProperty("--r", String(r));
        li.dataset.size = r === 2 ? "big" : (c >= 6 ? "wide" : "small");
        li.appendChild(el("div", "mosaic-tile"));
        box.appendChild(li);
      });
    }
    box.hidden = !on;
  }

  async function load() {
    if (loading) return;
    loading = true;
    const mine = ++requestId;
    const first = items.length === 0;
    const more = $("co-more");
    $("co-error").textContent = "";

    if (first) { setSkeletons(true); $("co-status").textContent = ""; }
    else { more.disabled = true; more.textContent = "Loading..."; }

    const result = await getPublishedArtworks({ artistId: artist.id, inStockOnly: false, from: items.length, limit: PAGE });
    if (mine !== requestId) return;
    loading = false;
    setSkeletons(false);
    more.disabled = false;
    more.textContent = "Show more works";

    if (result.error) {
      $("co-error").textContent = result.error;
      more.hidden = first; // let the visitor try again
      if (first) { more.hidden = false; more.textContent = "Try again"; }
      return;
    }

    const fragment = document.createDocumentFragment();
    result.artworks.forEach((artwork) => {
      const entry = { artwork, element: createTile(artwork, items.length) };
      items.push(entry);
      fragment.appendChild(entry.element);
    });
    list.appendChild(fragment);
    placeTiles();
    items.forEach((entry) => {
      if (revealer && !entry.element.classList.contains("is-in")) revealer.observe(entry.element);
      else entry.element.classList.add("is-in");
    });

    hasMore = result.hasMore;
    more.hidden = !hasMore;

    const total = items.length;
    $("co-status").textContent = total === 0
      ? "This artist has not published any artworks yet."
      : "Showing " + total + " piece" + (total === 1 ? "" : "s") + (hasMore ? ". Use \"Show more works\" to see more." : ".");
  }

  $("co-more").addEventListener("click", load);

  // ---------- Lightbox ----------

  const dialog = $("co-lightbox");
  const figure = $("lb-figure");
  const image = $("lb-image");
  let current = 0;
  let opener = null;

  function fullImageUrl(artwork) {
    const full = artwork.image_path ? getArtworkImageUrl(artwork.image_path) : null;
    return isSafeImageUrl(full) ? full : getArtworkThumbUrl(artwork);
  }

  function paintLightbox(direction = 0) {
    const artwork = items[current].artwork;
    const url = fullImageUrl(artwork);

    figure.classList.remove("is-left", "is-right");
    void figure.offsetWidth; // restart the slide animation
    if (direction !== 0) figure.classList.add(direction > 0 ? "is-right" : "is-left");

    image.classList.remove("is-loaded");
    image.onload = () => image.classList.add("is-loaded");
    image.alt = artwork.alt_text || artwork.title;
    if (isSafeImageUrl(url)) image.src = url; else image.removeAttribute("src");
    if (image.complete && image.naturalWidth > 0) image.classList.add("is-loaded");

    $("lb-count").textContent = (current + 1) + " of " + items.length + (hasMore ? "+" : "");
    $("lb-tag").textContent = getCategoryLabel(artwork.category) || "Artwork";
    $("lb-title").textContent = artwork.title;
    const description = String(artwork.description || "").trim();
    $("lb-desc").textContent = description.length > 220 ? description.slice(0, 217).trimEnd() + "..." : description;
    $("lb-desc").hidden = !description;
    $("lb-price").textContent = formatPrice(artwork.price);

    const soldOut = artwork.stock !== undefined && artwork.stock <= 0;
    $("lb-stock").textContent = soldOut ? "Sold out. Ask about a commission for something similar." : (getStockLabel(artwork.stock, LOW_STOCK_THRESHOLD) || "");
    $("lb-stock").hidden = !$("lb-stock").textContent;
    $("lb-stock").classList.toggle("is-out", soldOut);

    $("lb-view").href = ROUTES.productDetail + "?id=" + encodeURIComponent(artwork.id);
    $("lb-view").textContent = soldOut ? "View details" : "View product";

    $("lb-prev").disabled = current === 0;
    $("lb-next").disabled = current === items.length - 1 && !hasMore;

    // Warm up the neighbours so arrows feel instant
    [current - 1, current + 1].forEach((index) => {
      if (items[index]) { const warm = new Image(); warm.src = fullImageUrl(items[index].artwork) || ""; }
    });
  }

  async function step(direction) {
    const target = current + direction;
    if (target < 0) return;
    if (target >= items.length) {
      if (!hasMore) return;
      await load(); // fetch the next batch, then continue
      if (target >= items.length) return;
    }
    current = target;
    paintLightbox(direction);
  }

  function openLightbox(index) {
    current = index;
    opener = document.activeElement;
    paintLightbox(0);
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
    document.body.classList.add("lb-open");
  }

  function closeLightbox() {
    if (dialog.open) dialog.close();
  }

  dialog.addEventListener("close", () => {
    document.body.classList.remove("lb-open");
    if (opener && document.contains(opener)) opener.focus();
  });
  $("lb-close").addEventListener("click", closeLightbox);
  $("lb-prev").addEventListener("click", () => step(-1));
  $("lb-next").addEventListener("click", () => step(1));
  // a click on the dark backdrop closes it
  dialog.addEventListener("click", (event) => { if (event.target === dialog) closeLightbox(); });
  dialog.addEventListener("keydown", (event) => {
    if (event.key === "ArrowLeft") { event.preventDefault(); step(-1); }
    else if (event.key === "ArrowRight") { event.preventDefault(); step(1); }
  });

  // Swipe on touch screens
  let startX = null;
  figure.addEventListener("pointerdown", (event) => { if (event.pointerType === "touch") startX = event.clientX; });
  figure.addEventListener("pointerup", (event) => {
    if (startX === null) return;
    const dx = event.clientX - startX;
    startX = null;
    if (Math.abs(dx) > 50) step(dx < 0 ? 1 : -1);
  });
  figure.addEventListener("pointercancel", () => { startX = null; });

  load();
}
