"use client";

import React, { useCallback, useRef, useState } from "react";

interface PatternGridProps {
  disabled?: boolean;
  label?: string;
  onComplete: (nodes: number[]) => void;
}

const NODE_COORDS: Array<{ x: number; y: number }> = [
  { x: 50, y: 50 },
  { x: 150, y: 50 },
  { x: 250, y: 50 },
  { x: 50, y: 150 },
  { x: 150, y: 150 },
  { x: 250, y: 150 },
  { x: 50, y: 250 },
  { x: 150, y: 250 },
  { x: 250, y: 250 },
];

const HIT_RADIUS = 32;

export function PatternGrid({
  disabled = false,
  label = "Draw your unlock pattern",
  onComplete,
}: PatternGridProps) {
  const [nodes, setNodes] = useState<number[]>([]);
  const [dragging, setDragging] = useState(false);
  const [pointerPos, setPointerPos] = useState<{ x: number; y: number } | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const getSvgPoint = useCallback((clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    return {
      x: ((clientX - rect.left) / rect.width) * 300,
      y: ((clientY - rect.top) / rect.height) * 300,
    };
  }, []);

  const hitTestNode = useCallback((pt: { x: number; y: number }): number | null => {
    for (let i = 0; i < NODE_COORDS.length; i++) {
      const dx = pt.x - NODE_COORDS[i].x;
      const dy = pt.y - NODE_COORDS[i].y;
      if (Math.hypot(dx, dy) <= HIT_RADIUS) {
        return i;
      }
    }
    return null;
  }, []);

  const appendNodeIfNew = useCallback((nodeIdx: number) => {
    setNodes((prev) => (prev.includes(nodeIdx) ? prev : [...prev, nodeIdx]));
  }, []);

  const finishGesture = useCallback(
    (finalNodes: number[]) => {
      setDragging(false);
      setPointerPos(null);
      if (finalNodes.length > 0) {
        onComplete(finalNodes);
        setNodes([]);
      }
    },
    [onComplete]
  );

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (disabled) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getSvgPoint(e.clientX, e.clientY);
    if (!pt) return;
    setDragging(true);
    setPointerPos(pt);
    const hit = hitTestNode(pt);
    setNodes(hit !== null ? [hit] : []);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragging || disabled) return;
    const pt = getSvgPoint(e.clientX, e.clientY);
    if (!pt) return;
    setPointerPos(pt);
    const hit = hitTestNode(pt);
    if (hit !== null) {
      appendNodeIfNew(hit);
    }
  };

  const handlePointerUp = () => {
    if (!dragging) return;
    finishGesture(nodes);
  };

  const polylinePoints = nodes
    .map((idx) => `${NODE_COORDS[idx].x},${NODE_COORDS[idx].y}`)
    .join(" ");

  const lastNode = nodes.length > 0 ? NODE_COORDS[nodes[nodes.length - 1]] : null;

  return (
    <div className="flex flex-col items-center gap-3">
      <svg
        ref={svgRef}
        viewBox="0 0 300 300"
        role="application"
        aria-label={label}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className={`h-60 w-60 touch-none select-none rounded-2xl border border-[var(--border)] bg-[var(--surface)] ${
          disabled ? "opacity-50 pointer-events-none" : "cursor-pointer"
        }`}
      >
        {nodes.length >= 2 && (
          <polyline
            points={polylinePoints}
            fill="none"
            stroke="var(--accent)"
            strokeWidth="5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {dragging && lastNode && pointerPos && (
          <line
            x1={lastNode.x}
            y1={lastNode.y}
            x2={pointerPos.x}
            y2={pointerPos.y}
            stroke="var(--accent)"
            strokeOpacity="0.65"
            strokeWidth="4"
            strokeLinecap="round"
          />
        )}

        {NODE_COORDS.map((coord, idx) => {
          const active = nodes.includes(idx);
          return (
            <g key={idx}>
              <circle
                cx={coord.x}
                cy={coord.y}
                r={active ? 18 : 14}
                fill={active ? "var(--accent)" : "var(--bg)"}
                fillOpacity={active ? 0.18 : 1}
                stroke={active ? "var(--accent)" : "var(--border)"}
                strokeWidth={active ? 2.5 : 2}
              />
              <circle
                cx={coord.x}
                cy={coord.y}
                r={6}
                fill={active ? "var(--accent)" : "var(--text-secondary)"}
              />
            </g>
          );
        })}
      </svg>
      <p className="text-[12px] text-[var(--text-secondary)]">
        Connect at least 4 nodes
      </p>
    </div>
  );
}
