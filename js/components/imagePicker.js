// ============================================================
// Image picker with a description box for every chosen picture.
// Used on the "upload artwork" and "edit artwork" pages.
//   - shows a small preview of each chosen picture
//   - asks for a description of each picture (for people who use screen readers)
// ============================================================
import { validateImageFile, validateAltText, validateGalleryCount } from "../utils/validators.js";

// fileInput: the <input type="file" multiple>; listElement: an empty <ul> for the previews;
// existingCount: how many images the artwork already has; firstIsCover: label the first one "Cover".
export function setupImagePicker({ fileInput, listElement, existingCount = 0, firstIsCover = false }) {
  let previewUrls = [];
  let rows = []; // { file, altInput, errorElement }

  function render() {
    previewUrls.forEach((url) => URL.revokeObjectURL(url));
    previewUrls = [];

    rows = Array.from(fileInput.files).map((file, index) => {
      const item = document.createElement("li");
      item.className = "image-row";

      const preview = document.createElement("img");
      const url = URL.createObjectURL(file);
      previewUrls.push(url);
      preview.src = url;
      preview.alt = "Preview of the picture you chose, number " + (index + 1);
      preview.className = "image-row-preview";
      item.appendChild(preview);

      const body = document.createElement("div");

      if (firstIsCover && index === 0) {
        const cover = document.createElement("p");
        cover.className = "tag tag--accent";
        cover.textContent = "Cover picture";
        body.appendChild(cover);
      }

      const label = document.createElement("label");
      const inputId = listElement.id + "-alt-" + index;
      label.htmlFor = inputId;
      label.textContent = "Describe picture " + (index + 1) + " (for people who cannot see it)";

      const altInput = document.createElement("input");
      altInput.type = "text";
      altInput.id = inputId;
      altInput.maxLength = 300;

      const errorElement = document.createElement("p");
      errorElement.className = "field-error";
      errorElement.setAttribute("role", "alert");

      body.append(label, altInput, errorElement);
      item.appendChild(body);
      return { file, altInput, errorElement, item };
    });

    listElement.replaceChildren(...rows.map((row) => row.item));
  }

  fileInput.addEventListener("change", render);

  return {
    // The chosen pictures with their descriptions.
    getItems() {
      return rows.map((row) => ({ file: row.file, altText: row.altInput.value.trim() }));
    },

    // Checks the count, every file and every description. Returns an error message for the file box ("" if fine).
    // Descriptions show their own errors next to each picture.
    validate() {
      const countProblem = validateGalleryCount(rows.length, existingCount);
      if (countProblem) return countProblem;

      let firstProblem = "";
      rows.forEach((row) => {
        row.errorElement.textContent = "";
        row.altInput.removeAttribute("aria-invalid");

        const fileProblem = validateImageFile(row.file);
        const altProblem = validateAltText(row.altInput.value.trim());
        const problem = fileProblem || altProblem;
        if (problem) {
          row.errorElement.textContent = problem;
          row.altInput.setAttribute("aria-invalid", "true");
          if (!firstProblem) firstProblem = "Please fix the problems shown next to your pictures.";
        }
      });
      return firstProblem;
    },

    // Forget the chosen pictures (after a successful upload).
    clear() {
      fileInput.value = "";
      render();
    },
  };
}
