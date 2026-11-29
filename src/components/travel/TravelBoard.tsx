"use client";
import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { CalendarDays, Inbox, List, Plus } from "lucide-react";
import { api, useApi } from "@/lib/client";
import { inr, inrShort, TRIP_STATUS_COLOR } from "@/lib/format";
import { addDays, daysInMonth, monthLabel, todayIST } from "@/lib/dates";
import type { Trip, TripStatus, Unit } from "@/lib/types";
import { Button } from "../ui/Button";
import { Empty, ErrorNote, Loading } from "../ui/Misc";
import { Tabs } from "../ui/Tabs";
import { useToast } from "../ui/Toast";
import { TripCard, type QuickAction } from "./TripCard";
import { TripForm, blankTrip, tripDraftFrom, type TripDraft } from "./TripForm";
import { balanceOf, kmRun, longDate } from "./trip-utils";

type View = "upcoming" | "calendar" | "month";
type Filter = "ALL" | TripStatus | "DUE";

export function TravelBoard({ businessId, businessName, homeTown, vehicles, month, canEdit, onChanged }: {
  businessId: string; businessName: string; homeTown: string; vehicles: Unit[];
  month: string; canEdit: boolean; onChanged: () => void;
}) {
  const toast = useToast();
  const monthQ = useApi<{ entries: Trip[] }>(`/api/entries/trips?businessId=${businessId}&month=${month}`);
  const upQ = useApi<{ entries: Trip[] }>(`/api/entries/trips?businessId=${businessId}&scope=upcoming`);
  const [view, setView] = useState<View>("upcoming");
  const [draft, setDraft] = useState<TripDraft | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("ALL");

  const monthTrips = useMemo(() => monthQ.data?.entries ?? [], [monthQ.data]);
  const upcoming = useMemo(() => upQ.data?.entries ?? [], [upQ.data]);
  const known = useMemo(() => {
    const m = new Map<string, Trip>();
    [...monthTrips, ...upcoming].forEach((t) => m.set(t.id, t));
    return [...m.values()];
  }, [monthTrips, upcoming]);
  const vehicle = (id: string) => vehicles.find((v) => v.id === id);
  const today = todayIST();

  const reload = () => {
    monthQ.reload();
    upQ.reload();
    onChanged();
  };

  const startsHere = monthTrips.filter((t) => t.start_date.startsWith(month));
  const earning = startsHere.filter((t) => t.status !== "ENQUIRY");
  const kpi = {
    trips: earning.filter((t) => t.status !== "CANCELLED").length,
    revenue: earning.reduce((s, t) => s + t.amount, 0),
    due: earning.reduce((s, t) => s + balanceOf(t), 0),
    km: earning.reduce((s, t) => s + kmRun(t), 0),
    enquiries: upcoming.filter((t) => t.status === "ENQUIRY").length,
  };

  const defaultDate = today.startsWith(month) ? today : `${month}-01`;
  const newTrip = (date = defaultDate) => setDraft(blankTrip(vehicles[0], date, homeTown || "Pondicherry"));

  async function act(t: Trip, a: QuickAction) {
    const patch = async (body: Partial<Trip>, done: string) => {
      try {
        await api("PATCH", `/api/entries/trips/${t.id}`, body);
        toast(done);
        reload();
      } catch (e) {
        toast(e instanceof Error ? e.message : "Couldn't update the trip", "error");
      }
    };
    if (a === "confirm") {
      if (t.amount > 0) return patch({ status: "CONFIRMED" }, `${t.customer_name}'s trip confirmed`);
      return setDraft(tripDraftFrom(t, "CONFIRMED")); // needs a fare first
    }
    if (a === "start") {
      if (t.rate_type === "PER_KM" && !t.km_start) return setDraft(tripDraftFrom(t, "ONGOING")); // needs starting km
      return patch({ status: "ONGOING" }, "Trip started");
    }
    if (a === "complete") return setDraft(tripDraftFrom(t, "COMPLETED")); // closing km and payment
    if (a === "paid") return patch({ received: t.amount, payment_mode: t.payment_mode || "Cash" }, `${inr(balanceOf(t))} marked as received`);
  }

  const card = (t: Trip, i: number) => (
    <TripCard
      key={t.id}
      index={i}
      trip={t}
      vehicle={vehicle(t.unit_id)}
      businessName={businessName}
      canEdit={canEdit}
      onOpen={() => setDraft(tripDraftFrom(t))}
      onAction={(a) => void act(t, a)}
    />
  );

  if (vehicles.length === 0) {
    return <Empty title="No vehicles set up">Ask the admin to add the vehicle in Businesses &amp; shares → Vehicles.</Empty>;
  }

  return (
    <div className="space-y-5">
      {/* Month at a glance */}
      <div className="-mx-4 flex snap-x gap-2.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:grid sm:grid-cols-5 sm:overflow-visible sm:px-0">
        <Kpi label={`Trips in ${monthLabel(month).split(" ")[0]}`} value={String(kpi.trips)} color="var(--investor)" />
        <Kpi label="Revenue" value={inrShort(kpi.revenue)} color="var(--revenue)" />
        <Kpi label="To collect" value={inrShort(kpi.due)} color={kpi.due > 0 ? "var(--expense)" : "var(--profit)"} />
        <Kpi label="Km run" value={kpi.km.toLocaleString("en-IN")} color="var(--profit)" />
        <Kpi label="Open enquiries" value={String(kpi.enquiries)} color="var(--manager)" onClick={() => setView("upcoming")} />
      </div>

      {canEdit && (
        <Button onClick={() => newTrip(day ?? defaultDate)} className="h-12 w-full text-base md:hidden">
          <Plus className="size-5" /> New trip
        </Button>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs
          id="travel-view"
          value={view}
          onChange={setView}
          items={[
            { value: "upcoming", label: "Upcoming", icon: <Inbox className="size-4" /> },
            { value: "calendar", label: "Calendar", icon: <CalendarDays className="size-4" /> },
            { value: "month", label: "This month", icon: <List className="size-4" /> },
          ]}
        />
        {canEdit && (
          <div className="hidden md:block">
            <Button onClick={() => newTrip(day ?? defaultDate)}>
              <Plus className="size-4" /> New trip
            </Button>
          </div>
        )}
      </div>

      {(monthQ.error || upQ.error) && <ErrorNote>{monthQ.error || upQ.error}</ErrorNote>}

      {view === "upcoming" && (
        upQ.loading && !upQ.data ? <Loading /> : <Upcoming trips={upcoming} today={today} card={card} canEdit={canEdit} onNew={() => newTrip(today)} />
      )}

      {view === "calendar" && (
        monthQ.loading && !monthQ.data ? <Loading /> : (
          <div className="space-y-4">
            <MonthGrid month={month} trips={monthTrips} today={today} selected={day} onSelect={setDay} />
            {day && (
              <section className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-base font-semibold">{longDate(day)}</h3>
                  {canEdit && <Button variant="soft" size="sm" onClick={() => newTrip(day)}><Plus className="size-3.5" /> Add trip</Button>}
                </div>
                {(() => {
                  const list = monthTrips
                    .filter((t) => t.start_date <= day && (t.end_date || t.start_date) >= day)
                    .sort((a, b) => (a.start_time || "99").localeCompare(b.start_time || "99"));
                  return list.length ? <div className="grid gap-3 xl:grid-cols-2">{list.map(card)}</div>
                    : <p className="text-sm text-muted">No trips on this day.</p>;
                })()}
              </section>
            )}
          </div>
        )
      )}

      {view === "month" && (
        monthQ.loading && !monthQ.data ? <Loading /> : (
          <MonthList trips={startsHere} filter={filter} setFilter={setFilter} card={card} />
        )
      )}


      <TripForm
        draft={draft}
        onClose={() => setDraft(null)}
        onSaved={reload}
        vehicles={vehicles}
        businessId={businessId}
        canEdit={canEdit}
        allTrips={known}
      />
    </div>
  );
}

function Kpi({ label, value, color, onClick }: { label: string; value: string; color: string; onClick?: () => void }) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag onClick={onClick} className="glass min-w-[8.5rem] snap-start rounded-2xl px-4 py-3 text-left">
      <p className="flex items-center gap-1.5 text-xs text-muted">
        <span className="h-2.5 w-1 rounded-full" style={{ background: color }} />{label}
      </p>
      <p className="num mt-0.5 text-xl font-semibold">{value}</p>
    </Tag>
  );
}

function Upcoming({ trips, today, card, canEdit, onNew }: {
  trips: Trip[]; today: string; card: (t: Trip, i: number) => React.ReactNode; canEdit: boolean; onNew: () => void;
}) {
  if (trips.length === 0) {
    return (
      <Empty title="Nothing coming up" action={canEdit ? <Button variant="soft" onClick={onNew}>Add a trip</Button> : undefined}>
        New enquiries from the website, phone and WhatsApp will show here until they are confirmed or done.
      </Empty>
    );
  }
  const enquiries = trips.filter((t) => t.status === "ENQUIRY");
  const ongoing = trips.filter((t) => t.status === "ONGOING");
  const confirmed = trips.filter((t) => t.status === "CONFIRMED");
  const byDay = new Map<string, Trip[]>();
  confirmed.forEach((t) => byDay.set(t.start_date, [...(byDay.get(t.start_date) ?? []), t]));
  const dayTitle = (d: string) =>
    d === today ? "Today" : d === addDays(today, 1) ? "Tomorrow" : d < today ? `Overdue, ${longDate(d)}` : longDate(d);

  let i = 0;
  return (
    <div className="space-y-6">
      {enquiries.length > 0 && (
        <Group title={`New enquiries (${enquiries.length})`} note="Reply quickly: tap WhatsApp to send the quote, then Confirm." color="var(--manager)">
          {enquiries.map((t) => card(t, i++))}
        </Group>
      )}
      {ongoing.length > 0 && (
        <Group title="On the road now" color="var(--revenue)">{ongoing.map((t) => card(t, i++))}</Group>
      )}
      {[...byDay].map(([d, list]) => (
        <Group key={d} title={dayTitle(d)} color={d < today ? "var(--expense)" : "var(--investor)"}>
          {list.map((t) => card(t, i++))}
        </Group>
      ))}
    </div>
  );
}

function Group({ title, note, color, children }: { title: string; note?: string; color: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <div>
        <h3 className="flex items-center gap-2 font-display text-base font-semibold">
          <span className="size-2 rounded-full" style={{ background: color }} />{title}
        </h3>
        {note && <p className="mt-0.5 text-[13px] text-muted">{note}</p>}
      </div>
      <div className="grid gap-3 xl:grid-cols-2">{children}</div>
    </section>
  );
}

function MonthGrid({ month, trips, today, selected, onSelect }: {
  month: string; trips: Trip[]; today: string; selected: string | null; onSelect: (d: string) => void;
}) {
  const n = daysInMonth(month);
  const firstWeekday = (new Date(`${month}-01T00:00:00Z`).getUTCDay() + 6) % 7; // Monday = 0
  const cells: (string | null)[] = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from({ length: n }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`),
  ];
  const on = (d: string) => trips.filter((t) => t.status !== "CANCELLED" && t.start_date <= d && (t.end_date || t.start_date) >= d);

  return (
    <div className="glass rounded-3xl p-2.5 sm:p-4">
      <div className="grid grid-cols-7 gap-1 pb-1.5 text-center text-[11px] text-muted">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((w) => <span key={w}>{w}</span>)}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {cells.map((d, i) => {
          if (!d) return <span key={`x${i}`} />;
          const list = on(d);
          const isSel = selected === d;
          const value = list.filter((t) => t.start_date === d && t.status !== "ENQUIRY").reduce((s, t) => s + t.amount, 0);
          return (
            <button
              key={d}
              type="button"
              onClick={() => onSelect(d)}
              aria-pressed={isSel}
              aria-label={`${longDate(d)}: ${list.length} ${list.length === 1 ? "trip" : "trips"}`}
              className={`relative flex min-h-16 flex-col rounded-xl p-1.5 text-left transition sm:min-h-24 sm:p-2 ${isSel ? "bg-ink text-bg" : list.length ? "bg-glass-strong hover:ring-2 hover:ring-investor/40" : "hover:bg-line/60"}`}
            >
              <span className={`num text-xs font-semibold sm:text-sm ${d === today && !isSel ? "text-revenue" : ""}`}>{Number(d.slice(8))}</span>
              <span className="mt-auto flex flex-wrap gap-0.5">
                {list.slice(0, 4).map((t) => (
                  <span key={t.id} className="h-1.5 w-full rounded-full sm:h-2" style={{ background: TRIP_STATUS_COLOR[t.status] }} />
                ))}
              </span>
              {value > 0 && <span className={`num mt-1 hidden text-[11px] sm:block ${isSel ? "opacity-80" : "text-muted"}`}>{inrShort(value)}</span>}
            </button>
          );
        })}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 px-1 text-xs text-muted">
        {(["ENQUIRY", "CONFIRMED", "ONGOING", "COMPLETED"] as TripStatus[]).map((s) => (
          <span key={s} className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-full" style={{ background: TRIP_STATUS_COLOR[s] }} />
            {s === "ONGOING" ? "On trip" : s.charAt(0) + s.slice(1).toLowerCase()}
          </span>
        ))}
        <span>Tap a day to see its trips.</span>
      </div>
    </div>
  );
}

function MonthList({ trips, filter, setFilter, card }: {
  trips: Trip[]; filter: Filter; setFilter: (f: Filter) => void; card: (t: Trip, i: number) => React.ReactNode;
}) {
  const chips: { v: Filter; label: string }[] = [
    { v: "ALL", label: "All" },
    { v: "ENQUIRY", label: "Enquiries" },
    { v: "CONFIRMED", label: "Confirmed" },
    { v: "COMPLETED", label: "Completed" },
    { v: "CANCELLED", label: "Cancelled" },
    { v: "DUE", label: "Payment due" },
  ];
  const count = (f: Filter) =>
    f === "ALL" ? trips.length : f === "DUE" ? trips.filter((t) => t.status !== "ENQUIRY" && balanceOf(t) > 0).length : trips.filter((t) => t.status === f).length;
  const list = trips
    .filter((t) => (filter === "ALL" ? true : filter === "DUE" ? t.status !== "ENQUIRY" && balanceOf(t) > 0 : t.status === filter))
    .sort((a, b) => `${a.start_date}${a.start_time}`.localeCompare(`${b.start_date}${b.start_time}`));
  return (
    <div className="space-y-4">
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0">
        {chips.map((c) => (
          <button
            key={c.v}
            type="button"
            onClick={() => setFilter(c.v)}
            aria-pressed={filter === c.v}
            className={`h-8 shrink-0 rounded-full px-3 text-[13px] font-medium transition ${filter === c.v ? "bg-ink text-bg" : "glass text-muted hover:text-ink"}`}
          >
            {c.label} <span className="num opacity-70">{count(c.v)}</span>
          </button>
        ))}
      </div>
      <AnimatePresence mode="popLayout">
        {list.length === 0 ? (
          <motion.p key="none" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="py-8 text-center text-sm text-muted">
            No trips match this filter.
          </motion.p>
        ) : (
          <div className="grid gap-3 xl:grid-cols-2">{list.map(card)}</div>
        )}
      </AnimatePresence>
    </div>
  );
}
