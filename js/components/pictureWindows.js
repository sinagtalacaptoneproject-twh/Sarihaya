// ============================================================
// Two small windows (not full screen):
//   openViewer(pictures, index, onChange)  -> a larger look at the pictures
//   openOptionWindow({ ... })              -> choose an option; resolves to its image id, or null if closed
// pictures: [{ url, alt }]. textContent is used so artwork text can never inject HTML.
// ============================================================

const style = document.createElement("link");
style.rel = "stylesheet";
style.href = new URL("../../css/components/picture-windows.css", import.meta.url).href;
document.head.appendChild(style);

function el(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text) element.textContent = text;
  return element;
}

function button(className, text, label, onClick) {
  const element = el("button", className, text);
  element.type = "button";
  if (label) element.setAttribute("aria-label", label);
  element.addEventListener("click", onClick);
  return element;
}

// A dialog that closes on Esc, the × button or a click outside, and is removed afterwards.
function createWindow(className, label) {
  const dialog = el("dialog", "pwin " + className);
  dialog.setAttribute("aria-label", label);
  const box = el("div", "pwin-box");
  box.appendChild(button("pwin-close", "×", "Close", () => dialog.close()));
  dialog.appendChild(box);
  dialog.addEventListener("click", (event) => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener("close", () => dialog.remove());
  document.body.appendChild(dialog);
  return { dialog, box };
}

export function openViewer(pictures, index = 0, onChange) {
  const { dialog, box } = createWindow("pwin--viewer", "Picture viewer");
  const stage = el("div", "pwin-stage");
  const image = el("img");
  const count = el("p", "pwin-count");
  stage.appendChild(image);
  box.append(stage, count);

  let current = 0;
  function paint(next) {
    current = (next + pictures.length) % pictures.length;
    image.src = pictures[current].url;
    image.alt = pictures[current].alt;
    count.textContent = pictures.length > 1 ? (current + 1) + " / " + pictures.length : "";
  }
  const step = (by) => { paint(current + by); if (onChange) onChange(current); };

  if (pictures.length > 1) {
    stage.append(
      button("pwin-arrow pwin-arrow--prev", "‹", "Previous picture", () => step(-1)),
      button("pwin-arrow pwin-arrow--next", "›", "Next picture", () => step(1))
    );
    dialog.addEventListener("keydown", (event) => {
      if (event.key === "ArrowRight") step(1);
      if (event.key === "ArrowLeft") step(-1);
    });
    let startX = null;
    stage.addEventListener("touchstart", (event) => { startX = event.touches.length === 1 ? event.touches[0].clientX : null; }, { passive: true });
    stage.addEventListener("touchend", (event) => {
      if (startX === null) return;
      const delta = event.changedTouches[0].clientX - startX;
      startX = null;
      if (Math.abs(delta) > 40) step(delta < 0 ? 1 : -1);
    });
  }
  paint(index);
  dialog.showModal();
}

// cover: { url, alt }. choices: [{ id, url, thumb, name }].
export function openOptionWindow({ title, price, cover, choices, confirmLabel }) {
  return new Promise((resolve) => {
    const { dialog, box } = createWindow("pwin--options", "Choose an option for " + title);
    const pictures = [cover, ...choices.map((choice) => ({ url: choice.url, alt: choice.name }))].filter((picture) => picture && picture.url);
    let selected = null;
    let result = null;
    let shown = 0;

    const head = el("div", "pwin-head");
    const preview = button("pwin-preview", "", "View this picture larger", () => openViewer(pictures, shown));
    const image = el("img");
    image.alt = "";
    image.src = pictures.length ? pictures[0].url : "";
    preview.append(image, el("span", "pwin-zoom", "View"));
    const info = el("div", "pwin-info");
    info.append(el("h2", "pwin-title", title), el("p", "pwin-price", price));
    head.append(preview, info);

    const list = el("div", "pwin-options");
    list.setAttribute("role", "group");
    list.setAttribute("aria-label", "Options");
    const confirm = button("pwin-confirm", "Choose an option", "", () => { result = selected; dialog.close(); });
    confirm.disabled = true;

    choices.forEach((choice) => {
      const option = button("pwin-option", "", "", () => {
        selected = choice.id;
        list.querySelectorAll("button").forEach((other) => other.setAttribute("aria-pressed", String(other === option)));
        image.src = choice.url;
        shown = pictures.findIndex((picture) => picture.url === choice.url);
        confirm.disabled = false;
        confirm.textContent = confirmLabel;
      });
      option.setAttribute("aria-pressed", "false");
      const thumb = el("img");
      thumb.src = choice.thumb || choice.url;
      thumb.alt = "";
      option.append(thumb, el("span", "", choice.name));
      list.appendChild(option);
    });

    box.append(head, list, confirm);
    dialog.addEventListener("close", () => resolve(result));
    dialog.showModal();
  });
}
