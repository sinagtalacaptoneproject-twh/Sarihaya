// ============================================================
// Review pieces: the review itself, and the form to write or edit one.
// textContent is used everywhere so review text can never inject HTML.
// ============================================================
import { starsText } from "./rating.js";
import { createReview, updateMyReview, deleteMyReview } from "../services/reviewService.js";
import { formatDate } from "../utils/formatters.js";
import { validateRating, validateReviewTitle, validateReviewBody } from "../utils/validators.js";
import { ROUTES } from "../config/constants.js";

// One review as a list item. options: { showArtwork } adds a link to the reviewed artwork;
// extra: an element (for example a reply form) shown at the end.
export function createReviewItem(review, { showArtwork = false, extra = null } = {}) {
  const item = document.createElement("li");
  item.className = "review";

  // Stars for the eyes, a clear sentence for screen readers
  const stars = document.createElement("span");
  stars.className = "rating";
  stars.setAttribute("role", "img");
  stars.setAttribute("aria-label", "Rated " + review.rating + " out of 5");
  const starSymbols = document.createElement("span");
  starSymbols.className = "rating-stars";
  starSymbols.setAttribute("aria-hidden", "true");
  starSymbols.textContent = starsText(review.rating);
  stars.appendChild(starSymbols);
  item.appendChild(stars);

  if (review.title) {
    const title = document.createElement("h3");
    title.textContent = review.title;
    item.appendChild(title);
  }

  if (review.body) {
    const body = document.createElement("p");
    body.className = "review-body";
    body.textContent = review.body;
    item.appendChild(body);
  }

  const meta = document.createElement("p");
  meta.className = "review-meta muted";
  meta.textContent = (review.reviewer_name || "Customer") + " · " + formatDate(String(review.created_at).slice(0, 10)) + " · Verified purchase";
  item.appendChild(meta);

  if (showArtwork && review.artwork_title) {
    const about = document.createElement("p");
    about.className = "review-meta";
    about.append("On: ");
    const link = document.createElement("a");
    link.href = ROUTES.productDetail + "?id=" + encodeURIComponent(review.artwork_id);
    link.textContent = review.artwork_title;
    about.appendChild(link);
    item.appendChild(about);
  }

  if (review.artist_reply) {
    const reply = document.createElement("div");
    reply.className = "review-reply";
    const heading = document.createElement("p");
    heading.className = "review-reply-heading";
    heading.textContent = "Reply from the artist";
    const text = document.createElement("p");
    text.className = "review-body";
    text.textContent = review.artist_reply;
    reply.append(heading, text);
    item.appendChild(reply);
  }

  if (extra) item.appendChild(extra);
  return item;
}

// The form a customer uses to write, change or delete a review of something they received.
// orderItem: { id, title }. existing: the customer's review (or null). onDone: runs after saving/deleting.
export function createReviewForm({ orderItem, existing, onDone }) {
  const suffix = orderItem.id;
  const form = document.createElement("form");
  form.noValidate = true;
  form.className = "review-form";

  // Rating: five radio buttons in a group (works with keyboard and screen readers)
  const ratingSet = document.createElement("fieldset");
  ratingSet.className = "field";
  const legend = document.createElement("legend");
  legend.textContent = "Your rating for " + orderItem.title;
  ratingSet.appendChild(legend);

  const choices = document.createElement("div");
  choices.className = "rating-choices";
  for (let value = 5; value >= 1; value -= 1) {
    const wrapper = document.createElement("span");
    wrapper.className = "rating-choice";
    const input = document.createElement("input");
    input.type = "radio";
    input.name = "rating-" + suffix;
    input.id = "rating-" + suffix + "-" + value;
    input.value = String(value);
    if (existing && existing.rating === value) input.checked = true;
    const label = document.createElement("label");
    label.htmlFor = input.id;
    label.textContent = value + (value === 1 ? " star" : " stars");
    wrapper.append(input, label);
    choices.appendChild(wrapper);
  }
  const ratingError = document.createElement("p");
  ratingError.className = "field-error";
  ratingError.setAttribute("role", "alert");
  ratingSet.append(choices, ratingError);

  // Title (optional)
  const titleField = document.createElement("div");
  titleField.className = "field";
  const titleLabel = document.createElement("label");
  titleLabel.htmlFor = "review-title-" + suffix;
  titleLabel.textContent = "Title (optional)";
  const titleInput = document.createElement("input");
  titleInput.type = "text";
  titleInput.id = "review-title-" + suffix;
  titleInput.maxLength = 100;
  titleInput.value = existing && existing.title ? existing.title : "";
  const titleError = document.createElement("p");
  titleError.className = "field-error";
  titleError.setAttribute("role", "alert");
  titleField.append(titleLabel, titleInput, titleError);

  // Review text (optional)
  const bodyField = document.createElement("div");
  bodyField.className = "field";
  const bodyLabel = document.createElement("label");
  bodyLabel.htmlFor = "review-body-" + suffix;
  bodyLabel.textContent = "Your review (optional): quality, craftsmanship and packaging";
  const bodyInput = document.createElement("textarea");
  bodyInput.id = "review-body-" + suffix;
  bodyInput.rows = 4;
  bodyInput.maxLength = 1000;
  bodyInput.value = existing && existing.body ? existing.body : "";
  const bodyError = document.createElement("p");
  bodyError.className = "field-error";
  bodyError.setAttribute("role", "alert");
  bodyField.append(bodyLabel, bodyInput, bodyError);

  const message = document.createElement("p");
  message.className = "form-message form-message--error";
  message.setAttribute("role", "alert");
  const success = document.createElement("p");
  success.className = "form-message form-message--success";
  success.setAttribute("role", "status");

  const submit = document.createElement("button");
  submit.type = "submit";
  submit.className = "btn btn-primary";
  submit.textContent = existing ? "Update review" : "Submit review";

  form.append(ratingSet, titleField, bodyField, message, success, submit);

  if (existing) {
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "btn btn-secondary";
    remove.textContent = "Delete review";
    remove.addEventListener("click", async () => {
      if (!window.confirm("Delete your review of " + orderItem.title + "?")) return;
      remove.disabled = true;
      const { error } = await deleteMyReview(existing.id);
      if (error) {
        message.textContent = error;
        remove.disabled = false;
        return;
      }
      onDone();
    });
    form.appendChild(remove);
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    ratingError.textContent = "";
    titleError.textContent = "";
    bodyError.textContent = "";
    message.textContent = "";
    success.textContent = "";

    const chosen = form.querySelector('input[name="rating-' + suffix + '"]:checked');
    const values = {
      rating: chosen ? chosen.value : "",
      title: titleInput.value.trim(),
      body: bodyInput.value.trim(),
    };

    const problems = {
      rating: validateRating(values.rating),
      title: validateReviewTitle(values.title),
      body: validateReviewBody(values.body),
    };
    ratingError.textContent = problems.rating;
    titleError.textContent = problems.title;
    bodyError.textContent = problems.body;
    if (problems.rating || problems.title || problems.body) return;

    submit.disabled = true;
    const { error } = existing
      ? await updateMyReview({ reviewId: existing.id, ...values })
      : await createReview({ orderItemId: orderItem.id, ...values });
    submit.disabled = false;

    if (error) {
      message.textContent = error;
      return;
    }
    onDone();
  });

  return form;
}
