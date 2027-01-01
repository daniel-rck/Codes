import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { addScan } from "../../db/history.ts";
import { decodeImageFile } from "../../scanner/decodeImage.ts";
import type { ScanHit } from "../../scanner/scanLoop.ts";
import { ScanPage } from "./ScanPage.tsx";

vi.mock("../../scanner/decoderClient.ts", () => ({ warmUpDecoder: vi.fn<() => void>() }));
vi.mock("../../scanner/scanLoop.ts", () => ({
  startScanLoop: () => ({ stop: vi.fn<() => void>() }),
}));
vi.mock("../../db/history.ts", () => ({ addScan: vi.fn<() => Promise<void>>(async () => {}) }));
vi.mock("../../scanner/decodeImage.ts", () => ({ decodeImageFile: vi.fn<() => void>() }));

type GetUserMedia = (constraints: MediaStreamConstraints) => Promise<MediaStream>;

const getUserMedia = vi.fn<GetUserMedia>(async ({ video }) => {
  const wanted = (video as MediaTrackConstraints).deviceId as { exact: string } | undefined;
  const track = Object.assign(new EventTarget(), {
    stop: vi.fn<() => void>(),
    getSettings: () => ({ deviceId: wanted?.exact ?? "rear" }),
  });
  return { getTracks: () => [track], getVideoTracks: () => [track] } as unknown as MediaStream;
});

function setVisibility(state: DocumentVisibilityState) {
  vi.spyOn(document, "visibilityState", "get").mockReturnValue(state);
  act(() => void document.dispatchEvent(new Event("visibilitychange")));
}

beforeEach(() => {
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
  vi.stubGlobal("navigator", {
    mediaDevices: {
      getUserMedia,
      enumerateDevices: async () =>
        ["rear", "front"].map((id) => ({ kind: "videoinput", deviceId: id, label: id })),
    },
  });
});
afterEach(() => vi.unstubAllGlobals());

it("resumes the chosen camera after the app was in the background", async () => {
  render(<ScanPage />);
  fireEvent.click(screen.getByRole("button", { name: /Kamera starten/ }));
  fireEvent.change(await screen.findByLabelText("Kamera wählen"), { target: { value: "front" } });
  await waitFor(() => expect(screen.getByLabelText("Kamera wählen")).toHaveValue("front"));

  setVisibility("hidden");
  await screen.findByRole("button", { name: /Kamera starten/ });
  setVisibility("visible");

  await waitFor(() => expect(screen.getByLabelText("Kamera wählen")).toHaveValue("front"));
  expect(getUserMedia).toHaveBeenCalledTimes(3);
});

it("says so when a scan could not be stored in the history", async () => {
  vi.mocked(decodeImageFile).mockResolvedValue([{ text: "hallo", format: "QRCode" }] as ScanHit[]);
  const add = vi.mocked(addScan).mockRejectedValueOnce(new Error("quota"));
  const pick = () =>
    fireEvent.change(screen.getByLabelText(/Aus Bild/), {
      target: { files: [new File(["x"], "code.png", { type: "image/png" })] },
    });
  render(<ScanPage />);

  pick();
  expect(await screen.findByText(/nicht im Verlauf gespeichert/)).toBeInTheDocument();

  // The next scan is stored: no stale warning.
  fireEvent.click(screen.getByRole("button", { name: "Weiter scannen" }));
  pick();
  await waitFor(() => expect(add).toHaveBeenCalledTimes(2));
  await screen.findByRole("dialog");
  expect(screen.queryByText(/nicht im Verlauf gespeichert/)).toBeNull();
});
