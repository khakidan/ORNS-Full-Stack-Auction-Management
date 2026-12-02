/**
 * @vitest-environment jsdom
 */
import "@testing-library/jest-dom";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import KeyDatesCard from "./KeyDatesCard";
import { fetchWithRetry } from "@/services/google-api";
import { toast } from "sonner";

vi.mock("@/services/google-api", () => ({
  fetchWithRetry: vi.fn(),
  getBaseUrl: () => "",
  errorTextFrom: (d: any, fallback: string) => d?.error || fallback,
  postOnce: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));

const DATES = { ticketsOpen: "2027-03-01", ticketsClose: "2027-04-10", auctionDate: "2027-04-17" };
const schedule = { enabled: true, start: "2027-03-01T06:00:00.000Z", end: "2027-04-11T04:59:59.000Z", selectedDays: [], pendingMsg: "On sale March 1.", expiredMsg: "Sales closed." };
const view = { dates: DATES, mode: "trial", wanted: schedule, restoring: false, current: { ...schedule, enabled: false, pendingMsg: "Last year" }, inSync: false, problem: null as string | null };
const reply = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body }) as Response;

beforeEach(() => vi.clearAllMocks());

describe("KeyDatesCard", () => {
  it("shows what the dates would set beside what the website has, as a trial run", async () => {
    vi.mocked(fetchWithRetry).mockResolvedValue(reply(view));
    render(<KeyDatesCard />);
    const wanted = await screen.findByRole("region", { name: "From these dates" });
    expect(within(wanted).getByText("On sale March 1.")).toBeInTheDocument();
    expect(within(wanted).getByText(/March 1, 2027 at 12:00/)).toBeInTheDocument();
    expect(within(wanted).getByText(/April 10, 2027 at 11:59/)).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "On the website now" })).getByText("Last year")).toBeInTheDocument();
    expect(screen.getByText("Trial run")).toBeInTheDocument();
  });

  it("saves the changed dates", async () => {
    vi.mocked(fetchWithRetry).mockResolvedValueOnce(reply(view)).mockResolvedValueOnce(reply({ ...view, dates: { ...DATES, ticketsOpen: "2027-03-05" }, inSync: true }));
    render(<KeyDatesCard />);
    const open = await screen.findByLabelText("Ticket sales open");
    expect(screen.getByRole("button", { name: /Save Key Dates/ })).toBeDisabled();
    fireEvent.change(open, { target: { value: "2027-03-05" } });
    await userEvent.click(screen.getByRole("button", { name: /Save Key Dates/ }));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    const [url, init] = vi.mocked(fetchWithRetry).mock.calls[1];
    expect(url).toBe("/api/key-dates");
    expect(JSON.parse(String(init!.body))).toEqual({ ...DATES, ticketsOpen: "2027-03-05" });
    expect(screen.getByText("Up to date")).toBeInTheDocument();
  });

  it("says why when the server refuses, and keeps what was typed", async () => {
    vi.mocked(fetchWithRetry).mockResolvedValueOnce(reply(view)).mockResolvedValueOnce(reply({ error: "Ticket sales can't close before they open." }, 400));
    render(<KeyDatesCard />);
    fireEvent.change(await screen.findByLabelText("Ticket sales close"), { target: { value: "2027-01-01" } });
    await userEvent.click(screen.getByRole("button", { name: /Save Key Dates/ }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Ticket sales can't close before they open."));
    expect(screen.getByLabelText("Ticket sales close")).toHaveValue("2027-01-01");
  });

  it("warns when the dates saved but the website wasn't updated", async () => {
    vi.mocked(fetchWithRetry).mockResolvedValueOnce(reply(view)).mockResolvedValueOnce(reply({ ...view, dates: { ...DATES, ticketsOpen: "2027-03-05" }, problem: "Needs Manage Forms." }));
    render(<KeyDatesCard />);
    fireEvent.change(await screen.findByLabelText("Ticket sales open"), { target: { value: "2027-03-05" } });
    await userEvent.click(screen.getByRole("button", { name: /Save Key Dates/ }));
    await waitFor(() => expect(toast.warning).toHaveBeenCalled());
    expect(screen.getByText("Needs Manage Forms.")).toBeInTheDocument();
  });

  it("names the original settings while they still have to be put back", async () => {
    vi.mocked(fetchWithRetry).mockResolvedValue(reply({ ...view, mode: "write", restoring: true }));
    render(<KeyDatesCard />);
    expect(await screen.findByRole("region", { name: "Original settings" })).toBeInTheDocument();
  });

  it("offers another try when loading fails", async () => {
    vi.mocked(fetchWithRetry).mockResolvedValueOnce(reply({ error: "No luck" }, 500)).mockResolvedValueOnce(reply({ ...view, wanted: null }));
    render(<KeyDatesCard />);
    await userEvent.click(await screen.findByRole("button", { name: /Try again/ }));
    expect(await screen.findByText("No dates")).toBeInTheDocument();
  });
});
