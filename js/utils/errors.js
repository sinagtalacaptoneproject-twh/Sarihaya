// ============================================================
// Database error messages.
// Our database functions raise messages that start with "SINAG:" when the text is meant for the user.
// Anything else (technical details) is replaced by a friendly fallback.
// ============================================================
const PREFIX = "SINAG:";

// Returns the readable part of a "SINAG:" message, or the fallback text.
export function friendlyDbError(error, fallback) {
  const message = error && error.message ? String(error.message) : "";
  if (message.startsWith(PREFIX)) return message.slice(PREFIX.length).trim();
  return fallback;
}
