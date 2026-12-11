// TEMPORARY demo access on the login page.
// To remove: delete this file and its <script> line in pages/auth/login.html.
// Anyone can read this file in the browser, so use throwaway accounts only. Never an admin account.
const DEMO_ACCOUNTS = [
  { label: "Demo customer", email: "user@example.com", password: "example123" },
  { label: "Demo artist", email: "artist@example.com", password: "example123" },
  { label: "Demo admin", email: "admin@example.com", password: "example123" },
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

const box = document.createElement("div");
box.style.cssText = "margin-top:1rem;padding:1rem;border:2px dashed var(--color-border);border-radius:12px;text-align:center";
const title = document.createElement("p");
title.textContent = "Temporary demo access";
title.style.cssText = "margin:0 0 .75rem;font-weight:700";
const row = document.createElement("div");
row.style.cssText = "display:flex;flex-wrap:wrap;gap:.5rem;justify-content:center";
const note = document.createElement("p");
note.setAttribute("role", "status");
note.style.cssText = "margin:.5rem 0 0;font-size:.85rem";

for (const account of DEMO_ACCOUNTS) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "btn btn-secondary";
  button.textContent = account.label;
  button.addEventListener("click", async () => {
    if (!account.email || !account.password) {
      note.textContent = "Add this account’s email and password in js/auth/demoLogin.js.";
      return;
    }
    const mine = ++run;
    note.textContent = "";
    password.value = "";
    await type(email, account.email, mine);
    if (mine === run) await type(password, account.password, mine);
    if (mine === run) note.textContent = "Filled in. Press Log In to continue.";
  });
  row.appendChild(button);
}

box.append(title, row, note);
document.getElementById("login-form").after(box);
