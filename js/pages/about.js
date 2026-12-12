// js/pages/about.js
// ===== 1) ADD to the imports =====
import { getSystemSettings } from "../services/adminService.js";

// ===== 2) ADD this function above init() =====
// Replaces the static story only when the Super Admin has saved text. textContent only.
async function showPageCopy() {
  const { settings } = await getSystemSettings();
  if (!settings) return;
  const story = document.querySelector(".about-story");

  const paragraphs = (settings.about_content || "").split(/\n\s*\n/).map((text) => text.trim()).filter(Boolean);
  if (paragraphs.length) {
    story.querySelectorAll("p:not(.about-story-sub)").forEach((node) => node.remove());
    story.append(...paragraphs.map((text) => Object.assign(document.createElement("p"), { textContent: text })));
  }

  const partner = (settings.partner_copy || "").trim();
  if (partner) story.append(Object.assign(document.createElement("p"), { textContent: partner }));
}

// ===== 3) REPLACE init() =====
async function init() {
  await setupPublicPage(ROUTES.about);
  document.getElementById("makers-all").href = ROUTES.artists;
  document.getElementById("makers-join").href = ROUTES.sellerApply;
  await Promise.all([showPageCopy(), showMakers()]);
}