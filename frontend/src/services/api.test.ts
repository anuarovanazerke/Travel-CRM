import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, api, errorMessage } from "./api";

afterEach(() => {
  vi.unstubAllGlobals();
  document.cookie = "csrftoken=; Max-Age=0; path=/";
});

describe("API error handling", () => {
  it("surfaces serializer validation messages", () => {
    const error = new ApiError("Request failed", 400, { email: ["This email already exists."] });
    expect(errorMessage(error)).toBe("This email already exists.");
  });

  it("uses server detail for auth errors", () => {
    const error = new ApiError("Request failed", 401, { detail: "Invalid username or password." });
    expect(errorMessage(error)).toBe("Invalid username or password.");
  });

  it("explains a Vite proxy failure instead of showing a generic request error", async () => {
    document.cookie = "csrftoken=test-token; path=/";
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      text: async () => "http proxy error: ECONNREFUSED 127.0.0.1:8000",
    }));
    await expect(api.login("demo-probe", "invalid-probe-password")).rejects.toMatchObject({
      status: 500,
      message: "Vite cannot reach Django at 127.0.0.1:8000. Start the backend and retry.",
    });
  });
});
