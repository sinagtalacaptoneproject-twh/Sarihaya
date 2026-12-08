// ============================================================
// Cart page (buyers and artists): review items, change quantity, remove items, then check out.
// Quantity changes are saved as soon as the person presses − / + (or types a number and leaves the box).
// "Complete the set" suggests more pieces, first from the artists already in the cart.
// ============================================================
import { setupPage } from "../components/pageSetup.js";
import { isSafeImageUrl } from "../components/artworkCard.js";
import { createDiscoverCard } from "../components/discoverCard.js";
import { createQuickAdd } from "../components/quickAdd.js";
import { showToast } from "../components/toast.js";
import { getArtworkThumbUrl, getPublishedArtworks } from "../services/artworkService.js";
import { getCart, addToCart, updateCartQuantity, removeCartItem } from "../services/cartService.js";
import { getShippingFees } from "../services/orderService.js";
import { formatPrice } from "../utils/formatters.js";
import { validateQuantity } from "../utils/validators.js";
import { ROLES, ROUTES } from "../config/constants.js";

const $ = (id) => document.getElementById(id);
const SAVE_DELAY_MS = 350;   // wait a moment after the last − / + press before saving
const SUGGESTIONS = 4;

let profile = null;
let items = [];
let fees = {};               // { artistId: shipping fee }
let feesFailed = false;
let candidates = null;       // suggestion pool, loaded once
let selfChanges = 0;         // how many of OUR OWN cart changes are running (so we ignore their "cart-changed")

// ---------- Small helpers ----------

function el(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined && text !== null) element.textContent = text;
  return element;
}

// Returns a message when the item cannot be bought as it is now, otherwise "".
function getItemProblem(item) {
  if (!item.is_available) return "No longer available. Please remove it.";
  if (item.stock <= 0) return "Out of stock. Please remove it or check back later.";
  if (item.quantity > item.stock) return "Only " + item.stock + " available. Please lower the quantity.";
  return "";
}

async function ownChange(work) {
  selfChanges += 1;
  try { return await work(); } finally { selfChanges -= 1; }
}

// ---------- Summary ----------

function updateSummary() {
  const buyable = items.filter((item) => !getItemProblem(item));
  const pieces = buyable.reduce((sum, item) => sum + item.quantity, 0);
  const subtotal = buyable.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const artistIds = Array.from(new Set(buyable.map((item) => item.artist_id)));
  const shipping = artistIds.reduce((sum, id) => sum + (fees[id] || 0), 0);

  $("summary-count").textContent = "(" + pieces + (pieces === 1 ? " item" : " items") + ")";
  $("summary-subtotal").textContent = formatPrice(subtotal);
  $("summary-shipping").textContent = feesFailed ? "At checkout" : shipping > 0 ? formatPrice(shipping) : "Free";
  $("summary-total").textContent = formatPrice(subtotal + (feesFailed ? 0 : shipping));

  const hasProblems = buyable.length < items.length;
  const notes = [];
  if (hasProblems) notes.push("Items with a warning are not included in the total. Remove them or fix them to continue.");
  else if (artistIds.length > 1) notes.push("Your pieces come from " + artistIds.length + " artists, so shipping is charged for each parcel.");
  const note = $("summary-note");
  note.textContent = notes.join(" ");
  note.hidden = notes.length === 0;

  // Checkout needs at least one buyable item and nothing with a warning
  const link = $("checkout-link");
  const blocked = hasProblems || buyable.length === 0;
  link.href = blocked ? "#" : ROUTES.checkout;
  link.classList.toggle("is-disabled", blocked);
  if (blocked) link.setAttribute("aria-disabled", "true");
  else link.removeAttribute("aria-disabled");
}

function updateLayout() {
  const empty = items.length === 0;
  $("cart-layout").hidden = empty;
  $("cart-empty").hidden = !empty;
  $("cart-status").textContent = "";
  $("more-heading").textContent = empty ? "Popular right now" : "Complete the set";
  if (!empty) updateSummary();
}

// ---------- One cart row ----------

function createRow(item) {
  const row = el("li", "cart-item");
  row.dataset.id = item.id;
  const problem = getItemProblem(item);

  // Picture
  const thumb = el("a", "cart-thumb");
  thumb.href = item.is_available ? ROUTES.productDetail + "?id=" + encodeURIComponent(item.artwork_id) : "#";
  thumb.tabIndex = -1;
  thumb.setAttribute("aria-hidden", "true");
  const imageUrl = getArtworkThumbUrl(item);
  if (isSafeImageUrl(imageUrl)) {
    const image = document.createElement("img");
    image.src = imageUrl;
    image.alt = "";
    image.loading = "lazy";
    thumb.appendChild(image);
  }

  // Text
  const info = el("div", "cart-info");
  const title = el("h2", "cart-title");
  if (item.is_available) {
    const link = el("a", "", item.title);
    link.href = ROUTES.productDetail + "?id=" + encodeURIComponent(item.artwork_id);
    title.appendChild(link);
  } else {
    title.textContent = item.title;
  }
  const by = el("p", "cart-by", "Made by " + (item.artist_name || "Unknown artist"));
  const price = el("p", "cart-price");
  price.append(el("strong", "", formatPrice(item.price)), el("span", "", " per piece"));
  info.append(title, by, price);

  if (problem) {
    const warning = el("p", "cart-warning", problem);
    warning.setAttribute("role", "alert");
    info.appendChild(warning);
  }

  // Quantity stepper + remove
  const controls = el("div", "cart-controls");
  const lineAmount = el("strong", "cart-line-amount", formatPrice(item.price * item.quantity));

  if (item.is_available && item.stock > 0) {
    const max = Math.min(item.stock, 99);
    const stepper = el("div", "cart-stepper");
    stepper.setAttribute("role", "group");
    stepper.setAttribute("aria-label", "Quantity of " + item.title);

    const minus = el("button", "", "−");
    minus.type = "button";
    minus.setAttribute("aria-label", "One less " + item.title);
    const input = document.createElement("input");
    input.type = "number";
    input.min = "1";
    input.max = String(max);
    input.step = "1";
    input.inputMode = "numeric";
    input.value = String(item.quantity);
    input.setAttribute("aria-label", "Quantity");
    const plus = el("button", "", "+");
    plus.type = "button";
    plus.setAttribute("aria-label", "One more " + item.title);
    stepper.append(minus, input, plus);

    const error = el("p", "field-error cart-qty-error");
    error.setAttribute("role", "alert");

    let timer = null;
    const paintButtons = () => {
      minus.disabled = item.quantity <= 1;
      plus.disabled = item.quantity >= max;
    };
    paintButtons();

    // Save the number in the box (after a short pause so quick presses become one save)
    const save = (wanted) => {
      error.textContent = "";
      input.removeAttribute("aria-invalid");
      const problemText = validateQuantity(String(wanted), item.stock);
      if (problemText) {
        error.textContent = problemText;
        input.setAttribute("aria-invalid", "true");
        input.value = String(item.quantity);
        return;
      }
      const previous = item.quantity;
      item.quantity = Number(wanted);
      input.value = String(item.quantity);
      lineAmount.textContent = formatPrice(item.price * item.quantity);
      lineAmount.classList.remove("is-bump"); void lineAmount.offsetWidth; lineAmount.classList.add("is-bump");
      paintButtons();
      updateSummary();

      window.clearTimeout(timer);
      timer = window.setTimeout(async () => {
        const { error: saveError } = await ownChange(() => updateCartQuantity(item.id, item.quantity));
        if (saveError) {
          item.quantity = previous;
          input.value = String(previous);
          lineAmount.textContent = formatPrice(item.price * item.quantity);
          error.textContent = saveError;
          paintButtons();
          updateSummary();
        }
      }, SAVE_DELAY_MS);
    };

    minus.addEventListener("click", () => save(item.quantity - 1));
    plus.addEventListener("click", () => save(item.quantity + 1));
    input.addEventListener("change", () => save(input.value.trim()));
    input.addEventListener("keydown", (event) => { if (event.key === "Enter") { event.preventDefault(); input.blur(); } });
    controls.append(stepper);
    info.appendChild(error);
  } else {
    controls.appendChild(el("p", "cart-qty-fixed", "Quantity: " + item.quantity));
  }

  const remove = el("button", "cart-pill cart-remove", "Remove");
  remove.type = "button";
  remove.setAttribute("aria-label", "Remove " + item.title + " from cart");
  remove.addEventListener("click", () => handleRemove(item, row, remove));
  controls.appendChild(remove);
  info.appendChild(controls);

  // Line total
  const line = el("div", "cart-line");
  line.appendChild(el("span", "cart-line-label", problem ? "Not included" : "Line Total"));
  if (!problem) line.appendChild(lineAmount);

  row.append(thumb, info, line);
  return row;
}

// ---------- Remove (with undo) ----------

async function handleRemove(item, row, button) {
  button.disabled = true;
  $("cart-error").textContent = "";
  const { error } = await ownChange(() => removeCartItem(item.id));
  if (error) {
    button.disabled = false;
    $("cart-error").textContent = error;
    return;
  }

  items = items.filter((entry) => entry.id !== item.id);
  row.classList.add("is-leaving");
  window.setTimeout(() => {
    row.remove();
    updateLayout();
    renderSuggestions();
  }, window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 280);

  showToast(item.title + " was removed.", {
    actionText: "Undo",
    onAction: async () => {
      const { error: undoError } = await addToCart({ artworkId: item.artwork_id, quantity: item.quantity, stock: item.stock });
      if (undoError) showToast(undoError);
    },
  });
}

// ---------- Suggestions ----------

async function loadCandidates() {
  const pool = [];
  const seen = new Set();
  const add = (list) => (list || []).forEach((artwork) => { if (!seen.has(artwork.id)) { seen.add(artwork.id); pool.push(artwork); } });

  // Pieces from the artists already in the cart come first
  const artistIds = Array.from(new Set(items.map((item) => item.artist_id))).slice(0, 3);
  const byArtist = await Promise.all(artistIds.map((artistId) => getPublishedArtworks({ artistId, limit: 6, sort: "best-selling" })));
  const lists = byArtist.map((result) => result.artworks || []);
  for (let i = 0; i < 6; i += 1) lists.forEach((list) => { if (list[i]) add([list[i]]); }); // take turns between artists

  const popular = await getPublishedArtworks({ limit: 12, sort: "best-selling" });
  add(popular.artworks);
  return pool;
}

function renderSuggestions() {
  const inCart = new Set(items.map((item) => item.artwork_id));
  const picks = (candidates || []).filter((artwork) => !inCart.has(artwork.id) && artwork.stock > 0).slice(0, SUGGESTIONS);
  $("more-section").hidden = picks.length === 0;
  if (picks.length === 0) return;

  const render = createDiscoverCard({
    onAddToCart: createQuickAdd(profile),
    onSavedChange: (artwork, saved) => showToast(saved ? "Saved " + artwork.title + "." : "Removed " + artwork.title + " from saved."),
  });
  $("more-grid").replaceChildren(...picks.map(render));
}

// ---------- Loading ----------

async function loadCart() {
  $("cart-error").textContent = "";
  const result = await getCart();
  if (result.error) {
    $("cart-status").textContent = "";
    $("cart-error").textContent = result.error;
    return;
  }
  items = result.items;

  // Shipping per artist (same numbers checkout will use)
  const artistIds = Array.from(new Set(items.map((item) => item.artist_id)));
  const shipping = await getShippingFees(artistIds);
  fees = shipping.fees;
  feesFailed = Boolean(shipping.error);

  $("cart-list").replaceChildren(...items.map(createRow));
  updateLayout();

  if (candidates === null) candidates = await loadCandidates();
  renderSuggestions();
}

async function init() {
  // Admins do not shop: they are redirected to their own page
  profile = await setupPage([ROLES.BUYER, ROLES.ARTIST]);
  if (!profile) return;

  $("shop-link").href = ROUTES.shop;
  $("empty-shop-link").href = ROUTES.shop;
  $("browse-all").href = ROUTES.shop;

  // A disabled checkout button should not navigate anywhere
  $("checkout-link").addEventListener("click", (event) => {
    if ($("checkout-link").getAttribute("aria-disabled") === "true") {
      event.preventDefault();
      const firstProblem = document.querySelector(".cart-warning");
      if (firstProblem) firstProblem.scrollIntoView({ block: "center", behavior: "smooth" });
    }
  });

  // Something else changed the cart (for example "Add to cart" on a suggestion): show the new cart
  window.addEventListener("cart-changed", () => { if (selfChanges === 0) loadCart(); });

  await loadCart();
}

init();
