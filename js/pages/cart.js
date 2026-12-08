// ============================================================
// Cart page (buyers and artists): review items, change quantity, remove items
// Checkout is not built yet, so the checkout button is disabled.
// ============================================================
import { setupPage } from "../components/pageSetup.js";
import { isSafeImageUrl } from "../components/artworkCard.js";
import { getArtworkThumbUrl } from "../services/artworkService.js";
import { getCart, updateCartQuantity, removeCartItem } from "../services/cartService.js";
import { formatPrice } from "../utils/formatters.js";
import { validateQuantity } from "../utils/validators.js";
import { ROLES, ROUTES } from "../config/constants.js";

const list = document.getElementById("cart-list");
const status = document.getElementById("cart-status");
const errorMessage = document.getElementById("cart-error");
const summary = document.getElementById("summary");

// Returns a message when the item cannot be bought as it is now, otherwise "".
function getItemProblem(item) {
  if (!item.is_available) return "No longer available. Please remove it.";
  if (item.stock <= 0) return "Out of stock. Please remove it or check back later.";
  if (item.quantity > item.stock) return "Only " + item.stock + " available. Please lower the quantity.";
  return "";
}

// Build one cart row (textContent keeps artwork text safe from HTML injection).
function createCartItem(item) {
  const row = document.createElement("li");
  row.className = "cart-item";
  const problem = getItemProblem(item);

  const imageUrl = getArtworkThumbUrl(item);
  if (isSafeImageUrl(imageUrl)) {
    const image = document.createElement("img");
    image.src = imageUrl;
    image.alt = item.alt_text || item.title;
    image.loading = "lazy";
    image.className = "cart-item-image";
    row.appendChild(image);
  }

  const title = document.createElement("h2");
  if (item.is_available) {
    const link = document.createElement("a");
    link.href = ROUTES.productDetail + "?id=" + encodeURIComponent(item.artwork_id);
    link.textContent = item.title;
    title.appendChild(link);
  } else {
    title.textContent = item.title;
  }
  row.appendChild(title);

  const artist = document.createElement("p");
  artist.textContent = "by " + (item.artist_name || "Unknown artist");
  row.appendChild(artist);

  const price = document.createElement("p");
  price.textContent = "Price: " + formatPrice(item.price);
  row.appendChild(price);

  if (problem) {
    const warning = document.createElement("p");
    warning.className = "stock-note stock-note--out";
    warning.setAttribute("role", "alert");
    warning.textContent = problem;
    row.appendChild(warning);
  }

  // Quantity form (only for items that can still be bought)
  if (item.is_available && item.stock > 0) {
    const form = document.createElement("form");
    form.noValidate = true;

    const label = document.createElement("label");
    label.textContent = "Quantity of " + item.title + " ";
    const inputId = "qty-" + item.id;
    label.htmlFor = inputId;

    const input = document.createElement("input");
    input.type = "number";
    input.id = inputId;
    input.min = "1";
    input.max = String(Math.min(item.stock, 99));
    input.step = "1";
    input.value = String(item.quantity);

    const update = document.createElement("button");
    update.type = "submit";
    update.className = "btn btn-secondary";
    update.textContent = "Update quantity";

    const formError = document.createElement("p");
    formError.className = "field-error";
    formError.setAttribute("role", "alert");

    form.append(label, input, update, formError);
    form.addEventListener("submit", (event) => handleUpdate(event, item, input, formError, update));
    row.appendChild(form);
  } else {
    const quantity = document.createElement("p");
    quantity.textContent = "Quantity: " + item.quantity;
    row.appendChild(quantity);
  }

  if (!problem) {
    const lineTotal = document.createElement("p");
    lineTotal.textContent = "Subtotal: " + formatPrice(item.price * item.quantity);
    row.appendChild(lineTotal);
  }

  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "btn btn-secondary";
  remove.textContent = "Remove";
  remove.setAttribute("aria-label", "Remove " + item.title + " from cart");
  remove.addEventListener("click", () => handleRemove(item, remove));
  row.appendChild(remove);

  return row;
}

// Load the cart and draw it.
async function loadCart() {
  errorMessage.textContent = "";
  const { items, error } = await getCart();

  if (error) {
    status.textContent = "";
    errorMessage.textContent = error;
    return;
  }

  list.replaceChildren(...items.map(createCartItem));

  if (items.length === 0) {
    status.textContent = "Your cart is empty.";
    summary.hidden = true;
    return;
  }

  // Only items without problems count towards the total
  const buyable = items.filter((item) => !getItemProblem(item));
  const total = buyable.reduce((sum, item) => sum + item.price * item.quantity, 0);

  status.textContent = items.length + " item(s) in your cart.";
  document.getElementById("summary-count").textContent = buyable.length;
  document.getElementById("summary-total").textContent = formatPrice(total);

  const note = document.getElementById("summary-note");
  const hasProblems = buyable.length < items.length;
  note.textContent = hasProblems ? "Items with a warning are not included in the total." : "";
  note.hidden = !hasProblems;
  const checkoutLink = document.getElementById("checkout-link");
  checkoutLink.href = ROUTES.checkout;
  checkoutLink.hidden = !(hasProblems === false && buyable.length > 0);
  summary.hidden = false;
}

async function handleUpdate(event, item, input, formError, button) {
  event.preventDefault();
  formError.textContent = "";
  input.removeAttribute("aria-invalid");

  const value = input.value.trim();
  const problem = validateQuantity(value, item.stock);
  if (problem) {
    formError.textContent = problem;
    input.setAttribute("aria-invalid", "true");
    return;
  }

  button.disabled = true;
  const { error } = await updateCartQuantity(item.id, Number(value));

  if (error) {
    formError.textContent = error;
    button.disabled = false;
    return;
  }
  await loadCart();
}

async function handleRemove(item, button) {
  button.disabled = true;
  const { error } = await removeCartItem(item.id);

  if (error) {
    errorMessage.textContent = error;
    button.disabled = false;
    return;
  }
  await loadCart();
}

async function init() {
  // Admins do not shop: they are redirected to their own page
  const profile = await setupPage([ROLES.BUYER, ROLES.ARTIST]);
  if (!profile) return;

  document.getElementById("shop-link").href = ROUTES.shop;
  await loadCart();
}

init();
