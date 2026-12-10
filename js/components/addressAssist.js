// ============================================================
// Helpers shared by every address form (checkout and My Addresses on the profile):
//  * the Philippine province dropdown
//  * the postal code filled in automatically from PHLPost's list once the province and city are known
//  * "Use my current location" (GPS), which fills in the street, city, province and postal code
// The person can always change what was filled in.
// ============================================================
import { PROVINCE_GROUPS } from "../config/philippines.js";
import { loadPostalData, findPostalOptions, findProvincesForCity, matchProvince } from "../utils/phPostal.js";
import { getCurrentPosition, reverseGeocode, describeLocationProblem } from "../utils/geolocation.js";
import { validatePostalCode } from "../utils/validators.js";

// Metro Manila, then Luzon, Visayas and Mindanao
export function fillProvinceOptions(select) {
  PROVINCE_GROUPS.forEach((group) => {
    const optgroup = document.createElement("optgroup");
    optgroup.label = group.label;
    group.options.forEach((option) => {
      const element = document.createElement("option");
      element.value = option.value;
      element.textContent = option.label;
      optgroup.appendChild(element);
    });
    select.appendChild(optgroup);
  });
}

// fields: { addressLine, city, province, postalCode }, each { input, error } like the page already has.
// elements: gpsButton, gpsStatus, postalHelp (a <p>), postalChoice (a <select>).
// onFilled(): called after something was filled in for the person, so the page can clear old error messages.
export function setupAddressAssist({ fields, gpsButton, gpsStatus, postalHelp, postalChoice, onFilled }) {
  const street = fields.addressLine.input;
  const city = fields.city.input;
  const province = fields.province.input;
  const postal = fields.postalCode.input;
  let lookupId = 0; // a newer lookup makes an older, slower one stop

  function setHelp(text) {
    postalHelp.textContent = text;
    postalHelp.hidden = !text;
  }

  // fromList=false means the person picked it themselves, so it is never replaced behind their back
  function setPostal(zip, fromList = true) {
    postal.value = zip;
    postal.dataset.auto = fromList ? "1" : ""; // "1" = filled in for the person (they can still type over it)
    postal.removeAttribute("aria-invalid");
    fields.postalCode.error.textContent = "";
  }

  function hideChoice() {
    postalChoice.hidden = true;
    postalChoice.replaceChildren();
  }

  function showChoice(options) {
    postalChoice.replaceChildren(new Option("Choose your area...", ""));
    options.forEach((option) => {
      const text = option.zip + (option.label ? " - " + option.label : "");
      postalChoice.appendChild(new Option(text.length > 70 ? text.slice(0, 67) + "..." : text, option.zip));
    });
    postalChoice.value = options.some((option) => option.zip === postal.value) ? postal.value : "";
    postalChoice.hidden = false;
  }

  // Looks up the postal code for the province + city now in the form.
  async function refreshPostal() {
    const id = ++lookupId;
    const data = await loadPostalData();
    if (id !== lookupId) return;
    hideChoice();
    setHelp("");

    const found = data && province.value && city.value.trim()
      ? findPostalOptions(data, province.value, city.value, street.value)
      : null;
    // A code we filled in earlier for another city/province must not stay behind
    if (postal.dataset.auto === "1" && (!found || !found.options.some((option) => option.zip === postal.value))) {
      postal.value = "";
      postal.dataset.auto = "";
    }
    if (!found) return;

    const mayFill = !postal.value.trim() || postal.dataset.auto === "1";
    if (found.options.length === 1) {
      if (mayFill) setPostal(found.options[0].zip);
      if (postal.value === found.options[0].zip) {
        setHelp("Postal code " + postal.value + " filled in for " + found.cityName + " from the PHLPost list. Please check it.");
      }
    } else {
      showChoice(found.options);
      if (found.narrowed && mayFill) setPostal(found.options[0].zip);
      setHelp(found.narrowed
        ? "Postal code " + postal.value + " matches your barangay. Please check it, or choose another area below."
        : found.cityName + " has several postal codes. Choose your area below, or type your own.");
    }
  }

  postal.addEventListener("input", () => { postal.dataset.auto = ""; });
  postalChoice.addEventListener("change", () => {
    if (postalChoice.value) {
      setPostal(postalChoice.value, false);
      setHelp("Postal code " + postalChoice.value + " selected. Please check it.");
      if (onFilled) onFilled();
    }
  });
  city.addEventListener("change", refreshPostal);
  province.addEventListener("change", refreshPostal);
  street.addEventListener("change", () => { if (!postalChoice.hidden) refreshPostal(); }); // the barangay can pick the code

  // ----- Use my current location -----
  function setStatus(text, isError) {
    gpsStatus.textContent = text;
    gpsStatus.hidden = !text;
    gpsStatus.classList.toggle("is-error", Boolean(isError));
    gpsStatus.setAttribute("role", isError ? "alert" : "status");
  }

  async function useMyLocation() {
    gpsButton.disabled = true;
    setStatus("Finding your location...");
    try {
      const position = await getCurrentPosition();
      setStatus("Looking up your address...");
      const place = await reverseGeocode(position.latitude, position.longitude);
      if (place.countryCode && place.countryCode !== "ph") throw { code: "OUTSIDE_PH" };

      const data = await loadPostalData();
      let foundProvince = matchProvince(place.provinceCandidates);
      if (!foundProvince && data) {
        const guesses = findProvincesForCity(data, place.city);
        if (guesses.length === 1) foundProvince = guesses[0];
      }

      const line = [place.street, place.barangay].filter(Boolean).join(", ");
      if (line) street.value = line;
      if (place.city) city.value = place.city;
      if (foundProvince) province.value = foundProvince;
      postal.value = "";
      postal.dataset.auto = "1";
      await refreshPostal();

      // The map service's own postcode is only used when the PHLPost list had nothing better
      if (!postal.value && place.postcode && foundProvince && !validatePostalCode(place.postcode, foundProvince)) setPostal(place.postcode);
      if (!postalChoice.hidden && place.postcode && [...postalChoice.options].some((option) => option.value === place.postcode)) {
        setPostal(place.postcode);
        postalChoice.value = place.postcode;
      }
      if (onFilled) onFilled();

      const missing = [!line && "street", !place.city && "city", !foundProvince && "province"].filter(Boolean);
      const rough = position.accuracy > 2000 ? " Your location is only accurate to about " + Math.round(position.accuracy / 1000) + " km." : "";
      setStatus(missing.length
        ? "We found part of your address. Please fill in the " + missing.join(" and ") + " yourself." + rough
        : "Address filled in from your location. Please check it, especially the house number." + rough);
    } catch (error) {
      setStatus(describeLocationProblem(error), true);
    } finally {
      gpsButton.disabled = false;
    }
  }
  gpsButton.addEventListener("click", useMyLocation);

  return { refreshPostal };
}
