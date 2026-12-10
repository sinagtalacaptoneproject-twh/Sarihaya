// ============================================================
// The floating "Help" button on the Home page. It opens the help chatbot in a small window.
// The chat code (chatbot.js) and the rules are only loaded the first time the button is used,
// so the Home page itself does not get slower.
// ============================================================
const SVG_NS = "http://www.w3.org/2000/svg";

function icon(pathData, size) {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  const path = document.createElementNS(SVG_NS, "path");
  path.setAttribute("d", pathData);
  path.setAttribute("fill", "none");
  path.setAttribute("stroke", "currentColor");
  path.setAttribute("stroke-width", "2.2");
  path.setAttribute("stroke-linecap", "round");
  path.setAttribute("stroke-linejoin", "round");
  svg.appendChild(path);
  return svg;
}

const CHAT_ICON = "M4 4.5h16a1 1 0 0 1 1 1V16a1 1 0 0 1-1 1H10l-4.5 3.5V17H4a1 1 0 0 1-1-1V5.5a1 1 0 0 1 1-1z";
const CLOSE_ICON = "M6 6l12 12M18 6L6 18";

// profile: the logged in user, or null for a visitor.
export function mountChatLauncher(profile) {
  if (document.getElementById("cb-launcher")) return; // already there

  const launcher = document.createElement("button");
  launcher.type = "button";
  launcher.id = "cb-launcher";
  launcher.className = "cb-launcher";
  launcher.setAttribute("aria-haspopup", "dialog");
  launcher.setAttribute("aria-expanded", "false");
  launcher.setAttribute("aria-controls", "cb-panel");
  const launcherText = document.createElement("span");
  launcherText.textContent = "Help";
  launcher.append(icon(CHAT_ICON, 24), launcherText);

  const panel = document.createElement("section");
  panel.id = "cb-panel";
  panel.className = "cb-panel";
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-labelledby", "cb-panel-title");
  panel.tabIndex = -1;
  panel.hidden = true;

  const head = document.createElement("div");
  head.className = "cb-panel-head";
  const title = document.createElement("h2");
  title.id = "cb-panel-title";
  title.textContent = "Help assistant";
  const close = document.createElement("button");
  close.type = "button";
  close.className = "cb-close";
  close.setAttribute("aria-label", "Close help assistant");
  close.appendChild(icon(CLOSE_ICON, 22));
  head.append(title, close);

  const body = document.createElement("div");
  body.className = "cb-panel-body";
  panel.append(head, body);

  document.body.append(launcher, panel);

  let chat = null;
  let loading = false;

  async function ensureChat() {
    if (chat || loading) return;
    loading = true;
    try {
      const { createChatbot } = await import("./chatbot.js");
      chat = createChatbot({ profile });
      body.replaceChildren(chat.element);
      chat.start();
    } catch (error) {
      console.error("Could not open the help assistant:", error);
      body.textContent = "The help assistant can’t open right now. Please try again in a few minutes.";
    } finally {
      loading = false;
    }
  }

  function setOpen(open) {
    panel.hidden = !open;
    launcher.hidden = open; // the panel has its own close button
    launcher.setAttribute("aria-expanded", String(open));
    if (open) {
      ensureChat();
      panel.focus({ preventScroll: true });
    } else {
      launcher.focus();
    }
  }

  launcher.addEventListener("click", () => setOpen(true));
  close.addEventListener("click", () => setOpen(false));
  panel.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.stopPropagation();
      setOpen(false);
    }
  });
}
