import type {
  Agent,
  Booking,
  Client,
  CRMUser,
  DashboardSummary,
  Interaction,
  Page,
  Service,
  Tour,
  MyDaySummary,
} from "../types/api";
import { i18n } from "../i18n";

export class ApiError extends Error {
  status: number;
  body: unknown;

  constructor(message: string, status: number, body: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.body = body;
  }
}

function readCookie(name: string) {
  const prefix = `${name}=`;
  return document.cookie
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(prefix))
    ?.slice(prefix.length);
}

async function ensureCsrf() {
  if (!readCookie("csrftoken")) {
    await fetch("/api/auth/csrf/", { credentials: "include" });
  }
  return readCookie("csrftoken");
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const method = (init.method ?? "GET").toUpperCase();
  const headers = new Headers(init.headers);
  if (init.body && !(init.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }
  let response: Response;
  try {
    if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
      const token = await ensureCsrf();
      if (token) headers.set("X-CSRFToken", token);
    }
    response = await fetch(path, {
      ...init,
      method,
      headers,
      credentials: "include",
    });
  } catch {
    throw new ApiError(
      "Cannot reach Django. Make sure it is running at 127.0.0.1:8000, then reload the frontend.",
      0,
      undefined,
    );
  }
  const rawBody = response.status === 204 ? "" : await response.text().catch(() => "");
  let body: unknown;
  try { body = rawBody ? JSON.parse(rawBody) : undefined; } catch { body = rawBody; }
  if (!response.ok) {
    if ((response.status === 401 || response.status === 403) && !path.startsWith("/api/auth/login") && !path.startsWith("/api/auth/csrf")) {
      window.dispatchEvent(new Event("travelcrm:unauthenticated"));
    }
    let detail =
      body && typeof body === "object" && "detail" in body
        ? String((body as { detail: unknown }).detail)
        : "";
    if (!detail && /ECONNREFUSED|http proxy error/i.test(rawBody)) {
      detail = "Vite cannot reach Django at 127.0.0.1:8000. Start the backend and retry.";
    } else if (!detail && response.status === 403 && /csrf/i.test(rawBody)) {
      detail = "CSRF check failed. Reload the login page and try again.";
    } else if (!detail) {
      detail = `Request failed (HTTP ${response.status}).`;
    }
    throw new ApiError(detail, response.status, body);
  }
  return body as T;
}

function query(values: Record<string, string | number | undefined>) {
  const params = new URLSearchParams();
  Object.entries(values).forEach(([key, value]) => {
    if (value !== undefined && value !== "") params.set(key, String(value));
  });
  const suffix = params.toString();
  return suffix ? `?${suffix}` : "";
}

export const api = {
  me: () => request<CRMUser>("/api/auth/me/"),
  login: (username: string, password: string) =>
    request<{ detail: string }>("/api/auth/login/", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    }),
  register: (full_name: string, email: string, password: string) => request<{ detail: string }>("/api/auth/register/", { method: "POST", body: JSON.stringify({ full_name, email, password }) }),
  requestPasswordReset: (email: string) => request<{ detail: string; debug_reset_link?: string }>("/api/auth/password-reset/", { method: "POST", body: JSON.stringify({ email }) }),
  confirmPasswordReset: (token: string, password: string) => request<{ detail: string }>("/api/auth/password-reset/confirm/", { method: "POST", body: JSON.stringify({ token, password }) }),
  logout: () => request<void>("/api/auth/logout/", { method: "POST" }),
  dashboard: () => request<DashboardSummary>("/api/dashboard/summary/"),
  myDay: () => request<MyDaySummary>("/api/dashboard/my-day/"),
  clients: (values: { page?: number; search?: string; source?: string[]; bookings?: string; created_from?: string; created_to?: string; agent?: number | string; archived?: boolean; sort?: string } = {}) => {
    const params = new URLSearchParams();
    Object.entries(values).forEach(([key, value]) => {
      if (value === undefined || value === "" || value === false) return;
      if (key === "source" && Array.isArray(value)) value.forEach((source) => params.append("source", source));
      else if (Array.isArray(value)) return;
      else params.set(key, String(value));
    });
    const suffix = params.toString();
    return request<Page<Client>>(`/api/clients/${suffix ? `?${suffix}` : ""}`);
  },
  client: (id: number) => request<Client>(`/api/clients/${id}/`),
  createClient: (data: Omit<Client, "client_id" | "created_at" | "agent" | "is_archived"> & Partial<Pick<Client, "agent" | "is_archived">>) =>
    request<Client>("/api/clients/", { method: "POST", body: JSON.stringify(data) }),
  updateClient: (id: number, data: Omit<Client, "client_id" | "created_at" | "agent" | "is_archived"> & Partial<Pick<Client, "agent" | "is_archived">>) =>
    request<Client>(`/api/clients/${id}/`, { method: "PATCH", body: JSON.stringify(data) }),
  deleteClient: (id: number) => request<void>(`/api/clients/${id}/`, { method: "DELETE" }),
  agents: (values: { page?: number; is_active?: boolean } = {}) =>
    request<Page<Agent>>(`/api/agents/${query({ page: values.page, is_active: values.is_active === undefined ? undefined : String(values.is_active) })}`),
  updateAgent: (id: number, data: Partial<Pick<Agent, "is_active" | "role">>) => request<Agent>(`/api/agents/${id}/`, { method: "PATCH", body: JSON.stringify(data) }),
  services: (page = 1) => request<Page<Service>>(`/api/services/${query({ page })}`),
  tours: (values: { page?: number; destination?: string } = {}) => request<Page<Tour>>(`/api/tours/${query(values)}`),
  tour: (id: number) => request<Tour>(`/api/tours/${id}/`),
  createTour: (data: Record<string, unknown>) => request<Tour>("/api/tours/", { method: "POST", body: JSON.stringify(data) }),
  updateTour: (id: number, data: Record<string, unknown>) => request<Tour>(`/api/tours/${id}/`, { method: "PATCH", body: JSON.stringify(data) }),
  bookings: (values: { page?: number; search?: string; status?: string; agent?: number } = {}) =>
    request<Page<Booking>>(`/api/bookings/${query(values)}`),
  booking: (id: number) => request<Booking>(`/api/bookings/${id}/`),
  saveBooking: (data: Record<string, unknown>, id?: number) =>
    request<Booking>(id ? `/api/bookings/${id}/` : "/api/bookings/", {
      method: id ? "PATCH" : "POST",
      body: JSON.stringify(data),
    }),
  deleteBooking: (id: number) => request<void>(`/api/bookings/${id}/`, { method: "DELETE" }),
  interactions: (values: { page?: number; bucket?: string } = {}) => request<Page<Interaction>>(`/api/interactions/${query(values)}`),
  createInteraction: (data: Record<string, unknown>) => request<Interaction>("/api/interactions/", { method: "POST", body: JSON.stringify(data) }),
  updateInteraction: (id: number, data: Partial<Pick<Interaction, "follow_up_date" | "note">>) => request<Interaction>(`/api/interactions/${id}/`, { method: "PATCH", body: JSON.stringify(data) }),
  markFollowupDone: (id: number) => request<Interaction>(`/api/interactions/${id}/mark-done/`, { method: "POST" }),
};

export async function allResults<T>(load: (page: number) => Promise<Page<T>>) {
  const first = await load(1);
  const all = [...first.results];
  let page = 2;
  while (all.length < first.count) {
    const next = await load(page++);
    all.push(...next.results);
    if (!next.next) break;
  }
  return all;
}

export function errorMessage(error: unknown) {
  const translateCommonError = (value: string) => {
    const normalized = value.trim().toLowerCase();
    if (normalized === "invalid username or password." || normalized === "invalid username or password") return String(i18n.t("errors.invalidLogin"));
    if (normalized === "this field is required." || normalized === "this field is required") return String(i18n.t("errors.required"));
    const seats = normalized.match(/^not enough seats: only (\d+) left\.$/i);
    if (seats) return String(i18n.t("errors.notEnoughSeats", { count: seats[1] }));
    if (normalized === "csrf check failed. reload the login page and try again.") return String(i18n.t("errors.csrf"));
    if (normalized === "something went wrong.") return String(i18n.t("errors.generic"));
    if (normalized.startsWith("request failed (http ")) return String(i18n.t("errors.http", { status: normalized.match(/http (\d+)/)?.[1] ?? "" }));
    if (normalized.startsWith("cannot reach django.")) return String(i18n.t("errors.network"));
    return value;
  };
  if (error instanceof ApiError && error.body && typeof error.body === "object") {
    const values = Object.values(error.body as Record<string, unknown>);
    if (values.length) return translateCommonError(values.flatMap((value) => (Array.isArray(value) ? value : [value])).join(" "));
  }
  return translateCommonError(error instanceof Error ? error.message : "Something went wrong.");
}
