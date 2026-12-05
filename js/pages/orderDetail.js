// ============================================================
// Order tracking: order-detail.html?id=<order id>
// Shows the progress, items, delivery details and the actions that fit the person's role.
// ============================================================
import { setupPage } from "../components/pageSetup.js";
import { createItemList } from "../components/orderParts.js";
import { createReviewForm, createReviewItem } from "../components/reviewParts.js";
import { getMyReviewsForItems } from "../services/reviewService.js";
import { getOrderById, getOrderItems, cancelMyOrder, confirmOrderReceived } from "../services/orderService.js";
import { formatPrice, formatDateTime } from "../utils/formatters.js";
import { isValidUuid, validateCancelReason } from "../utils/validators.js";
import { ORDER_STEPS, PAYMENT_METHOD_LABELS, ROLES, ROUTES } from "../config/constants.js";

const status = document.getElementById("detail-status");
const errorMessage = document.getElementById("detail-error");
const actionSuccess = document.getElementById("action-success");

let order = null;
let profile = null;

// The time each step happened (from the order row).
const STEP_TIMES = {
  placed: "placed_at",
  confirmed: "confirmed_at",
  preparing: "preparing_at",
  shipped: "shipped_at",
  delivered: "delivered_at",
};

// Draw the progress steps. Steps that happened show their time; the next one is "up next".
function renderTimeline() {
  const reached = ORDER_STEPS.findIndex((step) => step.value === order.status);
  const cancelled = order.status === "cancelled";

  document.getElementById("timeline").replaceChildren(
    ...ORDER_STEPS.map((step, index) => {
      const time = order[STEP_TIMES[step.value]];
      const done = Boolean(time);
      const isCurrent = !cancelled && index === reached;

      const item = document.createElement("li");
      item.className = done ? "timeline-step timeline-step--done" : "timeline-step";
      if (isCurrent) item.setAttribute("aria-current", "step");

      const label = document.createElement("p");
      label.className = "timeline-label";
      label.textContent = (done ? "Done: " : "Next: ") + step.label;
      item.appendChild(label);

      const help = document.createElement("p");
      help.textContent = done ? step.help + " (" + formatDateTime(time) + ")" : step.help;
      item.appendChild(help);
      return item;
    })
  );

  const note = document.getElementById("cancelled-note");
  note.hidden = !cancelled;
  if (cancelled) {
    note.textContent = "This order was cancelled" + (order.cancelled_at ? " on " + formatDateTime(order.cancelled_at) : "") +
      ". Reason: " + (order.cancel_reason || "none given") + ".";
  }
}

function renderOrder(items) {
  document.getElementById("order-title").textContent = "Order " + order.order_number;
  document.getElementById("order-meta").textContent =
    "Placed " + formatDateTime(order.placed_at) + " · From " + (order.artist_name || "the artist");

  renderTimeline();

  document.getElementById("item-list").replaceWith(Object.assign(createItemList(items), { id: "item-list" }));
  document.getElementById("total-subtotal").textContent = formatPrice(order.subtotal);
  document.getElementById("total-shipping").textContent = order.shipping_fee > 0 ? formatPrice(order.shipping_fee) : "Free";
  document.getElementById("total-total").textContent = formatPrice(order.total);

  document.getElementById("delivery-text").textContent =
    "Deliver to: " + order.recipient_name + ", " + order.contact_phone + ". " +
    order.address_line + ", " + order.city + ", " + order.province + " " + order.postal_code + "." +
    (order.delivery_notes ? " Notes: " + order.delivery_notes : "");
  document.getElementById("payment-text").textContent =
    "Payment: " + (PAYMENT_METHOD_LABELS[order.payment_method] || order.payment_method) +
    " (" + (order.payment_status === "paid" ? "paid" : "not paid yet") + ")";

  // Actions only for the buyer of this order
  const isBuyer = order.buyer_id === profile.id;
  document.getElementById("cancel-button").hidden = !(isBuyer && order.status === "placed");
  document.getElementById("received-button").hidden = !(isBuyer && order.status === "shipped");

  const messageLink = document.getElementById("message-link");
  if (isBuyer) {
    messageLink.href = ROUTES.chat + "?artist=" + encodeURIComponent(order.artist_id);
    messageLink.textContent = "Message the artist";
  } else {
    messageLink.href = ROUTES.chat + "?buyer=" + encodeURIComponent(order.buyer_id);
    messageLink.textContent = "Message the customer";
  }
}

// After delivery the buyer can review each item: write a new review, or see and edit the one they wrote.
async function renderReviews(items) {
  const section = document.getElementById("review-section");
  const list = document.getElementById("review-items");
  const errorElement = document.getElementById("review-error");

  const isBuyer = order.buyer_id === profile.id;
  if (!(isBuyer && order.status === "delivered") || items.length === 0) {
    section.hidden = true;
    return;
  }

  errorElement.textContent = "";
  const { reviewsByItem, error } = await getMyReviewsForItems(items.map((item) => item.id));
  if (error) errorElement.textContent = error;

  list.replaceChildren(
    ...items.map((item) => {
      const row = document.createElement("li");
      row.className = "review-item";

      const title = document.createElement("h3");
      title.textContent = item.title;
      row.appendChild(title);

      const existing = reviewsByItem[item.id] || null;
      const holder = document.createElement("div");

      // Shows the review (or a button to write one); the form opens when the buyer asks for it
      function showSummary() {
        holder.replaceChildren();
        if (existing) {
          holder.appendChild(createReviewItem({ ...existing, reviewer_name: "You" }));
        }
        const open = document.createElement("button");
        open.type = "button";
        open.className = "btn btn-secondary";
        open.textContent = existing ? "Edit my review" : "Write a review";
        open.setAttribute("aria-label", (existing ? "Edit my review of " : "Write a review of ") + item.title);
        open.addEventListener("click", showForm);
        holder.appendChild(open);
      }

      function showForm() {
        holder.replaceChildren(
          createReviewForm({
            orderItem: item,
            existing,
            onDone: () => renderReviews(items),
          })
        );
      }

      showSummary();
      row.appendChild(holder);
      return row;
    })
  );
  section.hidden = false;
}

async function load() {
  const result = await getOrderById(order ? order.id : new URLSearchParams(window.location.search).get("id"));
  if (result.error) {
    errorMessage.textContent = result.error;
    return;
  }
  if (!result.order) {
    errorMessage.textContent = "This order could not be found.";
    return;
  }
  order = result.order;

  const { itemsByOrder, error } = await getOrderItems([order.id]);
  if (error) errorMessage.textContent = error;

  renderOrder(itemsByOrder[order.id] || []);
  document.getElementById("order-detail").hidden = false;
  await renderReviews(itemsByOrder[order.id] || []);
}

async function handleCancel(button) {
  errorMessage.textContent = "";
  actionSuccess.textContent = "";

  const reason = window.prompt("Why are you cancelling? (optional, the artist will see it)");
  if (reason === null) return; // dismissed

  if (reason.trim() && validateCancelReason(reason.trim())) {
    errorMessage.textContent = validateCancelReason(reason.trim());
    return;
  }

  button.disabled = true;
  const { error } = await cancelMyOrder(order.id, reason.trim());
  button.disabled = false;

  if (error) {
    errorMessage.textContent = error;
    return;
  }
  actionSuccess.textContent = "Your order was cancelled.";
  await load();
}

async function handleReceived(button) {
  errorMessage.textContent = "";
  actionSuccess.textContent = "";
  if (!window.confirm("Confirm that you received this order?")) return;

  button.disabled = true;
  const { error } = await confirmOrderReceived(order.id);
  button.disabled = false;

  if (error) {
    errorMessage.textContent = error;
    return;
  }
  actionSuccess.textContent = "Thank you! Your order is marked as received.";
  await load();
}

async function init() {
  profile = await setupPage([ROLES.BUYER, ROLES.ARTIST], ROUTES.myOrders);
  if (!profile) return;

  document.getElementById("back-link").href = ROUTES.myOrders;

  const id = new URLSearchParams(window.location.search).get("id");
  status.textContent = "";
  if (!isValidUuid(id)) {
    errorMessage.textContent = "This order could not be found.";
    return;
  }

  document.getElementById("cancel-button").addEventListener("click", (event) => handleCancel(event.currentTarget));
  document.getElementById("received-button").addEventListener("click", (event) => handleReceived(event.currentTarget));

  order = { id };
  await load();
}

init();
