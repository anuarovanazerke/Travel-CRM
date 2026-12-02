import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToursPage } from "./ToursPage";
import type { Tour } from "../types/api";

const { tours, user } = vi.hoisted(() => ({ tours: vi.fn(), user: { role: "agent", is_staff: false } as { role: string; is_staff: boolean } }));
vi.mock("../services/AuthContext", () => ({ useAuth: () => ({ user }) }));
vi.mock("../services/api", () => ({ allResults: async (fn: (page: number) => Promise<{ results: Tour[] }>) => (await fn(1)).results, api: { tours }, errorMessage: (error: unknown) => String(error) }));

const sampleTour = (overrides: Partial<Tour> = {}): Tour => ({
  id: 1, name: "Dubai: City & Desert", destination: "Dubai", country: "UAE", description: "",
  image_path: "", image_src: null, departure_date: "2026-12-16", return_date: "2026-12-23",
  seats_total: 7, seats_left: 6, is_active: true, tour_services: [
    { service: 1, service_name: "Hotel", service_type: "Hotel", base_price: "425000", per_person: true, role: "hotel_option" },
  ], ...overrides,
});

function renderPage() {
  return render(<MemoryRouter><ToursPage /></MemoryRouter>);
}

describe("ToursPage", () => {
  beforeEach(() => { tours.mockReset(); user.role = "agent"; user.is_staff = false; });

  it("shows availability and disables the details action for sold-out tours", async () => {
    tours.mockResolvedValue({ results: [sampleTour({ seats_left: 0 })], next: null, previous: null, count: 1 });
    renderPage();
    const button = await screen.findByRole("link", { name: "View details" });
    expect(screen.getByText("Sold out")).toBeInTheDocument();
    expect(button).toHaveAttribute("aria-disabled", "true");
    expect(button).toHaveClass("tour-details-disabled");
    expect(button).toHaveAttribute("href", "/tours/1");
  });

  it("does not show tour management controls to agents", async () => {
    tours.mockResolvedValue({ results: [sampleTour()], next: null, previous: null, count: 1 });
    renderPage();
    await screen.findByText("Dubai: City & Desert");
    expect(screen.queryByRole("link", { name: "+ New tour" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Edit" })).not.toBeInTheDocument();
  });

  it("shows tour management controls to managers", async () => {
    user.role = "manager";
    tours.mockResolvedValue({ results: [sampleTour()], next: null, previous: null, count: 1 });
    renderPage();
    await waitFor(() => expect(screen.getByRole("link", { name: "+ New tour" })).toBeInTheDocument());
    expect(screen.getByRole("link", { name: "Edit" })).toHaveAttribute("href", "/tours/1/edit");
  });
});
