import { describe, expect, it } from 'vitest';

import { centredOffset, clampOffset, coverScale, sourceSquare, zoomAroundCentre } from './crop';

const VIEW = 200;

describe('photo crop geometry', () => {
  // A landscape 800×400 photo: covers a 200px square at scale 0.5 (shown as 400×200).
  const scale = coverScale(800, 400, VIEW);

  it('scales the shorter side to fill the viewport', () => {
    expect(scale).toBe(0.5);
    expect(coverScale(400, 800, VIEW)).toBe(0.5);
  });

  it('starts centred and crops the middle square', () => {
    const offset = centredOffset(800, 400, scale, VIEW);
    expect(offset).toEqual({ x: -100, y: 0 });
    expect(sourceSquare(offset, scale, VIEW)).toEqual({ x: 200, y: 0, size: 400 });
  });

  it('never drags the image off an edge', () => {
    expect(clampOffset({ x: 50, y: 30 }, 800, 400, scale, VIEW)).toEqual({ x: 0, y: 0 });
    expect(clampOffset({ x: -500, y: -30 }, 800, 400, scale, VIEW)).toEqual({ x: -200, y: 0 });
  });

  it('zooms around the centre of the viewport', () => {
    const offset = centredOffset(800, 400, scale, VIEW); // centre shows image point (400, 200)
    const zoomed = zoomAroundCentre(offset, scale, 1, VIEW);
    expect(zoomed).toEqual({ x: -300, y: -100 });
    // Still centred on the same image point, now showing a 200px square of it
    expect(sourceSquare(zoomed, 1, VIEW)).toEqual({ x: 300, y: 100, size: 200 });
  });
});
