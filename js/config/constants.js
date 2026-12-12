// ============================================================
// App-wide constants: page routes and role-based redirects
// ============================================================

// BASE is worked out from this file's own location (js/config/ -> project root),
// so the links work no matter which folder your server uses as its root
// (including a folder name with a space like "Sarihaya").
const BASE = new URL("../../", import.meta.url).pathname;
export const BASE_PATH = BASE; // used to check that "return to" addresses stay inside this site

// Picture shown for anyone (artist or customer) who has not uploaded a profile photo yet.
export const DEFAULT_AVATAR = BASE + "assets/images/Landing%20Page/profilepicture.svg";

// Brand name shown in the header, footer and page titles. Change it here to rename the site.
export const SITE_NAME = "Sarihaya";

export const ROUTES = {
  about: BASE + "pages/about.html",
  terms: BASE + "pages/legal/policies.html#terms",
  privacy: BASE + "pages/legal/policies.html#privacy",
  cookies: BASE + "pages/legal/policies.html#cookies",
  login: BASE + "pages/auth/login.html",
  register: BASE + "pages/auth/register.html",
  forgotPassword: BASE + "pages/auth/forgot-password.html",
  resetPassword: BASE + "pages/auth/reset-password.html",
  home: BASE + "pages/home.html",
  shop: BASE + "pages/shop/products.html",
  productDetail: BASE + "pages/shop/product-detail.html",
  cart: BASE + "pages/shop/cart.html",
  checkout: BASE + "pages/shop/checkout.html",
  orderConfirmation: BASE + "pages/shop/order-confirmation.html", // ?ids=<order id>,<order id>
  myOrders: BASE + "pages/shop/orders.html",
  favorites: BASE + "pages/shop/favorites.html",
  orderDetail: BASE + "pages/shop/order-detail.html", // ?id=<order id>
  artistOrders: BASE + "pages/artist/orders.html",
  artistReviews: BASE + "pages/artist/reviews.html",
  artists: BASE + "pages/artists.html",
  artistProfile: BASE + "pages/artist-profile.html", // PUBLIC portfolio: display only (?id=<artist id>)
  artistEditProfile: BASE + "pages/artist/profile.html", // MANAGE PROFILE: where an artist edits their own profile
  profile: BASE + "pages/profile.html",
  sellerApply: BASE + "pages/seller/apply.html",
  editArtwork: BASE + "pages/artist/edit-artwork.html", // ?id=<artwork id>
  adminApplications: BASE + "pages/admin/applications.html",
  adminUsers: BASE + "pages/admin/manage-users.html",
  adminArtworks: BASE + "pages/admin/manage-artworks.html",
  adminReviews: BASE + "pages/admin/manage-reviews.html",
  adminNewsletter: BASE + "pages/admin/newsletter.html",
  adminReports: BASE + "pages/admin/reports.html",
  // Super Admin pages: everything inside /pages/super-admin/ is super_admin only
  adminManageAdmins: BASE + "pages/super-admin/manage-admins.html",
  adminBranding: BASE + "pages/super-admin/system-branding.html",
  adminHomepageCuration: BASE + "pages/super-admin/homepage-curation.html",
  adminSettings: BASE + "pages/super-admin/system-settings.html",
  adminAuditLogs: BASE + "pages/super-admin/audit-logs.html",
  adminProfile: BASE + "pages/admin/profile.html",
  commissionRequest: BASE + "pages/commissions/request.html", // ?artist=<artist id>
  myCommissions: BASE + "pages/commissions/my-requests.html",
  commissionUpdates: BASE + "pages/commissions/updates.html", // the list; use getCommissionUpdatesUrl(id) for one commission
  artistCommissionInbox: BASE + "pages/artist/commissions.html",
  inbox: BASE + "pages/messages/inbox.html",
  chat: BASE + "pages/messages/chat.html", // ?id=<conversation id> or ?artist=<artist id>
  myArtworks: BASE + "pages/artist/my-artworks.html",
  addArtwork: BASE + "pages/artist/add-artwork.html",
  artistDashboard: BASE + "pages/artist/dashboard.html",
  adminDashboard: BASE + "pages/admin/dashboard.html",
};

// Address of an artist's public portfolio page (display only).
export function getArtistPublicUrl(artistId) {
  return ROUTES.artistProfile + "?id=" + encodeURIComponent(artistId);
}

// The three roles. They must match the "user_role" enum in database/schema.sql.
export const ROLES = {
  BUYER: "buyer",
  ARTIST: "artist",
  ADMIN: "admin",
  SUPER_ADMIN: "super_admin", // everything an admin can do, plus managing the admin accounts
};

// Roles that may open the admin pages.
export const ADMIN_ROLES = [ROLES.ADMIN, ROLES.SUPER_ADMIN];

// True for an admin or a super admin.
export function isAdminRole(role) {
  return ADMIN_ROLES.includes(role);
}

// Customers land on the Home page after login. Artists land on their dashboard and admins on the Admin
// Dashboard (artists and admins never see the storefront pages).
export const ROLE_HOME = {
  [ROLES.BUYER]: ROUTES.home,
  [ROLES.ARTIST]: ROUTES.artistDashboard,
  [ROLES.ADMIN]: ROUTES.adminDashboard,
  [ROLES.SUPER_ADMIN]: ROUTES.adminDashboard,
};

// Returns the landing page for a role (falls back to the home page).
export function getRoleHome(role) {
  return ROLE_HOME[role] || ROUTES.home;
}

// An artwork is "low stock" when this many (or fewer) are left.
export const LOW_STOCK_THRESHOLD = 3;

// Disability types offered on the seller application form.
export const DISABILITY_TYPES = [
  { value: "visual", label: "Visual disability" },
  { value: "hearing", label: "Hearing disability" },
  { value: "physical", label: "Physical / mobility disability" },
  { value: "speech", label: "Speech or language disability" },
  { value: "intellectual", label: "Intellectual disability" },
  { value: "psychosocial", label: "Psychosocial disability" },
  { value: "learning", label: "Learning disability" },
  { value: "chronic", label: "Chronic illness" },
  { value: "multiple", label: "Multiple disabilities" },
  { value: "other", label: "Other" },
];

// Readable name for a disability type value.
export function getDisabilityLabel(value) {
  const match = DISABILITY_TYPES.find((type) => type.value === value);
  return match ? match.label : value;
}

// Artwork categories (must match the check in database/artworks.sql).
export const ARTWORK_CATEGORIES = [
  { value: "painting", label: "Painting" },
  { value: "drawing", label: "Drawing & illustration" },
  { value: "digital", label: "Digital art" },
  { value: "woodwork", label: "Woodwork" },
  { value: "weaving", label: "Weaving & baskets" },
  { value: "jewelry", label: "Jewelry" },
  { value: "pottery", label: "Pottery & ceramics" },
  { value: "textile", label: "Textile & fashion" },
  { value: "sculpture", label: "Sculpture" },
  { value: "other", label: "Other" },
];

// Readable name for a category value.
export function getCategoryLabel(value) {
  const match = ARTWORK_CATEGORIES.find((category) => category.value === value);
  return match ? match.label : "";
}

// Readable names for commission request statuses.
export const COMMISSION_STATUS_LABELS = {
  pending: "Waiting for the artist",
  accepted: "Accepted",
  in_progress: "In progress",
  completed: "Completed",
  declined: "Declined",
  cancelled: "Cancelled",
};

// Order statuses in the order they happen (cancelled is separate).
export const ORDER_STEPS = [
  { value: "placed", label: "Order placed", help: "Your order was sent to the artist." },
  { value: "confirmed", label: "Order confirmed", help: "The artist accepted your order." },
  { value: "preparing", label: "Preparing", help: "The artist is getting your order ready." },
  { value: "shipped", label: "Shipped", help: "Your order is on its way." },
  { value: "delivered", label: "Delivered", help: "You received your order." },
];

export const ORDER_STATUS_LABELS = {
  placed: "Order placed",
  confirmed: "Confirmed",
  preparing: "Preparing",
  shipped: "Shipped",
  delivered: "Delivered",
  cancelled: "Cancelled",
};

export const PAYMENT_METHOD_LABELS = {
  cod: "Cash on delivery",
  direct_transfer: "Direct payment to the artist",
};

// ---------- Speed ----------
// How many items each list loads at a time (the "Show more" button loads the next batch).
export const PAGE_SIZE = {
  artworks: 12,
  artists: 12,
  reviews: 8,
  orders: 10,
  list: 12,
};

// Set to true only if your Supabase plan includes Image Transformations (Pro plan). Pictures
// uploaded before small previews existed are then resized by Supabase when shown in lists.
export const USE_IMAGE_TRANSFORMS = false;

// Shop sort choices (the value is used by artworkService.getPublishedArtworks).
export const SORT_OPTIONS = [
  { value: "newest", label: "Newest first" },
  { value: "top-rated", label: "Top rated" },
  { value: "best-selling", label: "Best selling" },
  { value: "price-low", label: "Price: lowest to highest" },
  { value: "price-high", label: "Price: highest to lowest" },
];

// ---------- Discover page ----------
// An artwork counts as a "Bestseller" once this many have been sold.
export const BESTSELLER_MIN_SOLD = 5;

// The Discover filter groups several database categories under one friendly name.
export const DISCOVER_GROUPS = [
  { value: "pottery", label: "Pottery", categories: ["pottery", "sculpture"] },
  { value: "jewelry", label: "Jewelry", categories: ["jewelry"] },
  { value: "weaving", label: "Weaving & Textiles", categories: ["weaving", "textile"] },
  { value: "art", label: "Art & Prints", categories: ["painting", "drawing", "digital"] },
  { value: "woodwork", label: "Woodwork & More", categories: ["woodwork", "other"] },
];

// ---------- The buyer's journey ----------
// Checkout -> Pending (the artist is getting it ready) -> To receive (it is on its way) -> To review (it arrived).
// "statuses" are the order statuses (database) that belong to each tab on My Orders.
export const ORDER_TABS = [
  { value: "all", label: "All", statuses: null },
  { value: "pending", label: "Pending", statuses: ["placed", "confirmed", "preparing"] },
  { value: "to-receive", label: "To receive", statuses: ["shipped"] },
  { value: "to-review", label: "To review", statuses: ["delivered"] },
  { value: "cancelled", label: "Cancelled", statuses: ["cancelled"] },
];

export const JOURNEY_STEPS = [
  { value: "checkout", label: "Checkout" },
  { value: "pending", label: "Pending" },
  { value: "to-receive", label: "To receive" },
  { value: "to-review", label: "To review" },
];

// Address of one commission's updates. The id goes in the #hash (not ?id=) because simple dev servers
// (like "serve") remove ".html" with a redirect that drops everything after "?", which lost the id.
export function getCommissionUpdatesUrl(requestId) {
  return ROUTES.commissionUpdates + "#id=" + encodeURIComponent(requestId);
}
// Readable names for roles (admin user list).
export const ROLE_LABELS = {
  buyer: "Customer",
  artist: "Artist",
  admin: "Admin",
  super_admin: "Super Admin",
};

// The admin menu: the ONLY links an admin sees (used by the header).
export const ADMIN_LINKS = [
  { label: "Admin Dashboard", href: ROUTES.adminDashboard },
  { label: "Seller Applications", href: ROUTES.adminApplications },
  { label: "Manage Users", href: ROUTES.adminUsers },
  { label: "Manage Artworks", href: ROUTES.adminArtworks },
  { label: "Manage Reviews", href: ROUTES.adminReviews },
  { label: "Newsletter", href: ROUTES.adminNewsletter },
  { label: "Reports", href: ROUTES.adminReports },
  { label: "My Profile", href: ROUTES.adminProfile },
];

// Extra links for the super admin only (governance).
export const SUPER_ADMIN_LINKS = [
  { label: "Manage Admins", href: ROUTES.adminManageAdmins },
  { label: "Branding CMS", href: ROUTES.adminBranding },
  { label: "Homepage Curation", href: ROUTES.adminHomepageCuration },
  { label: "System Settings", href: ROUTES.adminSettings },
  { label: "Audit Logs", href: ROUTES.adminAuditLogs },
];

// The menu for a role: admins get ADMIN_LINKS, super admins get those plus the governance links.
export function getAdminLinks(role) {
  return role === ROLES.SUPER_ADMIN ? [...ADMIN_LINKS, ...SUPER_ADMIN_LINKS] : ADMIN_LINKS.slice();
}

// Route boundaries (enforced in js/auth/authGuard.js; Row Level Security is the real protection).
// The whole /pages/super-admin/ folder is for super_admin only (an admin is sent to the Admin Dashboard).
export const SUPER_ADMIN_ONLY_ROUTES = [BASE + "pages/super-admin"];

// Pages a super admin may NOT open: customer cart/checkout/orders/commissions and the seller studio.
export const SUPER_ADMIN_BLOCKED_ROUTES = [
  ROUTES.cart, ROUTES.checkout, ROUTES.orderConfirmation, ROUTES.myOrders, ROUTES.orderDetail, ROUTES.favorites,
  BASE + "pages/commissions", // request, my requests, updates
  BASE + "pages/seller",      // seller application
  BASE + "pages/artist",      // seller studio (the public portfolio pages/artist-profile.html is outside this folder)
];