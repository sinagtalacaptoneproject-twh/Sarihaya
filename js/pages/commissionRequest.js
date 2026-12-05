// ============================================================
// Commission request form (buyers only): commission-request page, ?artist=<artist id>
// The artist reads the request and decides whether to accept it.
// ============================================================
import { setupPage } from "../components/pageSetup.js";
import { getPublicArtistProfile } from "../services/artistProfileService.js";
import { submitCommissionRequest } from "../services/commissionService.js";
import {
  validateCommissionTitle,
  validateCategory,
  validateCommissionDescription,
  validateSizeDetails,
  validateBudget,
  validateDeadline,
  validateDeliveryLocation,
  validateReferenceImages,
  validateExtraNotes,
  isValidUuid,
} from "../utils/validators.js";
import { ROLES, ROUTES, ARTWORK_CATEGORIES } from "../config/constants.js";

const form = document.getElementById("commission-form");
const intro = document.getElementById("request-intro");
const errorMessage = document.getElementById("request-error");
const formMessage = document.getElementById("form-message");
const sendButton = document.getElementById("send-button");
const imageList = document.getElementById("image-list");

// Every field: its input element and the element that shows its error.
const fields = {
  title: { input: document.getElementById("title"), error: document.getElementById("title-error") },
  category: { input: document.getElementById("category"), error: document.getElementById("category-error") },
  description: { input: document.getElementById("description"), error: document.getElementById("description-error") },
  size: { input: document.getElementById("size"), error: document.getElementById("size-error") },
  budget: { input: document.getElementById("budget"), error: document.getElementById("budget-error") },
  deadline: { input: document.getElementById("deadline"), error: document.getElementById("deadline-error") },
  delivery: { input: document.getElementById("delivery"), error: document.getElementById("delivery-error") },
  images: { input: document.getElementById("images"), error: document.getElementById("images-error") },
  notes: { input: document.getElementById("notes"), error: document.getElementById("notes-error") },
};

let artistId = null;

function clearMessages() {
  formMessage.textContent = "";
  Object.values(fields).forEach(({ input, error }) => {
    error.textContent = "";
    input.removeAttribute("aria-invalid");
  });
}

function showFieldError(field, message) {
  field.error.textContent = message;
  if (message) field.input.setAttribute("aria-invalid", "true");
}

// Show the names of the chosen images so the buyer can check them.
function showSelectedImages() {
  const files = Array.from(fields.images.input.files);
  imageList.replaceChildren(
    ...files.map((file) => {
      const item = document.createElement("li");
      item.textContent = file.name + " (" + Math.round(file.size / 1024) + " KB)";
      return item;
    })
  );
}

// Fill the category dropdown from the shared list.
function fillCategories() {
  ARTWORK_CATEGORIES.forEach((category) => {
    const option = document.createElement("option");
    option.value = category.value;
    option.textContent = category.label;
    fields.category.input.appendChild(option);
  });
}

async function handleSubmit(event) {
  event.preventDefault();
  clearMessages();

  const values = {
    artistId,
    title: fields.title.input.value.trim(),
    category: fields.category.input.value,
    description: fields.description.input.value.trim(),
    sizeDetails: fields.size.input.value.trim(),
    budget: fields.budget.input.value.trim(),
    deadline: fields.deadline.input.value,
    deliveryLocation: fields.delivery.input.value.trim(),
    extraNotes: fields.notes.input.value.trim(),
    files: Array.from(fields.images.input.files),
  };

  // 1. Validate every field before uploading anything
  const problems = {
    title: validateCommissionTitle(values.title),
    category: validateCategory(values.category),
    description: validateCommissionDescription(values.description),
    size: validateSizeDetails(values.sizeDetails),
    budget: validateBudget(values.budget),
    deadline: validateDeadline(values.deadline),
    delivery: validateDeliveryLocation(values.deliveryLocation),
    images: validateReferenceImages(values.files),
    notes: validateExtraNotes(values.extraNotes),
  };

  let hasProblem = false;
  Object.keys(problems).forEach((key) => {
    showFieldError(fields[key], problems[key]);
    if (problems[key]) hasProblem = true;
  });
  if (hasProblem) return;

  // 2. Upload the images and send the request
  sendButton.disabled = true;
  sendButton.textContent = "Sending...";

  const { error } = await submitCommissionRequest(values);

  if (error) {
    formMessage.textContent = error;
    sendButton.disabled = false;
    sendButton.textContent = "Send Request";
    return;
  }

  // 3. Show the buyer their request list
  window.location.replace(ROUTES.myCommissions + "?sent=1");
}

async function init() {
  // Only buyers can send requests; others are sent Home
  const profile = await setupPage([ROLES.BUYER], ROUTES.artists);
  if (!profile) return;

  const artistParam = new URLSearchParams(window.location.search).get("artist");
  if (!isValidUuid(artistParam)) {
    intro.textContent = "";
    errorMessage.textContent = "No artist was selected. Please open an artist's portfolio and choose \"Request a commission\".";
    return;
  }

  const { artist, error } = await getPublicArtistProfile(artistParam);
  if (error) {
    intro.textContent = "";
    errorMessage.textContent = error;
    return;
  }
  if (!artist) {
    intro.textContent = "";
    errorMessage.textContent = "This artist could not be found.";
    return;
  }

  const name = artist.full_name || "this artist";
  const backLink = document.getElementById("back-link");
  backLink.href = ROUTES.artistProfile + "?id=" + encodeURIComponent(artist.id);
  backLink.textContent = "Back to " + name;

  if (!artist.open_for_commission) {
    intro.textContent = "";
    errorMessage.textContent = name + " is not taking commissions right now.";
    return;
  }

  artistId = artist.id;
  intro.textContent = "You are sending a request to " + name + ".";

  // The date picker cannot go into the past
  const today = new Date();
  fields.deadline.input.min =
    today.getFullYear() + "-" + String(today.getMonth() + 1).padStart(2, "0") + "-" + String(today.getDate()).padStart(2, "0");

  fillCategories();
  fields.images.input.addEventListener("change", showSelectedImages);
  form.addEventListener("submit", handleSubmit);
  form.hidden = false;
}

init();
