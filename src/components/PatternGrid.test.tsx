import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { PatternGrid } from "@/components/PatternGrid";

describe("PatternGrid", () => {
  it("captures mouse drag across 4 nodes and completes on mouseUp", () => {
    const onComplete = vi.fn();
    const { container } = render(<PatternGrid onComplete={onComplete} />);

    const node0 = container.querySelector('[data-pattern-node="0"]')!;
    const node1 = container.querySelector('[data-pattern-node="1"]')!;
    const node2 = container.querySelector('[data-pattern-node="2"]')!;
    const node5 = container.querySelector('[data-pattern-node="5"]')!;

    fireEvent.mouseDown(node0, { clientX: 50, clientY: 50 });
    fireEvent.mouseEnter(node1);
    fireEvent.mouseEnter(node2);
    fireEvent.mouseEnter(node5);
    fireEvent.mouseUp(screen.getByRole("application"));

    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onComplete).toHaveBeenCalledWith([0, 1, 2, 5]);
  });

  it("captures touch drag via document.elementFromPoint without dropping nodes", () => {
    const onComplete = vi.fn();
    const { container } = render(<PatternGrid onComplete={onComplete} />);

    const svg = screen.getByRole("application");
    const node0 = container.querySelector('[data-pattern-node="0"]')!;
    const node3 = container.querySelector('[data-pattern-node="3"]')!;
    const node6 = container.querySelector('[data-pattern-node="6"]')!;
    const node7 = container.querySelector('[data-pattern-node="7"]')!;

    const origElementFromPoint = document.elementFromPoint;
    const mockMap = new Map<string, Element>([
      ["50,50", node0],
      ["50,150", node3],
      ["50,250", node6],
      ["150,250", node7],
    ]);
    document.elementFromPoint = (x: number, y: number) =>
      mockMap.get(`${x},${y}`) ?? null;

    try {
      fireEvent.touchStart(svg, { touches: [{ clientX: 50, clientY: 50 }] });
      fireEvent.touchMove(svg, { touches: [{ clientX: 50, clientY: 150 }] });
      fireEvent.touchMove(svg, { touches: [{ clientX: 50, clientY: 250 }] });
      fireEvent.touchMove(svg, { touches: [{ clientX: 150, clientY: 250 }] });
      fireEvent.touchEnd(svg);

      expect(onComplete).toHaveBeenCalledTimes(1);
      expect(onComplete).toHaveBeenCalledWith([0, 3, 6, 7]);
    } finally {
      document.elementFromPoint = origElementFromPoint;
    }
  });
});
