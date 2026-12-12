// ============================================================
// Common setup for every page that uses the site header.
//
//   setupPage(roles)      -> pages that need a login (cart, profile, messages, dashboards):
//                            checks login + role (redirects away if not allowed)
//   setupPublicPage()     -> pages anyone can browse (Home, Shop, Artists, artwork pages):
//                            never redirects; returns the profile, or null for a visitor
//
// Both draw the header and footer, wire the Log Out button and show the page content.
// The content is hidden until we know who is logged in: either the real check has passed, or this
// tab already remembers the user (js/auth/profileCache.js) and the check continues in the background.
// ============================================================
import "../utils/preferences.js"; // applies the saved text size
import { requireRole, getOptionalProfile, needsPasswordChange, checkRouteAccess } from "../auth/authGuard.js";
import { getCachedProfile, saveCachedProfile, clearCachedProfile } from "../auth/profileCache.js";
import { renderSiteHeader, renderSiteFooter } from "./siteHeader.js";
import { setupLogoutButton } from "./logoutButton.js";
import { ROLES, ROUTES, isAdminRole } from "../config/constants.js";

function showPage(profile, currentHref) {
  renderSiteHeader(profile, currentHref);
  renderSiteFooter(profile);
  setupLogoutButton();
  document.getElementById("main").hidden = false;
}

// Pages that require a login. Returns the user's profile, or null if the user was redirected.
//
// Smooth page changes: when this tab already knows who is logged in (profileCache.js), the header,
// footer and page content are shown IMMEDIATELY, and the real login/role check runs in the background.
// If that check disagrees (logged out, suspended, role not allowed) it redirects exactly like before.
// The very first page of a session (nothing remembered yet) still waits for the check.
export async function setupPage(allowedRoles, currentHref) {
  const cached = await getCachedProfile();

  // Skip the instant-draw shortcut when the real check will redirect anyway (forced password change, role boundary)
  if (cached && !cached.suspended && allowedRoles.includes(cached.role)
    && !needsPasswordChange(cached) && checkRouteAccess(cached.role).allowed) {
    showPage(cached, currentHref);
    requireRole(allowedRoles).then((fresh) => {
      if (!fresh) { clearCachedProfile(); return; } // requireRole is already redirecting
      saveCachedProfile(fresh);
      if (fresh.role !== cached.role) window.location.reload(); // role changed: redraw the right header
    });
    return cached;
  }

  const profile = await requireRole(allowedRoles);
  if (!profile) return null;

  saveCachedProfile(profile);
  showPage(profile, currentHref);
  return profile;
}

// Where a public page should send this person, if anywhere (see setupPublicPage).
// Returns { redirected, activeHref }.
function applyPublicRules(profile, currentHref, options) {
  let activeHref = currentHref;
  // An admin who must change their password can only use the reset page
  if (needsPasswordChange(profile)) {
    window.location.replace(ROUTES.resetPassword);
    return { redirected: true, activeHref };
  }
  if (profile && profile.role === ROLES.ARTIST) {
    const own = options.ownArtistPage;
    if (own && (!own.artistId || own.artistId === profile.id)) {
      activeHref = own.currentHref || currentHref;
    } else if (!options.artistsMayView) {
      window.location.replace(ROUTES.artistDashboard);
      return { redirected: true, activeHref };
    }
  }
  // Admins do not shop or browse: they only have the admin pages
  if (profile && isAdminRole(profile.role)) {
    window.location.replace(ROUTES.adminDashboard);
    return { redirected: true, activeHref };
  }
  return { redirected: false, activeHref };
}

// Public pages. Returns the user's profile, or null when the visitor is not logged in.
// The storefront (Home, Discover, Artists, About, artwork pages) is for customers and visitors:
// artists are sent to their dashboard and admins to the Admin Dashboard instead.
//
// options.ownArtistPage = { artistId, currentHref }: an artist may open THEIR OWN public portfolio
// (to see what visitors see). Other artists' pages still send artists to their dashboard.
// options.artistsMayView: do not redirect artists at all; the page script checks ownership itself
// (used by the artwork page, where the owner is only known after the artwork has loaded).
//
// Like setupPage, a logged-in user already remembered by this tab sees the page immediately while
// the real check runs in the background. Visitors were never slow: no login means no waiting.
export async function setupPublicPage(currentHref, options = {}) {
  const cached = await getCachedProfile();

  if (cached && !cached.suspended) {
    const { redirected, activeHref } = applyPublicRules(cached, currentHref, options);
    if (redirected) return new Promise(() => { }); // never finishes, so the page script stops here while the browser redirects

    showPage(cached, activeHref);
    getOptionalProfile().then((fresh) => {
      if (!fresh) { clearCachedProfile(); window.location.reload(); return; } // logged out or suspended meanwhile
      saveCachedProfile(fresh);
      if (fresh.role !== cached.role) window.location.reload(); // role changed: redraw the right header
    });
    return cached;
  }

  const profile = await getOptionalProfile();
  if (profile) saveCachedProfile(profile);

  const { redirected, activeHref } = applyPublicRules(profile, currentHref, options);
  if (redirected) return new Promise(() => { });

  showPage(profile, activeHref);
  return profile;
}