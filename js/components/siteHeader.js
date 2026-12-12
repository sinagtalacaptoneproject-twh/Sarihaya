// ============================================================
// Site header (brand, search, menu, account buttons) and footer.
// Works for visitors AND logged-in users:
//   - visitors see: Log in, Create account
//   - logged-in users see: Cart, Messages, Profile, Log Out (plus dashboards for artists/admins)
// Fills <header id="site-header"> and adds a footer at the end of the page.
// ============================================================
import "../utils/fieldErrors.js";
import { ROUTES, ROLES, SITE_NAME, getAdminLinks, getArtistPublicUrl, isAdminRole } from "../config/constants.js";
import { isSafeImageUrl } from "./artworkCard.js";
import { getMyUserProfile } from "../services/userProfileService.js";
import { getMyArtistProfile } from "../services/artistProfileService.js";
import { getUnreadCount } from "../services/messageService.js";
import { getLowStockArtworks } from "../services/artworkService.js";
import { getCartCount } from "../services/cartService.js";
import { getPendingCommissionCount } from "../services/commissionService.js";
import { getNewOrderCount } from "../services/orderService.js";
import { getUnansweredReviewCount } from "../services/reviewService.js";
import { getPendingApplicationCount } from "../services/sellerApplicationService.js";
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
  plus:
    '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"></circle><line x1="12" y1="8" x2="12" y2="16"></line><line x1="8" y1="12" x2="16" y2="12"></line></svg>',
  star:
    '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9L12 3Z"></path></svg>',
  eye:
    '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"></path><circle cx="12" cy="12" r="3"></circle></svg>',
  users:
    '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2"></path><circle cx="10" cy="7" r="4"></circle><path d="M21 21v-2a4 4 0 0 0-3-3.9"></path><path d="M16 3.1a4 4 0 0 1 0 7.8"></path></svg>',
  clipboard:
    '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z"></path><path d="M14 3v5h5"></path><path d="m9 15 2 2 4-4"></path></svg>',
  mail:
    '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"></rect><path d="m3.5 7 8.5 6 8.5-6"></path></svg>',
  collapse:
    '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="4" width="17" height="16" rx="2.5"></rect><line x1="9.5" y1="4" x2="9.5" y2="20"></line><polyline points="16 9.5 13.5 12 16 14.5"></polyline></svg>',
  heart:
    '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20.5s-7.5-4.6-9.2-9.4C1.7 7.9 3.6 4.5 7 4.5c2 0 3.5 1.1 5 3 1.5-1.9 3-3 5-3 3.4 0 5.3 3.4 4.2 6.6C19.5 15.9 12 20.5 12 20.5z"></path></svg>',
  logout:
    '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path><polyline points="16 17 21 12 16 7"></polyline><line x1="21" y1="12" x2="9" y2="12"></line></svg>',
  shield:
    '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 4.5 6v5.5c0 4.6 3.1 8.2 7.5 9.5 4.4-1.3 7.5-4.9 7.5-9.5V6L12 3Z"></path><path d="m9 12 2 2 4-4"></path></svg>',
  image:
    '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"></rect><circle cx="8.5" cy="9.5" r="1.5"></circle><path d="m21 16-5-5L5 20"></path></svg>',
  sliders:
    '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="4" y1="7" x2="20" y2="7"></line><line x1="4" y1="17" x2="20" y2="17"></line><circle cx="9" cy="7" r="2.2"></circle><circle cx="15" cy="17" r="2.2"></circle></svg>',
  chart:
    '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="5" y1="20" x2="5" y2="11"></line><line x1="12" y1="20" x2="12" y2="5"></line><line x1="19" y1="20" x2="19" y2="14"></line></svg>',
  list:
    '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="9" y1="6" x2="20" y2="6"></line><line x1="9" y1="12" x2="20" y2="12"></line><line x1="9" y1="18" x2="20" y2="18"></line><circle cx="4.5" cy="6" r="1"></circle><circle cx="4.5" cy="12" r="1"></circle><circle cx="4.5" cy="18" r="1"></circle></svg>',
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
// admins have their own profile page, and customers use the account page.
function profileHref(profile) {
  if (profile && isAdminRole(profile.role)) return ROUTES.adminProfile;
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
  const isAdmin = Boolean(profile && isAdminRole(profile.role));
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
    if (profile.role === ROLES.BUYER) menuLinks.push(["My Favorites", ROUTES.favorites]);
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

// ---------- Sidebar (admins and artists, tablets and desktops) ----------
// Admins and artists get a left sidebar instead of the top navigation: every page of their area, live
// counts for the things waiting for them, and their account (profile + Log Out) pinned at the bottom.
// Phones keep the top bar, slide-down menu and bottom tab bar from buildMobileChrome (the sidebar is
// hidden there by navbar.css), so nothing is lost on small screens.
function sidebarGroups(profile) {
  if (profile.role === ROLES.BUYER) {
    // Customers: Profile on top (no heading), then their own pages. Browse links stay in the top header.
    return [
      {
        items: [
          { label: "Profile", href: ROUTES.profile, icon: ICONS.user },
        ]
      },
      {
        title: "My account", items: [
          { label: "My Orders", href: ROUTES.myOrders, icon: ICONS.box },
          { label: "My Commissions", href: ROUTES.myCommissions, icon: ICONS.clipboard },
          { label: "Messages", href: ROUTES.inbox, icon: ICONS.chat, kind: "messages" },
          { label: "My Favorites", href: ROUTES.favorites, icon: ICONS.heart },
          { label: "My Cart", href: ROUTES.cart, icon: ICONS.cart },
        ]
      },
    ];
  }
  if (isAdminRole(profile.role)) {
    const groups = [
      {
        title: "Overview", items: [
          { label: "Dashboard", href: ROUTES.adminDashboard, icon: ICONS.grid },
        ]
      },
      {
        title: "Manage", items: [
          { label: "Seller Applications", href: ROUTES.adminApplications, icon: ICONS.clipboard, kind: "applications" },
          { label: "Users", href: ROUTES.adminUsers, icon: ICONS.users },
          { label: "Artworks", href: ROUTES.adminArtworks, icon: ICONS.palette },
          { label: "Reviews", href: ROUTES.adminReviews, icon: ICONS.star },
          { label: "Newsletter", href: ROUTES.adminNewsletter, icon: ICONS.mail },
          { label: "Reports", href: ROUTES.adminReports, icon: ICONS.chart },
        ]
      },
    ];
    // "Super Admin" section: super admin only (pages live in /pages/super-admin/). No cart, favorites, orders or commissions here: a super admin does not shop.
    if (profile.role === ROLES.SUPER_ADMIN) {
      groups.push({
        title: "Super Admin", items: [
          { label: "Manage Admins", href: ROUTES.adminManageAdmins, icon: ICONS.shield },
          { label: "Branding CMS", href: ROUTES.adminBranding, icon: ICONS.image },
          { label: "Homepage Curation", href: ROUTES.adminHomepageCuration, icon: ICONS.star },
          { label: "System Settings", href: ROUTES.adminSettings, icon: ICONS.sliders },
          { label: "Audit Logs", href: ROUTES.adminAuditLogs, icon: ICONS.list },
        ]
      });
    }
    // Account stays last for every admin role (it uses adminProfile so the sub-sections show under it)
    groups.push({
      title: "Account", items: [
        { label: "Profile", href: ROUTES.adminProfile, icon: ICONS.user },
      ]
    });
    return groups;
  }
  return [
    {
      title: "Your shop", items: [
        { label: "Dashboard", href: ROUTES.artistDashboard, icon: ICONS.grid, kind: "stock" },
        { label: "My Artworks", href: ROUTES.myArtworks, icon: ICONS.palette },
        { label: "Upload Artwork", href: ROUTES.addArtwork, icon: ICONS.plus },
      ]
    },
    {
      title: "Sales & requests", items: [
        { label: "Orders", href: ROUTES.artistOrders, icon: ICONS.box, kind: "orders" },
        { label: "Commission Requests", href: ROUTES.artistCommissionInbox, icon: ICONS.clipboard, kind: "commissions" },
        { label: "Reviews", href: ROUTES.artistReviews, icon: ICONS.star, kind: "reviews" },
      ]
    },
    {
      title: "Community", items: [
        { label: "Messages", href: ROUTES.inbox, icon: ICONS.chat, kind: "messages" },
        { label: "Public Profile", href: publicProfileHref(profile), icon: ICONS.eye },
      ]
    },
    {
      title: "Account", items: [
        { label: "Manage Profile", href: profileHref(profile), icon: ICONS.user },
      ]
    },
  ];
}

// Builds the sidebar. Returns { sidebar, anchors } where anchors maps a link "kind" to its <a>
// so the live counts can be written into it.
function buildSidebar(profile, currentHref, logoutId = "logout-button") {
  const isAdmin = isAdminRole(profile.role);
  const isSuperAdmin = profile.role === ROLES.SUPER_ADMIN;
  const isBuyer = profile.role === ROLES.BUYER;
  const roleName = isSuperAdmin ? "Super Administrator" : isAdmin ? "Administrator" : isBuyer ? "Customer" : "Artist";
  const groups = sidebarGroups(profile);
  const everyLink = groups.flatMap((group) => group.items);

  // Pages such as "Upload Artwork" pass the parent page as currentHref; prefer the real address
  // when it is one of the sidebar links, so the right link is highlighted.
  const realPath = window.location.pathname;
  const activeHref = everyLink.some((link) => samePage(link.href, realPath)) ? realPath : currentHref;

  const sidebar = el("div", { class: "sb-panel" });
  const anchors = {};

  const top = el("div", { class: "sb-top" });
  const roleTag = el("p", { class: "sb-role" }, isSuperAdmin ? "Super admin portal" : isAdmin ? "Admin portal" : isBuyer ? "My Sarihaya" : "Artist studio");

  // Customers already have the logo in the top header, so their sidebar has no logo of its own
  if (!isBuyer) {
    const brand = el("a", {
      class: "sb-brand",
      href: isAdmin ? ROUTES.adminDashboard : ROUTES.artistDashboard,
      "aria-label": SITE_NAME + " home",
    });
    brand.appendChild(el("img", {
      class: "sb-brand-logo",
      src: new URL("../../assets/images/logo2.svg", import.meta.url).pathname,
      alt: "",
    }));
    top.appendChild(brand);
  } else {
    top.appendChild(roleTag);
  }

  // Collapse / expand button (the choice is remembered in this browser)
  const toggle = el("button", { type: "button", class: "sb-toggle" });
  toggle.innerHTML = ICONS.collapse;
  const applyCollapsed = (collapsed) => {
    document.body.classList.toggle("sb-collapsed", collapsed);
    toggle.setAttribute("aria-expanded", String(!collapsed));
    toggle.setAttribute("aria-label", collapsed ? "Open sidebar" : "Close sidebar");
    toggle.title = collapsed ? "Open sidebar" : "Close sidebar";
  };
  let startCollapsed = false;
  try { startCollapsed = localStorage.getItem("sarihaya-sidebar-collapsed") === "1"; } catch (error) { /* storage blocked: stay open */ }
  applyCollapsed(startCollapsed);
  toggle.addEventListener("click", () => {
    const collapsed = !document.body.classList.contains("sb-collapsed");
    applyCollapsed(collapsed);
    try { localStorage.setItem("sarihaya-sidebar-collapsed", collapsed ? "1" : "0"); } catch (error) { /* ignore */ }
  });
  top.appendChild(toggle);

  const nav = el("nav", { class: "sb-nav", "aria-label": roleName });
  groups.forEach((group, index) => {
    const headingId = "sb-group-" + index;
    const section = el("div", { class: "sb-group" });
    if (group.title) section.appendChild(el("p", { class: "sb-group-title", id: headingId }, group.title));
    const list = el("ul", { class: "sb-list" });
    if (group.title) list.setAttribute("aria-labelledby", headingId);
    group.items.forEach((link) => {
      const item = el("li");
      const anchor = el("a", { class: "sb-link", href: link.href, title: link.label });
      if (samePage(link.href, activeHref)) anchor.setAttribute("aria-current", "page");
      const icon = el("span", { class: "sb-icon" });
      icon.innerHTML = link.icon;
      anchor.append(icon, el("span", { class: "sb-label" }, link.label), el("span", { class: "sb-badge", hidden: "" }));
      if (link.kind) anchors[link.kind] = anchor;
      item.appendChild(anchor);
      // Profile sections are listed under their link (artists: Manage Profile, admins: Profile)
      const sections = link.href === ROUTES.artistEditProfile
        ? [["profile", "Profile"], ["about", "About you"], ["shop", "Shop & commissions"], ["links", "Links"], ["stories", "Stories"]]
        : link.href === ROUTES.adminProfile
          ? [["info", "My information"], ["edit", "Edit details"], ["security", "Security"], ["accessibility", "Accessibility"]]
          : null;
      if (sections) {
        const onPage = samePage(link.href, window.location.pathname);
        const sub = el("ul", { class: "sb-sub" });
        sections.forEach(([name, label]) => {
          const entry = el("li");
          const subLink = el("a", { class: "sb-link", href: link.href + "#" + name }, label);
          if (onPage && (window.location.hash || "#" + sections[0][0]) === "#" + name) subLink.setAttribute("aria-current", "true");
          entry.appendChild(subLink);
          sub.appendChild(entry);
        });
        item.appendChild(sub);
      }
      list.appendChild(item);
    });
    section.appendChild(list);
    nav.appendChild(section);
  });

  // Account block: who is signed in + Log Out (the id is what setupLogoutButton() looks for)
  const name = (profile.full_name || profile.email || "Account").trim();
  const account = el("div", { class: "sb-account" });
  const who = el("div", { class: "sb-who", title: "Signed in as " + name });
  const textBox = el("span", { class: "sb-who-text" });
  textBox.append(el("span", { class: "sb-who-name" }, name), el("span", { class: "sb-who-role" }, roleName));
  who.append(el("span", { class: "header-avatar", "aria-hidden": "true" }, name.charAt(0).toUpperCase()), textBox);
  const logout = el("button", { type: "button", id: logoutId, class: "sb-logout" });
  const logoutIcon = el("span", { class: "sb-icon", "aria-hidden": "true" });
  logoutIcon.innerHTML = ICONS.logout;
  logout.append(logoutIcon, el("span", { class: "sb-label" }, "Log Out"));
  account.append(who, logout);

  sidebar.append(top, ...(isBuyer ? [] : [roleTag]), nav, account);
  return { sidebar, anchors };
}

// Customers keep the top navigation bar, so their sidebar starts just below it and moves up
// to the top of the screen as the bar scrolls away.
function placeSidebarUnderHeader(header) {
  const update = () => {
    const bottom = Math.max(0, header.getBoundingClientRect().bottom);
    document.body.style.setProperty("--sb-top", bottom + "px");
  };
  window.addEventListener("scroll", update, { passive: true });
  window.addEventListener("resize", update);
  if (window.ResizeObserver) new ResizeObserver(update).observe(header);
  update();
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
  if (profile && isAdminRole(profile.role)) announcement.hidden = true; // storefront message: not for admins

  // ----- Main row: brand, centered nav, right icons/search -----
  const top = el("div", { class: "header-top" });

  // Artists only see artist pages, so their logo leads to the dashboard (not the storefront)
  const isArtist = Boolean(profile && profile.role === ROLES.ARTIST);
  const isAdmin = Boolean(profile && isAdminRole(profile.role));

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
  // Admins see ONLY the admin links; a super admin also gets the governance links (no Home, Discover, Artist or About).
  const links = isAdmin
    ? getAdminLinks(profile.role)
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

  // Admins and artists: left sidebar (desktop/tablet) + the phone chrome, instead of the top navigation.
  // Logged-in customers get the same sidebar on their Home page.
  const isCustomerHome = Boolean(profile && profile.role === ROLES.BUYER); // every page, not just Home
  const useSidebar = isAdmin || isArtist;
  document.body.classList.toggle("has-sidebar", useSidebar);
  header.classList.toggle("site-header--sidebar", useSidebar);
  if (useSidebar) {
    const { sidebar, anchors: sidebarAnchors } = buildSidebar(profile, currentHref);
    const phone = buildMobileChrome(profile, currentHref, options, links);
    header.replaceChildren(sidebar, phone.topbar, phone.menu, phone.tabbar);
    setupLogoutButton("mobile-logout-button");
    loadAvatarPhoto(profile);

    // Counts load after the sidebar is shown (they fail silently)
    if (sidebarAnchors.messages) showUnreadCount(sidebarAnchors.messages, null, null);
    if (sidebarAnchors.stock) showStockAlerts(sidebarAnchors.stock);
    if (sidebarAnchors.applications) showApplicationCount(sidebarAnchors.applications);
    if (sidebarAnchors.reviews) {
      showReviewCount(sidebarAnchors.reviews);
      window.addEventListener("reviews-changed", () => showReviewCount(sidebarAnchors.reviews));
    }
    if (sidebarAnchors.orders) {
      showOrderCount(sidebarAnchors.orders);
      window.addEventListener("orders-changed", () => showOrderCount(sidebarAnchors.orders));
    }
    if (sidebarAnchors.commissions) {
      showCommissionCount(sidebarAnchors.commissions);
      window.addEventListener("commissions-changed", () => showCommissionCount(sidebarAnchors.commissions));
    }
    return;
  }

  // Customer home: the normal top header below, plus the sidebar as its own fixed column
  document.getElementById("customer-sidebar")?.remove();
  document.body.classList.toggle("has-sidebar", isCustomerHome);
  document.body.classList.toggle("sb-under-header", isCustomerHome);
  if (isCustomerHome) {
    const { sidebar, anchors: sbAnchors } = buildSidebar(profile, currentHref, "sidebar-logout-button");
    const wrap = el("div", { id: "customer-sidebar", class: "site-header site-header--sidebar" });
    wrap.appendChild(sidebar);
    document.body.prepend(wrap);
    placeSidebarUnderHeader(header);
    setupLogoutButton("sidebar-logout-button");
    if (sbAnchors.messages) showUnreadCount(sbAnchors.messages, null, null);
  }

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
    // Customers have these in their sidebar, so the dropdown only keeps Profile and Log Out
    if (profile.role === ROLES.ARTIST) {
      anchors.messages = el("a", { class: "header-menu-link", href: ROUTES.inbox }, "Messages");
      accountMenu.appendChild(anchors.messages);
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
  if (profile && isAdminRole(profile.role)) return; // admins have no storefront footer links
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
    (() => {
      const links = el("span", { class: "footer-legal" });
      [["Privacy", ROUTES.privacy], ["Terms", ROUTES.terms], ["Cookies", ROUTES.cookies]].forEach(([label, href], i) => {
        if (i) links.append(" · ");
        links.appendChild(el("a", { href }, label));
      });
      links.append(" · Accessibility");
      return links;
    })()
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

// Writes a count onto a header/sidebar link. Sidebar links get a number badge; plain links keep the
// older text style, e.g. "Orders (2 new)".
function showLinkCount(anchor, count, text, ariaLabel) {
  const badge = anchor.querySelector(".sb-badge");
  if (badge) {
    badge.textContent = count > 99 ? "99+" : String(count);
    badge.hidden = count <= 0;
  } else {
    anchor.textContent = text;
  }
  anchor.setAttribute("aria-label", ariaLabel);
}

// Add the unread count to the Messages link, e.g. "Messages (2)". Fails silently.
async function showUnreadCount(anchor, dot, toggleButton) {
  try {
    const count = await getUnreadCount();
    if (count > 0) {
      showLinkCount(anchor, count, "Messages (" + count + ")", "Messages, " + count + " unread");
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
      const count = artworks.length;
      showLinkCount(
        anchor, count,
        "Artist Dashboard (" + count + " stock alert" + (count === 1 ? ")" : "s)"),
        "Dashboard, " + count + (count === 1 ? " artwork needs" : " artworks need") + " restocking"
      );
      anchor.querySelector(".sb-badge")?.classList.add("sb-badge--alert");
    }
  } catch (error) {
    console.error("Could not load stock alerts:", error);
  }
}

// Admin: how many seller applications wait for review. Fails silently.
async function showApplicationCount(anchor) {
  try {
    const { count, error } = await getPendingApplicationCount();
    if (error) return;
    showLinkCount(
      anchor, count, "Seller Applications",
      count > 0 ? "Seller Applications, " + count + " waiting for review" : "Seller Applications"
    );
  } catch (error) {
    console.error("Could not load application count:", error);
  }
}

// Show how many commission requests wait for the artist's answer, e.g. "Commission Requests (2 new)".
async function showCommissionCount(anchor) {
  try {
    const count = await getPendingCommissionCount();
    showLinkCount(
      anchor, count,
      count > 0 ? "Commission Requests (" + count + " new)" : "Commission Requests",
      count > 0 ? "Commission Requests, " + count + " waiting for your answer" : "Commission Requests"
    );
  } catch (error) {
    console.error("Could not load commission count:", error);
  }
}

// Show how many new orders wait for the artist to confirm, e.g. "Orders (2 new)".
async function showOrderCount(anchor) {
  try {
    const count = await getNewOrderCount();
    showLinkCount(
      anchor, count,
      count > 0 ? "Orders (" + count + " new)" : "Orders",
      count > 0 ? "Orders, " + count + " waiting for you to confirm" : "Orders"
    );
  } catch (error) {
    console.error("Could not load order count:", error);
  }
}

// Show how many reviews wait for the artist's reply, e.g. "Reviews (3 to reply)".
async function showReviewCount(anchor) {
  try {
    const count = await getUnansweredReviewCount();
    showLinkCount(
      anchor, count,
      count > 0 ? "Reviews (" + count + " to reply)" : "Reviews",
      count > 0 ? "Reviews, " + count + " waiting for your reply" : "Reviews"
    );
  } catch (error) {
    console.error("Could not load review count:", error);
  }
}
