import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { errorTextFrom, fetchWithRetry, getBaseUrl } from "@/services/google-api";
import { postJson } from "@/services/apiClient";
import type { Donor, FriendsStatus } from "../../shared/apiTypes";

/** Auction Items > Donors: this auction's donors and how each appears on the Friends of ORNS page. */
export function useDonorsState() {
  const [donors, setDonors] = useState<Donor[]>([]);
  const [status, setStatus] = useState<FriendsStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchWithRetry(`${getBaseUrl()}/api/donors`, { credentials: "include" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(errorTextFrom(data, "Couldn't load the donors"));
      setDonors(data.donors);
      setStatus(data.status);
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  /** Resolves whether it was saved. */
  const save = async (donor: Donor): Promise<boolean> => {
    setSavingKey(donor.key);
    try {
      const { key, displayName, website, show, sortUnder } = donor;
      const data: { donor: Donor } = await postJson("/api/donors/save", { key, displayName, website, show, sortUnder }, "Couldn't save the donor");
      setDonors((list) => list.map((d) => (d.key === key ? data.donor : d)));
      toast.success(`Saved ${data.donor.displayName}`);
      return true;
    } catch (e: any) {
      toast.error(e.message);
      return false;
    } finally {
      setSavingKey(null);
    }
  };

  const publishAgain = async () => {
    setPublishing(true);
    try {
      const data: { status: FriendsStatus } = await postJson("/api/donors/publish-again", {}, "Couldn't update the website");
      setStatus(data.status);
      toast.success("The Friends of ORNS page is updated.");
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setPublishing(false);
    }
  };

  return { donors, status, loading, savingKey, publishing, load, save, publishAgain };
}
