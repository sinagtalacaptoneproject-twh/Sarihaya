// ============================================================
// Terms, Privacy and Cookie policies (PUBLIC): anyone can read them, logged in or not.
// Links such as legal/policies.html#privacy jump straight to one policy.
// ============================================================
import { setupPublicPage } from "../components/pageSetup.js";

await setupPublicPage(undefined, { artistsMayView: true });

// The page is hidden until setup finishes, so scroll to the policy named in the address afterwards.
if (window.location.hash) {
  const target = document.getElementById(decodeURIComponent(window.location.hash.slice(1)));
  if (target) target.scrollIntoView();
}
