// ============================================================
// Cart page (buyers and artists): review items, change quantity with +/-, remove items,
// see the order summary (subtotal, shipping, total) and add more from "Complete the set".
// ============================================================
import { setupPage } from "../components/pageSetup.js";
import { isSafeImageUrl } from "../components/artworkCard.js";
import { createDiscoverCard } from "../components/discoverCard.js";
import { createQuickAdd } from "../components/quickAdd.js";
import { getArtworkThumbUrl, getPublishedArtworks } from "../services/artworkService.js";
import { getCart, updateCartQuantity, removeCartItem } from "../services/cartService.js";
import { getShippingFees } from "../services/orderService.js";
import { formatPrice } from "../utils/formatters.js";
import { ROLES, ROUTES } from "../config/constants.js";

const MAX_QUANTITY = 99;
const RECOMMENDATIONS = 4;

const list = document.getElementById("cart-list");
const status = document.getElementById("cart-status");
const errorMessage = document.getElementById("cart-error");
const summary = document.getElementById("summary");
const emptyState = document.getElementById("cart-empty");
const completeSet = document.getElementById("complete-set");
const recommendList = document.getElementById("recommend-list");

let profile = null;
let loadToken = 0; // ignores an older load that finishes after a newer one

// Returns a message when the item cannot be bought as it is now, otherwise "".
function getItemProblem(item) {
  if (!item.is_available) return "No longer available. Please remove it.";
  if (item.stock <= 0) return "Out of stock. Please remove it or check back later.";
  if (item.quantity > item.stock) return "Only " + item.stock + " available. Please lower the quantity.";
  return "";
}

function el(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

// "- 2 +" quantity control. Each click saves the new quantity.
function createStepper(item, errorLine) {
  const max = Math.min(item.stock, MAX_QUANTITY);
  const wrap = el("div", "stepper");
  wrap.setAttribute("role", "group");
  wrap.setAttribute("aria-label", "Quantity of " + item.title);

  const minus = el("button", "", "−");
  minus.type = "button";
  minus.setAttribute("aria-label", "Decrease quantity of " + item.title);
  minus.disabled = item.quantity <= 1;

  const value = el("output", "", String(item.quantity));
  value.setAttribute("aria-live", "polite");

  const plus = el("button", "", "+");
  plus.type = "button";
  plus.setAttribute("aria-label", "Increase quantity of " + item.title);
  plus.disabled = item.quantity >= max;

  const change = async (next) => {
    errorLine.textContent = "";
    minus.disabled = true;
    plus.disabled = true;
    const { error } = await updateCartQuantity(item.id, next);
    if (error) {
      errorLine.textContent = error;
      minus.disabled = item.quantity <= 1;
      plus.disabled = item.quantity >= max;
    }
    // On success the "cart-changed" event reloads the cart
  };
  minus.addEventListener("click", () => change(item.quantity - 1));
  plus.addEventListener("click", () => change(item.quantity + 1));

  wrap.append(minus, value, plus);
  return wrap;
}

// Build one cart card (textContent keeps artwork text safe from HTML injection).
function createCartItem(item) {
  const row = el("li", "cart-item");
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
    image.className = "cart-item-image";
    row.appendChild(image);
  } else {
    row.appendChild(el("span", "cart-item-noimage"));
  }

  const info = el("div", "cart-item-info");
  const title = el("h2");
  if (item.is_available) {
    const link = el("a", "", item.title);
    link.href = ROUTES.productDetail + "?id=" + encodeURIComponent(item.artwork_id);
    title.appendChild(link);
  } else {
    title.textContent = item.title;
  }
  info.appendChild(title);
  info.appendChild(el("p", "", "Made by " + (item.artist_name || "Unknown artist")));

  const unit = el("p", "cart-unit", formatPrice(item.price) + " ");
  unit.appendChild(el("small", "", "per piece"));
  info.appendChild(unit);
  row.appendChild(info);

  // Line total (only for items that can be bought)
  const total = el("div", "cart-item-total");
  if (!problem) {
    total.appendChild(el("span", "", "Line total"));
    total.appendChild(el("strong", "", formatPrice(item.price * item.quantity)));
  }
  row.appendChild(total);

  const actions = el("div", "cart-item-actions");
  const errorLine = el("p", "field-error");
  errorLine.setAttribute("role", "alert");

  if (item.is_available && item.stock > 0) {
    actions.appendChild(createStepper(item, errorLine));
  } else {
    actions.appendChild(el("span", "", "Quantity: " + item.quantity));
  }

  const remove = el("button", "cart-remove", "Remove");
  remove.type = "button";
  remove.setAttribute("aria-label", "Remove " + item.title + " from cart");
  remove.addEventListener("click", () => handleRemove(item, remove));
  actions.append(remove, errorLine);
  row.appendChild(actions);

  if (problem) {
    const warning = el("p", "stock-note stock-note--out", problem);
    warning.setAttribute("role", "alert");
    row.appendChild(warning);
  }
  return row;
}

// Sum the shipping fee of each artist in the cart (one parcel per artist).
async function getShippingTotal(buyable) {
  const artistIds = [...new Set(buyable.map((item) => item.artist_id).filter(Boolean))];
  const { fees, error } = await getShippingFees(artistIds);
  if (error) return { shipping: null, parcels: artistIds.length };
  return { shipping: artistIds.reduce((sum, id) => sum + (fees[id] || 0), 0), parcels: artistIds.length };
}

// "Complete the set": popular artworks from the same artists first, never ones already in the cart.
async function loadRecommendations(items) {
  const inCart = new Set(items.map((item) => item.artwork_id));
  const artistIds = new Set(items.map((item) => item.artist_id));
  const { artworks, error } = await getPublishedArtworks({ inStockOnly: true, sort: "best-selling", limit: 16 });
  if (error) return;

  const picks = artworks
    .filter((artwork) => !inCart.has(artwork.id))
    .sort((a, b) => Number(artistIds.has(b.artist_id)) - Number(artistIds.has(a.artist_id)))
    .slice(0, RECOMMENDATIONS);

  recommendList.replaceChildren(...picks.map(createDiscoverCard({
    onAddToCart: createQuickAdd(profile),
    onSavedChange: () => { },
  })));
  completeSet.hidden = picks.length === 0;
}

// Load the cart and draw it.
async function loadCart() {
  const token = ++loadToken;
  errorMessage.textContent = "";
  const { items, error } = await getCart();
  if (token !== loadToken) return;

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

  if (items.length === 0) {
    status.textContent = "";
    summary.hidden = true;
    emptyState.hidden = false;
    loadRecommendations(items);
    return;
  }
  emptyState.hidden = true;

  // Only items without problems count towards the total
  const buyable = items.filter((item) => !getItemProblem(item));
  const subtotal = buyable.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const { shipping, parcels } = await getShippingTotal(buyable);
  if (token !== loadToken) return;

  status.textContent = items.length + " item(s) in your cart.";
  document.getElementById("summary-count").textContent = buyable.reduce((sum, item) => sum + item.quantity, 0);
  document.getElementById("summary-subtotal").textContent = formatPrice(subtotal);
  document.getElementById("summary-shipping").textContent =
    shipping === null ? "At checkout" : shipping > 0 ? formatPrice(shipping) : "Free";
  document.getElementById("summary-total").textContent = formatPrice(subtotal + (shipping || 0));

  const hasProblems = buyable.length < items.length;
  const note = document.getElementById("summary-note");
  let text = "";
  if (hasProblems) text = "Items with a warning are not included in the total.";
  else if (parcels > 1) text = "Your order is split into " + parcels + " parcels, one per artist, and shipping is charged for each.";
  note.textContent = text;
  note.hidden = text === "";

  const checkoutLink = document.getElementById("checkout-link");
  checkoutLink.href = ROUTES.checkout;
  checkoutLink.hidden = hasProblems || buyable.length === 0;
  summary.hidden = false;

  loadRecommendations(items);
}

async function handleRemove(item, button) {
  button.disabled = true;
  const { error } = await removeCartItem(item.id);
  if (error) {
    errorMessage.textContent = error;
    button.disabled = false;
  }
  // On success the "cart-changed" event reloads the cart
}

async function init() {
  // Admins do not shop: they are redirected to their own page
  profile = await setupPage([ROLES.BUYER, ROLES.ARTIST]);
  if (!profile) return;

  document.getElementById("shop-link").href = ROUTES.shop;
  document.getElementById("empty-shop-link").href = ROUTES.shop;
  document.getElementById("browse-all").href = ROUTES.shop;

  // Changing quantity, removing, or adding from "Complete the set" all send this event
  window.addEventListener("cart-changed", loadCart);
  await loadCart();
}

init();
