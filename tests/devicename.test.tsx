import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { DeviceNameField } from "../src/components/dialogs/RelayGroups";
import { DEFAULT_SETTINGS } from "../src/api/types";

describe("This device's name", () => {
  it("is empty by default and only reports what is typed: the editor's Apply saves it", () => {
    expect(DEFAULT_SETTINGS.clientLabel).toBe("");
    const onChange = vi.fn();
    render(<DeviceNameField value="" onChange={onChange} />);
    const box = screen.getByRole("textbox") as HTMLInputElement;
    expect(box.value).toBe("");
    fireEvent.change(box, { target: { value: "Home Mac" } });
    expect(onChange).toHaveBeenCalledWith("Home Mac");
  });
});
