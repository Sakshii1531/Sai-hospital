import { Camera, ImagePlus, Trash2 } from 'lucide-react';
import { useId, useState } from 'react';

import { ImageCropper } from '@/components/media';
import { Alert, Avatar, Modal } from '@/components/ui';
import { useSetMyPhoto } from '@/features/auth';
import { readAsDataUrl } from '@/lib/crop';
import { mediaUrl } from '@/lib/media';
import type { User } from '@/types/api';

/** Largest file the server accepts after cropping, and the largest original one may pick. */
const PHOTO_MAX_MB = 2;
const SOURCE_MAX_MB = 10;
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/**
 * The patient's photo with a camera button: pick an image, crop it to a circle, and it is
 * uploaded right away. Also lets them remove it.
 */
export function ProfilePhoto({ user }: { user: User }) {
  const inputId = useId();
  const setPhoto = useSetMyPhoto();
  const [original, setOriginal] = useState<{ name: string; src: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const photoUrl = mediaUrl(user.photoUrl);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    if (!PHOTO_TYPES.includes(file.type)) return setError('Choose a JPG, PNG or WebP image.');
    if (file.size > SOURCE_MAX_MB * 1024 * 1024) {
      return setError(`Choose an image of ${SOURCE_MAX_MB} MB or smaller.`);
    }
    try {
      setError(null);
      setOriginal({ name: file.name, src: await readAsDataUrl(file) });
    } catch {
      setError('This file could not be read. Try another one.');
    }
  };

  const upload = (file: File | null) =>
    setPhoto.mutate(file, {
      onSuccess: () => setOriginal(null),
      onError: () =>
        setError(file ? 'The photo could not be uploaded. Please try again.' : 'Could not remove the photo.'),
    });

  return (
    <div className="flex flex-col items-center gap-2">
      <div className="relative">
        <Avatar
          name={user.name}
          src={photoUrl}
          size="xl"
          className="size-24 text-2xl ring-4 ring-white shadow-md"
        />
        <label
          htmlFor={inputId}
          title={photoUrl ? 'Change photo' : 'Add a photo'}
          className="absolute -right-1 -bottom-1 flex size-9 cursor-pointer items-center justify-center rounded-full bg-brand-600 text-white shadow-md ring-2 ring-white transition-colors hover:bg-brand-700 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-brand-500"
        >
          <Camera className="size-4" aria-hidden="true" />
          <span className="sr-only">{photoUrl ? 'Change photo' : 'Add a photo'}</span>
          <input
            id={inputId}
            type="file"
            accept={PHOTO_TYPES.join(',')}
            className="sr-only"
            onChange={(e) => {
              void pick(e.target.files?.[0]);
              e.target.value = ''; // allow picking the same file again
            }}
          />
        </label>
      </div>
      {photoUrl ? (
        <button
          type="button"
          disabled={setPhoto.isPending}
          onClick={() => {
            if (window.confirm('Remove your profile photo?')) upload(null);
          }}
          className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-red-700 disabled:opacity-60"
        >
          <Trash2 className="size-3.5" aria-hidden="true" />
          Remove photo
        </button>
      ) : (
        <label
          htmlFor={inputId}
          className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-brand-700 hover:text-brand-800"
        >
          <ImagePlus className="size-3.5" aria-hidden="true" />
          Add a photo
        </label>
      )}
      {error && !original && (
        <Alert tone="error" className="max-w-56 text-xs">
          {error}
        </Alert>
      )}

      <Modal
        open={original !== null}
        onClose={() => !setPhoto.isPending && setOriginal(null)}
        title="Profile photo"
      >
        {original && (
          <div className="space-y-3">
            <ImageCropper
              src={original.src}
              fileName={original.name}
              view={{ width: 240, height: 240 }}
              output={{ width: 512, height: 512 }}
              guide="circle"
              maxBytes={PHOTO_MAX_MB * 1024 * 1024}
              title="Crop your photo"
              hint="Drag the photo so your face sits inside the circle, and zoom if needed."
              applyLabel="Save photo"
              busy={setPhoto.isPending}
              onCancel={() => setOriginal(null)}
              onApply={({ file }) => upload(file)}
            />
            {error && <Alert tone="error">{error}</Alert>}
          </div>
        )}
      </Modal>
    </div>
  );
}
