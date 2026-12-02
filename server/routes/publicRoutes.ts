import { Router, Request, Response } from "express";
import { getPublishedFriends } from "../services/friendsService";

/** How long an answer is kept here, so a flood of requests can't become a flood of Firestore reads. */
const HOLD_MS = 60 * 1000;
let held: { body: unknown; at: number } | null = null;

/**
 * For orns.org, with no sign-in: only what the website shows anyway.
 * The ORNS Site plugin asks for this; `friends` is null until an auction closes.
 */
export default function createPublicRouter() {
  const router = Router();
  router.get("/friends", async (_req: Request, res: Response) => {
    try {
      if (!held || Date.now() - held.at > HOLD_MS) held = { body: { friends: await getPublishedFriends() }, at: Date.now() };
      res.json(held.body);
    } catch (error: any) {
      console.error("[Friends] Couldn't answer the website:", error?.message || error);
      res.status(503).json({ error: "Not available." });
    }
  });
  return router;
}

/** Test-only. */
export function _resetPublicCacheForTesting(): void {
  held = null;
}
