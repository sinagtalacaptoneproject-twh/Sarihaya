// ============================================================
// Reviews (artists): read customer reviews of your artworks and write a public reply.
// ============================================================
import { setupPage } from "../components/pageSetup.js";
import { createPager } from "../components/pager.js";
import { createReviewItem } from "../components/reviewParts.js";
import { getArtistReviews, replyToReview } from "../services/reviewService.js";
import { validateReviewReply } from "../utils/validators.js";
import { ROLES, ROUTES, PAGE_SIZE } from "../config/constants.js";

const filterSelect = document.getElementById("review-filter");
let pager = null;
let artistId = null;

// The reply box shown under each review.
function createReplyForm(review) {
  const form = document.createElement("form");
  form.noValidate = true;
  form.className = "reply-form";

  const label = document.createElement("label");
  const inputId = "reply-" + review.id;
  label.htmlFor = inputId;
  label.textContent = review.artist_reply ? "Your reply (change it or clear it to remove it)" : "Write a reply";

  const input = document.createElement("textarea");
  input.id = inputId;
  input.rows = 3;
  input.maxLength = 500;
  input.value = review.artist_reply || "";

  const error = document.createElement("p");
  error.className = "field-error";
  error.setAttribute("role", "alert");

  const message = document.createElement("p");
  message.className = "form-message form-message--error";
  message.setAttribute("role", "alert");

  const button = document.createElement("button");
  button.type = "submit";
  button.className = "btn btn-secondary";
  button.textContent = review.artist_reply ? "Save reply" : "Post reply";

  form.append(label, input, error, message, button);

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    error.textContent = "";
    message.textContent = "";

    const reply = input.value.trim();
    const problem = validateReviewReply(reply);
    if (problem) {
      error.textContent = problem;
      return;
    }

    button.disabled = true;
    const result = await replyToReview(review.id, reply);
    button.disabled = false;

    if (result.error) {
      message.textContent = result.error;
      return;
    }
    await pager.reset();
  });

  return form;
}

async function fetchPage({ from, limit }) {
  const result = await getArtistReviews({
    artistId,
    onlyUnanswered: filterSelect.value === "waiting",
    from,
    limit,
  });
  return { items: result.reviews, hasMore: result.hasMore, error: result.error };
}

async function init() {
  const profile = await setupPage([ROLES.ARTIST], ROUTES.artistReviews);
  if (!profile) return;
  artistId = profile.id;

  pager = createPager({
    listElement: document.getElementById("review-list"),
    statusElement: document.getElementById("list-status"),
    errorElement: document.getElementById("list-error"),
    moreButton: document.getElementById("more-button"),
    pageSize: PAGE_SIZE.reviews,
    fetchPage,
    renderItem: (review) => createReviewItem(review, { showArtwork: true, extra: createReplyForm(review) }),
    emptyText: filterSelect.value === "waiting" ? "Nothing is waiting for your reply." : "No reviews yet.",
    countText: (shown, hasMore) => "Showing " + shown + " review" + (shown === 1 ? "" : "s") + (hasMore ? ". Use \"Show more\" to see more." : "."),
  });

  filterSelect.addEventListener("change", () => pager.reset());
  await pager.reset();
}

init();
