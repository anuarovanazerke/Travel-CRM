import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BookingFormPage } from "./BookingFormPage";
import { i18n } from "../i18n";

const { apiMock, userMock } = vi.hoisted(() => ({
  apiMock: { clients: vi.fn(), agents: vi.fn(), services: vi.fn(), tours: vi.fn(), booking: vi.fn(), saveBooking: vi.fn() },
  userMock: { role: "manager", is_staff: false },
}));
vi.mock("../services/AuthContext", () => ({ useAuth: () => ({ user: userMock }) }));
vi.mock("../services/api", () => ({
  api: apiMock,
  allResults: async (load: (page: number) => Promise<{ results: unknown[] }>) => (await load(1)).results,
  errorMessage: (reason: unknown) => String(reason),
}));

function page() {
  return render(<MemoryRouter initialEntries={["/bookings/5/edit"]}><Routes>
    <Route path="/bookings/:id/edit" element={<BookingFormPage />} />
    <Route path="/bookings" element={<p>Bookings</p>} />
  </Routes></MemoryRouter>);
}

describe("BookingFormPage status labels", () => {
  afterEach(() => cleanup());
  beforeEach(async () => {
    apiMock.clients.mockResolvedValue({ results: [{ client_id: 1, full_name: "Client", phone: "1" }] });
    apiMock.agents.mockResolvedValue({ results: [{ agent_id: 1, full_name: "Agent", email: "a@example.test", role: "manager", is_active: true }] });
    apiMock.services.mockResolvedValue({ results: [] });
    apiMock.tours.mockResolvedValue({ results: [] });
    apiMock.booking.mockResolvedValue({ booking_id: 5, client: 1, agent: 1, departure_date: "2027-01-01", return_date: "2027-01-02", status: "Awaiting payment", total_price: "0", tour: null, travelers: 1, service_items: [] });
    await i18n.changeLanguage("ru");
  });

  it.each([["ru", "Отменено"], ["kk", "Бас тартылды"]])("keeps the %s API status value while displaying its translation", async (language, label) => {
    await i18n.changeLanguage(language);
    page();
    await waitFor(() => expect(screen.getByRole("option", { name: label })).toBeInTheDocument());
    expect(screen.getByRole("option", { name: label })).toHaveValue("Cancelled");
  });
});
