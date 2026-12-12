// ============================================================
// Site branding. Loads the single row of public.system_settings (written by the Super Admin
// "System Branding" page) and applies it: site title, logos, favicon, announcement bar and footer wording.
// Every value is optional. A field that is empty (or the whole request failing) falls back to the
// built-in defaults, so the site always looks right.
//
// Imported by siteHeader.js (all pages with the header) and by the login / register / reset pages.
// The header and footer are drawn a moment after this file loads, so a small observer re-applies the
// branding to anything the page adds later.
// ============================================================
import { SITE_NAME } from "../config/constants.js";
import { supabase } from "../supabase/supabaseClient.js";

const DEFAULT_PARTNER_COPY = "Made for Tahanang Walang Hagdanan, Inc.";

// Text from the database: trimmed, or "" when empty / not text.
function cleanText(value) {
  return typeof value === "string" ? value.trim() : "";
}

// Image addresses must be http(s). Anything else (javascript:, data:, junk) is ignored.
function cleanUrl(value) {
  const text = cleanText(value);
  if (!text) return "";
  try {
    const url = new URL(text);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : "";
  } catch (error) {
    return "";
  }
}

function pickImage(row, urlColumn, altColumn) {
  const url = cleanUrl(row[urlColumn]);
  return { url, alt: url ? cleanText(row[altColumn]) : "" };
}

// What the rest of the site gets. Empty strings mean "use the built-in default".
function toBranding(row) {
  const source = row || {};
  return {
    siteTitle: cleanText(source.site_title) || SITE_NAME,
    announcement: cleanText(source.announcement_bar),
    footerText: cleanText(source.footer_text),
    partnerCopy: cleanText(source.partner_copy),
    aboutContent: cleanText(source.about_content),
    headerLogo: pickImage(source, "logo_header_url", "logo_header_alt"),
    footerLogoLight: pickImage(source, "logo_light_url", "logo_light_alt"),
    footerLogoDark: pickImage(source, "logo_dark_url", "logo_dark_alt"),
    favicon: pickImage(source, "favicon_url", "favicon_alt"),
  };
}

const DEFAULT_BRANDING = toBranding(null);
let loading = null;
let latest = DEFAULT_BRANDING;

// Loads the settings once per page. Never throws: on any problem the defaults are returned.
export function getBranding() {
  if (!loading) {
    loading = (async () => {
      try {
        const { data, error } = await supabase.from("system_settings").select("*").eq("id", 1).maybeSingle();
        if (error) {
          console.error("Could not load branding:", error.message);
          return DEFAULT_BRANDING;
        }
        return toBranding(data);
      } catch (error) {
        console.error("Could not load branding:", error);
        return DEFAULT_BRANDING;
      }
    })();
  }
  return loading;
}

// ---------- Applying it to the page (each setter changes the page only when the value differs) ----------
function setText(node, text) {
  if (node && node.textContent !== text) node.textContent = text;
}

function setImage(img, image) {
  if (!img || !image.url) return;
  if (!img.dataset.defaultSrc) img.dataset.defaultSrc = img.getAttribute("src") || "";
  if (img.getAttribute("src") !== image.url) {
    // If the custom file cannot load, go back to the built-in image instead of showing a broken one
    img.addEventListener("error", () => {
      if (img.dataset.defaultSrc && img.getAttribute("src") !== img.dataset.defaultSrc) img.setAttribute("src", img.dataset.defaultSrc);
    }, { once: true });
    img.setAttribute("src", image.url);
  }
  if (image.alt && img.getAttribute("alt") !== image.alt) img.setAttribute("alt", image.alt);
}

// True when the element's background is light (so the dark footer logo is the readable one).
function hasLightBackground(node) {
  const parts = (getComputedStyle(node).backgroundColor.match(/[\d.]+/g) || []).map(Number);
  if (parts.length < 3 || parts[3] === 0) return false;
  return 0.299 * parts[0] + 0.587 * parts[1] + 0.114 * parts[2] > 150;
}

function applyFavicon(favicon) {
  if (!favicon.url) return;
  let link = document.querySelector('link[rel~="icon"]');
  if (!link) {
    link = document.createElement("link");
    link.rel = "icon";
    document.head.appendChild(link);
  }
  link.removeAttribute("type"); // the old type (for example image/svg+xml) may not match the new file
  if (link.getAttribute("href") !== favicon.url) link.setAttribute("href", favicon.url);
}

export function applyBranding(branding = latest) {
  latest = branding;

  // Site title
  document.querySelectorAll("[data-site-name]").forEach((node) => setText(node, branding.siteTitle));
  const title = document.title.replace(/\|.*$/, "| " + branding.siteTitle);
  if (document.title !== title) document.title = title;

  // Header logo (desktop, phone top bar and admin sidebar)
  document.querySelectorAll(".brand-logo, .m-brand-logo, .sb-brand-logo").forEach((img) => setImage(img, branding.headerLogo));

  // Announcement bar
  if (branding.announcement) setText(document.querySelector(".header-announcement"), branding.announcement);

  // Footer logo: the dark one only when the footer background is light
  const footer = document.getElementById("site-footer");
  const footerLogo = document.querySelector(".footer-logo");
  if (footer && footerLogo) {
    const light = branding.footerLogoLight;
    const dark = branding.footerLogoDark;
    setImage(footerLogo, hasLightBackground(footer) && dark.url ? dark : light.url ? light : dark);
  }

  // Footer bottom line: footer copy + partner attribution
  const line = document.querySelector(".footer-copy > span:first-child");
  if (line) {
    const copy = branding.footerText || "© " + new Date().getFullYear() + " " + branding.siteTitle + ".";
    setText(line, copy + " " + (branding.partnerCopy || DEFAULT_PARTNER_COPY));
  }

  applyFavicon(branding.favicon);
}

// Show the built-in defaults straight away (login pages get their site name with no wait), then the saved branding.
applyBranding(DEFAULT_BRANDING);

// Load once, apply, then keep applying to anything the page draws afterwards (header, footer, About text).
getBranding().then((branding) => {
  applyBranding(branding);
  let queued = false;
  new MutationObserver((records) => {
    if (queued || !records.some((record) => record.addedNodes.length > 0)) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; applyBranding(latest); });
  }).observe(document.body, { childList: true, subtree: true });
});