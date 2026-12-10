// ============================================================
// Page protection helpers
// Browsing pages (Home, Shop, Artists, artwork pages) are PUBLIC.
// Pages and actions that belong to a person (cart, messages, profile, dashboards) need a login.
// NOTE: these only control navigation. The real data protection is Row Level Security
// in the database (see the files in /database).
// ============================================================
import { getSession, logoutUser } from "./authService.js";
import { getMyProfile } from "../services/profileService.js";
import { ROUTES, BASE_PATH, getRoleHome } from "../config/constants.js";

// Back/forward button: the browser may restore the page instantly from its back/forward cache.
// That is fast, so we keep it, and only reload when the login changed while the page was away
// (for example after logging out in another tab).
let userIdOnLoad;
getSession().then((session) => { userIdOnLoad = session ? session.user.id : null; });

window.addEventListener("pageshow", async (event) => {
  if (!event.persisted) return;
  const session = await getSession();
  const nowId = session ? session.user.id : null;
  if (userIdOnLoad !== undefined && nowId !== userIdOnLoad) window.location.reload();
});

// The login page address, remembering where to come back to after logging in.
export function buildLoginUrl(returnTo = window.location.pathname + window.location.search) {
  return ROUTES.login + "?next=" + encodeURIComponent(returnTo);
}

// Checks a "next" address from the page URL. Returns a safe path inside this site, or null.
// (Stops people from being sent to another website after logging in.)
export function getSafeNext(raw) {
  if (!raw) return null;
  try {
    const url = new URL(raw, window.location.origin);
    const insideSite = url.origin === window.location.origin && url.pathname.startsWith(BASE_PATH);
    const isAuthPage = url.pathname.startsWith(BASE_PATH + "pages/auth/");
    return insideSite && !isAuthPage ? url.pathname + url.search : null;
  } catch (error) {
    return null;
  }
}

// The logged-in user's profile, or null when the visitor is not logged in.
// Never redirects: used by public pages that work for visitors too.
export async function getOptionalProfile() {
  const session = await getSession();
  if (!session) return null;
  const profile = await getMyProfile();
  if (profile && profile.suspended) {
    await logoutUser(); // a suspended account is treated as logged out
    return null;
  }
  return profile;
}

// Use on pages that require login. Redirects to login (and back afterwards) if there is no session.
// Returns the session when the user is logged in, otherwise null.
export async function requireAuth() {
  const session = await getSession();
  if (!session) {
    window.location.replace(buildLoginUrl());
    return null;
  }
  return session;
}

// Use on role-specific pages, e.g. await requireRole(["artist"]);
//  - not logged in            -> login page (and back afterwards)
//  - logged in, no profile    -> signed out, back to login with a message
//  - role not allowed         -> sent to Home
// Returns the user's profile when access is allowed, otherwise null.
export async function requireRole(allowedRoles) {
  const session = await requireAuth();
  if (!session) return null;

  const profile = await getMyProfile();

  if (!profile) {
    await logoutUser();
    window.location.replace(ROUTES.login + "?reason=no-profile");
    return null;
  }

  if (profile.suspended) {
    await logoutUser();
    window.location.replace(ROUTES.login + "?reason=suspended");
    return null;
  }

  if (!allowedRoles.includes(profile.role)) {
    window.location.replace(getRoleHome(profile.role));
    return null;
  }
  return profile;
}