// ============================================================
// Star ratings. The stars are for the eyes; screen readers get a clear sentence instead.
// ============================================================

// "★★★★☆" for a rating from 0 to 5 (rounded to the nearest whole star).
export function starsText(value) {
  const full = Math.max(0, Math.min(5, Math.round(Number(value) || 0)));
  return "★".repeat(full) + "☆".repeat(5 - full);
}

// A short rating line, for example "★★★★☆ 4.5 (12)". Returns null when there are no reviews,
// unless showEmpty is true (then it says "No reviews yet").
export function createRating(average, count, { showEmpty = false } = {}) {
  const total = Number(count) || 0;

  if (total === 0) {
    if (!showEmpty) return null;
    const none = document.createElement("span");
    none.className = "rating rating--none";
    none.textContent = "No reviews yet";
    return none;
  }

  const value = Number(average) || 0;
  const wrapper = document.createElement("span");
  wrapper.className = "rating";
  wrapper.setAttribute("role", "img");
  wrapper.setAttribute("aria-label", "Rated " + value.toFixed(1) + " out of 5 from " + total + (total === 1 ? " review" : " reviews"));

  const stars = document.createElement("span");
  stars.className = "rating-stars";
  stars.setAttribute("aria-hidden", "true");
  stars.textContent = starsText(value);

  const number = document.createElement("span");
  number.setAttribute("aria-hidden", "true");
  number.textContent = " " + value.toFixed(1) + " (" + total + ")";

  wrapper.append(stars, number);
  return wrapper;
}
