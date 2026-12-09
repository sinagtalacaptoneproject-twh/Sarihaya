// ============================================================
// Shows the details of one commission request (used by the buyer's "My Commissions" page
// and the artist's "Commission Requests" page).
// textContent is used everywhere so request text can never inject HTML.
// ============================================================
import { getReferenceImageUrls } from "../services/commissionService.js";
import { isSafeImageUrl } from "./artworkCard.js";
import { formatPrice, formatDate, formatDateTime } from "../utils/formatters.js";
import { COMMISSION_STATUS_LABELS, getCategoryLabel } from "../config/constants.js";

// Add a "Label: value" line (skipped when there is no value).
function addLine(parent, label, value) {
  if (!value) return;
  const line = document.createElement("p");
  const strong = document.createElement("strong");
  strong.textContent = label + ": ";
  line.append(strong, value);
  parent.appendChild(line);
}

// request: a row from the my_commission_requests view.
export function createCommissionDetails(request) {
  const box = document.createElement("div");
  box.className = "commission-details";

  addLine(box, "Status", COMMISSION_STATUS_LABELS[request.status] || request.status);
  addLine(box, "Sent", formatDateTime(request.created_at));
  addLine(box, "Category", getCategoryLabel(request.category));
  addLine(box, "Budget", formatPrice(request.budget));
  addLine(box, "Needed by", request.deadline ? formatDate(request.deadline) : "No deadline");
  addLine(box, "Size", request.size_details);
  addLine(box, "Delivery location", request.delivery_location);
  addLine(box, "Description", request.description);
  addLine(box, "Extra notes", request.extra_notes);
  if (request.responded_at) addLine(box, "Answered", formatDateTime(request.responded_at));
  addLine(box, ["accepted", "in_progress", "completed"].includes(request.status) ? "Note from the artist" : "Reason given", request.response_note);

  // Reference images are private: links are created only when asked for
  if (request.image_paths && request.image_paths.length > 0) {
    const area = document.createElement("div");
    const button = document.createElement("button");
    button.type = "button";
    button.className = "btn btn-secondary";
    button.textContent = "Show reference images (" + request.image_paths.length + ")";
    button.setAttribute("aria-label", "Show " + request.image_paths.length + " reference images for " + request.title);

    const message = document.createElement("p");
    message.setAttribute("role", "alert");
    message.className = "field-error";

    const gallery = document.createElement("ul");
    gallery.className = "reference-gallery";

    button.addEventListener("click", async () => {
      button.disabled = true;
      message.textContent = "";
      const { urls, error } = await getReferenceImageUrls(request.image_paths);
      button.disabled = false;

      if (error) {
        message.textContent = error;
        return;
      }
      gallery.replaceChildren(
        ...urls.filter(isSafeImageUrl).map((url, index) => {
          const item = document.createElement("li");
          const link = document.createElement("a");
          link.href = url;
          link.target = "_blank";
          link.rel = "noopener noreferrer";
          const image = document.createElement("img");
          image.src = url;
          image.alt = "Reference image " + (index + 1) + " for " + request.title + " (opens full size)";
          link.appendChild(image);
          item.appendChild(link);
          return item;
        })
      );
      button.hidden = true;
    });

    area.append(button, message, gallery);
    box.appendChild(area);
  }

  return box;
}
