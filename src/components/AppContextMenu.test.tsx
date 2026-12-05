import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { AppContextMenu } from "@/components/AppContextMenu";
import type { AppRecord } from "@/types/zenith";

const sampleApp: AppRecord = {
  id: "app-1",
  name: "Linear",
  url: "https://linear.app",
  openMode: "new-tab",
  orderIndex: 1,
  iconUrl: null,
  createdAt: 1000,
  updatedAt: 1000,
};

describe("AppContextMenu", () => {
  it("supports keyboard navigation and triggers actions", () => {
    const onClose = vi.fn();
    const onEdit = vi.fn();
    const onMoveLeft = vi.fn();
    const onDelete = vi.fn();

    render(
      <AppContextMenu
        app={sampleApp}
        position={{ x: 100, y: 100 }}
        isFirst={false}
        isLast={false}
        onClose={onClose}
        onEdit={onEdit}
        onMoveLeft={onMoveLeft}
        onMoveRight={vi.fn()}
        onMoveToTop={vi.fn()}
        onStartReorder={vi.fn()}
        onDelete={onDelete}
      />
    );

    const menu = screen.getByRole("menu", { name: "Actions for Linear" });
    expect(menu).toBeInTheDocument();

    const editItem = screen.getByRole("menuitem", { name: "Edit" });
    expect(document.activeElement).toBe(editItem);

    fireEvent.keyDown(document, { key: "ArrowDown" });
    expect(document.activeElement).toBe(
      screen.getByRole("menuitem", { name: "Move Left" })
    );

    fireEvent.click(screen.getByRole("menuitem", { name: "Move Left" }));
    expect(onMoveLeft).toHaveBeenCalledWith("app-1");
    expect(onClose).toHaveBeenCalled();

    fireEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
    expect(onDelete).toHaveBeenCalledWith(sampleApp);
  });
});
