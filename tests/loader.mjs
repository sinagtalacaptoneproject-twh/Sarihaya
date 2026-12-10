// Lets the tests run without internet: the Supabase library is replaced by a recording fake.
export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith("https://cdn.jsdelivr.net/npm/@supabase/supabase-js")) {
    return { url: new URL("./stub-supabase.mjs", import.meta.url).href, shortCircuit: true };
  }
  return nextResolve(specifier, context);
}
