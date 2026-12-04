/**
 * Geometry for the square photo cropper. The image is shown inside a square viewport of
 * `view` px; `offset` is the image's top-left corner relative to the viewport, and `scale`
 * maps image pixels to screen pixels. The image always covers the whole viewport.
 */

export interface Point {
  x: number;
  y: number;
}

/** Smallest scale at which the image still covers the viewport (zoom = 1). */
export const coverScale = (width: number, height: number, view: number) =>
  Math.max(view / width, view / height);

/** Keeps the image covering the viewport: no empty edges. */
export function clampOffset(offset: Point, width: number, height: number, scale: number, view: number) {
  return {
    x: Math.min(0, Math.max(view - width * scale, offset.x)),
    y: Math.min(0, Math.max(view - height * scale, offset.y)),
  };
}

/** Image centred in the viewport. */
export const centredOffset = (width: number, height: number, scale: number, view: number) => ({
  x: (view - width * scale) / 2,
  y: (view - height * scale) / 2,
});

/** New offset after zooming from `from` to `to`, keeping the viewport's centre on the same spot. */
export function zoomAroundCentre(offset: Point, from: number, to: number, view: number) {
  const cx = (view / 2 - offset.x) / from;
  const cy = (view / 2 - offset.y) / from;
  return { x: view / 2 - cx * to, y: view / 2 - cy * to };
}

/** The square of the original image (in image pixels) that the viewport shows. */
export const sourceSquare = (offset: Point, scale: number, view: number) => ({
  // `+ 0` turns -0 into 0
  x: -offset.x / scale + 0,
  y: -offset.y / scale + 0,
  size: view / scale,
});
