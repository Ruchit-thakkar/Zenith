import Link from "next/link";

export default function NotFound() {
  return (
    <section className="flex min-h-[55dvh] flex-col items-center justify-center text-center px-4">
      <h1 className="text-[28px] font-semibold text-[var(--text-primary)]">
        Page not found
      </h1>
      <p className="mt-2 text-[14px] text-[var(--text-secondary)]">
        The requested route does not exist.
      </p>
      <Link
        href="/"
        className="mt-5 rounded-xl bg-[var(--accent)] px-5 py-2.5 text-[14px] font-semibold text-[var(--accent-text)]"
      >
        Back to Home
      </Link>
    </section>
  );
}
