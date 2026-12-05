// ============================================================
// Profile page: the logged-in user customizes their OWN profile
// (photo, name, about me, location, phone, interests) and display settings.
// ============================================================
import { setupPage } from "../components/pageSetup.js";
import { isSafeImageUrl } from "../components/artworkCard.js";
import { updateMyName } from "../services/profileService.js";
import { getMyUserProfile, saveMyUserProfile } from "../services/userProfileService.js";
import { getMyLatestApplication } from "../services/sellerApplicationService.js";
import {
  validateFullName,
  validateLocation,
  validateOptionalPhone,
  validateInterests,
  validateUserBio,
  validateOptionalImageFile,
} from "../utils/validators.js";
import { TEXT_SIZES, getTextSize, saveTextSize } from "../utils/preferences.js";
import { ROLES, ROUTES } from "../config/constants.js";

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

// Show the current photo (or the "no photo" text).
function showAvatar(url) {
  const image = document.getElementById("current-avatar");
  const hasPhoto = isSafeImageUrl(url);
  if (hasPhoto) image.src = url;
  image.hidden = !hasPhoto;
  document.getElementById("no-avatar").hidden = hasPhoto;
  document.getElementById("remove-avatar-row").hidden = !hasPhoto;
  removeAvatarInput.checked = false;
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
    return;
  }
  fields.location.input.value = details.location || "";
  fields.phone.input.value = details.phone || "";
  fields.interests.input.value = details.interests || "";
  fields.bio.input.value = details.bio || "";
  showAvatar(details.avatar_url);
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
  formSuccess.textContent = "Your profile was updated.";
  await loadDetails(); // refresh so a new photo shows
}

// Fill the text size dropdown and save changes on this device.
function setupTextSize() {
  const select = document.getElementById("text-size");
  TEXT_SIZES.forEach((size) => {
    const option = document.createElement("option");
    option.value = size.value;
    option.textContent = size.label;
    select.appendChild(option);
  });
  select.value = getTextSize();

  select.addEventListener("change", () => {
    saveTextSize(select.value);
    document.getElementById("text-size-note").textContent = "Text size saved on this device.";
  });
}

// Show the "Become a Seller" option, or the status of the user's application.
async function showSellerSection(profile) {
  if (profile.role === ROLES.ADMIN) return; // admins review applications, they do not sell

  const section = document.getElementById("seller-section");
  const text = document.getElementById("seller-text");
  const link = document.getElementById("seller-link");
  section.hidden = false;

  // Approved sellers
  if (profile.role === ROLES.ARTIST) {
    text.textContent = "You are an approved seller.";
    link.href = ROUTES.artistDashboard;
    link.textContent = "Go to Artist Dashboard";
    link.hidden = false;
    document.getElementById("portfolio-link").href = ROUTES.artistEditProfile;
    document.getElementById("portfolio-row").hidden = false;
    return;
  }

  // Regular accounts: check for an application
  const { application, error } = await getMyLatestApplication();
  if (error) {
    text.textContent = error;
    return;
  }

  if (application && application.status === "pending") {
    text.textContent = "Your seller application is being reviewed by an administrator.";
    link.href = ROUTES.sellerApply;
    link.textContent = "View application status";
  } else if (application && application.status === "rejected") {
    text.textContent = "Your last seller application was not approved. Reason: " + (application.review_note || "none given") + ".";
    link.href = ROUTES.sellerApply;
    link.textContent = "Apply again";
  } else {
    text.textContent = "Are you a Filipino artist with a disability? Apply to sell your artworks on Sarihaya. We verify every seller, and an administrator reviews each application.";
    link.href = ROUTES.sellerApply;
    link.textContent = "Become a Seller";
  }
  link.hidden = false;
}

async function init() {
  const profile = await setupPage([ROLES.BUYER, ROLES.ARTIST, ROLES.ADMIN]);
  if (!profile) return;

  document.getElementById("profile-email").textContent = profile.email;
  document.getElementById("profile-role").textContent = profile.role;
  fields.fullName.input.value = profile.full_name || "";

  setupTextSize();
  form.addEventListener("submit", handleSave);
  await loadDetails();
  await showSellerSection(profile);
}

init();
