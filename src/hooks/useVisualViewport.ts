"use client";

import { useEffect, useState } from "react";

export interface VisualViewportState {
  keyboardOpen: boolean;
  viewportHeight: number | null;
  bottomInset: number;
}

const KEYBOARD_THRESHOLD_PX = 140;

export function useVisualViewport(): VisualViewportState {
  const [state, setState] = useState<VisualViewportState>({
    keyboardOpen: false,
    viewportHeight: null,
    bottomInset: 0,
  });

  useEffect(() => {
    if (typeof window === "undefined") return;

    const update = () => {
      const vv = window.visualViewport;
      if (!vv) {
        setState({
          keyboardOpen: false,
          viewportHeight: window.innerHeight,
          bottomInset: 0,
        });
        return;
      }

      const heightDiff = window.innerHeight - vv.height - vv.offsetTop;
      const isNarrow = window.innerWidth < 768;
      const keyboardOpen = isNarrow && heightDiff > KEYBOARD_THRESHOLD_PX;
      const bottomInset = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);

      setState({
        keyboardOpen,
        viewportHeight: vv.height,
        bottomInset,
      });
    };

    update();
    const vv = window.visualViewport;
    vv?.addEventListener("resize", update);
    vv?.addEventListener("scroll", update);
    window.addEventListener("resize", update);

    return () => {
      vv?.removeEventListener("resize", update);
      vv?.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  return state;
}
