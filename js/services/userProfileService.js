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
    return { details: null, error: "Could not load your profile details. Please try again later." };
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
    return { error: "Could not save your profile details. Please try again." };
  }

  // 3. Delete the old photo if it was replaced or removed (if this fails, the profile is still saved)
  if ((newPath || removeAvatar) && existing && existing.avatar_path) {
    await supabase.storage.from(AVATAR_BUCKET).remove([existing.avatar_path]);
  }
  return { error: null };
}

// Save ONLY the contact phone number (used by the artist's Manage Profile page).
// The other private details (bio, location, interests, photo) are left exactly as they are.
// Returns { error }.
export async function saveMyContactPhone(phone) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "You are not logged in." };

  const { error } = await supabase
    .from("user_profiles")
    .upsert(
      { user_id: user.id, phone: phone || null, updated_at: new Date().toISOString() },
      { onConflict: "user_id" }
    );

  if (error) {
    console.error("Saving contact number failed:", error.message);
    return { error: "Could not save your contact number. Please try again." };
  }
  return { error: null };
}