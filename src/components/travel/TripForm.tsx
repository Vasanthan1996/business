"use client";
import { useMemo, useState } from "react";
import { AlertTriangle, Calculator } from "lucide-react";
import { Drawer } from "../ui/Drawer";
import { Button } from "../ui/Button";
import { Field, Input, Select, Textarea } from "../ui/Field";
import { ErrorNote } from "../ui/Misc";
import { useToast } from "../ui/Toast";
import { api } from "@/lib/client";
import { inr, TRIP_STATUS_COLOR } from "@/lib/format";
import {
  PAYMENT_MODES, RATE_TYPES, TRIP_SOURCES, TRIP_STATUSES, TRIP_TYPES,
  type Trip, type TripStatus, type Unit,
} from "@/lib/types";
import { tripDays } from "./trip-utils";

export interface TripDraft {
  id?: string;
  unit_id: string; customer_name: string; customer_phone: string; trip_type: string;
  pickup: string; destination: string; start_date: string; start_time: string; end_date: string;
  passengers: string; driver: string; km_start: string; km_end: string;
  rate_type: Trip["rate_type"]; rate: string; amount: string; received: string; payment_mode: string;
  status: TripStatus; source: string; remarks: string;
}

const s = (n: number) => (n ? String(n) : "");

export const blankTrip = (unit: Unit | undefined, date: string, pickup = "Pondicherry"): TripDraft => ({
  unit_id: unit?.id ?? "", customer_name: "", customer_phone: "", trip_type: "Local",
  pickup, destination: "", start_date: date, start_time: "", end_date: date,
  passengers: "", driver: "", km_start: "", km_end: "",
  rate_type: "PACKAGE", rate: unit?.base_rate ? String(unit.base_rate) : "", amount: "", received: "", payment_mode: "",
  status: "CONFIRMED", source: "Phone call", remarks: "",
});

export const tripDraftFrom = (t: Trip, status?: TripStatus): TripDraft => ({
  id: t.id, unit_id: t.unit_id, customer_name: t.customer_name, customer_phone: t.customer_phone,
  trip_type: t.trip_type || "Local", pickup: t.pickup, destination: t.destination,
  start_date: t.start_date, start_time: t.start_time, end_date: t.end_date || t.start_date,
  passengers: s(t.passengers), driver: t.driver, km_start: s(t.km_start), km_end: s(t.km_end),
  rate_type: t.rate_type || "PACKAGE", rate: s(t.rate), amount: s(t.amount), received: s(t.received),
  payment_mode: t.payment_mode, status: status ?? t.status, source: t.source || "Other", remarks: t.remarks,
});

export function TripForm({ draft, onClose, onSaved, vehicles, businessId, canEdit, allTrips }: {
  draft: TripDraft | null; onClose: () => void; onSaved: () => void; vehicles: Unit[];
  businessId: string; canEdit: boolean; allTrips: Trip[];
}) {
  const toast = useToast();
  const [f, setF] = useState<TripDraft | null>(draft);
  const [busy, setBusy] = useState<"save" | "delete" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [prev, setPrev] = useState(draft);
  if (draft !== prev) {
    setPrev(draft);
    setF(draft);
    setError(null);
    setConfirmDelete(false);
  }

  // Suggestions from earlier trips, so regular places and drivers are one tap away.
  const places = useMemo(() => {
    const set = new Set(["Pondicherry", "Chennai Airport", "Auroville", "Mahabalipuram", "Tiruvannamalai", "Velankanni", "Chidambaram"]);
    allTrips.forEach((t) => { if (t.pickup) set.add(t.pickup); if (t.destination) set.add(t.destination); });
    return [...set];
  }, [allTrips]);
  const drivers = useMemo(() => [...new Set(allTrips.map((t) => t.driver).filter(Boolean))], [allTrips]);

  const set = <K extends keyof TripDraft>(k: K, v: TripDraft[K]) => setF((x) => (x ? { ...x, [k]: v } : x));

  const editing = !!f?.id;
  const km = f && Number(f.km_end) > Number(f.km_start) && Number(f.km_start) > 0 ? Number(f.km_end) - Number(f.km_start) : 0;
  const days = f ? tripDays({ start_date: f.start_date, end_date: f.end_date || f.start_date }) : 1;
  const rate = Number(f?.rate) || 0;
  const suggested = !f || !rate ? 0 : f.rate_type === "PER_KM" ? (km ? km * rate : 0) : f.rate_type === "PER_DAY" ? days * rate : 0;
  const amount = Number(f?.amount) || 0;
  const received = Number(f?.received) || 0;
  const balance = Math.max(0, amount - received);

  const clash = useMemo(() => {
    if (!f || f.status === "CANCELLED" || f.status === "ENQUIRY") return null;
    const end = f.end_date || f.start_date;
    return allTrips.find((t) =>
      t.id !== f.id && t.unit_id === f.unit_id && (t.status === "CONFIRMED" || t.status === "ONGOING") &&
      t.start_date <= end && (t.end_date || t.start_date) >= f.start_date,
    ) ?? null;
  }, [f, allTrips]);

  if (!f) return <Drawer open={false} onClose={onClose} title=""><div /></Drawer>;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!f) return;
    setBusy("save");
    setError(null);
    try {
      const body = {
        ...f,
        business_id: businessId,
        end_date: f.end_date || f.start_date,
        passengers: Number(f.passengers) || 0,
        km_start: Number(f.km_start) || 0,
        km_end: Number(f.km_end) || 0,
        rate,
        amount,
        received,
      };
      if (editing) await api("PATCH", `/api/entries/trips/${f.id}`, body);
      else await api("POST", "/api/entries/trips", body);
      toast(editing ? "Trip updated" : f.status === "ENQUIRY" ? "Enquiry saved" : "Trip booked");
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save the trip");
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    if (!f?.id) return;
    setBusy("delete");
    try {
      await api("DELETE", `/api/entries/trips/${f.id}`);
      toast("Trip removed");
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't remove the trip");
    } finally {
      setBusy(null);
    }
  }

  return (
    <Drawer
      open={!!draft}
      onClose={onClose}
      title={editing ? (canEdit ? "Edit trip" : "Trip") : "New trip"}
      subtitle={editing && canEdit ? "Changes are recorded in the change log." : undefined}
      footer={canEdit ? (
        <>
          {editing && (confirmDelete ? (
            <Button variant="danger" busy={busy === "delete"} onClick={remove} className="mr-auto">Confirm remove</Button>
          ) : (
            <Button variant="ghost" onClick={() => setConfirmDelete(true)} className="mr-auto text-expense">Remove</Button>
          ))}
          <Button variant="soft" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="trip-form" busy={busy === "save"}>
            {editing ? "Save changes" : f.status === "ENQUIRY" ? "Save enquiry" : "Book trip"}
          </Button>
        </>
      ) : undefined}
    >
      <form id="trip-form" onSubmit={save}>
        <fieldset disabled={!canEdit} className="space-y-6">
          <div role="radiogroup" aria-label="Trip status" className="flex flex-wrap gap-1.5">
            {TRIP_STATUSES.map((st) => {
              const on = f.status === st.value;
              const c = TRIP_STATUS_COLOR[st.value];
              return (
                <button
                  key={st.value}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => set("status", st.value)}
                  className="h-8 rounded-full border px-3 text-[13px] font-medium transition"
                  style={on
                    ? { background: c, borderColor: c, color: "white" }
                    : { borderColor: "var(--line)", color: "var(--muted)" }}
                >
                  {st.label}
                </button>
              );
            })}
          </div>

          <Section title="Customer">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Name"><Input value={f.customer_name} onChange={(e) => set("customer_name", e.target.value)} required autoFocus={!editing} /></Field>
              <Field label="Phone"><Input type="tel" inputMode="tel" value={f.customer_phone} onChange={(e) => set("customer_phone", e.target.value)} placeholder="98765 43210" /></Field>
            </div>
            <Field label="How they found us">
              <Select value={f.source} onChange={(e) => set("source", e.target.value)}>
                {TRIP_SOURCES.map((x) => <option key={x}>{x}</option>)}
              </Select>
            </Field>
          </Section>

          <Section title="Trip">
            <Field label="Trip type">
              <Select value={f.trip_type} onChange={(e) => set("trip_type", e.target.value)}>
                {TRIP_TYPES.map((x) => <option key={x}>{x}</option>)}
              </Select>
            </Field>
            <datalist id="trip-places">{places.map((p) => <option key={p} value={p} />)}</datalist>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Pickup"><Input list="trip-places" value={f.pickup} onChange={(e) => set("pickup", e.target.value)} /></Field>
              <Field label="Drop / destination"><Input list="trip-places" value={f.destination} onChange={(e) => set("destination", e.target.value)} /></Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Start date">
                <Input
                  type="date"
                  value={f.start_date}
                  onChange={(e) => {
                    const v = e.target.value;
                    setF((x) => (x ? { ...x, start_date: v, end_date: !x.end_date || x.end_date < v ? v : x.end_date } : x));
                  }}
                  required
                />
              </Field>
              <Field label="Pickup time"><Input type="time" value={f.start_time} onChange={(e) => set("start_time", e.target.value)} /></Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Return date" hint={days > 1 ? `${days} days` : "Same day"}>
                <Input type="date" min={f.start_date} value={f.end_date} onChange={(e) => set("end_date", e.target.value)} />
              </Field>
              <Field label="Passengers"><Input type="number" inputMode="numeric" min={0} value={f.passengers} onChange={(e) => set("passengers", e.target.value)} /></Field>
            </div>
          </Section>

          <Section title="Vehicle and driver">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Vehicle">
                <Select value={f.unit_id} onChange={(e) => set("unit_id", e.target.value)} required>
                  {vehicles.map((v) => <option key={v.id} value={v.id}>{v.name}{v.floor_label ? ` (${v.floor_label})` : ""}</option>)}
                </Select>
              </Field>
              <Field label="Driver">
                <Input list="trip-drivers" value={f.driver} onChange={(e) => set("driver", e.target.value)} />
                <datalist id="trip-drivers">{drivers.map((d) => <option key={d} value={d} />)}</datalist>
              </Field>
            </div>
            {clash && (
              <p className="flex items-start gap-2 rounded-xl bg-manager/12 px-3 py-2 text-[13px]">
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-manager" />
                This vehicle also has {clash.customer_name}&apos;s trip on {clash.start_date}
                {clash.start_time ? ` at ${clash.start_time}` : ""}. Check the timings work.
              </p>
            )}
            <div className="grid grid-cols-2 gap-3">
              <Field label="Starting km"><Input type="number" inputMode="numeric" min={0} value={f.km_start} onChange={(e) => set("km_start", e.target.value)} /></Field>
              <Field label="Closing km" hint={km ? `${km} km run` : undefined}>
                <Input type="number" inputMode="numeric" min={0} value={f.km_end} onChange={(e) => set("km_end", e.target.value)} />
              </Field>
            </div>
          </Section>

          <Section title="Fare and payment">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Charged as">
                <Select value={f.rate_type} onChange={(e) => set("rate_type", e.target.value as TripDraft["rate_type"])}>
                  {RATE_TYPES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                </Select>
              </Field>
              {f.rate_type !== "PACKAGE" && (
                <Field label={f.rate_type === "PER_KM" ? "Rate per km (₹)" : "Rate per day (₹)"}>
                  <Input type="number" inputMode="decimal" min={0} value={f.rate} onChange={(e) => set("rate", e.target.value)} />
                </Field>
              )}
            </div>
            {suggested > 0 && Math.round(suggested) !== amount && (
              <button
                type="button"
                onClick={() => set("amount", String(Math.round(suggested)))}
                className="flex w-full items-center gap-2 rounded-xl border border-dashed border-investor/50 px-3 py-2 text-left text-[13px] text-investor hover:bg-investor/8"
              >
                <Calculator className="size-4 shrink-0" />
                {f.rate_type === "PER_KM" ? `${km} km × ${inr(rate)}` : `${days} ${days === 1 ? "day" : "days"} × ${inr(rate)}`} = {inr(suggested)}. Use this fare
              </button>
            )}
            <div className="grid grid-cols-2 gap-3">
              <Field
                label={f.status === "CANCELLED" ? "Cancellation charge kept (₹)" : "Total fare (₹)"}
                hint={f.status === "CANCELLED" ? "Counts as revenue. Enter 0 if nothing was kept." : "Include driver bata, tolls and parking you charge."}
              >
                <Input type="number" inputMode="decimal" min={0} value={f.amount} onChange={(e) => set("amount", e.target.value)} required={f.status !== "ENQUIRY" && f.status !== "CANCELLED"} />
              </Field>
              <Field label="Received so far (₹)" hint={amount > 0 ? (balance > 0 ? `Balance ${inr(balance)}` : "Fully paid") : undefined}>
                <Input type="number" inputMode="decimal" min={0} value={f.received} onChange={(e) => set("received", e.target.value)} />
              </Field>
            </div>
            <Field label="Paid by">
              <Select value={f.payment_mode} onChange={(e) => set("payment_mode", e.target.value)}>
                <option value="">Not paid yet</option>
                {PAYMENT_MODES.map((m) => <option key={m}>{m}</option>)}
              </Select>
            </Field>
          </Section>

          <Field label="Notes">
            <Textarea value={f.remarks} onChange={(e) => set("remarks", e.target.value)} placeholder="Flight number, luggage, child seat, places to visit…" />
          </Field>
        </fieldset>
        {error && <div className="mt-4"><ErrorNote>{error}</ErrorNote></div>}
      </form>
    </Drawer>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h3 className="border-b border-line pb-1.5 font-display text-sm font-semibold">{title}</h3>
      {children}
    </section>
  );
}
