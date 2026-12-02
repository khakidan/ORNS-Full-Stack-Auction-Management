import { Loader2, RefreshCw, Save } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LoadingButton } from "@/components/ui/LoadingButton";
import { useKeyDatesState } from "@/hooks/useKeyDatesState";
import type { KeyDates, KeyDatesView, TicketFormSchedule } from "../../shared/apiTypes";

const FIELDS: { key: keyof KeyDates; label: string; help: string }[] = [
  { key: "ticketsOpen", label: "Ticket sales open", help: "Opens at 12:00 a.m. this day." },
  { key: "ticketsClose", label: "Ticket sales close", help: "Closes at 11:59 p.m. this day." },
  { key: "auctionDate", label: "Auction night", help: "Its year appears in the messages." },
];

const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("en-US", { timeZone: "America/Chicago", dateStyle: "long", timeStyle: "short" }) : "Not set";

function statusOf(view: KeyDatesView): { label: string; text: string } {
  if (!view.wanted) return { label: "No dates", text: "With no dates, the website's form uses its own settings." };
  if (view.problem) return { label: "Needs attention", text: view.problem };
  if (view.inSync) return { label: "Up to date", text: "The website's form matches these dates." };
  return view.mode === "trial"
    ? { label: "Trial run", text: "The app is showing what it would set. It isn't changing the website yet." }
    : { label: "Different", text: "The website's form doesn't match these dates. The app fixes this a few times a day, or when you save." };
}

function Schedule({ title, schedule }: { title: string; schedule: TicketFormSchedule }) {
  return (
    <section aria-label={title} className="space-y-3 text-sm">
      <h3 className="font-semibold">{title}</h3>
      {!schedule.enabled && <p>The form's schedule is turned off.</p>}
      <dl className="space-y-3">
        {[
          ["Opens", when(schedule.start)],
          ["Closes", when(schedule.end)],
          ["Message before it opens", schedule.pendingMsg || "None"],
          ["Message after it closes", schedule.expiredMsg || "None"],
        ].map(([term, value]) => (
          <div key={term}>
            <dt className="text-muted-foreground">{term}</dt>
            <dd className="font-medium">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Settings > Key Dates: when the website's ticket form opens and closes, and what it says while closed. */
export default function KeyDatesCard() {
  const { view, draft, setDraft, loading, saving, changed, load, save } = useKeyDatesState();

  if (!view) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            {loading && <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />}
            Key Dates
          </CardTitle>
          {!loading && <CardDescription>The key dates couldn't be loaded.</CardDescription>}
        </CardHeader>
        {!loading && (
          <CardContent>
            <Button variant="outline" onClick={load}><RefreshCw className="w-4 h-4 mr-2" />Try again</Button>
          </CardContent>
        )}
      </Card>
    );
  }

  const status = statusOf(view);
  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
      <Card>
        <CardHeader>
          <CardTitle>Key Dates</CardTitle>
          <CardDescription>These dates open and close the Auction Tickets form on orns.org. All times are Madison time.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {FIELDS.map(({ key, label, help }) => (
            <div key={key} className="space-y-2">
              <Label htmlFor={key}>{label}</Label>
              <Input id={key} type="date" className="h-10" aria-describedby={`${key}-help`} value={draft[key]} onChange={(e) => setDraft({ ...draft, [key]: e.target.value })} />
              <p id={`${key}-help`} className="text-xs text-muted-foreground">{help}</p>
            </div>
          ))}
          <LoadingButton className="w-full h-10" loading={saving} disabled={!changed} icon={<Save className="w-4 h-4 mr-2" />} onClick={save}>
            Save Key Dates
          </LoadingButton>
        </CardContent>
      </Card>

      <Card className="lg:col-span-2">
        <CardHeader>
          <div className="flex items-center justify-between gap-3">
            <CardTitle>Website Ticket Form</CardTitle>
            <Badge variant="outline">{status.label}</Badge>
          </div>
          <CardDescription>{status.text}</CardDescription>
        </CardHeader>
        {view.wanted && (
          <CardContent className="space-y-4">
            {changed && <p className="text-sm font-medium">Save to see these update for your new dates.</p>}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              <Schedule title={view.restoring ? "Original settings" : "From these dates"} schedule={view.wanted} />
              {view.current && !view.inSync && <Schedule title="On the website now" schedule={view.current} />}
            </div>
          </CardContent>
        )}
      </Card>
    </div>
  );
}
