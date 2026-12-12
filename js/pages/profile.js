// ============================================================
// Profile page: a phone-style account hub.
// The user sees their photo and name, a purchases summary and a menu. Personal details, text size and privacy
// open as sheets. The form logic (validation, saving, photo upload) is the same as before.
// ============================================================
import { setupPage } from "../components/pageSetup.js";
import { isSafeImageUrl } from "../components/artworkCard.js";
import { applyAvatar } from "../components/avatar.js";
import { updateMyName } from "../services/profileService.js";
import {
  getMyUserProfile,
  saveMyUserProfile,
  getMyDeliveryAddress,
  saveMyDeliveryAddress,
  clearMyDeliveryAddress,
} from "../services/userProfileService.js";
import { fillProvinceOptions, setupAddressAssist } from "../components/addressAssist.js";
import { getMyLatestApplication } from "../services/sellerApplicationService.js";
import { getMyOrderCounts } from "../services/orderService.js";
import { setupLogoutButton } from "../components/logoutButton.js";
import { showToast } from "../components/toast.js";
import { savedCount, wishlistReady } from "../utils/wishlist.js";
import {
  validateFullName,
  validateLocation,
  validateOptionalPhone,
  validateInterests,
  validateUserBio,
  validateOptionalImageFile,
  validateRecipientName,
  validateContactNumber,
  validateAddressLine,
  validateCity,
  validateProvince,
  validatePostalCode,
  formatPhPhone,
} from "../utils/validators.js";
import { ALL_PROVINCES } from "../config/philippines.js";
import { TEXT_SIZES, getTextSize, saveTextSize } from "../utils/preferences.js";
import { ADMIN_ROLES, ROLES, ROUTES, SITE_NAME, ORDER_TABS, ADMIN_LINKS, isAdminRole } from "../config/constants.js";

const form = document.getElementById("profile-form");
const saveButton = document.getElementById("save-button");
const formMessage = document.getElementById("form-message");
const formSuccess = document.getElementById("form-success");
const removeAvatarInput = document.getElementById("remove-avatar");

// Every field: its input element and the element that shows its error.
const fields = {
  avatar: { input: document.getElementById("avatar"), error: document.getElementById("avatar-error") },
  fullName: { input: document.getElementById("full-name"), error: document.getElementById("full-name-error") },
  location: { input: document.getElementById("location"), error: document.getElementById("location-error") },
  phone: { input: document.getElementById("phone"), error: document.getElementById("phone-error") },
  interests: { input: document.getElementById("interests"), error: document.getElementById("interests-error") },
  bio: { input: document.getElementById("bio"), error: document.getElementById("bio-error") },
};

function clearMessages() {
  formMessage.textContent = "";
  formSuccess.textContent = "";
  Object.values(fields).forEach(({ input, error }) => {
    error.textContent = "";
    input.removeAttribute("aria-invalid");
  });
}

function showFieldError(field, message) {
  field.error.textContent = message;
  if (message) field.input.setAttribute("aria-invalid", "true");
}

// Show the current photo (or the default profile picture) in the sheet AND in the page header.
function showAvatar(url) {
  const hasPhoto = isSafeImageUrl(url);
  [["current-avatar", "no-avatar"], ["hero-avatar", "hero-silhouette"]].forEach(([imageId, silhouetteId]) => {
    applyAvatar(document.getElementById(imageId), url, "Your profile photo", "Default profile picture");
    document.getElementById(silhouetteId).style.display = "none"; // the old gold outline is no longer needed
  });
  document.getElementById("remove-avatar-row").hidden = !hasPhoto;
  removeAvatarInput.checked = false;
}

// Small "Quezon City" and favorite-style tags under the name (only the user sees them).
function showMeta(details) {
  const list = document.getElementById("hero-meta");
  list.replaceChildren();
  const add = (text, className) => {
    const item = document.createElement("li");
    item.textContent = text;
    if (className) item.className = className;
    list.appendChild(item);
  };
  if (details && details.location) add(details.location, "is-place");
  if (details && details.interests) {
    details.interests.split(",").map((text) => text.trim()).filter(Boolean).slice(0, 4).forEach((text) => add(text));
  }
  list.hidden = list.children.length === 0;
}

// Fill the form with the saved personal details.
async function loadDetails() {
  const { details, error } = await getMyUserProfile();
  if (error) {
    formMessage.textContent = error;
    return;
  }
  if (!details) {
    showAvatar(null);
    showMeta(null);
    return;
  }
  fields.location.input.value = details.location || "";
  fields.phone.input.value = details.phone || "";
  fields.interests.input.value = details.interests || "";
  fields.bio.input.value = details.bio || "";
  showAvatar(details.avatar_url);
  showMeta(details);
}

async function handleSave(event) {
  event.preventDefault();
  clearMessages();

  const values = {
    avatarFile: fields.avatar.input.files[0],
    removeAvatar: removeAvatarInput.checked,
    fullName: fields.fullName.input.value.trim(),
    location: fields.location.input.value.trim(),
    phone: fields.phone.input.value.trim(),
    interests: fields.interests.input.value.trim(),
    bio: fields.bio.input.value.trim(),
  };

  // 1. Validate before saving anything
  const problems = {
    avatar: validateOptionalImageFile(values.avatarFile),
    fullName: validateFullName(values.fullName),
    location: validateLocation(values.location),
    phone: validateOptionalPhone(values.phone),
    interests: validateInterests(values.interests),
    bio: validateUserBio(values.bio),
  };

  let hasProblem = false;
  Object.keys(problems).forEach((key) => {
    showFieldError(fields[key], problems[key]);
    if (problems[key]) hasProblem = true;
  });
  if (hasProblem) return;

  // 2. Save the name, then the personal details
  saveButton.disabled = true;
  saveButton.textContent = "Saving...";

  const nameResult = await updateMyName(values.fullName);
  const detailsResult = nameResult.error ? { error: null } : await saveMyUserProfile(values);

  saveButton.disabled = false;
  saveButton.textContent = "Save Changes";

  const error = nameResult.error || detailsResult.error;
  if (error) {
    formMessage.textContent = error;
    return;
  }

  fields.avatar.input.value = ""; // clear the file chooser
  document.getElementById("profile-name").textContent = values.fullName;
  await loadDetails(); // refresh so a new photo shows
  closeDialog(document.getElementById("personal-dialog"));
  showToast("Your profile was updated.");
}

// ---------- My Addresses (the delivery address filled in at checkout) ----------
const addressForm = document.getElementById("address-form");
const addrFields = {
  recipientName: { input: document.getElementById("addr-name"), error: document.getElementById("addr-name-error") },
  contactPhone: { input: document.getElementById("addr-phone"), error: document.getElementById("addr-phone-error") },
  addressLine: { input: document.getElementById("addr-line"), error: document.getElementById("addr-line-error") },
  city: { input: document.getElementById("addr-city"), error: document.getElementById("addr-city-error") },
  province: { input: document.getElementById("addr-province"), error: document.getElementById("addr-province-error") },
  postalCode: { input: document.getElementById("addr-postal"), error: document.getElementById("addr-postal-error") },
};
const addrMessage = document.getElementById("addr-message");
const addrSave = document.getElementById("addr-save");
const addrRemove = document.getElementById("addr-remove");

const addrChecks = {
  recipientName: () => validateRecipientName(addrFields.recipientName.input.value.trim()),
  contactPhone: () => validateContactNumber(addrFields.contactPhone.input.value.trim()),
  addressLine: () => validateAddressLine(addrFields.addressLine.input.value.trim()),
  city: () => validateCity(addrFields.city.input.value.trim()),
  province: () => validateProvince(addrFields.province.input.value),
  postalCode: () => validatePostalCode(addrFields.postalCode.input.value.trim(), addrFields.province.input.value),
};

function clearAddressErrors() {
  addrMessage.textContent = "";
  Object.values(addrFields).forEach(({ input, error }) => {
    error.textContent = "";
    input.removeAttribute("aria-invalid");
  });
}

function showAddressError(key, message) {
  addrFields[key].error.textContent = message;
  if (message) addrFields[key].input.setAttribute("aria-invalid", "true");
}

// The line under "My Addresses": where it is, or an invitation to add one
function showAddressSummary(address) {
  const sub = document.getElementById("address-sub");
  sub.textContent = address
    ? [address.city, address.province].filter(Boolean).join(", ") + " (saved)"
    : "Add your delivery address";
  addrRemove.hidden = !address;
}

async function loadAddress(profile) {
  const [{ address }, { details }] = await Promise.all([getMyDeliveryAddress(), getMyUserProfile()]);
  addrFields.recipientName.input.value = (address && address.recipientName) || profile.full_name || "";
  addrFields.contactPhone.input.value = (address && address.contactPhone) || (details && details.phone ? formatPhPhone(details.phone) : "");
  if (address) {
    addrFields.addressLine.input.value = address.addressLine;
    addrFields.city.input.value = address.city;
    if (ALL_PROVINCES.includes(address.province)) addrFields.province.input.value = address.province;
    addrFields.postalCode.input.value = address.postalCode;
  }
  showAddressSummary(address);
}

async function handleAddressSave(event) {
  event.preventDefault();
  clearAddressErrors();

  let hasProblem = false;
  Object.keys(addrChecks).forEach((key) => {
    const message = addrChecks[key]();
    showAddressError(key, message);
    if (message) hasProblem = true;
  });
  if (hasProblem) return;

  const values = {
    recipientName: addrFields.recipientName.input.value.trim(),
    contactPhone: formatPhPhone(addrFields.contactPhone.input.value.trim()),
    addressLine: addrFields.addressLine.input.value.trim(),
    city: addrFields.city.input.value.trim(),
    province: addrFields.province.input.value,
    postalCode: addrFields.postalCode.input.value.trim(),
  };

  addrSave.disabled = true;
  addrSave.textContent = "Saving...";
  const { error } = await saveMyDeliveryAddress(values);
  addrSave.disabled = false;
  addrSave.textContent = "Save Address";

  if (error) {
    addrMessage.textContent = error;
    return;
  }
  addrFields.contactPhone.input.value = values.contactPhone;
  showAddressSummary(values);
  closeDialog(document.getElementById("address-dialog"));
  showToast("Your address was saved.");
}

async function handleAddressRemove() {
  clearAddressErrors();
  const { error } = await clearMyDeliveryAddress();
  if (error) {
    addrMessage.textContent = error;
    return;
  }
  ["addressLine", "city", "postalCode"].forEach((key) => { addrFields[key].input.value = ""; });
  addrFields.province.input.value = "";
  showAddressSummary(null);
  closeDialog(document.getElementById("address-dialog"));
  showToast("Your saved address was removed.");
}

function setupAddressSheet() {
  fillProvinceOptions(addrFields.province.input);
  setupAddressAssist({
    fields: addrFields,
    gpsButton: document.getElementById("addr-use-location"),
    gpsStatus: document.getElementById("addr-gps-status"),
    postalHelp: document.getElementById("addr-postal-help"),
    postalChoice: document.getElementById("addr-postal-choice"),
    onFilled: clearAddressErrors,
  });
  // Tell the person about a problem right when they leave a field (empty fields wait for "Save")
  Object.keys(addrChecks).forEach((key) => {
    const { input } = addrFields[key];
    input.addEventListener(key === "province" ? "change" : "blur", () => {
      if (key === "contactPhone" && input.value.trim() && !addrChecks.contactPhone()) input.value = formatPhPhone(input.value);
      if (!input.value.trim()) return;
      showAddressError(key, "");
      input.removeAttribute("aria-invalid");
      showAddressError(key, addrChecks[key]());
      if (key === "province" && addrFields.postalCode.input.value.trim()) {
        addrFields.postalCode.error.textContent = "";
        addrFields.postalCode.input.removeAttribute("aria-invalid");
        showAddressError("postalCode", addrChecks.postalCode());
      }
    });
  });
  addressForm.addEventListener("submit", handleAddressSave);
  addrRemove.addEventListener("click", handleAddressRemove);
}

// ---------- Sheets (dialogs) ----------
function openDialog(dialog) {
  if (typeof dialog.showModal === "function") dialog.showModal();
  else dialog.setAttribute("open", "");
}

function closeDialog(dialog) {
  if (typeof dialog.close === "function") dialog.close();
  else dialog.removeAttribute("open");
}

function setupDialogs() {
  document.querySelectorAll("[data-open]").forEach((button) => {
    button.addEventListener("click", () => openDialog(document.getElementById(button.dataset.open)));
  });
  document.querySelectorAll("dialog.pf-sheet").forEach((dialog) => {
    dialog.querySelectorAll("[data-close]").forEach((button) => {
      button.addEventListener("click", () => closeDialog(dialog));
    });
    // Tapping the dark area outside the sheet closes it
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) closeDialog(dialog);
    });
  });
}

// ---------- Help Center (the help chatbot) ----------
// The chat code and its rules are loaded the first time someone opens the Help Center.
// profile.html#help opens it straight away (handy for links from other pages).
function setupHelpCenter(profile) {
  const dialog = document.getElementById("help-dialog");
  const host = document.getElementById("help-chat");
  let chat = null;
  let loading = false;

  async function mountChat() {
    if (chat || loading) return;
    loading = true;
    try {
      const { createChatbot } = await import("../components/chatbot.js");
      chat = createChatbot({ profile });
      host.replaceChildren(chat.element);
      chat.start();
    } catch (error) {
      console.error("Could not open the Help Center:", error);
      host.textContent = "The Help Center can’t open right now. Please try again in a few minutes.";
    } finally {
      loading = false;
    }
  }

  document.querySelectorAll('[data-open="help-dialog"]').forEach((button) => {
    button.addEventListener("click", mountChat); // (setupDialogs opens the sheet)
  });

  if (window.location.hash === "#help" && !isAdminRole(profile.role)) {
    openDialog(dialog);
    mountChat();
  }
}

// Phone app bar: back button and the small quick-links menu.
function setupAppBar() {
  document.getElementById("back-button").addEventListener("click", () => {
    if (window.history.length > 1) window.history.back();
    else window.location.href = ROUTES.home; // (admins are sent on to their dashboard by the storefront pages)
  });

  const toggle = document.getElementById("app-menu-toggle");
  const menu = document.getElementById("app-menu");
  function setOpen(open) {
    menu.hidden = !open;
    toggle.setAttribute("aria-expanded", String(open));
    toggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
  }
  toggle.addEventListener("click", () => setOpen(menu.hidden));
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !menu.hidden) {
      setOpen(false);
      toggle.focus();
    }
  });
}

// Show the chosen photo right away in the sheet (it is only saved when the user taps Save Changes).
function setupAvatarPreview() {
  const input = fields.avatar.input;
  let previewUrl = null;
  input.addEventListener("change", () => {
    const file = input.files[0];
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = null;
    if (!file || !file.type.startsWith("image/")) return;
    previewUrl = URL.createObjectURL(file);
    const image = document.getElementById("current-avatar");
    image.src = previewUrl;
    image.hidden = false;
    document.getElementById("no-avatar").style.display = "none";
    removeAvatarInput.checked = false;
  });
}

// ---------- Text size (saved on this device) ----------
const SIZE_SAMPLES = { normal: "1.05rem", large: "1.4rem", xlarge: "1.8rem" };

function setupTextSize() {
  const group = document.getElementById("text-size-options");
  const note = document.getElementById("text-size-note");
  const current = document.getElementById("text-size-current");
  const saved = getTextSize();

  const showCurrent = (value) => {
    const match = TEXT_SIZES.find((size) => size.value === value);
    current.textContent = match ? match.label : "Normal";
  };

  TEXT_SIZES.forEach((size) => {
    const label = document.createElement("label");
    label.className = "pf-size";

    const input = document.createElement("input");
    input.type = "radio";
    input.name = "text-size";
    input.value = size.value;
    input.checked = size.value === saved;

    const sample = document.createElement("span");
    sample.className = "pf-size-sample";
    sample.setAttribute("aria-hidden", "true");
    sample.style.fontSize = SIZE_SAMPLES[size.value] || "1.05rem";
    sample.textContent = "Aa";

    const name = document.createElement("span");
    name.className = "pf-size-name";
    name.textContent = size.label;

    const percent = document.createElement("span");
    percent.className = "pf-size-pct";
    percent.textContent = size.percent;

    const tick = document.createElement("span");
    tick.className = "pf-size-tick";
    tick.setAttribute("aria-hidden", "true");
    tick.textContent = "✓";

    label.append(input, sample, name, percent, tick);
    group.appendChild(label);

    input.addEventListener("change", () => {
      saveTextSize(size.value);
      showCurrent(size.value);
      note.textContent = "Text size saved on this device.";
    });
  });
  showCurrent(saved);
}

// ---------- Role-based menu ----------
const ROLE_LABELS = {
  [ROLES.BUYER]: "Customer account",
  [ROLES.ARTIST]: "Artist account",
  [ROLES.ADMIN]: "Admin account",
  [ROLES.SUPER_ADMIN]: "Super Admin account",
};

// Every element with data-roles="buyer artist" is shown only to those roles.
function applyRoles(role) {
  document.querySelectorAll("[data-roles]").forEach((element) => {
    element.hidden = !element.dataset.roles.split(" ").includes(role);
  });
}

// The "Become a Seller" row changes with the user's application status.
async function showSellerRow(profile) {
  if (profile.role !== ROLES.BUYER) return; // artists use My Studio, admins review applications

  const title = document.getElementById("seller-title");
  const text = document.getElementById("seller-text");
  const link = document.getElementById("seller-link");
  const pill = document.getElementById("seller-pill");
  link.href = ROUTES.sellerApply;

  const { application, error } = await getMyLatestApplication();
  if (error) return; // keep the default "Become a Seller" text

  if (application && application.status === "pending") {
    title.textContent = "Seller Application";
    text.textContent = "An administrator is reviewing your application.";
    pill.textContent = "In review";
    pill.dataset.tone = "wait";
    pill.hidden = false;
  } else if (application && application.status === "rejected") {
    title.textContent = "Seller Application";
    text.textContent = "Not approved. Reason: " + (application.review_note || "none given") + ". You can apply again.";
    pill.textContent = "Not approved";
    pill.dataset.tone = "no";
    pill.hidden = false;
  }
}

// The three numbers in the black "My Purchases" card.
async function showPurchaseCounts() {
  const groups = {};
  ORDER_TABS.forEach((tab) => {
    if (tab.value === "pending") groups.pending = tab.statuses;
    if (tab.value === "to-receive") groups.toReceive = tab.statuses;
    if (tab.value === "to-review") groups.toReview = tab.statuses;
  });
  const { counts } = await getMyOrderCounts(groups);

  [
    ["pending", "count-pending", "Pending"],
    ["toReceive", "count-to-receive", "To receive"],
    ["toReview", "count-to-review", "To review"],
  ].forEach(([key, id, label]) => {
    const count = counts[key] || 0;
    document.getElementById(id).textContent = String(count).padStart(2, "0");
    document.getElementById(id + "-sr").textContent = ": " + count;
    document.getElementById(id.replace("count-", "tile-")).setAttribute("aria-label", label + ": " + count);
  });
}

// Admins have no storefront: their quick-links menu and phone tab bar hold only the admin pages.
function useAdminNavigation() {
  const menu = document.getElementById("app-menu");
  menu.replaceChildren();
  ADMIN_LINKS.forEach((link) => {
    const anchor = document.createElement("a");
    anchor.href = link.href;
    anchor.textContent = link.label;
    menu.appendChild(anchor);
  });

  const tabbar = document.querySelector(".pf-tabbar");
  if (tabbar) tabbar.style.display = "none"; // the menu button at the top has the same links
  document.querySelectorAll(".pf-appbar-logo").forEach((logo) => { logo.href = ROUTES.adminDashboard; });
}

async function init() {
  const profile = await setupPage([ROLES.BUYER, ROLES.ARTIST, ...ADMIN_ROLES]);
  if (!profile) return;
  if (isAdminRole(profile.role)) useAdminNavigation();

  // Page header
  document.getElementById("profile-name").textContent = profile.full_name || profile.email;
  document.getElementById("profile-role").textContent = ROLE_LABELS[profile.role] || "Account";
  document.getElementById("profile-email").textContent = profile.email;
  document.querySelectorAll(".pf-site-name").forEach((element) => { element.textContent = SITE_NAME; });
  fields.fullName.input.value = profile.full_name || "";

  wishlistReady.then(() => {
    const saved = savedCount();
    if (saved > 0) document.getElementById("favorites-sub").textContent = saved + (saved === 1 ? " saved creation" : " saved creations");
  });

  applyRoles(profile.role);
  setupDialogs();
  setupAppBar();
  setupAvatarPreview();
  setupTextSize();
  setupLogoutButton("profile-logout");
  setupAddressSheet();
  setupHelpCenter(profile);
  form.addEventListener("submit", handleSave);

  // These can load after the page is already showing
  await Promise.all([
    loadDetails(),
    loadAddress(profile),
    showSellerRow(profile),
    isAdminRole(profile.role) ? Promise.resolve() : showPurchaseCounts(),
  ]);
}

init();