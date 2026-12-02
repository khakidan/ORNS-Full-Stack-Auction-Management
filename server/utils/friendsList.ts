/**
 * The website's Friends of ORNS list, worked out from the auction's donors.
 * Pure: friendsService.ts reads and saves, the ORNS Site plugin draws it.
 */
import type { Donor, FriendsLetter } from "../../shared/apiTypes";
import { parseItemRows } from "../../src/lib/itemParsing";
import { isStandardItemRow } from "../../src/lib/standardItems";
import knownFriends from "../data/friendsOfOrns2026.json";

/** What someone saved for a donor; anything else comes from the website's 2026 page or the donor's name. */
export type DonorSettings = Pick<Donor, "displayName" | "website" | "show" | "sortUnder">;

/** The headings on orns.org, with Q, U, X and Z added (the user, 2026-12-02). */
const HEADINGS: Record<string, [string, string]> = {
  A: ["Apple", "Alligator"], B: ["Ball", "Block"], C: ["Cat", "Car"], D: ["Dinosaur", "Dog"], E: ["Egg", "Elephant"],
  F: ["Fish", "Feather"], G: ["Girl", "Goat"], H: ["Hat", "Hoop"], I: ["Ice", "Igloo"], J: ["Jacks", "Jaguar"],
  K: ["Kite", "Kangaroo"], L: ["Lollipop", "Llama"], M: ["Monkey", "Mango"], N: ["Nest", "Noodle"], O: ["Olive", "Octopus"],
  P: ["Penguin", "Purse"], Q: ["Queen", "Quilt"], R: ["Rabbit", "Ring"], S: ["Snake", "Sandwich"], T: ["Tiger", "Table"],
  U: ["Umbrella", "Unicorn"], V: ["Violin", "Vase"], W: ["Wagon", "Walrus"], X: ["Xylophone", "X-ray"], Y: ["Yak", "Yellow"],
  Z: ["Zebra", "Zipper"],
};
export const LETTERS = Object.keys(HEADINGS);
export const headingFor = (letter: string) => `${letter} is for ${HEADINGS[letter][0]}, ${HEADINGS[letter][1]}, and…`;

const plain = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "");
const withoutThe = (s: string) => s.replace(/^the\s+(?=\S)/i, "");

/** The same donor however it was typed: case, spacing, accents, punctuation, "&" and a leading "The" don't matter. */
export function donorKey(name: string): string {
  return withoutThe(plain(name).toLowerCase().replace(/&/g, " and ").replace(/['’‘`]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim());
}

/** The letter a number is said with: 3rd is "third", 12 "twelve", 1847 "eighteen forty-seven". */
function spokenLetter(digits: string): string {
  const n = Number(digits.length === 4 ? digits.slice(0, 2) : digits);
  const teens = "TETTFFSSEN";
  return n >= 10 && n < 20 ? teens[n - 10] : "ZOTTFFSSEN"[Number(String(n)[0])];
}

export function letterFor(displayName: string, sortUnder = ""): string {
  if (LETTERS.includes(sortUnder)) return sortUnder;
  const first = withoutThe(plain(displayName).trim()).match(/[a-z]|\d+/i)?.[0] ?? "";
  if (/^\d/.test(first)) return spokenLetter(first);
  return first.toUpperCase() || "A";
}

export class InvalidDonorError extends Error {}

/** A web address to link to, with https:// added if it was left off; "" for none. Never javascript: and the like. */
export function cleanWebsite(value: unknown): string {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) return "";
  const bad = new InvalidDonorError("That website address doesn't look right. Try something like www.example.com.");
  if (text.length > 300 || /\s/.test(text)) throw bad;
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:(?!\d)/i.test(text) ? text : `https://${text}`);
  } catch {
    throw bad;
  }
  if (!/^https?:$/.test(url.protocol) || !url.hostname.includes(".") || url.username || url.password) throw bad;
  return url.href;
}

export function validateDonorSettings(input: unknown): DonorSettings {
  const b = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const displayName = typeof b.displayName === "string" ? b.displayName.trim().replace(/\s+/g, " ") : "";
  if (!displayName || displayName.length > 150) throw new InvalidDonorError("The name must be 1 to 150 characters.");
  if (typeof b.show !== "boolean") throw new InvalidDonorError("Choose whether to show this donor.");
  const sortUnder = typeof b.sortUnder === "string" ? b.sortUnder.trim().toUpperCase() : "";
  if (sortUnder && !LETTERS.includes(sortUnder)) throw new InvalidDonorError("Sort under must be one letter, A to Z.");
  return { displayName, website: cleanWebsite(b.website), show: b.show, sortUnder };
}

/**
 * The donor names on this auction's items. Deleted, standard and switched-off
 * items don't count. An item inside a bundle is switched off but was still
 * given, so it counts - in place of its bundle, whose donor is its items'
 * donors joined ("A / B").
 */
export function donorNamesFrom(rows: string[][]): string[] {
  if (rows.length === 0) return [];
  const status = (s: string) => s.trim().toLowerCase();
  const items = parseItemRows(rows).filter((i) => !isStandardItemRow(i.id, i.category, i.name));
  const bundled = items.filter((i) => status(i.status) === "inactive" && i.bundleId && i.donor.trim());
  const split = new Set(bundled.map((i) => i.bundleId));
  const given = items.filter((i) => status(i.status) === "active" && !(i.bundleId && split.has(i.bundleId)));
  return [...given, ...bundled].map((i) => i.donor.trim().replace(/\s+/g, " ")).filter(Boolean);
}

const known = new Map((knownFriends as { name: string; website?: string; sortUnder?: string }[]).map((f) => [donorKey(f.name), f]));

/** One row per donor, with saved settings; a new donor starts shown, with the website's link if it had one. */
export function donorsFrom(names: string[], saved: Map<string, DonorSettings>): Donor[] {
  const donors = new Map<string, Donor>();
  for (const name of names) {
    const key = donorKey(name);
    if (!key || donors.has(key)) continue;
    const friend = known.get(key);
    const settings = saved.get(key) ?? { displayName: friend?.name ?? name, website: friend?.website ?? "", show: true, sortUnder: friend?.sortUnder ?? "" };
    donors.set(key, { key, name, ...settings });
  }
  return [...donors.values()].sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
}

/** The list as the website shows it: shown donors only, by letter, with no empty letters. Names and links only. */
export function friendsList(donors: Donor[]): FriendsLetter[] {
  const once = new Map<string, Donor>();
  for (const d of donors.filter((d) => d.show)) {
    const key = donorKey(d.displayName);
    // Two spellings given the same name become one line; one with a link wins.
    if (!once.get(key)?.website) once.set(key, d);
  }
  const sorted = [...once.values()].sort((a, b) =>
    withoutThe(a.displayName).localeCompare(withoutThe(b.displayName), "en", { sensitivity: "base", numeric: true }));
  return LETTERS.map((letter) => ({
    letter,
    heading: headingFor(letter),
    donors: sorted.filter((d) => letterFor(d.displayName, d.sortUnder) === letter).map((d) => ({ name: d.displayName, website: d.website })),
  })).filter((l) => l.donors.length > 0);
}
