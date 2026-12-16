import { describe, expect, it } from 'vitest';

import { centredOffset, clampOffset, containScale, coverScale, sourceRect, zoomAroundCentre } from './crop';

const SQUARE = { width: 200, height: 200 };
const PHOTO = { width: 800, height: 400 };

describe('crop geometry, square viewport', () => {
  // A landscape 800×400 photo: covers a 200px square at scale 0.5 (shown as 400×200).
  const scale = coverScale(PHOTO, SQUARE);

  it('scales the shorter side to fill the viewport', () => {
    expect(scale).toBe(0.5);
    expect(coverScale({ width: 400, height: 800 }, SQUARE)).toBe(0.5);
  });

  it('starts centred and crops the middle square', () => {
    const offset = centredOffset(PHOTO, scale, SQUARE);
    expect(offset).toEqual({ x: -100, y: 0 });
    expect(sourceRect(offset, scale, SQUARE)).toEqual({ x: 200, y: 0, width: 400, height: 400 });
  });

  it('never drags the image off an edge', () => {
    expect(clampOffset({ x: 50, y: 30 }, PHOTO, scale, SQUARE)).toEqual({ x: 0, y: 0 });
    expect(clampOffset({ x: -500, y: -30 }, PHOTO, scale, SQUARE)).toEqual({ x: -200, y: 0 });
  });

  it('zooms around the centre of the viewport', () => {
    const offset = centredOffset(PHOTO, scale, SQUARE); // centre shows image point (400, 200)
    const zoomed = zoomAroundCentre(offset, scale, 1, SQUARE);
    expect(zoomed).toEqual({ x: -300, y: -100 });
    // Still centred on the same image point, now showing a 200px square of it
    expect(sourceRect(zoomed, 1, SQUARE)).toEqual({ x: 300, y: 100, width: 200, height: 200 });
  });
});

describe('crop geometry, portrait viewport', () => {
  // A 4:5 frame over a square 1000×1000 photo: the height decides the scale.
  const view = { width: 200, height: 250 };
  const image = { width: 1000, height: 1000 };
  const scale = coverScale(image, view);

  it('covers the taller side and crops the middle of the width', () => {
    expect(scale).toBe(0.25);
    const offset = centredOffset(image, scale, view);
    expect(offset).toEqual({ x: -25, y: 0 });
    expect(sourceRect(offset, scale, view)).toEqual({ x: 100, y: 0, width: 800, height: 1000 });
  });

  it('keeps the frame covered when moved', () => {
    expect(clampOffset({ x: 10, y: -40 }, image, scale, view)).toEqual({ x: 0, y: 0 });
    expect(clampOffset({ x: -90, y: 0 }, image, scale, view)).toEqual({ x: -50, y: 0 });
  });
});

describe('zoomed out to fit (logos)', () => {
  const view = { width: 200, height: 200 };
  const wide = { width: 800, height: 400 };
  const fit = containScale(wide, view); // 0.25: 200 × 100 on screen

  it('fits the whole image inside the frame', () => {
    expect(fit).toBe(0.25);
    expect(centredOffset(wide, fit, view)).toEqual({ x: 0, y: 50 });
  });

  it('keeps a smaller side inside the frame instead of covering it', () => {
    expect(clampOffset({ x: 0, y: -30 }, wide, fit, view)).toEqual({ x: 0, y: 0 });
    expect(clampOffset({ x: 0, y: 140 }, wide, fit, view)).toEqual({ x: 0, y: 100 });
  });
});
