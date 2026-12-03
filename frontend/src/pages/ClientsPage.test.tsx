import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ClientsPage } from "./ClientsPage";

const { clients, agents, user } = vi.hoisted(() => ({ clients: vi.fn(), agents: vi.fn(), user: { role: "agent", is_staff: false } as { role: string; is_staff: boolean } }));
vi.mock("../services/AuthContext", () => ({ useAuth: () => ({ user }) }));
vi.mock("../services/api", () => ({ api: { clients, agents, deleteClient: vi.fn() }, allResults: async (fn: (page: number) => Promise<{ results: unknown[] }>) => (await fn(1)).results, errorMessage: (error: unknown) => String(error) }));

function renderClients(entry = "/clients") {
  return render(<MemoryRouter initialEntries={[entry]}><ClientsPage /></MemoryRouter>);
}

describe("ClientsPage filters", () => {
  afterEach(() => cleanup());
  beforeEach(() => {
    clients.mockReset(); agents.mockReset();
    clients.mockResolvedValue({ count: 0, results: [], next: null, previous: null });
    agents.mockResolvedValue({ count: 0, results: [], next: null, previous: null });
    user.role = "agent"; user.is_staff = false;
  });

  it("keeps search and filters in the request and reset returns to the full list", async () => {
    renderClients("/clients?search=Alpha&source=Phone&bookings=has&sort=name&page=2");
    await waitFor(() => expect(clients).toHaveBeenCalledWith(expect.objectContaining({
      page: 2, search: "Alpha", source: ["Phone"], bookings: "has", sort: "name",
    })));
    fireEvent.click(screen.getByRole("button", { name: "Reset filters" }));
    await waitFor(() => expect(clients).toHaveBeenLastCalledWith(expect.objectContaining({
      page: 1, search: "", source: [], bookings: "all", sort: "newest", created_from: "", created_to: "",
    })));
  });

  it("does not expose the assigned agent filter to agents", async () => {
    renderClients();
    await screen.findByRole("button", { name: "Reset filters" });
    expect(screen.queryByLabelText("Assigned agent")).not.toBeInTheDocument();
    expect(screen.queryByText("Show archived")).not.toBeInTheDocument();
  });

  it("shows agent and archive controls to managers", async () => {
    user.role = "manager";
    renderClients();
    expect(await screen.findByText("Assigned agent")).toBeInTheDocument();
    expect(screen.getByText("Show archived")).toBeInTheDocument();
  });
});
