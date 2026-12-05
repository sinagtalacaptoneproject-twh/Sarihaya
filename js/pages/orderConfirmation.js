// ============================================================
// Order placed: shown right after checkout (order-confirmation.html?ids=<id>,<id>)
// ============================================================
import { setupPage } from "../components/pageSetup.js";
import { createItemList, createLine } from "../components/orderParts.js";
import { getOrdersByIds, getOrderItems } from "../services/orderService.js";
import { formatPrice, formatDateTime } from "../utils/formatters.js";
import { isValidUuid } from "../utils/validators.js";
import { PAYMENT_METHOD_LABELS, ROLES, ROUTES } from "../config/constants.js";

async function init() {
  const profile = await setupPage([ROLES.BUYER, ROLES.ARTIST], ROUTES.myOrders);
  if (!profile) return;

  document.getElementById("orders-link").href = ROUTES.myOrders;
  document.getElementById("shop-link").href = ROUTES.shop;

  const status = document.getElementById("confirmation-status");
  const errorMessage = document.getElementById("confirmation-error");

  const ids = (new URLSearchParams(window.location.search).get("ids") || "").split(",").filter(isValidUuid).slice(0, 10);
  if (ids.length === 0) {
    status.textContent = "";
    errorMessage.textContent = "No order was found. You can see all your orders in My Orders.";
    return;
  }

  const { orders, error } = await getOrdersByIds(ids);
  const { itemsByOrder } = await getOrderItems(ids);
  status.textContent = "";

  if (error) {
    errorMessage.textContent = error;
    return;
  }
  if (orders.length === 0) {
    errorMessage.textContent = "No order was found. You can see all your orders in My Orders.";
    return;
  }

  document.getElementById("confirmation-intro").hidden = false;

  document.getElementById("confirmation-list").replaceChildren(
    ...orders.map((order) => {
      const item = document.createElement("li");
      item.className = "order-card";

      const title = document.createElement("h2");
      title.textContent = "Order " + order.order_number;
      item.appendChild(title);

      item.append(
        createLine("From", order.artist_name || "The artist"),
        createLine("Placed", formatDateTime(order.placed_at)),
        createLine("Payment", PAYMENT_METHOD_LABELS[order.payment_method] || order.payment_method),
        createLine("Total", formatPrice(order.total) + (order.shipping_fee > 0 ? " (includes " + formatPrice(order.shipping_fee) + " shipping)" : " (free shipping)"))
      );
      item.appendChild(createItemList(itemsByOrder[order.id] || []));

      const link = document.createElement("a");
      link.className = "btn btn-secondary";
      link.href = ROUTES.orderDetail + "?id=" + encodeURIComponent(order.id);
      link.textContent = "Track this order";
      item.appendChild(link);
      return item;
    })
  );
}

init();
