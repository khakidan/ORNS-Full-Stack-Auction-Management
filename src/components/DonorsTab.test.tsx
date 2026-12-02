/**
 * @vitest-environment jsdom
 */
import "@testing-library/jest-dom";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import DonorsTab from "./DonorsTab";
import { fetchWithRetry } from "@/services/google-api";
import { toast } from "sonner";

let caps: string[] = [];
vi.mock("@/context/AuthContext", () => ({ useAuth: () => ({ can: (c: string) => caps.includes(c) }) }));
vi.mock("@/services/google-api", () => ({ fetchWithRetry: vi.fn(), getBaseUrl: () => "", errorTextFrom: (d: any, f: string) => d?.error || f, postOnce: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const costco = { key: "costco", name: "costco", displayName: "Costco", website: "https://www.costco.com/", show: true, sortUnder: "" };
const reply = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body }) as Response;
const loaded = (status = { publishedAt: null as string | null, failed: false }) => reply({ donors: [costco], status });
const sent = () => JSON.parse(String(vi.mocked(fetchWithRetry).mock.calls[1][1]!.body));

beforeEach(() => { vi.clearAllMocks(); caps = ["auction.stage"]; });

describe("DonorsTab", () => {
  it("shows donors checked, and unchecks one", async () => {
    vi.mocked(fetchWithRetry).mockResolvedValueOnce(loaded()).mockResolvedValueOnce(reply({ donor: { ...costco, show: false } }));
    render(<DonorsTab />);
    const box = await screen.findByRole("checkbox", { name: "Show Costco" });
    expect(box).toBeChecked();
    await userEvent.click(box);
    await waitFor(() => expect(box).not.toBeChecked());
    expect(sent()).toEqual({ key: "costco", displayName: "Costco", website: costco.website, show: false, sortUnder: "" });
  });

  it("edits a donor's link, and keeps the dialog open with the reason when it's refused", async () => {
    vi.mocked(fetchWithRetry).mockResolvedValueOnce(loaded()).mockResolvedValueOnce(reply({ error: "Bad address" }, 400)).mockResolvedValueOnce(reply({ donor: { ...costco, website: "https://new.example/" } }));
    render(<DonorsTab />);
    await userEvent.click(await screen.findByRole("button", { name: "Edit Costco" }));
    const site = screen.getByLabelText("Website (optional)");
    await userEvent.clear(site);
    await userEvent.type(site, "new.example");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Bad address"));
    expect(site).toHaveValue("new.example");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("https://new.example/")).toBeInTheDocument();
    expect(screen.queryByLabelText("Website (optional)")).not.toBeInTheDocument();
  });

  it("offers Try again only after a failed update, and only to someone who can close the auction", async () => {
    vi.mocked(fetchWithRetry).mockResolvedValueOnce(loaded({ publishedAt: null, failed: true })).mockResolvedValueOnce(reply({ status: { publishedAt: "2027-04-18T03:00:00Z", failed: false } }));
    render(<DonorsTab />);
    await userEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByText(/Website last updated April 17, 2027/)).toBeInTheDocument();
  });

  it("hides Try again from a User", async () => {
    caps = [];
    vi.mocked(fetchWithRetry).mockResolvedValueOnce(loaded({ publishedAt: null, failed: true }));
    render(<DonorsTab />);
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
  });
});
