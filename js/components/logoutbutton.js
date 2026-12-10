// ============================================================
// Reusable logout button. Add this to any authenticated page:
//   <button id="logout-button">Log Out</button>
//   <script type="module"> import { setupLogoutButton } from "../components/logoutButton.js"; setupLogoutButton(); </script>
// ============================================================
import { logoutUser } from "../auth/authService.js";
import { ROUTES } from "../config/constants.js";

export function setupLogoutButton(buttonId = "logout-button") {
  const button = document.getElementById(buttonId);
  if (!button) return;

  button.addEventListener("click", async () => {
    button.disabled = true;
    window.SarihayaSplash?.show("Logging you out…"); // no plain white screen while signing out
    const { error } = await logoutUser();

    if (error) {
      window.SarihayaSplash?.hide();
      alert("Logout failed: " + error);
      button.disabled = false;
      return;
    }
    window.SarihayaSplash?.rearm(); // Home shows the splash too
    window.location.replace(ROUTES.home); // Home can be browsed without logging in
  });
}