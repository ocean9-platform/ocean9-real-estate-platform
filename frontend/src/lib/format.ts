/** Indian-style money formatting: 54,00,000 -> "54 L", 1.2 Cr */
export function money(n: number | null | undefined): string {
  if (n == null) return "Price on request";
  if (n >= 10_000_000) return `₹${trim(n / 10_000_000)} Cr`;
  if (n >= 100_000) return `₹${trim(n / 100_000)} L`;
  return `₹${n.toLocaleString("en-IN")}`;
}
export const rupees = (n: number | null | undefined) => (n == null ? "-" : `₹${n.toLocaleString("en-IN")}`);
const trim = (x: number) => x.toFixed(2).replace(/\.?0+$/, "");

export function area(a: number | null | undefined): string {
  if (a == null) return "-";
  if (a >= 43560) return `${trim(a / 43560)} acre`;
  return `${a.toLocaleString("en-IN")} sq ft`;
}

/** "30 x 40 ft" when both sides are known, otherwise null. */
export function plotSize(w: number | null | undefined, l: number | null | undefined): string | null {
  return w && l ? `${trim(w)} x ${trim(l)} ft` : null;
}

export const label = (s: string | null | undefined) => (s ? s.replace(/_/g, " ") : "");
/** "farm_land" -> "Farm land" */
export const cap = (s: string | null | undefined) => {
  const t = label(s);
  return t.charAt(0).toUpperCase() + t.slice(1);
};
export const TYPE_ICON: Record<string, string> = { plot: "📐", house: "🏠", flat: "🏢", farm_land: "🌾", commercial: "🏬", industrial: "🏭" };

export function dateShort(d: string | null | undefined): string {
  if (!d) return "-";
  const dt = new Date(d.includes("T") ? d : d.replace(" ", "T") + "Z");
  return dt.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

export function isOverdue(d: string | null | undefined): boolean {
  return !!d && d < new Date().toISOString().slice(0, 10);
}

const TONE: Record<string, string> = {
  live: "good", done: "good", converted: "good", approved: "good", clear: "good", received: "good", refunded: "good", waived: "good",
  submitted: "info", new: "info", interest: "info", not_started: "neutral",
  being_verified: "warn", in_progress: "warn", contacted: "warn", qualified: "warn", token_advance: "warn", agreement: "warn", registration: "warn", title_transfer: "warn", partially_refunded: "warn", clear_with_conditions: "warn",
  dropped: "bad", cancelled: "bad", withdrawn: "bad", not_clear: "bad", sold: "neutral", rented: "neutral", skipped: "neutral",
};
export const tone = (s: string) => TONE[s] ?? "info";
