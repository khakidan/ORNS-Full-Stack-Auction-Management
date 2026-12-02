import { useState } from "react";
import { HeartHandshake, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { LoadingButton } from "@/components/ui/LoadingButton";
import { TableCell, TableHead, TableRow } from "@/components/ui/table";
import { DataTableWrapper } from "@/components/DataTableWrapper";
import { RefreshableListCard } from "@/components/RefreshableListCard";
import { EditDonorDialog } from "@/components/EditDonorDialog";
import { useAuth } from "@/context/AuthContext";
import { useDonorsState } from "@/hooks/useDonorsState";
import type { Donor } from "../../shared/apiTypes";

const when = (iso: string) => new Date(iso).toLocaleDateString("en-US", { timeZone: "America/Chicago", dateStyle: "long" });

/** Auction Items > Donors: who appears on the website's Friends of ORNS page, and where each name links. */
export default function DonorsTab() {
  const { donors, status, loading, savingKey, publishing, load, save, publishAgain } = useDonorsState();
  const { can } = useAuth();
  const [editing, setEditing] = useState<Donor | null>(null);

  return (
    <RefreshableListCard
      icon={<HeartHandshake className="w-5 h-5 text-primary" />}
      title="Donors"
      description="Everyone who gave an item to this auction. The Friends of ORNS page on orns.org is updated once, when the auction closes."
      loading={loading}
      onRefresh={load}
    >
      <div className="space-y-4">
        {status?.failed ? (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm">
            <span>The website wasn't updated when the auction closed.</span>
            {can("auction.stage") && <LoadingButton size="sm" loading={publishing} onClick={publishAgain}>Try again</LoadingButton>}
          </div>
        ) : (
          status && (
            <p className="text-sm text-muted-foreground">
              {status.publishedAt ? `Website last updated ${when(status.publishedAt)}. Changes here will appear after the next Close.` : "The app hasn't updated the website yet."}
            </p>
          )
        )}
        <DataTableWrapper<Donor>
          items={donors}
          loading={loading}
          columnCount={4}
          header={
            <TableRow>
              <TableHead className="w-24">Show</TableHead>
              <TableHead>Name on the website</TableHead>
              <TableHead>Website</TableHead>
              <TableHead className="w-24"><span className="sr-only">Edit</span></TableHead>
            </TableRow>
          }
          emptyMessage="No donors yet. They appear here once items have a donor."
          renderRow={(d) => (
            <TableRow key={d.key}>
              <TableCell>
                <Checkbox aria-label={`Show ${d.displayName}`} checked={d.show} disabled={savingKey !== null} onCheckedChange={(show) => save({ ...d, show })} />
              </TableCell>
              <TableCell className="font-medium">{d.displayName}</TableCell>
              <TableCell className="max-w-xs truncate text-sm text-muted-foreground" title={d.website}>{d.website || "None"}</TableCell>
              <TableCell>
                <Button variant="ghost" size="sm" aria-label={`Edit ${d.displayName}`} onClick={() => setEditing(d)}><Pencil className="w-4 h-4 mr-1" />Edit</Button>
              </TableCell>
            </TableRow>
          )}
        />
      </div>
      {editing && (
        <EditDonorDialog
          key={editing.key}
          donor={editing}
          saving={savingKey === editing.key}
          onClose={() => setEditing(null)}
          onSave={async (d) => {
            if (await save(d)) setEditing(null);
          }}
        />
      )}
    </RefreshableListCard>
  );
}
