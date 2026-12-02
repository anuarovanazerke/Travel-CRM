import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import en from "../locales/en.json";
import kk from "../locales/kk.json";
import ru from "../locales/ru.json";
import { LanguageSwitcher } from "../components/LanguageSwitcher";
import { LoginPage } from "../pages/LoginPage";
import { ClientsPage } from "../pages/ClientsPage";
import { ToursPage } from "../pages/ToursPage";
import { i18n, LANGUAGE_KEY, useText } from ".";

const { apiMock, userMock } = vi.hoisted(() => ({
  apiMock: { clients: vi.fn(), agents: vi.fn(), tours: vi.fn(), deleteClient: vi.fn() },
  userMock: { role: "agent", is_staff: false },
}));
vi.mock("../services/AuthContext", () => ({ useAuth: () => ({ user: userMock, signIn: vi.fn() }) }));
vi.mock("../services/api", () => ({
  api: apiMock,
  allResults: async (fn: (page: number) => Promise<{ results: unknown[] }>) => (await fn(1)).results,
  errorMessage: () => "error",
}));

function keys(value: unknown, prefix = ""): string[] {
  if (!value || typeof value !== "object" || Array.isArray(value)) return [prefix];
  return Object.entries(value).flatMap(([key, child]) => keys(child, prefix ? `${prefix}.${key}` : key));
}

function renderWithSwitcher(page: ReactNode) {
  return render(<MemoryRouter><LanguageSwitcher />{page}</MemoryRouter>);
}

describe("frontend localization", () => {
  afterEach(() => cleanup());
  it("keeps identical translation keys in all supported languages", () => {
    expect(keys(ru).sort()).toEqual(keys(en).sort());
    expect(keys(kk).sort()).toEqual(keys(en).sort());
  });

  it.each([
    ["login", <LoginPage />, "auth.login.title", "Sign in to TravelCRM"],
    ["clients", <ClientsPage />, "pages.clients.searchPlaceholder", "Search by name or phone"],
    ["tours", <ToursPage />, "pages.tours.title", "Tours"],
  ])("switches visible %s text to English and persists the selection", async (_page, component, _key, expected) => {
    await i18n.changeLanguage("ru");
    apiMock.clients.mockResolvedValue({ count: 0, results: [], next: null, previous: null });
    apiMock.tours.mockResolvedValue({ count: 0, results: [], next: null, previous: null });
    renderWithSwitcher(component);
    fireEvent.click(screen.getAllByRole("button", { name: "EN" })[0]);
    if (_page === "clients") expect(await screen.findByPlaceholderText(expected)).toBeInTheDocument();
    else expect(await screen.findByText(expected)).toBeInTheDocument();
    expect(localStorage.getItem(LANGUAGE_KEY)).toBe("en");
    expect(document.documentElement.lang).toBe("en");
  });

  it("uses the English resource when the active language lacks a key", async () => {
    i18n.addResource("en", "translation", "test.englishFallback", "English fallback");
    i18n.addResource("kk", "translation", "test.englishFallback", "");
    await i18n.changeLanguage("kk");
    function MissingKeyProbe() {
      return <span>{useText()("test.englishFallback")}</span>;
    }
    render(<MissingKeyProbe />);
    await waitFor(() => expect(screen.getByText("English fallback")).toBeInTheDocument());
  });
});
