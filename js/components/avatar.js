// ============================================================
// Profile pictures.
// Anyone who has not uploaded a photo (artist or customer) gets the default picture
// (assets/images/Landing Page/profilepicture.svg). A photo that fails to load
// falls back to it too, so there is never a broken-image icon.
// ============================================================
import { DEFAULT_AVATAR } from "../config/constants.js";
import { isSafeImageUrl } from "./artworkCard.js";

export { DEFAULT_AVATAR };

// The photo address if it is a safe web address, otherwise the default picture.
export function avatarSrc(url) {
    return isSafeImageUrl(url) ? url : DEFAULT_AVATAR;
}

// Puts the photo (or the default picture) into an <img>.
// altText is used for a real photo; the default picture is decorative unless you pass defaultAlt.
export function applyAvatar(image, url, altText = "", defaultAlt = "") {
    const hasPhoto = isSafeImageUrl(url);
    image.onerror = () => {
        image.onerror = null;
        image.src = DEFAULT_AVATAR;
        image.alt = defaultAlt;
    };
    image.src = hasPhoto ? url : DEFAULT_AVATAR;
    image.alt = hasPhoto ? altText : defaultAlt;
    image.hidden = false;
    image.classList.toggle("is-default-avatar", !hasPhoto);
    return hasPhoto;
}

// A ready-made <img> for lists and cards.
export function createAvatarImage(url, altText = "", className = "") {
    const image = document.createElement("img");
    if (className) image.className = className;
    image.loading = "lazy";
    image.decoding = "async";
    applyAvatar(image, url, altText);
    return image;
}
