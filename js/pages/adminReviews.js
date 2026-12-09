// ============================================================
// Admin: Manage Reviews (see every review, remove the ones that break the rules).
// ============================================================
import { setupPage } from "../components/pageSetup.js";
import { createPager } from "../components/pager.js";
import { addLine, makeButton, personText, setupFilters } from "../components/adminList.js";
import { getAllReviews, removeReview } from "../services/adminService.js";
import { formatDateTime } from "../utils/formatters.js";
import { ROLES, ROUTES, PAGE_SIZE } from "../config/constants.js";

const list = document.getElementById("review-list");
const status = document.getElementById("list-status");
const errorMessage = document.getElementById("list-error");
const filterForm = document.getElementById("filter-form");
let pager = null;

function createReviewItem(review) {
    const item = document.createElement("li");
    item.className = "application";

    const artworkTitle = review.artwork ? review.artwork.title : "Removed artwork";
    const title = document.createElement("h2");
    title.textContent = artworkTitle;
    item.appendChild(title);

    addLine(item, "Rating", review.rating + " out of 5");
    addLine(item, "Reviewer", personText(review.buyer));
    addLine(item, "Artist", personText(review.artist));
    addLine(item, "Posted", formatDateTime(review.created_at));
    if (review.title) addLine(item, "Review title", review.title);

    const body = addLine(item, "Review", review.body || "(no written review)");
    body.className = "review-text";
    if (review.artist_reply) addLine(item, "Artist reply", review.artist_reply).className = "review-text";

    const remove = makeButton("Remove review", "btn-primary", "Remove the review of " + artworkTitle + " by " + personText(review.buyer), () => handleRemove(review, remove));
    item.appendChild(remove);
    return item;
}

async function fetchPage({ from, limit }) {
    const result = await getAllReviews({ from, limit, rating: filterForm.elements.rating.value });
    return { items: result.reviews, hasMore: result.hasMore, error: result.error };
}

async function handleRemove(review, button) {
    if (!window.confirm("Remove this review for good? It cannot be undone.")) return;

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
    const profile = await setupPage([ROLES.ADMIN], ROUTES.adminReviews);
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