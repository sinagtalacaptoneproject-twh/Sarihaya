// ============================================================
// Edit artwork page (artists only): details, price, stock and the picture gallery
// Opened from My Artworks: edit-artwork.html?id=<artwork id>
// ============================================================
import { setupPage } from "../components/pageSetup.js";
import { setupImagePicker } from "../components/imagePicker.js";
import {
  getMyArtworkById,
  getMyArtworkImages,
  updateArtwork,
  addArtworkImages,
  updateImageAlt,
  setCoverImage,
  removeArtworkImage,
  getArtworkThumbUrl,
} from "../services/artworkService.js";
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
  validateAltText,
  isValidUuid,
} from "../utils/validators.js";
import { ROLES, ROUTES, ARTWORK_CATEGORIES } from "../config/constants.js";

const form = document.getElementById("edit-form");
const status = document.getElementById("edit-status");
const errorMessage = document.getElementById("edit-error");
const formMessage = document.getElementById("form-message");
const formSuccess = document.getElementById("form-success");
const galleryMessage = document.getElementById("gallery-message");
const galleryList = document.getElementById("gallery-list");
const saveButton = document.getElementById("save-button");

const field = (name) => ({ input: document.getElementById(name), error: document.getElementById(name + "-error") });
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

let artworkId = null;
let images = [];            // the artwork's current pictures
let altInputs = new Map();  // image id -> its description input
let picker = null;

function clearMessages() {
  formMessage.textContent = "";
  formSuccess.textContent = "";
  galleryMessage.textContent = "";
  Object.values(fields).forEach(({ input, error }) => {
    error.textContent = "";
    input.removeAttribute("aria-invalid");
  });
}

function showFieldError(item, message) {
  item.error.textContent = message;
  if (message) item.input.setAttribute("aria-invalid", "true");
}

function fillCategoryOptions() {
  ARTWORK_CATEGORIES.forEach((category) => {
    const option = document.createElement("option");
    option.value = category.value;
    option.textContent = category.label;
    fields.category.input.appendChild(option);
  });
}

// Draw the artwork's current pictures with their description box and buttons.
function renderGallery() {
  altInputs = new Map();

  galleryList.replaceChildren(
    ...images.map((image, index) => {
      const item = document.createElement("li");
      item.className = "image-row";

      const preview = document.createElement("img");
      preview.src = getArtworkThumbUrl(image);
      preview.alt = image.alt_text;
      preview.className = "image-row-preview";
      item.appendChild(preview);

      const body = document.createElement("div");

      if (index === 0) {
        const cover = document.createElement("p");
        cover.className = "tag tag--accent";
        cover.textContent = "Cover picture";
        body.appendChild(cover);
      }

      const label = document.createElement("label");
      const inputId = "gallery-alt-" + index;
      label.htmlFor = inputId;
      label.textContent = "Description of picture " + (index + 1);

      const altInput = document.createElement("input");
      altInput.type = "text";
      altInput.id = inputId;
      altInput.maxLength = 300;
      altInput.value = image.alt_text;
      altInputs.set(image.id, altInput);

      const errorElement = document.createElement("p");
      errorElement.className = "field-error";
      errorElement.setAttribute("role", "alert");
      altInput.dataset.errorId = "gallery-alt-error-" + index;
      errorElement.id = altInput.dataset.errorId;

      body.append(label, altInput, errorElement);

      if (index > 0) {
        const coverButton = document.createElement("button");
        coverButton.type = "button";
        coverButton.className = "btn btn-secondary";
        coverButton.textContent = "Make cover";
        coverButton.setAttribute("aria-label", "Make picture " + (index + 1) + " the cover");
        coverButton.addEventListener("click", () => handleMakeCover(image, coverButton));
        body.appendChild(coverButton);
      }

      const removeButton = document.createElement("button");
      removeButton.type = "button";
      removeButton.className = "btn btn-secondary";
      removeButton.textContent = "Remove";
      removeButton.setAttribute("aria-label", "Remove picture " + (index + 1));
      removeButton.addEventListener("click", () => handleRemove(image, removeButton));
      body.appendChild(removeButton);

      item.appendChild(body);
      return item;
    })
  );
}

async function reloadImages() {
  const result = await getMyArtworkImages(artworkId);
  if (result.error) {
    galleryMessage.textContent = result.error;
    return;
  }
  images = result.images;
  renderGallery();
}

async function handleMakeCover(image, button) {
  galleryMessage.textContent = "";
  button.disabled = true;
  const { error } = await setCoverImage(images, image.id);
  if (error) galleryMessage.textContent = error;
  await reloadImages();
}

async function handleRemove(image, button) {
  galleryMessage.textContent = "";
  if (!window.confirm("Remove this picture? This cannot be undone.")) return;

  button.disabled = true;
  const { error } = await removeArtworkImage(image);
  if (error) {
    galleryMessage.textContent = error;
    button.disabled = false;
    return;
  }
  await reloadImages();
  picker = rebuildPicker({ clear: true });
}

// The picker needs to know how many pictures already exist, so it is rebuilt after removals/additions.
// The same picker is kept (so pictures you already chose are not lost); pass { clear: true } after saving.
function rebuildPicker({ clear = false } = {}) {
  if (!picker) {
    picker = setupImagePicker({
      fileInput: fields.images.input,
      listElement: document.getElementById("image-list"),
      messageElement: document.getElementById("images-error"),
      existingCount: images.length,
    });
  } else {
    picker.setExistingCount(images.length);
  }
  if (clear) picker.clear();
  return picker;
}

async function handleSave(event) {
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

  // 1. Validate before saving
  const hasNewImages = picker.getItems().length > 0;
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
    images: hasNewImages ? picker.validate() : "",
    status: validateStatus(values.status),
  };

  let hasProblem = false;
  Object.keys(problems).forEach((key) => {
    showFieldError(fields[key], problems[key]);
    if (problems[key]) hasProblem = true;
  });

  // Descriptions of the current pictures
  images.forEach((image) => {
    const input = altInputs.get(image.id);
    const errorElement = document.getElementById(input.dataset.errorId);
    const problem = validateAltText(input.value.trim());
    errorElement.textContent = problem;
    if (problem) {
      input.setAttribute("aria-invalid", "true");
      hasProblem = true;
    } else {
      input.removeAttribute("aria-invalid");
    }
  });
  if (hasProblem) return;

  // 2. Save
  saveButton.disabled = true;
  saveButton.textContent = "Saving...";

  const finish = (message) => {
    saveButton.disabled = false;
    saveButton.textContent = "Save Changes";
    if (message) formMessage.textContent = message;
  };

  // Changed picture descriptions
  for (const image of images) {
    const newText = altInputs.get(image.id).value.trim();
    if (newText !== image.alt_text) {
      const result = await updateImageAlt(image.id, newText);
      if (result.error) return finish(result.error);
    }
  }

  // New pictures
  if (hasNewImages) {
    const result = await addArtworkImages(artworkId, picker.getItems(), images.length);
    if (result.error) return finish(result.error);
  }

  // The artwork's details (done last: publishing needs the pictures to be in place)
  const result = await updateArtwork(artworkId, { ...values, tags: parseTags(values.tagsText) });
  if (result.error) return finish(result.error);

  finish("");
  formSuccess.textContent = Number(values.stock) === 0
    ? "Changes saved. This artwork now shows as out of stock to buyers."
    : "Changes saved.";
  await reloadImages();
  picker = rebuildPicker();
}

async function init() {
  // Only artists can open this page; others go to their own page
  const profile = await setupPage([ROLES.ARTIST], ROUTES.myArtworks);
  if (!profile) return;

  document.getElementById("my-artworks-link").href = ROUTES.myArtworks;

  const id = new URLSearchParams(window.location.search).get("id");
  if (!isValidUuid(id)) {
    status.textContent = "";
    errorMessage.textContent = "This artwork could not be found.";
    return;
  }

  // Only the artist's own artworks can be loaded (the database enforces this too)
  const { artwork, error } = await getMyArtworkById(id);
  status.textContent = "";

  if (error) {
    errorMessage.textContent = error;
    return;
  }
  if (!artwork) {
    errorMessage.textContent = "This artwork could not be found.";
    return;
  }

  artworkId = artwork.id;
  fillCategoryOptions();
  fields.title.input.value = artwork.title;
  fields.category.input.value = artwork.category || "other";
  fields.description.input.value = artwork.description || "";
  fields.tags.input.value = (artwork.tags || []).join(", ");
  fields.materials.input.value = artwork.materials || "";
  fields.dimensions.input.value = artwork.dimensions || "";
  fields.weight.input.value = artwork.weight_grams || "";
  fields.price.input.value = artwork.price;
  fields.stock.input.value = artwork.stock;
  fields.status.input.value = artwork.status === "published" ? "published" : "draft";

  await reloadImages();
  picker = rebuildPicker();

  form.hidden = false;
  form.addEventListener("submit", handleSave);
}

init();
