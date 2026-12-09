// Prices are integer cents everywhere (docs/api.md). Format with integer maths
// only, so no float rounding can ever show €32.039999.
export function formatCents(cents: number): string {
  const euros = Math.trunc(cents / 100)
  const rest = Math.abs(cents % 100)
  return `€${euros}.${String(rest).padStart(2, '0')}`
}
