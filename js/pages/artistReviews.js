// ============================================================
// Reviews (artists): read customer reviews of your artworks and write a public reply.
// Each review is a card: rating and date on top, the review and its artwork in the middle,
// and the artist's reply (or a reply box) at the bottom.
// textContent is used everywhere so review text can never inject HTML.
// ============================================================
import { setupPage } from "../components/pageSetup.js";
import { createPager } from "../components/pager.js";
import { starsText } from "../components/rating.js";
import { isSafeImageUrl } from "../components/artworkCard.js";
import { getArtworkThumbUrl } from "../services/artworkService.js";
import {
  getArtistReviews,
  getArtistRatingSummary,
  getUnansweredReviewCount,
  getReviewedArtworkPictures,
  replyToReview,
} from "../services/reviewService.js";
import { validateReviewReply } from "../utils/validators.js";
import { formatDate } from "../utils/formatters.js";
import { ROLES, ROUTES, PAGE_SIZE } from "../config/constants.js";

const REPLY_MAX = 500;

const filterGroup = document.getElementById("review-filter");
let currentFilter = "all";
let pager = null;
let artistId = null;
let pictures = {};

const EMPTY_TEXT = {
  all: "No reviews yet.",
  waiting: "Nothing is waiting for your reply.",
  replied: "You have not replied to any reviews yet.",
};

// Small helper: create an element with a class and optional text.
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// ---------- Summary in the header panel ----------
async function loadSummary() {
  const [summary, waiting] = await Promise.all([
    getArtistRatingSummary(artistId),
    getUnansweredReviewCount(),
  ]);

  const average = document.getElementById("stat-average");
  const stars = document.getElementById("stat-stars");
  const total = document.getElementById("stat-total");
  const waitingNumber = document.getElementById("stat-waiting");

  if (!summary.error) {
    average.textContent = summary.count === 0 ? "-" : summary.average.toFixed(1);
    stars.textContent = summary.count === 0 ? "" : starsText(summary.average);
    total.textContent = String(summary.count);
  }
  waitingNumber.textContent = String(waiting);
  document.getElementById("stat-waiting-box").classList.toggle("is-clear", waiting === 0);

  // Show the number on the "Waiting" tab too
  const waitingTab = filterGroup.querySelector('[data-filter="waiting"]');
  const note = waitingTab.querySelector(".ar-tab-count");
  if (note) note.remove();
  if (waiting > 0) waitingTab.appendChild(el("span", "ar-tab-count", String(waiting)));
}

// ---------- The reply area of one card ----------
function createReplyForm(review, { onCancel } = {}) {
  const form = el("form", "ar-reply-form");
  form.noValidate = true;

  const inputId = "reply-" + review.id;
  const label = el("label", "ar-reply-label", review.artist_reply ? "Edit your reply" : "Write a reply");
  label.htmlFor = inputId;

  const input = document.createElement("textarea");
  input.id = inputId;
  input.rows = 3;
  input.maxLength = REPLY_MAX;
  input.value = review.artist_reply || "";
  input.placeholder = "Thank the buyer, answer a question, or tell them what you loved about making it...";

  const counter = el("p", "ar-counter muted");
  const updateCounter = () => { counter.textContent = input.value.length + " / " + REPLY_MAX; };
  updateCounter();
  input.addEventListener("input", updateCounter);

  const error = el("p", "field-error");
  error.setAttribute("role", "alert");
  const message = el("p", "form-message form-message--error");
  message.setAttribute("role", "alert");

  const actions = el("div", "ar-reply-actions");
  const button = el("button", "btn btn-primary", review.artist_reply ? "Save reply" : "Post reply");
  button.type = "submit";
  actions.appendChild(button);

  if (onCancel) {
    const cancel = el("button", "btn btn-secondary", "Cancel");
    cancel.type = "button";
    cancel.addEventListener("click", onCancel);
    actions.appendChild(cancel);
  }

  const footRow = el("div", "ar-reply-foot");
  footRow.append(actions, counter);

  if (review.artist_reply) {
    const hint = el("p", "ar-hint muted", "Clear the box and save to remove your reply.");
    form.append(label, input, error, message, footRow, hint);
  } else {
    form.append(label, input, error, message, footRow);
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    error.textContent = "";
    message.textContent = "";

    const reply = input.value.trim();
    const problem = validateReviewReply(reply);
    if (problem) {
      error.textContent = problem;
      input.setAttribute("aria-invalid", "true");
      input.focus();
      return;
    }
    input.removeAttribute("aria-invalid");

    button.disabled = true;
    const previous = button.textContent;
    button.textContent = "Saving...";
    const result = await replyToReview(review.id, reply);
    button.disabled = false;
    button.textContent = previous;

    if (result.error) {
      message.textContent = result.error;
      return;
    }
    await Promise.all([pager.refresh(), loadSummary()]);
  });

  return form;
}

// The reply that is already posted, with an "Edit reply" button.
function createReplyBlock(review) {
  const wrap = el("div", "ar-reply");

  const head = el("div", "ar-reply-head");
  head.appendChild(el("p", "ar-reply-title", "Your reply"));
  if (review.artist_replied_at) {
    head.appendChild(el("span", "ar-reply-date muted", formatDate(String(review.artist_replied_at).slice(0, 10))));
  }

  const text = el("p", "ar-reply-text", review.artist_reply);

  const edit = el("button", "btn btn-secondary ar-edit", "Edit reply");
  edit.type = "button";
  edit.addEventListener("click", () => {
    const form = createReplyForm(review, {
      onCancel: () => { wrap.replaceChildren(head, text, edit); edit.focus(); },
    });
    wrap.replaceChildren(form);
    form.querySelector("textarea").focus();
  });

  wrap.append(head, text, edit);
  return wrap;
}

// ---------- One review card ----------
function createCard(review) {
  const waiting = !review.artist_reply;
  const item = el("li", "ar-card" + (waiting ? " ar-card--waiting" : ""));

  // Top row: stars, date, and whether it needs a reply
  const head = el("div", "ar-card-head");

  const rating = el("span", "ar-rating");
  rating.setAttribute("role", "img");
  rating.setAttribute("aria-label", "Rated " + review.rating + " out of 5");
  const starsEl = el("span", "ar-rating-stars", starsText(review.rating));
  starsEl.setAttribute("aria-hidden", "true");
  const score = el("span", "ar-rating-score", review.rating + ".0");
  score.setAttribute("aria-hidden", "true");
  rating.append(starsEl, score);

  const badges = el("div", "ar-badges");
  badges.appendChild(el("span", "ar-pill " + (waiting ? "ar-pill--waiting" : "ar-pill--replied"), waiting ? "Needs your reply" : "Replied"));
  const date = el("span", "ar-date", formatDate(String(review.created_at).slice(0, 10)));
  badges.appendChild(date);

  head.append(rating, badges);
  item.appendChild(head);

  // Body: artwork picture on the left, the review on the right
  const body = el("div", "ar-card-body");

  const thumbLink = el("a", "ar-thumb");
  thumbLink.href = ROUTES.productDetail + "?id=" + encodeURIComponent(review.artwork_id);
  thumbLink.setAttribute("aria-label", "View " + (review.artwork_title || "artwork"));
  thumbLink.tabIndex = -1;
  const imageUrl = getArtworkThumbUrl(pictures[review.artwork_id]);
  if (isSafeImageUrl(imageUrl)) {
    const image = document.createElement("img");
    image.src = imageUrl;
    image.alt = "";
    image.loading = "lazy";
    image.width = 96;
    image.height = 96;
    thumbLink.appendChild(image);
  }
  body.appendChild(thumbLink);

  const text = el("div", "ar-review");

  if (review.artwork_title) {
    const about = el("p", "ar-about");
    about.append("Review of ");
    const link = el("a", "", review.artwork_title);
    link.href = thumbLink.href;
    about.appendChild(link);
    text.appendChild(about);
  }

  if (review.title) text.appendChild(el("h2", "ar-review-title", review.title));
  if (review.body) text.appendChild(el("p", "ar-review-body", review.body));
  if (!review.title && !review.body) text.appendChild(el("p", "ar-review-body muted", "The customer left a rating only."));

  const who = el("p", "ar-who");
  who.appendChild(el("span", "ar-who-name", review.reviewer_name || "Customer"));
  who.appendChild(el("span", "ar-verified", "Verified purchase"));
  text.appendChild(who);

  body.appendChild(text);
  item.appendChild(body);

  // Reply area
  const replyArea = el("div", "ar-reply-area");
  replyArea.appendChild(review.artist_reply ? createReplyBlock(review) : createReplyForm(review));
  item.appendChild(replyArea);

  return item;
}

async function fetchPage({ from, limit }) {
  const result = await getArtistReviews({
    artistId,
    onlyUnanswered: currentFilter === "waiting",
    onlyAnswered: currentFilter === "replied",
    from,
    limit,
  });
  if (!result.error && result.reviews.length > 0) {
    // Load the little pictures for this batch (a missing picture never blocks the reviews)
    const found = await getReviewedArtworkPictures(result.reviews.map((review) => review.artwork_id));
    pictures = { ...pictures, ...found };
  }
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
    renderItem: createCard,
    emptyText: () => EMPTY_TEXT[currentFilter],
    countText: (shown, hasMore) => "Showing " + shown + " review" + (shown === 1 ? "" : "s") + (hasMore ? ". Use \"Show more\" to see more." : "."),
  });

  filterGroup.addEventListener("click", (event) => {
    const tab = event.target.closest(".ar-tab");
    if (!tab || tab.dataset.filter === currentFilter) return;
    currentFilter = tab.dataset.filter;
    filterGroup.querySelectorAll(".ar-tab").forEach((t) => {
      const active = t === tab;
      t.classList.toggle("is-active", active);
      t.setAttribute("aria-pressed", String(active));
    });
    pager.reset();
  });

  await Promise.all([pager.reset(), loadSummary()]);
}

init();
