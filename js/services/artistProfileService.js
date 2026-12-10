// ============================================================
// Artist public profile (portfolio) functions
// Artists edit their own row in "artist_profiles".
// Buyers read the safe "public_artist_profiles" view (no email or private data).
// ============================================================
import { supabase } from "../supabase/supabaseClient.js";
import { BUCKET, EXTENSIONS, getFriendlyStorageError } from "./artworkService.js";
import { prepareImageForUpload } from "../utils/imageProcessing.js";

// The logged-in artist's own public profile row, or null if they have not filled it in yet.
// Returns { profile, error }.
export async function getMyArtistProfile() {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { profile: null, error: "You are not logged in." };

  const { data, error } = await supabase
    .from("artist_profiles")
    .select("bio, location, specialty, website_url, avatar_url, avatar_path, open_for_commission, shipping_fee, tagline, journey, inspirations, achievements, years_active, facebook_url, instagram_url, commission_note, commission_starting_price, commission_turnaround_days")
    .eq("artist_id", user.id)
    .maybeSingle();

  if (error) {
    console.error("Could not load artist profile:", error.message);
    return { profile: null, error: "Could not load your profile. Please try again later." };
  }
  return { profile: data, error: null };
}

// Turn "open for commissions" on or off without touching the rest of the profile
// (used by the switch on the dashboard). Creates the profile row if the artist has none yet.
// Returns { error }.
export async function setOpenForCommission(open) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "You are not logged in." };

  const { error } = await supabase
    .from("artist_profiles")
    .upsert(
      { artist_id: user.id, open_for_commission: Boolean(open), updated_at: new Date().toISOString() },
      { onConflict: "artist_id" }
    );

  if (error) {
    console.error("Could not change commission availability:", error.message);
    return { error: "Could not save this change. Please try again." };
  }
  return { error: null };
}

// Save the artist's public profile. Uploads a new photo first if one was chosen.
// Returns { error }.
export async function saveMyArtistProfile({
  bio, location, specialty, websiteUrl, openForCommission, shippingFee, avatarFile,
  tagline, journey, inspirations, achievements, yearsActive, facebookUrl, instagramUrl,
  commissionNote, commissionStartingPrice, commissionTurnaroundDays,
}) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "You are not logged in." };

  // Remember the old photo so it can be removed after a successful replacement
  const { profile: existing } = await getMyArtistProfile();

  const row = {
    artist_id: user.id,
    bio: bio || null,
    location: location || null,
    specialty: specialty || null,
    website_url: websiteUrl || null,
    open_for_commission: Boolean(openForCommission),
    shipping_fee: shippingFee === "" || shippingFee === undefined ? 0 : Number(shippingFee),
    tagline: tagline || null,
    journey: journey || null,
    inspirations: inspirations || null,
    achievements: achievements || null,
    years_active: yearsActive === "" || yearsActive === undefined ? null : Number(yearsActive),
    facebook_url: facebookUrl || null,
    instagram_url: instagramUrl || null,
    commission_note: commissionNote || null,
    commission_starting_price: commissionStartingPrice === "" || commissionStartingPrice === undefined ? null : Number(commissionStartingPrice),
    commission_turnaround_days: commissionTurnaroundDays === "" || commissionTurnaroundDays === undefined ? null : Number(commissionTurnaroundDays),
    updated_at: new Date().toISOString(),
  };

  // 1. Upload the new profile photo (into the artist's own folder)
  let newPath = null;
  if (avatarFile) {
    // Check it is a real picture and re-save it small and clean (removes hidden camera data)
    const prepared = await prepareImageForUpload(avatarFile, { maxDimension: 800 });
    if (prepared.error) return { error: prepared.error };
    avatarFile = prepared.file;

    newPath = user.id + "/avatar-" + crypto.randomUUID() + "." + EXTENSIONS[avatarFile.type];

    const { error: uploadError } = await supabase.storage
      .from(BUCKET)
      .upload(newPath, avatarFile, { contentType: avatarFile.type, cacheControl: "31536000", upsert: false });

    if (uploadError) {
      console.error("Photo upload failed:", uploadError.message);
      return { error: getFriendlyStorageError(uploadError) };
    }
    row.avatar_path = newPath;
    row.avatar_url = supabase.storage.from(BUCKET).getPublicUrl(newPath).data.publicUrl;
  }

  // 2. Create or update the profile row (RLS makes sure it is the artist's own row)
  const { error: saveError } = await supabase
    .from("artist_profiles")
    .upsert(row, { onConflict: "artist_id" });

  if (saveError) {
    console.error("Saving artist profile failed:", saveError.message);
    if (newPath) await supabase.storage.from(BUCKET).remove([newPath]);
    return { error: "Could not save your profile. Only artist accounts can have a public profile." };
  }

  // 3. Remove the old photo (if this fails the profile is still saved)
  if (newPath && existing && existing.avatar_path) {
    await supabase.storage.from(BUCKET).remove([existing.avatar_path]);
  }
  return { error: null };
}

// What buyers see: name, bio, location, specialty, website, photo and published-artwork count.
// Returns { artist, error } (artist is null if not found).
export async function getPublicArtistProfile(id) {
  const { data, error } = await supabase
    .from("public_artist_profiles")
    .select(
      "id, full_name, tagline, bio, journey, inspirations, achievements, years_active, location, specialty, " +
      "website_url, facebook_url, instagram_url, avatar_url, open_for_commission, commission_note, " +
      "commission_starting_price, commission_turnaround_days, shipping_fee, member_since, " +
      "artwork_count, available_count, sold_count, review_count, rating_avg"
    )
    .eq("id", id)
    .maybeSingle();

  if (error) {
    console.error("Could not load artist:", error.message);
    return { artist: null, error: "Could not load this artist. Please try again later." };
  }
  return { artist: data, error: null };
}
