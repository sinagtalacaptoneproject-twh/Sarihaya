import { DISABILITY_TYPES, ARTWORK_CATEGORIES } from "../config/constants.js";
import { ALL_PROVINCES, METRO_MANILA, MINDANAO } from "../config/philippines.js";

// ============================================================
// Input validation helpers
// Each validate function returns an error message string, or "" if the value is valid.
// ============================================================

export function validateEmail(email) {
  if (!email) return "Email is required.";
  const pattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!pattern.test(email)) return "Please enter a valid email address.";
  return "";
}

export function validatePassword(password, fullName = "") {
  if (!password) return "Password is required.";
  if (password.length < 6) return "Password must be at least 6 characters.";

  const lowerPassword = password.toLowerCase();
  const nameWords = fullName.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 3);
  if (nameWords.some((word) => lowerPassword.includes(word))) {
    return "Password must not contain any part of your name.";
  }
  return "";
}

export function validateFullName(name) {
  if (!name) return "Full name is required.";
  if (name.length < 2) return "Full name must be at least 2 characters.";
  if (name.length > 100) return "Full name must be 100 characters or fewer.";
  return "";
}

// Checks that the confirmation matches the password.
export function validatePasswordMatch(password, confirmPassword) {
  if (!confirmPassword) return "Please confirm your password.";
  if (password !== confirmPassword) return "Passwords do not match.";
  return "";
}

// ---------- Artwork upload ----------
export const MAX_IMAGE_SIZE_MB = 5;
export const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

export function validateArtworkTitle(title) {
  if (!title) return "Title is required.";
  if (title.length > 150) return "Title must be 150 characters or fewer.";
  return "";
}

export function validateArtworkDescription(description) {
  if (description.length > 1000) return "Description must be 1000 characters or fewer.";
  return "";
}

// Price is read from a text/number input, so it arrives as a string.
export function validatePrice(value) {
  if (value === "" || value === null || value === undefined) return "Price is required.";
  const number = Number(value);
  if (Number.isNaN(number)) return "Price must be a number.";
  if (number < 0) return "Price cannot be negative.";
  if (number > 1000000) return "Price cannot be more than 1,000,000.";
  return "";
}

// Alt text describes the image for people using screen readers.
export function validateAltText(text) {
  if (!text) return "Image description is required (it helps people using screen readers).";
  if (text.length < 5) return "Please describe the image in at least 5 characters.";
  if (text.length > 300) return "Image description must be 300 characters or fewer.";
  return "";
}

export function validateImageFile(file) {
  if (!file) return "Please choose an image of your artwork.";
  if (!ALLOWED_IMAGE_TYPES.includes(file.type)) return "Image must be a JPG, PNG or WebP file.";
  if (file.size > MAX_IMAGE_SIZE_MB * 1024 * 1024) return "Image must be " + MAX_IMAGE_SIZE_MB + " MB or smaller.";
  return "";
}

export function validateStatus(status) {
  if (status !== "draft" && status !== "published") return "Please choose draft or published.";
  return "";
}

// True if the text looks like a UUID (used to check ids taken from the page address).
export function isValidUuid(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value || "");
}

// ---------- Artist public profile (all fields are optional) ----------
export function validateBio(bio) {
  if (bio.length > 1500) return "About me must be 1500 characters or fewer.";
  return "";
}

export function validateLocation(location) {
  if (location.length > 100) return "Location must be 100 characters or fewer.";
  return "";
}

export function validateSpecialty(specialty) {
  if (specialty.length > 100) return "Art style or medium must be 100 characters or fewer.";
  return "";
}

// Empty is fine. Otherwise it must be a web address starting with http:// or https://
export function validateWebsite(url) {
  if (!url) return "";
  if (url.length > 200) return "Website address must be 200 characters or fewer.";
  if (!/^https?:\/\//i.test(url)) return "Website must start with http:// or https://";
  try {
    new URL(url);
  } catch (error) {
    return "Please enter a valid website address.";
  }
  return "";
}

// Profile photo is optional; if one is chosen it must pass the same checks as artwork images.
export function validateOptionalImageFile(file) {
  if (!file) return "";
  return validateImageFile(file);
}

// ---------- Messaging ----------
export const MAX_MESSAGE_LENGTH = 2000;

export function validateMessage(text) {
  if (!text) return "Please type a message.";
  if (text.length > MAX_MESSAGE_LENGTH) return "Message must be " + MAX_MESSAGE_LENGTH + " characters or fewer.";
  return "";
}

// ---------- Stock ----------
// Stock is read from a number input, so it arrives as a string. Must be a whole number.
export function validateStock(value) {
  if (value === "" || value === null || value === undefined) return "Stock is required.";
  const number = Number(value);
  if (!Number.isInteger(number)) return "Stock must be a whole number.";
  if (number < 0) return "Stock cannot be negative.";
  if (number > 10000) return "Stock cannot be more than 10,000.";
  return "";
}

// ---------- Seller application ----------
export const ALLOWED_PROOF_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"];

export function validateLegalName(name) {
  if (!name) return "Full legal name is required.";
  if (name.length < 2) return "Full legal name must be at least 2 characters.";
  if (name.length > 100) return "Full legal name must be 100 characters or fewer.";
  return "";
}

// ---------- Philippine phone numbers ----------
// Accepts a mobile number (0917 123 4567, +63 917 123 4567, 917 123 4567) or a landline with its
// area code (02 8123 4567 for Metro Manila, 032 123 4567 for the provinces).
// Returns the number as plain digits starting with 0 (for example 09171234567), or "" if it is not valid.
export function normalizePhPhone(value) {
  if (typeof value !== "string") return "";
  let digits = value.trim().replace(/[\s\-().]/g, "");
  if (!/^\+?\d+$/.test(digits)) return "";
  digits = digits.replace(/^\+/, "");
  if (digits.startsWith("63")) digits = "0" + digits.slice(2);
  else if (!digits.startsWith("0")) digits = "0" + digits;

  if (/^09\d{9}$/.test(digits)) return digits;      // mobile: 09XX XXX XXXX
  if (/^02\d{8}$/.test(digits)) return digits;      // Metro Manila landline: 02 XXXX XXXX
  if (/^0[3-8]\d{8}$/.test(digits)) return digits;  // provincial landline: 0XX XXX XXXX
  return "";
}

// 09171234567 -> "0917 123 4567", 0281234567 -> "02 8123 4567", 0321234567 -> "032 123 4567"
export function formatPhPhone(value) {
  const digits = normalizePhPhone(value);
  if (!digits) return typeof value === "string" ? value.trim() : "";
  if (digits.startsWith("09")) return digits.slice(0, 4) + " " + digits.slice(4, 7) + " " + digits.slice(7);
  if (digits.startsWith("02")) return "02 " + digits.slice(2, 6) + " " + digits.slice(6);
  return digits.slice(0, 3) + " " + digits.slice(3, 6) + " " + digits.slice(6);
}

export function validateContactNumber(value) {
  if (!value) return "Contact number is required.";
  if (!normalizePhPhone(value)) {
    return "Please enter a Philippine number, like 0917 123 4567 (mobile) or 02 8123 4567 (landline with area code).";
  }
  return "";
}

export function validateAddress(address) {
  if (!address) return "City and province are required.";
  if (address.length < 3) return "Please enter your city and province.";
  if (address.length > 200) return "Address must be 200 characters or fewer.";
  return "";
}

export function validateDisabilityType(value) {
  if (!DISABILITY_TYPES.some((type) => type.value === value)) return "Please choose a disability type.";
  return "";
}

// Optional. Letters, numbers, spaces and dashes only.
export function validatePwdIdNumber(value) {
  if (!value) return "";
  if (value.length > 50) return "PWD ID number must be 50 characters or fewer.";
  if (!/^[A-Za-z0-9\- ]+$/.test(value)) return "PWD ID number can only contain letters, numbers, spaces and dashes.";
  return "";
}

// Proof of disability: a photo of the PWD ID or a certificate (image or PDF).
export function validateProofFile(file) {
  if (!file) return "Please upload a photo of your PWD ID or a certificate.";
  if (!ALLOWED_PROOF_TYPES.includes(file.type)) return "File must be a JPG, PNG, WebP or PDF.";
  if (file.size > MAX_IMAGE_SIZE_MB * 1024 * 1024) return "File must be " + MAX_IMAGE_SIZE_MB + " MB or smaller.";
  return "";
}

export function validateCommissionChoice(value) {
  if (value !== "yes" && value !== "no") return "Please tell us if you are open for commissions.";
  return "";
}

export function validateAbout(text) {
  if (!text) return "Please tell us about your art.";
  if (text.length < 20) return "Please write at least 20 characters about your art.";
  if (text.length > 1000) return "This must be 1000 characters or fewer.";
  return "";
}

export function validateConsent(checked) {
  if (!checked) return "You must confirm and give consent to submit your application.";
  return "";
}

// A reason shown to the applicant when an application is rejected.
export function validateRejectionReason(text) {
  if (!text || text.trim().length < 5) return "Please write a reason of at least 5 characters.";
  if (text.length > 500) return "Reason must be 500 characters or fewer.";
  return "";
}

// ---------- Cart ----------
// Quantity must be a whole number from 1 up to the number available (and never more than 99).
export function validateQuantity(value, max) {
  if (value === "" || value === null || value === undefined) return "Quantity is required.";
  const number = Number(value);
  if (!Number.isInteger(number)) return "Quantity must be a whole number.";
  if (number < 1) return "Quantity must be at least 1.";
  if (number > Math.min(max, 99)) return "Only " + Math.min(max, 99) + " available.";
  return "";
}

// ---------- Personal profile (all optional) ----------
export function validateUserBio(bio) {
  if (bio.length > 500) return "About me must be 500 characters or fewer.";
  return "";
}

export function validateInterests(text) {
  if (text.length > 200) return "Favorite art styles must be 200 characters or fewer.";
  return "";
}

// Optional: empty is fine, otherwise it must look like a phone number.
export function validateOptionalPhone(value) {
  if (!value) return "";
  return validateContactNumber(value);
}

// ---------- Category ----------
export function validateCategory(value) {
  if (!ARTWORK_CATEGORIES.some((category) => category.value === value)) return "Please choose a category.";
  return "";
}

// ---------- Commission requests ----------
export const MAX_REFERENCE_IMAGES = 5;

export function validateCommissionTitle(title) {
  if (!title) return "Please give your commission a short title.";
  if (title.length < 3) return "Title must be at least 3 characters.";
  if (title.length > 120) return "Title must be 120 characters or fewer.";
  return "";
}

export function validateCommissionDescription(text) {
  if (!text) return "Please describe what you would like the artist to create.";
  if (text.length < 20) return "Please write at least 20 characters so the artist understands your idea.";
  if (text.length > 2000) return "Description must be 2000 characters or fewer.";
  return "";
}

// Optional (for example "30 x 40 cm").
export function validateSizeDetails(text) {
  if (text.length > 200) return "Size details must be 200 characters or fewer.";
  return "";
}

export function validateBudget(value) {
  if (value === "" || value === null || value === undefined) return "Please enter your budget.";
  const number = Number(value);
  if (Number.isNaN(number)) return "Budget must be a number.";
  if (number <= 0) return "Budget must be more than 0.";
  if (number > 1000000) return "Budget cannot be more than 1,000,000.";
  return "";
}

// Optional date (yyyy-mm-dd from a date input). Must be today or later, and within 2 years.
export function validateDeadline(value) {
  if (!value) return "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return "Please choose a valid date.";
  const now = new Date();
  const today = now.getFullYear() + "-" + String(now.getMonth() + 1).padStart(2, "0") + "-" + String(now.getDate()).padStart(2, "0");
  const limit = (now.getFullYear() + 2) + today.slice(4);
  if (value < today) return "The date cannot be in the past.";
  if (value > limit) return "Please choose a date within the next 2 years.";
  return "";
}

// Optional (for example "Quezon City, Metro Manila").
export function validateDeliveryLocation(text) {
  if (text.length > 100) return "Delivery location must be 100 characters or fewer.";
  return "";
}

export function validateExtraNotes(text) {
  if (text.length > 1000) return "Extra notes must be 1000 characters or fewer.";
  return "";
}

// files: the list from a file input (up to 5 images, optional).
export function validateReferenceImages(files) {
  if (files.length > MAX_REFERENCE_IMAGES) return "You can upload up to " + MAX_REFERENCE_IMAGES + " reference images.";
  for (const file of files) {
    const problem = validateImageFile(file);
    if (problem) return file.name + ": " + problem;
  }
  return "";
}

// The artist's optional reason when answering a request.
export function validateResponseNote(text) {
  if (text && text.length > 500) return "The note must be 500 characters or fewer.";
  return "";
}

// ---------- Product details and gallery ----------
export const MAX_GALLERY_IMAGES = 6;

// Turns "Watercolor, Landscape , handmade" into ["watercolor", "landscape", "handmade"].
export function parseTags(text) {
  const seen = new Set();
  return String(text || "")
    .split(",")
    .map((tag) => tag.trim().toLowerCase().replace(/\s+/g, " "))
    .filter((tag) => {
      if (!tag || seen.has(tag)) return false;
      seen.add(tag);
      return true;
    });
}

// Optional. Up to 8 tags, each 2 to 30 letters, numbers, spaces or dashes.
export function validateTags(text) {
  const tags = parseTags(text);
  if (tags.length > 8) return "Please use at most 8 tags.";
  for (const tag of tags) {
    if (!/^[\p{L}\p{N}][\p{L}\p{N} -]{1,29}$/u.test(tag)) {
      return 'The tag "' + tag + '" is not allowed. Tags are 2 to 30 letters, numbers, spaces or dashes.';
    }
  }
  return "";
}

export function validateMaterials(text) {
  if (text.length > 200) return "Materials must be 200 characters or fewer.";
  return "";
}

export function validateDimensions(text) {
  if (text.length > 100) return "Size must be 100 characters or fewer.";
  return "";
}

// Optional weight in grams (used for shipping).
export function validateWeight(value) {
  if (value === "" || value === null || value === undefined) return "";
  const number = Number(value);
  if (!Number.isInteger(number)) return "Weight must be a whole number of grams.";
  if (number < 1 || number > 50000) return "Weight must be between 1 and 50,000 grams.";
  return "";
}

// How many images can still be added.
export function validateGalleryCount(newCount, existingCount = 0) {
  if (existingCount + newCount < 1) return "Please add at least one image of your artwork.";
  if (existingCount + newCount > MAX_GALLERY_IMAGES) {
    return "An artwork can have at most " + MAX_GALLERY_IMAGES + " images (you can add " + Math.max(0, MAX_GALLERY_IMAGES - existingCount) + " more).";
  }
  return "";
}

// ---------- Artist shipping fee ----------
export function validateShippingFee(value) {
  if (value === "" || value === null || value === undefined) return "";
  const number = Number(value);
  if (Number.isNaN(number)) return "Shipping fee must be a number.";
  if (number < 0) return "Shipping fee cannot be negative.";
  if (number > 5000) return "Shipping fee cannot be more than 5,000.";
  return "";
}

// ---------- Checkout ----------
const hasRepeatedJunk = (text) => /(.)\1{4,}/u.test(text); // "aaaaa", "-----"

export function validateRecipientName(text) {
  if (!text) return "Please enter the name of the person who will receive the order.";
  if (text.length < 2) return "Name must be at least 2 characters.";
  if (text.length > 100) return "Name must be 100 characters or fewer.";
  if (!/^\p{L}[\p{L}\s.,'’-]*$/u.test(text)) return "Name can only have letters, spaces, periods, commas, hyphens and apostrophes.";
  if (hasRepeatedJunk(text)) return "Please enter the real name of the person receiving the order.";
  return "";
}

// House or lot number, street and barangay. Checks it looks like a real address, not that it exists.
export function validateAddressLine(text) {
  if (!text) return "Please enter your street address.";
  if (text.length < 5) return "Please enter a more complete street address.";
  if (text.length > 200) return "Street address must be 200 characters or fewer.";
  if (!/^[\p{L}\p{N}\s.,#/'’()&:–-]+$/u.test(text)) return "Street address has a character we cannot accept. Use letters, numbers and , . # / - only.";
  if (!/\p{L}/u.test(text)) return "Please include the street or barangay name, not only numbers.";
  if (hasRepeatedJunk(text)) return "Please enter your real street address.";
  const words = text.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word));
  if (!/\d/.test(text) && words.length < 2) return "Please include your house or lot number, street and barangay.";
  return "";
}

export function validateCity(text) {
  if (!text) return "Please enter your city or municipality.";
  if (text.length < 2 || text.length > 100) return "City must be 2 to 100 characters.";
  if (!/^\p{L}[\p{L}\s.'’()-]*$/u.test(text)) return "City can only have letters, spaces, periods and hyphens (no numbers).";
  if (hasRepeatedJunk(text)) return "Please enter your real city or municipality.";
  return "";
}

// Must be one of the Philippine provinces (or Metro Manila) from the list.
export function validateProvince(text) {
  if (!text) return "Please choose your province.";
  if (!ALL_PROVINCES.includes(text)) return "Please choose your province from the list.";
  return "";
}

// Philippine postal codes have 4 digits (0400 to 9811). When the province is known, the code must
// also fit it: Metro Manila codes are 1000 to 1849, and Mindanao codes start at 7000 or higher.
export function validatePostalCode(text, province = "") {
  if (!text) return "Please enter your postal code.";
  if (!/^[0-9]{4}$/.test(text)) return "Postal code must be 4 digits.";
  const zip = Number(text);
  if (zip < 400 || zip > 9811) return "That is not a Philippine postal code (they run from 0400 to 9811).";

  if (ALL_PROVINCES.includes(province)) {
    const inMetroManilaRange = zip >= 1000 && zip <= 1849;
    if (province === METRO_MANILA && zip > 1849) return "Metro Manila postal codes are 1000 to 1849. Please check your postal code.";
    if (province !== METRO_MANILA && inMetroManilaRange) return "That postal code is in Metro Manila. Please check your province or postal code.";
    const isMindanao = MINDANAO.includes(province);
    if (isMindanao && zip < 7000) return "That postal code does not match " + province + ". Please check it.";
    if (!isMindanao && province !== METRO_MANILA && zip >= 7000) return "That postal code is for Mindanao, not " + province + ". Please check it.";
  }
  return "";
}

export function validatePaymentMethod(value) {
  if (value !== "cod" && value !== "direct_transfer") return "Please choose a payment method.";
  return "";
}

export function validateDeliveryNotes(text) {
  if (text.length > 300) return "Delivery notes must be 300 characters or fewer.";
  return "";
}

// Reason shown to the other person when an order is cancelled.
export function validateCancelReason(text) {
  if (!text || text.trim().length < 5) return "Please write a reason of at least 5 characters.";
  if (text.length > 500) return "The reason must be 500 characters or fewer.";
  return "";
}

// ---------- Reviews ----------
export function validateRating(value) {
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1 || number > 5) return "Please choose a rating from 1 to 5 stars.";
  return "";
}

export function validateReviewTitle(text) {
  if (text.length > 100) return "The title must be 100 characters or fewer.";
  return "";
}

export function validateReviewBody(text) {
  if (text.length > 1000) return "Your review must be 1000 characters or fewer.";
  return "";
}

export function validateReviewReply(text) {
  if (text.length > 500) return "Your reply must be 500 characters or fewer.";
  return "";
}

// ---------- Artist portfolio details (all optional) ----------
export function validateTagline(text) {
  if (text.length > 120) return "The one-line introduction must be 120 characters or fewer.";
  return "";
}

export function validateJourney(text) {
  if (text.length > 3000) return "Your creative journey must be 3000 characters or fewer.";
  return "";
}

export function validateInspirations(text) {
  if (text.length > 600) return "Inspirations must be 600 characters or fewer.";
  return "";
}

export function validateAchievements(text) {
  if (text.length > 1000) return "Achievements must be 1000 characters or fewer.";
  return "";
}

export function validateYearsActive(value) {
  if (value === "" || value === null || value === undefined) return "";
  const number = Number(value);
  if (!Number.isInteger(number) || number < 0 || number > 80) return "Years creating art must be a whole number from 0 to 80.";
  return "";
}

export function validateCommissionNote(text) {
  if (text.length > 500) return "The commission note must be 500 characters or fewer.";
  return "";
}

export function validateStartingPrice(value) {
  if (value === "" || value === null || value === undefined) return "";
  const number = Number(value);
  if (Number.isNaN(number)) return "Starting price must be a number.";
  if (number < 0 || number > 1000000) return "Starting price must be between 0 and 1,000,000.";
  return "";
}

export function validateTurnaroundDays(value) {
  if (value === "" || value === null || value === undefined) return "";
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1 || number > 365) return "Turnaround must be a whole number of days from 1 to 365.";
  return "";
}


// ---------- Seller application: shop details ----------
export const MAX_SAMPLE_IMAGES = 3;
const SAMPLE_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

// 1 to 3 photos of the applicant's own work (images only, up to 5 MB each).
export function validateSampleFiles(files) {
  if (!files || files.length === 0) return "Please add at least one photo of your work.";
  if (files.length > MAX_SAMPLE_IMAGES) return "You can add up to " + MAX_SAMPLE_IMAGES + " photos.";
  for (const file of files) {
    if (!SAMPLE_IMAGE_TYPES.includes(file.type)) return "Sample photos must be JPG, PNG or WebP.";
    if (file.size > MAX_IMAGE_SIZE_MB * 1024 * 1024) return "Each photo must be " + MAX_IMAGE_SIZE_MB + " MB or smaller.";
  }
  return "";
}

export function validateAdultConfirmation(checked) {
  if (!checked) return "You must be 18 or older to apply. If you are younger, ask a parent or guardian to apply for you.";
  return "";
}
