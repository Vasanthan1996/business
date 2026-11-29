/**
 * Financial report & share calculator engine. Pure functions — no I/O — so
 * the same code runs on the server for reports and in tests.
 *
 * Rules (match the current Aura sheet):
 *  - A booking's full amount is revenue on its CHECK-IN date.
 *  - A trip's full amount is revenue on its START date. Enquiries count
 *    nothing; a cancelled trip counts only what was entered as its amount
 *    (the cancellation charge kept, often ₹0).
 *  - Revenue = stays + trips starting this month + other income dated this month.
 *  - Net profit = revenue − expenses (Rent, Staff salary, Maintenance, Others).
 *  - If net profit > 0: manager gets manager_share_pct %, the rest is the
 *    investor pool, split by each investor's share_pct (must total 100).
 *  - If net profit ≤ 0: nobody is paid; the loss is reported, not distributed.
 */
import { addDays, daysInMonth, diffDays, inMonth } from "./dates";
import {
  expenseCategoriesFor,
  type Booking, type Business, type Expense, type ExpenseCategory, type Income,
  type Shareholder, type Trip, type Unit,
} from "./types";

export interface PayoutLine {
  id: string;
  name: string;
  role: "MANAGER" | "INVESTOR";
  pct_of_profit: number;
  pct_of_pool?: number;
  amount: number;
}

export interface MonthlyReport {
  business_id: string;
  business_name: string;
  business_type: Business["type"];
  month: string;
  revenue: {
    total: number;
    bookings: number;
    trips: number;
    other_income: number;
    by_channel: { channel: string; amount: number; count: number }[];
    by_unit: { unit_id: string; unit: string; floor_label: string; amount: number; nights: number }[];
    by_income_category: { category: string; amount: number }[];
  };
  expenses: {
    total: number;
    by_category: { category: ExpenseCategory; amount: number }[];
  };
  net_profit: number;
  margin_pct: number;
  manager_share_pct: number;
  manager_share: number;
  investor_pool: number;
  payouts: PayoutLine[];
  warnings: string[];
  occupancy?: {
    room_nights_booked: number;
    room_nights_available: number;
    pct: number;
    adr: number; // average daily rate
  };
  travel?: {
    trips: number; // trips starting this month that count as revenue
    completed: number;
    cancelled: number;
    enquiries: number; // still enquiries, starting this month
    km: number; // odometer km of trips with both readings
    avg_fare: number;
    per_km: number; // revenue per km on trips with readings
    to_collect: number;
    collected: number;
    unpaid_trips: number;
    vehicle_days: number;
    utilization_pct: number;
    by_type: { type: string; count: number; amount: number }[];
  };
  daily: { date: string; revenue: number; expenses: number }[];
  counts: { bookings: number; trips: number; income: number; expenses: number };
}

/** Trips that earn revenue: everything except open enquiries. */
export const tripCounts = (t: Pick<Trip, "status">) => t.status !== "ENQUIRY";
/** Trips that occupy the vehicle. */
const tripUsesVehicle = (t: Pick<Trip, "status">) => t.status !== "ENQUIRY" && t.status !== "CANCELLED";
export const tripBalance = (t: Pick<Trip, "amount" | "received">) => Math.max(0, t.amount - t.received);

/** Calendar days (inclusive) of a trip that fall inside the month. */
export function tripDaysInMonth(t: Pick<Trip, "start_date" | "end_date">, month: string): string[] {
  const first = `${month}-01`;
  const last = `${month}-${String(daysInMonth(month)).padStart(2, "0")}`;
  const end = t.end_date && t.end_date >= t.start_date ? t.end_date : t.start_date;
  const from = t.start_date > first ? t.start_date : first;
  const to = end < last ? end : last;
  const days: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
  return days;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Nights of a stay that fall inside the month (checkout day exclusive). */
export function nightsInMonth(b: Pick<Booking, "check_in" | "check_out">, month: string): number {
  const start = `${month}-01`;
  const end = addDays(`${month}-${String(daysInMonth(month)).padStart(2, "0")}`, 1);
  const from = b.check_in > start ? b.check_in : start;
  const to = b.check_out < end ? b.check_out : end;
  return Math.max(0, diffDays(from, to));
}

export function computeMonthlyReport(input: {
  business: Business;
  month: string;
  units: Unit[];
  bookings: Booking[];
  trips?: Trip[];
  income: Income[];
  expenses: Expense[];
  shareholders: Shareholder[];
  managerName?: string;
}): MonthlyReport {
  const { business, month } = input;
  const warnings: string[] = [];

  const bookings = input.bookings.filter(
    (b) => !b.is_deleted && b.business_id === business.id && inMonth(b.check_in, month),
  );
  const income = input.income.filter(
    (i) => !i.is_deleted && i.business_id === business.id && inMonth(i.date, month),
  );
  const expenses = input.expenses.filter(
    (e) => !e.is_deleted && e.business_id === business.id && inMonth(e.date, month),
  );
  const units = input.units.filter((u) => u.business_id === business.id && u.status !== "INACTIVE");
  const allTrips = (input.trips ?? []).filter((t) => !t.is_deleted && t.business_id === business.id);
  const monthTrips = allTrips.filter((t) => inMonth(t.start_date, month));
  const trips = monthTrips.filter(tripCounts);

  const bookingRevenue = bookings.reduce((s, b) => s + b.amount, 0);
  const tripRevenue = trips.reduce((s, t) => s + t.amount, 0);
  const otherIncome = income.reduce((s, i) => s + i.amount, 0);
  const revenue = bookingRevenue + tripRevenue + otherIncome;

  const byChannel = new Map<string, { amount: number; count: number }>();
  for (const b of bookings) {
    const k = b.channel || "Direct";
    const c = byChannel.get(k) ?? { amount: 0, count: 0 };
    c.amount += b.amount;
    c.count += 1;
    byChannel.set(k, c);
  }
  for (const t of trips) {
    const k = t.source || "Other";
    const c = byChannel.get(k) ?? { amount: 0, count: 0 };
    c.amount += t.amount;
    c.count += 1;
    byChannel.set(k, c);
  }

  const byIncomeCat = new Map<string, number>();
  for (const i of income) byIncomeCat.set(i.category || "Other", (byIncomeCat.get(i.category || "Other") ?? 0) + i.amount);

  const cats: ExpenseCategory[] = expenseCategoriesFor(business.type).map((c) => c.value);
  for (const e of expenses) if (!cats.includes(e.category)) cats.push(e.category);
  const byCat = cats.map((category) => ({
    category,
    amount: expenses.filter((e) => e.category === category).reduce((s, e) => s + e.amount, 0),
  }));
  const expenseTotal = byCat.reduce((s, c) => s + c.amount, 0);

  const net = revenue - expenseTotal;
  const mgrPct = business.manager_share_pct;
  const managerShare = net > 0 ? round2((net * mgrPct) / 100) : 0;
  const pool = net > 0 ? round2(net - managerShare) : 0;

  const investors = input.shareholders.filter(
    (s) => s.business_id === business.id && s.status !== "INACTIVE",
  );
  const poolPctTotal = investors.reduce((s, i) => s + i.share_pct, 0);
  if (investors.length === 0) warnings.push("No investors are set up, so the investor pool isn't assigned to anyone.");
  else if (Math.abs(poolPctTotal - 100) > 0.01)
    warnings.push(`Investor shares add up to ${poolPctTotal}% instead of 100%. Fix them in Businesses → Shares.`);
  if (expenses.length === 0 && revenue > 0)
    warnings.push("No expenses are logged for this month yet, so net profit equals revenue.");
  if (net <= 0 && (revenue > 0 || expenseTotal > 0))
    warnings.push("This month made a loss, so no profit share is paid out.");

  const payouts: PayoutLine[] = [
    {
      id: "manager",
      name: input.managerName || "Operating partner",
      role: "MANAGER",
      pct_of_profit: mgrPct,
      amount: managerShare,
    },
    ...investors.map((i) => ({
      id: i.id,
      name: i.name,
      role: "INVESTOR" as const,
      pct_of_pool: i.share_pct,
      pct_of_profit: round2(((100 - mgrPct) * i.share_pct) / 100),
      amount: round2((pool * i.share_pct) / 100),
    })),
  ];

  // Occupancy (resorts only).
  let occupancy: MonthlyReport["occupancy"];
  const byUnit = units.map((u) => ({
    unit_id: u.id,
    unit: u.name,
    floor_label: u.floor_label,
    amount: 0,
    nights: 0,
  }));
  if (business.type === "RESORT") {
    const stays = input.bookings.filter((b) => !b.is_deleted && b.business_id === business.id);
    let booked = 0;
    for (const b of stays) {
      const n = nightsInMonth(b, month);
      booked += n;
      const row = byUnit.find((r) => r.unit_id === b.unit_id);
      if (row) row.nights += n;
    }
    for (const b of bookings) {
      const row = byUnit.find((r) => r.unit_id === b.unit_id);
      if (row) row.amount += b.amount;
    }
    const available = units.length * daysInMonth(month);
    const nightsSold = bookings.reduce((s, b) => s + b.nights, 0);
    occupancy = {
      room_nights_booked: booked,
      room_nights_available: available,
      pct: available ? round2((booked / available) * 100) : 0,
      adr: nightsSold ? round2(bookingRevenue / nightsSold) : 0,
    };
  }

  // Travels: trips, km, collections and vehicle use.
  let travel: MonthlyReport["travel"];
  if (business.type === "TRAVEL" || allTrips.length > 0) {
    const used = new Map<string, Set<string>>();
    for (const t of allTrips.filter(tripUsesVehicle)) {
      const set = used.get(t.unit_id) ?? new Set<string>();
      tripDaysInMonth(t, month).forEach((d) => set.add(d));
      used.set(t.unit_id, set);
    }
    const vehicleDays = [...used.values()].reduce((s, set) => s + set.size, 0);
    const withKm = trips.filter((t) => t.km_end > t.km_start && t.km_start > 0);
    const km = withKm.reduce((s, t) => s + (t.km_end - t.km_start), 0);
    const kmRevenue = withKm.reduce((s, t) => s + t.amount, 0);
    const byType = new Map<string, { count: number; amount: number }>();
    for (const t of trips) {
      const k = t.trip_type || "Other";
      const c = byType.get(k) ?? { count: 0, amount: 0 };
      c.count += 1;
      c.amount += t.amount;
      byType.set(k, c);
    }
    const unpaid = trips.filter((t) => tripBalance(t) > 0);
    const toCollect = unpaid.reduce((s, t) => s + tripBalance(t), 0);
    const paying = trips.filter((t) => t.status !== "CANCELLED");
    for (const row of byUnit) row.nights = used.get(row.unit_id)?.size ?? 0;
    for (const t of trips) {
      const row = byUnit.find((r) => r.unit_id === t.unit_id);
      if (row) row.amount += t.amount;
    }
    const available = units.length * daysInMonth(month);
    travel = {
      trips: trips.length,
      completed: trips.filter((t) => t.status === "COMPLETED").length,
      cancelled: monthTrips.filter((t) => t.status === "CANCELLED").length,
      enquiries: monthTrips.filter((t) => t.status === "ENQUIRY").length,
      km,
      avg_fare: paying.length ? round2(paying.reduce((s, t) => s + t.amount, 0) / paying.length) : 0,
      per_km: km ? round2(kmRevenue / km) : 0,
      to_collect: round2(toCollect),
      collected: round2(trips.reduce((s, t) => s + Math.min(t.received, t.amount), 0)),
      unpaid_trips: unpaid.length,
      vehicle_days: vehicleDays,
      utilization_pct: available ? round2((vehicleDays / available) * 100) : 0,
      by_type: [...byType].map(([type, v]) => ({ type, ...v })).sort((a, b) => b.amount - a.amount),
    };
    if (toCollect > 0) {
      warnings.push(`₹${Math.round(toCollect).toLocaleString("en-IN")} is still to be collected from ${unpaid.length} ${unpaid.length === 1 ? "trip" : "trips"} this month.`);
    }
  }

  // Daily series.
  const days = daysInMonth(month);
  const daily = Array.from({ length: days }, (_, i) => {
    const date = `${month}-${String(i + 1).padStart(2, "0")}`;
    return {
      date,
      revenue:
        bookings.filter((b) => b.check_in === date).reduce((s, b) => s + b.amount, 0) +
        trips.filter((t) => t.start_date === date).reduce((s, t) => s + t.amount, 0) +
        income.filter((x) => x.date === date).reduce((s, x) => s + x.amount, 0),
      expenses: expenses.filter((e) => e.date === date).reduce((s, e) => s + e.amount, 0),
    };
  });

  return {
    business_id: business.id,
    business_name: business.name,
    business_type: business.type,
    month,
    revenue: {
      total: round2(revenue),
      bookings: round2(bookingRevenue),
      trips: round2(tripRevenue),
      other_income: round2(otherIncome),
      by_channel: [...byChannel].map(([channel, v]) => ({ channel, ...v })).sort((a, b) => b.amount - a.amount),
      by_unit: byUnit,
      by_income_category: [...byIncomeCat].map(([category, amount]) => ({ category, amount })),
    },
    expenses: { total: round2(expenseTotal), by_category: byCat },
    net_profit: round2(net),
    margin_pct: revenue ? round2((net / revenue) * 100) : 0,
    manager_share_pct: mgrPct,
    manager_share: managerShare,
    investor_pool: pool,
    payouts,
    warnings,
    occupancy,
    travel,
    daily,
    counts: { bookings: bookings.length, trips: trips.length, income: income.length, expenses: expenses.length },
  };
}
