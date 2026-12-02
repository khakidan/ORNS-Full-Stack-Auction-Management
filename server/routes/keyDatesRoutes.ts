import { Router, Request, Response, NextFunction } from "express";
import { requirePermission } from "../middleware/requirePermission";
import { getKeyDatesView, saveKeyDates, syncTicketForm } from "../services/keyDatesService";
import { logAction } from "../services/actionLog";
import { InvalidKeyDatesError, validateKeyDates } from "../utils/ticketFormSchedule";
import type { KeyDates } from "../../shared/apiTypes";

/** Settings > Key Dates (Administrators and Full Administrators). */
export default function createKeyDatesRouter() {
  const router = Router();

  router.get("/key-dates", requirePermission("settings"), async (_req: Request, res: Response, next: NextFunction) => {
    try {
      res.json(await getKeyDatesView());
    } catch (error) {
      next(error);
    }
  });

  router.post("/key-dates", requirePermission("settings"), async (req: Request, res: Response, next: NextFunction) => {
    let dates: KeyDates;
    try {
      dates = validateKeyDates(req.body);
    } catch (error) {
      if (error instanceof InvalidKeyDatesError) return res.status(400).json({ error: error.message });
      return next(error);
    }
    try {
      const before = await saveKeyDates(dates, req.user!.email);
      // The dates are saved whatever the website says; a problem there is in the reply.
      const view = await syncTicketForm();
      const changed = (Object.keys(dates) as (keyof KeyDates)[]).filter((k) => before[k] !== dates[k]);
      await logAction(req, {
        area: "Settings",
        action: "Save key dates",
        summary: changed.length ? `Changed ${changed.join(", ")}` : "Saved the key dates (nothing changed)",
        before: Object.fromEntries(changed.map((k) => [k, before[k]])),
        after: Object.fromEntries(changed.map((k) => [k, dates[k]])),
        notUndoableReason: "save the key dates again to change them",
      });
      res.json(view);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
