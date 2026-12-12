/**
 * Real product photo for a catalogue card or a cart row, from the generated PRODUCT_IMAGES map.
 * Products without a photo (or whose photo fails to load) keep the coloured placeholder dot.
 * The dot (data-fly-src) stays in place under the photo, invisible, so the add-to-cart
 * flight starts from exactly the same spot and colour as before.
 */
import { useState } from "react";
import { PRODUCT_IMAGES, PHOTO_BG } from "./productImages";

export { PHOTO_BG };

/** The photo set for this product, and a callback that drops it when the file fails to load. */
export function useProductPhoto(id: string) {
  const [failed, setFailed] = useState(false);
  const img = failed ? undefined : PRODUCT_IMAGES[id];
  return { img, onError: () => setFailed(true) };
}

export function ProductImg({ id, alt, sizes, className, onError }: { id: string; alt: string; sizes: string; className: string; onError: () => void }) {
  const img = PRODUCT_IMAGES[id];
  if (!img) return null;
  return (
    <img
      src={img.thumb}
      srcSet={`${img.thumb} 480w, ${img.main} 1200w`}
      sizes={sizes}
      alt={alt}
      width={480}
      height={480}
      loading="lazy"
      decoding="async"
      draggable={false}
      onError={onError}
      className={className}
    />
  );
}
