// ============================================================
// The custom "Sort by" dropdown (a keyboard-friendly listbox that mirrors a hidden <select>).
// Styles live in css/pages/shop.css (.sort, .sort-button, .sort-menu).
//
//   const sort = createSortMenu({ wrap, select, button, menu, label, options, defaultValue, onChange });
//   sort.value()          -> the chosen value
//   sort.set("price-low") -> choose without calling onChange
//   sort.paint()          -> redraw the button text
// ============================================================

export function createSortMenu({ wrap, select, button, menu, label, options, defaultValue, onChange }) {
  function setOpen(open, focusButton = false) {
    menu.hidden = !open;
    button.setAttribute("aria-expanded", String(open));
    if (open) {
      const current = menu.querySelector('[aria-selected="true"]') || menu.firstElementChild;
      if (current) current.focus();
    } else if (focusButton) {
      button.focus();
    }
  }

  function paint() {
    const selected = options.find((option) => option.value === select.value);
    // The default reads "Sort by" (like the design); a chosen sort shows its own name
    label.textContent = select.value === defaultValue ? "Sort by" : (selected ? selected.label : "Sort by");
    button.classList.toggle("is-set", select.value !== defaultValue);
    menu.querySelectorAll("li").forEach((item) => {
      item.setAttribute("aria-selected", String(item.dataset.value === select.value));
    });
  }

  function choose(value) {
    select.value = value;
    setOpen(false, true);
    paint();
    if (onChange) onChange(value);
  }

  options.forEach((sort) => {
    const option = document.createElement("option");
    option.value = sort.value;
    option.textContent = sort.label;
    select.appendChild(option);

    const item = document.createElement("li");
    item.setAttribute("role", "option");
    item.tabIndex = -1;
    item.dataset.value = sort.value;
    item.textContent = sort.label;
    item.addEventListener("click", () => choose(sort.value));
    menu.appendChild(item);
  });
  select.value = defaultValue;

  button.addEventListener("click", () => setOpen(menu.hidden));
  button.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
    }
  });
  menu.addEventListener("keydown", (event) => {
    const items = Array.from(menu.children);
    const index = items.indexOf(document.activeElement);
    if (event.key === "ArrowDown") { event.preventDefault(); items[Math.min(index + 1, items.length - 1)].focus(); }
    else if (event.key === "ArrowUp") { event.preventDefault(); items[Math.max(index - 1, 0)].focus(); }
    else if (event.key === "Home") { event.preventDefault(); items[0].focus(); }
    else if (event.key === "End") { event.preventDefault(); items[items.length - 1].focus(); }
    else if (event.key === "Enter" || event.key === " ") { event.preventDefault(); if (index >= 0) choose(items[index].dataset.value); }
    else if (event.key === "Escape") { event.preventDefault(); setOpen(false, true); }
    else if (event.key === "Tab") setOpen(false);
  });
  document.addEventListener("click", (event) => {
    if (!menu.hidden && !wrap.contains(event.target)) setOpen(false);
  });

  paint();

  return {
    value: () => select.value,
    set: (value) => { select.value = value; paint(); },
    paint,
  };
}
