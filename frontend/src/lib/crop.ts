/**
 * Geometry for the image croppers. The image is shown inside a rectangular viewport (`view`,
 * in screen px); `offset` is the image's top-left corner relative to the viewport, and `scale`
 * maps image pixels to screen pixels. The image always covers the whole viewport.
 */

export interface Point {
  x: number;
  y: number;
}

export interface Size {
  width: number;
  height: number;
}

/** Smallest scale at which the image still covers the viewport (zoom = 1). */
export const coverScale = (image: Size, view: Size) =>
  Math.max(view.width / image.width, view.height / image.height);

/** Largest scale at which the whole image fits inside the viewport (for logos). */
export const containScale = (image: Size, view: Size) =>
  Math.min(view.width / image.width, view.height / image.height);

/**
 * Keeps the image covering the viewport (no empty edges). Smaller than the viewport on a side
 * (zoomed out to fit), it stays inside it on that side instead.
 */
export function clampOffset(offset: Point, image: Size, scale: number, view: Size) {
  const axis = (value: number, viewSize: number, imageSize: number) => {
    const room = viewSize - imageSize * scale;
    return Math.min(Math.max(0, room), Math.max(Math.min(0, room), value));
  };
  return { x: axis(offset.x, view.width, image.width), y: axis(offset.y, view.height, image.height) };
}

/** Image centred in the viewport. */
export const centredOffset = (image: Size, scale: number, view: Size) => ({
  x: (view.width - image.width * scale) / 2,
  y: (view.height - image.height * scale) / 2,
});

/** New offset after zooming from `from` to `to`, keeping the viewport's centre on the same spot. */
export function zoomAroundCentre(offset: Point, from: number, to: number, view: Size) {
  const cx = (view.width / 2 - offset.x) / from;
  const cy = (view.height / 2 - offset.y) / from;
  return { x: view.width / 2 - cx * to, y: view.height / 2 - cy * to };
}

/** The rectangle of the original image (in image pixels) that the viewport shows. */
export const sourceRect = (offset: Point, scale: number, view: Size) => ({
  // `+ 0` turns -0 into 0
  x: -offset.x / scale + 0,
  y: -offset.y / scale + 0,
  width: view.width / scale,
  height: view.height / scale,
});

/** Reads a picked file as a data URL, for the cropper. */
export const readAsDataUrl = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
