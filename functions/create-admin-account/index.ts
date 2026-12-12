// @ts-nocheck
// ============================================================
// Edge Function: create-admin-account (Phase 3, SA01: Admin Provisioning)
// Only an active super admin may call it. It creates a confirmed auth user with a one-time
// temporary password, makes that user an admin who must change the password at first login,
// writes an immutable audit record, and returns the credentials ONCE.
//
// Deploy:  supabase functions deploy create-admin-account
// (SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided to Edge Functions automatically.)
// The service role key stays on the server: it must never be put in browser code.
// ============================================================
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const supabaseAdmin = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { autoRefreshToken: false, persistSession: false } },
);

function json(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

// ---------- Temporary password ----------
// 16 characters from crypto.getRandomValues. Ambiguous characters (0/O, 1/l/I) are left out so it can be
// read out or typed by hand. Rejection sampling avoids modulo bias; one character of each kind is guaranteed.
const UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const LOWER = "abcdefghijkmnopqrstuvwxyz";
const DIGITS = "23456789";
const SYMBOLS = "!@#$%^&*-_=+?";
const ALL = UPPER + LOWER + DIGITS + SYMBOLS;

function randomIndex(max: number): number {
  const limit = Math.floor(0x100000000 / max) * max; // largest multiple of max that fits in 32 bits
  const buffer = new Uint32Array(1);
  do {
    crypto.getRandomValues(buffer);
  } while (buffer[0] >= limit);
  return buffer[0] % max;
}

function generateTempPassword(length = 16): string {
  const chars = [UPPER, LOWER, DIGITS, SYMBOLS].map((set) => set[randomIndex(set.length)]);
  while (chars.length < length) chars.push(ALL[randomIndex(ALL.length)]);
  for (let i = chars.length - 1; i > 0; i--) { // Fisher-Yates shuffle, so the guaranteed characters are not always first
    const j = randomIndex(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

// ---------- Handler ----------
Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS_HEADERS });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  // 1. Who is calling? Verify the Bearer JWT with Supabase Auth.
  const authHeader = req.headers.get("Authorization") ?? "";
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) return json({ error: "You must be signed in." }, 401);

  const { data: authData, error: authError } = await supabaseAdmin.auth.getUser(match[1]);
  if (authError || !authData?.user) return json({ error: "Your session is not valid. Sign in again." }, 401);
  const callerId = authData.user.id;

  // 2. Only an active super admin may create admins (checked in the database, never trusted from the browser).
  const { data: caller, error: callerError } = await supabaseAdmin
    .from("profiles")
    .select("role, suspended")
    .eq("id", callerId)
    .maybeSingle();
  if (callerError) {
    console.error("Caller lookup failed:", callerError.message);
    return json({ error: "Couldn’t verify your permissions. Try again." }, 500);
  }
  if (!caller || caller.role !== "super_admin" || caller.suspended !== false) {
    return json({ error: "Only an active super admin can create admin accounts." }, 403);
  }

  // 3. Validate the input.
  let body: { email?: unknown; full_name?: unknown; notes?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ error: "The request body must be JSON." }, 400);
  }
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const fullName = typeof body.full_name === "string" ? body.full_name.trim() : "";
  const notes = typeof body.notes === "string" ? body.notes.trim() : "";

  if (!EMAIL_PATTERN.test(email) || email.length > 254) return json({ error: "Enter a valid email address." }, 400);
  if (fullName.length < 2 || fullName.length > 100) return json({ error: "Enter the full name (2 to 100 characters)." }, 400);
  if (notes.length > 500) return json({ error: "Notes must be 500 characters or fewer." }, 400);

  // 4. Create the auth user. The new-user trigger adds a profile row as a 'buyer'; step 5 promotes it.
  const tempPassword = generateTempPassword(16);
  const { data: created, error: createError } = await supabaseAdmin.auth.admin.createUser({
    email,
    password: tempPassword,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  });
  if (createError || !created?.user) {
    const message = createError?.message ?? "";
    if (/already|registered|exists/i.test(message)) {
      return json({ error: "An account with that email already exists. Use “Promote an existing customer” instead." }, 409);
    }
    console.error("createUser failed:", message);
    return json({ error: "Couldn’t create the account. Try again." }, 500);
  }
  const newUserId = created.user.id;

  // If anything after this fails, remove the new auth user (its profile goes with it) so no half-made admin is left behind.
  const rollback = async () => {
    const { error } = await supabaseAdmin.auth.admin.deleteUser(newUserId);
    if (error) console.error("Rollback failed for " + newUserId + ":", error.message);
  };

  // 5. Make the profile an admin who must set a new password at first login.
  const { error: profileError } = await supabaseAdmin
    .from("profiles")
    .upsert(
      { id: newUserId, email, full_name: fullName, role: "admin", suspended: false, must_change_password: true },
      { onConflict: "id" },
    );
  if (profileError) {
    console.error("Profile upsert failed:", profileError.message);
    await rollback();
    return json({ error: "Couldn’t set up the admin profile. Nothing was created. Try again." }, 500);
  }

  // 6. Immutable audit record (the table blocks update/delete). The password is never logged.
  const { error: auditError } = await supabaseAdmin.from("admin_audit_logs").insert({
    actor_id: callerId,
    action_type: "create_admin",
    target_table: "profiles",
    target_id: newUserId,
    details: { email, full_name: fullName, notes: notes || null },
  });
  if (auditError) {
    console.error("Audit insert failed:", auditError.message);
    await rollback();
    return json({ error: "Couldn’t write the audit record. Nothing was created. Try again." }, 500);
  }

  // 7. Hand the credentials back once. Nothing here stores or logs the temporary password.
  return json({ user_id: newUserId, email, temp_password: tempPassword }, 200);
});