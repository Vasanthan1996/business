import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { all, findById, insert, newId, nowIso } from "@/lib/db";
import { audit } from "@/lib/audit";
import { websiteEnquiryInput } from "@/lib/validation";
import { todayIST } from "@/lib/dates";
import { tripRef } from "@/lib/trip-ref";

/**
 * Public endpoint for the travels website's booking form.
 * Creates a trip with status ENQUIRY and source "Website". No login needed,
 * so it accepts only a small, validated set of fields, only from the
 * website origins listed in PUBLIC_BOOKING_ORIGINS, and is rate-limited.
 */

const DEFAULT_ORIGINS = "https://salar-murex.vercel.app";
const origins = () =>
  (process.env.PUBLIC_BOOKING_ORIGINS || DEFAULT_ORIGINS)
    .split(",")
    .map((o) => o.trim().replace(/\/$/, ""))
    .filter(Boolean);

function cors(origin: string | null) {
  const allowed = origin && origins().includes(origin) ? origin : "";
  return {
    "Access-Control-Allow-Origin": allowed,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

/** The website sends a short hint ("urbania", "coach", or a vehicle id); match it to one of the business's vehicles. */
function matchVehicle<T extends { id: string; name: string }>(fleet: T[], hint: string): T | undefined {
  const h = hint.trim().toLowerCase();
  if (!h) return undefined;
  const byId = fleet.find((u) => u.id.toLowerCase() === h);
  if (byId) return byId;
  const words: Record<string, RegExp> = { urbania: /urbania|force|tempo/i, coach: /tata|coach|ultra|bus/i };
  const re = words[h] ?? new RegExp(h.replace(/[^a-z0-9 ]/g, ""), "i");
  return fleet.find((u) => re.test(u.name));
}

const hits = new Map<string, number[]>();
function limited(ip: string) {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 10 * 60_000);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length > 5;
}

const reply = (origin: string | null, body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: cors(origin) });

export async function OPTIONS(req: Request) {
  return new Response(null, { status: 204, headers: cors(req.headers.get("origin")) });
}

export async function POST(req: Request) {
  const origin = req.headers.get("origin");
  if (origin && !origins().includes(origin.replace(/\/$/, ""))) {
    return reply(origin, { error: "Bookings from this website aren't accepted." }, 403);
  }
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (limited(ip)) {
    return reply(origin, { error: "Too many requests. Please call or WhatsApp us instead." }, 429);
  }
  try {
    const raw = await req.json();
    const d = websiteEnquiryInput.parse(raw);
    if (d.date < todayIST()) return reply(origin, { error: "Please choose today or a future date." }, 400);

    const business = await findById("Businesses", d.business_id);
    if (!business || business.type !== "TRAVEL" || business.status !== "ACTIVE") {
      return reply(origin, { error: "Online booking isn't available right now. Please call us." }, 404);
    }
    const fleet = (await all("Units"))
      .filter((u) => u.business_id === business.id && u.status !== "INACTIVE")
      .sort((a, b) => a.sort - b.sort);
    const vehicle = matchVehicle(fleet, d.vehicle) ?? fleet[0];
    if (!vehicle) {
      return reply(origin, { error: "Online booking isn't available right now. Please call us." }, 503);
    }

    const end = d.return_date && d.return_date >= d.date ? d.return_date : d.date;
    const row = {
      id: newId("TR"),
      business_id: business.id,
      unit_id: vehicle.id,
      customer_name: d.name,
      customer_phone: d.phone,
      trip_type: d.trip_type || "Other",
      pickup: d.pickup,
      destination: d.destination,
      start_date: d.date,
      start_time: d.time,
      end_date: end,
      passengers: d.passengers,
      driver: "",
      km_start: 0,
      km_end: 0,
      rate_type: "PACKAGE",
      rate: 0,
      amount: 0,
      received: 0,
      payment_mode: "",
      status: "ENQUIRY",
      source: "Website",
      remarks: d.message,
      is_deleted: false,
      created_by: "WEBSITE",
      created_at: nowIso(),
      updated_by: "",
      updated_at: "",
    };
    await insert("Trips", row);
    await audit({
      user: { id: "WEBSITE", name: "Website booking form", email: "", role: "USER" },
      action: "CREATE",
      entity: "Trip",
      entityId: row.id,
      businessId: business.id,
      summary: `Website enquiry from ${d.name} for ${d.date}${d.pickup || d.destination ? ` ${d.pickup || "?"}→${d.destination || "?"}` : ""}`,
      after: row,
    });
    return reply(origin, { ok: true, reference: tripRef(row.id) }, 201);
  } catch (e) {
    if (e instanceof ZodError) {
      const first = e.issues[0];
      if (first?.path[0] === "website") return reply(origin, { ok: true }, 201); // quietly drop bots
      return reply(origin, { error: first?.message ?? "Please check the form." }, 400);
    }
    console.error(e);
    return reply(origin, { error: "We couldn't save your booking. Please call or WhatsApp us." }, 500);
  }
}
