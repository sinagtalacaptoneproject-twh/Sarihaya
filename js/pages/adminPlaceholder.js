// ============================================================
// Admin pages that are planned but not built yet (Manage Users, Manage Artworks, Manage Reviews).
// Keeps them admin-only and gives them the header so the menu links work. Replace this script
// with the real page script when each page is built.
// ============================================================
import { setupPage } from "../components/pageSetup.js";
import { ADMIN_ROLES, ROLES } from "../config/constants.js";

setupPage(ADMIN_ROLES, window.location.pathname);