/** The whole identity of the product. A new brand changes this file, the themes and the logo, and nothing else. */
export type Identity = {
  name: { en: string; ar: string };
  /** Printed on labels. Hard to change after launch, so it is neutral. */
  prefix: { booking: string; order: string };
  legalName: string; website: string; supportEmail: string; supportPhone: string;
};
export const identities = {
  marhala: {
    name: { en: 'Marhala', ar: 'مرحلة' }, prefix: { booking: 'RFB', order: 'ORD' },
    legalName: 'Marhala (working name)', website: 'http://localhost:3000', supportEmail: 'support@example.com', supportPhone: '+966500000000',
  },
  /** The second test brand. If the word Marhala is still visible with this one, it was typed by hand somewhere. */
  zephyr: {
    name: { en: 'Zephyr Test', ar: 'زفير تجربة' }, prefix: { booking: 'ZQB', order: 'ZQO' },
    legalName: 'Zephyr Test Brand', website: 'http://localhost:3000', supportEmail: 'help@example.org', supportPhone: '+966511111111',
  },
} satisfies Record<string, Identity>;
export type IdentityName = keyof typeof identities;
