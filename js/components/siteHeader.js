// ============================================================
// Site header (brand, search, menu, account buttons) and footer.
// Works for visitors AND logged-in users:
//   - visitors see: Log in, Create account
//   - logged-in users see: Cart, Messages, Profile, Log Out (plus dashboards for artists/admins)
// Fills <header id="site-header"> and adds a footer at the end of the page.
// ============================================================
import { ROUTES, ROLES, SITE_NAME } from "../config/constants.js";
import { getUnreadCount } from "../services/messageService.js";
import { getLowStockArtworks } from "../services/artworkService.js";
import { getCartCount } from "../services/cartService.js";
import { getPendingCommissionCount } from "../services/commissionService.js";
import { getNewOrderCount } from "../services/orderService.js";
import { getUnansweredReviewCount } from "../services/reviewService.js";

const FONTS_URL =
  "https://fonts.googleapis.com/css2?family=Archivo+Black&family=Poppins:wght@400;500;600;700&display=swap";

// Load the website fonts once (the page still works with normal fonts if this fails).
function ensureFonts() {
  if (document.getElementById("site-fonts")) return;
  const link = document.createElement("link");
  link.id = "site-fonts";
  link.rel = "stylesheet";
  link.href = FONTS_URL;
  document.head.appendChild(link);
}

// Small helper to build an element: el("a", { href: "/x", class: "btn" }, "Text")
function el(tag, attributes = {}, text = "") {
  const element = document.createElement(tag);
  Object.entries(attributes).forEach(([name, value]) => element.setAttribute(name, value));
  if (text) element.textContent = text;
  return element;
}

// profile: the logged-in user's profile, or null for a visitor.
// currentHref: which menu link to mark as the current page (defaults to the page's own address).
export function renderSiteHeader(profile, currentHref = window.location.pathname) {
  const header = document.getElementById("site-header");
  if (!header) return;

  ensureFonts();
  // Page titles look like "Shop | SomeName": make sure the name is the one in constants.js
  document.title = document.title.replace(/\|.*$/, "| " + SITE_NAME);

  // ----- Top row: brand, search, account actions -----
  const top = el("div", { class: "header-top" });

  const brand = el("a", { class: "brand", href: ROUTES.home });
  const logo = el("img", { class: "brand-logo", src: new URL("../../assets/images/logo.svg", import.meta.url).pathname, alt: "" });
  brand.append(logo, el("span", { class: "brand-name" }, SITE_NAME));
  brand.setAttribute("aria-label", SITE_NAME + " home");
  top.appendChild(brand);

  // Search sends the visitor to the Shop with the search words
  const search = el("form", { class: "header-search", role: "search", method: "get", action: ROUTES.shop });
  const searchLabel = el("label", { class: "visually-hidden", for: "header-search-input" }, "Search artworks and crafts");
  const searchInput = el("input", { type: "search", id: "header-search-input", name: "q", placeholder: "Search artworks and crafts", autocomplete: "off" });
  const searchButton = el("button", { type: "submit", class: "btn btn-accent" }, "Search");
  search.append(searchLabel, searchInput, searchButton);
  top.appendChild(search);

  const actions = el("div", { class: "header-actions" });
  const anchors = {};

  if (profile) {
    if (profile.role === ROLES.BUYER || profile.role === ROLES.ARTIST) {
      anchors.cart = el("a", { class: "header-link", href: ROUTES.cart }, "Cart");
      anchors.messages = el("a", { class: "header-link", href: ROUTES.inbox }, "Messages");
      actions.append(anchors.cart, el("a", { class: "header-link", href: ROUTES.myOrders }, "My Orders"), anchors.messages);
    }
    if (profile.role === ROLES.BUYER) {
      actions.appendChild(el("a", { class: "header-link", href: ROUTES.myCommissions }, "My Commissions"));
    }
    actions.appendChild(el("a", { class: "header-link", href: ROUTES.profile }, "Profile"));
    actions.appendChild(el("button", { type: "button", id: "logout-button", class: "btn btn-secondary" }, "Log Out"));
  } else {
    actions.appendChild(el("a", { class: "btn btn-secondary", href: ROUTES.login }, "Log in"));
    actions.appendChild(el("a", { class: "btn btn-accent", href: ROUTES.register }, "Create account"));
  }
  top.appendChild(actions);

  // ----- Menu row -----
  const links = [
    { label: "Home", href: ROUTES.home },
    { label: "Shop", href: ROUTES.shop },
    { label: "Artists", href: ROUTES.artists },
    { label: "About", href: ROUTES.about },
  ];
  if (profile && profile.role === ROLES.ARTIST) {
    links.push({ label: "Artist Dashboard", href: ROUTES.artistDashboard, kind: "stock" });
    links.push({ label: "Orders", href: ROUTES.artistOrders, kind: "orders" });
    links.push({ label: "Reviews", href: ROUTES.artistReviews, kind: "reviews" });
    links.push({ label: "Commission Requests", href: ROUTES.artistCommissions, kind: "commissions" });
  }
  if (profile && profile.role === ROLES.ADMIN) {
    links.push({ label: "Admin Dashboard", href: ROUTES.adminDashboard });
    links.push({ label: "Seller Applications", href: ROUTES.adminApplications });
  }

  const nav = el("nav", { class: "main-nav", "aria-label": "Main" });
  const list = el("ul");
  links.forEach((link) => {
    const item = el("li");
    const anchor = el("a", { href: link.href }, link.label);
    if (link.href === currentHref) anchor.setAttribute("aria-current", "page");
    if (link.kind) anchors[link.kind] = anchor;
    item.appendChild(anchor);
    list.appendChild(item);
  });
  nav.appendChild(list);

  header.replaceChildren(top, nav);

  // Counts load after the header is shown (they fail silently)
  if (anchors.cart) {
    showCartCount(anchors.cart);
    // Update the count whenever the cart changes (add, remove, quantity change)
    window.addEventListener("cart-changed", () => showCartCount(anchors.cart));
  }
  if (anchors.messages) showUnreadCount(anchors.messages);
  if (anchors.stock) showStockAlerts(anchors.stock);
  if (anchors.reviews) {
    showReviewCount(anchors.reviews);
    // Update the count after the artist replies to a review
    window.addEventListener("reviews-changed", () => showReviewCount(anchors.reviews));
  }
  if (anchors.orders) {
    showOrderCount(anchors.orders);
    // Update the count after the artist answers an order
    window.addEventListener("orders-changed", () => showOrderCount(anchors.orders));
  }
  if (anchors.commissions) {
    showCommissionCount(anchors.commissions);
    // Update the count after the artist answers a request
    window.addEventListener("commissions-changed", () => showCommissionCount(anchors.commissions));
  }
}

// Add a simple footer at the end of the page (once).
export function renderSiteFooter() {
  if (document.getElementById("site-footer")) return;

  const footer = el("footer", { id: "site-footer", class: "site-footer" });
  const inner = el("div", { class: "footer-inner" });

  const about = el("div");
  about.appendChild(el("p", { class: "footer-brand" }, SITE_NAME));
  about.appendChild(el("p", {}, "A marketplace for Filipino artists with disabilities."));

  const nav = el("nav", { "aria-label": "Footer" });
  const list = el("ul");
  [
    ["Home", ROUTES.home],
    ["Shop", ROUTES.shop],
    ["Artists", ROUTES.artists],
    ["About", ROUTES.about],
  ].forEach(([label, href]) => {
    const item = el("li");
    item.appendChild(el("a", { href }, label));
    list.appendChild(item);
  });
  nav.appendChild(list);

  inner.append(about, nav);
  footer.append(inner, el("p", { class: "footer-copy" }, "© " + new Date().getFullYear() + " " + SITE_NAME));
  document.body.appendChild(footer);
}

// Show the number of items in the cart, e.g. "Cart (2)". Fails silently.
async function showCartCount(anchor) {
  try {
    const count = await getCartCount();
    anchor.textContent = count > 0 ? "Cart (" + count + ")" : "Cart";
    anchor.setAttribute("aria-label", count > 0 ? "Cart, " + count + (count === 1 ? " item" : " items") : "Cart, empty");
  } catch (error) {
    console.error("Could not load cart count:", error);
  }
}

// Add the unread count to the Messages link, e.g. "Messages (2)". Fails silently.
async function showUnreadCount(anchor) {
  try {
    const count = await getUnreadCount();
    if (count > 0) {
      anchor.textContent = "Messages (" + count + ")";
      anchor.setAttribute("aria-label", "Messages, " + count + " unread");
    }
  } catch (error) {
    console.error("Could not load unread count:", error);
  }
}

// Add the number of low/out-of-stock artworks to the artist's dashboard link. Fails silently.
async function showStockAlerts(anchor) {
  try {
    const { artworks } = await getLowStockArtworks();
    if (artworks.length > 0) {
      anchor.textContent = "Artist Dashboard (" + artworks.length + " stock alert" + (artworks.length === 1 ? ")" : "s)");
      anchor.setAttribute("aria-label", "Artist Dashboard, " + artworks.length + " artworks need restocking");
    }
  } catch (error) {
    console.error("Could not load stock alerts:", error);
  }
}

// Show how many commission requests wait for the artist's answer, e.g. "Commission Requests (2 new)".
async function showCommissionCount(anchor) {
  try {
    const count = await getPendingCommissionCount();
    anchor.textContent = count > 0 ? "Commission Requests (" + count + " new)" : "Commission Requests";
    anchor.setAttribute("aria-label", count > 0 ? "Commission Requests, " + count + " waiting for your answer" : "Commission Requests");
  } catch (error) {
    console.error("Could not load commission count:", error);
  }
}

// Show how many new orders wait for the artist to confirm, e.g. "Orders (2 new)".
async function showOrderCount(anchor) {
  try {
    const count = await getNewOrderCount();
    anchor.textContent = count > 0 ? "Orders (" + count + " new)" : "Orders";
    anchor.setAttribute("aria-label", count > 0 ? "Orders, " + count + " waiting for you to confirm" : "Orders");
  } catch (error) {
    console.error("Could not load order count:", error);
  }
}

// Show how many reviews wait for the artist's reply, e.g. "Reviews (3 new)".
async function showReviewCount(anchor) {
  try {
    const count = await getUnansweredReviewCount();
    anchor.textContent = count > 0 ? "Reviews (" + count + " to reply)" : "Reviews";
    anchor.setAttribute("aria-label", count > 0 ? "Reviews, " + count + " waiting for your reply" : "Reviews");
  } catch (error) {
    console.error("Could not load review count:", error);
  }
}
