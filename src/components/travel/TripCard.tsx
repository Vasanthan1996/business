"use client";
import { motion } from "framer-motion";
import { BusFront, CheckCircle2, MessageCircle, Phone, Play, Users, Wallet } from "lucide-react";
import { clock, inr, TRIP_STATUS_COLOR } from "@/lib/format";
import { TRIP_STATUSES, type Trip, type Unit } from "@/lib/types";
import { balanceOf, kmRun, payState, telLink, tripDays, waLink, whatsappMessage } from "./trip-utils";

export type QuickAction = "confirm" | "start" | "complete" | "paid";

/**
 * A trip as a ticket: the stub on the left carries the time and date, the
 * body carries the route. The stub's colour is the trip's status.
 */
export function TripCard({ trip, vehicle, businessName, canEdit, onOpen, onAction, index = 0 }: {
  trip: Trip; vehicle?: Unit; businessName: string; canEdit: boolean;
  onOpen: () => void; onAction: (a: QuickAction) => void; index?: number;
}) {
  const color = TRIP_STATUS_COLOR[trip.status];
  const status = TRIP_STATUSES.find((s) => s.value === trip.status)?.label ?? trip.status;
  const pay = payState(trip);
  const bal = balanceOf(trip);
  const days = tripDays(trip);
  const km = kmRun(trip);
  const d = new Date(`${trip.start_date}T00:00:00Z`);
  const dim = trip.status === "CANCELLED";

  const next: { a: QuickAction; label: string; icon: React.ReactNode } | null =
    trip.status === "ENQUIRY" ? { a: "confirm", label: "Confirm", icon: <CheckCircle2 className="size-4" /> }
    : trip.status === "CONFIRMED" ? { a: "start", label: "Start trip", icon: <Play className="size-4" /> }
    : trip.status === "ONGOING" ? { a: "complete", label: "Complete", icon: <CheckCircle2 className="size-4" /> }
    : trip.status === "COMPLETED" && bal > 0 ? { a: "paid", label: "Mark paid", icon: <Wallet className="size-4" /> }
    : null;

  return (
    <motion.article
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(index, 8) * 0.04 }}
      className={`glass relative flex overflow-hidden rounded-3xl ${dim ? "opacity-60" : ""}`}
    >
      {/* Stub */}
      <button
        type="button"
        onClick={onOpen}
        className="relative flex w-[5.5rem] shrink-0 flex-col items-center justify-center gap-0.5 px-2 py-4 text-white sm:w-24"
        style={{ background: `linear-gradient(160deg, color-mix(in oklab, ${color} 78%, white), ${color})` }}
        aria-label={`Open ${trip.customer_name}'s trip`}
      >
        <span className="num text-lg font-semibold leading-none">{trip.start_time ? clock(trip.start_time).replace(/ (am|pm)/, "") : "—"}</span>
        <span className="text-[11px] opacity-90">{trip.start_time ? clock(trip.start_time).slice(-2) : "time TBC"}</span>
        <span className="mt-2 num text-2xl font-semibold leading-none">{d.getUTCDate()}</span>
        <span className="text-[11px] opacity-90">
          {d.toLocaleDateString("en-IN", { month: "short", timeZone: "UTC" })}, {d.toLocaleDateString("en-IN", { weekday: "short", timeZone: "UTC" })}
        </span>
        {days > 1 && <span className="mt-1 rounded-full bg-white/25 px-2 py-0.5 text-[10px] font-semibold">{days} days</span>}
      </button>

      {/* Perforation */}
      <div aria-hidden className="relative w-0 border-l-2 border-dashed border-line">
        <span className="absolute -left-[9px] -top-2 size-4 rounded-full bg-bg" />
        <span className="absolute -bottom-2 -left-[9px] size-4 rounded-full bg-bg" />
      </div>

      {/* Body */}
      <div className="min-w-0 flex-1 p-4">
        <button type="button" onClick={onOpen} className="block w-full text-left">
          <div className="flex items-start justify-between gap-2">
            <p className="truncate font-display text-base font-semibold">{trip.customer_name}</p>
            <span className="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold" style={{ color, background: `color-mix(in oklab, ${color} 15%, transparent)` }}>
              {status}
            </span>
          </div>

          <ol className="mt-2 space-y-1 text-sm">
            <li className="flex items-center gap-2">
              <span className="size-2.5 shrink-0 rounded-full border-2" style={{ borderColor: color }} />
              <span className="truncate">{trip.pickup || <span className="text-muted">Pickup not set</span>}</span>
            </li>
            <li aria-hidden className="ml-[4px] h-2 border-l-2 border-dotted border-line" />
            <li className="flex items-center gap-2">
              <span className="size-2.5 shrink-0 rounded-full" style={{ background: color }} />
              <span className="truncate font-medium">{trip.destination || <span className="font-normal text-muted">Drop not set</span>}</span>
            </li>
          </ol>

          <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
            <span>{trip.trip_type}</span>
            {trip.passengers > 0 && <span className="flex items-center gap-1"><Users className="size-3.5" />{trip.passengers}</span>}
            {vehicle && <span className="flex items-center gap-1"><BusFront className="size-3.5" />{vehicle.name}</span>}
            {trip.driver && <span>Driver {trip.driver}</span>}
            {km > 0 && <span className="num">{km} km</span>}
          </div>

          <div className="mt-2.5 flex items-baseline gap-2">
            {trip.amount > 0 ? (
              <>
                <span className="num text-lg font-semibold">{inr(trip.amount)}</span>
                {pay === "PAID" && <span className="text-xs font-medium text-profit">Paid</span>}
                {pay === "PART" && <span className="text-xs font-medium text-manager">{inr(bal)} due</span>}
                {pay === "UNPAID" && !dim && <span className="text-xs font-medium text-expense">Unpaid</span>}
              </>
            ) : (
              <span className="text-sm text-muted">{trip.status === "ENQUIRY" ? "Fare not quoted yet" : "No fare entered"}</span>
            )}
          </div>
        </button>

        <div className="mt-3 flex flex-wrap gap-2">
          {trip.customer_phone && (
            <>
              <a href={telLink(trip.customer_phone)} className="glass inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium hover:bg-glass-strong">
                <Phone className="size-4" /> Call
              </a>
              <a
                href={waLink(trip.customer_phone, whatsappMessage(trip, businessName, vehicle))}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#25a35a]/15 px-3 text-[13px] font-medium text-[#1d8a4b] hover:bg-[#25a35a]/25 dark:text-[#5fd68f]"
              >
                <MessageCircle className="size-4" /> WhatsApp
              </a>
            </>
          )}
          {canEdit && next && (
            <button
              type="button"
              onClick={() => onAction(next.a)}
              className="ml-auto inline-flex h-9 items-center gap-1.5 rounded-full bg-ink px-3.5 text-[13px] font-medium text-bg hover:opacity-90"
            >
              {next.icon} {next.label}
            </button>
          )}
        </div>
      </div>
    </motion.article>
  );
}
