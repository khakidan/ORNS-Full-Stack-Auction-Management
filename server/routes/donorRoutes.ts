import { Router, Request, Response, NextFunction } from "express";
import { requirePermission } from "../middleware/requirePermission";
import { logAction } from "../services/actionLog";
import { getFriendsStatus, listDonors, publishFriends, saveDonor } from "../services/friendsService";
import { InvalidDonorError, validateDonorSettings } from "../utils/friendsList";
import { sheetsFor } from "../utils/googleClients";
import type { SaveDonorRequest } from "../../shared/apiTypes";

/**
 * Auction Items > Donors. Any staff member, as for the items themselves;
 * volunteers are refused (not in volunteerAccess.ts). Trying a failed
 * publish again needs the same permission as Close.
 */
export default function createDonorRouter() {
  const router = Router();

  router.get("/donors", async (req: Request, res: Response, next: NextFunction) => {
    try {
      const [donors, status] = await Promise.all([listDonors(sheetsFor(req)), getFriendsStatus()]);
      res.json({ donors, status });
    } catch (error) {
      next(error);
    }
  });

  router.post("/donors/save", async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { key } = (req.body ?? {}) as SaveDonorRequest;
      const settings = validateDonorSettings(req.body);
      const before = await saveDonor(sheetsFor(req), String(key ?? ""), settings, req.user!.email);
      const { displayName, website, show, sortUnder } = before;
      await logAction(req, {
        area: "Auction Items",
        action: "Save donor",
        target: before.name,
        summary: `Saved how ${before.name} appears on the Friends of ORNS page`,
        before: { displayName, website, show, sortUnder },
        after: settings,
        notUndoableReason: "edit the donor again to change it",
      });
      res.json({ donor: { ...before, ...settings } });
    } catch (error) {
      if (error instanceof InvalidDonorError) return res.status(400).json({ error: error.message });
      next(error);
    }
  });

  router.post("/donors/publish-again", requirePermission("auction.stage"), async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!(await getFriendsStatus()).failed) return res.status(409).json({ error: "The list is published when the auction closes. There's nothing to try again." });
      const count = await publishFriends(sheetsFor(req));
      await logAction(req, {
        area: "Auction Items",
        action: "Publish donors",
        summary: `Published ${count} donor(s) to the Friends of ORNS page`,
        notUndoableReason: "the website's list is replaced when the next auction closes",
      });
      res.json({ status: await getFriendsStatus() });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
