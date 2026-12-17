/** The page a membership card's QR code opens (public; staff signed in get the full record). */
export const memberVerifyPath = (memberNo: string) => `/verify/member/${encodeURIComponent(memberNo)}`;

/** The full link in the card's QR code, so a phone camera opens it in the browser. */
export const memberVerifyUrl = (memberNo: string, origin = window.location.origin) =>
  `${origin}${memberVerifyPath(memberNo)}`;
