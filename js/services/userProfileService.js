// ============================================================
// Personal profile details for every user (photo, about me, location, phone, interests).
// All of it is private to the user (Row Level Security in database/user_profiles.sql).
// ============================================================
import { supabase } from "../supabase/supabaseClient.js";
import { EXTENSIONS, getFriendlyStorageError } from "./artworkService.js";
import { prepareImageForUpload } from "../utils/imageProcessing.js";

const AVATAR_BUCKET = "user-avatars"; // created by database/user_profiles.sql

// The logged-in user's personal details, or null if nothing is saved yet.
// Returns { details, error }.
export async function getMyUserProfile() {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { details: null, error: "You are not logged in." };

  const { data, error } = await supabase
    .from("user_profiles")
    .select("bio, location, phone, interests, avatar_url, avatar_path")
    .eq("user_id", user.id)
    .maybeSingle();

  if (error) {
    console.error("Could not load profile details:", error.message);
    return { details: null, error: "Couldn’t load your profile details. Try again in a few minutes." };
  }
  return { details: data, error: null };
}

// Save the personal details. Uploads a new photo first if one was chosen, or removes the photo
// when removeAvatar is true. values = { bio, location, phone, interests, avatarFile, removeAvatar }.
// Returns { error }.
export async function saveMyUserProfile({ bio, location, phone, interests, avatarFile, removeAvatar }) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "You are not logged in." };

  // Remember the old photo so it can be deleted after a successful change
  const { details: existing } = await getMyUserProfile();

  const row = {
    user_id: user.id,
    bio: bio || null,
    location: location || null,
    phone: phone || null,
    interests: interests || null,
    updated_at: new Date().toISOString(),
  };

  // 1. Upload the new photo into the user's own folder
  let newPath = null;
  if (avatarFile) {
    // Check it is a real picture and re-save it small and clean (removes hidden camera data)
    const prepared = await prepareImageForUpload(avatarFile, { maxDimension: 800 });
    if (prepared.error) return { error: prepared.error };
    avatarFile = prepared.file;

    newPath = user.id + "/avatar-" + crypto.randomUUID() + "." + EXTENSIONS[avatarFile.type];

    const { error: uploadError } = await supabase.storage
      .from(AVATAR_BUCKET)
      .upload(newPath, avatarFile, { contentType: avatarFile.type, cacheControl: "31536000", upsert: false });

    if (uploadError) {
      console.error("Photo upload failed:", uploadError.message);
      return { error: getFriendlyStorageError(uploadError) };
    }
    row.avatar_path = newPath;
    row.avatar_url = supabase.storage.from(AVATAR_BUCKET).getPublicUrl(newPath).data.publicUrl;
  } else if (removeAvatar) {
    row.avatar_path = null;
    row.avatar_url = null;
  }

  // 2. Create or update the row (RLS makes sure it is the user's own row)
  const { error: saveError } = await supabase
    .from("user_profiles")
    .upsert(row, { onConflict: "user_id" });

  if (saveError) {
    console.error("Saving profile details failed:", saveError.message);
    if (newPath) await supabase.storage.from(AVATAR_BUCKET).remove([newPath]);
    return { error: "Couldn’t save your profile details. Try again." };
  }

  // 3. Delete the old photo if it was replaced or removed (if this fails, the profile is still saved)
  if ((newPath || removeAvatar) && existing && existing.avatar_path) {
    await supabase.storage.from(AVATAR_BUCKET).remove([existing.avatar_path]);
  }
  return { error: null };
}

// ---------- Saved delivery address (filled in at checkout next time) ----------
// Kept apart from the profile details above so that a problem here never breaks the profile page.
// Private to the user, like the rest of user_profiles.
const DELIVERY_COLUMNS = "delivery_name, delivery_phone, delivery_address_line, delivery_city, delivery_province, delivery_postal_code";

// The saved address, or null if there is none. Returns { address, error } where
// address = { recipientName, contactPhone, addressLine, city, province, postalCode }.
export async function getMyDeliveryAddress() {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { address: null, error: "You are not logged in." };

  const { data, error } = await supabase
    .from("user_profiles")
    .select(DELIVERY_COLUMNS)
    .eq("user_id", user.id)
    .maybeSingle();

  if (error) {
    console.error("Could not load saved address:", error.message);
    return { address: null, error: "Couldn’t load your saved address." };
  }
  if (!data || !data.delivery_address_line) return { address: null, error: null };

  return {
    address: {
      recipientName: data.delivery_name || "",
      contactPhone: data.delivery_phone || "",
      addressLine: data.delivery_address_line || "",
      city: data.delivery_city || "",
      province: data.delivery_province || "",
      postalCode: data.delivery_postal_code || "",
    },
    error: null,
  };
}

// Remember this address for the next order. Only the address columns are written, so the rest of the
// profile (photo, bio...) is not touched. Returns { error }.
export async function saveMyDeliveryAddress({ recipientName, contactPhone, addressLine, city, province, postalCode }) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "You are not logged in." };

  const { error } = await supabase.from("user_profiles").upsert(
    {
      user_id: user.id,
      delivery_name: recipientName,
      delivery_phone: contactPhone,
      delivery_address_line: addressLine,
      delivery_city: city,
      delivery_province: province,
      delivery_postal_code: postalCode,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id" }
  );

  if (error) {
    console.error("Could not save address:", error.message);
    return { error: "Couldn’t save your address for next time." };
  }
  return { error: null };
}

// Forget the saved address. Returns { error }.
export async function clearMyDeliveryAddress() {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "You are not logged in." };

  const { error } = await supabase
    .from("user_profiles")
    .update({
      delivery_name: null,
      delivery_phone: null,
      delivery_address_line: null,
      delivery_city: null,
      delivery_province: null,
      delivery_postal_code: null,
      updated_at: new Date().toISOString(),
    })
    .eq("user_id", user.id);

  if (error) {
    console.error("Could not remove saved address:", error.message);
    return { error: "Couldn’t remove your saved address. Try again." };
  }
  return { error: null };
}

// Save only the contact number (used by the artist's Manage Profile page). Returns { error }.
export async function saveMyContactPhone(phone) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "You are not logged in." };

  const { error } = await supabase.from("user_profiles").upsert(
    { user_id: user.id, phone: phone || null, updated_at: new Date().toISOString() },
    { onConflict: "user_id" }
  );

  if (error) {
    console.error("Could not save contact number:", error.message);
    return { error: "Couldn’t save your contact number. Try again." };
  }
  return { error: null };
}
