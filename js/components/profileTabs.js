// Manage Profile categories: show one group of cards at a time.
// Chosen from the sidebar on tablets and desktops, or from the buttons on phones.
export function initProfileTabs(form) {
  const buttons = [...document.querySelectorAll(".pp-tabs button")];
  const cards = [...form.querySelectorAll("[data-group]")];
  const stories = document.getElementById("stories");

  function show(name) {
    buttons.forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.tab === name)));
    cards.forEach((card) => { card.hidden = card.dataset.group !== name; });
    form.hidden = name === "stories";
    stories.hidden = name !== "stories";
    document.querySelectorAll(".sb-sub a").forEach((link) => {
      if (link.hash === "#" + name) link.setAttribute("aria-current", "true");
      else link.removeAttribute("aria-current");
    });
    window.history.replaceState(null, "", "#" + name); // a refresh stays on this category
  }

  buttons.forEach((button) => button.addEventListener("click", () => show(button.dataset.tab)));
  const fromAddress = () => {
    const name = window.location.hash.slice(1);
    return buttons.some((button) => button.dataset.tab === name) ? name : "";
  };
  show(fromAddress() || "profile");
  window.addEventListener("hashchange", () => { if (fromAddress()) show(fromAddress()); }); // sidebar links

  // If saving finds a mistake on another tab, open that tab and go to the field
  form.addEventListener("submit", () => {
    const wrong = form.querySelector('[aria-invalid="true"]');
    if (!wrong) return;
    show(wrong.closest("[data-group]").dataset.group);
    wrong.focus();
  });
}
