// ============================================================
// Orders (artists): orders from customers. Confirm, prepare, ship, record payment, or cancel.
// Each button runs a database function that checks the artist owns the order and the change is allowed.
// ============================================================
import { setupPage } from "../components/pageSetup.js";
import { createPager } from "../components/pager.js";
import { formatAddress } from "../components/orderParts.js";
import { isSafeImageUrl } from "../components/artworkCard.js";
import { getArtworkThumbUrl } from "../services/artworkService.js";
import { getIncomingOrders, getOrderItems, setOrderStatus, markOrderPaid } from "../services/orderService.js";
import { formatPrice, formatDateTime } from "../utils/formatters.js";
import { validateCancelReason } from "../utils/validators.js";
import { ORDER_STATUS_LABELS, PAYMENT_METHOD_LABELS, ROLES, ROUTES, PAGE_SIZE } from "../config/constants.js";

const list = document.getElementById("order-list");
const status = document.getElementById("list-status");
const errorMessage = document.getElementById("list-error");
const actionSuccess = document.getElementById("action-success");
const filterTabs = document.getElementById("order-filter");
let currentFilter = "all";

let itemsByOrder = {};
let pager = null;

// Add an action button to a card.
function addButton(parent, label, className, onClick) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "btn " + className;
  button.textContent = label;
  button.addEventListener("click", () => onClick(button));
  parent.appendChild(button);
}

// Small helpers that build the card (textContent only, so names and notes can never inject HTML).
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function pill(className, text) {
  return el("span", "ao-pill " + className, text);
}

function createItems(items) {
  const itemList = el("ul", "ao-items");
  items.forEach((item) => {
    const row = el("li", "ao-item");

    const thumb = el("span", "ao-thumb");
    const imageUrl = getArtworkThumbUrl(item);
    if (isSafeImageUrl(imageUrl)) {
      const image = document.createElement("img");
      image.src = imageUrl;
      image.alt = "";
      image.loading = "lazy";
      thumb.appendChild(image);
    }

    const text = el("div");
    text.append(
      el("p", "ao-item-title", item.title),
      el("p", "ao-item-qty", item.quantity + " x " + formatPrice(item.unit_price))
    );
    row.append(thumb, text, el("p", "ao-item-price", formatPrice(item.quantity * item.unit_price)));
    itemList.appendChild(row);
  });
  return itemList;
}

function addDetail(list, label, value, className) {
  const term = el("dt", "", label);
  const description = el("dd", className || "", value);
  const group = el("div");
  group.append(term, description);
  list.appendChild(group);
}

function createOrderCard(order) {
  const card = el("li", "ao-card" + (order.status === "placed" ? " ao-card--new" : "") + (order.status === "cancelled" ? " ao-card--cancelled" : ""));

  // Header: order number, date, status and payment badges
  const head = el("div", "ao-card-head");
  const heading = el("h2", "ao-order-no", "Order " + order.order_number);
  heading.appendChild(el("span", "ao-placed", "Placed " + formatDateTime(order.placed_at)));
  const badges = el("div", "ao-badges");
  badges.append(
    pill("ao-pill--" + order.status, ORDER_STATUS_LABELS[order.status] || order.status),
    order.payment_status === "paid" ? pill("ao-pill--paid", "Paid") : pill("ao-pill--unpaid", "Not paid yet")
  );
  head.append(heading, badges);

  // Body: items | customer details
  const body = el("div", "ao-card-body");
  const itemsSection = el("section", "ao-section");
  itemsSection.setAttribute("aria-label", "Items in order " + order.order_number);
  itemsSection.append(el("h3", "ao-section-title", "Items"), createItems(itemsByOrder[order.id] || []));

  const detailsSection = el("section", "ao-section");
  detailsSection.setAttribute("aria-label", "Customer and delivery details");
  const details = el("dl", "ao-details");
  addDetail(details, "Customer", order.buyer_name || "A customer");
  addDetail(details, "Deliver to", formatAddress(order));
  addDetail(details, "Payment", (PAYMENT_METHOD_LABELS[order.payment_method] || order.payment_method) + " (" + (order.payment_status === "paid" ? "paid" : "not paid yet") + ")");
  if (order.delivery_notes) addDetail(details, "Delivery notes", order.delivery_notes, "ao-note");
  if (order.status === "cancelled") addDetail(details, "Cancelled because", order.cancel_reason || "No reason given", "ao-cancel-reason");
  detailsSection.append(el("h3", "ao-section-title", "Customer and delivery"), details);
  body.append(itemsSection, detailsSection);

  // Footer: total and the buttons that fit the order's status
  const foot = el("div", "ao-card-foot");
  const total = el("p", "ao-total");
  total.append(
    el("span", "", "Total (shipping " + (order.shipping_fee > 0 ? formatPrice(order.shipping_fee) : "free") + ")"),
    el("strong", "", formatPrice(order.total))
  );

  const actions = el("div", "ao-actions");
  if (order.status === "placed") addButton(actions, "Confirm order", "btn-primary", (b) => handleStatus(order, "confirmed", b));
  if (order.status === "confirmed") addButton(actions, "Start preparing", "btn-primary", (b) => handleStatus(order, "preparing", b));
  if (order.status === "preparing") addButton(actions, "Mark as shipped", "btn-primary", (b) => handleStatus(order, "shipped", b));
  if (["confirmed", "preparing", "shipped", "delivered"].includes(order.status) && order.payment_status === "unpaid") {
    addButton(actions, "Mark as paid", "btn-accent", (b) => handlePaid(order, b));
  }
  const message = el("a", "btn btn-secondary", "Message the customer");
  message.href = ROUTES.chat + "?buyer=" + encodeURIComponent(order.buyer_id);
  actions.appendChild(message);
  if (["placed", "confirmed", "preparing"].includes(order.status)) {
    addButton(actions, "Cancel order", "btn-secondary btn-cancel", (b) => handleCancel(order, b));
  }

  foot.append(total, actions);
  card.append(head, body, foot);
  return card;
}

// The pager asks for one batch of orders (filtered by the database), then their items.
async function fetchPage({ from, limit }) {
  const result = await getIncomingOrders({ filter: currentFilter, from, limit });
  if (result.error) return { items: [], hasMore: false, error: result.error };

  const items = await getOrderItems(result.orders.map((order) => order.id));
  itemsByOrder = { ...itemsByOrder, ...items.itemsByOrder };
  return { items: result.orders, hasMore: result.hasMore, error: null };
}

async function runAction(button, action, successMessage) {
  errorMessage.textContent = "";
  actionSuccess.textContent = "";
  button.disabled = true;

  const { error } = await action();
  if (error) {
    errorMessage.textContent = error;
    button.disabled = false;
    return;
  }
  actionSuccess.textContent = successMessage;
  await pager.reset();
}

function handleStatus(order, newStatus, button) {
  const messages = {
    confirmed: "Order confirmed. The customer can now see it.",
    preparing: "Marked as preparing.",
    shipped: "Marked as shipped. The customer can confirm when it arrives.",
  };
  return runAction(button, () => setOrderStatus(order.id, newStatus), messages[newStatus]);
}

function handlePaid(order, button) {
  if (!window.confirm("Mark order " + order.order_number + " as paid?")) return;
  return runAction(button, () => markOrderPaid(order.id), "Payment recorded.");
}

function handleCancel(order, button) {
  const reason = window.prompt("Why are you cancelling order " + order.order_number + "? The customer will see this reason.");
  if (reason === null) return; // dismissed

  const problem = validateCancelReason(reason.trim());
  if (problem) {
    errorMessage.textContent = problem;
    return;
  }
  return runAction(button, () => setOrderStatus(order.id, "cancelled", reason.trim()), "Order cancelled. The items were put back in stock.");
}

async function init() {
  const profile = await setupPage([ROLES.ARTIST], ROUTES.artistOrders);
  if (!profile) return;

  pager = createPager({
    listElement: list,
    statusElement: status,
    errorElement: errorMessage,
    moreButton: document.getElementById("more-button"),
    pageSize: PAGE_SIZE.orders,
    fetchPage,
    renderItem: createOrderCard,
    emptyText: "No orders to show here yet.",
    countText: (shown, hasMore) => "Showing " + shown + " order" + (shown === 1 ? "" : "s") + (hasMore ? ". Use \"Show more\" to see more." : "."),
  });

  filterTabs.addEventListener("click", (event) => {
    const tab = event.target.closest(".ao-tab");
    if (!tab || tab.dataset.filter === currentFilter) return;
    currentFilter = tab.dataset.filter;
    filterTabs.querySelectorAll(".ao-tab").forEach((t) => {
      const active = t === tab;
      t.classList.toggle("is-active", active);
      t.setAttribute("aria-pressed", String(active));
    });
    actionSuccess.textContent = "";
    pager.reset();
  });
  await pager.reset();
}

init();
