import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  MiniBars,
  ProgressBar,
  RingGauge,
  Segmented,
} from "./primitives";

describe("floating dashboard primitives", () => {
  it("announces ring gauge values as percentages", () => {
    render(<RingGauge value={0.62} label="Cargo load" caption="31 of 50 units" />);
    expect(
      screen.getByRole("img", { name: /Cargo load: 62 percent/ }),
    ).toBeTruthy();
    expect(screen.getByText("62%")).toBeTruthy();
  });

  it("exposes progress as an accessible progressbar", () => {
    render(<ProgressBar value={0.4} label="C1 coverage" tone="warn" />);
    const bar = screen.getByRole("progressbar", { name: "C1 coverage" });
    expect(bar.getAttribute("aria-valuenow")).toBe("40");
  });

  it("reports the active segmented tab and calls onChange", () => {
    const onChange = vi.fn();
    render(
      <Segmented
        label="Map layers"
        value="live"
        onChange={onChange}
        options={[
          { id: "live", label: "Live" },
          { id: "risk", label: "Risk" },
        ]}
      />,
    );
    expect(screen.getByRole("button", { name: "Live" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
    fireEvent.click(screen.getByRole("button", { name: "Risk" }));
    expect(onChange).toHaveBeenCalledWith("risk");
  });

  it("labels the decision mini chart with its values", () => {
    render(
      <MiniBars
        values={[0, 2, 4]}
        labels={["00:00", "00:20", "00:40"]}
        label="Simulated seconds between decisions"
      />,
    );
    expect(
      screen.getByRole("img", {
        name: "Simulated seconds between decisions",
      }),
    ).toBeTruthy();
  });
});
