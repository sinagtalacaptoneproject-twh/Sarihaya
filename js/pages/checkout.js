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
import { isSafeImageUrl } from "../components/artworkCard.js";
import { getArtworkImageUrl } from "../services/artworkService.js";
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

// Draw the order summary: the items (grouped by artist when there is more than one) and the totals.
function renderSummary(items, fees) {
  const groups = new Map();
  items.forEach((item) => {
    if (!groups.has(item.artist_id)) groups.set(item.artist_id, { name: item.artist_name, items: [] });
    groups.get(item.artist_id).items.push(item);
  });

  let subtotal = 0;
  let shipping = 0;
  let pieces = 0;
  const showArtistNames = groups.size > 1;
  const container = document.getElementById("summary-groups");

  container.replaceChildren(
    ...Array.from(groups.entries()).map(([artistId, group]) => {
      shipping += fees[artistId] || 0;

      const section = document.createElement("section");
      section.className = "co-group";

      if (showArtistNames) {
        const heading = document.createElement("h3");
        heading.textContent = "From " + (group.name || "the artist");
        section.appendChild(heading);
      }

      const list = document.createElement("ul");
      group.items.forEach((item) => {
        subtotal += item.price * item.quantity;
        pieces += item.quantity;

        const row = document.createElement("li");
        row.className = "co-item";

        const thumb = document.createElement("span");
        thumb.className = "co-item-thumb";
        const url = getArtworkImageUrl(item.image_path);
        if (isSafeImageUrl(url)) {
          const image = document.createElement("img");
          image.src = url;
          image.alt = "";
          image.loading = "lazy";
          thumb.appendChild(image);
        }

        const info = document.createElement("span");
        info.className = "co-item-info";
        const name = document.createElement("strong");
        name.textContent = item.title;
        const qty = document.createElement("span");
        qty.textContent = "Qty " + item.quantity;
        info.append(name, qty);

        const price = document.createElement("span");
        price.className = "co-item-price";
        price.textContent = formatPrice(item.price * item.quantity);

        row.append(thumb, info, price);
        list.appendChild(row);
      });
      section.appendChild(list);
      return section;
    })
  );

  document.getElementById("summary-count").textContent = "(" + pieces + (pieces === 1 ? " item" : " items") + ")";
  document.getElementById("summary-subtotal").textContent = formatPrice(subtotal);
  document.getElementById("summary-shipping").textContent = shipping > 0 ? formatPrice(shipping) : "Free";
  document.getElementById("grand-total").textContent = formatPrice(subtotal + shipping);

  const note = document.getElementById("summary-note");
  if (groups.size > 1) {
    note.textContent = "Your order is split into " + groups.size + " parcels, one per artist, and shipping is charged for each.";
    note.hidden = false;
  }
}

// Move the cursor to the first thing that needs fixing so the person does not have to hunt for it.
function focusFirstProblem() {
  const first = form.querySelector('[aria-invalid="true"]') || (paymentError.textContent ? form.querySelector('input[name="payment"]') : null);
  if (!first) return;
  first.focus({ preventScroll: true });
  first.scrollIntoView({ block: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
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
  if (hasProblem) {
    focusFirstProblem();
    return;
  }

  // 2. Place the order (disable the button so it cannot be sent twice)
  placeButton.disabled = true;
  placeButton.textContent = "Placing order...";
  placeButton.classList.add("is-busy");

  const { orderIds, error } = await placeOrder(values);

  if (error) {
    formMessage.textContent = error;
    placeButton.disabled = false;
    placeButton.classList.remove("is-busy");
    placeButton.textContent = "Place order";
    return;
  }

  window.location.replace(ROUTES.orderConfirmation + "?ids=" + orderIds.map(encodeURIComponent).join(","));
}

async function init() {
  // Admins do not shop; visitors are sent to log in and then come back here
  const profile = await setupPage([ROLES.BUYER, ROLES.ARTIST], ROUTES.cart);
  if (!profile) return;

  document.getElementById("back-link").href = ROUTES.cart;
  document.getElementById("back-link-2").href = ROUTES.cart;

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

  Object.values(fields).forEach(({ input, error }) => {
    input.addEventListener("input", () => {
      error.textContent = "";
      input.removeAttribute("aria-invalid");
    });
  });
  form.querySelectorAll('input[name="payment"]').forEach((radio) => {
    radio.addEventListener("change", () => { paymentError.textContent = ""; });
  });

  renderSummary(items, fees);
  status.textContent = "";
  form.hidden = false;
  form.addEventListener("submit", handleSubmit);
}

init();
