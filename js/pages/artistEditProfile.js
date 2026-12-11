// ============================================================
// Artist side: MANAGE PROFILE. The logged-in artist edits their own profile here.
// It reads and writes the same data the public portfolio page (artist-profile.html) displays:
//   - display name           -> profiles.full_name
//   - portfolio information  -> artist_profiles (photo, intro, story, links, commissions, shipping)
//   - private contact number -> user_profiles.phone (never shown publicly)
// ============================================================
import { setupPage } from "../components/pageSetup.js";
import { applyAvatar, DEFAULT_AVATAR } from "../components/avatar.js";
import { getMyArtistProfile, saveMyArtistProfile } from "../services/artistProfileService.js";
import { updateMyName } from "../services/profileService.js";
import { getMyUserProfile, saveMyContactPhone } from "../services/userProfileService.js";
import {
  validateFullName,
  validateOptionalPhone,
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
import { initProfileTabs } from "../components/profileTabs.js";
import { initStoryEditor } from "../components/storyEditor.js";
import { ROLES, ROUTES, getArtistPublicUrl } from "../config/constants.js";

const form = document.getElementById("artist-profile-form");
const saveButton = document.getElementById("save-button");
const cancelButton = document.getElementById("cancel-button");
const formMessage = document.getElementById("form-message");
const formSuccess = document.getElementById("form-success");
const commissionInput = document.getElementById("commission");

// Every field: its input element and the element that shows its error.
const field = (id) => ({ input: document.getElementById(id), error: document.getElementById(id + "-error") });
const fields = {
  avatar: field("avatar"),
  fullName: field("full-name"),
  phone: field("phone"),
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

// ---------- Photo ----------
const avatarImage = document.getElementById("current-avatar");
const avatarStatus = document.getElementById("avatar-status");
const previewAvatar = document.getElementById("pv-avatar");
let savedAvatarUrl = null;   // the photo that is saved right now (null = the default picture)
let chosenPreviewUrl = null; // temporary address for a photo chosen but not saved yet

// Show the saved photo (or the default Sarihaya picture) in the photo card and the preview card.
function showAvatar(url) {
  const hasPhoto = applyAvatar(avatarImage, url, "Your current profile photo", "Default profile picture");
  savedAvatarUrl = hasPhoto ? url : null;
  applyAvatar(previewAvatar, url, "", "");
  avatarStatus.textContent = hasPhoto ? "This is your current photo." : "Using the default picture.";
  avatarStatus.classList.remove("is-new");
}

// Show a photo that was just chosen, before it is saved.
function setupAvatarPreview() {
  const input = fields.avatar.input;
  const drop = document.getElementById("avatar-drop");

  input.addEventListener("change", () => {
    if (chosenPreviewUrl) URL.revokeObjectURL(chosenPreviewUrl);
    chosenPreviewUrl = null;
    const file = input.files[0];

    if (!file || !file.type.startsWith("image/")) {
      showAvatar(savedAvatarUrl); // nothing chosen (or not a picture): back to the saved photo
      updateChecklist();
      return;
    }
    chosenPreviewUrl = URL.createObjectURL(file);
    avatarImage.onerror = null;
    avatarImage.src = chosenPreviewUrl;
    avatarImage.alt = "Preview of the photo you chose";
    avatarImage.classList.remove("is-default-avatar");
    previewAvatar.onerror = null;
    previewAvatar.src = chosenPreviewUrl;
    avatarStatus.textContent = "New photo chosen: " + file.name + ". Press Save Profile to use it.";
    avatarStatus.classList.add("is-new");
    updateChecklist();
  });

  ["dragenter", "dragover"].forEach((name) => drop.addEventListener(name, () => drop.classList.add("is-over")));
  ["dragleave", "drop"].forEach((name) => drop.addEventListener(name, () => drop.classList.remove("is-over")));
}

// A saved value or an empty text for a form box.
const text = (value) => (value === null || value === undefined ? "" : value);

// Saved account details (name, email, private contact number).
let savedName = "";
let savedPhone = "";
let accountEmail = "";

async function loadAccountDetails() {
  fields.fullName.input.value = savedName;
  document.getElementById("email").value = accountEmail;

  const { details } = await getMyUserProfile();
  savedPhone = details && details.phone ? details.phone : "";
  fields.phone.input.value = savedPhone;
  refreshExtras();
}

// Fill the form with the saved profile.
async function loadProfile() {
  const { profile, error } = await getMyArtistProfile();
  if (error) {
    formMessage.textContent = error;
    return;
  }
  if (!profile) {
    fields.shippingFee.input.value = "0";
    showAvatar(null);
    refreshExtras();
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
  setupCountersRefresh();
  refreshExtras();
}

// ---------- Character counters ----------
function setupCounters() {
  document.querySelectorAll("[data-count-for]").forEach((counter) => {
    const input = document.getElementById(counter.dataset.countFor);
    if (!input) return;
    const update = () => {
      const max = Number(input.maxLength);
      const used = input.value.length;
      counter.textContent = used + " / " + max;
      counter.classList.toggle("is-near", used >= max * 0.9);
    };
    input.addEventListener("input", update);
    update();
  });
}

// Counters only listen to typing, so after the saved values are filled in they need a nudge.
function setupCountersRefresh() {
  document.querySelectorAll("[data-count-for]").forEach((counter) => {
    const input = document.getElementById(counter.dataset.countFor);
    if (input) input.dispatchEvent(new Event("input"));
  });
}

// ---------- Live preview ("How buyers see you") ----------
let artistName = "";

function setPreviewLine(id, value, placeholder) {
  const element = document.getElementById(id);
  element.textContent = value || placeholder;
  element.classList.toggle("is-placeholder", !value);
}

function updatePreview() {
  artistName = fields.fullName.input.value.trim();
  setPreviewLine("pv-name", artistName, "Your name");
  setPreviewLine("pv-specialty", fields.specialty.input.value.trim(), "Your art style");
  setPreviewLine("pv-location", fields.location.input.value.trim(), "Your location");
  setPreviewLine("pv-tagline", fields.tagline.input.value.trim(), "Your one-line introduction will show here.");

  const open = commissionInput.checked;
  const commissionTag = document.getElementById("pv-commission");
  commissionTag.textContent = open ? "Open for commissions" : "Not taking commissions";
  commissionTag.classList.toggle("is-open", open);
  document.getElementById("commission-fields").classList.toggle("is-off", !open);

  const fee = Number(fields.shippingFee.input.value);
  const shippingTag = document.getElementById("pv-shipping");
  shippingTag.textContent = !fields.shippingFee.input.value.trim() || fee === 0
    ? "Free shipping"
    : "Shipping ₱" + fee.toLocaleString("en-PH", { maximumFractionDigits: 2 });
}

// ---------- Checklist ----------
const CHECKLIST = [
  { label: "Profile photo", done: () => Boolean(chosenPreviewUrl || savedAvatarUrl) },
  { label: "One-line introduction", done: () => Boolean(fields.tagline.input.value.trim()) },
  { label: "Art style or medium", done: () => Boolean(fields.specialty.input.value.trim()) },
  { label: "Location", done: () => Boolean(fields.location.input.value.trim()) },
  { label: "About me", done: () => Boolean(fields.bio.input.value.trim()) },
  { label: "Creative journey", done: () => Boolean(fields.journey.input.value.trim()) },
];

function updateChecklist() {
  const list = document.getElementById("pp-checklist");
  const results = CHECKLIST.map((item) => ({ label: item.label, done: item.done() }));
  const doneCount = results.filter((item) => item.done).length;

  list.replaceChildren(...results.map((item) => {
    const row = document.createElement("li");
    if (item.done) row.className = "is-done";
    const state = document.createElement("span");
    state.className = "pp-check-state";
    state.textContent = item.done ? "Done" : "To do";
    const label = document.createElement("span");
    label.className = "pp-check-label";
    label.textContent = item.label;
    row.append(state, label);
    return row;
  }));

  document.getElementById("pp-progress-text").textContent = doneCount + " of " + results.length + " done";
  document.getElementById("pp-progress-bar").style.width = Math.round((doneCount / results.length) * 100) + "%";
}

function refreshExtras() {
  updatePreview();
  updateChecklist();
}

async function handleSave(event) {
  event.preventDefault();
  clearMessages();

  const value = (item) => item.input.value.trim();
  const values = {
    avatarFile: fields.avatar.input.files[0],
    fullName: value(fields.fullName),
    phone: value(fields.phone),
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
    fullName: validateFullName(values.fullName),
    phone: validateOptionalPhone(values.phone),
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

  // 2. Save. This is three separate saves (profile details + photo, artist name, contact number),
  //    so we run them one by one and, if one fails, say clearly what was saved and what was not.
  saveButton.disabled = true;
  cancelButton.disabled = true;
  saveButton.textContent = "Saving...";

  const steps = [
    { label: "your profile details and photo", isProfile: true, run: () => saveMyArtistProfile(values) },
    {
      label: "your artist name",
      skip: values.fullName === savedName, // only sent when it changed
      run: () => updateMyName(values.fullName),
      done: () => { savedName = values.fullName; artistName = savedName; },
    },
    {
      label: "your contact number",
      skip: values.phone === savedPhone, // only sent when it changed
      run: () => saveMyContactPhone(values.phone),
      done: () => { savedPhone = values.phone; },
    },
  ];

  const savedLabels = [];
  let profileSaved = false;
  let failure = null; // { label, error }

  for (const step of steps) {
    if (step.skip) continue;
    const { error } = await step.run();
    if (error) {
      failure = { label: step.label, error };
      break;
    }
    if (step.done) step.done();
    if (step.isProfile) profileSaved = true;
    savedLabels.push(step.label);
  }

  saveButton.disabled = false;
  cancelButton.disabled = false;
  saveButton.textContent = "Save Changes";

  // The photo is saved together with the profile details, so the file chooser can be cleared
  if (profileSaved) {
    fields.avatar.input.value = "";
    if (chosenPreviewUrl) URL.revokeObjectURL(chosenPreviewUrl);
    chosenPreviewUrl = null;
  }

  if (failure) {
    formMessage.textContent = savedLabels.length
      ? "Saved: " + savedLabels.join(", ") + ". Not saved: " + failure.label + ". " + failure.error +
      " Press Save Changes to try again."
      : failure.error;
    if (profileSaved) await loadProfile(); // show the newly saved photo and details
    return;
  }

  formSuccess.textContent = "Your profile was saved. Your public profile now shows these changes.";
  await loadProfile(); // refresh so the new photo shows
}

async function init() {
  // Only artists can open this page; others go to their own page
  const profile = await setupPage([ROLES.ARTIST], ROUTES.artistEditProfile);
  if (!profile) return;
  initStoryEditor(profile);

  // Navigation only: the public profile is display-only, and this page is where it is managed
  document.getElementById("view-public-link").href = getArtistPublicUrl(profile.id);
  document.getElementById("account-settings-link").href = ROUTES.profile;
  cancelButton.addEventListener("click", () => { window.location.href = ROUTES.artistDashboard; });

  savedName = profile.full_name || "";
  accountEmail = profile.email || "";
  artistName = savedName;

  form.addEventListener("submit", handleSave);
  initProfileTabs(form); // after handleSave, so errors are already marked
  form.addEventListener("input", refreshExtras);
  form.addEventListener("change", refreshExtras);
  setupAvatarPreview();
  setupCounters();
  showAvatar(null); // the default picture shows straight away, until the saved photo is loaded
  refreshExtras();
  await loadAccountDetails();
  await loadProfile();
}

init();