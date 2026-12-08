// ============================================================
// My Orders (buyers and artists as shoppers): everything the person bought, sorted by stage.
//   Pending     = the artist is getting it ready
//   To receive  = it is on its way
//   To review   = it arrived: rate the pieces
// ============================================================
import { setupPage } from "../components/pageSetup.js";
import { createPager } from "../components/pager.js";
import { createOrderCard } from "../components/orderCard.js";
import { showToast } from "../components/toast.js";
import { getMyOrders, getMyOrderCounts, getOrderItems, confirmOrderReceived } from "../services/orderService.js";
import { getMyReviewsForItems } from "../services/reviewService.js";
import { ORDER_TABS, ROLES, ROUTES, PAGE_SIZE } from "../config/constants.js";

const $ = (id) => document.getElementById(id);
const EMPTY_TEXT = {
  all: "You have not placed any orders yet.",
  pending: "Nothing is waiting for an artist right now.",
  "to-receive": "No orders are on their way right now.",
  "to-review": "Nothing to review yet. Delivered orders show up here.",
  cancelled: "You have no cancelled orders.",
};

let tab = "all";
let pager = null;

// ---------- Tabs ----------

function buildTabs() {
  const list = $("mo-tabs");
  list.replaceChildren(
    ...ORDER_TABS.map((entry) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "mo-tab";
      button.id = "tab-" + entry.value;
      button.dataset.tab = entry.value;
      button.setAttribute("role", "tab");
      button.setAttribute("aria-controls", "order-list");
      const label = document.createElement("span");
      label.textContent = entry.label;
      const count = document.createElement("span");
      count.className = "mo-count";
      count.hidden = true;
      button.append(label, count);
      button.addEventListener("click", () => selectTab(entry.value));
      button.addEventListener("keydown", (event) => {
        const index = ORDER_TABS.findIndex((item) => item.value === tab);
        const next = event.key === "ArrowRight" ? index + 1 : event.key === "ArrowLeft" ? index - 1 : null;
        if (next === null) return;
        event.preventDefault();
        const target = ORDER_TABS[(next + ORDER_TABS.length) % ORDER_TABS.length].value;
        selectTab(target);
        $("tab-" + target).focus();
      });
      return button;
    })
  );
}

function paintTabs() {
  document.querySelectorAll(".mo-tab").forEach((button) => {
    const selected = button.dataset.tab === tab;
    button.classList.toggle("is-active", selected);
    button.setAttribute("aria-selected", String(selected));
    button.tabIndex = selected ? 0 : -1;
  });
}

async function refreshCounts() {
  const groups = {};
  ORDER_TABS.filter((entry) => entry.value === "pending" || entry.value === "to-receive").forEach((entry) => { groups[entry.value] = entry.statuses; });
  const { counts } = await getMyOrderCounts(groups);
  Object.entries(counts).forEach(([name, value]) => {
    const badge = document.querySelector("#tab-" + name + " .mo-count");
    if (!badge) return;
    badge.textContent = String(value);
    badge.hidden = value === 0;
    badge.setAttribute("aria-label", value + " orders");
  });
}

function selectTab(value) {
  tab = value;
  paintTabs();
  const url = value === "all" ? window.location.pathname : window.location.pathname + "?tab=" + value;
  window.history.replaceState(null, "", url);
  pager.reset();
}

async function handleReceived(order, button) {
  if (!window.confirm("Confirm that you received this order?")) return;
  button.disabled = true;
  const { error } = await confirmOrderReceived(order.id);
  if (error) {
    button.disabled = false;
    showToast(error);
    return;
  }
  showToast("Thank you! Your order is marked as received.");
  refreshCounts();
  pager.reset();
}

// ---------- Loading ----------

async function fetchPage({ from, limit }) {
  const entry = ORDER_TABS.find((item) => item.value === tab);
  const result = await getMyOrders({ statuses: entry.statuses, from, limit });
  if (result.error) return { items: [], hasMore: false, error: result.error };

  const ids = result.orders.map((order) => order.id);
  const { itemsByOrder } = await getOrderItems(ids);

  // Reviews are only needed for delivered orders
  const deliveredItemIds = result.orders
    .filter((order) => order.status === "delivered")
    .flatMap((order) => (itemsByOrder[order.id] || []).map((item) => item.id));
  const { reviewsByItem } = await getMyReviewsForItems(deliveredItemIds);

  const orders = result.orders.map((order) => ({ ...order, items: itemsByOrder[order.id] || [], reviewsByItem }));
  return { items: orders, hasMore: result.hasMore, error: null };
}

async function init() {
  // Admins do not shop: they are sent to their own page
  const profile = await setupPage([ROLES.BUYER, ROLES.ARTIST]);
  if (!profile) return;

  $("shop-link").href = ROUTES.shop;
  const wanted = new URLSearchParams(window.location.search).get("tab");
  if (ORDER_TABS.some((entry) => entry.value === wanted)) tab = wanted;

  buildTabs();
  paintTabs();

  pager = createPager({
    listElement: $("order-list"),
    statusElement: $("list-status"),
    errorElement: $("list-error"),
    moreButton: $("more-button"),
    pageSize: PAGE_SIZE.orders,
    fetchPage,
    renderItem: (order) => createOrderCard(order, { onReceived: handleReceived }),
    emptyText: "",
    countText: () => "",
  });

  // The pager writes its message here; keep it as the "nothing here" text for empty tabs
  const observer = new MutationObserver(() => {
    if ($("order-list").children.length === 0 && $("list-status").textContent === "" && !$("list-error").textContent) {
      $("list-status").textContent = EMPTY_TEXT[tab];
    }
  });
  observer.observe($("list-status"), { childList: true, characterData: true, subtree: true });

  refreshCounts();
  window.addEventListener("orders-changed", refreshCounts);
  await pager.reset();
}

init();
