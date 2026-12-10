// ============================================================
// A small message that slides up from the bottom and fades away (used by Discover and the artwork page).
// The element is created on first use, so pages do not need any extra HTML.
// ============================================================
let timer = null;

// showToast("Saved.") or showToast("Added.", { href: "cart.html", linkText: "View cart" })
// or with a button: showToast("Removed.", { actionText: "Undo", onAction: () => ... })
export function showToast(message, { href, linkText, actionText, onAction } = {}) {
  let toast = document.getElementById("toast");
  if (!toast) {
    toast = document.createElement("div");
    toast.id = "toast";
    toast.className = "toast";
    toast.setAttribute("role", "status");
    toast.setAttribute("aria-live", "polite");
    toast.hidden = true;
    document.body.appendChild(toast);
  }

  toast.replaceChildren(document.createTextNode(message));
  if (href) {
    const link = document.createElement("a");
    link.href = href;
    link.textContent = linkText;
    toast.append(" ", link);
  }

  if (actionText && onAction) {
    const action = document.createElement("button");
    action.type = "button";
    action.className = "toast-action";
    action.textContent = actionText;
    action.addEventListener("click", () => {
      toast.classList.remove("is-visible");
      toast.hidden = true;
      onAction();
    });
    toast.append(" ", action);
  }

  toast.hidden = false;
  toast.classList.remove("is-visible");
  void toast.offsetWidth; // restart the slide-in
  toast.classList.add("is-visible");

  window.clearTimeout(timer);
  timer = window.setTimeout(() => {
    toast.classList.remove("is-visible");
    window.setTimeout(() => { toast.hidden = true; }, 250);
  }, 3800);
}
