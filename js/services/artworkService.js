// ============================================================
// Artwork database + image storage functions
// Lists are loaded a page at a time, filtered and sorted by the DATABASE, so the website stays fast
// with a large catalog. Only the columns a list needs are requested.
// ============================================================
import { supabase } from "../supabase/supabaseClient.js";
import { LOW_STOCK_THRESHOLD, USE_IMAGE_TRANSFORMS } from "../config/constants.js";
import { prepareImagesForUpload, makeThumbnail } from "../utils/imageProcessing.js";
import { friendlyDbError } from "../utils/errors.js";

export const BUCKET = "artwork-images"; // Storage bucket created by database/storage.sql
export const EXTENSIONS = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

// Picture file names are random and never change, so browsers may keep them for a year.
const IMAGE_CACHE_SECONDS = "31536000";

// Only what a card in a list needs (no long description or specifications).
const CARD_COLUMNS =
  "id, title, price, stock, category, image_path, thumb_path, alt_text, artist_id, artist_name, rating_avg, rating_count, sold_count, created_at";
// Everything the artwork page needs.
const DETAIL_COLUMNS = CARD_COLUMNS + ", description, tags, materials, dimensions, weight_grams";

// ---------- Pictures ----------

// The public web address of an image in the artwork bucket (built from its path: nothing else is trusted).
export function getArtworkImageUrl(path) {
  if (!path) return null;
  return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}

// The small preview of a picture for lists. item = { thumb_path, image_path } (or an image row with path).
// Older pictures without a preview use the full picture (or a resized copy when transforms are enabled).
export function getArtworkThumbUrl(item) {
  if (!item) return null;
  if (item.thumb_path) return getArtworkImageUrl(item.thumb_path);

  const fullPath = item.image_path || item.path;
  if (!fullPath) return null;
  if (USE_IMAGE_TRANSFORMS) {
    return supabase.storage.from(BUCKET).getPublicUrl(fullPath, { transform: { width: 480, quality: 75 } }).data.publicUrl;
  }
  return getArtworkImageUrl(fullPath);
}

// ---------- Search text helper ----------

// Makes user text safe to use inside a "contains" search (% and _ are special in LIKE).
export function escapeLike(text) {
  return String(text).trim().slice(0, 60).replace(/[\\%_]/g, (character) => "\\" + character);
}

// True when a request was cancelled on purpose (the person typed again).
function wasAborted(error) {
  return Boolean(error) && (error.name === "AbortError" || /abort/i.test(error.message || ""));
}

// ---------- Buyer side (reads the safe public views) ----------

// One page of published artworks. Filtering and sorting happen in the database.
// options: { artistId, search, category, minPrice, maxPrice, commissionOnly, inStockOnly,
//            sort ("newest" | "top-rated" | "best-selling" | "price-low" | "price-high"),
//            from (how many to skip), limit (page size), signal (to cancel an old request) }
// Returns { artworks, hasMore, error, aborted }.
export async function getPublishedArtworks(options = {}) {
  const { artistId, search, category, categories, minPrice, maxPrice, commissionOnly, inStockOnly, sort = "newest", from = 0, limit = 12, signal } = options;

  let query = supabase.from("public_artworks").select(CARD_COLUMNS);

  if (artistId) query = query.eq("artist_id", artistId);
  if (Array.isArray(categories) && categories.length > 0) query = query.in("category", categories);
  else if (category) query = query.eq("category", category);
  if (typeof minPrice === "number") query = query.gte("price", minPrice);
  if (typeof maxPrice === "number") query = query.lte("price", maxPrice);
  if (commissionOnly) query = query.eq("artist_open_for_commission", true);
  if (inStockOnly) query = query.gt("stock", 0);
  if (search && search.trim()) query = query.ilike("search_text", "%" + escapeLike(search.toLowerCase()) + "%");

  if (sort === "price-low") query = query.order("price", { ascending: true });
  else if (sort === "price-high") query = query.order("price", { ascending: false });
  else if (sort === "top-rated") query = query.order("rating_avg", { ascending: false }).order("rating_count", { ascending: false }).order("created_at", { ascending: false });
  else if (sort === "best-selling") query = query.order("sold_count", { ascending: false }).order("created_at", { ascending: false });
  else query = query.order("created_at", { ascending: false });
  query = query.order("id", { ascending: true }); // keeps pages in a stable order

  // Ask for one extra row to know if there is another page (no slow counting of the whole table)
  query = query.range(from, from + limit);
  if (signal) query = query.abortSignal(signal);

  const { data, error } = await query;
  if (error) {
    if (wasAborted(error)) return { artworks: [], hasMore: false, error: null, aborted: true };
    console.error("Could not load artworks:", error.message);
    return { artworks: [], hasMore: false, error: "Couldn’t load artworks. Try again in a few minutes." };
  }
  return { artworks: data.slice(0, limit), hasMore: data.length > limit, error: null };
}

// How many published artworks each list of categories holds, for the Discover filter.
// groups: [{ value, categories: [...] }]. options (optional): { artistId, inStockOnly } to count one artist's work only.
// Returns { counts: { [value]: number }, total }.
export async function getCategoryCounts(groups, { artistId, inStockOnly } = {}) {
  const scoped = (query) => {
    if (artistId) query = query.eq("artist_id", artistId);
    if (inStockOnly) query = query.gt("stock", 0);
    return query;
  };
  const counts = {};
  const requests = groups.map(async (group) => {
    const { count, error } = await scoped(
      supabase.from("public_artworks").select("id", { count: "exact", head: true }).in("category", group.categories)
    );
    counts[group.value] = error ? 0 : count || 0;
  });
  const totalRequest = scoped(supabase.from("public_artworks").select("id", { count: "exact", head: true }));
  const [{ count: total }] = await Promise.all([totalRequest, ...requests]);
  return { counts, total: total || 0 };
}

// Two headline numbers for the Home page banner: artists with published work, and artworks in stock.
// Uses head-only counts (no rows downloaded). Returns { artists, artworks } or null if either count fails.
export async function getMarketplaceStats() {
  const [artistResult, artworkResult] = await Promise.all([
    supabase.from("public_artist_profiles").select("id", { count: "exact", head: true }).gt("artwork_count", 0),
    supabase.from("public_artworks").select("id", { count: "exact", head: true }).gt("stock", 0),
  ]);
  if (artistResult.error || artworkResult.error) {
    console.error("Could not load marketplace totals:", (artistResult.error || artworkResult.error).message);
    return null;
  }
  return { artists: artistResult.count || 0, artworks: artworkResult.count || 0 };
}

// One published artwork by id. Returns { artwork, error } (artwork is null if not found).
export async function getPublishedArtworkById(id) {
  const { data, error } = await supabase
    .from("public_artworks")
    .select(DETAIL_COLUMNS)
    .eq("id", id)
    .maybeSingle();

  if (error) {
    console.error("Could not load artwork:", error.message);
    return { artwork: null, error: "Couldn’t load this artwork. Try again in a few minutes." };
  }
  return { artwork: data, error: null };
}

// All images of a published artwork, cover first. Returns { images, error }.
export async function getArtworkGallery(artworkId) {
  const { data, error } = await supabase
    .from("public_artwork_images")
    .select("id, path, thumb_path, alt_text, position")
    .eq("artwork_id", artworkId)
    .order("position", { ascending: true });

  if (error) {
    console.error("Could not load gallery:", error.message);
    return { images: [], error: "Couldn’t load the pictures. Try again in a few minutes." };
  }
  return { images: data, error: null };
}

// One page of artists who have at least one published artwork (reads the "public_artist_profiles" view).
// options: { search, commissionOnly, sort ("name" | "popular"), from, limit, signal }
// Returns { artists, hasMore, error, aborted }.
export async function getArtists(options = {}) {
  const { search, commissionOnly, sort = "name", from = 0, limit = 12, signal } = options;

  let query = supabase
    .from("public_artist_profiles")
    .select("id, full_name, tagline, specialty, location, avatar_url, artwork_count, rating_avg, review_count, sold_count, open_for_commission, shipping_fee")
    .gt("artwork_count", 0);

  if (commissionOnly) query = query.eq("open_for_commission", true);
  if (search && search.trim()) query = query.ilike("full_name", "%" + escapeLike(search) + "%");

  if (sort === "popular") query = query.order("sold_count", { ascending: false }).order("rating_avg", { ascending: false });
  else query = query.order("full_name", { ascending: true });
  query = query.order("id", { ascending: true }).range(from, from + limit);
  if (signal) query = query.abortSignal(signal);

  const { data, error } = await query;
  if (error) {
    if (wasAborted(error)) return { artists: [], hasMore: false, error: null, aborted: true };
    console.error("Could not load artists:", error.message);
    return { artists: [], hasMore: false, error: "Couldn’t load artists. Try again in a few minutes." };
  }
  return { artists: data.slice(0, limit), hasMore: data.length > limit, error: null };
}

// ---------- Artist side (reads/writes the artworks table; RLS limits it to the artist's own rows) ----------

// One page of the logged-in artist's own artworks (drafts included). options: { from, limit }.
// Returns { artworks, hasMore, error }.
export async function getMyArtworks({ from = 0, limit = 12 } = {}) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { artworks: [], hasMore: false, error: "You are not logged in." };

  const { data, error } = await supabase
    .from("artworks")
    .select("id, title, price, stock, status, category, image_path, thumb_path, alt_text, created_at")
    .eq("artist_id", user.id)
    .order("created_at", { ascending: false })
    .order("id", { ascending: true })
    .range(from, from + limit);

  if (error) {
    console.error("Could not load your artworks:", error.message);
    return { artworks: [], hasMore: false, error: "Couldn’t load your artworks. Try again in a few minutes." };
  }
  return { artworks: data.slice(0, limit), hasMore: data.length > limit, error: null };
}

// Notes an administrator left when unpublishing or removing this artist's artworks, newest first.
// Returns an empty list if there are none (or database/admin_tools.sql has not been run again).
export async function getMyModerationNotes() {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return [];

  const { data, error } = await supabase
    .from("artwork_moderation")
    .select("artwork_id, artwork_title, action, reason, created_at")
    .eq("artist_id", user.id)
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Could not load admin notes:", error.message);
    return [];
  }
  return data;
}

// Totals for the artist dashboard, counted by the database (no need to download every artwork).
// Returns { total, published, error }.
export async function getMyArtworkTotals() {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { total: 0, published: 0, error: "You are not logged in." };

  const base = () => supabase.from("artworks").select("id", { count: "exact", head: true }).eq("artist_id", user.id);
  const [all, published] = await Promise.all([base(), base().eq("status", "published")]);

  if (all.error || published.error) {
    console.error("Could not count artworks:", (all.error || published.error).message);
    return { total: 0, published: 0, error: "Couldn’t load your totals. Try again in a few minutes." };
  }
  return { total: all.count || 0, published: published.count || 0, error: null };
}

// One of the artist's own artworks, for the edit page. Returns { artwork, error } (null if not found).
export async function getMyArtworkById(id) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { artwork: null, error: "You are not logged in." };

  const { data, error } = await supabase
    .from("artworks")
    .select("id, title, description, price, stock, category, tags, materials, dimensions, weight_grams, status, image_path")
    .eq("id", id)
    .eq("artist_id", user.id)
    .maybeSingle();

  if (error) {
    console.error("Could not load artwork:", error.message);
    return { artwork: null, error: "Couldn’t load this artwork. Try again in a few minutes." };
  }
  return { artwork: data, error: null };
}

// The images of one of the artist's own artworks, cover first. Returns { images, error }.
export async function getMyArtworkImages(artworkId) {
  const { data, error } = await supabase
    .from("artwork_images")
    .select("id, artwork_id, path, thumb_path, alt_text, position")
    .eq("artwork_id", artworkId)
    .order("position", { ascending: true })
    .order("created_at", { ascending: true });

  if (error) {
    console.error("Could not load images:", error.message);
    return { images: [], error: "Couldn’t load the pictures. Try again in a few minutes." };
  }
  return { images: data, error: null };
}

// The artist's PUBLISHED artworks that are low or out of stock, lowest stock first (at most 50).
// Used for the stock alerts. Returns { artworks, error }.
export async function getLowStockArtworks() {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { artworks: [], error: "You are not logged in." };

  const { data, error } = await supabase
    .from("artworks")
    .select("id, title, stock")
    .eq("artist_id", user.id)
    .eq("status", "published")
    .lte("stock", LOW_STOCK_THRESHOLD)
    .order("stock", { ascending: true })
    .limit(50);

  if (error) {
    console.error("Could not load stock alerts:", error.message);
    return { artworks: [], error: "Couldn’t load stock alerts." };
  }
  return { artworks: data, error: null };
}

// Check, upload and register images for an artwork. Each item is { file, altText }.
// For every picture two files are saved: the full picture and a small preview for fast lists.
// onProgress (optional) is called as onProgress(doneCount, totalCount) after each picture.
// Returns { error }. On failure everything this call added (image rows AND files) is removed again,
// so an artwork that already had pictures never ends up with rows that point to deleted files.
// startPosition is where the first new image goes in the gallery (0 = cover).
async function uploadGalleryImages(userId, artworkId, items, startPosition, onProgress) {
  // 1. Check every file and re-save it as a clean WebP/JPEG (removes hidden camera data)
  const prepared = await prepareImagesForUpload(items.map((item) => item.file));
  if (prepared.error) return { error: prepared.error };

  const uploadedPaths = [];
  const registeredIds = [];

  // Undo this call's work: the image rows first, then the files they pointed to.
  async function rollback() {
    if (registeredIds.length > 0) await supabase.from("artwork_images").delete().in("id", registeredIds);
    if (uploadedPaths.length > 0) await supabase.storage.from(BUCKET).remove(uploadedPaths);
  }

  for (let index = 0; index < prepared.files.length; index += 1) {
    const file = prepared.files[index];

    // 2. A small preview of the same picture
    const thumb = await makeThumbnail(file);
    if (thumb.error) {
      await rollback();
      return { error: thumb.error };
    }

    // Random names inside the artist's own folder: <artist id>/<random id>.<ext> and ...-t.<ext>
    const imageId = crypto.randomUUID();
    const path = userId + "/" + imageId + "." + EXTENSIONS[file.type];
    const thumbPath = userId + "/" + imageId + "-t." + EXTENSIONS[thumb.file.type];

    for (const [filePath, upload] of [[path, file], [thumbPath, thumb.file]]) {
      const { error: uploadError } = await supabase.storage
        .from(BUCKET)
        .upload(filePath, upload, { contentType: upload.type, cacheControl: IMAGE_CACHE_SECONDS, upsert: false });

      if (uploadError) {
        console.error("Image upload failed:", uploadError.message);
        await rollback();
        return { error: getFriendlyStorageError(uploadError) };
      }
      uploadedPaths.push(filePath);
    }

    // 3. Register the image (the database checks both files exist in this artist's folder)
    const { data: row, error: rowError } = await supabase
      .from("artwork_images")
      .insert({
        artwork_id: artworkId,
        path,
        thumb_path: thumbPath,
        alt_text: items[index].altText,
        position: startPosition + index,
      })
      .select("id")
      .single();

    if (rowError || !row) {
      console.error("Saving image failed:", rowError ? rowError.message : "no row");
      await rollback();
      return { error: friendlyDbError(rowError, "Couldn’t save the image. Try again.") };
    }
    registeredIds.push(row.id);
    if (onProgress) onProgress(index + 1, prepared.files.length);
  }
  return { error: null };
}

// Create an artwork with its images.
// artwork = { title, description, price, stock, category, tags, materials, dimensions, weightGrams,
//             status, images: [{ file, altText }] }.   The first image is the cover.
// onProgress (optional): called as onProgress(donePictures, totalPictures) while pictures upload.
// The artwork is saved as a draft first, images are added, and only then is it published.
// Returns { error }.
export async function createArtwork(artwork, onProgress) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "You are not logged in." };

  // 1. Save the artwork as a draft
  const { data: created, error: insertError } = await supabase
    .from("artworks")
    .insert({
      artist_id: user.id,
      title: artwork.title,
      description: artwork.description || null,
      price: Number(artwork.price),
      stock: Number(artwork.stock),
      category: artwork.category,
      tags: artwork.tags,
      materials: artwork.materials || null,
      dimensions: artwork.dimensions || null,
      weight_grams: artwork.weightGrams ? Number(artwork.weightGrams) : null,
      status: "draft",
    })
    .select("id")
    .single();

  if (insertError || !created) {
    console.error("Saving artwork failed:", insertError ? insertError.message : "no row");
    return { error: friendlyDbError(insertError, "Couldn’t save the artwork. Only approved artist accounts can add artworks.") };
  }

  // 2. Upload and register the images
  const upload = await uploadGalleryImages(user.id, created.id, artwork.images, 0, onProgress);
  if (upload.error) {
    await supabase.from("artworks").delete().eq("id", created.id); // do not leave an empty draft behind
    return { error: upload.error };
  }

  // 3. Publish if the artist asked for it
  if (artwork.status === "published") {
    const { error: publishError } = await supabase.from("artworks").update({ status: "published" }).eq("id", created.id);
    if (publishError) {
      console.error("Publishing failed:", publishError.message);
      return { error: "Your artwork was saved as a draft, but could not be published: " + friendlyDbError(publishError, "please try again from My Artworks.") };
    }
  }
  return { error: null };
}

// Add more images to an existing artwork. items = [{ file, altText }]. Returns { error }.
export async function addArtworkImages(artworkId, items, existingCount, onProgress) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "You are not logged in." };

  return uploadGalleryImages(user.id, artworkId, items, existingCount, onProgress);
}

// Change the description of an image (for screen readers). Returns { error }.
export async function updateImageAlt(imageId, altText) {
  const { data, error } = await supabase
    .from("artwork_images")
    .update({ alt_text: altText })
    .eq("id", imageId)
    .select("id");

  if (error || !data || data.length === 0) {
    console.error("Could not update image description:", error ? error.message : "no row updated");
    return { error: "Couldn’t save an image description. Try again." };
  }
  return { error: null };
}

// Make one image the cover: it moves to the front and the others keep their order. Returns { error }.
export async function setCoverImage(images, coverId) {
  const ordered = [images.find((image) => image.id === coverId), ...images.filter((image) => image.id !== coverId)];

  for (let position = 0; position < ordered.length; position += 1) {
    if (!ordered[position]) return { error: "That image could not be found." };
    const { error } = await supabase.from("artwork_images").update({ position }).eq("id", ordered[position].id);
    if (error) {
      console.error("Could not reorder images:", error.message);
      return { error: "Couldn’t change the cover image. Try again." };
    }
  }
  return { error: null };
}

// Remove one image and its preview (a published artwork must keep at least one). Returns { error }.
export async function removeArtworkImage(image) {
  const { data, error } = await supabase.from("artwork_images").delete().eq("id", image.id).select("id");

  if (error || !data || data.length === 0) {
    console.error("Could not remove image:", error ? error.message : "no row deleted");
    return { error: friendlyDbError(error, "Couldn’t remove the image. Try again.") };
  }
  // The artwork is already updated, so a failure while deleting the files is harmless
  await supabase.storage.from(BUCKET).remove([image.path, image.thumb_path].filter(Boolean));
  return { error: null };
}

// Edit an artwork's details. RLS only allows the artist's own artworks.
// values = { title, description, price, stock, category, tags, materials, dimensions, weightGrams, status }
// Returns { error }.
export async function updateArtwork(id, values) {
  const { data, error } = await supabase
    .from("artworks")
    .update({
      title: values.title,
      description: values.description || null,
      price: Number(values.price),
      stock: Number(values.stock),
      category: values.category,
      tags: values.tags,
      materials: values.materials || null,
      dimensions: values.dimensions || null,
      weight_grams: values.weightGrams ? Number(values.weightGrams) : null,
      status: values.status,
    })
    .eq("id", id)
    .select("id");

  if (error || !data || data.length === 0) {
    console.error("Could not update artwork:", error ? error.message : "no row updated");
    return { error: friendlyDbError(error, "Couldn’t save your changes. Try again.") };
  }
  return { error: null };
}

// Switch an artwork between "draft" (hidden from buyers) and "published". Returns { error }.
export async function updateArtworkStatus(id, status) {
  const { data, error } = await supabase
    .from("artworks")
    .update({ status })
    .eq("id", id)
    .select("id");

  if (error || !data || data.length === 0) {
    console.error("Could not update status:", error ? error.message : "no row updated");
    return { error: friendlyDbError(error, "Couldn’t update the artwork. Try again.") };
  }
  return { error: null };
}

// Delete an artwork and all of its images. Artworks that have been ordered cannot be deleted
// (they are part of someone's order history): unpublish them instead. Returns { error }.
export async function deleteArtwork(artwork) {
  const { images } = await getMyArtworkImages(artwork.id);

  const { data, error } = await supabase
    .from("artworks")
    .delete()
    .eq("id", artwork.id)
    .select("id");

  if (error && error.code === "23503") {
    return { error: "This artwork has been ordered, so it cannot be deleted. Unpublish it instead." };
  }
  if (error || !data || data.length === 0) {
    console.error("Could not delete artwork:", error ? error.message : "no row deleted");
    return { error: "Couldn’t delete the artwork. Try again." };
  }

  // Remove the image files too (if this fails, the artwork is still deleted)
  const paths = images.flatMap((image) => [image.path, image.thumb_path]).filter(Boolean);
  if (paths.length > 0) await supabase.storage.from(BUCKET).remove(paths);
  return { error: null };
}

// Convert storage error messages into friendly text.
export function getFriendlyStorageError(error) {
  const message = (error.message || "").toLowerCase();

  if (message.includes("maximum allowed size") || message.includes("too large")) {
    return "The file is too large. Use a file of 5 MB or less.";
  }
  if (message.includes("mime type")) {
    return "That file type is not allowed.";
  }
  if (message.includes("row-level security") || message.includes("not authorized") || message.includes("unauthorized")) {
    return "Your account is not allowed to upload this file.";
  }
  if (message.includes("bucket not found")) {
    return "File storage is not set up yet. Run the storage SQL files in Supabase.";
  }
  if (message.includes("failed to fetch") || message.includes("network")) {
    return "Network error. Check your internet connection.";
  }
  return "Couldn’t upload the file. Try again.";
}
