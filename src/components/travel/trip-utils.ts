import { clock, inr, phoneDigits } from "@/lib/format";
import { diffDays } from "@/lib/dates";
import type { Trip, Unit } from "@/lib/types";
import { reviewLink, trackLink, tripRef } from "@/lib/trip-ref";

export const balanceOf = (t: Pick<Trip, "amount" | "received">) => Math.max(0, t.amount - t.received);

export type PayState = "PAID" | "PART" | "UNPAID" | "NONE";
export function payState(t: Pick<Trip, "amount" | "received" | "status">): PayState {
  if (t.amount <= 0) return "NONE";
  if (t.received >= t.amount) return "PAID";
  if (t.received > 0) return "PART";
  return "UNPAID";
}

export const tripDays = (t: Pick<Trip, "start_date" | "end_date">) =>
  Math.max(1, diffDays(t.start_date, t.end_date && t.end_date >= t.start_date ? t.end_date : t.start_date) + 1);

export const kmRun = (t: Pick<Trip, "km_start" | "km_end">) =>
  t.km_start > 0 && t.km_end > t.km_start ? t.km_end - t.km_start : 0;

export function longDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", {
    weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
  });
}

export function vehicleName(u?: Pick<Unit, "name" | "floor_label">): string {
  if (!u) return "";
  return u.floor_label ? `${u.name} (${u.floor_label})` : u.name;
}

/** Ready-to-send WhatsApp text for the customer, worded for the trip's stage. */
export function whatsappMessage(t: Trip, businessName: string, vehicle?: Unit): string {
  const when = `${longDate(t.start_date)}${t.start_time ? `, ${clock(t.start_time)}` : ""}`;
  const back = t.end_date && t.end_date !== t.start_date ? `\nReturn: ${longDate(t.end_date)}` : "";
  const route = [t.pickup && `Pickup: ${t.pickup}`, t.destination && `Drop: ${t.destination}`].filter(Boolean).join("\n");
  const bal = balanceOf(t);
  const lines: string[] = [];
  if (t.status === "ENQUIRY") {
    lines.push(`Hello ${t.customer_name}, thank you for contacting ${businessName}.`);
    lines.push("", `Date: ${when}${back}`);
    if (route) lines.push(route);
    if (t.passengers) lines.push(`Passengers: ${t.passengers}`);
    if (t.amount > 0) lines.push("", `Fare: ${inr(t.amount)}`, "Reply YES to confirm your booking.");
    else lines.push("", "We will share the fare with you shortly.");
    lines.push("", `Booking ref: ${tripRef(t.id)}`, `Track your booking: ${trackLink(t.id, t.customer_phone)}`);
  } else if (t.status === "CANCELLED") {
    lines.push(`Hello ${t.customer_name}, your trip on ${when} with ${businessName} has been cancelled.`);
    if (t.received > t.amount) lines.push(`Refund due to you: ${inr(t.received - t.amount)}`);
  } else if (t.status === "COMPLETED") {
    lines.push(`Hello ${t.customer_name}, thank you for travelling with ${businessName}.`);
    const km = kmRun(t);
    if (km) lines.push("", `Distance: ${km} km`);
    lines.push(`Total fare: ${inr(t.amount)}`, `Paid: ${inr(Math.min(t.received, t.amount))}`);
    if (bal > 0) lines.push(`Balance to pay: ${inr(bal)}`);
    lines.push("", "We'd love to see you again. Please rate your trip on Google:", reviewLink());
  } else {
    lines.push(`Hello ${t.customer_name}, your booking with ${businessName} is confirmed.`);
    lines.push("", `Date: ${when}${back}`);
    if (route) lines.push(route);
    if (vehicle) lines.push(`Vehicle: ${vehicleName(vehicle)}`);
    if (t.driver) lines.push(`Driver: ${t.driver}`);
    lines.push("", `Fare: ${inr(t.amount)}`);
    if (t.received > 0) lines.push(`Advance received: ${inr(t.received)}`);
    if (bal > 0) lines.push(`Balance: ${inr(bal)}`);
    lines.push("", `Booking ref: ${tripRef(t.id)}`, `Track your trip: ${trackLink(t.id, t.customer_phone)}`);
    lines.push("", "Thank you!");
  }
  return lines.join("\n");
}

export const waLink = (phone: string, text: string) =>
  `https://wa.me/${phoneDigits(phone)}?text=${encodeURIComponent(text)}`;
export const telLink = (phone: string) => `tel:+${phoneDigits(phone)}`;
