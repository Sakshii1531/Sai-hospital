import { ImagePlus, Trash2 } from 'lucide-react';
import { useId, useState } from 'react';

import { ImageCropper } from '@/components/media';
import { Alert, Button, TextField, buttonStyles } from '@/components/ui';
import { getErrorMessage } from '@/lib/api-error';
import { contrastWithWhite, isHexColor, MIN_THEME_CONTRAST } from '@/lib/brand-theme';
import { cn } from '@/lib/cn';
import { readAsDataUrl } from '@/lib/crop';
import { mediaUrl } from '@/lib/media';
import type { SiteSettings } from '@/types/api';

import { HERO_IMAGE_TYPES, LOGO_MAX_MB, useSetSiteImage, useUpdateSettings } from '../api';

/** The built-in colour, shown in the picker until one is chosen. */
const DEFAULT_COLOUR = '#0f6a77';
/** Largest file the cropper opens; the cropped logo is far smaller. */
const LOGO_SOURCE_MAX_MB = 20;

type Message = { tone: 'success' | 'error'; text: string } | null;

/** The hospital's name, logo and colour: used on the website, the patient app and the admin panel. */
export function BrandingCard({ settings }: { settings: SiteSettings }) {
  return (
    <section className="rounded-lg border border-slate-200 bg-white">
      <div className="border-b border-slate-200 px-4 py-3">
        <h2 className="text-sm font-semibold text-slate-900">Branding</h2>
        <p className="mt-0.5 text-sm text-slate-500">
          Name, logo and colour of the website, app and admin panel.
        </p>
      </div>
      <div className="space-y-6 p-4">
        <LogoField url={mediaUrl(settings.logoUrl)} name={settings.hospitalName} />
        <NameAndColour settings={settings} />
      </div>
    </section>
  );
}

function LogoField({ url, name }: { url?: string; name: string }) {
  const inputId = useId();
  const setLogo = useSetSiteImage('logo');
  const [message, setMessage] = useState<Message>(null);
  const [cropping, setCropping] = useState<{ name: string; src: string; type: string } | null>(null);

  const pick = async (file: File) => {
    if (!HERO_IMAGE_TYPES.includes(file.type))
      return setMessage({ tone: 'error', text: 'Choose a PNG, JPG or WebP image.' });
    if (file.size > LOGO_SOURCE_MAX_MB * 1024 * 1024)
      return setMessage({ tone: 'error', text: `Choose an image of ${LOGO_SOURCE_MAX_MB} MB or smaller.` });
    try {
      setMessage(null);
      setCropping({ name: file.name, src: await readAsDataUrl(file), type: file.type });
    } catch {
      setMessage({ tone: 'error', text: 'This file could not be read. Try another one.' });
    }
  };

  const save = (file: File | null) => {
    setMessage(null);
    setLogo.mutate(file, {
      onSuccess: () => {
        setCropping(null);
        setMessage({ tone: 'success', text: file ? 'Logo updated.' : 'Logo removed.' });
      },
      onError: (error) => setMessage({ tone: 'error', text: getErrorMessage(error) }),
    });
  };

  if (cropping)
    return (
      <div className="space-y-3">
        <ImageCropper
          src={cropping.src}
          fileName={cropping.name}
          view={{ width: 240, height: 240 }}
          output={{ width: 512, height: 512 }}
          keepTransparency={cropping.type !== 'image/jpeg'}
          maxBytes={LOGO_MAX_MB * 1024 * 1024}
          viewportClassName="bg-white"
          allowFit
          title="Crop logo"
          hint="The whole logo is shown first. Zoom in or drag only if you want to cut part of it off."
          applyLabel="Crop & upload"
          busy={setLogo.isPending}
          onCancel={() => {
            setCropping(null);
            setMessage(null);
          }}
          onApply={({ file }) => save(file)}
        />
        {message && <Alert tone={message.tone}>{message.text}</Alert>}
      </div>
    );

  return (
    <div className="space-y-2">
      <p className="text-sm font-medium text-slate-700">Logo</p>
      <div className="flex items-center gap-4">
        {url ? (
          <img
            src={url}
            alt={`${name} logo`}
            className="h-12 w-auto max-w-56 rounded-lg object-contain p-1 ring-1 ring-slate-200"
          />
        ) : (
          <span className="flex size-16 items-center justify-center rounded-xl bg-brand-600 text-2xl font-bold text-white">
            {name.charAt(0)}
          </span>
        )}
        <div className="flex flex-wrap gap-2">
          <label
            htmlFor={inputId}
            className={cn(
              buttonStyles({ variant: 'secondary', size: 'sm' }),
              'cursor-pointer',
              setLogo.isPending && 'pointer-events-none opacity-60',
            )}
          >
            <ImagePlus className="size-4" aria-hidden="true" />
            {url ? 'Change' : 'Upload'}
          </label>
          <input
            id={inputId}
            type="file"
            accept={HERO_IMAGE_TYPES.join(',')}
            className="sr-only"
            disabled={setLogo.isPending}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = ''; // allow picking the same file again
              if (file) void pick(file);
            }}
          />
          {url && (
            <Button variant="ghost" size="sm" isLoading={setLogo.isPending} onClick={() => save(null)}>
              <Trash2 className="size-4" aria-hidden="true" />
              Remove
            </Button>
          )}
        </div>
      </div>
      {message && <Alert tone={message.tone}>{message.text}</Alert>}
    </div>
  );
}

function NameAndColour({ settings }: { settings: SiteSettings }) {
  const update = useUpdateSettings();
  const [name, setName] = useState(settings.hospitalName);
  const [colour, setColour] = useState(settings.themeColor ?? '');
  const [message, setMessage] = useState<Message>(null);

  const trimmedName = name.trim();
  const hex = colour.trim().toLowerCase();
  const nameProblem = trimmedName && trimmedName.length < 2 ? 'At least 2 characters' : undefined;
  const colourProblem = !hex
    ? undefined
    : !isHexColor(hex)
      ? 'Enter a colour like #0f6a77'
      : contrastWithWhite(hex) < MIN_THEME_CONTRAST
        ? 'Too light for white text on buttons. Pick a darker colour.'
        : undefined;
  const changed = trimmedName !== settings.hospitalName || hex !== (settings.themeColor ?? '');

  const save = () => {
    setMessage(null);
    update.mutate(
      { hospitalName: trimmedName, themeColor: hex },
      {
        onSuccess: (s) => {
          setName(s.hospitalName);
          setColour(s.themeColor ?? '');
          setMessage({ tone: 'success', text: 'Saved.' });
        },
        onError: (error) => setMessage({ tone: 'error', text: getErrorMessage(error) }),
      },
    );
  };

  return (
    <div className="space-y-4">
      <TextField
        label="Hospital name"
        placeholder="Sai Hospital"
        maxLength={80}
        value={name}
        error={nameProblem}
        onChange={(e) => setName(e.target.value)}
      />
      <div className="space-y-1.5">
        <p className="text-sm font-medium text-slate-700">Theme colour</p>
        <div className="flex flex-wrap items-center gap-2">
          <label className="size-10 shrink-0 cursor-pointer overflow-hidden rounded-lg ring-1 ring-slate-300">
            <span className="sr-only">Pick a colour</span>
            <input
              type="color"
              value={isHexColor(hex) ? hex : DEFAULT_COLOUR}
              onChange={(e) => setColour(e.target.value)}
              className="-m-2 size-14 cursor-pointer border-0 p-0"
            />
          </label>
          <input
            aria-label="Colour code"
            placeholder="Default"
            maxLength={7}
            value={colour}
            onChange={(e) => setColour(e.target.value)}
            className="h-10 w-28 rounded-lg border border-slate-300 px-2.5 font-mono text-sm focus:border-brand-500 focus:ring-2 focus:ring-brand-100 focus:outline-none"
          />
          {hex && (
            <Button variant="ghost" size="sm" onClick={() => setColour('')}>
              Use default
            </Button>
          )}
        </div>
        {colourProblem ? (
          <p className="text-sm text-red-600">{colourProblem}</p>
        ) : (
          <p className="text-xs text-slate-500">Used for buttons, links and highlights.</p>
        )}
      </div>
      {message && <Alert tone={message.tone}>{message.text}</Alert>}
      <div className="flex justify-end">
        <Button
          disabled={!changed || Boolean(nameProblem || colourProblem)}
          isLoading={update.isPending}
          onClick={save}
        >
          Save
        </Button>
      </div>
    </div>
  );
}
