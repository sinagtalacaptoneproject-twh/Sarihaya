// ============================================================
// Supabase client initialization (single place for credentials)
// ============================================================
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm";

// 👉 INSERT YOUR CREDENTIALS HERE
// Find both in: Supabase Dashboard → Project Settings → API / API Keys
const SUPABASE_URL = "https://xxswgapxbbzmyqensiks.supabase.co"; //
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_A7e-2tj9wX0W4l_93fc_6A_0vQUtPYa";

// NEVER put the secret key (sb_secret_...) in any frontend file.

// The client persists the session in localStorage and refreshes tokens automatically.
export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
  },
});