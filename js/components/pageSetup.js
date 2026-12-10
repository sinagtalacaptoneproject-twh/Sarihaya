// ============================================================
// Common setup for every page that uses the site header.
//
//   setupPage(roles)      -> pages that need a login (cart, profile, messages, dashboards):
//                            checks login + role (redirects away if not allowed)
//   setupPublicPage()     -> pages anyone can browse (Home, Shop, Artists, artwork pages):
//                            never redirects; returns the profile, or null for a visitor
//
// Both draw the header and footer, wire the Log Out button and show the page content
// (it is hidden until the checks pass).
// ============================================================
import "../utils/preferences.js"; // applies the saved text size
import { requireRole, getOptionalProfile } from "../auth/authGuard.js";
import { renderSiteHeader, renderSiteFooter } from "./siteHeader.js";
import { setupLogoutButton } from "./logoutButton.js";
import { ROLES, ROUTES } from "../config/constants.js";

function showPage(profile, currentHref) {
  renderSiteHeader(profile, currentHref);
  renderSiteFooter(profile);
  setupLogoutButton();
  document.getElementById("main").hidden = false;
}

// Pages that require a login. Returns the user's profile, or null if the user was redirected.
export async function setupPage(allowedRoles, currentHref) {
  const profile = await requireRole(allowedRoles);
  if (!profile) return null;

  showPage(profile, currentHref);
  return profile;
}

// Public pages. Returns the user's profile, or null when the visitor is not logged in.
// The storefront (Home, Discover, Artists, About, artwork pages) is for customers and visitors:
// artists are sent to their dashboard and admins to the Admin Dashboard instead.
//
// options.ownArtistPage = { artistId, currentHref }: an artist may open THEIR OWN public portfolio
// (to see what visitors see). Other artists' pages still send artists to their dashboard.
// options.artistsMayView: do not redirect artists at all; the page script checks ownership itself
// (used by the artwork page, where the owner is only known after the artwork has loaded).
export async function setupPublicPage(currentHref, options = {}) {
  const profile = await getOptionalProfile();
  let activeHref = currentHref;
  if (profile && profile.role === ROLES.ARTIST) {
    const own = options.ownArtistPage;
    if (own && (!own.artistId || own.artistId === profile.id)) {
      activeHref = own.currentHref || currentHref;
    } else if (!options.artistsMayView) {
      window.location.replace(ROUTES.artistDashboard);
      return new Promise(() => { }); // never finishes, so the page script stops here while the browser redirects
    }
  }
  // Admins do not shop or browse: they only have the admin pages
  if (profile && profile.role === ROLES.ADMIN) {
    window.location.replace(ROUTES.adminDashboard);
    return new Promise(() => { });
  }
  showPage(profile, activeHref);
  return profile;
}