/** The Friends of ORNS list: worked out from items, saved, published on Close, and read by the website. */
import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import { http, HttpResponse } from "msw";
import { server } from "./setup";
import { authCookieHeader, sessionCookie } from "./helpers/session";
import { createFakeFirestore } from "./helpers/fakeFirestore";

const fake = createFakeFirestore();
vi.mock("../services/firebaseAdmin", () => ({ getAdminFirestore: () => fake.db }));

import { app } from "../app";
import { logAction } from "../services/actionLog";
import { _resetPublicCacheForTesting } from "../routes/publicRoutes";
import { _resetConfigCacheForTesting } from "../services/configService";
import { _resetUserCacheForTesting } from "../services/userService";
import { _resetVolunteerCachesForTesting } from "../services/volunteerService";
import { cleanWebsite, donorKey, donorNamesFrom, donorsFrom, friendsList, letterFor, LETTERS } from "../utils/friendsList";

const tokens = { access_token: "t", refresh_token: "r", expiry_date: Date.now() + 3600000 };
const admin = authCookieHeader(tokens);
const user = authCookieHeader(tokens, "sam@orns.org");

const HEADER = ["Item Number", "Category", "Item Name", "Description", "Value", "Opening Bid", "Min Raise", "Donor", "Item Type", "Status", "Bundle ID", "Bundled DateTime", "Allow Multiple Winners"];
const row = (name: string, donor: string, status = "Active", bundle = "") => ["1", "Silent", name, "", "$50", "", "", donor, "", status, bundle, "", ""];
let items: string[][];
let itemsFail = false;

beforeEach(() => {
  fake.clear();
  _resetPublicCacheForTesting();
  _resetConfigCacheForTesting();
  _resetUserCacheForTesting();
  _resetVolunteerCachesForTesting();
  vi.mocked(logAction).mockClear();
  itemsFail = false;
  items = [HEADER, row("Gift card", "Costco"), row("Mug", "Zed's Mugs"), row("Cake", "Bo's Bakes")];
  fake.docs("settings").set("global", { auctionItemsSpreadsheetId: "items-id", bidManagementSpreadsheetId: "bm", bidderNumbersSheet: "Bidder-Numbers", bidManagementSheet: "Bid-Management" });
  server.use(
    http.get("https://sheets.googleapis.com/v4/spreadsheets/:id/values/:range", ({ params }) => {
      if (params.id !== "items-id") return HttpResponse.json({ values: [] });
      return itemsFail ? HttpResponse.json({ error: { message: "no access" } }, { status: 403 }) : HttpResponse.json({ values: items });
    }),
  );
});

const close = () => request(app).post("/api/auction/close-and-cleanup").set(admin).send({ spreadsheetId: "bm", bidderNumbersSheet: "Bidder-Numbers", bidManagementSheet: "Bid-Management" });
const website = () => { _resetPublicCacheForTesting(); return request(app).get("/api/public/friends"); };
const save = (donor: Record<string, unknown>, who = user) => request(app).post("/api/donors/save").set(who).send(donor);
const names = (body: any): string[] => body.friends.letters.flatMap((l: any) => l.donors.map((d: any) => d.name));

describe("which donors count", () => {
  it("lists bundled items' donors separately, and leaves out deleted, switched-off and standard items", () => {
    expect(donorNamesFrom([
      HEADER, row("A", "Active Co"), row("B", "Deleted Co", "Deleted"), row("C", "Off Co", "Inactive"),
      row("D", "One Co", "Inactive", "b1"), row("E", "Two Co", "Inactive", "b1"), row("Bundle", "One Co / Two Co", "Active", "b1"),
      row("Open Appeal for $500", "ORNS"), row("F", "  "),
    ])).toEqual(["Active Co", "One Co", "Two Co"]);
  });

  it("uses a bundle's own donor when its items have none", () => {
    expect(donorNamesFrom([HEADER, row("D", "", "Inactive", "b1"), row("Bundle", "Team Co", "Active", "b1")])).toEqual(["Team Co"]);
  });

  it("treats different typings as one donor, shown unless unchecked, with the website's known link", () => {
    const donors = donorsFrom(["costco", "The  Costco", "COSTCO"], new Map());
    expect(donors).toEqual([{ key: "costco", name: "costco", displayName: "Costco", website: "https://www.costco.com/", show: true, sortUnder: "" }]);
    expect(donorKey("Wilson’s & Sons")).toBe(donorKey("wilsons and sons"));
  });
});

describe("the list", () => {
  const donor = (displayName: string, extra = {}) => ({ key: donorKey(displayName), name: displayName, displayName, website: "", show: true, sortUnder: "", ...extra });

  it.each([["The Cheesecake Factory", "C"], ["Élan", "E"], ["3rd Street", "T"], ["12 Monkeys", "T"], ["18 Hands", "E"], ["1847 Club", "E"], ["100 Acres", "O"], ["\"Quoted\"", "Q"]])("files %s under %s", (name, letter) => {
    expect(letterFor(name)).toBe(letter);
  });

  it("has every letter's heading, and shows only those with donors", () => {
    const all = friendsList(LETTERS.map((l) => donor(`${l} Co`)));
    expect(all).toHaveLength(26);
    expect(all.map((l) => l.heading)).toEqual(expect.arrayContaining(["L is for Lollipop, Llama, and…", "Q is for Queen, Quilt, and…", "R is for Rabbit, Ring, and…", "X is for Xylophone, X-ray, and…"]));
    expect(friendsList([donor("Bo"), donor("Zed")]).map((l) => l.letter)).toEqual(["B", "Z"]);
  });

  it("leaves out unchecked donors, sorts without \"The\", honors Sort under, and joins donors given one name", () => {
    const list = friendsList([
      donor("The Cat Cafe"), donor("Car Wash"), donor("Hidden", { show: false }), donor("Visit Delta", { sortUnder: "D" }),
      donor("x1", { displayName: "Car Wash", website: "https://car.example/" }),
    ]);
    expect(list.map((l) => [l.letter, l.donors])).toEqual([
      ["C", [{ name: "Car Wash", website: "https://car.example/" }, { name: "The Cat Cafe", website: "" }]],
      ["D", [{ name: "Visit Delta", website: "" }]],
    ]);
  });
});

describe("websites", () => {
  it("adds https:// and keeps a blank one blank", () => {
    expect(cleanWebsite(" www.example.com ")).toBe("https://www.example.com/");
    expect(cleanWebsite("example.com:8080/a")).toBe("https://example.com:8080/a");
    expect(cleanWebsite("")).toBe("");
  });
  it.each(["javascript:alert(1)", "data:text/html,x", "ftp://example.com", "https://me:pw@example.com", "localhost", "two words.com", `https://example.com/${"a".repeat(300)}`])("refuses %s", (bad) => {
    expect(() => cleanWebsite(bad)).toThrow("doesn't look right");
  });
});

describe("the Donors tab's routes", () => {
  it("lets any staff member save, and remembers it", async () => {
    const res = await save({ key: "bos bakes", displayName: "Bo's Bakery", website: "bosbakes.example", show: false, sortUnder: "" });
    expect(res.status).toBe(200);
    const list = await request(app).get("/api/donors").set(user);
    expect(list.body.donors.find((d: any) => d.key === "bos bakes")).toMatchObject({ displayName: "Bo's Bakery", website: "https://bosbakes.example/", show: false });
    expect(list.body.status).toEqual({ publishedAt: null, failed: false });
    expect(logAction).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ action: "Save donor", target: "Bo's Bakes" }));
  });

  it("keeps a link someone removed removed", async () => {
    await save({ key: "costco", displayName: "Costco", website: "", show: true, sortUnder: "" });
    expect((await request(app).get("/api/donors").set(user)).body.donors.find((d: any) => d.key === "costco").website).toBe("");
  });

  it.each([[{ displayName: "" }, "name"], [{ website: "javascript:x" }, "website"], [{ show: "yes" }, "show"], [{ sortUnder: "É" }, "letter"], [{ key: "nobody" }, "any more"]])("refuses %o", async (bad, reason) => {
    const res = await save({ key: "costco", displayName: "Costco", website: "", show: true, sortUnder: "", ...bad });
    expect(res.status).toBe(400);
    expect(res.body.error).toContain(reason);
    expect(fake.docs("donors").size).toBe(0);
  });

  it("refuses volunteers and anyone not signed in", async () => {
    fake.docs("volunteers").set("v1", { email: "pat@gmail.com", name: "Pat", status: "active" });
    fake.docs("system").set("volunteerAuth", { refreshToken: "x" });
    const volunteer = await request(app).get("/api/donors").set({ Cookie: sessionCookie({ volunteer: { id: "v1", email: "pat@gmail.com" } }) });
    expect([401, 403]).toContain(volunteer.status);
    expect((await request(app).get("/api/donors")).status).toBe(401);
  });
});

describe("publishing", () => {
  it("gives the website nothing until an auction closes, however many donors there are", async () => {
    expect((await website()).body).toEqual({ friends: null });
  });

  it("publishes on Close, then changes nothing until the next Close", async () => {
    await save({ key: "zeds mugs", displayName: "Zed's Mugs", website: "", show: false, sortUnder: "" });
    expect((await close()).body.friendsPublished).toBe(2);
    expect(names((await website()).body)).toEqual(["Bo's Bakes", "Costco"]);
    items.push(row("Late", "Late Co"));
    await save({ key: "costco", displayName: "Costco", website: "", show: false, sortUnder: "" });
    expect(names((await website()).body)).toEqual(["Bo's Bakes", "Costco"]);
    expect((await request(app).post("/api/donors/publish-again").set(admin).send({})).status).toBe(409);
    await close();
    expect(names((await website()).body)).toEqual(["Bo's Bakes", "Late Co"]);
  });

  it("needs no sign-in and gives out only names and links", async () => {
    await close();
    const { letters } = (await website()).body.friends;
    for (const l of letters) {
      expect(Object.keys(l).sort()).toEqual(["donors", "heading", "letter"]);
      for (const d of l.donors) expect(Object.keys(d).sort()).toEqual(["name", "website"]);
    }
  });

  it("still closes when publishing fails, keeps the old list, and can be tried again by an Administrator", async () => {
    await close();
    itemsFail = true;
    const res = await close();
    expect(res.status).toBe(200);
    expect(res.body.friendsPublished).toBeNull();
    expect(names((await website()).body)).toContain("Costco");
    itemsFail = false;
    items = [HEADER, row("New", "New Co")];
    expect((await request(app).post("/api/donors/publish-again").set(user).send({})).status).toBe(403);
    expect((await request(app).post("/api/donors/publish-again").set(admin).send({})).body.status.failed).toBe(false);
    expect(names((await website()).body)).toEqual(["New Co"]);
  });

  it("never replaces the list with an empty one", async () => {
    await close();
    items = [HEADER];
    expect((await close()).body.friendsPublished).toBeNull();
    expect(names((await website()).body)).toContain("Costco");
  });
});
