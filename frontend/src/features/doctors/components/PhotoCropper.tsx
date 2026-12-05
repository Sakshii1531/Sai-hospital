import { ImageCropper, type CroppedImage } from '@/components/media';

import { PHOTO_MAX_MB } from '../api';

export type CroppedPhoto = CroppedImage;

/**
 * Square cropper with a round guide (photos show as circles in the app); the result is
 * 512×512. JPEGs stay JPEG; PNG/WebP cut-outs keep their transparent background, so the
 * website's doctor cards can show the doctor standing out of the card.
 */
export function PhotoCropper(props: {
  /** Data URL of the original image. */
  src: string;
  fileName: string;
  onCancel: () => void;
  onApply: (photo: CroppedPhoto) => void;
}) {
  return (
    <ImageCropper
      {...props}
      view={{ width: 240, height: 240 }}
      output={{ width: 512, height: 512 }}
      guide="circle"
      keepTransparency={!props.src.startsWith('data:image/jpeg')}
      maxBytes={PHOTO_MAX_MB * 1024 * 1024}
      // Checkerboard, so a transparent background is visible while cropping.
      viewportClassName="bg-[conic-gradient(#e2e8f0_25%,#f8fafc_0_50%,#e2e8f0_0_75%,#f8fafc_0)] bg-[length:16px_16px]"
      title="Crop photo"
      hint="Drag the photo so the face sits inside the circle. Zoom in if it looks small. On the website, a cut-out (PNG with a transparent background) looks best."
    />
  );
}
