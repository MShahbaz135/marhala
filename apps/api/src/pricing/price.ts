export type Price = { carrierHalalas: number; marginHalalas: number; vatHalalas: number; totalHalalas: number };

/** Price = (city rate + pay for extra stops) × vehicles, plus the platform margin, plus VAT. Whole halalas, each line rounded half up. */
export function calculatePrice(rateHalalas: number, vehicles: number, marginBps: number, vatBps: number): Price {
  const carrierHalalas = rateHalalas * vehicles;
  const marginHalalas = percent(carrierHalalas, marginBps);
  const vatHalalas = percent(carrierHalalas + marginHalalas, vatBps);
  return { carrierHalalas, marginHalalas, vatHalalas, totalHalalas: carrierHalalas + marginHalalas + vatHalalas };
}
/** Integer maths only: 0.1 + 0.2 style errors cannot happen. */
const percent = (halalas: number, bps: number) => Number((BigInt(halalas) * BigInt(bps) + 5000n) / 10_000n);
