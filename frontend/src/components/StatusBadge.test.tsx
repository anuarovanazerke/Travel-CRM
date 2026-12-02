import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { StatusBadge } from "./StatusBadge";

describe("StatusBadge", () => {
  it("shows the booking status with its visual state", () => {
    render(<StatusBadge status="Awaiting payment" />);
    expect(screen.getByText("Awaiting payment")).toHaveClass("badge-warning");
  });
});
