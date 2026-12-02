import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LoadingButton } from "@/components/ui/LoadingButton";
import type { Donor } from "../../shared/apiTypes";

interface EditDonorDialogProps {
  donor: Donor;
  saving: boolean;
  onSave: (donor: Donor) => void;
  onClose: () => void;
}

/** One donor's name, link and letter on the Friends of ORNS page. Mount it with `key={donor.key}`. */
export function EditDonorDialog({ donor, saving, onSave, onClose }: EditDonorDialogProps) {
  const [draft, setDraft] = useState(donor);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit {donor.name}</DialogTitle>
          <DialogDescription>This only changes the Friends of ORNS page. Auction items keep the donor's name as typed.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="donorName">Name on the website</Label>
            <Input id="donorName" value={draft.displayName} onChange={(e) => setDraft({ ...draft, displayName: e.target.value })} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="donorWebsite">Website (optional)</Label>
            <Input id="donorWebsite" placeholder="www.example.com" value={draft.website} onChange={(e) => setDraft({ ...draft, website: e.target.value })} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="donorSort">Sort under (optional)</Label>
            <Input id="donorSort" className="w-20" maxLength={1} value={draft.sortUnder} onChange={(e) => setDraft({ ...draft, sortUnder: e.target.value.toUpperCase() })} />
            <p className="text-xs text-muted-foreground">Leave blank to use the first letter of the name. "The" is skipped.</p>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <LoadingButton loading={saving} disabled={!draft.displayName.trim()} onClick={() => onSave(draft)}>Save</LoadingButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
