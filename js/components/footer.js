// ============================================================
// Site footer (brand logo, tagline, Become a Seller CTA, navigation columns,
// community newsletter form, and copyright bar).
// ============================================================
import { ROUTES, SITE_NAME } from "../config/constants.js";

const FOOTER_CSS_URL = new URL("../../css/components/footer.css", import.meta.url).href;
const FOOTER_LOGO_URL = new URL("../../assets/images/Landing Page/footerlogo.svg", import.meta.url).pathname;

function ensureFooterStyles() {
  const existing = Array.from(document.querySelectorAll('link[rel="stylesheet"]')).some((link) =>
    link.getAttribute("href")?.includes("footer.css")
  );
  if (existing) return;
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = FOOTER_CSS_URL;
  document.head.appendChild(link);
}

function el(tag, attributes = {}, text = "") {
  const element = document.createElement(tag);
  Object.entries(attributes).forEach(([name, value]) => element.setAttribute(name, value));
  if (text) element.textContent = text;
  return element;
}

function createLinkColumn(headingText, ariaLabel, items) {
  const nav = el("nav", { class: "footer-col", "aria-label": ariaLabel });
  nav.appendChild(el("h2", { class: "footer-heading" }, headingText));

  const list = el("ul", { class: "footer-links" });
  items.forEach(([label, href]) => {
    const li = el("li");
    li.appendChild(el("a", { class: "footer-link", href }, label));
    list.appendChild(li);
  });
  nav.appendChild(list);
  return nav;
}

// Add the site footer at the end of the page (once).
export function renderSiteFooter() {
  if (document.getElementById("site-footer")) return;
  ensureFooterStyles();

  const footer = el("footer", { id: "site-footer", class: "site-footer" });
  const container = el("div", { class: "footer-container" });
  const grid = el("div", { class: "footer-grid" });

  // ----- Column 1: Brand mark, tagline, Become a Seller CTA -----
  const brandCol = el("div", { class: "footer-brand-col" });
  const brandLink = el("a", { class: "footer-logo-link", href: ROUTES.home, "aria-label": SITE_NAME + " home" });
  const logoImg = el("img", { class: "footer-logo", src: FOOTER_LOGO_URL, alt: SITE_NAME });
  brandLink.appendChild(logoImg);

  const tagline = el(
    "p",
    { class: "footer-tagline" },
    "Celebrating the artistry, stories, and strength of Filipino creators with disabilities."
  );

  const sellerBtn = el("a", { class: "footer-seller-btn", href: ROUTES.sellerApply }, "Become a Seller");
  brandCol.append(brandLink, tagline, sellerBtn);

  // ----- Column 2: Explore -----
  const exploreCol = createLinkColumn("Explore", "Explore", [
    ["Shop all", ROUTES.shop],
    ["Meet the artists", ROUTES.artists],
    ["Our story", ROUTES.about],
    ["Commissions", ROUTES.shop + "?commission=1"],
    ["About us", ROUTES.about],
  ]);

  // ----- Column 3: Help -----
  const helpCol = createLinkColumn("Help", "Help", [
    ["Shipping & returns", ROUTES.about + "#values-heading"],
    ["Care guide", ROUTES.shop],
    ["FAQs", ROUTES.about + "#about-heading"],
    ["Contact us", ROUTES.inbox],
  ]);

  // ----- Column 4: Notes from our community -----
  const newsletterCol = el("div", { class: "footer-col footer-newsletter" });
  newsletterCol.appendChild(el("h2", { class: "footer-heading" }, "Notes from our community"));
  newsletterCol.appendChild(
    el("p", { class: "footer-note" }, "Stories, new work, and quiet inspiration\u2014sent with care.")
  );

  const form = el("form", { class: "footer-form", novalidate: "" });
  const inputId = "footer-newsletter-email";
  const label = el("label", { class: "visually-hidden", for: inputId }, "Your email address");
  const input = el("input", {
    type: "email",
    id: inputId,
    class: "footer-input",
    name: "email",
    placeholder: "Your email address",
    autocomplete: "email",
  });
  const submitBtn = el("button", { type: "submit", class: "footer-submit", "aria-label": "Subscribe" });
  submitBtn.innerHTML =
    '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>';
  const status = el("p", { class: "footer-form-status", role: "status", "aria-live": "polite" });

  form.append(label, input, submitBtn);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const email = input.value.trim();
    if (!email || !email.includes("@")) {
      status.textContent = "Please enter a valid email address.";
      input.focus();
      return;
    }
    status.textContent = "Thank you for joining our community updates.";
    form.reset();
  });

  newsletterCol.append(form, status);

  grid.append(brandCol, exploreCol, helpCol, newsletterCol);

  // ----- Bottom legal / copyright row -----
  const bottom = el("div", { class: "footer-bottom" });
  const copy = el(
    "p",
    { class: "footer-copy" },
    "\u00a9 " + new Date().getFullYear() + " " + SITE_NAME + ". Made for Tahanang Walang Hagdanan, Inc."
  );

  const legalNav = el("nav", { class: "footer-legal", "aria-label": "Legal" });
  const legalList = [
    ["Privacy", ROUTES.about],
    ["Terms", ROUTES.about],
    ["Accessibility", ROUTES.about + "#values-heading"],
  ];
  legalList.forEach(([labelText, href], index) => {
    if (index > 0) {
      legalNav.appendChild(el("span", { class: "footer-legal-sep", "aria-hidden": "true" }, " \u00b7 "));
    }
    legalNav.appendChild(el("a", { class: "footer-legal-link", href }, labelText));
  });

  bottom.append(copy, legalNav);
  container.append(grid, bottom);
  footer.appendChild(container);
  document.body.appendChild(footer);
}
