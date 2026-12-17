import { NextResponse } from "next/server";
import { all, findById } from "@/lib/db";
import { last4, tripRef } from "@/lib/trip-ref";

/**
 * Public, read-only trip status for the travels website's "Track your trip" box.
 * The customer gives the booking reference and the last 4 digits of their phone;
 * both must match. Returns status, date, route, vehicle and driver name only:
 * no fares, payments or the customer's full phone number.
 *
 * GET /api/public/trip?business=BIZ-…&ref=A1B2C3&p=1234
 */
const HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Cache-Control": "no-store",
};

const hits = new Map<string, number[]>();
function limited(ip: string) {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 10 * 60_000);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length > 30;
}

const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: HEADERS });

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: HEADERS });
}

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const id = q.get("business")?.trim() ?? "";
  const ref = (q.get("ref") ?? "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  const p = (q.get("p") ?? "").replace(/\D/g, "");
  if (!id || ref.length !== 6 || p.length !== 4) {
    return reply({ error: "Enter your 6-character booking reference and the last 4 digits of your phone." }, 400);
  }
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (limited(ip)) return reply({ error: "Too many tries. Please call us instead." }, 429);
  try {
    const business = await findById("Businesses", id);
    if (!business || business.type !== "TRAVEL" || business.status !== "ACTIVE") {
      return reply({ error: "Trip tracking isn't available right now." }, 404);
    }
    const trip = (await all("Trips")).find(
      (t) => t.business_id === id && !t.is_deleted && tripRef(t.id) === ref && last4(t.customer_phone) === p,
    );
    if (!trip) return reply({ error: "We couldn't find that booking. Check the reference and phone digits." }, 404);
    const vehicle = trip.unit_id ? await findById("Units", trip.unit_id) : null;
    return reply({
      ref,
      status: trip.status,
      name: trip.customer_name.split(" ")[0] ?? "",
      date: trip.start_date,
      time: trip.start_time,
      end_date: trip.end_date,
      pickup: trip.pickup,
      destination: trip.destination,
      passengers: trip.passengers,
      trip_type: trip.trip_type,
      vehicle: vehicle ? vehicle.name : "",
      driver: trip.status === "CONFIRMED" || trip.status === "ONGOING" ? trip.driver : "",
    });
  } catch (e) {
    console.error(e);
    return reply({ error: "Something went wrong. Please call us." }, 500);
  }
}
