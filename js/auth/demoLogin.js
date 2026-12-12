// TEMPORARY demo access on the login page.
// To remove: delete this file and its <script> line in pages/auth/login.html.
// Anyone can read this file in the browser, so use throwaway demo accounts only (never real admin credentials).
const DEMO_ACCOUNTS = [
  { label: "Customer", email: "user@example.com", password: "example123" },
  { label: "Artist", email: "artist@example.com", password: "example123" },
  { label: "Admin", email: "admin@example.com", password: "example123" },
  { label: "Super Admin", email: "superadmin@example.com", password: "Sarihaya123!" },
];

const email = document.getElementById("email");
const password = document.getElementById("password");
let run = 0; // a newer click cancels the typing already going on

async function type(input, text, mine) {
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  input.value = calm ? text : "";
  for (const character of calm ? "" : text) {
    await new Promise((done) => setTimeout(done, 30));
    if (mine !== run) return;
    input.value += character;
  }
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

const style = document.createElement("style");
style.textContent = `
  .demo-access { margin-top: 1rem; padding: 1rem; border: 2px dashed var(--color-border); border-radius: 12px; }
  .demo-access-title { margin: 0 0 .5rem; font-weight: 700; text-align: center; }
  .demo-access-list { display: flex; flex-direction: column; gap: .35rem; }
  .demo-row {
    display: flex; align-items: center; justify-content: space-between; gap: 1rem;
    width: 100%; min-height: var(--tap-size); padding: .5rem .9rem;
    font: inherit; font-weight: 600; text-align: left; color: var(--color-ink);
    background: #fff; border: 2px solid var(--color-line); border-radius: 10px;
    cursor: pointer; transition: background .15s, border-color .15s;
  }
  .demo-row:hover { background: var(--color-gold-soft); border-color: var(--color-ink); }
  .demo-row:focus-visible { outline: 3px solid var(--color-primary); outline-offset: 2px; }
  .demo-row-icon { font-size: 1.15rem; line-height: 1; transition: transform .15s; }
  .demo-row:hover .demo-row-icon { transform: translateX(3px); }
  .demo-row.is-filled { border-color: var(--color-success); background: var(--color-success-bg); }
  .demo-row.is-filled .demo-row-icon { color: var(--color-success); transform: none; }
  /* Space is always reserved so the page never changes height when the message appears */
  .demo-access-note { margin: .5rem 0 0; font-size: .85rem; line-height: 1.4; min-height: 1.4em; text-align: center; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  html { scrollbar-gutter: stable; }
  @media (prefers-reduced-motion: reduce) { .demo-row, .demo-row-icon { transition: none; } }
`;
document.head.appendChild(style);

const box = document.createElement("div");
box.className = "demo-access";
const title = document.createElement("p");
title.className = "demo-access-title";
title.textContent = "Temporary demo access";
const list = document.createElement("div");
list.className = "demo-access-list";
const note = document.createElement("p");
note.className = "demo-access-note";
note.textContent = "Please choose your role.";
note.setAttribute("role", "status");

const rows = [];
for (const account of DEMO_ACCOUNTS) {
  const row = document.createElement("button");
  row.type = "button";
  row.className = "demo-row";
  row.setAttribute("aria-label", `Fill in ${account.label.toLowerCase()} login`);

  const name = document.createElement("span");
  name.textContent = account.label;
  const icon = document.createElement("span");
  icon.className = "demo-row-icon";
  icon.setAttribute("aria-hidden", "true");
  icon.textContent = "→";
  row.append(name, icon);

  row.addEventListener("click", async () => {
    if (!account.email || !account.password) {
      note.textContent = "No login set for this role yet.";
      return;
    }
    const mine = ++run;
    note.textContent = "Filling in…";
    for (const other of rows) {
      other.row.classList.remove("is-filled");
      other.icon.textContent = "→";
    }
    password.value = "";
    await type(email, account.email, mine);
    if (mine === run) await type(password, account.password, mine);
    if (mine === run) {
      row.classList.add("is-filled");
      icon.textContent = "✓";
      note.textContent = "Filled in. Press Log In.";
    }
  });

  rows.push({ row, icon });
  list.appendChild(row);
}

box.append(title, list, note);
document.getElementById("login-form").after(box);