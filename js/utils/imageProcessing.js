// ============================================================
// Safe image handling before anything is uploaded.
//
// What it does for every image:
//   1. Checks the file's real type from its first bytes ("magic bytes"), not just its name or the type
//      the browser reports. A renamed file is rejected.
//   2. Decodes it as a real picture (rejects broken files and oversized "image bombs").
//   3. Redraws it on a canvas and saves it again as WebP (or JPEG). This REMOVES hidden camera data
//      such as the GPS location, and keeps pictures a sensible size.
//   4. The file name is never reused: uploads get random names (done by the services).
//
// This runs in the browser, so it is a first line of defence. The database and storage rules
// (allowed file types, size limit, folders, row security) are the real enforcement.
// ============================================================

const MAX_DIMENSION = 2000;          // longest side after resizing, in pixels
const MIN_DIMENSION = 200;           // smaller images are rejected
const MAX_INPUT_PIXELS = 40000000;   // refuse huge images (about 6000 x 6000)
const MAX_OUTPUT_BYTES = 5 * 1024 * 1024;

// Reads the first bytes of a file and returns "image/jpeg", "image/png", "image/webp",
// "application/pdf", or null when it is none of those.
export async function detectFileType(file) {
  const bytes = new Uint8Array(await file.slice(0, 16).arrayBuffer());

  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";

  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (png.every((value, index) => bytes[index] === value)) return "image/png";

  // WebP: "RIFF" + 4 size bytes + "WEBP"
  const text = (start, end) => String.fromCharCode(...bytes.slice(start, end));
  if (text(0, 4) === "RIFF" && text(8, 12) === "WEBP") return "image/webp";

  if (text(0, 5) === "%PDF-") return "application/pdf";

  return null;
}

// Checks that the file really is what it says it is. Returns "" when fine, otherwise a message.
export async function verifyFileSignature(file) {
  const detected = await detectFileType(file);
  if (!detected || detected !== file.type) {
    return '"' + file.name + '" is not a genuine file of the type it claims to be. Please choose a real JPG, PNG, WebP or PDF.';
  }
  return "";
}

// Canvas to file. Returns null when the browser cannot make that type.
function canvasToBlob(canvas, type, quality) {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

// Checks, resizes and re-saves an image. Returns { file, error }: file is a clean WebP/JPEG File.
export async function prepareImageForUpload(file, { maxDimension = MAX_DIMENSION, quality = 0.85 } = {}) {
  const detected = await detectFileType(file);
  if (!detected || !detected.startsWith("image/") || detected !== file.type) {
    return { file: null, error: '"' + file.name + '" is not a genuine JPG, PNG or WebP image.' };
  }

  let bitmap;
  try {
    bitmap = await createImageBitmap(file); // fails for damaged or fake images
  } catch (error) {
    return { file: null, error: '"' + file.name + '" could not be read as a picture.' };
  }

  try {
    const { width, height } = bitmap;
    if (width * height > MAX_INPUT_PIXELS) {
      return { file: null, error: '"' + file.name + '" is too large in size (pixels). Please use a smaller picture.' };
    }
    if (Math.min(width, height) < MIN_DIMENSION) {
      return { file: null, error: '"' + file.name + '" is too small. Pictures must be at least ' + MIN_DIMENSION + " pixels wide and tall." };
    }

    const scale = Math.min(1, maxDimension / Math.max(width, height));
    const targetWidth = Math.round(width * scale);
    const targetHeight = Math.round(height * scale);

    const canvas = document.createElement("canvas");
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    canvas.getContext("2d").drawImage(bitmap, 0, 0, targetWidth, targetHeight);

    // Prefer WebP (small, keeps transparency). Older browsers fall back to JPEG on a white background.
    let blob = await canvasToBlob(canvas, "image/webp", quality);
    if (!blob || blob.type !== "image/webp") {
      const flat = document.createElement("canvas");
      flat.width = targetWidth;
      flat.height = targetHeight;
      const context = flat.getContext("2d");
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, targetWidth, targetHeight);
      context.drawImage(bitmap, 0, 0, targetWidth, targetHeight);
      blob = await canvasToBlob(flat, "image/jpeg", Math.min(0.9, quality + 0.03));
    }

    if (!blob) return { file: null, error: '"' + file.name + '" could not be prepared for upload.' };
    if (blob.size > MAX_OUTPUT_BYTES) return { file: null, error: '"' + file.name + '" is still too large after resizing. Please use a smaller picture.' };

    const extension = blob.type === "image/webp" ? "webp" : "jpg";
    return { file: new File([blob], "image." + extension, { type: blob.type }), error: null };
  } finally {
    if (bitmap.close) bitmap.close();
  }
}

// Prepares several images. Stops at the first problem. Returns { files, error }.
export async function prepareImagesForUpload(files, options) {
  const prepared = [];
  for (const file of files) {
    const result = await prepareImageForUpload(file, options);
    if (result.error) return { files: [], error: result.error };
    prepared.push(result.file);
  }
  return { files: prepared, error: null };
}

// A small preview (about 480 pixels) of a picture that was already prepared. Used on lists so pages
// load fast. Returns { file, error }.
export function makeThumbnail(preparedFile, maxDimension = 480) {
  return prepareImageForUpload(preparedFile, { maxDimension, quality: 0.78 });
}
