import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const mockReplace = vi.fn();
const mockSignInWithPopup = vi.fn();
const mockSignInWithRedirect = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mockReplace }),
}));

vi.mock("@/lib/firebase", () => ({
  firebaseApp: {},
  auth: {},
  db: {},
  googleProvider: {},
}));

vi.mock("firebase/auth", () => ({
  signInWithEmailAndPassword: vi.fn().mockResolvedValue({}),
  signInWithPopup: (...args: unknown[]) => mockSignInWithPopup(...args),
  signInWithRedirect: (...args: unknown[]) => mockSignInWithRedirect(...args),
}));

import { AuthScreen, mapFirebaseAuthError } from "@/components/AuthScreen";

describe("Admin AuthScreen (login only) & error mapping", () => {
  beforeEach(() => {
    mockReplace.mockReset();
    mockSignInWithPopup.mockReset();
    mockSignInWithRedirect.mockReset();
  });

  it("maps Firebase auth error codes to actionable messages", () => {
    expect(mapFirebaseAuthError("auth/unauthorized-domain")).toContain(
      "Domain not authorized in Firebase Console"
    );
    expect(mapFirebaseAuthError("auth/popup-closed-by-user")).toContain(
      "popup was closed"
    );
  });

  it("renders login-only controls without registration or sign-up links", () => {
    render(<AuthScreen />);

    expect(screen.getByRole("heading", { name: "Zenith Admin" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign in" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continue with Google" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to public directory" })).toHaveAttribute(
      "href",
      "/"
    );

    expect(screen.queryByRole("tab", { name: /Register/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Create account/i })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Confirm password/i)).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: "invalid-email" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Enter a valid email address.");
  });

  it("falls back to signInWithRedirect when popup is blocked", async () => {
    mockSignInWithPopup.mockRejectedValueOnce({ code: "auth/popup-blocked" });
    mockSignInWithRedirect.mockResolvedValueOnce(undefined);

    render(<AuthScreen />);
    fireEvent.click(screen.getByRole("button", { name: "Continue with Google" }));

    await waitFor(() => {
      expect(mockSignInWithRedirect).toHaveBeenCalledTimes(1);
    });
  });

  it("resets loading state and shows actionable message when popup closes", async () => {
    mockSignInWithPopup.mockRejectedValueOnce({ code: "auth/popup-closed-by-user" });

    render(<AuthScreen />);
    const googleBtn = screen.getByRole("button", { name: "Continue with Google" });
    fireEvent.click(googleBtn);

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/popup was closed/i);
      expect(screen.getByRole("button", { name: "Continue with Google" })).toBeEnabled();
    });
  });
});
