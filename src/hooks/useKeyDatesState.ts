import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { errorTextFrom, fetchWithRetry, getBaseUrl } from "@/services/google-api";
import { postJson } from "@/services/apiClient";
import type { KeyDates, KeyDatesView } from "../../shared/apiTypes";

/** Settings > Key Dates: loads the dates with the website form's status, and saves them. */
export function useKeyDatesState() {
  const [view, setView] = useState<KeyDatesView | null>(null);
  const [draft, setDraft] = useState<KeyDates>({ ticketsOpen: "", ticketsClose: "", auctionDate: "" });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchWithRetry(`${getBaseUrl()}/api/key-dates`, { credentials: "include" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(errorTextFrom(data, "Couldn't load the key dates"));
      setView(data);
      setDraft(data.dates);
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const save = async () => {
    setSaving(true);
    try {
      const saved: KeyDatesView = await postJson("/api/key-dates", draft, "Couldn't save the key dates");
      setView(saved);
      setDraft(saved.dates);
      if (saved.problem) toast.warning("Dates saved, but the website's form wasn't updated.");
      else toast.success("Key dates saved");
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  };

  const changed = !!view && (Object.keys(draft) as (keyof KeyDates)[]).some((k) => draft[k] !== view.dates[k]);

  return { view, draft, setDraft, loading, saving, changed, load, save };
}
