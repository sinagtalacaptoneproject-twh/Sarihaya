// ============================================================
// Show / hide password button (an "eye" inside the password box).
// Importing this file is enough: every <input type="password"> on the page gets the button.
//   - a real <button>, so it works with mouse, touch and keyboard (Tab, then Enter or Space)
//   - aria-pressed tells screen reader users whether the password is currently shown
//   - the password goes back to hidden dots when the page is left or restored from cache
// ============================================================
const EYE =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
  '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>';

const EYE_OFF =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
  '<path d="M10.6 5.1A10.6 10.6 0 0 1 12 5c6.4 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.1"/>' +
  '<path d="M6.6 6.6A17.4 17.4 0 0 0 2 12s3.6 7 10 7a10.3 10.3 0 0 0 5.4-1.6"/>' +
  '<path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/><path d="m3 3 18 18"/></svg>';

export function setupPasswordToggles(root = document) {
  root.querySelectorAll('input[type="password"]').forEach((input) => {
    if (input.dataset.pwToggle) return;
    input.dataset.pwToggle = "true";

    const wrap = document.createElement("div");
    wrap.className = "pw-field";
    input.parentNode.insertBefore(wrap, input);
    wrap.appendChild(input);

    const label = input.id ? document.querySelector('label[for="' + input.id + '"]') : null;
    const name = label ? label.textContent.trim().toLowerCase() : "password";

    const button = document.createElement("button");
    button.type = "button";
    button.className = "pw-toggle";
    button.setAttribute("aria-label", "Show " + name);
    button.setAttribute("aria-pressed", "false");
    if (input.id) button.setAttribute("aria-controls", input.id);
    button.innerHTML = EYE;
    wrap.appendChild(button);

    function setShown(shown) {
      input.type = shown ? "text" : "password";
      button.setAttribute("aria-pressed", shown ? "true" : "false");
      button.classList.toggle("is-shown", shown);
      button.innerHTML = shown ? EYE_OFF : EYE;
    }

    button.addEventListener("click", () => {
      setShown(input.type === "password");
      input.focus();
    });

    // Never leave a password showing on a page that comes back from the browser cache
    window.addEventListener("pageshow", () => setShown(false));
  });
}

setupPasswordToggles();
