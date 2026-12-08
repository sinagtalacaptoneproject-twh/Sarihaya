// ============================================================
// Order placed: shown right after checkout (order-confirmation.html?ids=<id>,<id>)
// Shows the journey (Checkout is done, Pending is next) and the new order(s).
// ============================================================
import { setupPage } from "../components/pageSetup.js";
import { createOrderCard } from "../components/orderCard.js";
import { createJourney } from "../components/orderJourney.js";
import { getOrdersByIds, getOrderItems } from "../services/orderService.js";
import { isValidUuid } from "../utils/validators.js";
import { ROLES, ROUTES } from "../config/constants.js";

async function init() {
  const profile = await setupPage([ROLES.BUYER, ROLES.ARTIST], ROUTES.myOrders);
  if (!profile) return;

  document.getElementById("orders-link").href = ROUTES.myOrders + "?tab=pending";
  document.getElementById("shop-link").href = ROUTES.shop;
  document.getElementById("journey-slot").appendChild(createJourney("pending"));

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
    ...orders.map((order) => createOrderCard({ ...order, items: itemsByOrder[order.id] || [], reviewsByItem: {} }))
  );
}

init();
