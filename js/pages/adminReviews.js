// ============================================================
// Admin: Manage Reviews (see every review, remove the ones that break the rules).
// ============================================================
import { setupPage } from "../components/pageSetup.js";
import { createPager } from "../components/pager.js";
import { el, createAvatar, createMeta, createRecordHead, createStars, makeButton, personText, personName, setupFilters } from "../components/adminList.js";
import { confirmDialog } from "../components/adminDialog.js";
import { getAllReviews, removeReview } from "../services/adminService.js";
import { formatDateTime } from "../utils/formatters.js";
import { ADMIN_ROLES, ROLES, ROUTES, PAGE_SIZE } from "../config/constants.js";

const list = document.getElementById("review-list");
const status = document.getElementById("list-status");
const errorMessage = document.getElementById("list-error");
const filterForm = document.getElementById("filter-form");
let pager = null;

function createReviewItem(review) {
    const item = document.createElement("li");
    item.className = "application";

    const artworkTitle = review.artwork ? review.artwork.title : "Removed artwork";
    const reviewer = personName(review.buyer) || "Unknown reviewer";

    item.appendChild(createRecordHead({
        lead: createAvatar(reviewer),
        title: artworkTitle,
        subtitle: "Review by " + reviewer + " · " + formatDateTime(review.created_at),
        badges: [createStars(review.rating)],
    }));

    const body = el("div", "record-body");
    body.appendChild(createMeta([
        ["Reviewer", personText(review.buyer)],
        ["Artist", personText(review.artist)],
    ]));

    const quote = el("blockquote", "quote");
    quote.style.marginTop = "var(--space-2)";
    if (review.title) quote.appendChild(el("span", "quote-title", review.title));
    quote.appendChild(el("span", "review-text", review.body || "(no written review)"));
    body.appendChild(quote);

    if (review.artist_reply) {
        const reply = el("blockquote", "quote quote--reply");
        reply.appendChild(el("span", "quote-label", "Artist reply"));
        reply.appendChild(el("span", "review-text", review.artist_reply));
        body.appendChild(reply);
    }
    item.appendChild(body);

    const actions = el("div", "record-actions");
    const remove = makeButton("Remove review", "btn-danger-outline", "Remove the review of " + artworkTitle + " by " + personText(review.buyer), () => handleRemove(review, artworkTitle, remove));
    actions.appendChild(remove);
    item.appendChild(actions);
    return item;
}

async function fetchPage({ from, limit }) {
    const result = await getAllReviews({ from, limit, rating: filterForm.elements.rating.value });
    return { items: result.reviews, hasMore: result.hasMore, error: result.error };
}

async function handleRemove(review, artworkTitle, button) {
    const ok = await confirmDialog({
        title: "Remove this review?",
        message: "The review of \"" + artworkTitle + "\" is deleted for good and the artwork's rating updates. This cannot be undone.",
        confirmText: "Remove review",
        danger: true,
    });
    if (!ok) return;

    button.disabled = true;
    const { error } = await removeReview(review.id);
    if (error) {
        errorMessage.textContent = error;
        button.disabled = false;
        return;
    }
    errorMessage.textContent = "";
    await pager.refresh();
}

async function init() {
    const profile = await setupPage(ADMIN_ROLES, ROUTES.adminReviews);
    if (!profile) return;

    document.getElementById("back-link").href = ROUTES.adminDashboard;

    pager = createPager({
        listElement: list,
        statusElement: status,
        errorElement: errorMessage,
        moreButton: document.getElementById("more-button"),
        pageSize: PAGE_SIZE.list,
        fetchPage,
        renderItem: createReviewItem,
        emptyText: "No reviews match this filter.",
        countText: (shown, hasMore) => "Showing " + shown + " review" + (shown === 1 ? "" : "s") + (hasMore ? ". Use \"Show more\" to see more." : "."),
    });
    setupFilters(filterForm, () => pager.reset());
    await pager.reset();
}

init();