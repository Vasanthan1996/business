export const APP_NAME = process.env.NEXT_PUBLIC_APP_NAME || "Partner Ledger";

const inrFmt = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
const inrFmt2 = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 });

/** ₹1,23,456 — Indian digit grouping. */
export const inr = (n: number, decimals = false) => (decimals ? inrFmt2 : inrFmt).format(n || 0);

/** ₹1.2L / ₹3.4Cr for tight spaces. */
export function inrShort(n: number): string {
  const a = Math.abs(n);
  const sign = n < 0 ? "−" : "";
  if (a >= 1e7) return `${sign}₹${(a / 1e7).toFixed(1)}Cr`;
  if (a >= 1e5) return `${sign}₹${(a / 1e5).toFixed(1)}L`;
  if (a >= 1e3) return `${sign}₹${(a / 1e3).toFixed(1)}k`;
  return `${sign}₹${Math.round(a)}`;
}

export const pct = (n: number) => `${Number.isInteger(n) ? n : n.toFixed(1)}%`;

export function shortDate(iso: string): string {
  if (!iso) return "";
  return new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-IN", {
    day: "numeric", month: "short", timeZone: "UTC",
  });
}

export function dateTime(iso: string): string {
  if (!iso) return "";
  return new Date(iso).toLocaleString("en-IN", {
    day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata",
  });
}

export const BUSINESS_TYPE_LABEL = {
  RESORT: "Guest stay",
  TRAVEL: "Travels",
  PHARMACY: "Pharmacy",
  INSTITUTE: "Institute",
  OTHER: "Business",
} as const;

export const ROLE_LABEL = { ADMIN: "Admin", PROPERTY: "Property manager", USER: "Shareholder" } as const;

export const CATEGORY_LABEL: Record<string, string> = {
  RENT: "Rent",
  SALARY: "Staff salary",
  MAINTENANCE: "Maintenance materials",
  FUEL: "Fuel",
  TOLL: "Toll, parking & permits",
  OTHERS: "Others",
};

/** Expense label in the words of that business (travels call RENT "Vehicle EMI / rent"). */
export function categoryLabel(cat: string, type?: string): string {
  if (type === "TRAVEL") {
    const t: Record<string, string> = {
      SALARY: "Driver salary & bata", MAINTENANCE: "Service & repairs", RENT: "Vehicle EMI / rent", OTHERS: "Others",
    };
    if (t[cat]) return t[cat];
  }
  return CATEGORY_LABEL[cat] ?? cat;
}

export const CHANNEL_COLOR: Record<string, string> = {
  Direct: "var(--profit)",
  Airbnb: "var(--revenue)",
  "Booking.com": "var(--investor)",
  MakeMyTrip: "#e0702b",
  Goibibo: "#e0702b",
  "Referral / contact": "var(--manager)",
  "Owner / family": "#9b7be8",
  Other: "var(--muted)",
  // Trip sources
  "Phone call": "var(--profit)",
  WhatsApp: "#25a35a",
  Website: "var(--investor)",
  Google: "var(--revenue)",
  "Walk-in": "var(--manager)",
  Referral: "var(--manager)",
  "Repeat customer": "#9b7be8",
};

export const TRIP_STATUS_COLOR: Record<string, string> = {
  ENQUIRY: "var(--manager)",
  CONFIRMED: "var(--investor)",
  ONGOING: "var(--revenue)",
  COMPLETED: "var(--profit)",
  CANCELLED: "var(--muted)",
};

/** 9:05 am style from HH:MM. */
export function clock(hhmm: string): string {
  if (!/^\d{2}:\d{2}$/.test(hhmm)) return "";
  const [h, m] = hhmm.split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
}

/** Digits for tel:/wa.me links; 10-digit Indian numbers get +91. */
export function phoneDigits(p: string): string {
  const d = (p || "").replace(/\D/g, "");
  if (d.length === 10) return `91${d}`;
  if (d.length === 11 && d.startsWith("0")) return `91${d.slice(1)}`;
  return d;
}
