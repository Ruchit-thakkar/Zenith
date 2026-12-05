import React from "react";
import { beforeEach, describe, expect, it } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AddEditAppModal } from "@/components/AddEditAppModal";
import { ZenithProvider, useZenith } from "@/components/ZenithProvider";
import { deleteAllData } from "@/lib/storage";

function TestHarness() {
  const { openAddModal, apps } = useZenith();
  return (
    <div>
      <button type="button" onClick={() => openAddModal()}>
        Open Add
      </button>
      <ul>
        {apps.map((a) => (
          <li key={a.id}>{a.name}</li>
        ))}
      </ul>
      <AddEditAppModal />
    </div>
  );
}

describe("AddEditAppModal", () => {
  beforeEach(async () => {
    await deleteAllData();
  });

  it("validates required fields on blur and saves a valid app", async () => {
    render(
      <ZenithProvider>
        <TestHarness />
      </ZenithProvider>
    );

    fireEvent.click(screen.getByRole("button", { name: "Open Add" }));

    const nameInput = screen.getByLabelText("App Name");
    const urlInput = screen.getByLabelText("URL");
    const submitBtn = screen.getByRole("button", { name: "Save app" });

    expect(submitBtn).toBeDisabled();

    fireEvent.blur(nameInput);
    expect(screen.getByText("App name is required.")).toBeInTheDocument();

    fireEvent.change(nameInput, { target: { value: "Linear" } });
    fireEvent.change(urlInput, { target: { value: "javascript:alert(1)" } });
    fireEvent.blur(urlInput);
    expect(screen.getByText("Only http:// and https:// URLs are allowed.")).toBeInTheDocument();
    expect(submitBtn).toBeDisabled();

    fireEvent.change(urlInput, { target: { value: "linear.app" } });
    expect(submitBtn).toBeEnabled();

    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(screen.getByText("Linear")).toBeInTheDocument();
    });
  });
});
