// ============================================================
// About page (PUBLIC)
// ============================================================
import { setupPublicPage } from "../components/pageSetup.js";
import { ROUTES } from "../config/constants.js";

async function init() {
  await setupPublicPage(ROUTES.about);
  document.getElementById("about-shop").href = ROUTES.shop;
}

init();
