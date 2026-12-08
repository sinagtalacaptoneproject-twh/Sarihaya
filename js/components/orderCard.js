// ============================================================
// One order as a card (My Orders and the "order placed" page):
// the shop, where the order is, the items, the total and the next thing to do.
// textContent is used everywhere so names can never inject HTML.
// ============================================================
import { isSafeImageUrl } from "./artworkCard.js";
import { starsText } from "./rating.js";
import { getArtworkThumbUrl } from "../services/artworkService.js";
import { formatPrice, formatDate } from "../utils/formatters.js";
import { getOrderStage, getStageBadge } from "../utils/orderStages.js";
import { ROUTES } from "../config/constants.js";


function el(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text) element.textContent = text;
  return element;
}

function trackUrl(order, goTo) {
  return ROUTES.orderDetail + "?id=" + encodeURIComponent(order.id) + (goTo ? "&tab=" + goTo : "");
}

export function createOrderCard(order, { onReceived } = {}) {
  const stage = getOrderStage(order.status);
  const items = order.items || [];
  const card = el("li", "mo-card mo-card--" + stage);

  // Header: the shop, the order number and where the order is
  const head = el("div", "mo-card-head");
  const shop = el("p", "mo-shop-name");
  shop.append((order.artist_name || "The artist") + "’s Shop");
  const number = el("span", "mo-order-no", "Order " + order.order_number + " · " + formatDate(String(order.placed_at).slice(0, 10)));
  const badge = el("span", "mo-badge mo-badge--" + stage, getStageBadge(order).toUpperCase());
  head.append(el("div", "", ""), badge);
  head.firstElementChild.append(shop, number);
  card.appendChild(head);

  // Items
  const list = el("ul", "mo-items");
  items.forEach((item) => {
    const row = el("li", "mo-item");
    const thumb = el("span", "mo-thumb");
    const url = getArtworkThumbUrl(item);
    if (isSafeImageUrl(url)) {
      const image = document.createElement("img");
      image.src = url;
      image.alt = "";
      image.loading = "lazy";
      thumb.appendChild(image);
    }
    const text = el("span", "mo-item-text");
    text.append(el("strong", "", item.title), el("span", "", "By " + (order.artist_name || "the artist") + " · Qty " + item.quantity));
    const price = el("span", "mo-item-price", formatPrice(item.unit_price * item.quantity));
    row.append(thumb, text, price);

    // Delivered orders: each item shows its review state
    if (order.status === "delivered") {
      const review = (order.reviewsByItem || {})[item.id];
      const rate = el("span", "mo-rate");
      if (review) {
        const stars = el("span", "mo-stars", starsText(review.rating));
        stars.setAttribute("aria-hidden", "true");
        const label = el("span", "visually-hidden", "Rated " + review.rating + " out of 5");
        rate.append(stars, label, " " + Number(review.rating).toFixed(1));
        rate.classList.add("is-rated");
      } else {
        const link = el("a", "mo-rate-link", "★ To rate");
        link.href = trackUrl(order, "review") + "&item=" + encodeURIComponent(item.id);
        link.setAttribute("aria-label", "Rate " + item.title);
        rate.appendChild(link);
      }
      row.appendChild(rate);
    }
    list.appendChild(row);
  });
  card.appendChild(list);

  // Footer: total + the next thing to do
  const foot = el("div", "mo-card-foot");
  const pieces = items.reduce((sum, item) => sum + item.quantity, 0);
  const total = el("p", "mo-total");
  total.append(el("span", "", pieces + (pieces === 1 ? " item" : " items") + " · Order total"), el("strong", "", formatPrice(order.total)));

  const actions = el("div", "mo-actions");
  if (order.status === "shipped" && onReceived) {
    const received = el("button", "ord-btn ord-btn--solid", "I received my order");
    received.type = "button";
    received.addEventListener("click", () => onReceived && onReceived(order, received));
    actions.appendChild(received);
  } else if (order.status === "delivered") {
    const unrated = items.filter((item) => !(order.reviewsByItem || {})[item.id]).length;
    if (unrated > 0) {
      const rate = el("a", "ord-btn ord-btn--solid", unrated === 1 ? "Rate your item" : "Rate " + unrated + " items");
      rate.href = trackUrl(order, "review");
      actions.appendChild(rate);
    }
  }
  const track = el("a", "ord-btn ord-btn--outline", "Track order");
  track.href = trackUrl(order);
  actions.appendChild(track);

  foot.append(total, actions);
  card.appendChild(foot);
  return card;
}

