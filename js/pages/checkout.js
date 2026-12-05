// ============================================================
// Checkout (buyers and artists): delivery details, payment method and order summary.
// The prices and totals shown here come from the database. When the order is placed, the database
// checks everything again (stock, prices, availability) and creates the orders in one safe step.
// ============================================================
import { setupPage } from "../components/pageSetup.js";
import { getCart } from "../services/cartService.js";
import { getShippingFees, placeOrder } from "../services/orderService.js";
import { getMyUserProfile } from "../services/userProfileService.js";
import { formatPrice } from "../utils/formatters.js";
import {
  validateRecipientName,
  validateContactNumber,
  validateAddressLine,
  validateCity,
  validateProvince,
  validatePostalCode,
  validatePaymentMethod,
  validateDeliveryNotes,
} from "../utils/validators.js";
import { ROLES, ROUTES } from "../config/constants.js";

const form = document.getElementById("checkout-form");
const status = document.getElementById("checkout-status");
const errorMessage = document.getElementById("checkout-error");
const formMessage = document.getElementById("form-message");
const placeButton = document.getElementById("place-button");

const field = (name, errorName = name) => ({ input: document.getElementById(name), error: document.getElementById(errorName + "-error") });
const fields = {
  recipientName: field("recipient-name"),
  contactPhone: field("contact-phone"),
  addressLine: field("address-line"),
  city: field("city"),
  province: field("province"),
  postalCode: field("postal-code"),
  deliveryNotes: field("delivery-notes"),
};
const paymentError = document.getElementById("payment-error");

// Returns a message when the item cannot be bought as it is now, otherwise "".
function getItemProblem(item) {
  if (!item.is_available) return "no longer available";
  if (item.stock <= 0) return "out of stock";
  if (item.quantity > item.stock) return "only " + item.stock + " available";
  return "";
}

function clearMessages() {
  formMessage.textContent = "";
  paymentError.textContent = "";
  Object.values(fields).forEach(({ input, error }) => {
    error.textContent = "";
    input.removeAttribute("aria-invalid");
  });
}

function showFieldError(item, message) {
  item.error.textContent = message;
  if (message) item.input.setAttribute("aria-invalid", "true");
}

// Draw the order summary grouped by artist. Returns the grand total.
function renderSummary(items, fees) {
  const groups = new Map();
  items.forEach((item) => {
    if (!groups.has(item.artist_id)) groups.set(item.artist_id, { name: item.artist_name, items: [] });
    groups.get(item.artist_id).items.push(item);
  });

  let grandTotal = 0;
  const container = document.getElementById("summary-groups");

  container.replaceChildren(
    ...Array.from(groups.entries()).map(([artistId, group]) => {
      const subtotal = group.items.reduce((sum, item) => sum + item.price * item.quantity, 0);
      const shipping = fees[artistId] || 0;
      grandTotal += subtotal + shipping;

      const section = document.createElement("section");
      section.className = "summary-group";

      const heading = document.createElement("h3");
      heading.textContent = "From " + (group.name || "the artist");
      section.appendChild(heading);

      const list = document.createElement("ul");
      group.items.forEach((item) => {
        const row = document.createElement("li");
        row.textContent = item.quantity + " x " + item.title + " (" + formatPrice(item.price * item.quantity) + ")";
        list.appendChild(row);
      });
      section.appendChild(list);

      const lines = document.createElement("dl");
      lines.className = "totals";
      [["Subtotal", formatPrice(subtotal)], ["Shipping", shipping > 0 ? formatPrice(shipping) : "Free"], ["Order total", formatPrice(subtotal + shipping)]].forEach(([label, value]) => {
        const term = document.createElement("dt");
        term.textContent = label;
        const detail = document.createElement("dd");
        detail.textContent = value;
        lines.append(term, detail);
      });
      section.appendChild(lines);
      return section;
    })
  );

  document.getElementById("grand-total").textContent = formatPrice(grandTotal);
}

async function handleSubmit(event) {
  event.preventDefault();
  clearMessages();

  const payment = form.querySelector('input[name="payment"]:checked');
  const values = {
    recipientName: fields.recipientName.input.value.trim(),
    contactPhone: fields.contactPhone.input.value.trim(),
    addressLine: fields.addressLine.input.value.trim(),
    city: fields.city.input.value.trim(),
    province: fields.province.input.value.trim(),
    postalCode: fields.postalCode.input.value.trim(),
    deliveryNotes: fields.deliveryNotes.input.value.trim(),
    paymentMethod: payment ? payment.value : "",
  };

  // 1. Validate before sending (the database checks everything again)
  const problems = {
    recipientName: validateRecipientName(values.recipientName),
    contactPhone: validateContactNumber(values.contactPhone),
    addressLine: validateAddressLine(values.addressLine),
    city: validateCity(values.city),
    province: validateProvince(values.province),
    postalCode: validatePostalCode(values.postalCode),
    deliveryNotes: validateDeliveryNotes(values.deliveryNotes),
  };
  const paymentProblem = validatePaymentMethod(values.paymentMethod);

  let hasProblem = false;
  Object.keys(problems).forEach((key) => {
    showFieldError(fields[key], problems[key]);
    if (problems[key]) hasProblem = true;
  });
  if (paymentProblem) {
    paymentError.textContent = paymentProblem;
    hasProblem = true;
  }
  if (hasProblem) return;

  // 2. Place the order (disable the button so it cannot be sent twice)
  placeButton.disabled = true;
  placeButton.textContent = "Placing order...";

  const { orderIds, error } = await placeOrder(values);

  if (error) {
    formMessage.textContent = error;
    placeButton.disabled = false;
    placeButton.textContent = "Place Order";
    return;
  }

  window.location.replace(ROUTES.orderConfirmation + "?ids=" + orderIds.map(encodeURIComponent).join(","));
}

async function init() {
  // Admins do not shop; visitors are sent to log in and then come back here
  const profile = await setupPage([ROLES.BUYER, ROLES.ARTIST], ROUTES.cart);
  if (!profile) return;

  document.getElementById("back-link").href = ROUTES.cart;

  const { items, error } = await getCart();
  if (error) {
    status.textContent = "";
    errorMessage.textContent = error;
    return;
  }

  if (items.length === 0) {
    status.textContent = "";
    errorMessage.textContent = "Your cart is empty. Add an artwork before checking out.";
    return;
  }

  // Items that cannot be bought right now block checkout until they are fixed in the cart
  const problems = items.filter((item) => getItemProblem(item));
  if (problems.length > 0) {
    status.textContent = "";
    errorMessage.textContent =
      "Please fix your cart before checking out: " +
      problems.map((item) => '"' + item.title + '" is ' + getItemProblem(item)).join("; ") + ".";
    return;
  }

  const artistIds = [...new Set(items.map((item) => item.artist_id))];
  const { fees, error: feeError } = await getShippingFees(artistIds);
  if (feeError) {
    status.textContent = "";
    errorMessage.textContent = feeError;
    return;
  }

  // Start with what we already know about the person (they can change it)
  fields.recipientName.input.value = profile.full_name || "";
  const { details } = await getMyUserProfile();
  if (details && details.phone) fields.contactPhone.input.value = details.phone;

  renderSummary(items, fees);
  status.textContent = "";
  form.hidden = false;
  form.addEventListener("submit", handleSubmit);
}

init();
