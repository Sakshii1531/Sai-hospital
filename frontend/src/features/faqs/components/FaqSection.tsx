import {
  CalendarCheck,
  ChevronDown,
  FlaskConical,
  HeartPulse,
  MessageCircleQuestion,
  Stethoscope,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { useLocation } from 'react-router';

import { useSiteSettings } from '@/features/settings';
import { cn } from '@/lib/cn';
import { mediaUrl } from '@/lib/media';
import type { Faq } from '@/types/api';

import { usePublicFaqs } from '../api';

/** One question: a pill that opens into a card holding the answer. */
function FaqItem({ faq, open, onToggle }: { faq: Faq; open: boolean; onToggle: () => void }) {
  const id = useId();
  return (
    <li
      className={cn(
        'border bg-white transition-[border-radius,box-shadow,border-color] duration-200',
        open
          ? 'rounded-2xl border-brand-200 sm:rounded-3xl shadow-md shadow-brand-900/5'
          : 'rounded-2xl border-slate-200 shadow-sm sm:rounded-[1.75rem] hover:border-slate-300 hover:shadow',
      )}
    >
      <h3>
        <button
          type="button"
          id={`${id}-q`}
          aria-expanded={open}
          aria-controls={`${id}-a`}
          onClick={onToggle}
          className="flex w-full items-center justify-between gap-4 rounded-2xl px-4 py-3 text-left text-sm font-semibold sm:rounded-[1.75rem] sm:px-6 sm:py-4 sm:text-[15px] text-slate-800 focus-visible:ring-2 focus-visible:ring-brand-300 focus-visible:outline-none sm:px-7"
        >
          {faq.question}
          <ChevronDown
            className={cn(
              'size-5 shrink-0 text-brand-700 transition-transform duration-200',
              open && 'rotate-180',
            )}
            aria-hidden="true"
          />
        </button>
      </h3>
      {/* grid-rows 0fr → 1fr animates the height without measuring it. */}
      <div
        id={`${id}-a`}
        role="region"
        aria-labelledby={`${id}-q`}
        className={cn(
          'grid transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none',
          open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]',
        )}
        inert={!open}
      >
        <div className="overflow-hidden">
          <p className="px-4 pb-4 text-[13px] leading-relaxed sm:px-6 sm:pb-5 sm:text-sm whitespace-pre-line text-slate-600 sm:px-7">
            {faq.answer}
          </p>
        </div>
      </div>
    </li>
  );
}

const CHIPS: Array<{ icon: LucideIcon; className: string }> = [
  { icon: Stethoscope, className: 'top-[8%] left-[12%] bg-sky-100 text-sky-700' },
  { icon: HeartPulse, className: 'top-[14%] right-[10%] bg-rose-100 text-rose-600' },
  { icon: FlaskConical, className: 'bottom-[14%] left-[8%] bg-amber-100 text-amber-700' },
  { icon: CalendarCheck, className: 'right-[12%] bottom-[10%] bg-emerald-100 text-emerald-700' },
];

/** Shown until an admin uploads a picture for the section. */
function FallbackArt() {
  return (
    <div className="relative mx-auto aspect-square w-full max-w-md" aria-hidden="true">
      <div className="absolute inset-[10%] rounded-full bg-gradient-to-br from-brand-50 to-brand-100" />
      <div className="absolute inset-[24%] flex items-center justify-center rounded-full bg-white shadow-xl shadow-brand-900/10">
        <MessageCircleQuestion className="size-1/2 text-brand-600" strokeWidth={1.5} />
      </div>
      {CHIPS.map(({ icon: Icon, className }) => (
        <span
          key={className}
          className={cn(
            'absolute flex size-14 items-center justify-center rounded-2xl shadow-lg shadow-slate-900/5',
            className,
          )}
        >
          <Icon className="size-6" />
        </span>
      ))}
    </div>
  );
}

/**
 * The website's FAQs, managed in Admin › FAQs: a white card with the questions on the left and
 * a picture on the right (stacked on phones). Renders nothing until there is a question to show.
 */
export function FaqSection({ className }: { className?: string }) {
  const faqs = usePublicFaqs();
  const image = mediaUrl(useSiteSettings().data?.faqImageUrl);
  const [openId, setOpenId] = useState<string | null>(null);
  const [tilt, setTilt] = useState({ x: 0, y: 0, gx: 50, gy: 50, active: false });
  const { hash } = useLocation();
  const loaded = Boolean(faqs.data?.length);

  // Footer links: "#faq-<id>" opens that question (set while rendering, once per new link)...
  const [linkedHash, setLinkedHash] = useState<string | null>(null);
  if (hash !== linkedHash) {
    setLinkedHash(hash);
    if (hash.startsWith('#faq-')) setOpenId(hash.slice('#faq-'.length));
  }
  // ...and "#faqs" or "#faq-<id>" scrolls here once the questions are on the page.
  useEffect(() => {
    if (loaded && hash.startsWith('#faq')) {
      document.getElementById('faqs')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [hash, loaded]);

  if (!faqs.data?.length) return null;

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const rx = (e.clientX - rect.left) / rect.width;
    const ry = (e.clientY - rect.top) / rect.height;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    setTilt({
      x: reduced ? 0 : -(ry - 0.5) * 14,
      y: reduced ? 0 : (rx - 0.5) * 14,
      gx: rx * 100,
      gy: ry * 100,
      active: true,
    });
  };

  return (
    <section id="faqs" aria-labelledby="faqs-title" className={cn('scroll-mt-28', className)}>
      <div
        onMouseMove={handleMouseMove}
        onMouseLeave={() => setTilt((t) => ({ ...t, x: 0, y: 0, active: false }))}
        style={{
          transform: `perspective(1200px) rotateX(${tilt.x.toFixed(2)}deg) rotateY(${tilt.y.toFixed(2)}deg)`,
        }}
        className="relative overflow-hidden rounded-2xl bg-white px-3.5 pt-6 pb-4 shadow-md shadow-slate-900/5 sm:rounded-[2rem] ring-1 ring-slate-900/5 transition-transform duration-150 ease-out will-change-transform motion-reduce:transform-none sm:px-10 sm:pt-14 sm:pb-6 lg:px-20"
      >
        <div
          aria-hidden="true"
          className={cn(
            'pointer-events-none absolute inset-0 transition-opacity duration-200',
            tilt.active ? 'opacity-100' : 'opacity-0',
          )}
          style={{
            background: `radial-gradient(420px circle at ${tilt.gx.toFixed(1)}% ${tilt.gy.toFixed(1)}%, rgba(56, 189, 248, 0.16), rgba(14, 165, 233, 0.05) 45%, transparent 70%)`,
          }}
        />
        <h2
          id="faqs-title"
          className="relative text-center text-xl font-semibold tracking-tight text-brand-800 sm:text-4xl sm:font-bold"
        >
          FAQs
        </h2>
        <div className="relative mt-4 grid items-start gap-10 sm:mt-7 lg:grid-cols-2 lg:gap-14">
          <ul className="space-y-2.5 sm:space-y-6">
            {faqs.data.map((faq) => (
              <FaqItem
                key={faq.id}
                faq={faq}
                open={openId === faq.id}
                onToggle={() => setOpenId((current) => (current === faq.id ? null : faq.id))}
              />
            ))}
          </ul>
          <div className="hidden lg:-mt-24 lg:block">
            {image ? (
              <img
                src={image}
                alt=""
                loading="lazy"
                className="mx-auto max-h-[34rem] w-full object-contain drop-shadow-xl"
              />
            ) : (
              <FallbackArt />
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
