/**
 * Built-in fallbacks, used until Admin › Settings load or when a value was never saved there.
 * Set the real values in Admin › Settings: they apply without a new release.
 */
export const site = {
  name: 'Sai Hospital',
  /** India's national ambulance number, until the hospital's own 24x7 line is saved in Settings. */
  emergencyPhone: '108',
} as const;
