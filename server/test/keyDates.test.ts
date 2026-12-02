/**
 * Settings > Key Dates and the website ticket form's schedule, through the
 * real routes against a stateful fake of Fluent Forms' general settings.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import request from "supertest";
import { http, HttpResponse } from "msw";
import { server } from "./setup";
import { authCookieHeader } from "./helpers/session";
import { createFakeFirestore } from "./helpers/fakeFirestore";

const fake = createFakeFirestore();
vi.mock("../services/firebaseAdmin", () => ({ getAdminFirestore: () => fake.db }));
const mockPoll = vi.fn();
vi.mock("../services/ticketPoll", () => ({ pollTicketPurchasesNow: (...a: unknown[]) => mockPoll(...a), startNewTicketSeason: vi.fn() }));

import { app } from "../app";
import { logAction } from "../services/actionLog";
import { _resetUserCacheForTesting } from "../services/userService";
import { madisonMoment, scheduleFor } from "../utils/ticketFormSchedule";

const tokens = { access_token: "t", refresh_token: "r", expiry_date: Date.now() + 3600000 };
const admin = authCookieHeader(tokens, "jane@orns.org");
const DATES = { ticketsOpen: "2027-03-01", ticketsClose: "2027-04-10", auctionDate: "2027-04-17" };
const URL_ = "https://www.orns.org/wp-json/fluentform/v1/settings/7/general";
const ENV = ["FLUENT_FORMS_SITE_URL", "FLUENT_FORMS_API_USER", "FLUENT_FORMS_API_PASSWORD", "FLUENT_FORMS_TICKETS_FORM_ID", "TICKET_FORM_SCHEDULE_MODE", "SWEEPER_TRIGGER_SECRET"];
const saved = { ...process.env };

/** The website's form: what it holds, how many saves reached it, and whether it ignores or refuses them. */
let site: { settings: any; saves: number; ignore: boolean; refuse: boolean };

beforeEach(() => {
  fake.clear();
  _resetUserCacheForTesting();
  vi.mocked(logAction).mockClear();
  mockPoll.mockReset().mockResolvedValue({ added: [], errors: [] });
  fake.docs("users").set("jane@orns.org", { role: "admin" });
  process.env.FLUENT_FORMS_SITE_URL = "https://www.orns.org";
  process.env.FLUENT_FORMS_API_USER = "orns-auction-app";
  process.env.FLUENT_FORMS_API_PASSWORD = "pw";
  process.env.SWEEPER_TRIGGER_SECRET = "test-secret";
  delete process.env.FLUENT_FORMS_TICKETS_FORM_ID;
  delete process.env.TICKET_FORM_SCHEDULE_MODE;
  site = {
    saves: 0, ignore: false, refuse: false,
    settings: {
      generalSettings: {
        confirmation: { messageToShow: "Thanks!" },
        restrictions: { limitNumberOfEntries: { enabled: true, numberOfEntries: 200 }, scheduleForm: { enabled: false, start: null, end: null, selectedDays: null, pendingMsg: "Old", expiredMsg: "Old" } },
      },
      advancedValidationSettings: { status: false },
    },
  };
  server.use(
    http.get(URL_, () => (site.refuse ? HttpResponse.json({}, { status: 403 }) : HttpResponse.json(site.settings))),
    http.post(URL_, async ({ request: r }) => {
      site.saves += 1;
      const body = new URLSearchParams(await r.text());
      if (!site.ignore) {
        site.settings = {
          generalSettings: JSON.parse(body.get("formSettings")!),
          advancedValidationSettings: JSON.parse(body.get("advancedValidationSettings")!),
        };
      }
      return HttpResponse.json({});
    }),
  );
});
afterEach(() => {
  for (const key of ENV) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
});

const post = (dates: unknown, who = admin) => request(app).post("/api/key-dates").set(who).send(dates as object);

describe("who may use Key Dates", () => {
  it("refuses a User, and anyone not signed in", async () => {
    const user = authCookieHeader(tokens, "sam@orns.org");
    expect((await request(app).get("/api/key-dates").set(user)).status).toBe(403);
    expect((await post(DATES, user)).status).toBe(403);
    expect((await request(app).get("/api/key-dates")).status).toBe(401);
    expect(fake.docs("settings").get("keyDates")).toBeUndefined();
  });
});

describe("trial run (the default)", () => {
  it("saves the dates and shows what it would set, without changing the website", async () => {
    const res = await post(DATES);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      dates: DATES, mode: "trial", inSync: false, problem: null,
      wanted: {
        start: "2027-03-01T06:00:00.000Z", end: "2027-04-11T04:59:59.000Z",
        pendingMsg: "Tickets for the 2027 ORNS Auction go on sale on March 1, 2027.",
        expiredMsg: "Ticket sales for the 2027 ORNS Auction closed on April 10, 2027.",
      },
      current: { enabled: false, pendingMsg: "Old" },
    });
    expect(site.saves).toBe(0);
    expect(fake.docs("settings").get("keyDates")).toMatchObject({ ...DATES, updatedBy: "jane@orns.org" });
    expect(logAction).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ action: "Save key dates", after: DATES }));
  });

  it("doesn't change the website from the scheduled check either", async () => {
    fake.docs("settings").set("keyDates", DATES);
    await request(app).post("/internal/fluent-forms-poll").set("X-Sweeper-Secret", "test-secret");
    expect(site.saves).toBe(0);
  });
});

describe("write mode", () => {
  beforeEach(() => { process.env.TICKET_FORM_SCHEDULE_MODE = "write"; });

  it("sets the schedule, keeps every other setting, and doesn't send it again", async () => {
    const res = await post(DATES);
    expect(res.body).toMatchObject({ mode: "write", inSync: true, problem: null });
    expect(site.settings.generalSettings.restrictions.scheduleForm).toMatchObject(scheduleFor(DATES)!);
    expect(site.settings.generalSettings.confirmation).toEqual({ messageToShow: "Thanks!" });
    expect(site.settings.generalSettings.restrictions.limitNumberOfEntries).toEqual({ enabled: true, numberOfEntries: 200 });
    expect(site.settings.advancedValidationSettings).toEqual({ status: false });
    await post(DATES);
    expect(site.saves).toBe(1);
  });

  it("only reads when the tab is opened", async () => {
    fake.docs("settings").set("keyDates", DATES);
    expect((await request(app).get("/api/key-dates").set(admin)).body.inSync).toBe(false);
    expect(site.saves).toBe(0);
  });

  it("puts back a schedule someone changed in WordPress, from the scheduled check", async () => {
    fake.docs("settings").set("keyDates", DATES);
    const res = await request(app).post("/internal/fluent-forms-poll").set("X-Sweeper-Secret", "test-secret");
    expect(res.status).toBe(200);
    expect(site.settings.generalSettings.restrictions.scheduleForm).toMatchObject(scheduleFor(DATES)!);
  });

  it("leaves the form alone while the dates are blank", async () => {
    expect((await post({ ticketsOpen: "", ticketsClose: "", auctionDate: "" })).body).toMatchObject({ wanted: null, problem: null });
    expect(site.saves).toBe(0);
  });

  describe("clearing the dates", () => {
    const BLANK = { ticketsOpen: "", ticketsClose: "", auctionDate: "" };
    // As the live form 7 answered before the app ever changed it.
    const original = { enabled: "false", start: "", end: "", selectedDays: ["Monday"], pendingMsg: "Form submission is not started yet.", expiredMsg: "Form submission is now closed." };
    const schedule = () => site.settings.generalSettings.restrictions.scheduleForm;
    beforeEach(() => { site.settings.generalSettings.restrictions.scheduleForm = { ...original }; });

    it("puts back what the form had before the app, even after the dates changed", async () => {
      await post(DATES);
      await post({ ...DATES, ticketsOpen: "2027-03-05" });
      const res = await post(BLANK);
      expect(res.body).toMatchObject({ wanted: null, problem: null, restoring: false });
      expect(schedule()).toEqual({ ...original, enabled: false });
      expect(site.saves).toBe(3);
    });

    it("then leaves WordPress alone, and remembers a new original next time", async () => {
      await post(DATES);
      await post(BLANK);
      site.settings.generalSettings.restrictions.scheduleForm = { ...original, pendingMsg: "Typed by hand" };
      await request(app).post("/internal/fluent-forms-poll").set("X-Sweeper-Secret", "test-secret");
      expect(schedule().pendingMsg).toBe("Typed by hand");
      await post(DATES);
      await post(BLANK);
      expect(schedule().pendingMsg).toBe("Typed by hand");
    });

    it("tries again from the scheduled check when the website couldn't be reached", async () => {
      await post(DATES);
      site.refuse = true;
      expect((await post(BLANK)).body).toMatchObject({ restoring: true, problem: expect.any(String) });
      site.refuse = false;
      await request(app).post("/internal/fluent-forms-poll").set("X-Sweeper-Secret", "test-secret");
      expect(schedule()).toEqual({ ...original, enabled: false });
    });
  });

  it("reports a save the website ignored, rather than calling it done", async () => {
    site.ignore = true;
    const res = await post(DATES);
    expect(res.body).toMatchObject({ inSync: false, problem: expect.stringContaining("couldn't check or update") });
  });

  it("keeps the dates and names the missing permission when WordPress refuses", async () => {
    site.refuse = true;
    const res = await post(DATES);
    expect(res.status).toBe(200);
    expect(res.body.problem).toContain("Manage Forms");
    expect(fake.docs("settings").get("keyDates")).toMatchObject(DATES);
  });

  it("still checks for ticket purchases when the form check fails", async () => {
    vi.spyOn(fake.db, "collection").mockImplementationOnce(() => { throw new Error("Firestore down"); });
    const res = await request(app).post("/internal/fluent-forms-poll").set("X-Sweeper-Secret", "test-secret");
    expect(res.status).toBe(200);
    expect(mockPoll).toHaveBeenCalled();
  });
});

describe("dates that can't be right", () => {
  it.each([
    ["one missing", { ...DATES, auctionDate: "" }, "all three"],
    ["not a real day", { ...DATES, ticketsOpen: "2027-02-30" }, "real calendar date"],
    ["not a date", { ...DATES, ticketsOpen: 5 }, "real calendar date"],
    ["closing before opening", { ...DATES, ticketsClose: "2027-02-01" }, "before they open"],
    ["closing after the auction", { ...DATES, ticketsClose: "2027-04-18" }, "after auction night"],
  ])("refuses %s", async (_name, dates, reason) => {
    const res = await post(dates);
    expect(res.status).toBe(400);
    expect(res.body.error).toContain(reason);
    expect(fake.docs("settings").get("keyDates")).toBeUndefined();
  });
});

it("keeps Madison time on the days the clocks change", () => {
  expect(madisonMoment("2027-03-14", "00:00:00")).toBe("2027-03-14T06:00:00.000Z");
  expect(madisonMoment("2027-03-14", "23:59:59")).toBe("2027-03-15T04:59:59.000Z");
});
