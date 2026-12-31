import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import * as history from "../../db/history.ts";
import { HistoryPage } from "./HistoryPage.tsx";

it("says so when the history cannot be read instead of calling it empty", async () => {
  vi.spyOn(history, "listScans").mockRejectedValue(new Error("blocked"));
  vi.spyOn(history, "listGenerated").mockRejectedValue(new Error("blocked"));
  render(<HistoryPage />);
  expect(await screen.findByRole("alert")).toHaveTextContent("konnte nicht gelesen werden");
  expect(screen.queryByText("Noch kein Verlauf")).not.toBeInTheDocument();
});
