import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import {
  Controller,
  useFieldArray,
  useForm,
  type Control,
  type FieldErrors,
  type Path,
  type UseFormRegister,
} from 'react-hook-form';
import { z } from 'zod';

import { Alert, Button, StickyActionBar, Switch, TextAreaField, TextField } from '@/components/ui';
import { applyServerErrors } from '@/lib/form';
import type { AboutPage } from '@/types/api';

import { useUpdateAbout } from '../api';

/** Empty, or between min and max characters. Empty hides that part of the page. */
const optionalText = (min: number, max: number) =>
  z
    .string()
    .trim()
    .max(max, `At most ${max} characters`)
    .refine((v) => v === '' || v.length >= min, `At least ${min} characters`);

const required = (min: number, max: number, what: string) =>
  z.string().trim().min(min, `Enter the ${what}`).max(max, `At most ${max} characters`);

const card = z.object({ title: required(2, 80, 'title'), text: optionalText(0, 400) });

const schema = z.object({
  heading: optionalText(2, 100),
  intro: optionalText(2, 400),
  story: optionalText(2, 4000),
  vision: optionalText(2, 800),
  mission: optionalText(2, 800),
  commitment: optionalText(2, 2000),
  showDepartments: z.boolean(),
  stats: z
    .array(z.object({ value: required(1, 20, 'figure'), label: required(2, 60, 'label') }))
    .max(6, 'Up to 6 highlights'),
  values: z.array(card).max(8, 'Up to 8 values'),
  facilities: z.array(card).max(16, 'Up to 16 facilities'),
  achievements: z
    .array(
      z.object({ year: optionalText(0, 20), title: required(2, 120, 'title'), text: optionalText(0, 400) }),
    )
    .max(24, 'Up to 24 achievements'),
});
type Values = z.infer<typeof schema>;

const toValues = (p: AboutPage): Values => ({
  heading: p.heading ?? '',
  intro: p.intro ?? '',
  story: p.story ?? '',
  vision: p.vision ?? '',
  mission: p.mission ?? '',
  commitment: p.commitment ?? '',
  showDepartments: p.showDepartments,
  stats: p.stats,
  values: p.values.map((v) => ({ title: v.title, text: v.text ?? '' })),
  facilities: p.facilities.map((f) => ({ title: f.title, text: f.text ?? '' })),
  achievements: p.achievements.map((a) => ({ year: a.year ?? '', title: a.title, text: a.text ?? '' })),
});

/** All the page's text and lists, saved together. Pictures are saved on their own cards. */
export function AboutContentForm({ page }: { page: AboutPage }) {
  const update = useUpdateAbout();
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const {
    register,
    control,
    handleSubmit,
    setError,
    reset,
    formState: { errors, isDirty },
  } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: toValues(page) });

  const onSubmit = handleSubmit((values) => {
    setMessage(null);
    update.mutate(values, {
      onSuccess: (saved) => {
        reset(toValues(saved));
        setMessage({ tone: 'success', text: 'Saved. The About us page shows the changes right away.' });
      },
      onError: (error) => {
        const text = applyServerErrors(error, setError);
        setMessage({ tone: 'error', text: text ?? 'Some fields need attention. Check the messages above.' });
      },
    });
  });

  const lists = { control, register, errors };

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-6">
      <Section title="Page banner" description="The heading and short line at the top of the page.">
        <TextField
          label="Heading"
          placeholder="About Sai Hospital"
          maxLength={100}
          hint="Leave empty to use “About <hospital name>”."
          error={errors.heading?.message}
          {...register('heading')}
        />
        <TextAreaField
          label="Intro"
          rows={2}
          maxLength={400}
          placeholder="A multi-speciality hospital caring for families across the region."
          error={errors.intro?.message}
          {...register('intro')}
        />
      </Section>

      <Section title="Our story" description="The hospital's history. Leave a blank line between paragraphs.">
        <TextAreaField
          label="Story"
          rows={8}
          maxLength={4000}
          error={errors.story?.message}
          {...register('story')}
        />
      </Section>

      <Section
        title="Highlights"
        description="Headline figures shown in a row, such as “25+ · Years of care” or “150 · Beds”."
      >
        <ListEditor
          {...lists}
          name="stats"
          max={6}
          addLabel="Add highlight"
          empty={{ value: '', label: '' }}
          columns={[
            { key: 'value', label: 'Figure', placeholder: '25+', maxLength: 20, className: 'sm:w-32' },
            { key: 'label', label: 'Label', placeholder: 'Years of care', maxLength: 60 },
          ]}
        />
      </Section>

      <Section title="Vision & mission" description="Leave either empty to hide it.">
        <TextAreaField
          label="Vision"
          rows={3}
          maxLength={800}
          error={errors.vision?.message}
          {...register('vision')}
        />
        <TextAreaField
          label="Mission"
          rows={3}
          maxLength={800}
          error={errors.mission?.message}
          {...register('mission')}
        />
      </Section>

      <Section
        title="Our values"
        description="The principles and healthcare objectives the hospital works by."
      >
        <ListEditor
          {...lists}
          name="values"
          max={8}
          addLabel="Add value"
          empty={{ title: '', text: '' }}
          columns={[
            { key: 'title', label: 'Title', placeholder: 'Compassion', maxLength: 80 },
            { key: 'text', label: 'Description (optional)', maxLength: 400, multiline: true },
          ]}
        />
      </Section>

      <Section
        title="Infrastructure & facilities"
        description="Wards, theatres, equipment and services on site."
      >
        <ListEditor
          {...lists}
          name="facilities"
          max={16}
          addLabel="Add facility"
          empty={{ title: '', text: '' }}
          columns={[
            { key: 'title', label: 'Facility', placeholder: '24×7 ICU', maxLength: 80 },
            { key: 'text', label: 'Description (optional)', maxLength: 400, multiline: true },
          ]}
        />
      </Section>

      <Section
        title="Achievements"
        description="Awards, accreditations and milestones, in the order to show them."
      >
        <ListEditor
          {...lists}
          name="achievements"
          max={24}
          addLabel="Add achievement"
          empty={{ year: '', title: '', text: '' }}
          columns={[
            {
              key: 'year',
              label: 'Year (optional)',
              placeholder: '2019',
              maxLength: 20,
              className: 'sm:w-32',
            },
            { key: 'title', label: 'Title', placeholder: 'NABH accreditation', maxLength: 120 },
            { key: 'text', label: 'Description (optional)', maxLength: 400, multiline: true },
          ]}
        />
      </Section>

      <Section title="Commitment to patient care" description="Shown near the end of the page.">
        <TextAreaField
          label="Our commitment"
          rows={4}
          maxLength={2000}
          error={errors.commitment?.message}
          {...register('commitment')}
        />
        <Controller
          control={control}
          name="showDepartments"
          render={({ field }) => (
            <div className="flex items-center justify-between gap-4 rounded-md border border-slate-200 px-3 py-2.5">
              <div>
                <p className="text-sm font-medium text-slate-800">Show departments</p>
                <p className="text-sm text-slate-500">
                  List the active departments from Setup › Departments.
                </p>
              </div>
              <Switch label="Show departments" checked={field.value} onChange={field.onChange} />
            </div>
          )}
        />
      </Section>

      <StickyActionBar className="lg:bottom-4">
        <div className="min-w-0 flex-1">
          {message ? (
            <Alert tone={message.tone}>{message.text}</Alert>
          ) : (
            <p className="text-sm text-slate-500">
              {isDirty ? 'You have unsaved changes.' : 'All changes saved.'}
            </p>
          )}
        </div>
        <Button
          type="button"
          variant="secondary"
          disabled={!isDirty || update.isPending}
          onClick={() => {
            reset();
            setMessage(null);
          }}
        >
          Discard
        </Button>
        <Button type="submit" disabled={!isDirty} isLoading={update.isPending}>
          Save page
        </Button>
      </StickyActionBar>
    </form>
  );
}

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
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

type ListName = 'stats' | 'values' | 'facilities' | 'achievements';

interface Column {
  key: string;
  label: string;
  placeholder?: string;
  maxLength: number;
  multiline?: boolean;
  className?: string;
}

/** Rows of a list: edit in place, move up or down, remove, add at the end. */
function ListEditor({
  control,
  register,
  errors,
  name,
  columns,
  empty,
  max,
  addLabel,
}: {
  control: Control<Values>;
  register: UseFormRegister<Values>;
  errors: FieldErrors<Values>;
  name: ListName;
  columns: Column[];
  empty: Record<string, string>;
  max: number;
  addLabel: string;
}) {
  const { fields, append, remove, move } = useFieldArray({ control, name });
  const listErrors = errors[name] as
    | (Record<number, Record<string, { message?: string } | undefined> | undefined> & { message?: string })
    | undefined;
  const inline = columns.filter((c) => !c.multiline);
  const below = columns.filter((c) => c.multiline);

  return (
    <div className="space-y-3">
      {fields.length === 0 && (
        <p className="text-sm text-slate-500">Nothing yet: this part is hidden on the page.</p>
      )}
      {fields.map((field, index) => {
        const rowErrors = listErrors?.[index];
        const fieldProps = (c: Column) => ({
          label: c.label,
          placeholder: c.placeholder,
          maxLength: c.maxLength,
          error: rowErrors?.[c.key]?.message,
          ...register(`${name}.${index}.${c.key}` as Path<Values>),
        });
        return (
          <div key={field.id} className="rounded-md border border-slate-200 bg-slate-50/60 p-3">
            <div className="flex items-start gap-2">
              <div className="grid min-w-0 flex-1 gap-3 sm:flex">
                {inline.map((c) => (
                  <div key={c.key} className={c.className ?? 'sm:flex-1'}>
                    <TextField {...fieldProps(c)} />
                  </div>
                ))}
              </div>
              <div className="flex shrink-0 gap-0.5 pt-6">
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label="Move up"
                  disabled={index === 0}
                  onClick={() => move(index, index - 1)}
                >
                  <ArrowUp className="size-4" aria-hidden="true" />
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label="Move down"
                  disabled={index === fields.length - 1}
                  onClick={() => move(index, index + 1)}
                >
                  <ArrowDown className="size-4" aria-hidden="true" />
                </Button>
                <Button variant="ghost" size="sm" aria-label="Remove" onClick={() => remove(index)}>
                  <Trash2 className="size-4" aria-hidden="true" />
                </Button>
              </div>
            </div>
            {below.map((c) => (
              <div key={c.key} className="mt-3">
                <TextAreaField rows={2} {...fieldProps(c)} />
              </div>
            ))}
          </div>
        );
      })}
      {listErrors?.message && <p className="text-sm text-red-600">{listErrors.message}</p>}
      <Button
        variant="secondary"
        size="sm"
        disabled={fields.length >= max}
        // The row's shape matches the list's; the cast bridges the shared editor's loose typing.
        onClick={() => append(empty as never)}
      >
        <Plus className="size-4" aria-hidden="true" />
        {addLabel}
      </Button>
    </div>
  );
}
