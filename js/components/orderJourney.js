// ============================================================
// The purchase journey bar: Checkout > Pending > To receive > To review.
// createJourney("pending") marks Checkout as done and Pending as the current step.
// ============================================================
import { JOURNEY_STEPS } from "../config/constants.js";

export function createJourney(currentValue) {
  const currentIndex = JOURNEY_STEPS.findIndex((step) => step.value === currentValue);
  const list = document.createElement("ol");
  list.className = "journey";
  list.setAttribute("aria-label", "Your order journey");

  JOURNEY_STEPS.forEach((step, index) => {
    const item = document.createElement("li");
    item.className = "journey-step" + (index < currentIndex ? " is-done" : "") + (index === currentIndex ? " is-current" : "");
    if (index === currentIndex) item.setAttribute("aria-current", "step");

    const dot = document.createElement("span");
    dot.className = "journey-dot";
    dot.setAttribute("aria-hidden", "true");
    dot.textContent = index < currentIndex ? "✓" : String(index + 1);

    const label = document.createElement("span");
    label.className = "journey-label";
    label.textContent = step.label;
    if (index < currentIndex) {
      const hidden = document.createElement("span");
      hidden.className = "visually-hidden";
      hidden.textContent = " (done)";
      label.appendChild(hidden);
    }
    item.append(dot, label);
    list.appendChild(item);
  });
  return list;
}
