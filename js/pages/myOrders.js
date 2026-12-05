// ============================================================
// My Orders (buyers and artists as shoppers): everything the person bought
// ============================================================
import { setupPage } from "../components/pageSetup.js";
import { createPager } from "../components/pager.js";
import { createLine } from "../components/orderParts.js";
import { getMyOrders } from "../services/orderService.js";
import { formatPrice, formatDateTime } from "../utils/formatters.js";
import { ORDER_STATUS_LABELS, ROLES, ROUTES, PAGE_SIZE } from "../config/constants.js";

function createOrderRow(order) {
  const item = document.createElement("li");
  item.className = "order-card";

  const title = document.createElement("h2");
  const link = document.createElement("a");
  link.href = ROUTES.orderDetail + "?id=" + encodeURIComponent(order.id);
  link.textContent = "Order " + order.order_number;
  title.appendChild(link);
  item.appendChild(title);

  item.append(
    createLine("Status", ORDER_STATUS_LABELS[order.status] || order.status),
    createLine("From", order.artist_name || "The artist"),
    createLine("Placed", formatDateTime(order.placed_at)),
    createLine("Total", formatPrice(order.total))
  );
  return item;
}

async function fetchPage({ from, limit }) {
  const result = await getMyOrders({ from, limit });
  return { items: result.orders, hasMore: result.hasMore, error: result.error };
}

async function init() {
  // Admins do not shop: they are sent to their own page
  const profile = await setupPage([ROLES.BUYER, ROLES.ARTIST]);
  if (!profile) return;

  document.getElementById("shop-link").href = ROUTES.shop;

  const pager = createPager({
    listElement: document.getElementById("order-list"),
    statusElement: document.getElementById("list-status"),
    errorElement: document.getElementById("list-error"),
    moreButton: document.getElementById("more-button"),
    pageSize: PAGE_SIZE.orders,
    fetchPage,
    renderItem: createOrderRow,
    emptyText: "You have not placed any orders yet.",
    countText: (shown, hasMore) => "Showing " + shown + " order" + (shown === 1 ? "" : "s") + (hasMore ? ". Use \"Show more\" to see more." : "."),
  });
  await pager.reset();
}

init();
