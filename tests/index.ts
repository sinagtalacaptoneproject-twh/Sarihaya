// ============================================================
// Edge Function: create-admin-account (super admin only)
// Creates a Supabase Auth user with a one-time temporary password, makes it an admin that must change
// that password at first sign-in, and writes an audit record.
// Deploy:  supabase functions deploy create-admin-account
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase. The service key never reaches the browser.
// ============================================================
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

// A valid super admin JWT is required, so any origin may call this (the browser sends a preflight first).
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

// ----- Temporary password: 16 characters, crypto-random, at least one of each kind -----
const LOWER = "abcdefghijkmnopqrstuvwxyz";   // no l
const UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ";    // no I, O
const DIGITS = "23456789";                   // no 0, 1
const SYMBOLS = "!@#$%^&*-_+=?";

// Unbiased random integer in [0, max): values that would skew the result are thrown away.
function randomInt(max: number): number {
  const limit = 256 - (256 % max);
  const byte = new Uint8Array(1);
  while (true) {
    crypto.getRandomValues(byte);
    if (byte[0] < limit) return byte[0] % max;
  }
}

function pick(chars: string): string {
  return chars[randomInt(chars.length)];
}

function generateTempPassword(length = 16): string {
  const all = LOWER + UPPER + DIGITS + SYMBOLS;
  const chars = [pick(LOWER), pick(UPPER), pick(DIGITS), pick(SYMBOLS)];
  while (chars.length < length) chars.push(pick(all));
  for (let i = chars.length - 1; i > 0; i--) { // Fisher-Yates shuffle
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const supabaseAdmin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );

  // 1. Verify the caller's JWT, then confirm they are an active super admin
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "You are not signed in." }, 401);

  const { data: authData, error: authError } = await supabaseAdmin.auth.getUser(token);
  const caller = authData?.user;
  if (authError || !caller) return json({ error: "Your session is not valid. Please sign in again." }, 401);

  const { data: callerProfile } = await supabaseAdmin
    .from("profiles").select("role, suspended").eq("id", caller.id).maybeSingle();
  if (!callerProfile || callerProfile.role !== "super_admin" || callerProfile.suspended !== false) {
    return json({ error: "Only an active super admin can create admin accounts." }, 403);
  }

  // 2. Validate the input
  let body: { email?: unknown; full_name?: unknown; notes?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid request." }, 400);
  }
  const email = String(body.email ?? "").trim().toLowerCase();
  const fullName = String(body.full_name ?? "").trim();
  const notes = String(body.notes ?? "").trim();

  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return json({ error: "Enter a valid email address." }, 400);
  }
  if (fullName.length < 2 || fullName.length > 100) {
    return json({ error: "Full name must be 2 to 100 characters." }, 400);
  }
  if (notes.length > 500) return json({ error: "Notes must be 500 characters or fewer." }, 400);

  // 3. Create the auth user (the handle_new_user trigger adds a 'buyer' profile)
  const tempPassword = generateTempPassword(16);
  const { data: created, error: createError } = await supabaseAdmin.auth.admin.createUser({
    email,
    password: tempPassword,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  });

  if (createError || !created?.user) {
    const exists = createError?.code === "email_exists" || /already|registered/i.test(createError?.message ?? "");
    if (!exists) console.error("createUser failed:", createError?.message);
    return json(
      {
        error: exists
          ? "An account with this email already exists. To make an existing customer an admin, use “Promote an existing customer”."
          : "Couldn’t create the account. Try again.",
      },
      exists ? 409 : 500,
    );
  }
  const newUserId = created.user.id;

  // Undo the new user if a later step fails, so no half-made admin is left behind
  const rollback = async (message: string) => {
    await supabaseAdmin.auth.admin.deleteUser(newUserId);
    return json({ error: message }, 500);
  };

  // 4. Make them an admin who must change the temporary password
  const { data: updated, error: profileError } = await supabaseAdmin
    .from("profiles")
    .update({ role: "admin", must_change_password: true, full_name: fullName })
    .eq("id", newUserId)
    .select("id")
    .maybeSingle();
  if (profileError || !updated) {
    console.error("Profile update failed:", profileError?.message ?? "no row");
    return await rollback("Couldn’t set up the admin profile. Nothing was created. Try again.");
  }

  // 5. Audit record (the temporary password is never logged)
  const { error: auditError } = await supabaseAdmin.from("admin_audit_logs").insert({
    actor_id: caller.id,
    action_type: "create_admin",
    target_table: "profiles",
    target_id: newUserId,
    details: { email, full_name: fullName, notes: notes || null },
  });
  if (auditError) {
    console.error("Audit insert failed:", auditError.message);
    return await rollback("Couldn’t write the audit record. Nothing was created. Try again.");
  }

  // 6. Hand the credentials back once
  return json({ user_id: newUserId, email, temp_password: tempPassword }, 200);
});