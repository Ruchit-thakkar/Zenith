"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";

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

const HIT_RADIUS = 34;

export function PatternGrid({
  disabled = false,
  label = "Draw your unlock pattern",
  onComplete,
}: PatternGridProps) {
  const [nodes, setNodes] = useState<number[]>([]);
  const [dragging, setDragging] = useState(false);
  const [pointerPos, setPointerPos] = useState<{ x: number; y: number } | null>(null);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const nodesRef = useRef<number[]>([]);
  const draggingRef = useRef(false);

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

  const hitTestNodeByCoords = useCallback((pt: { x: number; y: number }): number | null => {
    for (let i = 0; i < NODE_COORDS.length; i++) {
      const dx = pt.x - NODE_COORDS[i].x;
      const dy = pt.y - NODE_COORDS[i].y;
      if (Math.hypot(dx, dy) <= HIT_RADIUS) {
        return i;
      }
    }
    return null;
  }, []);

  const hitTestNodeFromDom = useCallback((clientX: number, clientY: number): number | null => {
    if (typeof document === "undefined" || typeof document.elementFromPoint !== "function") {
      return null;
    }
    const el = document.elementFromPoint(clientX, clientY);
    const nodeEl = el?.closest?.("[data-pattern-node]") as HTMLElement | SVGElement | null;
    const rawIdx = nodeEl?.getAttribute("data-pattern-node");
    if (rawIdx !== null && rawIdx !== undefined) {
      const idx = Number(rawIdx);
      if (Number.isInteger(idx) && idx >= 0 && idx <= 8) return idx;
    }
    return null;
  }, []);

  const appendNode = useCallback((nodeIdx: number) => {
    if (nodesRef.current.includes(nodeIdx)) return;
    const next = [...nodesRef.current, nodeIdx];
    nodesRef.current = next;
    setNodes(next);
  }, []);

  const startGesture = useCallback(
    (clientX: number, clientY: number, initialNode?: number | null) => {
      if (disabled) return;
      draggingRef.current = true;
      setDragging(true);

      const pt = getSvgPoint(clientX, clientY);
      setPointerPos(pt);

      const hit =
        initialNode !== undefined && initialNode !== null
          ? initialNode
          : (hitTestNodeFromDom(clientX, clientY) ?? (pt ? hitTestNodeByCoords(pt) : null));

      const initial = hit !== null ? [hit] : [];
      nodesRef.current = initial;
      setNodes(initial);
    },
    [disabled, getSvgPoint, hitTestNodeByCoords, hitTestNodeFromDom]
  );

  const moveGesture = useCallback(
    (clientX: number, clientY: number) => {
      if (!draggingRef.current || disabled) return;
      const pt = getSvgPoint(clientX, clientY);
      if (pt) setPointerPos(pt);

      const hit =
        hitTestNodeFromDom(clientX, clientY) ?? (pt ? hitTestNodeByCoords(pt) : null);
      if (hit !== null) {
        appendNode(hit);
      }
    },
    [appendNode, disabled, getSvgPoint, hitTestNodeByCoords, hitTestNodeFromDom]
  );

  const endGesture = useCallback(() => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    setDragging(false);
    setPointerPos(null);

    const captured = [...nodesRef.current];
    nodesRef.current = [];
    setNodes([]);

    if (captured.length > 0) {
      onComplete(captured);
    }
  }, [onComplete]);

  // Global mouseup safety so releasing outside the SVG grid still completes the gesture
  useEffect(() => {
    const onWindowMouseUp = () => {
      if (draggingRef.current) {
        endGesture();
      }
    };
    window.addEventListener("mouseup", onWindowMouseUp);
    return () => window.removeEventListener("mouseup", onWindowMouseUp);
  }, [endGesture]);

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
        style={{ touchAction: "none" }}
        onMouseDown={(e) => {
          e.preventDefault();
          startGesture(e.clientX, e.clientY);
        }}
        onMouseMove={(e) => moveGesture(e.clientX, e.clientY)}
        onMouseUp={() => endGesture()}
        onTouchStart={(e) => {
          if (disabled) return;
          e.preventDefault();
          const touch = e.touches[0];
          if (touch) startGesture(touch.clientX, touch.clientY);
        }}
        onTouchMove={(e) => {
          if (!draggingRef.current || disabled) return;
          e.preventDefault();
          const touch = e.touches[0];
          if (touch) moveGesture(touch.clientX, touch.clientY);
        }}
        onTouchEnd={(e) => {
          e.preventDefault();
          endGesture();
        }}
        onTouchCancel={() => endGesture()}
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
            <g
              key={idx}
              data-pattern-node={idx}
              onMouseDown={(e) => {
                e.stopPropagation();
                e.preventDefault();
                startGesture(e.clientX, e.clientY, idx);
              }}
              onMouseEnter={() => {
                if (draggingRef.current && !disabled) {
                  appendNode(idx);
                }
              }}
            >
              <circle
                cx={coord.x}
                cy={coord.y}
                r={34}
                fill="transparent"
                data-pattern-node={idx}
              />
              <circle
                cx={coord.x}
                cy={coord.y}
                r={active ? 18 : 14}
                fill={active ? "var(--accent)" : "var(--bg)"}
                fillOpacity={active ? 0.18 : 1}
                stroke={active ? "var(--accent)" : "var(--border)"}
                strokeWidth={active ? 2.5 : 2}
                data-pattern-node={idx}
              />
              <circle
                cx={coord.x}
                cy={coord.y}
                r={6}
                fill={active ? "var(--accent)" : "var(--text-secondary)"}
                data-pattern-node={idx}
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
