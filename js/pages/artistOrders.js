// ============================================================
// Orders (artists): orders from customers. Confirm, prepare, ship, record payment, or cancel.
// Each button runs a database function that checks the artist owns the order and the change is allowed.
// ============================================================
import { setupPage } from "../components/pageSetup.js";
import { createPager } from "../components/pager.js";
import { createItemList, createLine, formatAddress } from "../components/orderParts.js";
import { getIncomingOrders, getOrderItems, setOrderStatus, markOrderPaid } from "../services/orderService.js";
import { formatPrice, formatDateTime } from "../utils/formatters.js";
import { validateCancelReason } from "../utils/validators.js";
import { ORDER_STATUS_LABELS, PAYMENT_METHOD_LABELS, ROLES, ROUTES, PAGE_SIZE } from "../config/constants.js";

const list = document.getElementById("order-list");
const status = document.getElementById("list-status");
const errorMessage = document.getElementById("list-error");
const actionSuccess = document.getElementById("action-success");
const filterSelect = document.getElementById("order-filter");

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

function createOrderCard(order) {
  const card = document.createElement("li");
  card.className = "order-card";

  const title = document.createElement("h2");
  title.textContent = "Order " + order.order_number;
  card.appendChild(title);

  card.append(
    createLine("Status", ORDER_STATUS_LABELS[order.status] || order.status),
    createLine("Customer", order.buyer_name || "A customer"),
    createLine("Placed", formatDateTime(order.placed_at)),
    createLine("Deliver to", formatAddress(order)),
    createLine("Payment", (PAYMENT_METHOD_LABELS[order.payment_method] || order.payment_method) + " (" + (order.payment_status === "paid" ? "paid" : "not paid yet") + ")")
  );
  if (order.delivery_notes) card.appendChild(createLine("Delivery notes", order.delivery_notes));
  if (order.status === "cancelled") card.appendChild(createLine("Cancelled", order.cancel_reason || "no reason given"));

  card.appendChild(createItemList(itemsByOrder[order.id] || []));
  card.appendChild(createLine("Total", formatPrice(order.total) + " (shipping " + (order.shipping_fee > 0 ? formatPrice(order.shipping_fee) : "free") + ")"));

  // Buttons that fit the order's status
  const actions = document.createElement("p");
  if (order.status === "placed") addButton(actions, "Confirm order", "btn-primary", (b) => handleStatus(order, "confirmed", b));
  if (order.status === "confirmed") addButton(actions, "Start preparing", "btn-primary", (b) => handleStatus(order, "preparing", b));
  if (order.status === "preparing") addButton(actions, "Mark as shipped", "btn-primary", (b) => handleStatus(order, "shipped", b));
  if (["confirmed", "preparing", "shipped", "delivered"].includes(order.status) && order.payment_status === "unpaid") {
    addButton(actions, "Mark as paid", "btn-secondary", (b) => handlePaid(order, b));
  }
  if (["placed", "confirmed", "preparing"].includes(order.status)) {
    addButton(actions, "Cancel order", "btn-secondary", (b) => handleCancel(order, b));
  }

  const message = document.createElement("a");
  message.className = "btn btn-secondary";
  message.href = ROUTES.chat + "?buyer=" + encodeURIComponent(order.buyer_id);
  message.textContent = "Message the customer";
  actions.appendChild(message);

  card.appendChild(actions);
  return card;
}

// The pager asks for one batch of orders (filtered by the database), then their items.
async function fetchPage({ from, limit }) {
  const result = await getIncomingOrders({ filter: filterSelect.value, from, limit });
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
    emptyText: "No orders to show here.",
    countText: (shown, hasMore) => "Showing " + shown + " order" + (shown === 1 ? "" : "s") + (hasMore ? ". Use \"Show more\" to see more." : "."),
  });

  filterSelect.addEventListener("change", () => pager.reset());
  await pager.reset();
}

init();
