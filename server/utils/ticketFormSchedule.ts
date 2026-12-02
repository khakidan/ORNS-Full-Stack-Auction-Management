/**
 * When the website's Auction Tickets form is open, worked out from the Key
 * Dates tab. Fluent Forms opens and closes the form by its own schedule
 * (`restrictions.scheduleForm`) and shows a plain-text message in its place
 * the rest of the time, so the app only keeps that schedule matching the
 * dates. Same approach as the Applications Manager's
 * shared/form-schedules.ts.
 */
import type { KeyDates, TicketFormSchedule } from "../../shared/apiTypes";

const ZONE = "America/Chicago";
const EVERY_DAY = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/** A real calendar date written YYYY-MM-DD (so not 2027-02-30). */
export function isDay(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const at = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(at.getTime()) && at.toISOString().slice(0, 10) === value;
}

/** "March 1, 2027". Noon keeps the date on its own day in any zone. */
const longDay = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: ZONE, month: "long", day: "numeric", year: "numeric" });

/** A Madison wall-clock time as the moment in UTC Fluent stores, whichever side of a clock change it's on. */
export function madisonMoment(day: string, time: string): string {
  const offset = new Intl.DateTimeFormat("en-US", { timeZone: ZONE, timeZoneName: "longOffset" })
    .formatToParts(new Date(`${day}T${time}Z`))
    .find((p) => p.type === "timeZoneName")!.value.replace("GMT", "");
  return new Date(`${day}T${time}${offset}`).toISOString();
}

export class InvalidKeyDatesError extends Error {}

/** Checks dates sent by the browser: all three or none, in order. */
export function validateKeyDates(input: unknown): KeyDates {
  const body = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const dates: KeyDates = { ticketsOpen: "", ticketsClose: "", auctionDate: "" };
  for (const key of Object.keys(dates) as (keyof KeyDates)[]) {
    const value = body[key] ?? "";
    if (value !== "" && !isDay(value)) throw new InvalidKeyDatesError("Each date must be a real calendar date.");
    dates[key] = value;
  }
  const filled = Object.values(dates).filter(Boolean).length;
  if (filled !== 0 && filled !== 3) throw new InvalidKeyDatesError("Fill in all three dates, or leave all three blank.");
  if (dates.ticketsClose < dates.ticketsOpen) throw new InvalidKeyDatesError("Ticket sales can't close before they open.");
  if (dates.auctionDate < dates.ticketsClose) throw new InvalidKeyDatesError("Ticket sales can't close after auction night.");
  return dates;
}

/** The schedule the dates give, or null while they're blank (the form is then left alone). */
export function scheduleFor(dates: KeyDates): TicketFormSchedule | null {
  if (!dates.ticketsOpen || !dates.ticketsClose || !dates.auctionDate) return null;
  const auction = `the ${dates.auctionDate.slice(0, 4)} ORNS Auction`;
  return {
    enabled: true,
    start: madisonMoment(dates.ticketsOpen, "00:00:00"),
    end: madisonMoment(dates.ticketsClose, "23:59:59"),
    selectedDays: EVERY_DAY,
    pendingMsg: `Tickets for ${auction} go on sale on ${longDay(dates.ticketsOpen)}.`,
    expiredMsg: `Ticket sales for ${auction} closed on ${longDay(dates.ticketsClose)}.`,
  };
}

const sameMoment = (a: string | null, b: string | null) => a === b || (!!a && !!b && Date.parse(a) === Date.parse(b));

/** Whether the form already has this schedule, so nothing is written when nothing changed. */
export function sameSchedule(a: TicketFormSchedule, b: TicketFormSchedule): boolean {
  const days = (list: string[] | null) => [...(list ?? [])].sort().join(",");
  return a.enabled === b.enabled && sameMoment(a.start, b.start) && sameMoment(a.end, b.end)
    && days(a.selectedDays) === days(b.selectedDays) && a.pendingMsg === b.pendingMsg && a.expiredMsg === b.expiredMsg;
}
