// ============================================================
// Reviews and ratings.
// Anyone can READ reviews (public_reviews view). Only a customer whose order was delivered can write one,
// and only through a database function that checks this ("verified purchase").
// ============================================================
import { supabase } from "../supabase/supabaseClient.js";
import { friendlyDbError } from "../utils/errors.js";

const PUBLIC_COLUMNS =
  "id, artwork_id, artist_id, rating, title, body, created_at, updated_at, artist_reply, artist_replied_at, reviewer_name, artwork_title";

function notifyReviewsChanged() {
  window.dispatchEvent(new Event("reviews-changed"));
}

// One page of reviews for an artwork, newest first. options: { artworkId, from, limit }.
// Returns { reviews, hasMore, error }.
export async function getArtworkReviews({ artworkId, from = 0, limit = 8 }) {
  const { data, error } = await supabase
    .from("public_reviews")
    .select(PUBLIC_COLUMNS)
    .eq("artwork_id", artworkId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: true })
    .range(from, from + limit);

  if (error) {
    console.error("Could not load reviews:", error.message);
    return { reviews: [], hasMore: false, error: "Could not load reviews. Please try again later." };
  }
  return { reviews: data.slice(0, limit), hasMore: data.length > limit, error: null };
}

// One page of reviews for all of an artist's artworks, newest first. options: { artistId, onlyUnanswered, from, limit }.
// Returns { reviews, hasMore, error }.
export async function getArtistReviews({ artistId, onlyUnanswered = false, onlyAnswered = false, from = 0, limit = 8 }) {
  let query = supabase
    .from("public_reviews")
    .select(PUBLIC_COLUMNS)
    .eq("artist_id", artistId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: true })
    .range(from, from + limit);

  if (onlyUnanswered) query = query.is("artist_reply", null);
  if (onlyAnswered) query = query.not("artist_reply", "is", null);

  const { data, error } = await query;
  if (error) {
    console.error("Could not load reviews:", error.message);
    return { reviews: [], hasMore: false, error: "Could not load reviews. Please try again later." };
  }
  return { reviews: data.slice(0, limit), hasMore: data.length > limit, error: null };
}

// Small pictures for a list of reviewed artworks, as an object: { artworkId: { image_path, thumb_path } }.
// A missing picture is not an error: the review simply shows without one.
export async function getReviewedArtworkPictures(artworkIds) {
  const ids = [...new Set(artworkIds.filter(Boolean))];
  if (ids.length === 0) return {};

  const { data, error } = await supabase
    .from("artworks")
    .select("id, image_path, thumb_path")
    .in("id", ids);

  if (error) {
    console.error("Could not load artwork pictures:", error.message);
    return {};
  }
  const pictures = {};
  data.forEach((row) => { pictures[row.id] = row; });
  return pictures;
}

// Average rating and number of reviews across all of an artist's artworks (for the dashboard).
// Returns { average, count, error }. Reads the 1000 newest ratings, which is plenty for one artist.
export async function getArtistRatingSummary(artistId) {
  const { data, error } = await supabase
    .from("public_reviews")
    .select("rating")
    .eq("artist_id", artistId)
    .order("created_at", { ascending: false })
    .limit(1000);

  if (error) {
    console.error("Could not load rating summary:", error.message);
    return { average: 0, count: 0, error: "Could not load your reviews. Please try again later." };
  }
  const count = data.length;
  const average = count === 0 ? 0 : data.reduce((sum, row) => sum + row.rating, 0) / count;
  return { average, count, error: null };
}

// The reviews the logged-in customer already wrote for some purchased items,
// as an object: { orderItemId: review }. Returns { reviewsByItem, error }.
export async function getMyReviewsForItems(orderItemIds) {
  if (orderItemIds.length === 0) return { reviewsByItem: {}, error: null };

  const { data, error } = await supabase
    .from("reviews")
    .select("id, order_item_id, rating, title, body, artist_reply, created_at")
    .in("order_item_id", orderItemIds);

  if (error) {
    console.error("Could not load your reviews:", error.message);
    return { reviewsByItem: {}, error: "Could not load your reviews. Please try again later." };
  }
  const reviewsByItem = {};
  data.forEach((review) => { reviewsByItem[review.order_item_id] = review; });
  return { reviewsByItem, error: null };
}

// How many reviews of the artist's work have no reply yet (for the menu). Returns 0 on any problem.
export async function getUnansweredReviewCount() {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return 0;

  const { count, error } = await supabase
    .from("reviews")
    .select("id", { count: "exact", head: true })
    .eq("artist_id", user.id)
    .is("artist_reply", null);

  if (error) {
    console.error("Could not count reviews:", error.message);
    return 0;
  }
  return count || 0;
}

// Write a review for an item that was delivered. Returns { error }.
export async function createReview({ orderItemId, rating, title, body }) {
  const { error } = await supabase.rpc("create_review", {
    p_order_item_id: orderItemId,
    p_rating: Number(rating),
    p_title: title || null,
    p_body: body || null,
  });

  if (error) {
    console.error("Could not save review:", error.message);
    return { error: friendlyDbError(error, "Could not save your review. Please try again.") };
  }
  notifyReviewsChanged();
  return { error: null };
}

// Change a review the customer wrote. Returns { error }.
export async function updateMyReview({ reviewId, rating, title, body }) {
  const { error } = await supabase.rpc("update_my_review", {
    p_review_id: reviewId,
    p_rating: Number(rating),
    p_title: title || null,
    p_body: body || null,
  });

  if (error) {
    console.error("Could not update review:", error.message);
    return { error: friendlyDbError(error, "Could not save your changes. Please try again.") };
  }
  notifyReviewsChanged();
  return { error: null };
}

// Delete a review the customer wrote. Returns { error }.
export async function deleteMyReview(reviewId) {
  const { data, error } = await supabase.from("reviews").delete().eq("id", reviewId).select("id");

  if (error || !data || data.length === 0) {
    console.error("Could not delete review:", error ? error.message : "no row deleted");
    return { error: "Could not delete your review. Please try again." };
  }
  notifyReviewsChanged();
  return { error: null };
}

// The artist replies to a review (an empty reply removes the reply). Returns { error }.
export async function replyToReview(reviewId, reply) {
  const { error } = await supabase.rpc("reply_to_review", { p_review_id: reviewId, p_reply: reply || null });

  if (error) {
    console.error("Could not save reply:", error.message);
    return { error: friendlyDbError(error, "Could not save your reply. Please try again.") };
  }
  notifyReviewsChanged();
  return { error: null };
}
