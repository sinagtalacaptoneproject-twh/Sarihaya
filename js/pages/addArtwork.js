// ============================================================
// Upload artwork page (artists only): details, specifications, price, stock and a picture gallery
// ============================================================
import { setupPage } from "../components/pageSetup.js";
import { setupImagePicker } from "../components/imagePicker.js";
import { createArtwork } from "../services/artworkService.js";
import {
  validateArtworkTitle,
  validateCategory,
  validateArtworkDescription,
  validateTags,
  parseTags,
  validateMaterials,
  validateDimensions,
  validateWeight,
  validatePrice,
  validateStock,
  validateStatus,
} from "../utils/validators.js";
import { ROLES, ROUTES, ARTWORK_CATEGORIES } from "../config/constants.js";

const form = document.getElementById("artwork-form");
const submitButton = document.getElementById("upload-button");
const formMessage = document.getElementById("form-message");
const formSuccess = document.getElementById("form-success");

// Every field: its input element and the element that shows its error.
const field = (name, errorName = name) => ({
  input: document.getElementById(name),
  error: document.getElementById(errorName + "-error"),
});
const fields = {
  title: field("title"),
  category: field("category"),
  description: field("description"),
  tags: field("tags"),
  materials: field("materials"),
  dimensions: field("dimensions"),
  weight: field("weight"),
  price: field("price"),
  stock: field("stock"),
  images: field("images"),
  status: field("status"),
};

let picker = null;

// Live "12 / 150" counters under the title and description boxes.
function setupCounters() {
  ["title", "description"].forEach((name) => {
    const input = fields[name].input;
    const counter = document.getElementById(name + "-count");
    const update = () => {
      counter.textContent = input.value.length + " / " + input.maxLength;
    };
    input.addEventListener("input", update);
    form.addEventListener("reset", () => setTimeout(update));
    update();
  });
}

// Highlight the drop zone while pictures are dragged over it.
function setupDropZone() {
  const zone = document.getElementById("drop-zone");
  ["dragenter", "dragover"].forEach((type) =>
    zone.addEventListener(type, () => zone.classList.add("is-over"))
  );
  ["dragleave", "drop"].forEach((type) =>
    zone.addEventListener(type, () => zone.classList.remove("is-over"))
  );
}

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

function resetButton() {
  submitButton.disabled = false;
  submitButton.textContent = "Upload Artwork";
}

// Fill the category dropdown from the shared list.
function fillCategoryOptions() {
  ARTWORK_CATEGORIES.forEach((category) => {
    const option = document.createElement("option");
    option.value = category.value;
    option.textContent = category.label;
    fields.category.input.appendChild(option);
  });
}

async function handleUpload(event) {
  event.preventDefault();
  clearMessages();

  const values = {
    title: fields.title.input.value.trim(),
    category: fields.category.input.value,
    description: fields.description.input.value.trim(),
    tagsText: fields.tags.input.value,
    materials: fields.materials.input.value.trim(),
    dimensions: fields.dimensions.input.value.trim(),
    weightGrams: fields.weight.input.value.trim(),
    price: fields.price.input.value.trim(),
    stock: fields.stock.input.value.trim(),
    status: fields.status.input.value,
  };

  // 1. Validate every field before uploading anything
  const problems = {
    title: validateArtworkTitle(values.title),
    category: validateCategory(values.category),
    description: validateArtworkDescription(values.description),
    tags: validateTags(values.tagsText),
    materials: validateMaterials(values.materials),
    dimensions: validateDimensions(values.dimensions),
    weight: validateWeight(values.weightGrams),
    price: validatePrice(values.price),
    stock: validateStock(values.stock),
    images: picker.validate(),
    status: validateStatus(values.status),
  };

  let hasProblem = false;
  Object.keys(problems).forEach((key) => {
    showFieldError(fields[key], problems[key]);
    if (problems[key]) hasProblem = true;
  });
  if (hasProblem) return;

  // 2. Check and upload the pictures, then save the artwork
  submitButton.disabled = true;
  submitButton.textContent = "Uploading...";

  const { error } = await createArtwork(
    {
      ...values,
      tags: parseTags(values.tagsText),
      images: picker.getItems(),
    },
    (done, total) => {
      submitButton.textContent = done < total ? "Uploading picture " + (done + 1) + " of " + total + "..." : "Saving...";
    }
  );

  if (error) {
    formMessage.textContent = error;
    formMessage.scrollIntoView({ behavior: "smooth", block: "nearest" });
    resetButton();
    return;
  }

  // 3. Success: clear the form so another artwork can be added
  form.reset();
  picker.clear();
  fields.stock.input.value = "1";
  formSuccess.textContent =
    values.status === "published"
      ? "Artwork uploaded! Buyers can now see it in the Shop."
      : "Artwork saved as a draft. Publish it from My Artworks when you are ready.";
  formSuccess.scrollIntoView({ behavior: "smooth", block: "nearest" });
  resetButton();
}

async function init() {
  // Only artists can open this page; others go to their own page
  const profile = await setupPage([ROLES.ARTIST], ROUTES.myArtworks);
  if (!profile) return;

  document.getElementById("my-artworks-link").href = ROUTES.myArtworks;
  fields.stock.input.value = "1";
  fillCategoryOptions();

  picker = setupImagePicker({
    fileInput: fields.images.input,
    listElement: document.getElementById("image-list"),
    messageElement: document.getElementById("images-error"),
    firstIsCover: true,
  });

  setupCounters();
  setupDropZone();
  form.addEventListener("submit", handleUpload);
}

init();
