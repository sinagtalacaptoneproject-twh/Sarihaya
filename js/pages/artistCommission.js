// ============================================================
// "Commissions" tab of an artist portfolio: the request form, built into the page.
//   - Buyers send the request here (same service and checks as the old standalone form).
//   - Visitors can fill it in; when they press Submit they are sent to log in and come back to this
//     tab with their draft restored (drafts are kept in this browser only).
//   - Artists and admins see a short note instead of the form.
//   - If the artist is not open for commissions, the tab says so and points to ready-made work.
//   initCommission({ artist, profile, goToTab }) -> void   (call once, when the tab is first opened)
// ============================================================
import { submitCommissionRequest } from "../services/commissionService.js";
import { getArtists } from "../services/artworkService.js";
import { buildLoginUrl } from "../auth/authGuard.js";
import { isSafeImageUrl } from "../components/artworkCard.js";
import { showToast } from "../components/toast.js";
import {
  validateCommissionTitle, validateCategory, validateCommissionDescription, validateSizeDetails,
  validateBudget, validateDeadline, validateDeliveryLocation, validateReferenceImages, validateExtraNotes,
  MAX_REFERENCE_IMAGES,
} from "../utils/validators.js";
import { formatPrice } from "../utils/formatters.js";
import { ROLES, ROUTES, ARTWORK_CATEGORIES } from "../config/constants.js";

const $ = (id) => document.getElementById(id);

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

const FIELD_IDS = ["title", "budget", "deadline", "category", "size", "description", "delivery", "notes"];
const AVATAR_FALLBACK =
  '<svg aria-hidden="true" viewBox="0 0 120 120"><circle cx="60" cy="44" r="24" fill="#ffc21a"/><path d="M12 118c0-28 22-46 48-46s48 18 48 46z" fill="#ffc21a"/></svg>';

export function initCommission({ artist, profile, goToTab }) {
  const name = artist.full_name || "this artist";
  const firstName = name.split(" ")[0];
  const isVisitor = !profile;
  const isBuyer = !profile || profile.role === ROLES.BUYER;

  fillSidebarTerms();
  loadOtherArtists();

  // ----- Who can use the form -----
  if (!artist.open_for_commission) {
    $("cm-sub").textContent = "Commissions are closed for now.";
    $("cm-closed-text").textContent = name + " is not taking custom work at the moment. Their ready-made pieces are available in Products.";
    $("cm-closed").hidden = false;
    return;
  }
  if (!isBuyer) {
    $("cm-role-note").hidden = false;
    return;
  }

  $("cm-sub").textContent = "Write your idea and share what you have in mind. " + firstName + " will read it and reply.";

  const form = $("cm-form");
  const fields = {};
  FIELD_IDS.forEach((id) => { fields[id] = { input: $("cm-" + id), error: $("cm-" + id + "-error") }; });
  const imagesError = $("cm-images-error");
  let files = [];
  const previews = new Map(); // file -> object URL
  let submitting = false;

  // ----- Category dropdown -----
  ARTWORK_CATEGORIES.forEach((category) => {
    const option = document.createElement("option");
    option.value = category.value;
    option.textContent = category.label;
    fields.category.input.appendChild(option);
  });

  // The date picker cannot go into the past
  const today = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  const todayText = today.getFullYear() + "-" + pad(today.getMonth() + 1) + "-" + pad(today.getDate());
  fields.deadline.input.min = todayText;

  // ----- Visitor wording -----
  if (isVisitor) {
    $("cm-submit").textContent = "Log in to submit request";
    $("cm-foot-note").textContent = "You will log in first, then come straight back here. What you wrote is kept.";
  }

  // ---------- Soft hints (they guide, they never block) ----------

  const startingPrice = artist.commission_starting_price;
  const turnaround = Number(artist.commission_turnaround_days) || 0;

  function updateBudgetHint() {
    const hint = $("cm-budget-hint");
    const value = Number(fields.budget.input.value);
    if (startingPrice !== null && startingPrice !== undefined && startingPrice !== "") {
      if (fields.budget.input.value && value > 0 && value < Number(startingPrice)) {
        hint.textContent = "That is below " + firstName + "'s usual starting price (" + formatPrice(startingPrice) + "). They may still reply.";
        hint.classList.add("is-warn");
      } else {
        hint.textContent = "Commissions start from " + formatPrice(startingPrice) + ".";
        hint.classList.remove("is-warn");
      }
    }
  }

  function updateDeadlineHint() {
    const hint = $("cm-deadline-hint");
    if (!turnaround) return;
    const chosen = fields.deadline.input.value;
    const earliest = new Date(today.getFullYear(), today.getMonth(), today.getDate() + turnaround);
    const earliestText = earliest.getFullYear() + "-" + pad(earliest.getMonth() + 1) + "-" + pad(earliest.getDate());
    if (chosen && chosen < earliestText) {
      hint.textContent = "That is sooner than the usual " + turnaround + " days. The artist will tell you if it is possible.";
      hint.classList.add("is-warn");
    } else {
      hint.textContent = "Usually takes about " + turnaround + " days.";
      hint.classList.remove("is-warn");
    }
  }
  updateBudgetHint();
  updateDeadlineHint();
  fields.budget.input.addEventListener("input", updateBudgetHint);
  fields.deadline.input.addEventListener("input", updateDeadlineHint);

  // ---------- Description counter ----------

  const counter = $("cm-description-count");
  function updateCounter() {
    const length = fields.description.input.value.length;
    counter.textContent = length + " / 2000";
    counter.classList.toggle("is-near", length > 1800);
  }
  fields.description.input.addEventListener("input", updateCounter);

  // ---------- Draft (kept in this browser only) ----------

  const draftKey = "sarihaya:commission-draft:" + artist.id;
  const readDraft = () => { try { return JSON.parse(localStorage.getItem(draftKey)) || null; } catch { return null; } };
  const writeDraft = () => {
    const draft = {};
    FIELD_IDS.forEach((id) => { draft[id] = fields[id].input.value; });
    try {
      if (FIELD_IDS.some((id) => draft[id])) localStorage.setItem(draftKey, JSON.stringify(draft));
      else localStorage.removeItem(draftKey);
    } catch { /* storage blocked: the draft is simply not kept */ }
  };
  const clearDraft = () => { try { localStorage.removeItem(draftKey); } catch { /* ignore */ } };

  const saved = readDraft();
  if (saved) {
    FIELD_IDS.forEach((id) => { if (typeof saved[id] === "string") fields[id].input.value = saved[id]; });
    if (fields.delivery.input.value || fields.notes.input.value) form.querySelector(".cm-more").open = true;
    updateCounter(); updateBudgetHint(); updateDeadlineHint();
  }
  let draftTimer = null;
  form.addEventListener("input", () => { window.clearTimeout(draftTimer); draftTimer = window.setTimeout(writeDraft, 400); });

  // ---------- Errors ----------

  function showFieldError(id, message) {
    const { input, error } = fields[id];
    error.textContent = message;
    if (message) input.setAttribute("aria-invalid", "true"); else input.removeAttribute("aria-invalid");
  }

  function clearErrors() {
    $("cm-message").textContent = "";
    imagesError.textContent = "";
    FIELD_IDS.forEach((id) => showFieldError(id, ""));
  }

  function readValues() {
    return {
      artistId: artist.id,
      title: fields.title.input.value.trim(),
      category: fields.category.input.value,
      description: fields.description.input.value.trim(),
      sizeDetails: fields.size.input.value.trim(),
      budget: fields.budget.input.value.trim(),
      deadline: fields.deadline.input.value,
      deliveryLocation: fields.delivery.input.value.trim(),
      extraNotes: fields.notes.input.value.trim(),
      files,
    };
  }

  function checkField(id, values) {
    switch (id) {
      case "title": return validateCommissionTitle(values.title);
      case "category": return validateCategory(values.category);
      case "description": return validateCommissionDescription(values.description);
      case "size": return validateSizeDetails(values.sizeDetails);
      case "budget": return validateBudget(values.budget);
      case "deadline": return validateDeadline(values.deadline);
      case "delivery": return validateDeliveryLocation(values.deliveryLocation);
      case "notes": return validateExtraNotes(values.extraNotes);
      default: return "";
    }
  }

  // Check a field when the person leaves it, so mistakes show up early (and clear as soon as they are fixed)
  FIELD_IDS.forEach((id) => {
    const { input } = fields[id];
    input.addEventListener("blur", () => {
      if (input.value.trim() === "" && !input.hasAttribute("aria-invalid")) return; // do not nag about untouched fields
      showFieldError(id, checkField(id, readValues()));
    });
    input.addEventListener("input", () => {
      if (input.hasAttribute("aria-invalid")) showFieldError(id, checkField(id, readValues()));
    });
  });

  // ---------- Reference images: drag and drop, previews, remove ----------

  const drop = $("cm-drop");
  const fileInput = $("cm-images");
  const thumbs = $("cm-thumbs");

  function renderThumbs() {
    thumbs.replaceChildren(
      ...files.map((file) => {
        if (!previews.has(file)) previews.set(file, URL.createObjectURL(file));
        const item = el("li", "cm-thumb");
        const image = document.createElement("img");
        image.src = previews.get(file);
        image.alt = "";
        const label = el("span", "cm-thumb-name", file.name);
        const remove = el("button", "cm-thumb-remove");
        remove.type = "button";
        remove.setAttribute("aria-label", "Remove " + file.name);
        remove.innerHTML = '<svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';
        remove.addEventListener("click", () => {
          files = files.filter((other) => other !== file);
          URL.revokeObjectURL(previews.get(file));
          previews.delete(file);
          imagesError.textContent = "";
          renderThumbs();
          fileInput.focus();
        });
        item.append(image, label, remove);
        return item;
      })
    );
    drop.classList.toggle("has-files", files.length > 0);
    $("cm-drop").querySelector(".cm-drop-title").innerHTML = files.length >= MAX_REFERENCE_IMAGES
      ? "Maximum of " + MAX_REFERENCE_IMAGES + " images reached"
      : (files.length ? "Add more images, or <u>browse</u>" : "Drag and drop images here, or <u>browse</u>");
  }

  function addFiles(incoming) {
    imagesError.textContent = "";
    const problems = [];
    for (const file of incoming) {
      const duplicate = files.some((other) => other.name === file.name && other.size === file.size && other.lastModified === file.lastModified);
      if (duplicate) continue;
      if (files.length >= MAX_REFERENCE_IMAGES) { problems.push("You can add up to " + MAX_REFERENCE_IMAGES + " reference images."); break; }
      const problem = validateReferenceImages([file]);
      if (problem) { problems.push(problem); continue; }
      files.push(file);
    }
    if (problems.length > 0) imagesError.textContent = problems[0];
    renderThumbs();
  }

  fileInput.addEventListener("change", () => { addFiles(Array.from(fileInput.files)); fileInput.value = ""; });
  ["dragenter", "dragover"].forEach((type) => drop.addEventListener(type, (event) => { event.preventDefault(); drop.classList.add("is-over"); }));
  ["dragleave", "drop"].forEach((type) => drop.addEventListener(type, (event) => { event.preventDefault(); drop.classList.remove("is-over"); }));
  drop.addEventListener("drop", (event) => { if (event.dataTransfer) addFiles(Array.from(event.dataTransfer.files)); });

  // ---------- Submit ----------

  function goLogin() {
    writeDraft();
    const params = new URLSearchParams(window.location.search);
    params.set("tab", "commissions");
    window.location.href = buildLoginUrl(window.location.pathname + "?" + params.toString());
  }

  function showSuccess() {
    clearDraft();
    previews.forEach((url) => URL.revokeObjectURL(url));
    previews.clear();
    files = [];
    form.hidden = true;
    $("cm-success-title").textContent = "Request sent to " + name;
    $("cm-success-text").textContent = firstName + " will read your idea and decide if they can take it. You will get a message in Messages when they reply.";
    $("cm-success-requests").href = ROUTES.myCommissions;
    $("cm-success").hidden = false;
    $("cm-sub").textContent = "Thank you. Your request is on its way.";
    $("cm-success").scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" });
    showToast("Request sent to " + name + ".", { href: ROUTES.myCommissions, linkText: "View my requests" });
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (submitting) return;
    clearErrors();

    const values = readValues();
    let firstBad = null;
    FIELD_IDS.forEach((id) => {
      const message = checkField(id, values);
      showFieldError(id, message);
      if (message && !firstBad) firstBad = fields[id].input;
    });
    const imageProblem = validateReferenceImages(files);
    imagesError.textContent = imageProblem;

    if (firstBad || imageProblem) {
      // the optional section holds fields too: open it if one of them is wrong
      if (firstBad && (firstBad === fields.delivery.input || firstBad === fields.notes.input)) form.querySelector(".cm-more").open = true;
      if (firstBad) firstBad.focus();
      form.classList.remove("is-shaking");
      void form.offsetWidth;
      form.classList.add("is-shaking");
      return;
    }

    // Visitors log in after everything checks out, so they do not lose a form with mistakes in it
    if (isVisitor) { goLogin(); return; }

    submitting = true;
    const button = $("cm-submit");
    button.disabled = true;
    button.classList.add("is-busy");
    button.textContent = "Sending...";

    const { error } = await submitCommissionRequest(values);

    submitting = false;
    button.disabled = false;
    button.classList.remove("is-busy");
    button.textContent = "Submit request";

    if (error) {
      $("cm-message").textContent = error;
      $("cm-message").scrollIntoView({ block: "center", behavior: "smooth" });
      return;
    }
    showSuccess();
  });

  form.hidden = false;

  // ---------- Sidebar ----------

  function fillSidebarTerms() {
    const rows = [];
    if (artist.open_for_commission) {
      if (artist.commission_starting_price !== null && artist.commission_starting_price !== undefined && artist.commission_starting_price !== "") {
        rows.push(["Starting from", formatPrice(artist.commission_starting_price)]);
      }
      if (artist.commission_turnaround_days) rows.push(["Usual turnaround", artist.commission_turnaround_days + " days"]);
    }
    if (rows.length === 0) return;
    const box = $("cm-terms");
    box.replaceChildren(
      ...rows.map(([label, value]) => {
        const row = el("div");
        row.append(el("dt", "", label), el("dd", "", value));
        return row;
      })
    );
    box.hidden = false;
  }

  async function loadOtherArtists() {
    try {
      const result = await getArtists({ commissionOnly: true, limit: 6 });
      const others = (result.artists || []).filter((other) => other.id !== artist.id).slice(0, 3);
      if (others.length === 0) return;

      $("cm-others-list").replaceChildren(
        ...others.map((other) => {
          const li = el("li");
          const link = el("a", "cm-other");
          link.href = ROUTES.artistProfile + "?id=" + encodeURIComponent(other.id) + "&tab=commissions";

          const avatar = el("span", "cm-other-avatar");
          if (isSafeImageUrl(other.avatar_url)) {
            const image = document.createElement("img");
            image.src = other.avatar_url;
            image.alt = "";
            image.loading = "lazy";
            image.addEventListener("error", () => { image.remove(); avatar.innerHTML = AVATAR_FALLBACK; });
            avatar.appendChild(image);
          } else {
            avatar.innerHTML = AVATAR_FALLBACK;
          }

          const text = el("span", "cm-other-text");
          text.append(el("strong", "", other.full_name || "Unnamed artist"), el("small", "", other.specialty || other.location || "Artist"));
          link.append(avatar, text, el("span", "cm-other-go", "Visit"));
          li.appendChild(link);
          return li;
        })
      );
      $("cm-others").hidden = false;
    } catch {
      // the list is only a suggestion: if it cannot load, the page simply goes without it
    }
  }
}
