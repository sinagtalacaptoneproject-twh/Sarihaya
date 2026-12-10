// Links each inline error to its field (WCAG 3.3.1), including errors created by scripts.
let count = 0;
const touched = new WeakSet();

function sync() {
  document.querySelectorAll(".field-error").forEach((error) => {
    const controls = [...(error.parentElement?.querySelectorAll("input, select, textarea") || [])]
      .filter((c) => c.compareDocumentPosition(error) & Node.DOCUMENT_POSITION_FOLLOWING);
    const control = controls.pop();
    if (!control) return;
    if (!error.id) error.id = `field-error-${++count}`;
    const ids = new Set((control.getAttribute("aria-describedby") || "").split(" ").filter(Boolean));
    ids.add(error.id);
    control.setAttribute("aria-describedby", [...ids].join(" "));
    if (error.textContent.trim()) {
      touched.add(error);
      control.setAttribute("aria-invalid", "true");
    } else if (touched.has(error)) {
      control.removeAttribute("aria-invalid");
    }
  });
}

if (typeof MutationObserver !== "undefined" && typeof document !== "undefined" && document.body) {
  new MutationObserver(sync).observe(document.body, { childList: true, subtree: true, characterData: true });
  sync();
}
