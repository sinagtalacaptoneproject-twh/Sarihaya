// ============================================================
// Formatting helpers
// ============================================================

// Format a number as Philippine pesos, e.g. 3500 -> "₱3,500.00".
export function formatPrice(value) {
  const number = Number(value);
  if (Number.isNaN(number)) return "";
  return new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" }).format(number);
}

// Format a date/time from Supabase, e.g. "Nov 14, 2026, 3:05 PM".
export function formatDateTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", timeStyle: "short" }).format(date);
}

// Stock message for buyers/artists: "" when stock is healthy, otherwise a warning.
export function getStockLabel(stock, lowThreshold) {
  if (stock === null || stock === undefined) return "";
  if (stock <= 0) return "Out of stock";
  if (stock <= lowThreshold) return "Only " + stock + " left";
  return "";
}

// Format a plain date such as "2026-12-25" as "Dec 25, 2026" (no time zone shifting).
export function formatDate(value) {
  if (!value) return "";
  const [year, month, day] = String(value).split("-").map(Number);
  const date = new Date(year, month - 1, day);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-PH", { dateStyle: "medium" }).format(date);
}
