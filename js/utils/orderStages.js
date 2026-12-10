// ============================================================
// Which stage of the buyer's journey an order is in, in plain words.
//   placed / confirmed / preparing -> "pending"      (the artist is working on it)
//   shipped                        -> "to-receive"   (on its way)
//   delivered                      -> "to-review"    (arrived: time to rate it)
//   cancelled                      -> "cancelled"
// ============================================================
export function getOrderStage(status) {
  if (status === "shipped") return "to-receive";
  if (status === "delivered") return "to-review";
  if (status === "cancelled") return "cancelled";
  return "pending";
}

// Short badge text for an order card.
export function getStageBadge(order) {
  switch (order.status) {
    case "placed": return "Waiting for the artist";
    case "confirmed": return "Confirmed";
    case "preparing": return "Being prepared";
    case "shipped": return "On the way";
    case "delivered": return "Completed";
    case "cancelled": return "Cancelled";
    default: return order.status;
  }
}
