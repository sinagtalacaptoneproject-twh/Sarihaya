// ============================================================
// Seller applications (identity verification) for buyers who want to sell.
// Proof documents go to a PRIVATE bucket: only the applicant and admins can open them.
// ============================================================
import { supabase } from "../supabase/supabaseClient.js";
import { getFriendlyStorageError } from "./artworkService.js";
import { verifyFileSignature } from "../utils/imageProcessing.js";

const DOCUMENT_BUCKET = "seller-documents"; // created by database/seller_applications.sql
const DOCUMENT_EXTENSIONS = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

// ---------- Applicant side ----------

// The logged-in buyer's most recent application (null if none). Returns { application, error }.
export async function getMyLatestApplication() {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { application: null, error: "You are not logged in." };

  const { data, error } = await supabase
    .from("seller_applications")
    .select("id, status, review_note, open_for_commission, created_at, reviewed_at")
    .eq("applicant_id", user.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    console.error("Could not load application:", error.message);
    return { application: null, error: "Could not load your application. Please try again later." };
  }
  return { application: data, error: null };
}

// Upload the proof document, then save the application. If saving fails, the file is removed.
// values = { legalName, contactNumber, address, disabilityType, pwdIdNumber, openForCommission, about, file,
//            artCategory, yearsActive, portfolioUrl, sampleFiles }
// Returns { error }.
export async function submitApplication(values) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "You are not logged in." };

  // The proof is kept exactly as given (it is evidence), but it must be a genuine image or PDF
  const signatureProblem = await verifyFileSignature(values.file);
  if (signatureProblem) return { error: signatureProblem };

  // 1. Upload the proof into the applicant's own folder in the PRIVATE bucket
  const path = user.id + "/" + crypto.randomUUID() + "." + DOCUMENT_EXTENSIONS[values.file.type];

  const { error: uploadError } = await supabase.storage
    .from(DOCUMENT_BUCKET)
    .upload(path, values.file, { contentType: values.file.type, upsert: false });

  if (uploadError) {
    console.error("Document upload failed:", uploadError.message);
    return { error: getFriendlyStorageError(uploadError) };
  }

  // 1b. Upload the sample works into the same private folder
  const uploadedPaths = [path];
  const samplePaths = [];
  for (const sample of values.sampleFiles) {
    const sampleProblem = await verifyFileSignature(sample);
    const samplePath = user.id + "/" + crypto.randomUUID() + "." + DOCUMENT_EXTENSIONS[sample.type];
    let sampleError = null;
    if (!sampleProblem) {
      ({ error: sampleError } = await supabase.storage
        .from(DOCUMENT_BUCKET)
        .upload(samplePath, sample, { contentType: sample.type, upsert: false }));
    }
    if (sampleProblem || sampleError) {
      if (sampleError) console.error("Sample upload failed:", sampleError.message);
      await supabase.storage.from(DOCUMENT_BUCKET).remove(uploadedPaths);
      return { error: sampleProblem || getFriendlyStorageError(sampleError) };
    }
    uploadedPaths.push(samplePath);
    samplePaths.push(samplePath);
  }

  // 2. Save the application (status is always "pending": the database sets it)
  const { error: insertError } = await supabase.from("seller_applications").insert({
    applicant_id: user.id,
    full_name: values.legalName,
    contact_number: values.contactNumber,
    address: values.address,
    disability_type: values.disabilityType,
    pwd_id_number: values.pwdIdNumber || null,
    open_for_commission: values.openForCommission,
    about: values.about,
    document_path: path,
    art_category: values.artCategory,
    years_active: values.yearsActive === "" ? null : Number(values.yearsActive),
    portfolio_url: values.portfolioUrl || null,
    sample_paths: samplePaths,
    is_adult: true,
    consent_given: true,
  });

  if (insertError) {
    console.error("Saving application failed:", insertError.message);
    await supabase.storage.from(DOCUMENT_BUCKET).remove(uploadedPaths);
    if (insertError.code === "23505") {
      return { error: "You already have an application waiting for review." };
    }
    return { error: "Could not submit your application. Only buyer accounts can apply to become a seller." };
  }

  return { error: null };
}

// ---------- Admin side ----------

// One page of applications, newest first, with the applicant's email. options: { from, limit }.
// Returns { applications, hasMore, error }.
export async function getApplications({ from = 0, limit = 10 } = {}) {
  const { data, error } = await supabase
    .from("seller_applications")
    .select(
      "id, full_name, contact_number, address, disability_type, pwd_id_number, open_for_commission, " +
      "art_category, years_active, portfolio_url, sample_paths, " +
      "about, document_path, status, review_note, created_at, reviewed_at, profiles:applicant_id(email)"
    )
    .order("created_at", { ascending: false })
    .order("id", { ascending: true })
    .range(from, from + limit);

  if (error) {
    console.error("Could not load applications:", error.message);
    return { applications: [], hasMore: false, error: "Could not load applications. Please try again later." };
  }
  return { applications: data.slice(0, limit), hasMore: data.length > limit, error: null };
}

// Number of applications waiting for review (for the admin dashboard). Returns { count, error }.
export async function getPendingApplicationCount() {
  const { count, error } = await supabase
    .from("seller_applications")
    .select("id", { count: "exact", head: true })
    .eq("status", "pending");

  if (error) {
    console.error("Could not count applications:", error.message);
    return { count: 0, error: "Could not load the number of pending applications." };
  }
  return { count: count || 0, error: null };
}

// A temporary (2 minute) link to open a private proof document. Returns { url, error }.
export async function getDocumentUrl(path) {
  const { data, error } = await supabase.storage.from(DOCUMENT_BUCKET).createSignedUrl(path, 120);

  if (error || !data) {
    console.error("Could not open document:", error ? error.message : "no link");
    return { url: null, error: "Could not open the document. Please try again." };
  }
  return { url: data.signedUrl, error: null };
}

// Approve: the applicant becomes an artist. Returns { error }.
export async function approveApplication(applicationId) {
  const { error } = await supabase.rpc("approve_seller_application", { application_id: applicationId });

  if (error) {
    console.error("Approve failed:", error.message);
    return { error: "Could not approve this application. It may already have been reviewed." };
  }
  return { error: null };
}

// Reject with a reason that is shown to the applicant. Returns { error }.
export async function rejectApplication(applicationId, note) {
  const { error } = await supabase.rpc("reject_seller_application", { application_id: applicationId, note });

  if (error) {
    console.error("Reject failed:", error.message);
    return { error: "Could not reject this application. It may already have been reviewed." };
  }
  return { error: null };
}
