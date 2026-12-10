// ============================================================
// Image picker with a description box for every chosen picture.
// Used on the "upload artwork" and "edit artwork" pages.
//   - choose several pictures at once, or choose more later: new pictures are ADDED to the list
//   - shows a small preview of each chosen picture
//   - every picture has a "Replace" button (pick a different file) and a "Remove" button
//   - asks for a description of each picture (for people who use screen readers)
//   - descriptions you already typed are kept when the list changes
// ============================================================
import {
  validateImageFile,
  validateAltText,
  validateGalleryCount,
  MAX_GALLERY_IMAGES,
} from "../utils/validators.js";

// fileInput: the <input type="file" multiple>; listElement: an empty <ul> for the previews;
// existingCount: how many images the artwork already has; firstIsCover: label the first one "Cover";
// messageElement (optional): where to say "you can only add N more".
export function setupImagePicker({
  fileInput,
  listElement,
  existingCount = 0,
  firstIsCover = false,
  messageElement = null,
}) {
  let existing = existingCount;
  let nextId = 0;
  let items = []; // { id, file, alt, url, altInput, errorElement }

  // One hidden file box shared by all "Replace" buttons.
  const replaceInput = document.createElement("input");
  replaceInput.type = "file";
  replaceInput.accept = fileInput.accept;
  replaceInput.hidden = true;
  replaceInput.tabIndex = -1;
  replaceInput.setAttribute("aria-hidden", "true");
  let replacingId = null;
  listElement.insertAdjacentElement("afterend", replaceInput);

  // Polite announcements for screen reader users ("Picture removed. 2 pictures chosen.").
  const live = document.createElement("p");
  live.className = "visually-hidden";
  live.setAttribute("role", "status");
  replaceInput.insertAdjacentElement("afterend", live);

  function announce(text) {
    live.textContent = "";
    window.setTimeout(() => { live.textContent = text; }, 30);
  }

  function say(text) {
    if (messageElement) messageElement.textContent = text;
  }

  function remaining() {
    return Math.max(0, MAX_GALLERY_IMAGES - existing - items.length);
  }

  function sameFile(a, b) {
    return a.name === b.name && a.size === b.size && a.lastModified === b.lastModified;
  }

  // Keep the real <input> in step with the list, so anything reading fileInput.files still works.
  function syncInput() {
    try {
      const transfer = new DataTransfer();
      items.forEach((item) => transfer.items.add(item.file));
      fileInput.files = transfer.files;
    } catch (error) {
      // Very old browsers: the list on screen is still the source of truth.
    }
  }

  function addFiles(fileList) {
    const chosen = Array.from(fileList || []);
    if (chosen.length === 0) return;

    let added = 0;
    let skippedDuplicates = 0;
    let skippedFull = 0;

    chosen.forEach((file) => {
      if (items.some((item) => sameFile(item.file, file))) { skippedDuplicates += 1; return; }
      if (remaining() === 0) { skippedFull += 1; return; }
      items.push({ id: nextId++, file, alt: "", url: URL.createObjectURL(file) });
      added += 1;
    });

    if (skippedFull > 0) {
      say("An artwork can have at most " + MAX_GALLERY_IMAGES + " pictures. " +
        skippedFull + (skippedFull === 1 ? " picture was" : " pictures were") + " not added.");
    } else if (skippedDuplicates > 0 && added === 0) {
      say("That picture is already in the list.");
    } else {
      say("");
    }

    syncInput();
    render();
    if (added > 0) announce(added + (added === 1 ? " picture added. " : " pictures added. ") + items.length + " chosen in total.");
  }

  function removeItem(id) {
    const index = items.findIndex((item) => item.id === id);
    if (index === -1) return;
    URL.revokeObjectURL(items[index].url);
    items.splice(index, 1);
    say("");
    syncInput();
    render();
    announce("Picture removed. " + items.length + (items.length === 1 ? " picture" : " pictures") + " chosen.");

    // Keep keyboard focus somewhere sensible
    const buttons = listElement.querySelectorAll(".image-row-remove");
    const target = buttons[Math.min(index, buttons.length - 1)];
    (target || fileInput).focus();
  }

  function replaceItem(id, file) {
    const item = items.find((entry) => entry.id === id);
    if (!item || !file) return;
    if (items.some((other) => other.id !== id && sameFile(other.file, file))) {
      say("That picture is already in the list.");
      return;
    }
    URL.revokeObjectURL(item.url);
    item.file = file;
    item.url = URL.createObjectURL(file);
    say("");
    syncInput();
    render();
    announce("Picture " + (items.indexOf(item) + 1) + " replaced.");
    const button = listElement.querySelectorAll(".image-row-replace")[items.indexOf(item)];
    if (button) button.focus();
  }

  function render() {
    items.forEach((item, index) => {
      const row = document.createElement("li");
      row.className = "image-row";

      const preview = document.createElement("img");
      preview.src = item.url;
      preview.alt = "Preview of the picture you chose, number " + (index + 1);
      preview.className = "image-row-preview";
      row.appendChild(preview);

      const body = document.createElement("div");

      if (firstIsCover && index === 0) {
        const cover = document.createElement("p");
        cover.className = "tag tag--accent";
        cover.textContent = "Cover picture";
        body.appendChild(cover);
      }

      const label = document.createElement("label");
      const inputId = listElement.id + "-alt-" + item.id;
      label.htmlFor = inputId;
      label.textContent = "Describe picture " + (index + 1) + " (for people who cannot see it)";

      const altInput = document.createElement("input");
      altInput.type = "text";
      altInput.id = inputId;
      altInput.maxLength = 300;
      altInput.value = item.alt;
      altInput.addEventListener("input", () => { item.alt = altInput.value; });

      const errorElement = document.createElement("p");
      errorElement.className = "field-error";
      errorElement.setAttribute("role", "alert");

      const actions = document.createElement("div");
      actions.className = "image-row-actions";

      const replaceButton = document.createElement("button");
      replaceButton.type = "button";
      replaceButton.className = "image-row-btn image-row-replace";
      replaceButton.textContent = "Replace";
      replaceButton.setAttribute("aria-label", "Replace picture " + (index + 1) + " with a different file");
      replaceButton.addEventListener("click", () => {
        replacingId = item.id;
        replaceInput.value = "";
        replaceInput.click();
      });

      const removeButton = document.createElement("button");
      removeButton.type = "button";
      removeButton.className = "image-row-btn image-row-remove";
      removeButton.textContent = "Remove";
      removeButton.setAttribute("aria-label", "Remove picture " + (index + 1));
      removeButton.addEventListener("click", () => removeItem(item.id));

      actions.append(replaceButton, removeButton);
      body.append(label, altInput, errorElement, actions);
      row.appendChild(body);

      item.altInput = altInput;
      item.errorElement = errorElement;
      item.row = row;
    });

    listElement.replaceChildren(...items.map((item) => item.row));
  }

  // Choosing files (button, keyboard or drag-and-drop onto the box) ADDS them to the list.
  fileInput.addEventListener("change", () => addFiles(fileInput.files));

  replaceInput.addEventListener("change", () => {
    const file = replaceInput.files && replaceInput.files[0];
    if (replacingId !== null && file) replaceItem(replacingId, file);
    replacingId = null;
    replaceInput.value = "";
  });

  return {
    // The chosen pictures with their descriptions.
    getItems() {
      return items.map((item) => ({ file: item.file, altText: item.alt.trim() }));
    },

    // The edit page tells the picker how many pictures the artwork already has.
    setExistingCount(count) {
      existing = count;
    },

    // Checks the count, every file and every description. Returns an error message for the file box ("" if fine).
    // Descriptions show their own errors next to each picture.
    validate() {
      const countProblem = validateGalleryCount(items.length, existing);
      if (countProblem) return countProblem;

      let firstProblem = "";
      items.forEach((item) => {
        item.errorElement.textContent = "";
        item.altInput.removeAttribute("aria-invalid");

        const fileProblem = validateImageFile(item.file);
        const altProblem = validateAltText(item.alt.trim());
        const problem = fileProblem || altProblem;
        if (problem) {
          item.errorElement.textContent = problem;
          item.altInput.setAttribute("aria-invalid", "true");
          if (!firstProblem) firstProblem = "Please fix the problems shown next to your pictures.";
        }
      });
      return firstProblem;
    },

    // Forget the chosen pictures (after a successful upload).
    clear() {
      items.forEach((item) => URL.revokeObjectURL(item.url));
      items = [];
      fileInput.value = "";
      say("");
      render();
    },
  };
}
