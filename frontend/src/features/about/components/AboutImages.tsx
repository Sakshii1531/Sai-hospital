import { ArrowLeft, ArrowRight, ImageIcon, ImagePlus, Trash2 } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';

import { ImageCropper } from '@/components/media';
import { Alert, Button, buttonStyles } from '@/components/ui';
import { getErrorMessage } from '@/lib/api-error';
import { cn } from '@/lib/cn';
import { readAsDataUrl } from '@/lib/crop';
import { mediaUrl } from '@/lib/media';
import type { AboutPage } from '@/types/api';

import {
  ABOUT_GALLERY_MAX,
  ABOUT_IMAGE_MAX_MB,
  ABOUT_IMAGE_TYPES,
  useAddAboutPhoto,
  useRemoveAboutPhoto,
  useReorderAboutPhotos,
  useSetStoryImage,
  useUpdateAboutPhoto,
} from '../api';

/** Largest file the cropper opens; the cropped result must still fit ABOUT_IMAGE_MAX_MB. */
const SOURCE_MAX_MB = 20;
/** Every About us picture is a 4:3 landscape. */
const CROP_VIEW = { width: 320, height: 240 };
const CROP_OUTPUT = { width: 1200, height: 900 };

type Message = { tone: 'error' | 'success'; text: string } | null;
type Picked = { name: string; src: string; type: string };

/** A file input styled as a button, that checks the file and reads it for the cropper. */
function PickImageButton({
  label,
  disabled,
  onPicked,
  onError,
}: {
  label: string;
  disabled?: boolean;
  onPicked: (picked: Picked) => void;
  onError: (text: string) => void;
}) {
  const inputId = useId();
  const pick = async (file: File) => {
    if (!ABOUT_IMAGE_TYPES.includes(file.type)) return onError('Choose a JPG, PNG or WebP image.');
    if (file.size > SOURCE_MAX_MB * 1024 * 1024) {
      return onError(`Choose an image of ${SOURCE_MAX_MB} MB or smaller.`);
    }
    try {
      onPicked({ name: file.name, src: await readAsDataUrl(file), type: file.type });
    } catch {
      onError('This file could not be read. Try another one.');
    }
  };
  return (
    <>
      <label
        htmlFor={inputId}
        className={cn(
          buttonStyles({ variant: 'secondary' }),
          'cursor-pointer',
          disabled && 'pointer-events-none opacity-60',
        )}
      >
        <ImagePlus className="size-4" aria-hidden="true" />
        {label}
      </label>
      <input
        id={inputId}
        type="file"
        accept={ABOUT_IMAGE_TYPES.join(',')}
        className="sr-only"
        disabled={disabled}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = ''; // allow picking the same file again
          if (file) void pick(file);
        }}
      />
    </>
  );
}

function Cropper({
  picked,
  title,
  busy,
  onCancel,
  onApply,
}: {
  picked: Picked;
  title: string;
  busy: boolean;
  onCancel: () => void;
  onApply: (file: File) => void;
}) {
  return (
    <ImageCropper
      src={picked.src}
      fileName={picked.name}
      view={CROP_VIEW}
      output={CROP_OUTPUT}
      keepTransparency={picked.type !== 'image/jpeg'}
      maxBytes={ABOUT_IMAGE_MAX_MB * 1024 * 1024}
      title={title}
      hint="Drag and zoom to frame the picture. It is shown in this 4:3 shape on the page."
      applyLabel="Crop & upload"
      busy={busy}
      onCancel={onCancel}
      onApply={({ file }) => onApply(file)}
    />
  );
}

function Card({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <section className="rounded-lg border border-slate-200 bg-white">
      <div className="border-b border-slate-200 px-4 py-3">
        <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
        <p className="mt-0.5 text-sm text-slate-500">{description}</p>
      </div>
      <div className="space-y-4 p-4">{children}</div>
    </section>
  );
}

/** The picture beside "Our story". */
export function StoryImageCard({ url }: { url?: string }) {
  const setImage = useSetStoryImage();
  const [message, setMessage] = useState<Message>(null);
  const [picked, setPicked] = useState<Picked | null>(null);

  const save = (file: File | null) => {
    setMessage(null);
    setImage.mutate(file, {
      onSuccess: () => {
        setPicked(null);
        setMessage({ tone: 'success', text: file ? 'Story picture updated.' : 'Story picture removed.' });
      },
      onError: (error) => setMessage({ tone: 'error', text: getErrorMessage(error) }),
    });
  };

  return (
    <Card
      title="Story picture"
      description="Shown beside “Our story”, e.g. the hospital building or its founders."
    >
      {picked ? (
        <Cropper
          picked={picked}
          title="Crop story picture"
          busy={setImage.isPending}
          onCancel={() => setPicked(null)}
          onApply={save}
        />
      ) : (
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex aspect-[4/3] w-48 items-center justify-center overflow-hidden rounded-lg bg-slate-100">
            {url ? (
              <img src={mediaUrl(url)} alt="Current story picture" className="size-full object-cover" />
            ) : (
              <ImageIcon className="size-8 text-slate-400" aria-hidden="true" />
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <PickImageButton
              label={url ? 'Replace picture' : 'Upload picture'}
              disabled={setImage.isPending}
              onPicked={(p) => {
                setMessage(null);
                setPicked(p);
              }}
              onError={(text) => setMessage({ tone: 'error', text })}
            />
            {url && (
              <Button variant="ghost" isLoading={setImage.isPending} onClick={() => save(null)}>
                <Trash2 className="size-4" aria-hidden="true" />
                Remove
              </Button>
            )}
          </div>
        </div>
      )}
      {message && <Alert tone={message.tone}>{message.text}</Alert>}
    </Card>
  );
}

/** Photos of the hospital: add, caption, reorder, remove. */
export function GalleryCard({ gallery }: { gallery: AboutPage['gallery'] }) {
  const add = useAddAboutPhoto();
  const reorder = useReorderAboutPhotos();
  const [message, setMessage] = useState<Message>(null);
  const [picked, setPicked] = useState<Picked | null>(null);
  const full = gallery.length >= ABOUT_GALLERY_MAX;

  const upload = (file: File) => {
    setMessage(null);
    add.mutate(
      { file },
      {
        onSuccess: () => {
          setPicked(null);
          setMessage({ tone: 'success', text: 'Photo added. You can give it a caption below.' });
        },
        onError: (error) => setMessage({ tone: 'error', text: getErrorMessage(error) }),
      },
    );
  };

  const moveTo = (from: number, to: number) => {
    const ids = gallery.map((g) => g.id);
    const [moved] = ids.splice(from, 1);
    ids.splice(to, 0, moved!);
    reorder.mutate(ids, { onError: (error) => setMessage({ tone: 'error', text: getErrorMessage(error) }) });
  };

  return (
    <Card
      title="Photo gallery"
      description={`Infrastructure and facilities: wards, theatres, equipment. Up to ${ABOUT_GALLERY_MAX} photos.`}
    >
      {picked ? (
        <Cropper
          picked={picked}
          title="Crop photo"
          busy={add.isPending}
          onCancel={() => setPicked(null)}
          onApply={upload}
        />
      ) : (
        <>
          {gallery.length === 0 ? (
            <p className="text-sm text-slate-500">No photos yet: the gallery is hidden on the page.</p>
          ) : (
            <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {gallery.map((photo, index) => (
                <GalleryItem
                  key={photo.id}
                  photo={photo}
                  isFirst={index === 0}
                  isLast={index === gallery.length - 1}
                  moving={reorder.isPending}
                  onMove={(step) => moveTo(index, index + step)}
                  onError={(text) => setMessage({ tone: 'error', text })}
                />
              ))}
            </ul>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <PickImageButton
              label="Add photo"
              disabled={full || add.isPending}
              onPicked={(p) => {
                setMessage(null);
                setPicked(p);
              }}
              onError={(text) => setMessage({ tone: 'error', text })}
            />
            <span className="text-sm text-slate-500">
              {gallery.length} of {ABOUT_GALLERY_MAX}
              {full && ' · remove a photo to add another'}
            </span>
          </div>
        </>
      )}
      {message && <Alert tone={message.tone}>{message.text}</Alert>}
    </Card>
  );
}

function GalleryItem({
  photo,
  isFirst,
  isLast,
  moving,
  onMove,
  onError,
}: {
  photo: AboutPage['gallery'][number];
  isFirst: boolean;
  isLast: boolean;
  moving: boolean;
  onMove: (step: -1 | 1) => void;
  onError: (text: string) => void;
}) {
  const update = useUpdateAboutPhoto();
  const remove = useRemoveAboutPhoto();
  const [caption, setCaption] = useState(photo.caption ?? '');
  const changed = caption.trim() !== (photo.caption ?? '');

  const saveCaption = () =>
    update.mutate(
      { id: photo.id, caption: caption.trim() },
      { onError: (error) => onError(getErrorMessage(error)) },
    );

  return (
    <li className="overflow-hidden rounded-lg border border-slate-200">
      <img src={mediaUrl(photo.url)} alt={photo.caption ?? ''} className="aspect-[4/3] w-full object-cover" />
      <div className="space-y-2 p-3">
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (changed) saveCaption();
          }}
        >
          <input
            aria-label="Caption"
            placeholder="Caption (optional)"
            maxLength={120}
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            className="h-9 min-w-0 flex-1 rounded-md border border-slate-300 px-2.5 text-sm focus:border-brand-500 focus:ring-2 focus:ring-brand-100 focus:outline-none"
          />
          {changed && (
            <Button type="submit" size="sm" isLoading={update.isPending}>
              Save
            </Button>
          )}
        </form>
        <div className="flex items-center justify-between">
          <div className="flex gap-0.5">
            <Button
              variant="ghost"
              size="sm"
              aria-label="Move earlier"
              disabled={isFirst || moving}
              onClick={() => onMove(-1)}
            >
              <ArrowLeft className="size-4" aria-hidden="true" />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              aria-label="Move later"
              disabled={isLast || moving}
              onClick={() => onMove(1)}
            >
              <ArrowRight className="size-4" aria-hidden="true" />
            </Button>
          </div>
          <Button
            variant="ghost"
            size="sm"
            isLoading={remove.isPending}
            onClick={() => {
              if (window.confirm('Remove this photo from the About us page?')) {
                remove.mutate(photo.id, { onError: (error) => onError(getErrorMessage(error)) });
              }
            }}
          >
            <Trash2 className="size-4" aria-hidden="true" />
            Remove
          </Button>
        </div>
      </div>
    </li>
  );
}
