import "@testing-library/jest-dom/vitest";
import "fake-indexeddb/auto";

// Polyfill matchMedia for jsdom
if (typeof window !== "undefined" && !window.matchMedia) {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: (query: string) => ({
      matches: query.includes("dark"),
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }),
  });
}

// Polyfill URL.createObjectURL / revokeObjectURL in jsdom
if (typeof URL.createObjectURL !== "function") {
  URL.createObjectURL = () => "blob:zenith-mock-icon";
}
if (typeof URL.revokeObjectURL !== "function") {
  URL.revokeObjectURL = () => {};
}
