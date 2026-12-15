import { NextResponse } from "next/server";
import { all, findById } from "@/lib/db";
import { addDays, todayIST } from "@/lib/dates";

/**
 * Public, read-only: which dates a travels business is fully booked, for the
 * website's availability calendar. Returns dates only — no names, routes or
 * amounts. A day is booked when every active vehicle has a confirmed or
 * running trip on it. Enquiries and cancelled trips don't block a date.
 *
 * Also lists each vehicle's own booked dates, so a website can show the
 * calendar for the vehicle the customer picks.
 *
 * GET /api/public/availability?business=BIZ-…
 *   →  { booked: ["2026-12-03", …], vehicles: [{ id, name, seats, booked: [...] }] }
 */
const HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  // Browsers and Vercel's edge may reuse the answer for 2 minutes.
  "Cache-Control": "public, max-age=60, s-maxage=120, stale-while-revalidate=300",
};

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: HEADERS });
}

export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("business")?.trim() ?? "";
  try {
    const business = id ? await findById("Businesses", id) : null;
    if (!business || business.type !== "TRAVEL" || business.status !== "ACTIVE") {
      return NextResponse.json({ booked: [], vehicles: [] }, { status: 404, headers: HEADERS });
    }
    const vehicles = (await all("Units")).filter((u) => u.business_id === id && u.status !== "INACTIVE");
    const from = todayIST();
    const until = addDays(from, 365);
    const busy = new Map<string, Set<string>>(); // date → vehicles in use
    for (const t of await all("Trips")) {
      if (t.business_id !== id || t.is_deleted) continue;
      if (t.status !== "CONFIRMED" && t.status !== "ONGOING") continue;
      const end = t.end_date && t.end_date >= t.start_date ? t.end_date : t.start_date;
      for (let d = t.start_date < from ? from : t.start_date; d <= end && d <= until; d = addDays(d, 1)) {
        const set = busy.get(d) ?? new Set<string>();
        set.add(t.unit_id);
        busy.set(d, set);
      }
    }
    const need = Math.max(1, vehicles.length);
    const booked = [...busy].filter(([, set]) => set.size >= need).map(([d]) => d).sort();
    const perVehicle = [...vehicles]
      .sort((a, b) => a.sort - b.sort)
      .map((v) => ({
        id: v.id,
        name: v.name,
        seats: Number(v.floor) || 0,
        booked: [...busy].filter(([, set]) => set.has(v.id)).map(([d]) => d).sort(),
      }));
    return NextResponse.json({ booked, vehicles: perVehicle }, { headers: HEADERS });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ booked: [], vehicles: [] }, { status: 500, headers: HEADERS });
  }
}
