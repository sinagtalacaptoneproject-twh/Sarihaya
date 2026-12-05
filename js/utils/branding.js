// ============================================================
// Puts the site name (from js/config/constants.js) into pages that have no site header,
// such as the login and register pages. Elements marked data-site-name get the name.
// ============================================================
import { SITE_NAME } from "../config/constants.js";

document.querySelectorAll("[data-site-name]").forEach((element) => {
  element.textContent = SITE_NAME;
});
document.title = document.title.replace(/\|.*$/, "| " + SITE_NAME);
