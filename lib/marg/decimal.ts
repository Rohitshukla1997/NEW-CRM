/**
 * Fixed-precision paise arithmetic helpers to avoid IEEE-754 floating-point drift
 * in double-entry accounting (1 INR = 100 paise).
 */
export function toPaise(amount: number): number {
  if (!Number.isFinite(amount)) {
    throw new Error(`Invalid monetary amount: ${amount}`);
  }
  return Math.round(amount * 100 + 1e-9 * Math.sign(amount));
}

export function fromPaise(paise: number): number {
  return Math.round(paise) / 100;
}

export function round2(amount: number): number {
  return fromPaise(toPaise(amount));
}

export function sumPaise(amounts: number[]): number {
  return amounts.reduce((acc, val) => acc + toPaise(val), 0);
}
