// ============================================================
// Some rules (the "action" column in chatbot_rules) add a line about the logged in person.
// Only the actions listed here exist, so the database can never make the website run anything else.
// Each action returns { text } or { needsLogin: true } or { error }.
// ============================================================
import { getMyOrderCounts } from "../services/orderService.js";
import { getMyLatestApplication } from "../services/sellerApplicationService.js";
import { ORDER_TABS, ROLES } from "../config/constants.js";

const plural = (count, one, many) => count + " " + (count === 1 ? one : many);

export function describeOrderCounts(counts) {
  const pending = counts.pending || 0;
  const toReceive = counts.toReceive || 0;
  const toReview = counts.toReview || 0;
  if (pending + toReceive + toReview === 0) return "Right now you have no orders in progress.";
  return (
    "Right now you have " + plural(pending, "order", "orders") + " pending, " +
    toReceive + " to receive and " + toReview + " to review."
  );
}

export function describeApplication(application) {
  if (!application) return "You have not sent a seller application yet.";
  if (application.status === "pending") return "Your seller application is in review.";
  if (application.status === "approved") return "Your seller application was approved.";
  if (application.status === "rejected") {
    return "Your last application was not approved. Reason: " + (application.review_note || "none given") + ". You can apply again.";
  }
  return "";
}

const ACTIONS = {
  async order_counts() {
    const groups = {};
    ORDER_TABS.forEach((tab) => {
      if (tab.value === "pending") groups.pending = tab.statuses;
      if (tab.value === "to-receive") groups.toReceive = tab.statuses;
      if (tab.value === "to-review") groups.toReview = tab.statuses;
    });
    const { counts } = await getMyOrderCounts(groups);
    return { text: describeOrderCounts(counts) };
  },

  async seller_status(profile) {
    if (profile.role !== ROLES.BUYER) return { text: "" }; // artists already sell; admins review applications
    const { application, error } = await getMyLatestApplication();
    if (error) return { error };
    return { text: describeApplication(application) };
  },
};

export async function runChatAction(action, profile) {
  const run = ACTIONS[action];
  if (!run) return { text: "" };
  if (!profile) return { needsLogin: true };
  try {
    return await run(profile);
  } catch (error) {
    console.error("Chatbot action failed:", error);
    return { error: "I could not check that right now." };
  }
}
