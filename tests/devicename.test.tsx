import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { DeviceNameField } from "../src/components/dialogs/RelayGroups";
import { MockEngine } from "../src/api/mock";
import { useSettings, useUi } from "../src/state/stores";
import { DEFAULT_SETTINGS } from "../src/api/types";

describe("This device's name", () => {
  it("is empty by default and saved only when the player types it", async () => {
    const engine = new MockEngine();
    useUi.setState({ engine });
    useSettings.getState().set({ ...DEFAULT_SETTINGS });
    expect(DEFAULT_SETTINGS.clientLabel).toBe("");
    render(<DeviceNameField />);
    const box = screen.getByRole("textbox") as HTMLInputElement;
    expect(box.value).toBe("");
    fireEvent.change(box, { target: { value: "  Home Mac " } });
    fireEvent.blur(box);
    await waitFor(() => expect(useSettings.getState().settings.clientLabel).toBe("Home Mac"));
    expect((await engine.getSettings()).clientLabel).toBe("Home Mac");
  });
});
