// ============================================================
// Artist side: edit the public profile (portfolio) that buyers see.
// ============================================================
import { setupPage } from "../components/pageSetup.js";
import { isSafeImageUrl } from "../components/artworkCard.js";
import { getMyArtistProfile, saveMyArtistProfile } from "../services/artistProfileService.js";
import {
  validateBio,
  validateLocation,
  validateSpecialty,
  validateWebsite,
  validateShippingFee,
  validateOptionalImageFile,
  validateTagline,
  validateJourney,
  validateInspirations,
  validateAchievements,
  validateYearsActive,
  validateCommissionNote,
  validateStartingPrice,
  validateTurnaroundDays,
} from "../utils/validators.js";
import { ROLES, ROUTES } from "../config/constants.js";

const form = document.getElementById("artist-profile-form");
const saveButton = document.getElementById("save-button");
const formMessage = document.getElementById("form-message");
const formSuccess = document.getElementById("form-success");
const commissionInput = document.getElementById("commission");

// Every field: its input element and the element that shows its error.
const field = (id) => ({ input: document.getElementById(id), error: document.getElementById(id + "-error") });
const fields = {
  avatar: field("avatar"),
  tagline: field("tagline"),
  specialty: field("specialty"),
  yearsActive: field("years-active"),
  location: field("location"),
  bio: field("bio"),
  journey: field("journey"),
  inspirations: field("inspirations"),
  achievements: field("achievements"),
  website: field("website"),
  facebook: field("facebook"),
  instagram: field("instagram"),
  commissionNote: field("commission-note"),
  commissionPrice: field("commission-price"),
  commissionDays: field("commission-days"),
  shippingFee: field("shipping-fee"),
};

function clearMessages() {
  formMessage.textContent = "";
  formSuccess.textContent = "";
  Object.values(fields).forEach(({ input, error }) => {
    error.textContent = "";
    input.removeAttribute("aria-invalid");
  });
}

function showFieldError(item, message) {
  item.error.textContent = message;
  if (message) item.input.setAttribute("aria-invalid", "true");
}

// Show the current photo (or the "no photo" text).
function showAvatar(url) {
  const image = document.getElementById("current-avatar");
  const hasPhoto = isSafeImageUrl(url);
  if (hasPhoto) image.src = url;
  image.hidden = !hasPhoto;
  document.getElementById("no-avatar").hidden = hasPhoto;
}

// A saved value or an empty text for a form box.
const text = (value) => (value === null || value === undefined ? "" : value);

// Fill the form with the saved profile.
async function loadProfile() {
  const { profile, error } = await getMyArtistProfile();
  if (error) {
    formMessage.textContent = error;
    return;
  }
  if (!profile) {
    fields.shippingFee.input.value = "0";
    return; // nothing saved yet
  }

  fields.tagline.input.value = text(profile.tagline);
  fields.specialty.input.value = text(profile.specialty);
  fields.yearsActive.input.value = text(profile.years_active);
  fields.location.input.value = text(profile.location);
  fields.bio.input.value = text(profile.bio);
  fields.journey.input.value = text(profile.journey);
  fields.inspirations.input.value = text(profile.inspirations);
  fields.achievements.input.value = text(profile.achievements);
  fields.website.input.value = text(profile.website_url);
  fields.facebook.input.value = text(profile.facebook_url);
  fields.instagram.input.value = text(profile.instagram_url);
  commissionInput.checked = Boolean(profile.open_for_commission);
  fields.commissionNote.input.value = text(profile.commission_note);
  fields.commissionPrice.input.value = text(profile.commission_starting_price);
  fields.commissionDays.input.value = text(profile.commission_turnaround_days);
  fields.shippingFee.input.value = profile.shipping_fee === null || profile.shipping_fee === undefined ? "0" : profile.shipping_fee;
  showAvatar(profile.avatar_url);
}

async function handleSave(event) {
  event.preventDefault();
  clearMessages();

  const value = (item) => item.input.value.trim();
  const values = {
    avatarFile: fields.avatar.input.files[0],
    tagline: value(fields.tagline),
    specialty: value(fields.specialty),
    yearsActive: value(fields.yearsActive),
    location: value(fields.location),
    bio: value(fields.bio),
    journey: value(fields.journey),
    inspirations: value(fields.inspirations),
    achievements: value(fields.achievements),
    websiteUrl: value(fields.website),
    facebookUrl: value(fields.facebook),
    instagramUrl: value(fields.instagram),
    openForCommission: commissionInput.checked,
    commissionNote: value(fields.commissionNote),
    commissionStartingPrice: value(fields.commissionPrice),
    commissionTurnaroundDays: value(fields.commissionDays),
    shippingFee: value(fields.shippingFee),
  };

  // 1. Validate before uploading anything
  const problems = {
    avatar: validateOptionalImageFile(values.avatarFile),
    tagline: validateTagline(values.tagline),
    specialty: validateSpecialty(values.specialty),
    yearsActive: validateYearsActive(values.yearsActive),
    location: validateLocation(values.location),
    bio: validateBio(values.bio),
    journey: validateJourney(values.journey),
    inspirations: validateInspirations(values.inspirations),
    achievements: validateAchievements(values.achievements),
    website: validateWebsite(values.websiteUrl),
    facebook: validateWebsite(values.facebookUrl),
    instagram: validateWebsite(values.instagramUrl),
    commissionNote: validateCommissionNote(values.commissionNote),
    commissionPrice: validateStartingPrice(values.commissionStartingPrice),
    commissionDays: validateTurnaroundDays(values.commissionTurnaroundDays),
    shippingFee: validateShippingFee(values.shippingFee),
  };

  let hasProblem = false;
  Object.keys(problems).forEach((key) => {
    showFieldError(fields[key], problems[key]);
    if (problems[key]) hasProblem = true;
  });
  if (hasProblem) return;

  // 2. Save
  saveButton.disabled = true;
  saveButton.textContent = "Saving...";

  const { error } = await saveMyArtistProfile(values);

  saveButton.disabled = false;
  saveButton.textContent = "Save Profile";

  if (error) {
    formMessage.textContent = error;
    return;
  }

  fields.avatar.input.value = ""; // clear the file chooser
  formSuccess.textContent = "Your public profile was saved.";
  await loadProfile(); // refresh so the new photo shows
}

async function init() {
  // Only artists can open this page; others go to their own page
  const profile = await setupPage([ROLES.ARTIST], ROUTES.artistEditProfile);
  if (!profile) return;

  document.getElementById("view-public-link").href =
    ROUTES.artistProfile + "?id=" + encodeURIComponent(profile.id);

  form.addEventListener("submit", handleSave);
  await loadProfile();
}

init();
