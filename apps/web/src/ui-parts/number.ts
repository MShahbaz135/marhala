/** What people type in forms. Money is SAR in the form and halalas in the API. */
const western = (s: string) => s.trim().replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0)).replace('٫', '.');
/** `NaN` for text that is not a number, so the server refuses it at its own field. */
export const toNumber = (s: string) => western(s) === '' ? NaN : Number(western(s));
export const toScaled = (s: string, factor: number) => Math.round(toNumber(s) * factor);
export const fromScaled = (n: number, factor: number) => String(n / factor);
export const toHalalas = (sar: string) => toScaled(sar, 100);
export const toSar = (halalas: number) => (halalas / 100).toFixed(2);
