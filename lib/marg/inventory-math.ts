const round2 = (n: number): number => Math.round(n * 100 + 1e-9 * Math.sign(n)) / 100;

export function checkNegativeStockPolicy(
  policy: "BLOCK" | "WARN" | "ALLOW",
  currentQty: number,
  outQty: number,
  itemName: string
): { allowed: boolean; warning?: string } {
  const projected = currentQty - outQty;
  if (projected >= 0) return { allowed: true };
  if (policy === "BLOCK") {
    throw new Error(
      `Insufficient stock for "${itemName}": available ${currentQty}, requested ${outQty} (Negative stock blocked).`
    );
  }
  if (policy === "WARN") {
    return {
      allowed: true,
      warning: `Negative stock warning for "${itemName}": projected balance ${projected}.`,
    };
  }
  return { allowed: true };
}

export function computeWeightedAverageRate(
  batches: Array<{ availableQty: number; purchaseRate: number }>,
  fallbackRate: number
): number {
  let totalQty = 0;
  let totalValue = 0;
  for (const b of batches) {
    if (b.availableQty > 0) {
      totalQty += b.availableQty;
      totalValue += b.availableQty * (b.purchaseRate || 0);
    }
  }
  if (totalQty <= 0) return round2(fallbackRate);
  return round2(totalValue / totalQty);
}

export function computeFifoCost(
  batches: Array<{ availableQty: number; purchaseRate: number }>,
  outQty: number,
  fallbackRate: number
): { avgRate: number; totalCost: number } {
  if (outQty <= 0) return { avgRate: 0, totalCost: 0 };
  let remaining = outQty;
  let cost = 0;

  for (const b of batches) {
    if (remaining <= 0) break;
    if (b.availableQty <= 0) continue;
    const take = Math.min(remaining, b.availableQty);
    cost += take * (b.purchaseRate || fallbackRate);
    remaining -= take;
  }

  if (remaining > 0) {
    cost += remaining * fallbackRate;
  }

  return {
    totalCost: round2(cost),
    avgRate: round2(cost / outQty),
  };
}
