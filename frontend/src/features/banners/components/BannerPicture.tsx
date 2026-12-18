import { useState } from 'react';

import { cn } from '@/lib/cn';

/**
 * The most of a picture (as a share of its width or height) that may be cut to fill the frame.
 * 3:2 artwork in the 2:1 frame, and 2:1 artwork in the 3:2 one, lose exactly a quarter.
 */
const MAX_CUT = 0.26;

const needsBackdrop = (picture: number, frame: number, maxCut: number) =>
  1 - Math.min(picture, frame) / Math.max(picture, frame) > maxCut;

/**
 * Some artwork was saved with plain white strips at its sides. Cloudinary cuts such a border off
 * when asked in the address; other addresses are left alone.
 */
const trimmed = (src: string | undefined) =>
  src?.replace(/^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)(?=v\d+\/)/, '$1e_trim/');

interface BannerPictureProps {
  src: string | undefined;
  /** The frame's width ÷ height. The parent sets the size; this fills it. */
  frameRatio: number;
  /** The share of the picture that may be cut before it is shown whole instead. */
  maxCut?: number;
  alt: string;
  loading?: 'eager' | 'lazy';
}

/**
 * (The tiny scale hides the hairline of border that trimming leaves.) Fills its (positioned) parent edge to edge. Anything cut comes off the bottom or the sides, never
 * the top, so heads stay in the picture. A picture of a very different shape is shown whole
 * instead, over a dark brand gradient tinted with a soft blurred copy of itself.
 */
export function BannerPicture({
  src: original,
  frameRatio,
  maxCut = MAX_CUT,
  alt,
  loading,
}: BannerPictureProps) {
  const [untrimmable, setUntrimmable] = useState<string>();
  const src = untrimmable === original ? original : trimmed(original);
  const [loaded, setLoaded] = useState<{ src?: string; ratio: number } | null>(null);
  const whole = loaded !== null && loaded.src === src && needsBackdrop(loaded.ratio, frameRatio, maxCut);
  return (
    <>
      <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-br from-brand-700 to-brand-800" />
      {whole && (
        <img
          src={src}
          alt=""
          aria-hidden="true"
          draggable={false}
          className="absolute inset-0 size-full scale-150 object-cover opacity-40 blur-2xl"
        />
      )}
      <img
        src={src}
        alt={alt}
        loading={loading}
        draggable={false}
        onError={() => {
          if (src !== original) setUntrimmable(original);
        }}
        onLoad={({ currentTarget: img }) => {
          if (img.naturalHeight > 0) setLoaded({ src, ratio: img.naturalWidth / img.naturalHeight });
        }}
        className={cn(
          'absolute inset-0 size-full',
          whole ? 'object-contain' : 'origin-top scale-[1.006] object-cover object-top',
        )}
      />
    </>
  );
}
