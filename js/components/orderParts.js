// ============================================================
// Small pieces shared by the order pages (checkout, confirmation, My Orders, artist Orders).
// textContent is used everywhere so names and notes can never inject HTML.
// ============================================================
import { isSafeImageUrl } from "./artworkCard.js";
import { getArtworkThumbUrl } from "../services/artworkService.js";
import { formatPrice } from "../utils/formatters.js";

// A list of the items in an order: picture, title, quantity and price.
// items: rows from order_items (title, unit_price, quantity, image_path).
export function createItemList(items) {
  const list = document.createElement("ul");
  list.className = "order-items";

  items.forEach((item) => {
    const row = document.createElement("li");

    const imageUrl = getArtworkThumbUrl(item);
    if (isSafeImageUrl(imageUrl)) {
      const image = document.createElement("img");
      image.src = imageUrl;
      image.alt = "";
      image.loading = "lazy";
      image.className = "order-item-image";
      row.appendChild(image);
    }

    const text = document.createElement("div");
    const title = document.createElement("p");
    title.className = "order-item-title";
    title.textContent = item.title;
    const detail = document.createElement("p");
    detail.textContent = item.quantity + " x " + formatPrice(item.unit_price) + " = " + formatPrice(item.quantity * item.unit_price);
    text.append(title, detail);
    row.appendChild(text);

    list.appendChild(row);
  });
  return list;
}

// "Label: value" line.
export function createLine(label, value) {
  const line = document.createElement("p");
  const strong = document.createElement("strong");
  strong.textContent = label + ": ";
  line.append(strong, value);
  return line;
}

// The delivery address as one readable text.
export function formatAddress(order) {
  return order.recipient_name + ", " + order.contact_phone + ". " +
    order.address_line + ", " + order.city + ", " + order.province + " " + order.postal_code + ".";
}
