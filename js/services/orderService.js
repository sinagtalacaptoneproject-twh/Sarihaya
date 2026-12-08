// ============================================================
// Checkout and orders.
// Orders are created and changed ONLY by database functions (database/orders.sql). They read prices
// and stock from the database, never from the browser, and do everything in one safe step.
// Only the buyer and the artist of an order can see it (Row Level Security).
// After every change an "orders-changed" event is sent so the menu counts update.
// ============================================================
import { supabase } from "../supabase/supabaseClient.js";
import { friendlyDbError } from "../utils/errors.js";

const ORDER_COLUMNS =
  "id, order_number, buyer_id, artist_id, buyer_name, artist_name, status, payment_method, payment_status, " +
  "subtotal, shipping_fee, total, recipient_name, contact_phone, address_line, city, province, postal_code, " +
  "delivery_notes, cancel_reason, placed_at, confirmed_at, preparing_at, shipped_at, delivered_at, cancelled_at";

function notifyOrdersChanged() {
  window.dispatchEvent(new Event("orders-changed"));
}

// ---------- Checkout ----------

// The shipping fee each artist charges per order. Returns { fees } as an object: { artistId: fee }.
export async function getShippingFees(artistIds) {
  if (artistIds.length === 0) return { fees: {}, error: null };

  const { data, error } = await supabase
    .from("public_artist_profiles")
    .select("id, shipping_fee")
    .in("id", artistIds);

  if (error) {
    console.error("Could not load shipping fees:", error.message);
    return { fees: {}, error: "Could not load shipping fees. Please try again." };
  }
  const fees = {};
  data.forEach((row) => { fees[row.id] = Number(row.shipping_fee) || 0; });
  return { fees, error: null };
}

// Place the order for everything in the cart. details = { recipientName, contactPhone, addressLine, city,
// province, postalCode, deliveryNotes, paymentMethod }. Returns { orderIds, error }.
export async function placeOrder(details) {
  const { data, error } = await supabase.rpc("place_order", {
    p_recipient_name: details.recipientName,
    p_contact_phone: details.contactPhone,
    p_address_line: details.addressLine,
    p_city: details.city,
    p_province: details.province,
    p_postal_code: details.postalCode,
    p_delivery_notes: details.deliveryNotes || null,
    p_payment_method: details.paymentMethod,
  });

  if (error) {
    console.error("Could not place order:", error.message);
    return { orderIds: [], error: friendlyDbError(error, "We could not place your order. Please check your cart and try again.") };
  }
  window.dispatchEvent(new Event("cart-changed")); // the cart is now empty
  notifyOrdersChanged();
  return { orderIds: data || [], error: null };
}

// ---------- Reading orders ----------

// One page of the logged-in user's own purchases, newest first.
// options: { statuses (for example ["placed", "confirmed"]; leave out for every order), from, limit }.
// Returns { orders, hasMore, error }.
export async function getMyOrders({ statuses, from = 0, limit = 10 } = {}) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { orders: [], hasMore: false, error: "You are not logged in." };

  let query = supabase
    .from("my_orders")
    .select(ORDER_COLUMNS)
    .eq("buyer_id", user.id);
  if (Array.isArray(statuses) && statuses.length > 0) query = query.in("status", statuses);

  const { data, error } = await query
    .order("placed_at", { ascending: false })
    .order("id", { ascending: true })
    .range(from, from + limit);

  if (error) {
    console.error("Could not load orders:", error.message);
    return { orders: [], hasMore: false, error: "Could not load your orders. Please try again later." };
  }
  return { orders: data.slice(0, limit), hasMore: data.length > limit, error: null };
}

// How many of the logged-in user's purchases are in each stage (for the numbers on the tabs).
// groups: { pending: ["placed", ...], toReceive: ["shipped"] }. Returns { counts: { pending: 2, ... } }.
export async function getMyOrderCounts(groups) {
  const { data: { user } } = await supabase.auth.getUser();
  const counts = {};
  if (!user) return { counts };

  await Promise.all(Object.entries(groups).map(async ([name, statuses]) => {
    const { count, error } = await supabase
      .from("my_orders")
      .select("id", { count: "exact", head: true })
      .eq("buyer_id", user.id)
      .in("status", statuses);
    counts[name] = error ? 0 : count || 0;
  }));
  return { counts };
}

// One page of the orders the logged-in artist has received, newest first.
// options: { filter ("all" | "placed" | "active" | "shipped" | "delivered" | "cancelled"), from, limit }.
// Returns { orders, hasMore, error }.
export async function getIncomingOrders({ filter = "all", from = 0, limit = 10 } = {}) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { orders: [], hasMore: false, error: "You are not logged in." };

  let query = supabase
    .from("my_orders")
    .select(ORDER_COLUMNS)
    .eq("artist_id", user.id);

  if (filter === "active") query = query.in("status", ["confirmed", "preparing"]);
  else if (filter !== "all") query = query.eq("status", filter);

  const { data, error } = await query
    .order("placed_at", { ascending: false })
    .order("id", { ascending: true })
    .range(from, from + limit);

  if (error) {
    console.error("Could not load orders:", error.message);
    return { orders: [], hasMore: false, error: "Could not load your orders. Please try again later." };
  }
  return { orders: data.slice(0, limit), hasMore: data.length > limit, error: null };
}

// Several orders by id (the order confirmation page). Returns { orders, error }.
export async function getOrdersByIds(ids) {
  const { data, error } = await supabase
    .from("my_orders")
    .select(ORDER_COLUMNS)
    .in("id", ids)
    .order("placed_at", { ascending: true });

  if (error) {
    console.error("Could not load orders:", error.message);
    return { orders: [], error: "Could not load your order. Please try again later." };
  }
  return { orders: data, error: null };
}

// One order (null if it does not exist or is not yours). Returns { order, error }.
export async function getOrderById(id) {
  const { data, error } = await supabase
    .from("my_orders")
    .select(ORDER_COLUMNS)
    .eq("id", id)
    .maybeSingle();

  if (error) {
    console.error("Could not load order:", error.message);
    return { order: null, error: "Could not load this order. Please try again later." };
  }
  return { order: data, error: null };
}

// The items of one or more orders, as an object: { orderId: [items] }. Returns { itemsByOrder, error }.
export async function getOrderItems(orderIds) {
  if (orderIds.length === 0) return { itemsByOrder: {}, error: null };

  const { data, error } = await supabase
    .from("order_items")
    .select("id, order_id, artwork_id, title, unit_price, quantity, image_path, thumb_path")
    .in("order_id", orderIds);

  if (error) {
    console.error("Could not load order items:", error.message);
    return { itemsByOrder: {}, error: "Could not load the items of your order. Please try again later." };
  }
  const itemsByOrder = {};
  data.forEach((item) => {
    (itemsByOrder[item.order_id] = itemsByOrder[item.order_id] || []).push(item);
  });
  return { itemsByOrder, error: null };
}

// How many new orders are waiting for the artist to confirm (for the menu). Returns 0 on any problem.
export async function getNewOrderCount() {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return 0;

  const { count, error } = await supabase
    .from("orders")
    .select("id", { count: "exact", head: true })
    .eq("artist_id", user.id)
    .eq("status", "placed");

  if (error) {
    console.error("Could not count orders:", error.message);
    return 0;
  }
  return count || 0;
}

// The artist's most recent orders (1000 at most), with only the columns the dashboard needs:
// used for the sales overview, the orders waiting to be confirmed and the payments to record.
// Returns { orders, error }.
export async function getArtistOrderOverview() {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { orders: [], error: "You are not logged in." };

  const { data, error } = await supabase
    .from("my_orders")
    .select("id, order_number, buyer_name, status, payment_method, payment_status, total, placed_at")
    .eq("artist_id", user.id)
    .order("placed_at", { ascending: false })
    .limit(1000);

  if (error) {
    console.error("Could not load order overview:", error.message);
    return { orders: [], error: "Could not load your sales. Please try again later." };
  }
  return { orders: data, error: null };
}

// ---------- Changing orders (each runs a database function that checks who may do it) ----------

async function runOrderAction(functionName, parameters, fallbackMessage) {
  const { error } = await supabase.rpc(functionName, parameters);
  if (error) {
    console.error(functionName + " failed:", error.message);
    return { error: friendlyDbError(error, fallbackMessage) };
  }
  notifyOrdersChanged();
  return { error: null };
}

// Artist: confirmed, preparing, shipped, or cancelled (cancelling needs a reason). Returns { error }.
export function setOrderStatus(orderId, status, note) {
  return runOrderAction(
    "set_order_status",
    { p_order_id: orderId, p_status: status, p_note: note || null },
    "Could not update this order. It may have been changed already."
  );
}

// Buyer: cancel an order the artist has not confirmed yet. Returns { error }.
export function cancelMyOrder(orderId, note) {
  return runOrderAction(
    "cancel_my_order",
    { p_order_id: orderId, p_note: note || null },
    "Could not cancel this order."
  );
}

// Buyer: confirm the order arrived. Returns { error }.
export function confirmOrderReceived(orderId) {
  return runOrderAction("confirm_order_received", { p_order_id: orderId }, "Could not confirm that you received this order.");
}

// Artist: record that payment was received. Returns { error }.
export function markOrderPaid(orderId) {
  return runOrderAction("mark_order_paid", { p_order_id: orderId }, "Could not mark this order as paid.");
}
