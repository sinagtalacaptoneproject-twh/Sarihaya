// ============================================================
// Artist dashboard (artists only):
//   - shop setup checklist, artwork totals, things waiting for the artist
//   - sales overview (this month, payments received/waiting, 6-month chart)
//   - orders to confirm and payments to record (done right here)
//   - stock alerts, commission switch, review summary
// Each section loads on its own, so one failure never hides the rest, and shows a "Try again" button.
// ============================================================
import { setupPage } from "../components/pageSetup.js";
import { starsText } from "../components/rating.js";
import { getMyArtworkTotals, getLowStockArtworks } from "../services/artworkService.js";
import { getNewOrderCount, getArtistOrderOverview, setOrderStatus, markOrderPaid } from "../services/orderService.js";
import { getUnansweredReviewCount, getArtistRatingSummary, getArtistReviews } from "../services/reviewService.js";
import { getPendingCommissionCount } from "../services/commissionService.js";
import { getUnreadCount } from "../services/messageService.js";
import { getMyArtistProfile, setOpenForCommission } from "../services/artistProfileService.js";
import { summarizeOrders } from "../utils/orderSummary.js";
import { formatPrice, formatDate } from "../utils/formatters.js";
import { ROLES, ROUTES, LOW_STOCK_THRESHOLD, PAYMENT_METHOD_LABELS, getArtistPublicUrl } from "../config/constants.js";

const $ = (id) => document.getElementById(id);
const SHOWN_ROWS = 3; // how many orders each "to do" list shows (the rest are on the Orders page)

let profile = null; // the logged-in artist
// What the setup checklist needs. total: number (or false if it failed). artistProfile:
// undefined = still loading, false = failed, null = no public profile saved yet, object = the profile.
const setup = { total: undefined, artistProfile: undefined };

// Small helper to build an element.
function el(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text) element.textContent = text;
  return element;
}

// Show an error in a status line with a "Try again" button that loads that section again.
function showError(statusElement, message, retry) {
  statusElement.replaceChildren(message + " ");
  const button = el("button", "dash-retry", "Try again");
  button.type = "button";
  button.addEventListener("click", () => {
    statusElement.textContent = "Loading...";
    retry();
  });
  statusElement.appendChild(button);
}

// ---------- Shop setup checklist ----------

function renderSetup() {
  // Wait until both the artwork count and the public profile have answered
  if (setup.total === undefined || setup.artistProfile === undefined) return;

  const details = setup.artistProfile || {};
  const items = [];
  if (typeof setup.total === "number") {
    items.push({ done: setup.total > 0, label: "Upload your first artwork", href: ROUTES.addArtwork });
  }
  if (setup.artistProfile !== false) {
    items.push(
      { done: Boolean(details.avatar_url || details.avatar_path), label: "Add a profile photo", href: ROUTES.artistEditProfile },
      { done: Boolean(details.bio), label: "Write your bio", href: ROUTES.artistEditProfile },
      { done: Boolean(details.location), label: "Add your location", href: ROUTES.artistEditProfile },
      { done: Boolean(details.specialty), label: "Tell buyers your specialty", href: ROUTES.artistEditProfile }
    );
  }

  const missing = items.filter((item) => !item.done);
  $("setup-section").hidden = items.length === 0 || missing.length === 0;
  if (missing.length === 0) return;

  $("setup-progress").textContent =
    (items.length - missing.length) + " of " + items.length + " steps done. A complete shop helps buyers trust and remember your work.";

  $("setup-list").replaceChildren(...items.map((item) => {
    const li = el("li", "dash-setup-item" + (item.done ? " dash-setup-item--done" : ""));
    li.appendChild(el("span", "dash-setup-state", item.done ? "Done" : "To do"));
    if (item.done) {
      li.appendChild(el("span", "dash-setup-label", item.label));
    } else {
      const link = el("a", "dash-setup-label", item.label);
      link.href = item.href;
      li.appendChild(link);
    }
    return li;
  }));
}

// ---------- Artwork totals ----------

async function loadTotals() {
  const message = $("stats-message");
  const { total, published, error } = await getMyArtworkTotals();

  if (error) {
    showError(message, error, loadTotals);
    setup.total = false;
    renderSetup();
    return;
  }
  $("stat-total").textContent = total;
  $("stat-published").textContent = published;
  $("stat-drafts").textContent = total - published;
  $("drafts-link").hidden = total - published === 0;
  message.textContent = "";

  setup.total = total;
  renderSetup();
}

// ---------- Waiting for You ----------

// Fill one card. notes = { none, one, many } are the sentences shown under the title.
function showTask(name, count, notes) {
  document.getElementById("task-" + name + "-count").textContent = count;
  document.getElementById("task-" + name + "-note").textContent =
    count === 0 ? notes.none : count === 1 ? notes.one : notes.many;
  document.getElementById("task-" + name).classList.toggle("dash-task--active", count > 0);
}

async function loadTasks() {
  // These never throw: they return 0 when something goes wrong.
  const [orders, commissions, reviews, messages] = await Promise.all([
    getNewOrderCount(),
    getPendingCommissionCount(),
    getUnansweredReviewCount(),
    getUnreadCount(),
  ]);

  showTask("orders", orders, {
    none: "No new orders right now.",
    one: "1 order is waiting for you to confirm.",
    many: orders + " orders are waiting for you to confirm.",
  });
  showTask("commissions", commissions, {
    none: "No requests waiting for an answer.",
    one: "1 request is waiting for your answer.",
    many: commissions + " requests are waiting for your answer.",
  });
  showTask("reviews", reviews, {
    none: "You have replied to every review.",
    one: "1 review is waiting for your reply.",
    many: reviews + " reviews are waiting for your reply.",
  });
  showTask("messages", messages, {
    none: "No unread messages.",
    one: "1 message is waiting for you.",
    many: messages + " messages are waiting for you.",
  });
}

// ---------- Sales overview, orders to confirm, payments to record ----------

// One order in a "to do" list, with one action button.
function createOrderRow(order, buttonText, onClick) {
  const row = el("li", "dash-row");

  const text = el("div", "dash-row-text");
  text.appendChild(el("p", "dash-row-title", (order.buyer_name || "A customer") + " · Order " + order.order_number));
  text.appendChild(el("p", "dash-row-meta",
    formatPrice(order.total) + " · " + (PAYMENT_METHOD_LABELS[order.payment_method] || order.payment_method) +
    " · " + formatDate(String(order.placed_at).slice(0, 10))));

  const button = el("button", "btn btn-secondary dash-small-btn", buttonText);
  button.type = "button";
  button.setAttribute("aria-label", buttonText + ", order " + order.order_number);
  button.addEventListener("click", () => onClick(order, button));

  row.append(text, button);
  return row;
}

// Run an order action (confirm / mark as paid), then refresh the numbers on this page.
async function runOrderAction(button, action, successMessage) {
  const message = $("action-message");
  message.classList.remove("is-error");
  message.textContent = "";
  button.disabled = true;

  const { error } = await action();
  if (error) {
    button.disabled = false;
    message.classList.add("is-error");
    message.textContent = error;
    return;
  }
  message.textContent = successMessage;
  await Promise.all([loadOrders(), loadTasks()]);
}

function handleConfirm(order, button) {
  return runOrderAction(button, () => setOrderStatus(order.id, "confirmed"), "Order " + order.order_number + " confirmed. The customer can now see it.");
}

function handlePaid(order, button) {
  if (!window.confirm("Mark order " + order.order_number + " as paid?")) return;
  return runOrderAction(button, () => markOrderPaid(order.id), "Payment for order " + order.order_number + " recorded.");
}

// Fill one of the two lists (confirm / record). noun: "new order" or "payment".
function renderOrderList(name, orders, empty, buttonText, onClick) {
  const message = $(name + "-message");
  const list = $(name + "-list");

  list.replaceChildren(...orders.slice(0, SHOWN_ROWS).map((order) => createOrderRow(order, buttonText, onClick)));

  if (orders.length === 0) {
    message.textContent = empty;
    return;
  }
  message.replaceChildren(orders.length > SHOWN_ROWS
    ? "Showing " + SHOWN_ROWS + " of " + orders.length + ". "
    : orders.length + (orders.length === 1 ? " order:" : " orders:") + " ");
  if (orders.length > SHOWN_ROWS) {
    const link = el("a", "", "See all orders");
    link.href = ROUTES.artistOrders;
    message.appendChild(link);
  }
}

function renderChart(months) {
  const biggest = Math.max(...months.map((month) => month.total), 1);

  $("sales-chart").replaceChildren(...months.map((month) => {
    const row = el("li", "dash-chart-row");

    const label = el("span", "dash-chart-label");
    label.append(el("span", "", month.label)); // short name for the eyes
    label.appendChild(el("span", "visually-hidden", " (" + month.fullLabel + ")"));

    const track = el("span", "dash-chart-track");
    track.setAttribute("aria-hidden", "true");
    const bar = el("span", "dash-chart-bar");
    bar.style.width = (month.total > 0 ? Math.max((month.total / biggest) * 100, 2) : 0) + "%";
    track.appendChild(bar);

    const value = el("span", "dash-chart-value", formatPrice(month.total));
    value.appendChild(el("span", "visually-hidden", ", " + month.orders + (month.orders === 1 ? " order" : " orders")));

    row.append(label, track, value);
    return row;
  }));
}

async function loadOrders() {
  const { orders, error } = await getArtistOrderOverview();

  if (error) {
    showError($("sales-message"), error, loadOrders);
    $("sales-body").hidden = true;
    $("confirm-message").textContent = error;
    $("record-message").textContent = error;
    return;
  }

  const summary = summarizeOrders(orders);

  // Sales overview
  if (orders.length === 0) {
    $("sales-message").textContent = "No orders yet. Your sales will show here once a customer places an order.";
    $("sales-body").hidden = true;
  } else {
    $("sales-message").textContent = "";
    $("sales-body").hidden = false;
    $("sales-month").textContent = formatPrice(summary.salesThisMonth);
    $("sales-month-orders").textContent = "(" + summary.ordersThisMonth + (summary.ordersThisMonth === 1 ? " order)" : " orders)");
    $("sales-earned").textContent = formatPrice(summary.earned);
    $("sales-awaiting").textContent = formatPrice(summary.awaitingPayment);
    renderChart(summary.months);
  }

  // The two "to do" lists
  renderOrderList("confirm", summary.toConfirm, "No new orders to confirm. Nice work!", "Confirm order", handleConfirm);
  renderOrderList("record", summary.toRecord, "No payments to record right now.", "Mark as paid", handlePaid);
}

// ---------- Stock alerts ----------

// Build one stock alert: the artwork name, a status pill (always words, never colour alone)
// and a button that opens the edit page so the artist can restock.
function createAlertItem(artwork) {
  const outOfStock = artwork.stock <= 0;

  const item = el("li", "dash-alert " + (outOfStock ? "dash-alert--out" : "dash-alert--low"));

  const text = el("div", "dash-alert-text");
  text.append(
    el("p", "dash-alert-title", artwork.title),
    el("p", "dash-alert-note", outOfStock ? "Buyers cannot buy it." : "Time to restock!")
  );

  const pill = el("span", "dash-pill " + (outOfStock ? "dash-pill--out" : "dash-pill--low"),
    outOfStock ? "Out of stock" : "Only " + artwork.stock + " left");

  const link = el("a", "btn btn-secondary dash-small-btn", "Restock");
  link.href = ROUTES.editArtwork + "?id=" + encodeURIComponent(artwork.id);
  link.setAttribute("aria-label", "Restock " + artwork.title);

  item.append(text, pill, link);
  return item;
}

// Stock alerts (published artworks with 3 or fewer left)
async function loadStockAlerts() {
  const alertsMessage = $("alerts-message");
  const { artworks: lowStock, error } = await getLowStockArtworks();

  if (error) {
    showError(alertsMessage, error, loadStockAlerts);
    return;
  }
  $("alerts-list").replaceChildren(...lowStock.map(createAlertItem));
  alertsMessage.textContent = lowStock.length === 0
    ? "All good! None of your published artworks are running low (alerts start at " + LOW_STOCK_THRESHOLD + " or fewer)."
    : lowStock.length + (lowStock.length === 1 ? " artwork needs" : " artworks need") + " attention:";
}

// ---------- Reviews ----------

function shorten(text, length) {
  return text.length > length ? text.slice(0, length).trimEnd() + "…" : text;
}

async function loadReviews() {
  const message = $("reviews-message");
  const [summary, latest] = await Promise.all([
    getArtistRatingSummary(profile.id),
    getArtistReviews({ artistId: profile.id, onlyUnanswered: true, limit: 1 }),
  ]);

  if (summary.error) {
    showError(message, summary.error, loadReviews);
    return;
  }
  message.textContent = "";
  $("reviews-body").hidden = false;

  $("rating-number").textContent = summary.count === 0 ? "–" : summary.average.toFixed(1);
  $("rating-stars").textContent = summary.count === 0 ? "" : starsText(summary.average);
  $("rating-count").textContent = summary.count === 0
    ? "No reviews yet. Customers can review an artwork after it is delivered."
    : "Average rating out of 5, from " + summary.count + (summary.count === 1 ? " review." : " reviews.");

  // The newest review that still needs a reply (the latest call fails quietly: the rating still shows)
  const review = !latest.error && latest.reviews.length > 0 ? latest.reviews[0] : null;
  $("latest-review").hidden = !review;
  if (review) {
    const words = (review.title ? review.title + ": " : "") + (review.body || "");
    $("latest-review-text").textContent = "“" + shorten(words.trim() || "(rating only)", 140) + "”";
    $("latest-review-meta").textContent =
      (review.reviewer_name || "Customer") + " on " + (review.artwork_title || "your artwork") + " · " + review.rating + " out of 5";
    $("latest-review-link").href = ROUTES.artistReviews;
  }
}

// ---------- Public profile: commission switch and the setup checklist ----------

function describeCommissions(open) {
  return open
    ? "Customers can send you commission requests from your portfolio."
    : "You are not taking commissions. Customers cannot send you requests.";
}

async function loadArtistProfile() {
  const note = $("commission-note");
  const { profile: row, error } = await getMyArtistProfile();

  if (error) {
    showError(note, error, loadArtistProfile);
    setup.artistProfile = false;
    renderSetup();
    return;
  }
  setup.artistProfile = row;
  renderSetup();

  const open = Boolean(row && row.open_for_commission);
  $("commission-switch").checked = open;
  $("commission-switch").disabled = false;
  note.classList.remove("is-error");
  note.textContent = describeCommissions(open);
}

async function handleCommissionSwitch(event) {
  const toggle = event.target;
  const note = $("commission-note");
  const wanted = toggle.checked;

  toggle.disabled = true;
  const { error } = await setOpenForCommission(wanted);
  toggle.disabled = false;

  if (error) {
    toggle.checked = !wanted; // put the switch back
    note.classList.add("is-error");
    note.textContent = error;
    return;
  }
  note.classList.remove("is-error");
  note.textContent = describeCommissions(wanted);
}

// ---------- Start ----------

async function init() {
  // Buyers and admins are redirected to their own pages
  profile = await setupPage([ROLES.ARTIST]);
  if (!profile) return;

  $("user-name").textContent = profile.full_name || profile.email;

  $("add-link").href = ROUTES.addArtwork;
  $("drafts-link").href = ROUTES.myArtworks;
  $("my-artworks-link").href = ROUTES.myArtworks;
  $("orders-link").href = ROUTES.artistOrders;
  $("edit-profile-link").href = ROUTES.artistEditProfile;
  const publicProfileLink = $("public-profile-link");
  if (publicProfileLink) publicProfileLink.href = getArtistPublicUrl(profile.id);
  $("task-orders").href = ROUTES.artistOrders;
  $("task-commissions").href = ROUTES.artistCommissionInbox;
  $("task-reviews").href = ROUTES.artistReviews;
  $("task-messages").href = ROUTES.inbox;

  $("commission-switch").addEventListener("change", handleCommissionSwitch);

  // Every section loads at the same time, so the page fills in faster
  await Promise.all([loadTotals(), loadTasks(), loadOrders(), loadStockAlerts(), loadReviews(), loadArtistProfile()]);
}

init();