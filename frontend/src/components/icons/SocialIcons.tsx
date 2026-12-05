import type { SVGProps } from 'react';

/** Outline brand marks for social links (lucide no longer ships brand icons). 24×24, currentColor. */
type IconProps = SVGProps<SVGSVGElement>;

const base = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
} as const;

export const InstagramIcon = (props: IconProps) => (
  <svg {...base} {...props}>
    <rect x="3" y="3" width="18" height="18" rx="5" />
    <circle cx="12" cy="12" r="4" />
    <circle cx="17.3" cy="6.7" r="0.6" fill="currentColor" />
  </svg>
);

export const XIcon = (props: IconProps) => (
  <svg {...base} {...props}>
    <path d="M4 4l16 16M20 4L4 20" strokeWidth={1.6} />
  </svg>
);

export const FacebookIcon = (props: IconProps) => (
  <svg {...base} {...props}>
    <path d="M14.5 21v-8h2.7l.4-3.2h-3.1V7.9c0-.9.3-1.6 1.6-1.6h1.7V3.5c-.3 0-1.3-.1-2.5-.1-2.4 0-4 1.5-4 4.1v2.3H8.6V13h2.7v8" />
  </svg>
);

export const LinkedinIcon = (props: IconProps) => (
  <svg {...base} {...props}>
    <path
      d="M6 10v9M6 5.5v.01M10.5 19v-9M10.5 13.5c0-2 1.4-3.5 3.3-3.5s3.2 1.4 3.2 3.6V19"
      strokeWidth={2.2}
    />
  </svg>
);
