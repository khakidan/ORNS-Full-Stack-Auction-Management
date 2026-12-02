import type { KeyDates, KeyDatesView } from "../../shared/apiTypes";
import { withLock } from "../utils/asyncLock";
import { sameSchedule, scheduleFor } from "../utils/ticketFormSchedule";
import { getAdminFirestore } from "./firebaseAdmin";
import { fluentFormsApiFromEnv } from "./fluentFormsApi";

/**
 * The auction's Key Dates (Firestore `settings/keyDates`) and the website
 * ticket form's schedule that follows them (ticketFormSchedule.ts).
 *
 * In trial mode (the default) nothing is written to the website: the tab
 * and the log say what would change. TICKET_FORM_SCHEDULE_MODE=write on the
 * server turns writing on, and then only a schedule that differs is sent.
 */
const DOC = () => getAdminFirestore().collection("settings").doc("keyDates");
const LOCK = "ticket-form-schedule";

const mode = (): KeyDatesView["mode"] => (process.env.TICKET_FORM_SCHEDULE_MODE?.trim() === "write" ? "write" : "trial");

export async function getKeyDates(): Promise<KeyDates> {
  const d = (await DOC().get()).data() || {};
  const text = (v: unknown) => (typeof v === "string" ? v : "");
  return { ticketsOpen: text(d.ticketsOpen), ticketsClose: text(d.ticketsClose), auctionDate: text(d.auctionDate) };
}

/** Saves the dates; returns what they replaced, for Action History. */
export async function saveKeyDates(dates: KeyDates, updatedBy: string): Promise<KeyDates> {
  return withLock(LOCK, async () => {
    const before = await getKeyDates();
    await DOC().set({ ...dates, updatedAt: new Date(), updatedBy });
    return before;
  });
}

/** Plain words for the tab; WordPress's own text goes to the log only. */
function problemFrom(error: any): string {
  console.error("[KeyDates] Ticket form schedule:", error?.message || error);
  return /API 40[13]/.test(String(error?.message))
    ? "The website won't let the app see or change the ticket form's settings. In WordPress, give orns-auction-app the Manage Forms permission."
    : "The app couldn't check or update the ticket form on the website. It tries again a few times a day.";
}

async function viewOf(dates: KeyDates, write: boolean): Promise<KeyDatesView> {
  const wanted = scheduleFor(dates);
  const view: KeyDatesView = { dates, mode: mode(), wanted, current: null, inSync: false, problem: null };
  if (!wanted) return view;
  const api = fluentFormsApiFromEnv();
  if (!api) return { ...view, problem: "The server isn't set up to reach the website's forms." };
  try {
    view.current = await api.getSchedule();
    view.inSync = sameSchedule(view.current, wanted);
    if (write && !view.inSync) {
      if (view.mode === "write") {
        await api.setSchedule(wanted);
        view.current = wanted;
        view.inSync = true;
      }
      console.log(JSON.stringify({ severity: "INFO", ticketFormSchedule: { mode: view.mode, formId: api.formId, start: wanted.start, end: wanted.end } }));
    }
  } catch (error) {
    view.problem = problemFrom(error);
  }
  return view;
}

/** The dates and how the website's form compares. Reads only. */
export async function getKeyDatesView(): Promise<KeyDatesView> {
  return viewOf(await getKeyDates(), false);
}

/** Brings the website's form in line with the dates (write mode); in trial mode only reports. Never throws for a website problem. */
export async function syncTicketForm(): Promise<KeyDatesView> {
  return withLock(LOCK, async () => viewOf(await getKeyDates(), true));
}
