import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ScanPage } from "./ScanPage.tsx";

vi.mock("../../scanner/decoderClient.ts", () => ({ warmUpDecoder: vi.fn<() => void>() }));
vi.mock("../../scanner/scanLoop.ts", () => ({
  startScanLoop: () => ({ stop: vi.fn<() => void>() }),
}));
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
