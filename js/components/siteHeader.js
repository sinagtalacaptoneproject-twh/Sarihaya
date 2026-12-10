// ============================================================
// Site header (brand, search, menu, account buttons) and footer.
// Works for visitors AND logged-in users:
//   - visitors see: Log in, Create account
//   - logged-in users see: Cart, Messages, Profile, Log Out (plus dashboards for artists/admins)
// Fills <header id="site-header"> and adds a footer at the end of the page.
// ============================================================
import "../utils/fieldErrors.js";
import { ROUTES, ROLES, SITE_NAME, ADMIN_LINKS, getArtistPublicUrl } from "../config/constants.js";
import { isSafeImageUrl } from "./artworkCard.js";
import { getMyUserProfile } from "../services/userProfileService.js";
import { getMyArtistProfile } from "../services/artistProfileService.js";
import { getUnreadCount } from "../services/messageService.js";
import { getLowStockArtworks } from "../services/artworkService.js";
import { getCartCount } from "../services/cartService.js";
import { getPendingCommissionCount } from "../services/commissionService.js";
import { getNewOrderCount } from "../services/orderService.js";
import { getUnansweredReviewCount } from "../services/reviewService.js";
import { validateEmail } from "../utils/validators.js";
import { subscribeToNewsletter } from "../services/newsletterService.js";
import { setupLogoutButton } from "./logoutButton.js";

const FONTS_URL =
  "https://fonts.googleapis.com/css2?family=Archivo+Black&family=Poppins:wght@400;500;600;700;800&display=swap";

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

// Inline SVG icons (stroke-based, matching the reference navbar)
const ICONS = {
  search:
    '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"></circle><line x1="20" y1="20" x2="16.2" y2="16.2"></line></svg>',
  cart:
    '<svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="20" r="1.4"></circle><circle cx="18" cy="20" r="1.4"></circle><path d="M2.5 3.5h2.7l2.2 11.2a1.5 1.5 0 0 0 1.5 1.2h9.3a1.5 1.5 0 0 0 1.4-1.1l1.7-6.8H6.1"></path></svg>',
  user:
    '<svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"></circle><path d="M4.5 20a7.5 7.5 0 0 1 15 0"></path></svg>',
  back:
    '<svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="20" y1="12" x2="4.5" y2="12"></line><polyline points="11 5 4.5 12 11 19"></polyline></svg>',
  menu:
    '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="4" y1="7" x2="20" y2="7"></line><line x1="4" y1="12" x2="20" y2="12"></line><line x1="4" y1="17" x2="20" y2="17"></line></svg>',
  home:
    '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 11 12 3.8l8.5 7.2"></path><path d="M5.5 9.8V20h13V9.8"></path><path d="M10 20v-5.5h4V20"></path></svg>',
  palette:
    '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a9 9 0 1 0 0 18c1.4 0 2-.9 2-1.8 0-1.3-1-1.6-1-2.7 0-1 .8-1.5 1.8-1.5H17a4 4 0 0 0 4-4c0-4-4-8-9-8Z"></path><circle cx="7.6" cy="11" r="1"></circle><circle cx="10.5" cy="7.3" r="1"></circle><circle cx="15" cy="7.8" r="1"></circle></svg>',
  grid:
    '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><rect x="4" y="4" width="6.5" height="6.5" rx="1.2"></rect><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.2"></rect><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.2"></rect><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.2"></rect></svg>',
  box:
    '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 20.5 7.5v9L12 21l-8.5-4.5v-9L12 3Z"></path><path d="M3.8 7.7 12 12l8.2-4.3"></path><path d="M12 12v9"></path></svg>',
  chat:
    '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.5 12a8 8 0 0 1-11.7 7.1L3.5 20.5l1.4-4.9A8 8 0 1 1 20.5 12Z"></path></svg>',
  close:
    '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>',
};

// Compare two addresses by their path only, ignoring ".html", "index" and trailing slashes,
// so /pages/artist/my-artworks (dev server) and /pages/artist/my-artworks.html count as the same page.
function samePage(a, b) {
  if (!a || !b) return false;
  const clean = (address) =>
    new URL(address, window.location.origin).pathname.replace(/\/index\.html$/, "/").replace(/\.html$/, "").replace(/\/+$/, "");
  return clean(a) === clean(b);
}

// Where "Profile" goes. Artists manage their own profile on the Manage Profile page;
// customers and admins use the account page.
function profileHref(profile) {
  return profile && profile.role === ROLES.ARTIST ? ROUTES.artistEditProfile : ROUTES.profile;
}

// Where "Public Profile" goes: the artist's own public portfolio (display only).
function publicProfileHref(profile) {
  return profile && profile.role === ROLES.ARTIST ? getArtistPublicUrl(profile.id) : ROUTES.artists;
}

// ---------- Profile photo in the header avatars ----------
// The avatar shows the person's initial straight away; their photo replaces it once it is loaded.
// The last photo is remembered for this browser tab so it does not flash the initial on every page.
function showAvatarPhoto(url) {
  if (!isSafeImageUrl(url)) return;
  document.querySelectorAll(".header-avatar").forEach((avatar) => {
    if (avatar.querySelector("img")) return;
    const image = el("img", { class: "header-avatar-img", src: url, alt: "" });
    image.addEventListener("load", () => avatar.classList.add("has-photo"));
    avatar.appendChild(image);
  });
}

async function loadAvatarPhoto(profile) {
  const cacheKey = "sarihaya-avatar-" + profile.id;
  try {
    const cached = window.sessionStorage.getItem(cacheKey);
    if (cached) showAvatarPhoto(cached);
  } catch { /* storage can be blocked: just skip the cache */ }

  // Artists' photo is the one on their public profile; everyone else uses their personal one
  let url = null;
  if (profile.role === ROLES.ARTIST) {
    const { profile: artist } = await getMyArtistProfile();
    url = artist && artist.avatar_url;
  } else {
    const { details } = await getMyUserProfile();
    url = details && details.avatar_url;
  }
  try {
    if (isSafeImageUrl(url)) window.sessionStorage.setItem(cacheKey, url);
    else window.sessionStorage.removeItem(cacheKey);
  } catch { /* ignore */ }
  if (isSafeImageUrl(url)) {
    // A changed photo replaces the cached one
    document.querySelectorAll(".header-avatar-img").forEach((image) => { if (image.src !== url) image.src = url; });
    showAvatarPhoto(url);
  } else {
    document.querySelectorAll(".header-avatar-img").forEach((image) => image.remove());
    document.querySelectorAll(".header-avatar.has-photo").forEach((avatar) => avatar.classList.remove("has-photo"));
  }
}

// ---------- Mobile layout (phones only, 640px and narrower) ----------
// Phones get: a centered logo + menu button, a blue search bar, a slide-down menu and a bottom tab bar.
// Tablets and desktops keep the normal header (this markup is hidden above 640px in navbar.css).
// A green check badge on the Profile tab (and "Signed in as ..." in the menu) shows who is logged in.
function buildMobileChrome(profile, currentHref, options, links) {
  const signedIn = Boolean(profile);
  const isArtist = Boolean(profile && profile.role === ROLES.ARTIST);
  const isAdmin = Boolean(profile && profile.role === ROLES.ADMIN);
  const displayName = signedIn ? profile.full_name || profile.email || "your account" : "";

  // Bottom tabs
  const tabs = isAdmin
    ? [
      { label: "Dashboard", href: ROUTES.adminDashboard, icon: ICONS.grid },
      { label: "Applications", href: ROUTES.adminApplications, icon: ICONS.box },
      { label: "Users", href: ROUTES.adminUsers, icon: ICONS.user },
      { label: "Artworks", href: ROUTES.adminArtworks, icon: ICONS.palette },
    ]
    : isArtist
      ? [
        { label: "Dashboard", href: ROUTES.artistDashboard, icon: ICONS.grid },
        { label: "Artworks", href: ROUTES.myArtworks, icon: ICONS.palette },
        { label: "Orders", href: ROUTES.artistOrders, icon: ICONS.box },
        { label: "Requests", href: ROUTES.artistCommissionInbox, icon: ICONS.chat },
      ]
      : [
        { label: "Home", href: ROUTES.home, icon: ICONS.home },
        { label: "Discover", href: ROUTES.shop, icon: ICONS.search },
        { label: "Artist", href: ROUTES.artists, icon: ICONS.palette },
        { label: "Shop", href: ROUTES.cart, icon: ICONS.cart, ariaLabel: "Cart", isCart: true },
      ];
  tabs.push({
    label: signedIn ? "Profile" : "Log in",
    href: signedIn ? profileHref(profile) : ROUTES.login,
    icon: ICONS.user,
    ariaLabel: signedIn ? "Profile, signed in as " + displayName : "Log in or create account",
    isAccount: true,
  });

  const tabbar = el("nav", { class: "m-tabbar", "aria-label": "Main" });
  const tabList = el("ul");
  let cartTab = null;
  tabs.forEach((tab) => {
    const item = el("li");
    const anchor = el("a", { class: "m-tab", href: tab.href });
    if (tab.ariaLabel) anchor.setAttribute("aria-label", tab.ariaLabel);
    if (samePage(tab.href, currentHref)) anchor.setAttribute("aria-current", "page");

    const icon = el("span", { class: "m-tab-icon" });
    icon.innerHTML = tab.icon;
    if (tab.isCart) {
      icon.appendChild(el("span", { class: "header-badge", hidden: "" }));
      cartTab = anchor;
    }
    anchor.append(icon, el("span", { class: "m-tab-label" }, tab.label));
    item.appendChild(anchor);
    tabList.appendChild(item);
  });
  tabbar.appendChild(tabList);

  // Top bar: logo in the middle, menu button on the right
  const topbar = el("div", { class: "m-topbar" });
  const brand = el("a", { class: "m-brand", href: isAdmin ? ROUTES.adminDashboard : isArtist ? ROUTES.artistDashboard : ROUTES.home, "aria-label": SITE_NAME + " home" });
  brand.appendChild(el("img", {
    class: "m-brand-logo",
    src: new URL("../../assets/images/logo2.svg", import.meta.url).pathname,
    alt: "",
  }));
  const menuButton = el("button", {
    type: "button",
    class: "m-menu-btn",
    "aria-label": "Open menu",
    "aria-expanded": "false",
    "aria-controls": "mobile-menu",
  });
  menuButton.innerHTML = ICONS.menu;
  // Back arrow: hidden unless a page turns it on (the open chat on Messages)
  const backButton = el("button", { type: "button", class: "m-back-btn", "aria-label": "Back to all messages" });
  backButton.innerHTML = ICONS.back;
  topbar.append(backButton, brand, menuButton);

  // Blue search bar (customers and visitors only)
  let searchbar = null;
  let searchMenuButton = null;
  if (!isArtist && !isAdmin) {
    searchbar = el("div", { class: "m-searchbar" });
    const form = el("form", { class: "m-search", role: "search", method: "get", action: ROUTES.shop });
    searchMenuButton = el("button", { type: "button", class: "m-search-icon-btn", "aria-label": "Open menu", "aria-controls": "mobile-menu" });
    searchMenuButton.innerHTML = ICONS.menu;
    form.append(
      searchMenuButton,
      el("label", { class: "visually-hidden", for: "m-search-input" }, "Search artworks and crafts"),
      el("input", { type: "search", id: "m-search-input", class: "m-search-input", name: "q", placeholder: "Search artworks and crafts", autocomplete: "off" })
    );
    const submit = el("button", { type: "submit", class: "m-search-icon-btn", "aria-label": "Submit search" });
    submit.innerHTML = ICONS.search;
    form.appendChild(submit);
    searchbar.appendChild(form);
  }

  // Slide-down menu: who is signed in, extra links, log in / log out
  const menu = el("div", { id: "mobile-menu", class: "m-menu", hidden: "" });
  if (signedIn) {
    const status = el("p", { class: "m-menu-status" });
    const dot = el("span", { class: "header-avatar header-avatar--small", "aria-hidden": "true" }, displayName.trim().charAt(0).toUpperCase());
    const who = el("span", { class: "m-menu-status-text" });
    who.append("Signed in as ", el("strong", {}, displayName));
    status.append(dot, who);
    menu.appendChild(status);
  }

  const tabHrefs = new Set(tabs.map((tab) => tab.href));
  const menuLinks = links.filter((link) => !tabHrefs.has(link.href)).map((link) => [link.label, link.href]);
  if (profile) {
    if (profile.role === ROLES.BUYER) menuLinks.push(["My Orders", ROUTES.myOrders]);
    if (profile.role === ROLES.BUYER || profile.role === ROLES.ARTIST) menuLinks.push(["Messages", ROUTES.inbox]);
    if (profile.role === ROLES.BUYER) menuLinks.push(["My Commissions", ROUTES.myCommissions]);
  }
  if (menuLinks.length) {
    const list = el("ul", { class: "m-menu-list" });
    menuLinks.forEach(([label, href]) => {
      const item = el("li");
      item.appendChild(el("a", { class: "m-menu-link", href }, label));
      list.appendChild(item);
    });
    menu.appendChild(list);
  }
  if (signedIn) {
    menu.appendChild(el("button", { type: "button", id: "mobile-logout-button", class: "btn btn-secondary m-menu-btn-full" }, "Log Out"));
  } else if (!options.hideAccount) {
    menu.appendChild(el("a", { class: "btn btn-secondary m-menu-btn-full", href: ROUTES.login }, "Log in"));
    menu.appendChild(el("a", { class: "btn btn-accent m-menu-btn-full", href: ROUTES.register }, "Create account"));
  }

  function setOpen(open) {
    menu.hidden = !open;
    menuButton.setAttribute("aria-expanded", String(open));
    menuButton.setAttribute("aria-label", open ? "Close menu" : "Open menu");
  }
  menuButton.addEventListener("click", (event) => {
    event.stopPropagation();
    setOpen(menu.hidden);
  });
  if (searchMenuButton) {
    searchMenuButton.addEventListener("click", (event) => {
      event.stopPropagation();
      setOpen(menu.hidden);
    });
  }
  document.addEventListener("click", (event) => {
    if (!menu.hidden && !menu.contains(event.target)) setOpen(false);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !menu.hidden) {
      setOpen(false);
      menuButton.focus();
    }
  });

  return { topbar, searchbar, menu, tabbar, cartTab };
}

// profile: the logged-in user's profile, or null for a visitor.
// currentHref: which menu link to mark as the current page (defaults to the page's own address).
// options.hideAccount: leave out the account icon (used on the Log in / Create account pages,
// where a Log in / Create account menu would be redundant).
export function renderSiteHeader(profile, currentHref = window.location.pathname, options = {}) {
  const header = document.getElementById("site-header");
  if (!header) return;

  ensureFonts();
  // Page titles look like "Shop | SomeName": make sure the name is the one in constants.js
  document.title = document.title.replace(/\|.*$/, "| " + SITE_NAME);

  // ----- Announcement bar -----
  const announcement = el("div", { class: "header-announcement" }, "Every purchase supports a Filipino artist");
  if (profile && profile.role === ROLES.ADMIN) announcement.hidden = true; // storefront message: not for admins

  // ----- Main row: brand, centered nav, right icons/search -----
  const top = el("div", { class: "header-top" });

  // Artists only see artist pages, so their logo leads to the dashboard (not the storefront)
  const isArtist = Boolean(profile && profile.role === ROLES.ARTIST);
  const isAdmin = Boolean(profile && profile.role === ROLES.ADMIN);

  const brand = el("a", { class: "brand", href: isAdmin ? ROUTES.adminDashboard : isArtist ? ROUTES.artistDashboard : ROUTES.home });
  const logo = el("img", {
    class: "brand-logo",
    src: new URL("../../assets/images/logo2.svg", import.meta.url).pathname,
    alt: "",
  });
  brand.append(logo, el("span", { class: "brand-name visually-hidden" }, SITE_NAME));
  brand.setAttribute("aria-label", SITE_NAME + " home");

  // ----- Menu links -----
  // Artists see ONLY their own pages (Messages and Profile are in the account menu).
  // Customers, visitors and admins see the storefront links.
  // Admins see ONLY the five admin links (no Home, Discover, Artist or About).
  const links = isAdmin
    ? ADMIN_LINKS.slice()
    : isArtist
      ? [
        { label: "Artist Dashboard", href: ROUTES.artistDashboard, kind: "stock" },
        { label: "My Artworks", href: ROUTES.myArtworks },
        { label: "Orders", href: ROUTES.artistOrders, kind: "orders" },
        { label: "Commission Requests", href: ROUTES.artistCommissionInbox, kind: "commissions" },
        { label: "Reviews", href: ROUTES.artistReviews, kind: "reviews" },
        { label: "Public Profile", href: publicProfileHref(profile) },
      ]
      : [
        { label: "Home", href: ROUTES.home },
        { label: "Discover", href: ROUTES.shop },
        { label: "Artist", href: ROUTES.artists },
        { label: "About", href: ROUTES.about },
      ];

  const nav = el("nav", { class: "main-nav", "aria-label": "Main" });
  const list = el("ul");
  const anchors = {};
  links.forEach((link) => {
    const item = el("li");
    const anchor = el("a", { href: link.href }, link.label);
    if (samePage(link.href, currentHref)) anchor.setAttribute("aria-current", "page");
    if (link.kind) anchors[link.kind] = anchor;
    item.appendChild(anchor);
    list.appendChild(item);
  });
  nav.appendChild(list);

  // ----- Right controls: expandable pill search, cart icon, account icon menu -----
  const controls = el("div", { class: "header-controls" });

  const search = el("form", { id: "header-search-form", class: "header-search", role: "search", method: "get", action: ROUTES.shop, hidden: "" });
  const searchLabel = el("label", { class: "visually-hidden", for: "header-search-input" }, "Search artworks and crafts");
  const searchInput = el("input", { type: "search", id: "header-search-input", class: "header-search-input", name: "q", placeholder: "Search artworks and crafts", autocomplete: "off" });
  const searchSubmit = el("button", { type: "submit", class: "header-search-button", "aria-label": "Submit search" });
  searchSubmit.innerHTML = ICONS.search;
  const searchClose = el("button", { type: "button", class: "header-search-close", "aria-label": "Close search" });
  searchClose.innerHTML = ICONS.close;
  search.append(searchLabel, searchInput, searchSubmit, searchClose);

  const actions = el("div", { class: "header-actions" });

  const searchToggle = el("button", {
    type: "button",
    class: "header-icon-btn header-search-toggle",
    "aria-label": "Search artworks and crafts",
    "aria-expanded": "false",
    "aria-controls": "header-search-form",
  });
  searchToggle.innerHTML = ICONS.search;
  if (!isArtist && !isAdmin) actions.appendChild(searchToggle); // artists and admins do not browse the shop, so no search

  const showCartIcon = !profile || profile.role === ROLES.BUYER; // only customers (and visitors) have a cart
  if (showCartIcon) {
    const cartLink = el("a", { class: "header-icon-btn header-cart", href: ROUTES.cart, "aria-label": "Cart" });
    cartLink.innerHTML = ICONS.cart;
    const cartBadge = el("span", { class: "header-badge", hidden: "" });
    cartLink.appendChild(cartBadge);
    actions.appendChild(cartLink);
    if (profile) anchors.cart = cartLink;
  }

  const accountWrap = el("div", { class: "header-account" });
  const accountToggle = el("button", {
    type: "button",
    class: "header-icon-btn header-account-toggle",
    "aria-label": profile ? "Account menu" : "Log in or create account",
    "aria-expanded": "false",
    "aria-haspopup": "true",
    "aria-controls": "header-account-menu",
  });
  const accountName = profile ? (profile.full_name || profile.email || "Account").trim() : "";
  if (profile) {
    // Signed in: a small round avatar with the person's initial instead of the plain user icon
    accountToggle.appendChild(el("span", { class: "header-avatar", "aria-hidden": "true" }, accountName.charAt(0).toUpperCase()));
    accountToggle.setAttribute("title", "Signed in as " + accountName);
    accountToggle.setAttribute("aria-label", "Account menu, signed in as " + accountName);
  } else {
    accountToggle.innerHTML = ICONS.user;
  }
  const accountDot = el("span", { class: "header-account-dot", hidden: "" });
  accountToggle.appendChild(accountDot);

  const accountMenu = el("div", { id: "header-account-menu", class: "header-account-menu", hidden: "" });
  if (profile) {
    const accountStatus = el("p", { class: "header-menu-status" });
    accountStatus.append("Signed in as ", el("strong", {}, accountName));
    accountMenu.appendChild(accountStatus);
    if (profile.role === ROLES.BUYER) {
      accountMenu.appendChild(el("a", { class: "header-menu-link", href: ROUTES.myOrders }, "My Orders"));
    }
    if (profile.role === ROLES.BUYER || profile.role === ROLES.ARTIST) {
      anchors.messages = el("a", { class: "header-menu-link", href: ROUTES.inbox }, "Messages");
      accountMenu.appendChild(anchors.messages);
    }
    if (profile.role === ROLES.BUYER) {
      accountMenu.appendChild(el("a", { class: "header-menu-link", href: ROUTES.myCommissions }, "My Commissions"));
    }
    accountMenu.appendChild(el("a", { class: "header-menu-link", href: profileHref(profile) }, "Profile"));
    accountMenu.appendChild(el("button", { type: "button", id: "logout-button", class: "btn btn-secondary header-menu-logout" }, "Log Out"));
  } else {
    accountMenu.appendChild(el("a", { class: "btn btn-secondary header-menu-btn", href: ROUTES.login }, "Log in"));
    accountMenu.appendChild(el("a", { class: "btn btn-accent header-menu-btn", href: ROUTES.register }, "Create account"));
  }
  accountWrap.append(accountToggle, accountMenu);
  if (!options.hideAccount) actions.appendChild(accountWrap);

  if (!isArtist && !isAdmin) controls.append(search);
  controls.append(actions);
  top.append(brand, nav, controls);
  const mobile = buildMobileChrome(profile, currentHref, options, links);
  header.replaceChildren(announcement, top, mobile.topbar, ...(mobile.searchbar ? [mobile.searchbar] : []), mobile.menu, mobile.tabbar);
  setupLogoutButton("mobile-logout-button");
  if (profile) loadAvatarPhoto(profile);

  // Toggle search pill (Variant 1 <-> Variant 2)
  function setSearchOpen(open) {
    search.hidden = !open;
    searchToggle.hidden = open;
    searchToggle.setAttribute("aria-expanded", String(open));
    if (open) {
      setAccountMenuOpen(false);
      searchInput.focus();
    }
  }

  // Toggle account dropdown menu
  function setAccountMenuOpen(open) {
    accountMenu.hidden = !open;
    accountToggle.setAttribute("aria-expanded", String(open));
  }

  searchToggle.addEventListener("click", () => setSearchOpen(true));
  searchClose.addEventListener("click", () => {
    setSearchOpen(false);
    searchToggle.focus();
  });

  accountToggle.addEventListener("click", (event) => {
    event.stopPropagation();
    setAccountMenuOpen(accountMenu.hidden);
  });

  document.addEventListener("click", (event) => {
    if (!accountMenu.hidden && !accountWrap.contains(event.target)) {
      setAccountMenuOpen(false);
    }
    if (!search.hidden && !controls.contains(event.target) && !searchInput.value.trim()) {
      setSearchOpen(false);
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (!search.hidden) {
      setSearchOpen(false);
      searchToggle.focus();
    }
    if (!accountMenu.hidden) {
      setAccountMenuOpen(false);
      accountToggle.focus();
    }
  });

  // Counts load after the header is shown (they fail silently)
  if (anchors.cart) {
    showCartCount(anchors.cart);
    // Update the count whenever the cart changes (add, remove, quantity change)
    window.addEventListener("cart-changed", () => showCartCount(anchors.cart));
  }
  if (profile && mobile.cartTab) {
    showCartCount(mobile.cartTab);
    window.addEventListener("cart-changed", () => showCartCount(mobile.cartTab));
  }
  if (anchors.messages) showUnreadCount(anchors.messages, accountDot, accountToggle);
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

// Load the footer styles once, so every page gets them without editing its <head>.
function ensureFooterStyles() {
  if (document.getElementById("site-footer-css") || document.querySelector('link[href$="footer.css"]')) return;
  const link = document.createElement("link");
  link.id = "site-footer-css";
  link.rel = "stylesheet";
  link.href = new URL("../../css/components/footer.css", import.meta.url).pathname;
  document.head.appendChild(link);
}

// One footer column: a small heading and a list of links.
function footerColumn(title, links) {
  const column = el("nav", { "aria-label": title });
  column.appendChild(el("h2", { class: "footer-heading" }, title));
  const list = el("ul");
  links.forEach(([label, href]) => {
    const item = el("li");
    item.appendChild(el("a", { href }, label));
    list.appendChild(item);
  });
  column.appendChild(list);
  return column;
}

// Email signup for the footer. It checks the address and thanks the person.
function createNewsletterForm() {
  const form = el("form", { class: "footer-newsletter-form", novalidate: "" });
  const label = el("label", { class: "visually-hidden", for: "footer-email" }, "Your email address");

  const field = el("div", { class: "footer-newsletter" });
  const input = el("input", {
    type: "email",
    id: "footer-email",
    name: "email",
    autocomplete: "email",
    placeholder: "Your email address",
    "aria-describedby": "footer-email-message",
  });
  const submit = el("button", { type: "submit", "aria-label": "Subscribe to notes from our community" });
  submit.appendChild(el("span", { "aria-hidden": "true" }, "→"));
  field.append(input, submit);

  const message = el("p", { id: "footer-email-message", class: "footer-newsletter-message", role: "status" });

  form.append(label, field, message);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    message.classList.remove("is-error");
    input.removeAttribute("aria-invalid");

    const email = input.value.trim();
    const problem = validateEmail(email);
    if (problem) {
      message.textContent = problem;
      message.classList.add("is-error");
      input.setAttribute("aria-invalid", "true");
      return;
    }

    submit.disabled = true;
    message.textContent = "Signing you up...";
    const { error } = await subscribeToNewsletter(email);
    submit.disabled = false;

    if (error) {
      message.textContent = error;
      message.classList.add("is-error");
      return;
    }
    message.textContent = "Thank you! We will be in touch.";
    form.reset();
  });
  return form;
}

// Add the footer at the end of the page (once). profile is null for visitors.
export function renderSiteFooter(profile = null) {
  if (document.getElementById("site-footer")) return;
  if (profile && profile.role === ROLES.ADMIN) return; // admins have no storefront footer links
  ensureFooterStyles();

  const footer = el("footer", { id: "site-footer", class: "site-footer" });
  const inner = el("div", { class: "footer-inner" });

  // Brand + short promise (+ "Become a Seller" for visitors and buyers)
  const about = el("div", { class: "footer-about" });
  // Light version of the header logo. If it cannot load, the name is shown instead so there is never a blank spot.
  const footerLogo = el("img", {
    class: "footer-logo",
    src: new URL("../../assets/images/logo2-light.svg", import.meta.url).pathname,
    alt: SITE_NAME,
    width: "180",
    height: "73",
  });
  footerLogo.addEventListener("error", () => footerLogo.replaceWith(el("span", { class: "footer-logo-text" }, SITE_NAME)));
  about.appendChild(footerLogo);
  about.appendChild(el("p", { class: "footer-tagline" }, "Celebrating the artistry, stories, and strength of Filipino creators with disabilities."));
  if (!profile || profile.role === ROLES.BUYER) {
    about.appendChild(el("a", { class: "footer-cta", href: ROUTES.sellerApply }, "Become a Seller"));
  }

  const isArtist = Boolean(profile && profile.role === ROLES.ARTIST);

  const explore = footerColumn("Explore", [
    ["Shop all", ROUTES.shop],
    ["Meet the artists", ROUTES.artists],
    ["Our story", ROUTES.about],
    ["Commissions", ROUTES.artists],
    ["About us", ROUTES.about],
  ]);
  const help = footerColumn("Help", [
    ["Shipping & returns", ROUTES.about],
    ["Care guide", ROUTES.about],
    ["FAQs", ROUTES.about],
    ["Contact us", ROUTES.about],
  ]);

  const note = el("div", { class: "footer-note" });
  note.appendChild(el("h2", { class: "footer-heading" }, "Notes from our community"));
  const noteText = el("p");
  noteText.append("Stories, new work, and quiet ", el("span", { class: "footer-nowrap" }, "inspiration—sent"), " with care.");
  note.append(noteText, createNewsletterForm());

  if (isArtist) {
    // Artists do not see the storefront, so their footer links only to their own pages
    const yourShop = footerColumn("Your shop", [
      ["Artist Dashboard", ROUTES.artistDashboard],
      ["My Artworks", ROUTES.myArtworks],
      ["Upload artwork", ROUTES.addArtwork],
      ["Orders", ROUTES.artistOrders],
    ]);
    const yourAccount = footerColumn("Your account", [
      ["Commission Requests", ROUTES.artistCommissionInbox],
      ["Reviews", ROUTES.artistReviews],
      ["Public Profile", publicProfileHref(profile)],
      ["Messages", ROUTES.inbox],
      ["Profile", profileHref(profile)],
    ]);
    inner.classList.add("footer-inner--artist");
    inner.append(about, yourShop, yourAccount);
  } else {
    inner.append(about, explore, help, note);
  }
  const legal = el("div", { class: "footer-copy" });
  legal.append(
    el("span", {}, "© " + new Date().getFullYear() + " " + SITE_NAME + ". Made for Tahanang Walang Hagdanan, Inc."),
    el("span", {}, "Privacy · Terms · Accessibility")
  );
  footer.append(inner, legal);
  document.body.appendChild(footer);
}

// Show the number of items in the cart on the icon badge. Fails silently.
async function showCartCount(anchor) {
  try {
    const count = await getCartCount();
    const badge = anchor.querySelector(".header-badge");
    if (badge) {
      badge.textContent = count > 99 ? "99+" : String(count);
      badge.hidden = count <= 0;
    }
    anchor.setAttribute("aria-label", count > 0 ? "Cart, " + count + (count === 1 ? " item" : " items") : "Cart, empty");
  } catch (error) {
    console.error("Could not load cart count:", error);
  }
}

// Add the unread count to the Messages link, e.g. "Messages (2)". Fails silently.
async function showUnreadCount(anchor, dot, toggleButton) {
  try {
    const count = await getUnreadCount();
    if (count > 0) {
      anchor.textContent = "Messages (" + count + ")";
      anchor.setAttribute("aria-label", "Messages, " + count + " unread");
      if (dot) dot.hidden = false;
      if (toggleButton) toggleButton.setAttribute("aria-label", "Account menu, " + count + " unread messages");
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