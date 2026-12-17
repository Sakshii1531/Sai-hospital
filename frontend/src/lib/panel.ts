/**
 * The website with the patient app, and the admin panel, each have their own sign-in: a patient and a
 * staff member can be signed in side by side in one browser. The address decides which one a tab uses.
 */
export type Panel = 'patient' | 'admin';

/**
 * Password reset is for staff only (patients sign in with a code), so it belongs to the admin panel.
 * So does the membership check a card's QR code opens: staff signed in there see the full record.
 */
const ADMIN_PATH = /^\/(admin|forgot-password|reset-password|verify)(\/|$)/;

export const panelForPath = (pathname: string): Panel => (ADMIN_PATH.test(pathname) ? 'admin' : 'patient');

let active: Panel = typeof window === 'undefined' ? 'patient' : panelForPath(window.location.pathname);

/** The panel this tab is in. */
export const activePanel = () => active;

export function setActivePanel(panel: Panel) {
  active = panel;
}
