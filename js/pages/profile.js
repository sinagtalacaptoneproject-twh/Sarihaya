// ============================================================
// My Profile page (pages/profile.html) for buyers, artists and admins.
//   - checks the login, then fills the name, role, email, photo and details
//   - shows only the menu groups that match the person's role (data-roles)
//   - opens and closes the pop-up sheets (Personal Information, Accessibility, ...)
//   - Personal Information form saves through the services in js/services
//   - Text size choices (Extra small ... Extra large) are saved on this device
// ============================================================
import { setupPage } from "../components/pageSetup.js";
import { setupLogoutButton } from "../components/logoutButton.js";
import { getMyUserProfile, saveMyUserProfile } from "../services/userProfileService.js";
import { updateMyName } from "../services/profileService.js";
import { getMyOrderCounts } from "../services/orderService.js";
import { getMyLatestApplication } from "../services/sellerApplicationService.js";
import { isSafeImageUrl } from "../components/artworkCard.js";
import { TEXT_SIZES, getTextSize, saveTextSize } from "../utils/preferences.js";
import { ORDER_TABS, ROLES, ROUTES, isAdminRole } from "../config/constants.js";

const $ = (id) => document.getElementById(id);
const ALL_ROLES = [ROLES.BUYER, ROLES.ARTIST, ROLES.ADMIN, ROLES.SUPER_ADMIN];
const ROLE_LABELS = { buyer: "Customer", artist: "Artist", admin: "Admin", super_admin: "Super admin" };

let profile = null;
let details = null;

// "admin" in data-roles also covers the super admin
function roleKey(role) { return isAdminRole(role) ? "admin" : role; }

function applyRoles() {
  const key = roleKey(profile.role);
  document.querySelectorAll("[data-roles]").forEach((node) => {
    const allowed = node.dataset.roles.split(/\s+/);
    node.hidden = !allowed.includes(key);
  });
}

function showAvatar(image, silhouette, url) {
  const ok = isSafeImageUrl(url);
  if (ok) image.src = url;
  image.hidden = !ok;
  if (silhouette) silhouette.hidden = ok;
}

function showHero() {
  $("profile-name").textContent = profile.full_name || "Your name";
  $("profile-role").textContent = ROLE_LABELS[profile.role] || profile.role;
  $("profile-email").textContent = profile.email || "";

  const url = details && details.avatar_url;
  showAvatar($("hero-avatar"), $("hero-silhouette"), url);
  showAvatar($("current-avatar"), $("current-avatar").nextElementSibling, url);
  $("remove-avatar-row").hidden = !(details && details.avatar_path);

  const meta = $("hero-meta");
  meta.replaceChildren();
  if (details && details.location) {
    const item = document.createElement("li");
    item.textContent = details.location;
    meta.appendChild(item);
  }
  meta.hidden = meta.children.length === 0;
}

function fillForm() {
  $("full-name").value = profile.full_name || "";
  $("location").value = (details && details.location) || "";
  $("phone").value = (details && details.phone) || "";
  $("interests").value = (details && details.interests) || "";
  $("bio").value = (details && details.bio) || "";
}

// ---------- Pop-up sheets ----------
function setupSheets() {
  document.querySelectorAll("[data-open]").forEach((button) => {
    button.addEventListener("click", () => {
      const dialog = $(button.dataset.open);
      if (dialog && typeof dialog.showModal === "function" && !dialog.open) dialog.showModal();
      if (dialog && dialog.id === "help-dialog") openHelp();
    });
  });
  document.querySelectorAll("dialog.pf-sheet").forEach((dialog) => {
    dialog.querySelectorAll("[data-close]").forEach((button) => button.addEventListener("click", () => dialog.close()));
    // A click on the dimmed area outside the sheet closes it
    dialog.addEventListener("click", (event) => { if (event.target === dialog) dialog.close(); });
  });
}

// ---------- Help Center = the help chatbot ----------
// The chatbot code is only loaded the first time the Help Center is opened.
let helpChat = null;
let helpLoading = false;

async function openHelp() {
  const host = $("help-chat");
  if (helpChat) { helpChat.focusInput(); return; }
  if (helpLoading) return;
  helpLoading = true;
  try {
    const { createChatbot } = await import("../components/chatbot.js");
    helpChat = createChatbot({ profile });
    host.replaceChildren(helpChat.element);
    helpChat.start();
  } catch (error) {
    console.error("Could not open the help chat:", error);
    host.textContent = "The help assistant can\u2019t open right now. Please try again in a few minutes.";
  } finally {
    helpLoading = false;
  }
}

// ---------- Phone app bar: back button and the 3-line menu ----------
function setupAppBar() {
  const back = $("back-button");
  back.addEventListener("click", () => {
    // Go back one page; if this page was opened directly, go to Home instead
    if (window.history.length > 1 && document.referrer) window.history.back();
    else window.location.href = ROUTES.home;
  });

  const toggle = $("app-menu-toggle");
  const menu = $("app-menu");
  const setOpen = (open) => {
    menu.hidden = !open;
    toggle.setAttribute("aria-expanded", String(open));
    toggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    toggle.querySelector("use").setAttribute("href", open ? "#i-close" : "#i-menu");
  };
  toggle.addEventListener("click", () => setOpen(menu.hidden));
  document.addEventListener("click", (event) => {
    if (!menu.hidden && !menu.contains(event.target) && !toggle.contains(event.target)) setOpen(false);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !menu.hidden) { setOpen(false); toggle.focus(); }
  });
}

// ---------- Text size ----------
function setupTextSize() {
  const holder = $("text-size-options");
  const current = $("text-size-current");
  const paint = () => {
    const entry = TEXT_SIZES.find((size) => size.value === getTextSize()) || TEXT_SIZES[0];
    current.textContent = entry.label;
  };

  TEXT_SIZES.forEach((entry) => {
    const label = document.createElement("label");
    label.className = "pf-size";

    const input = document.createElement("input");
    input.type = "radio";
    input.name = "text-size";
    input.value = entry.value;
    input.checked = entry.value === getTextSize();
    input.addEventListener("change", () => {
      saveTextSize(entry.value);
      $("text-size-note").textContent = "Text size set to " + entry.label.toLowerCase() + ". Saved on this device only.";
      paint();
    });

    const sample = document.createElement("span");
    sample.className = "pf-size-sample";
    sample.setAttribute("aria-hidden", "true");
    sample.textContent = "Aa";
    sample.style.fontSize = entry.percent; // the sample letters show roughly how big this size is

    const name = document.createElement("span");
    name.className = "pf-size-name";
    name.textContent = entry.label + " ";
    const pct = document.createElement("span");
    pct.className = "pf-size-pct";
    pct.textContent = "(" + entry.percent + ")";
    name.appendChild(pct);

    const tick = document.createElement("span");
    tick.className = "pf-size-tick";
    tick.setAttribute("aria-hidden", "true");
    tick.textContent = "✓";

    label.append(input, sample, name, tick);
    holder.appendChild(label);
  });
  paint();
}

// ---------- Personal information form ----------
function setupForm() {
  const form = $("profile-form");
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const message = $("form-message");
    const success = $("form-success");
    message.textContent = "";
    success.textContent = "";
    $("full-name-error").textContent = "";
    $("avatar-error").textContent = "";

    const fullName = $("full-name").value.trim();
    if (!fullName) { $("full-name-error").textContent = "Enter your display name."; $("full-name").focus(); return; }

    const file = $("avatar").files[0] || null;
    const button = $("save-button");
    button.disabled = true;

    let error = null;
    if (fullName !== (profile.full_name || "")) ({ error } = await updateMyName(fullName));
    if (!error) {
      ({ error } = await saveMyUserProfile({
        bio: $("bio").value.trim(),
        location: $("location").value.trim(),
        phone: $("phone").value.trim(),
        interests: $("interests").value.trim(),
        avatarFile: file,
        removeAvatar: $("remove-avatar").checked,
      }));
    }
    button.disabled = false;
    if (error) { message.textContent = error; return; }

    profile.full_name = fullName;
    $("avatar").value = "";
    $("remove-avatar").checked = false;
    ({ details } = await getMyUserProfile());
    showHero();
    success.textContent = "Your profile was updated.";
  });
}

// ---------- Seller application status (customers only) ----------
async function showSellerStatus() {
  if (profile.role !== ROLES.BUYER) return;
  const { application } = await getMyLatestApplication();
  if (!application) return;
  const pill = $("seller-pill");
  const labels = { pending: "Under review", approved: "Approved", rejected: "Not approved" };
  pill.textContent = labels[application.status] || "";
  pill.hidden = !pill.textContent;
  if (application.status === "pending") $("seller-text").textContent = "Your application is being reviewed by our team.";
}

// ---------- My purchases numbers (Pending / To receive / To review) ----------
// Uses the same stage groups as the My Orders tabs, so the numbers match what that page shows.
async function showPurchaseCounts() {
  const names = ["pending", "to-receive", "to-review"];
  const groups = {};
  ORDER_TABS.filter((entry) => names.includes(entry.value)).forEach((entry) => { groups[entry.value] = entry.statuses; });
  const { counts } = await getMyOrderCounts(groups);
  names.forEach((name) => {
    if (!(name in counts)) return;
    const value = counts[name];
    $("count-" + name).textContent = String(value);
    $("count-" + name + "-sr").textContent = value + (value === 1 ? " order" : " orders");
  });
}

async function init() {
  profile = await setupPage(ALL_ROLES, ROUTES.profile);
  if (!profile) return;

  setupLogoutButton("profile-logout");
  setupAppBar();
  setupSheets();
  setupTextSize();
  setupForm();
  applyRoles();
  showHero();
  fillForm();

  if (profile.role === ROLES.ARTIST) $("portfolio-link").href = ROUTES.artistEditProfile;

  const loaded = await getMyUserProfile();
  if (loaded.error) {
    $("form-message").textContent = loaded.error;
    $("save-button").disabled = true; // so a failed load can never overwrite the saved details
  } else {
    details = loaded.details;
    showHero();
    fillForm();
  }
  showSellerStatus();
  if (profile.role === ROLES.BUYER) showPurchaseCounts();
}

init();
