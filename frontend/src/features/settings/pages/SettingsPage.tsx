import { ImagePlus, Trash2, UserRound } from 'lucide-react';
import { useId, useState } from 'react';

import { QueryState } from '@/components/feedback';
import { ImageCropper } from '@/components/media';
import { Alert, Button, PageHeader, buttonStyles } from '@/components/ui';
import { getErrorMessage } from '@/lib/api-error';
import { cn } from '@/lib/cn';
import { readAsDataUrl } from '@/lib/crop';
import { mediaUrl } from '@/lib/media';

import {
  HERO_IMAGE_MAX_MB,
  HERO_IMAGE_SOURCE_MAX_MB,
  HERO_IMAGE_TYPES,
  useSetHeroImage,
  useSiteSettings,
} from '../api';
import { AppointmentRulesCard } from '../components/AppointmentRulesCard';
import { BrandingCard } from '../components/BrandingCard';
import { FollowUpRulesCard } from '../components/FollowUpRulesCard';
import { LabRulesCard } from '../components/LabRulesCard';
import { ContactsCard } from '../components/ContactsCard';
import { SocialLinksCard } from '../components/SocialLinksCard';
import { WebsiteTextCard } from '../components/WebsiteTextCard';

export function SettingsPage() {
  const query = useSiteSettings();
  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings"
        description="Branding, contacts, chat, appointment and lab rules, and what visitors see on the hospital website."
      />
      <QueryState query={query}>
        {(settings) => (
          <div className="space-y-6">
            <BrandingCard settings={settings} />
            <WebsiteTextCard settings={settings} />
            <ContactsCard settings={settings} />
            <AppointmentRulesCard settings={settings} />
            <FollowUpRulesCard settings={settings} />
            <LabRulesCard settings={settings} />
            <SocialLinksCard settings={settings} />
            <HeroImageCard url={mediaUrl(settings.heroImageUrl)} />
          </div>
        )}
      </QueryState>
    </div>
  );
}

/** Crop frame on screen and the saved size: a 4:5 portrait, like the banner's doctor. */
const CROP_VIEW = { width: 240, height: 300 };
const CROP_OUTPUT = { width: 1000, height: 1250 };

/**
 * Picture on the home page banner. A chosen file opens a cropper first; the cropped picture is
 * uploaded on "Crop & upload". Cut-outs keep their transparent background.
 */
function HeroImageCard({ url }: { url?: string }) {
  const inputId = useId();
  const setImage = useSetHeroImage();
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const [cropping, setCropping] = useState<{ name: string; src: string; type: string } | null>(null);

  const pick = async (file: File) => {
    if (!HERO_IMAGE_TYPES.includes(file.type)) {
      return setMessage({ tone: 'error', text: 'Choose a JPG, PNG or WebP image.' });
    }
    if (file.size > HERO_IMAGE_SOURCE_MAX_MB * 1024 * 1024) {
      return setMessage({
        tone: 'error',
        text: `Choose an image of ${HERO_IMAGE_SOURCE_MAX_MB} MB or smaller.`,
      });
    }
    try {
      setMessage(null);
      setCropping({ name: file.name, src: await readAsDataUrl(file), type: file.type });
    } catch {
      setMessage({ tone: 'error', text: 'This file could not be read. Try another one.' });
    }
  };

  const save = (file: File | null) => {
    setMessage(null);
    setImage.mutate(file, {
      onSuccess: () => {
        setCropping(null);
        setMessage({ tone: 'success', text: file ? 'Banner picture updated.' : 'Banner picture removed.' });
      },
      onError: (error) => setMessage({ tone: 'error', text: getErrorMessage(error) }),
    });
  };

  return (
    <section className="rounded-lg border border-slate-200 bg-white">
      <div className="border-b border-slate-200 px-4 py-3">
        <h2 className="text-sm font-semibold text-slate-900">Home page banner</h2>
        <p className="mt-0.5 text-sm text-slate-500">
          The doctor shown on the right of the website&apos;s main banner.
        </p>
      </div>
      {cropping ? (
        <div className="space-y-3 p-4">
          <ImageCropper
            src={cropping.src}
            fileName={cropping.name}
            view={CROP_VIEW}
            output={CROP_OUTPUT}
            // JPEGs have no transparency to keep; flattening them keeps the upload small.
            keepTransparency={cropping.type !== 'image/jpeg'}
            maxBytes={HERO_IMAGE_MAX_MB * 1024 * 1024}
            // The banner's own colours, so a cut-out's edges can be judged.
            viewportClassName="bg-gradient-to-br from-brand-600 to-brand-800"
            title="Crop banner picture"
            hint={
              <>
                Drag and zoom so the person fills the frame from the waist or chest up. The bottom edge of the
                frame is where the picture meets the bottom of the banner.
              </>
            }
            applyLabel="Crop & upload"
            busy={setImage.isPending}
            onCancel={() => {
              setCropping(null);
              setMessage(null);
            }}
            onApply={({ file }) => save(file)}
          />
          {message && <Alert tone={message.tone}>{message.text}</Alert>}
        </div>
      ) : (
        <div className="grid gap-6 p-4 md:grid-cols-[minmax(0,22rem)_1fr]">
          {/* Preview on the banner's own background, so transparency and framing can be judged. */}
          <div className="relative flex aspect-[4/3] items-end justify-center overflow-hidden rounded-lg bg-gradient-to-br from-brand-600 to-brand-800">
            <div
              className="absolute top-1/2 left-1/2 size-56 -translate-1/2 rounded-full bg-white/10"
              aria-hidden="true"
            />
            {url ? (
              <img
                src={url}
                alt="Current banner picture"
                className="relative h-[92%] w-auto object-contain object-bottom"
              />
            ) : (
              <span className="relative mb-auto flex flex-1 flex-col items-center self-center pt-16 text-sm text-brand-100">
                <UserRound className="mb-2 size-10" aria-hidden="true" />
                No picture yet
              </span>
            )}
          </div>
          <div className="space-y-4">
            <ul className="list-disc space-y-1 pl-5 text-sm text-slate-600">
              <li>A portrait cut-out (PNG or WebP with a transparent background) looks best.</li>
              <li>After choosing a file you can crop and zoom it before it is uploaded.</li>
              <li>At least 900 px tall. JPG, PNG or WebP, up to {HERO_IMAGE_SOURCE_MAX_MB} MB.</li>
            </ul>
            <div className="flex flex-wrap gap-2">
              <label
                htmlFor={inputId}
                className={cn(
                  buttonStyles({ variant: 'secondary' }),
                  'cursor-pointer',
                  setImage.isPending && 'pointer-events-none opacity-60',
                )}
              >
                <ImagePlus className="size-4" aria-hidden="true" />
                {url ? 'Replace picture' : 'Upload picture'}
              </label>
              <input
                id={inputId}
                type="file"
                accept={HERO_IMAGE_TYPES.join(',')}
                className="sr-only"
                disabled={setImage.isPending}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = ''; // allow picking the same file again
                  if (file) void pick(file);
                }}
              />
              {url && (
                <Button variant="ghost" isLoading={setImage.isPending} onClick={() => save(null)}>
                  <Trash2 className="size-4" aria-hidden="true" />
                  Remove
                </Button>
              )}
            </div>
            {message && <Alert tone={message.tone}>{message.text}</Alert>}
          </div>
        </div>
      )}
    </section>
  );
}
