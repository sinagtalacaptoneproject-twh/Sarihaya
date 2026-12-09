// ============================================================
// Commission requests: buyers send them, artists accept or decline.
// Only the buyer and the artist of a request can see it (Row Level Security in database/commissions.sql).
// Reference images are stored in a PRIVATE bucket and opened with short-lived links.
// ============================================================
import { supabase } from "../supabase/supabaseClient.js";
import { EXTENSIONS, getFriendlyStorageError } from "./artworkService.js";
import { prepareImagesForUpload } from "../utils/imageProcessing.js";

const BUCKET = "commission-references"; // created by database/commissions.sql
const UPDATE_BUCKET = "commission-updates"; // private bucket created by database/commission_updates.sql
const COLUMNS =
  "id, buyer_id, artist_id, buyer_name, artist_name, title, category, description, size_details, budget, " +
  "deadline, delivery_location, extra_notes, image_paths, status, response_note, responded_at, created_at";

// ---------- Buyer side ----------

// Upload the reference images, then save the request. If saving fails, the images are removed.
// values = { artistId, title, category, description, sizeDetails, budget, deadline,
//            deliveryLocation, extraNotes, files }. Returns { error }.
export async function submitCommissionRequest(values) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "You are not logged in." };

  // The request id is created here so the images can be stored in a folder named after it
  const requestId = crypto.randomUUID();
  const uploadedPaths = [];

  // Check every picture and re-save it clean (removes hidden camera data) before uploading
  const prepared = await prepareImagesForUpload(values.files);
  if (prepared.error) return { error: prepared.error };

  // 1. Upload the images: <buyer id>/<request id>/<random>.<ext>
  for (const file of prepared.files) {
    const path = user.id + "/" + requestId + "/" + crypto.randomUUID() + "." + EXTENSIONS[file.type];
    const { error: uploadError } = await supabase.storage
      .from(BUCKET)
      .upload(path, file, { contentType: file.type, upsert: false });

    if (uploadError) {
      console.error("Reference upload failed:", uploadError.message);
      if (uploadedPaths.length > 0) await supabase.storage.from(BUCKET).remove(uploadedPaths);
      return { error: getFriendlyStorageError(uploadError) };
    }
    uploadedPaths.push(path);
  }

  // 2. Save the request (status is always "pending": the database sets it)
  const { error: insertError } = await supabase.from("commission_requests").insert({
    id: requestId,
    buyer_id: user.id,
    artist_id: values.artistId,
    title: values.title,
    category: values.category,
    description: values.description,
    size_details: values.sizeDetails || null,
    budget: Number(values.budget),
    deadline: values.deadline || null,
    delivery_location: values.deliveryLocation || null,
    extra_notes: values.extraNotes || null,
    image_paths: uploadedPaths,
  });

  if (insertError) {
    console.error("Saving commission request failed:", insertError.message);
    if (uploadedPaths.length > 0) await supabase.storage.from(BUCKET).remove(uploadedPaths);

    if (insertError.code === "23505") {
      return { error: "You already have a request waiting for this artist. Please wait for their answer or cancel it first." };
    }
    return { error: "Could not send your request. This artist may not be accepting commissions right now." };
  }
  return { error: null };
}

// The logged-in buyer's own requests, newest first. Returns { requests, error }.
export async function getMyCommissionRequests() {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { requests: [], error: "You are not logged in." };

  const { data, error } = await supabase
    .from("my_commission_requests")
    .select(COLUMNS)
    .eq("buyer_id", user.id)
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) {
    console.error("Could not load requests:", error.message);
    return { requests: [], error: "Could not load your requests. Please try again later." };
  }
  return { requests: data, error: null };
}

// Cancel a request that is still waiting. Returns { error }.
export async function cancelCommissionRequest(requestId) {
  const { data, error } = await supabase
    .from("commission_requests")
    .update({ status: "cancelled" })
    .eq("id", requestId)
    .select("id");

  if (error || !data || data.length === 0) {
    console.error("Could not cancel request:", error ? error.message : "no row updated");
    return { error: "Could not cancel this request. It may already have been answered." };
  }
  return { error: null };
}

// ---------- Artist side ----------

// Requests sent to the logged-in artist, newest first. Returns { requests, error }.
export async function getIncomingCommissionRequests() {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { requests: [], error: "You are not logged in." };

  const { data, error } = await supabase
    .from("my_commission_requests")
    .select(COLUMNS)
    .eq("artist_id", user.id)
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) {
    console.error("Could not load requests:", error.message);
    return { requests: [], error: "Could not load commission requests. Please try again later." };
  }
  return { requests: data, error: null };
}

// How many requests are waiting for the artist's answer (for the menu). Returns 0 on any problem.
export async function getPendingCommissionCount() {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return 0;

  const { count, error } = await supabase
    .from("commission_requests")
    .select("id", { count: "exact", head: true })
    .eq("artist_id", user.id)
    .eq("status", "pending");

  if (error) {
    console.error("Could not count requests:", error.message);
    return 0;
  }
  return count || 0;
}

// Accept or decline. The database also posts the update message in the buyer's Messages.
// Returns { conversationId, error }.
export async function respondToCommission(requestId, accept, note) {
  const { data, error } = await supabase.rpc("respond_to_commission", {
    p_request_id: requestId,
    p_accept: accept,
    p_note: note || null,
  });

  if (error) {
    console.error("Could not answer request:", error.message);
    return { conversationId: null, error: "Could not save your answer. The request may already have been answered or cancelled." };
  }
  window.dispatchEvent(new Event("commissions-changed")); // refresh the count in the menu
  return { conversationId: data, error: null };
}

// The artist cancels a commission they already accepted (not a completed one). The database also
// posts the update message in the buyer's Messages. Returns { conversationId, error }.
export async function cancelCommission(requestId, note) {
  const { data, error } = await supabase.rpc("cancel_commission", {
    p_request_id: requestId,
    p_note: note || null,
  });

  if (error) {
    console.error("Could not cancel commission:", error.message);
    return { conversationId: null, error: "Could not cancel this commission. It may already be completed or cancelled." };
  }
  window.dispatchEvent(new Event("commissions-changed"));
  return { conversationId: data, error: null };
}

// ---------- Both sides ----------

// Short-lived (5 minute) links to open private reference images. Returns { urls, error }.
export async function getReferenceImageUrls(paths) {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(paths, 300);

  if (error || !data) {
    console.error("Could not open reference images:", error ? error.message : "no links");
    return { urls: [], error: "Could not open the reference images. Please try again." };
  }
  return { urls: data.filter((item) => item.signedUrl).map((item) => item.signedUrl), error: null };
}

// ---------- Progress updates (database/commission_updates.sql) ----------

// One commission the logged-in person is part of (buyer or artist). Returns { request, error }.
export async function getCommissionRequest(requestId) {
  const { data, error } = await supabase
    .from("my_commission_requests")
    .select(COLUMNS)
    .eq("id", requestId)
    .maybeSingle();

  if (error) {
    console.error("Could not load commission:", error.message);
    return { request: null, error: "Could not load this commission. Please try again later." };
  }
  return { request: data, error: null };
}

// The timeline of a commission, oldest first. Returns { updates, error }.
export async function getCommissionUpdates(requestId) {
  const { data, error } = await supabase
    .from("commission_update_feed")
    .select("id, request_id, author_id, author_name, body, image_paths, status_after, created_at")
    .eq("request_id", requestId)
    .order("created_at", { ascending: true })
    .limit(200);

  if (error) {
    console.error("Could not load updates:", error.message);
    return { updates: [], error: "Could not load the updates. Please try again later." };
  }
  return { updates: data, error: null };
}

// Post an update: upload the pictures, then save the update (the database function checks who may
// post and which stage change is allowed). newStatus is "in_progress", "completed" or empty (artist only).
// Returns { error }.
export async function postCommissionUpdate({ requestId, body, files = [], newStatus = null }) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "You are not logged in." };

  const prepared = await prepareImagesForUpload(files);
  if (prepared.error) return { error: prepared.error };

  // Files live in: <author id>/<request id>/<random>.<ext>
  const uploadedPaths = [];
  for (const file of prepared.files) {
    const path = user.id + "/" + requestId + "/" + crypto.randomUUID() + "." + EXTENSIONS[file.type];
    const { error: uploadError } = await supabase.storage
      .from(UPDATE_BUCKET)
      .upload(path, file, { contentType: file.type, upsert: false });

    if (uploadError) {
      console.error("Update picture upload failed:", uploadError.message);
      if (uploadedPaths.length > 0) await supabase.storage.from(UPDATE_BUCKET).remove(uploadedPaths);
      return { error: getFriendlyStorageError(uploadError) };
    }
    uploadedPaths.push(path);
  }

  const { error } = await supabase.rpc("post_commission_update", {
    p_request_id: requestId,
    p_body: body,
    p_image_paths: uploadedPaths,
    p_new_status: newStatus || null,
  });

  if (error) {
    console.error("Could not post update:", error.message);
    if (uploadedPaths.length > 0) await supabase.storage.from(UPDATE_BUCKET).remove(uploadedPaths);
    return { error: "Could not post your update. Updates are only available after the artist accepts the commission." };
  }
  return { error: null };
}

// Short-lived (5 minute) links to open the private pictures of updates. Returns { urls, error }.
export async function getUpdateImageUrls(paths) {
  const { data, error } = await supabase.storage.from(UPDATE_BUCKET).createSignedUrls(paths, 300);

  if (error || !data) {
    console.error("Could not open update pictures:", error ? error.message : "no links");
    return { urls: [], error: "Could not open the pictures. Please try again." };
  }
  return { urls: data.filter((item) => item.signedUrl).map((item) => item.signedUrl), error: null };
}
