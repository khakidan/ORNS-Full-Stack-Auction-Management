import crypto from "node:crypto";
import { sheets_v4 } from "googleapis";
import type { Donor, FriendsStatus, PublishedFriends } from "../../shared/apiTypes";
import { donorKey, DonorSettings, donorNamesFrom, donorsFrom, friendsList, InvalidDonorError } from "../utils/friendsList";
import { getSharedConfig } from "./configService";
import { getAdminFirestore } from "./firebaseAdmin";

/**
 * Donors' website settings (Firestore `donors`, kept from year to year), and
 * the Friends of ORNS list the website shows (`system/friendsOfOrns`). The
 * list is replaced only when an auction closes, so it stays the last
 * auction's until the next Close, whatever happens to the items meanwhile.
 */
const DONORS = () => getAdminFirestore().collection("donors");
const PUBLISHED = () => getAdminFirestore().collection("system").doc("friendsOfOrns");

/** Any text as a safe document ID. */
const idFor = (key: string) => crypto.createHash("sha256").update(key).digest("hex").slice(0, 32);

export async function listDonors(sheets: sheets_v4.Sheets): Promise<Donor[]> {
  const { auctionItemsSpreadsheetId: spreadsheetId } = await getSharedConfig();
  if (!spreadsheetId) return [];
  const [res, docs] = await Promise.all([
    sheets.spreadsheets.values.get({ spreadsheetId, range: "'Auction-Items'!A:M" }),
    DONORS().get(),
  ]);
  const saved = new Map<string, DonorSettings>();
  for (const doc of docs.docs) {
    const d = doc.data();
    saved.set(String(d.key), { displayName: String(d.displayName), website: String(d.website ?? ""), show: d.show !== false, sortUnder: String(d.sortUnder ?? "") });
  }
  return donorsFrom(donorNamesFrom((res.data.values ?? []) as string[][]), saved);
}

/** Saves one donor's settings; returns what they were before, saved or default. */
export async function saveDonor(sheets: sheets_v4.Sheets, key: string, settings: DonorSettings, updatedBy: string): Promise<Donor> {
  const before = (await listDonors(sheets)).find((d) => d.key === key);
  if (!before || donorKey(key) !== key) throw new InvalidDonorError("That donor isn't on this auction's items any more. Refresh the list.");
  await DONORS().doc(idFor(key)).set({ key, ...settings, updatedBy, updatedAt: new Date() });
  return before;
}

/** Null until the first Close; the website keeps its own list until then. */
export async function getPublishedFriends(): Promise<PublishedFriends | null> {
  const d = (await PUBLISHED().get()).data();
  return d?.letters ? { publishedAt: String(d.publishedAt), letters: d.letters as PublishedFriends["letters"] } : null;
}

export async function getFriendsStatus(): Promise<FriendsStatus> {
  const d = (await PUBLISHED().get()).data() ?? {};
  return { publishedAt: d.letters ? String(d.publishedAt) : null, failed: d.failed === true };
}

/** Replaces the website's list. An empty list is refused, so a blank sheet can't wipe the page. */
export async function publishFriends(sheets: sheets_v4.Sheets): Promise<number> {
  const letters = friendsList(await listDonors(sheets));
  const count = letters.reduce((n, l) => n + l.donors.length, 0);
  if (count === 0) throw new Error("No donors to publish.");
  await PUBLISHED().set({ letters, publishedAt: new Date().toISOString(), failed: false });
  return count;
}

/** Publishing as part of Close: a failure is remembered, for the Donors tab to offer again, and never stops the Close. */
export async function publishFriendsOnClose(sheets: sheets_v4.Sheets): Promise<number | null> {
  try {
    return await publishFriends(sheets);
  } catch (error: any) {
    console.error("[Friends] Couldn't publish the Friends of ORNS list on Close:", error?.message || error);
    await PUBLISHED().set({ failed: true }, { merge: true }).catch((e: any) => console.error("[Friends] Couldn't record that:", e?.message || e));
    return null;
  }
}
