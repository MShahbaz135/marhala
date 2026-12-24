import { identities, Identity, IdentityName } from './identity';
declare const process: { env: { BRAND?: string } };

export * from './identity';
let chosen = 'marhala';
try { chosen = process.env.BRAND || chosen; } catch { /* a browser has no process: the web build fills this value in */ }
if (!(chosen in identities)) throw new Error(`Unknown brand: ${chosen}`);
export const brand: Identity = identities[chosen as IdentityName];
export * from './theme';
export * from './icons';
export * from './plural';
