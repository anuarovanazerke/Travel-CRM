import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LoginPage } from "./LoginPage";

const { signIn } = vi.hoisted(() => ({ signIn: vi.fn() }));
vi.mock("../services/AuthContext", () => ({ useAuth: () => ({ signIn }) }));

function renderLogin() {
  return render(<MemoryRouter initialEntries={["/login"]}><Routes>
    <Route path="/login" element={<LoginPage />} />
    <Route path="/dashboard" element={<p>Dashboard page</p>} />
  </Routes></MemoryRouter>);
}

describe("LoginPage", () => {
  beforeEach(() => signIn.mockReset());

  it("submits credentials and navigates after sign-in", async () => {
    signIn.mockResolvedValue(undefined);
    renderLogin();
    fireEvent.change(screen.getByLabelText("Email or username"), { target: { value: "admin" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "secret" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByText("Dashboard page")).toBeInTheDocument();
    expect(signIn).toHaveBeenCalledWith("admin", "secret");
  });
});
