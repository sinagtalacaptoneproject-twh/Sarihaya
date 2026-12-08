// ============================================================
// Track an order: order-detail.html?id=<order id>[&tab=way|received|review][&item=<order item id>]
// Three views of the same order, like the design:
//   On the way : where the order is, the progress steps and the items
//   Received   : the order arrived
//   Review     : rate the pieces you received
// Cancelling and "I received my order" are done here too.
// ============================================================
import { setupPage } from "../components/pageSetup.js";
import { isSafeImageUrl } from "../components/artworkCard.js";
import { showToast } from "../components/toast.js";
import { starsText } from "../components/rating.js";
import { getMyReviewsForItems, createReview, updateMyReview, deleteMyReview } from "../services/reviewService.js";
import { getOrderById, getOrderItems, cancelMyOrder, confirmOrderReceived } from "../services/orderService.js";
import { getArtworkThumbUrl } from "../services/artworkService.js";
import { formatPrice, formatDateTime } from "../utils/formatters.js";
import { isValidUuid, validateCancelReason, validateRating, validateReviewBody } from "../utils/validators.js";
import { ORDER_STEPS, PAYMENT_METHOD_LABELS, ROLES, ROUTES } from "../config/constants.js";

const $ = (id) => document.getElementById(id);
const reduceMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const TABS = [
  { value: "way", label: "On the way" },
  { value: "received", label: "Received" },
  { value: "review", label: "Review" },
];
const STEP_TIMES = { placed: "placed_at", confirmed: "confirmed_at", preparing: "preparing_at", shipped: "shipped_at", delivered: "delivered_at" };

let order = null;
let items = [];
let reviewsByItem = {};
let profile = null;
let isBuyer = false;
let tab = "way";
let selectedItemId = null; // the item shown in the review form

// ---------- Small helpers ----------

function el(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined && text !== null) element.textContent = text;
  return element;
}

function svg(markup, className) {
  const wrap = el("span", className);
  wrap.setAttribute("aria-hidden", "true");
  wrap.innerHTML = markup; // fixed drawings written in this file, never text from the database
  return wrap;
}

const ICON_TRUCK = '<svg viewBox="0 0 96 96" width="72" height="72"><rect x="8" y="30" width="48" height="36" rx="4" fill="#e8b04a"/><path d="M56 40h18l12 14v12H56z" fill="#f5cf7a"/><path d="M62 46h9l7 8H62z" fill="#fff3d0"/><circle cx="28" cy="70" r="9" fill="#2a1810"/><circle cx="28" cy="70" r="3.5" fill="#f5cf7a"/><circle cx="72" cy="70" r="9" fill="#2a1810"/><circle cx="72" cy="70" r="3.5" fill="#f5cf7a"/><path d="M16 38h32M16 46h20" stroke="#b9801f" stroke-width="3" stroke-linecap="round"/></svg>';
const ICON_BOX = '<svg viewBox="0 0 96 96" width="72" height="72"><path d="M48 12 84 28v40L48 84 12 68V28z" fill="#e8b04a"/><path d="M48 12 84 28 48 44 12 28z" fill="#f5cf7a"/><path d="M48 44v40" stroke="#b9801f" stroke-width="3"/><path d="M30 19l36 16v11L30 30z" fill="#fff3d0" opacity=".9"/></svg>';
const ICON_CLOCK = '<svg viewBox="0 0 96 96" width="72" height="72"><circle cx="48" cy="48" r="34" fill="#f5cf7a" stroke="#e8b04a" stroke-width="6"/><path d="M48 28v22l15 9" stroke="#2a1810" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const ICON_BRUSH = '<svg viewBox="0 0 96 96" width="72" height="72"><rect x="14" y="52" width="48" height="26" rx="5" fill="#e8b04a"/><path d="M14 58h48" stroke="#b9801f" stroke-width="3"/><path d="M52 50 80 16l6 5-28 36z" fill="#f5cf7a" stroke="#b9801f" stroke-width="3" stroke-linejoin="round"/><circle cx="30" cy="66" r="4" fill="#fff3d0"/></svg>';
const ICON_X = '<svg viewBox="0 0 96 96" width="72" height="72"><circle cx="48" cy="48" r="34" fill="#fde2e2" stroke="#e5484d" stroke-width="6"/><path d="M36 36l24 24M60 36 36 60" stroke="#b42318" stroke-width="6" stroke-linecap="round"/></svg>';

// Thumbnail for an order item (keeps the gold frame even when there is no picture)
function createThumb(item) {
  const thumb = el("span", "ot-thumb");
  const url = getArtworkThumbUrl(item);
  if (isSafeImageUrl(url)) {
    const image = document.createElement("img");
    image.src = url;
    image.alt = "";
    image.loading = "lazy";
    thumb.appendChild(image);
  }
  return thumb;
}

function scrollToPanel() {
  const panel = $("ot-panel");
  const top = panel.getBoundingClientRect().top;
  if (top < 0) window.scrollTo({ top: window.scrollY + top - 80, behavior: reduceMotion() ? "auto" : "smooth" });
}

// ---------- Tabs ----------

function defaultTab() {
  return order.status === "delivered" && isBuyer ? "received" : "way";
}

function paintTabs() {
  const wrap = $("ot-tabs");
  wrap.hidden = !isBuyer;
  wrap.replaceChildren(
    ...TABS.map((entry) => {
      const button = el("button", "ot-tab" + (entry.value === tab ? " is-active" : ""), entry.label);
      button.type = "button";
      button.id = "ot-tab-" + entry.value;
      button.setAttribute("role", "tab");
      button.setAttribute("aria-selected", String(entry.value === tab));
      button.setAttribute("aria-controls", "ot-panel");
      button.tabIndex = entry.value === tab ? 0 : -1;
      button.addEventListener("click", () => selectTab(entry.value, true));
      button.addEventListener("keydown", (event) => {
        const index = TABS.findIndex((item) => item.value === tab);
        const next = event.key === "ArrowRight" ? index + 1 : event.key === "ArrowLeft" ? index - 1 : null;
        if (next === null) return;
        event.preventDefault();
        selectTab(TABS[(next + TABS.length) % TABS.length].value, true);
        $("ot-tab-" + tab).focus();
      });
      return button;
    })
  );
}

function selectTab(value, scroll) {
  tab = value;
  const url = new URL(window.location.href);
  url.searchParams.set("tab", value);
  if (value !== "review") url.searchParams.delete("item");
  window.history.replaceState(null, "", url.pathname + url.search);
  paintTabs();
  renderPanel();
  if (scroll) scrollToPanel();
}

// ---------- Pieces shared by the views ----------

// Big card at the top left: a picture and one friendly sentence about where the order is.
function createStatusCard() {
  const card = el("section", "ot-status-card");
  let icon = ICON_CLOCK;
  let title = "Waiting for the artist";
  let text = "Your order was sent to the artist. They will confirm it soon.";

  if (order.status === "confirmed") { icon = ICON_BRUSH; title = "Your order is confirmed!"; text = "The artist accepted your order and will start preparing it."; }
  if (order.status === "preparing") { icon = ICON_BRUSH; title = "Your order is being made"; text = "The artist is getting your handmade pieces ready to ship."; }
  if (order.status === "shipped") { icon = ICON_TRUCK; title = "Your order is on its way!"; text = "Your handcrafted pieces are getting closer! Tap “I received my order” when they arrive."; }
  if (order.status === "delivered") { icon = ICON_BOX; title = "Delivered"; text = "Your order has arrived. We hope you love it!"; }
  if (order.status === "cancelled") { icon = ICON_X; title = "Order cancelled"; text = "This order will not be delivered."; }

  const words = el("div", "ot-status-text");
  words.append(el("h2", "", title), el("p", "", text));
  card.append(svg(icon, "ot-status-icon"), words);
  return card;
}

function createReceivedCard() {
  const card = el("section", "ot-status-card ot-status-card--done");
  const words = el("div", "ot-status-text");
  const received = order.status === "delivered";
  words.append(
    el("h2", "", received ? "Order received" : "Not received yet"),
    el("p", "", received ? "A little piece of creativity has found its home." : "Once your order arrives, confirm it here and it will move to this step.")
  );
  card.append(svg(received ? ICON_BOX : ICON_TRUCK, "ot-status-icon"), words);
  return card;
}

// "Order progress": five steps with check circles
function createTimeline() {
  const section = el("section", "ot-progress");
  const heading = el("h2", "ot-section-title", "Order progress");
  section.appendChild(heading);

  const cancelled = order.status === "cancelled";
  const firstOpen = ORDER_STEPS.findIndex((step) => !order[STEP_TIMES[step.value]]);
  const list = el("ol", "ot-steps");

  ORDER_STEPS.forEach((step, index) => {
    const time = order[STEP_TIMES[step.value]];
    const done = Boolean(time);
    const current = !cancelled && !done && index === firstOpen;

    const item = el("li", "ot-step" + (done ? " is-done" : "") + (current ? " is-current" : ""));
    if (current) item.setAttribute("aria-current", "step");

    const mark = el("span", "ot-check");
    mark.setAttribute("aria-hidden", "true");
    if (done) mark.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="5 12.5 10 17.5 19 7.5"/></svg>';

    const words = el("div", "ot-step-text");
    const label = el("p", "ot-step-label", (index + 1) + ". " + step.label);
    const note = el("p", "ot-step-help", done ? step.help + " · " + formatDateTime(time) : step.help);
    const hidden = el("span", "visually-hidden", done ? " (done)" : current ? " (up next)" : "");
    label.appendChild(hidden);
    words.append(label, note);
    item.append(mark, words);
    list.appendChild(item);
  });
  section.appendChild(list);
  return section;
}

// "Items in this order" card with the totals
function createItemsCard() {
  const card = el("section", "ot-card ot-items-card");
  card.appendChild(el("h2", "ot-card-title", "Items in this order"));

  const list = el("ul", "ot-items");
  items.forEach((item) => {
    const row = el("li", "ot-item");
    const text = el("span", "ot-item-text");
    text.append(el("strong", "", item.title), el("span", "", "By " + (order.artist_name || "the artist") + " · Qty " + item.quantity));
    row.append(createThumb(item), text, el("span", "ot-item-price", formatPrice(item.unit_price * item.quantity)));
    list.appendChild(row);
  });
  card.appendChild(list);

  const totals = el("dl", "ot-totals");
  const add = (label, value, grand) => {
    const row = el("div", "ot-total-row" + (grand ? " is-grand" : ""));
    row.append(el("dt", "", label), el("dd", "", value));
    totals.appendChild(row);
  };
  add("Subtotal", formatPrice(order.subtotal));
  add("Shipping", order.shipping_fee > 0 ? formatPrice(order.shipping_fee) : "Free");
  add(order.payment_status === "paid" ? "Total paid" : "Order total", formatPrice(order.total), true);
  card.appendChild(totals);
  return card;
}

// Delivery details, payment and the buttons for this person
function createInfoCard() {
  const card = el("section", "ot-card ot-info-card");
  card.appendChild(el("h2", "ot-card-title", "Delivery and payment"));

  const address = el("p", "ot-info");
  address.append(el("strong", "", "Deliver to: "),
    order.recipient_name + ", " + order.contact_phone + ". " + order.address_line + ", " + order.city + ", " + order.province + " " + order.postal_code + "." +
    (order.delivery_notes ? " Notes: " + order.delivery_notes : ""));
  const payment = el("p", "ot-info");
  payment.append(el("strong", "", "Payment: "),
    (PAYMENT_METHOD_LABELS[order.payment_method] || order.payment_method) + " (" + (order.payment_status === "paid" ? "paid" : "not paid yet") + ")");
  card.append(address, payment);

  const actions = el("div", "ot-actions");
  if (isBuyer && order.status === "shipped") {
    const received = el("button", "ord-btn ord-btn--solid", "I received my order");
    received.type = "button";
    received.addEventListener("click", () => handleReceived(received));
    actions.appendChild(received);
  }
  if (isBuyer && order.status === "delivered") {
    const toReview = el("button", "ord-btn ord-btn--solid", "Rate your items");
    toReview.type = "button";
    toReview.addEventListener("click", () => selectTab("review", true));
    actions.appendChild(toReview);
  }
  if (isBuyer && order.status === "placed") {
    const cancel = el("button", "ord-btn ord-btn--outline", "Cancel order");
    cancel.type = "button";
    cancel.addEventListener("click", () => handleCancel(cancel));
    actions.appendChild(cancel);
  }
  const message = el("a", "ord-btn ord-btn--outline", isBuyer ? "Message the artist" : "Message the customer");
  message.href = isBuyer
    ? ROUTES.chat + "?artist=" + encodeURIComponent(order.artist_id)
    : ROUTES.chat + "?buyer=" + encodeURIComponent(order.buyer_id);
  actions.appendChild(message);
  card.appendChild(actions);
  return card;
}

// ---------- View 1 and 2: on the way / received ----------

function renderWay() {
  const left = el("div", "ot-col");
  left.append(createStatusCard(), createTimeline());
  const right = el("div", "ot-col");
  right.append(createItemsCard(), createInfoCard());
  return [left, right];
}

function renderReceived() {
  const left = el("div", "ot-col");
  left.append(createReceivedCard(), createTimeline());
  const right = el("div", "ot-col");
  right.appendChild(createItemsCard());
  if (order.status === "delivered") {
    const toReview = el("button", "ord-btn ord-btn--solid ord-btn--block", "Rate your items");
    toReview.type = "button";
    toReview.addEventListener("click", () => selectTab("review", true));
    right.appendChild(toReview);
  } else {
    right.appendChild(createInfoCard());
  }
  return [left, right];
}

// ---------- View 3: review ----------

function renderReview() {
  const left = el("div", "ot-col");
  const right = el("div", "ot-col");

  if (order.status !== "delivered") {
    const empty = el("section", "ot-card ot-empty");
    empty.append(el("h2", "ot-card-title", "Reviews open after delivery"), el("p", "", "Once your order is delivered you can rate each piece here and tell other buyers about it."));
    left.appendChild(empty);
    right.appendChild(createItemsCard());
    return [left, right];
  }

  // Left: "To Rate"
  left.appendChild(el("h2", "ot-section-title", "To rate"));
  const group = el("section", "ot-card ot-rate-group");
  const head = el("div", "ot-group-head");
  head.append(el("p", "ot-group-shop", (order.artist_name || "The artist") + "’s Shop"), el("span", "mo-badge mo-badge--to-review", "COMPLETED"));
  group.appendChild(head);

  const list = el("ul", "ot-items");
  items.forEach((item) => {
    const review = reviewsByItem[item.id];
    const row = el("li", "ot-item" + (item.id === selectedItemId ? " is-selected" : ""));
    const text = el("span", "ot-item-text");
    text.append(el("strong", "", item.title), el("span", "", "By " + (order.artist_name || "the artist")));

    const button = el("button", "ot-rate-btn" + (review ? " is-rated" : ""));
    button.type = "button";
    if (review) {
      const stars = el("span", "mo-stars", starsText(review.rating));
      stars.setAttribute("aria-hidden", "true");
      button.append(stars, " " + Number(review.rating).toFixed(1) + " · Edit");
      button.setAttribute("aria-label", "Edit your " + review.rating + " star review of " + item.title);
    } else {
      button.textContent = "★ To rate";
      button.setAttribute("aria-label", "Rate " + item.title);
    }
    button.addEventListener("click", () => { selectedItemId = item.id; renderPanel(); focusForm(); });

    row.append(createThumb(item), text, button);
    list.appendChild(row);
  });
  group.appendChild(list);
  const pieces = items.reduce((sum, item) => sum + item.quantity, 0);
  const total = el("p", "ot-group-total");
  total.append(el("span", "", pieces + (pieces === 1 ? " item" : " items")), el("strong", "", formatPrice(order.total)));
  group.appendChild(total);
  left.appendChild(group);

  right.appendChild(createReviewCard());
  return [left, right];
}

function focusForm() {
  const target = $("ot-panel").querySelector(".ot-star-input:checked") || $("ot-panel").querySelector(".ot-star-input");
  if (target) target.focus({ preventScroll: true });
  const card = $("ot-panel").querySelector(".ot-review-card");
  if (card && card.getBoundingClientRect().top < 0) card.scrollIntoView({ block: "start", behavior: reduceMotion() ? "auto" : "smooth" });
}

// "Share your Experience": stars, text and submit for the selected item
function createReviewCard() {
  const card = el("section", "ot-card ot-review-card");
  card.appendChild(el("h2", "ot-card-title ot-card-title--big", "Share your Experience"));
  card.appendChild(el("p", "ot-lead", "Your feedback helps other buyers discover talented Filipino artists."));

  const item = items.find((entry) => entry.id === selectedItemId);
  if (!item) {
    card.appendChild(el("p", "ot-thanks", "Thank you! You rated everything in this order. Choose a piece on the left to change your review."));
    return card;
  }
  const existing = reviewsByItem[item.id] || null;

  // Which piece is being rated
  const chosen = el("div", "ot-chosen");
  const chosenText = el("span", "ot-item-text");
  chosenText.append(el("strong", "", item.title), el("span", "", "By " + (order.artist_name || "the artist")));
  chosen.append(createThumb(item), chosenText);
  card.appendChild(chosen);

  const form = el("form", "ot-review-form");
  form.noValidate = true;

  // Stars: five radio buttons drawn as stars (works with keyboard and screen readers)
  const ratingSet = el("fieldset", "ot-rating");
  const legend = el("legend", "", "Rate this product");
  const stars = el("div", "ot-stars");
  for (let value = 5; value >= 1; value -= 1) {
    const input = document.createElement("input");
    input.type = "radio";
    input.name = "rating";
    input.id = "star-" + value;
    input.value = String(value);
    input.className = "ot-star-input";
    if (existing && existing.rating === value) input.checked = true;
    const label = el("label", "ot-star", "★");
    label.htmlFor = input.id;
    label.title = value + (value === 1 ? " star" : " stars");
    const hidden = el("span", "visually-hidden", value + (value === 1 ? " star" : " stars"));
    label.appendChild(hidden);
    stars.append(input, label);
  }
  const ratingError = el("p", "field-error");
  ratingError.setAttribute("role", "alert");
  ratingSet.append(legend, stars, ratingError);

  // Text
  const bodyWrap = el("div", "ot-field");
  const bodyLabel = el("label", "", "Write a review");
  bodyLabel.htmlFor = "review-body";
  const body = document.createElement("textarea");
  body.id = "review-body";
  body.rows = 4;
  body.maxLength = 1000;
  body.placeholder = "Tell others about the quality, craftsmanship and packaging.";
  body.value = existing && existing.body ? existing.body : "";
  const counter = el("span", "ot-counter", body.value.length + " / 1000");
  body.addEventListener("input", () => { counter.textContent = body.value.length + " / 1000"; bodyError.textContent = ""; });
  const bodyError = el("p", "field-error");
  bodyError.setAttribute("role", "alert");
  bodyWrap.append(bodyLabel, body, counter, bodyError);

  stars.addEventListener("change", () => { ratingError.textContent = ""; });

  form.append(ratingSet, bodyWrap);
  form.appendChild(el("p", "ot-guidelines", "Community guidelines: be honest and kind. Reviews that help others focus on the piece itself: its quality, craftsmanship and packaging."));

  const message = el("p", "form-message form-message--error");
  message.setAttribute("role", "alert");
  const submit = el("button", "ord-btn ord-btn--solid ord-btn--block", existing ? "Update review" : "Submit review");
  submit.type = "submit";
  form.append(message, submit);

  if (existing) {
    const remove = el("button", "ot-delete", "Delete my review");
    remove.type = "button";
    remove.addEventListener("click", async () => {
      if (!window.confirm("Delete your review of " + item.title + "?")) return;
      remove.disabled = true;
      const { error } = await deleteMyReview(existing.id);
      if (error) { message.textContent = error; remove.disabled = false; return; }
      delete reviewsByItem[item.id];
      showToast("Your review was deleted.");
      renderPanel();
    });
    form.appendChild(remove);
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    message.textContent = "";
    const picked = form.querySelector('input[name="rating"]:checked');
    const values = { rating: picked ? picked.value : "", title: existing && existing.title ? existing.title : "", body: body.value.trim() };

    ratingError.textContent = validateRating(values.rating);
    bodyError.textContent = validateReviewBody(values.body);
    if (ratingError.textContent || bodyError.textContent) {
      (ratingError.textContent ? form.querySelector(".ot-star-input") : body).focus();
      return;
    }

    submit.disabled = true;
    submit.classList.add("is-busy");
    const { error } = existing
      ? await updateMyReview({ reviewId: existing.id, ...values })
      : await createReview({ orderItemId: item.id, ...values });
    submit.disabled = false;
    submit.classList.remove("is-busy");
    if (error) { message.textContent = error; return; }

    // Reload this order's reviews, then move on to the next piece that still needs a rating
    const result = await getMyReviewsForItems(items.map((entry) => entry.id));
    reviewsByItem = result.reviewsByItem;
    const next = items.find((entry) => !reviewsByItem[entry.id]);
    selectedItemId = next ? next.id : null;
    showToast(existing ? "Your review was updated." : "Thank you for sharing your experience!");
    renderPanel();
  });

  card.appendChild(form);
  return card;
}

// ---------- Draw the chosen view ----------

function renderPanel() {
  const panel = $("ot-panel");
  const [left, right] = tab === "review" && isBuyer ? renderReview() : tab === "received" && isBuyer ? renderReceived() : renderWay();
  panel.className = "ot-panel ot-panel--" + tab;
  panel.replaceChildren(left, right);
  $("ord-sub").textContent = tab === "review"
    ? "Tell other buyers how your handmade pieces turned out."
    : "Follow your handmade pieces from the artist’s workshop to your door.";
}

function renderOrder() {
  $("order-meta").textContent = "Order " + order.order_number + " · Placed " + formatDateTime(order.placed_at) + " · From " + (order.artist_name || "the artist");

  const note = $("cancelled-note");
  note.hidden = order.status !== "cancelled";
  if (order.status === "cancelled") {
    note.textContent = "This order was cancelled" + (order.cancelled_at ? " on " + formatDateTime(order.cancelled_at) : "") + ". Reason: " + (order.cancel_reason || "none given") + ".";
  }

  paintTabs();
  renderPanel();
}

// ---------- Loading and actions ----------

async function load() {
  const result = await getOrderById(order ? order.id : new URLSearchParams(window.location.search).get("id"));
  if (result.error) { $("detail-error").textContent = result.error; return false; }
  if (!result.order) { $("detail-error").textContent = "This order could not be found."; return false; }
  order = result.order;
  isBuyer = order.buyer_id === profile.id;

  const loaded = await getOrderItems([order.id]);
  if (loaded.error) $("detail-error").textContent = loaded.error;
  items = loaded.itemsByOrder[order.id] || [];

  reviewsByItem = {};
  if (isBuyer && order.status === "delivered") {
    const reviews = await getMyReviewsForItems(items.map((item) => item.id));
    if (reviews.error) $("detail-error").textContent = reviews.error;
    reviewsByItem = reviews.reviewsByItem;
  }
  return true;
}

async function reloadAfterAction(message, goTo) {
  const ok = await load();
  if (!ok) return;
  if (goTo) tab = goTo;
  selectedItemId = (items.find((item) => !reviewsByItem[item.id]) || {}).id || null;
  renderOrder();
  showToast(message);
}

async function handleCancel(button) {
  $("detail-error").textContent = "";
  const reason = window.prompt("Why are you cancelling? (optional, the artist will see it)");
  if (reason === null) return;
  if (reason.trim() && validateCancelReason(reason.trim())) {
    $("detail-error").textContent = validateCancelReason(reason.trim());
    return;
  }
  button.disabled = true;
  const { error } = await cancelMyOrder(order.id, reason.trim());
  button.disabled = false;
  if (error) { $("detail-error").textContent = error; return; }
  await reloadAfterAction("Your order was cancelled.");
}

async function handleReceived(button) {
  $("detail-error").textContent = "";
  if (!window.confirm("Confirm that you received this order?")) return;
  button.disabled = true;
  const { error } = await confirmOrderReceived(order.id);
  button.disabled = false;
  if (error) { $("detail-error").textContent = error; return; }
  await reloadAfterAction("Thank you! Your order is marked as received.", "received");
  selectTab("received", false);
}

async function init() {
  profile = await setupPage([ROLES.BUYER, ROLES.ARTIST], ROUTES.myOrders);
  if (!profile) return;

  $("back-link").href = ROUTES.myOrders;
  const params = new URLSearchParams(window.location.search);
  const id = params.get("id");
  $("detail-status").textContent = "";
  if (!isValidUuid(id)) {
    $("detail-error").textContent = "This order could not be found.";
    return;
  }

  order = { id };
  if (!(await load())) return;

  const wanted = params.get("tab");
  tab = TABS.some((entry) => entry.value === wanted) ? wanted : defaultTab();
  const wantedItem = params.get("item");
  selectedItemId = (items.find((item) => item.id === wantedItem && isBuyer) || items.find((item) => !reviewsByItem[item.id]) || {}).id || null;

  renderOrder();
  $("order-detail").hidden = false;
}

init();
