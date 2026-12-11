// Artist stories: public reading, and an artist's own writing.
import { supabase } from "../supabase/supabaseClient.js";
import { prepareImageForUpload } from "../utils/imageProcessing.js";

export async function getPublicStories({ artistId, id, from = 0, size = 12 } = {}) {
  let query = supabase.from("public_stories").select("*").order("created_at", { ascending: false });
  if (artistId) query = query.eq("artist_id", artistId);
  query = id ? query.eq("id", id) : query.range(from, from + size - 1);
  const { data, error } = await query;
  return { stories: data || [], error: error ? "Couldn’t load stories. Please try again." : "" };
}

export async function getMyStories(artistId) {
  const { data, error } = await supabase.from("stories").select("*")
    .eq("artist_id", artistId).order("updated_at", { ascending: false });
  return { stories: data || [], error: error ? "Couldn’t load your stories. Please try again." : "" };
}

export async function saveStory(id, { title, body, status }) {
  const row = { title, body, status };
  const query = id
    ? supabase.from("stories").update({ ...row, updated_at: new Date().toISOString() }).eq("id", id)
    : supabase.from("stories").insert(row);
  const { data, error } = await query.select("id").single();
  return { id: data?.id, error: error ? "Couldn’t save your story. Your text is still here, so please try again." : "" };
}

export async function deleteStory(id) {
  const { error } = await supabase.from("stories").delete().eq("id", id);
  return { error: error ? "Couldn’t delete the story. Please try again." : "" };
}

const BUCKET = "artwork-images";

export async function getCover(artistId) {
  const { data } = await supabase.from("public_artist_covers").select("cover_url").eq("artist_id", artistId).maybeSingle();
  return data?.cover_url || "";
}

// Upload a new background photo, or remove the current one when file is null.
export async function saveCover(artistId, file) {
  const failed = { error: "Couldn’t save the background photo. Please try again." };
  const { data: old } = await supabase.from("artist_profiles").select("cover_path").eq("artist_id", artistId).maybeSingle();
  let path = null;
  let url = null;
  if (file) {
    const prepared = await prepareImageForUpload(file, { maxDimension: 1600 });
    if (prepared.error) return { error: prepared.error };
    const extension = prepared.file.type.split("/")[1].replace("jpeg", "jpg");
    path = artistId + "/cover-" + crypto.randomUUID() + "." + extension;
    const { error } = await supabase.storage.from(BUCKET).upload(path, prepared.file, { contentType: prepared.file.type });
    if (error) return failed;
    url = supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
  }
  const { error } = await supabase.from("artist_profiles")
    .upsert({ artist_id: artistId, cover_url: url, cover_path: path }, { onConflict: "artist_id" });
  if (error) {
    if (path) await supabase.storage.from(BUCKET).remove([path]);
    return failed;
  }
  if (old?.cover_path) await supabase.storage.from(BUCKET).remove([old.cover_path]);
  return { url, error: "" };
}
