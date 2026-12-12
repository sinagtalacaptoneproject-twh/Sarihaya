// Opens the small option window for one artwork. Resolves to the chosen image id, or null.
import { openOptionWindow } from "./pictureWindows.js";
import { isSafeImageUrl } from "./artworkCard.js";
import { getArtworkImageUrl, getArtworkThumbUrl } from "../services/artworkService.js";
import { getOptionImages } from "../services/cartService.js";
import { formatPrice } from "../utils/formatters.js";

export function chooseOption(artwork, images, confirmLabel) {
  const safe = (url) => (isSafeImageUrl(url) ? url : "");
  const choices = getOptionImages(images).map((image, index) => ({
    id: image.id,
    url: safe(getArtworkImageUrl(image.path)),
    thumb: safe(getArtworkThumbUrl(image)),
    name: image.alt_text || "Option " + (index + 1),
  }));
  const cover = images[0] && { url: safe(getArtworkImageUrl(images[0].path)), alt: images[0].alt_text || artwork.title };
  return openOptionWindow({ title: artwork.title, price: formatPrice(artwork.price), cover, choices, confirmLabel });
}
