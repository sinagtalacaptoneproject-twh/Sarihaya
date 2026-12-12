// ============================================================
// Admin: My Profile. The signed-in admin's own information, editing, password and text size.
// Page links and Log Out live in the sidebar, so they are not repeated here.
// ============================================================
import { setupPage } from "../components/pageSetup.js";
import { createMeta } from "../components/adminList.js";
import { applyAvatar } from "../components/avatar.js";
import { saveCachedProfile } from "../auth/profileCache.js";
import { updateMyName } from "../services/profileService.js";
import { getMyUserProfile, saveMyUserProfile } from "../services/userProfileService.js";
import { supabase } from "../supabase/supabaseClient.js";
import { validateFullName, validateLocation, validateOptionalPhone, validateOptionalImageFile } from "../utils/validators.js";
import { formatDateTime } from "../utils/formatters.js";
import { TEXT_SIZES, getTextSize, saveTextSize } from "../utils/preferences.js";
import { ADMIN_ROLES, ROLES, ROLE_LABELS, ROUTES } from "../config/constants.js";

const byId = (id) => document.getElementById(id);
let profile = null;
let details = null;
let lastSignIn = null;

function showSection() {
    const sections = [...document.querySelectorAll("[data-section]")];
    const wanted = window.location.hash.slice(1);
    const name = sections.some((s) => s.dataset.section === wanted) ? wanted : "info";
    sections.forEach((section) => { section.hidden = section.dataset.section !== name; });
    document.querySelectorAll(".sb-sub a, .profile-switch a").forEach((link) => {
        if (link.hash === "#" + name) link.setAttribute("aria-current", "true");
        else link.removeAttribute("aria-current");
    });
}

function showInfo() {
    const name = (profile.full_name || "").trim();
    byId("admin-name").textContent = name || profile.email;
    byId("admin-email").textContent = profile.email;
    applyAvatar(byId("admin-avatar"), details && details.avatar_url, "Your profile photo");
    byId("admin-info").replaceChildren(createMeta([
        ["Full name", name],
        ["Email", profile.email],
        ["Role", ROLE_LABELS[profile.role] || profile.role],
        ["Account status", "Active"],
        ["Phone number", details && details.phone],
        ["Location", details && details.location],
        ["Joined", profile.created_at ? formatDateTime(profile.created_at) : ""],
        ["Last sign-in", lastSignIn ? formatDateTime(lastSignIn) : ""],
        ["User ID", profile.id],
    ]));
}

function fillForm() {
    byId("full-name").value = profile.full_name || "";
    byId("phone").value = (details && details.phone) || "";
    byId("location").value = (details && details.location) || "";
}

async function handleSave(event) {
    event.preventDefault();
    const message = byId("form-message");
    const success = byId("form-success");
    message.textContent = "";
    success.textContent = "";

    const fullName = byId("full-name").value.trim();
    const phone = byId("phone").value.trim();
    const location = byId("location").value.trim();
    const avatarFile = byId("avatar").files[0];

    const problem = validateOptionalImageFile(avatarFile) || validateFullName(fullName) ||
        validateOptionalPhone(phone) || validateLocation(location);
    if (problem) {
        message.textContent = problem.replace(/^Error: /, "");
        return;
    }

    const button = byId("save-button");
    button.disabled = true;
    let { error } = await updateMyName(fullName);
    if (!error) {
        profile = { ...profile, full_name: fullName };
        saveCachedProfile(profile);
        // bio and interests are passed back unchanged so saving never erases them
        ({ error } = await saveMyUserProfile({
            bio: details && details.bio,
            interests: details && details.interests,
            phone,
            location,
            avatarFile,
        }));
    }
    button.disabled = false;
    if (error) {
        message.textContent = error;
        return;
    }
    byId("avatar").value = "";
    ({ details } = await getMyUserProfile());
    showInfo();
    success.textContent = "Your profile was updated.";
}

async function init() {
    profile = await setupPage(ADMIN_ROLES, ROUTES.adminProfile);
    if (!profile) return;

    const size = byId("text-size");
    TEXT_SIZES.forEach((entry) => size.add(new Option(entry.label + " (" + entry.percent + ")", entry.value)));
    size.value = getTextSize();
    size.addEventListener("change", () => saveTextSize(size.value));

    window.addEventListener("hashchange", showSection);
    showSection();
    showInfo();

    const [loaded, auth] = await Promise.all([getMyUserProfile(), supabase.auth.getUser()]);
    // If the saved details could not load, saving is blocked so it cannot overwrite them
    if (loaded.error) {
        byId("profile-error").textContent = loaded.error;
        byId("save-button").disabled = true;
    }
    details = loaded.details;
    lastSignIn = auth.data.user && auth.data.user.last_sign_in_at;
    showInfo();
    fillForm();
    byId("profile-form").addEventListener("submit", handleSave);
}

init();
