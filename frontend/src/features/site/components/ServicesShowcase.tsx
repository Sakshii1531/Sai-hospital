import {
  ArrowRight,
  BadgePercent,
  CalendarCheck,
  FileText,
  FlaskConical,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useRef, type MouseEvent, type PointerEvent } from 'react';
import { Link } from 'react-router';

interface Service {
  /** Title, as two lines: the first in the brand colour, the second dark. */
  lines: [string, string];
  /** Spoken in full by screen readers. */
  label: string;
  icon: LucideIcon;
  to: string;
}

const SERVICES: Service[] = [
  {
    lines: ['Doctor', 'consultations'],
    label: 'Book a doctor consultation',
    icon: CalendarCheck,
    to: '/book-appointment',
  },
  { lines: ['Lab', 'tests'], label: 'Browse lab tests', icon: FlaskConical, to: '/tests' },
  {
    lines: ['Online', 'reports'],
    label: 'See your lab reports online',
    icon: FileText,
    to: '/my-reports',
  },
  { lines: ['Membership', 'plans'], label: 'See membership plans', icon: BadgePercent, to: '/membership' },
];

/** A hand-drawn arrow curving down and to the right. */
function CurlyArrow({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 90 80" fill="none" aria-hidden="true" className={className}>
      <path
        d="M8 4 C 6 36, 30 62, 76 64 M62 51 L78 64 L63 77"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ServiceCard({ service: { lines, label, icon: Icon, to } }: { service: Service }) {
  return (
    <Link
      to={to}
      aria-label={label}
      draggable={false}
      className="group relative block h-[17rem] w-[min(32rem,84vw)] overflow-hidden rounded-[1.75rem] bg-gradient-to-r from-[#e7f2fb] via-[#f0eefa] to-[#fbeff4] shadow-[0_14px_34px_-20px_rgba(15,23,42,0.35)] ring-1 ring-white select-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-500"
    >
      {/* Accent bar down the left edge, rounded where it ends. */}
      <span
        aria-hidden="true"
        className="absolute top-0 left-0 h-[60%] w-4 rounded-br-[1.25rem] bg-brand-600"
      />

      <span className="absolute top-10 left-10 block text-[2.75rem] leading-[1.08] font-semibold tracking-tight">
        <span className="block text-brand-600">{lines[0]}</span>
        <span className="block text-slate-900">{lines[1]}</span>
      </span>

      <CurlyArrow className="absolute bottom-6 left-[4.25rem] w-24 text-brand-600" />

      {/* The dark curve rising from the bottom to the right edge; the service's icon stands in it. */}
      <span
        aria-hidden="true"
        className="absolute right-0 bottom-0 h-[55%] w-[66%] bg-brand-600"
        style={{ borderTopLeftRadius: '100% 100%' }}
      >
        <Icon
          className="absolute right-10 bottom-4 size-24 text-white transition-transform duration-300 group-hover:-translate-y-1"
          strokeWidth={1.4}
        />
      </span>

      <span
        aria-hidden="true"
        className="absolute top-10 right-10 flex size-[7.5rem] flex-col items-center justify-center gap-1.5 rounded-full bg-[#ffd60a] text-slate-900 shadow-[0_12px_28px_-10px_rgba(150,110,0,0.65)] ring-[6px] ring-[#ffe45c]/45 transition-transform duration-300 group-hover:scale-105"
      >
        <span className="text-[13px] font-bold tracking-wide">EXPLORE</span>
        <ArrowRight className="size-8" strokeWidth={2.25} />
      </span>
    </Link>
  );
}

/**
 * The home page's services: a centred heading on a soft dome-shaped background, then a row of
 * wide cards running off both edges of the page. It starts in the middle and scrolls sideways
 * by trackpad, touch or dragging with the mouse. Each card opens that service.
 */
export function ServicesShowcase() {
  const scroller = useRef<HTMLUListElement>(null);
  const drag = useRef<{ x: number; left: number; moved: boolean } | null>(null);

  // Start centred, so cards spill past both edges as in the design.
  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2;
  }, []);

  // Mouse users drag the row; touch and trackpads scroll it natively.
  const onPointerDown = (e: PointerEvent<HTMLUListElement>) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    drag.current = { x: e.clientX, left: e.currentTarget.scrollLeft, moved: false };
  };
  const onPointerMove = (e: PointerEvent<HTMLUListElement>) => {
    const start = drag.current;
    if (!start) return;
    const dx = e.clientX - start.x;
    if (!start.moved && Math.abs(dx) < 5) return;
    if (!start.moved) e.currentTarget.setPointerCapture(e.pointerId);
    start.moved = true;
    e.currentTarget.scrollLeft = start.left - dx;
  };
  const endDrag = () => {
    // Cleared after the click that ends a drag, so that click doesn't open a card.
    setTimeout(() => (drag.current = null));
  };
  const onClickCapture = (e: MouseEvent) => {
    if (drag.current?.moved) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  return (
    <section aria-labelledby="services-title" className="relative overflow-hidden bg-white pt-24 pb-20">
      {/* Soft dome behind the section: the curve reaches the page edges well below the top. */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-brand-50"
        style={{ borderRadius: '50% 50% 0 0 / 11rem 11rem 0 0' }}
      />

      <div className="relative mx-auto max-w-3xl px-6 text-center">
        <h2 id="services-title" className="text-4xl font-bold tracking-tight text-brand-800 sm:text-[3.5rem]">
          Our services
        </h2>
        <p className="mx-auto mt-5 max-w-2xl text-lg leading-relaxed text-slate-600">
          Book a doctor, choose lab tests, get your reports and save with a membership. Everything you need,
          online and in one place.
        </p>
      </div>

      <ul
        ref={scroller}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onClickCapture={onClickCapture}
        className="relative mt-14 flex cursor-grab gap-8 overflow-x-auto px-8 pt-2 pb-8 [scrollbar-width:none] active:cursor-grabbing [&::-webkit-scrollbar]:hidden"
      >
        {SERVICES.map((service) => (
          // Auto margins centre the row on very wide screens without cutting off its start.
          <li key={service.to} className="shrink-0 first:ml-auto last:mr-auto">
            <ServiceCard service={service} />
          </li>
        ))}
      </ul>
    </section>
  );
}
