// ============================================================
// Admin-only data and actions: dashboard totals, Manage Users, Manage Artworks, Manage Reviews.
// Row Level Security lets only admins read every row; for anyone else these counts would be wrong,
// which is why every admin page checks the role first (see authGuard.js).
// ============================================================
import { supabase } from "../supabase/supabaseClient.js";
import { friendlyDbError } from "../utils/errors.js";
import { escapeLike } from "./artworkService.js";
import { detectFileType, prepareImageForUpload } from "../utils/imageProcessing.js";

async function countRows(table, filter) {
    let query = supabase.from(table).select("*", { count: "exact", head: true });
    if (filter) query = query.eq(filter.column, filter.value);
    const { count, error } = await query;
    if (error) {
        console.error("Could not count " + table + ":", error.message);
        return null;
    }
    return count || 0;
}

// Returns { users, artists, artworks, error }. A number that could not load is null.
export async function getPlatformTotals() {
    const [users, artists, artworks] = await Promise.all([
        countRows("profiles"),
        countRows("profiles", { column: "role", value: "artist" }),
        countRows("artworks"),
    ]);
    const failed = users === null || artists === null || artworks === null;
    return {
        users,
        artists,
        artworks,
        error: failed ? "Some totals could not be loaded." : null,
    };
}

// ---------- Helpers ----------
const ARTWORK_BUCKET = "artwork-images";

// ---------- Lists for the admin tables ----------
// The admin pages group everything by user, so they need every matching row (not one page at a time).
// Supabase returns a limited number of rows per request, so this keeps asking until there are no more.
async function fetchAll(table, columns, filter) {
    const rows = [];
    for (;;) {
        let query = supabase
            .from(table)
            .select(columns)
            .order("created_at", { ascending: false })
            .order("id", { ascending: true })
            .range(rows.length, rows.length + 999);
        if (filter) query = query.eq(filter.column, filter.value);

        const { data, error } = await query;
        if (error) {
            console.error("Could not load " + table + ":", error.message);
            return { rows: [], error: "Couldn’t load " + table + ". Try again in a few minutes." };
        }
        if (data.length === 0) return { rows, error: null };
        rows.push(...data);
    }
}

// Every account. "*" includes "suspended" once database/admin_tools.sql has been run.
export function getAllUsers() {
    return fetchAll("profiles", "*");
}

// A short list of accounts matching a search (email or name). Returns { users, error }.
export async function getUsers({ search = "", limit = 25 } = {}) {
    const text = search.trim().replace(/[%,()]/g, "");
    let query = supabase.from("profiles").select("*").limit(limit);
    if (text) query = query.or("email.ilike.%" + text + "%,full_name.ilike.%" + text + "%");
    const { data, error } = await query;
    if (error) {
        console.error("Could not search users:", error.message);
        return { users: [], error: "Couldn’t search accounts. Try again in a few minutes." };
    }
    return { users: data || [], error: null };
}

// Just enough of every artwork / review to count them per user.
export function getArtworkIndex() {
    return fetchAll("artworks", "artist_id, status, created_at");
}

export function getReviewIndex() {
    return fetchAll("reviews", "buyer_id, artist_id, rating, created_at");
}

// One artist's artworks, drafts included.
export function getArtworksByArtist(artistId) {
    return fetchAll(
        "artworks",
        "id, title, status, category, price, stock, created_at, artist_id, image_path, thumb_path, alt_text",
        { column: "artist_id", value: artistId }
    );
}

// Why an artist's artworks were unpublished or removed (newest first).
export function getModerationNotes(artistId) {
    return fetchAll("artwork_moderation", "artwork_id, artwork_title, action, reason, created_at",
        { column: "artist_id", value: artistId });
}

// The reviews one user wrote (column "buyer_id") or received (column "artist_id").
export function getReviewsByUser(column, userId) {
    return fetchAll(
        "reviews",
        "id, rating, title, body, artist_reply, created_at, " +
        "artwork:artwork_id(title), buyer:buyer_id(full_name, email), artist:artist_id(full_name, email)",
        { column, value: userId }
    );
}

// ---------- Manage Users ----------

// Suspend (true) or reactivate (false) an account. Returns { error }.
export async function setUserSuspended(userId, suspend) {
    const { error } = await supabase.rpc("admin_set_user_suspended", { target_id: userId, suspend });
    if (error) {
        console.error("Suspend failed:", error.message);
        return { error: friendlyDbError(error, "Couldn’t change this account. Has database/admin_tools.sql been run?") };
    }
    return { error: null };
}

// ---------- Super admin: admin accounts ----------
const ADMIN_ACCOUNT_COLUMNS = "id, email, full_name, role, suspended, suspended_at, must_change_password, created_at";

// Creates an admin through the create-admin-account Edge Function (it needs the service key, so it cannot run in the browser).
// payload: { email, full_name, notes }. Returns { data: { user_id, email, temp_password }, error }.
export async function createAdminAccount(payload) {
    const { data, error } = await supabase.functions.invoke("create-admin-account", { body: payload });
    if (error) {
        console.error("Create admin failed:", error.message);
        let message = "";
        try { message = (await error.context.json()).error; } catch (parseError) { /* not a JSON reply */ }
        return { data: null, error: message || "Couldn’t create the admin account. Is the create-admin-account function deployed?" };
    }
    if (!data || !data.user_id) return { data: null, error: "Couldn’t create the admin account. Try again." };
    return { data, error: null };
}

// Every super admin and admin account. Returns { admins, error }.
export async function listAdminAccounts() {
    const { data, error } = await supabase
        .from("profiles")
        .select(ADMIN_ACCOUNT_COLUMNS)
        .in("role", ["super_admin", "admin"])
        .order("role", { ascending: false }) // enum order: super_admin first
        .order("created_at", { ascending: true })
        .limit(200);
    if (error) {
        console.error("Could not load admin accounts:", error.message);
        return { admins: [], error: "Couldn’t load admin accounts. Has database/super_admin.sql been run?" };
    }
    return { admins: data, error: null };
}

// Customer -> admin ("admin") or admin -> customer ("buyer"). Super admins are never changed. Returns { error }.
export async function updateAdminRole(userId, newRole) {
    const { error } = await supabase.rpc("super_admin_update_admin_role", { target_user_id: userId, new_role: newRole });
    if (error) {
        console.error("Role change failed:", error.message);
        return { error: friendlyDbError(error, "Couldn’t change this role. Has database/super_admin.sql been run?") };
    }
    return { error: null };
}

// Suspend (true) or reactivate (false) an admin account. Returns { error }.
export async function toggleAdminSuspension(userId, suspend) {
    const { error } = await supabase.rpc("admin_set_user_suspended", { target_id: userId, suspend });
    if (error) {
        console.error("Suspend failed:", error.message);
        return { error: friendlyDbError(error, "Couldn’t change this account. Has database/super_admin.sql been run?") };
    }
    return { error: null };
}

// ---------- Manage Artworks ----------

// Unpublish: the artwork disappears from the shop and its artist cannot publish it again. Returns { error }.
export async function hideArtwork(artworkId, reason) {
    const { error } = await supabase.rpc("admin_hide_artwork", { artwork_id: artworkId, reason_text: reason });
    if (error) {
        console.error("Hide failed:", error.message);
        return { error: friendlyDbError(error, "Couldn’t unpublish this artwork. Has database/admin_tools.sql been run again?") };
    }
    return { error: null };
}

// Give a hidden artwork back to its artist as a draft. Returns { error }.
export async function restoreArtwork(artworkId) {
    const { error } = await supabase.rpc("admin_restore_artwork", { artwork_id: artworkId });
    if (error) {
        console.error("Restore failed:", error.message);
        return { error: friendlyDbError(error, "Couldn’t restore this artwork.") };
    }
    return { error: null };
}

// Remove an artwork and its picture files. Artworks that were ordered cannot be removed
// (they are part of someone's order history): unpublish them instead. Returns { error }.
export async function removeArtwork(artworkId, reason) {
    const { data: images } = await supabase
        .from("artwork_images")
        .select("path, thumb_path")
        .eq("artwork_id", artworkId);

    const { error } = await supabase.rpc("admin_remove_artwork", { artwork_id: artworkId, reason_text: reason });

    if (error && error.code === "23503") {
        return { error: "This artwork has been ordered, so it cannot be removed. Unpublish it instead." };
    }
    if (error) {
        console.error("Could not remove artwork:", error.message);
        return { error: friendlyDbError(error, "Couldn’t remove the artwork. Has database/admin_tools.sql been run again?") };
    }

    // Remove the picture files too (if this fails, the artwork is still removed)
    const paths = (images || []).flatMap((image) => [image.path, image.thumb_path]).filter(Boolean);
    if (paths.length > 0) await supabase.storage.from(ARTWORK_BUCKET).remove(paths);
    return { error: null };
}

// ---------- Manage Reviews ----------

// Remove a review that breaks the rules. Returns { error }.
export async function removeReview(reviewId) {
    const { data, error } = await supabase.from("reviews").delete().eq("id", reviewId).select("id");
    if (error || !data || data.length === 0) {
        console.error("Could not remove review:", error ? error.message : "no row deleted");
        return { error: "Couldn’t remove this review. Try again." };
    }
    return { error: null };
}

// Super admin only: make a customer an admin (role "admin"), or turn an admin back into a customer
// (role "buyer"). Returns { error }.
export async function setUserRole(userId, role) {
    const { error } = await supabase.rpc("super_admin_set_user_role", { target_id: userId, new_role: role });
    if (error) {
        console.error("Role change failed:", error.message);
        return { error: friendlyDbError(error, "Couldn’t change this role. Has database/super_admin.sql been run?") };
    }
    return { error: null };
}

// ---------- Homepage curation pickers ----------
// Both return { items, error }. Pass { ids } to load saved selections instead of searching.
async function searchView(view, columns, nameColumn, query, ids, extra) {
    if (ids && ids.length === 0) return { items: [], error: null };
    let request = supabase.from(view).select(columns);
    if (extra) request = extra(request);
    request = ids
        ? request.in("id", ids)
        : request.ilike(nameColumn, "%" + escapeLike(query) + "%").order(nameColumn).limit(10);
    const { data, error } = await request;
    if (error) {
        console.error("Search failed:", error.message);
        return { items: [], error: "Couldn’t search right now. Try again." };
    }
    return { items: data, error: null };
}

export function searchPublishedArtworks(query, { ids } = {}) {
    return searchView("public_artworks", "id, title, artist_name", "title", query, ids);
}

export function searchActiveArtists(query, { ids } = {}) {
    return searchView("public_artist_profiles", "id, full_name", "full_name", query, ids,
        (request) => request.gt("artwork_count", 0));
}

// ---------- Users (imported by Manage Admins) ----------
export async function getUsers({ search = "", limit = 25 } = {}) {
    const term = search.trim().replace(/[\\%_]/g, "\\$&");
    const { data, error } = await supabase.from("profiles").select("*")
        .ilike("email", "%" + term + "%").limit(limit);
    if (error) return { users: [], error: "Couldn’t search accounts. Try again." };
    return { users: data, error: null };
}

// ---------- System settings ----------
export async function getSystemSettings() {
    const { data, error } = await supabase.from("system_settings").select("*").eq("id", 1).maybeSingle();
    if (error || !data) {
        if (error) console.error("Could not load settings:", error.message);
        return { settings: null, error: "Couldn’t load settings. Has database/super_admin.sql been run?" };
    }
    return { settings: data, error: null };
}

// jsonb does not keep key order, so compare with sorted keys.
const stable = (value) => JSON.stringify(value, (key, item) =>
    item && typeof item === "object" && !Array.isArray(item)
        ? Object.fromEntries(Object.entries(item).sort())
        : item);

// Saves only what changed, then writes the audit log. Returns { settings, error, unchanged }.
export async function updateSystemSettings(updates, actionType = "update_system_settings") {
    const current = await getSystemSettings();
    if (current.error) return { settings: null, error: current.error };

    const changed = Object.keys(updates).filter((key) => stable(updates[key]) !== stable(current.settings[key]));
    if (changed.length === 0) return { settings: current.settings, error: null, unchanged: true };
    const pick = (source) => Object.fromEntries(changed.map((key) => [key, source[key]]));

    const { data, error } = await supabase.from("system_settings")
        .update(pick(updates)).eq("id", 1).select("*").single();
    if (error) {
        console.error("Could not save settings:", error.message);
        return { settings: null, error: friendlyDbError(error, "Couldn’t save the settings.") };
    }

    const { data: { user } } = await supabase.auth.getUser();
    const { error: logError } = await supabase.from("admin_audit_logs").insert({
        actor_id: user?.id,
        action_type: actionType,
        target_table: "system_settings",
        target_id: "1",
        details: { changed, before: pick(current.settings), after: pick(data) },
    });
    if (logError) {
        console.error("Audit log failed:", logError.message);
        return { settings: data, error: "Saved, but the audit log entry could not be written." };
    }
    return { settings: data, error: null };
}

// ---------- System assets (banners, logos, favicon) ----------
async function isIcon(file) {
    const bytes = new Uint8Array(await file.slice(0, 4).arrayBuffer());
    return bytes[0] === 0 && bytes[1] === 0 && bytes[2] === 1 && bytes[3] === 0;
}

// Returns a problem message, or null when the file is fine.
export async function validateSystemAsset(file, folder) {
    if (file.size > 5 * 1024 * 1024) return "Choose a file under 5 MB.";
    if (folder === "favicon" && await isIcon(file)) return null;
    const type = await detectFileType(file);
    if (!type || !type.startsWith("image/") || type !== file.type) return "Choose a real JPEG, PNG or WebP image.";
    return null;
}

// Returns { url, error }. Favicons keep their original size; other images are resized and cleaned.
export async function uploadSystemAsset(file, folder) {
    const problem = await validateSystemAsset(file, folder);
    if (problem) return { url: null, error: problem };

    let upload = file;
    let type = file.type;
    if (folder === "favicon") {
        if (await isIcon(file)) type = "image/x-icon";
    } else {
        const prepared = await prepareImageForUpload(file);
        if (prepared.error) return { url: null, error: prepared.error };
        upload = prepared.file;
        type = upload.type;
    }
    const extension = { "image/x-icon": "ico", "image/png": "png", "image/webp": "webp" }[type] || "jpg";
    const path = folder + "/" + crypto.randomUUID() + "." + extension;
    const bucket = supabase.storage.from("system-assets");
    const { error } = await bucket.upload(path, upload, { contentType: type });
    if (error) {
        console.error("Upload failed:", error.message);
        return { url: null, error: "Couldn’t upload the image." };
    }
    return { url: bucket.getPublicUrl(path).data.publicUrl, error: null };
}

// ---------- Platform taxonomies and global timers (SA04) ----------
async function logTaxonomyChange(actionType, row) {
    const { data: { user } } = await supabase.auth.getUser();
    const { error } = await supabase.from("admin_audit_logs").insert({
        actor_id: user?.id,
        action_type: actionType,
        target_table: "system_taxonomies",
        target_id: row.id,
        details: { type: row.type, label: row.label, is_active: row.is_active },
    });
    if (error) console.error("Audit log failed:", error.message);
    return error ? "Saved, but the audit log entry could not be written." : null;
}

export async function getTaxonomies(type) {
    const { data, error } = await supabase.from("system_taxonomies")
        .select("id, type, label, is_active").eq("type", type).order("label");
    if (error) {
        console.error("Could not load labels:", error.message);
        return { items: [], error: "Couldn’t load labels. Has database/super_admin.sql been run?" };
    }
    return { items: data, error: null };
}

export async function addTaxonomy(type, label) {
    const { data, error } = await supabase.from("system_taxonomies")
        .insert({ type, label: label.trim() }).select("*").single();
    if (error) {
        if (error.code === "23505") return { error: "That label already exists. If it is archived, restore it." };
        console.error("Could not add label:", error.message);
        return { error: friendlyDbError(error, "Couldn’t add the label.") };
    }
    return { error: await logTaxonomyChange("add_taxonomy", data) };
}

export async function toggleTaxonomyActive(id, isActive) {
    const { data, error } = await supabase.from("system_taxonomies")
        .update({ is_active: isActive }).eq("id", id).select("*").single();
    if (error) {
        console.error("Could not change label:", error.message);
        return { error: friendlyDbError(error, "Couldn’t change the label.") };
    }
    return { error: await logTaxonomyChange(isActive ? "restore_taxonomy" : "archive_taxonomy", data) };
}

export function updateSystemTimers({ low_stock_threshold, unpaid_order_expiry_hours, commission_quote_expiry_days }) {
    return updateSystemSettings(
        { low_stock_threshold, unpaid_order_expiry_hours, commission_quote_expiry_days },
        "update_system_timers"
    );
}

// ---------- Audit logs and refund overrides (SA05) ----------
// dateFrom / dateTo are "YYYY-MM-DD" in the viewer's time zone, both inclusive. Returns { logs, total, error }.
export async function getAuditLogs({ actionType, actorId, dateFrom, dateTo, page = 1, pageSize = 12 } = {}) {
    let query = supabase.from("admin_audit_logs")
        .select("id, actor_id, action_type, target_table, target_id, details, created_at, actor:actor_id(full_name, email)",
            { count: "exact" })
        .order("created_at", { ascending: false })
        .order("id")
        .range((page - 1) * pageSize, page * pageSize - 1);
    if (actionType) query = query.eq("action_type", actionType);
    if (actorId) query = query.eq("actor_id", actorId);
    if (dateFrom) query = query.gte("created_at", new Date(dateFrom + "T00:00:00").toISOString());
    if (dateTo) {
        const end = new Date(dateTo + "T00:00:00");
        end.setDate(end.getDate() + 1);
        query = query.lt("created_at", end.toISOString());
    }
    const { data, count, error } = await query;
    if (error) {
        console.error("Could not load audit logs:", error.message);
        return { logs: [], total: 0, error: "Couldn’t load audit logs." };
    }
    return { logs: data, total: count || 0, error: null };
}

// Orders whose payment_status is "refund_due" (oldest first). Returns { orders, error }.
export async function getEscalatedDisputes() {
    const { data, error } = await supabase.from("orders")
        .select("id, order_number, status, payment_method, total, cancel_reason, placed_at, " +
            "buyer:buyer_id(full_name, email), artist:artist_id(full_name, email)")
        .eq("payment_status", "refund_due")
        .order("placed_at");
    if (error) {
        console.error("Could not load refunds:", error.message);
        return { orders: [], error: "Couldn’t load refunds. Have the SQL files been run?" };
    }
    return { orders: data, error: null };
}

// The database function checks the role, sets "refunded" and writes the audit log itself.
export async function overrideOrderRefund(orderId, reason) {
    const { error } = await supabase.rpc("super_admin_override_refund", { target_order_id: orderId, reason_text: reason });
    if (error) {
        console.error("Refund override failed:", error.message);
        return { error: friendlyDbError(error, "Couldn’t override this refund.") };
    }
    return { error: null };
}