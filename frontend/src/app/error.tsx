"use client";

import Link from "next/link";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div
      style={{
        background:
          "linear-gradient(140deg, #C9D1CE 0%, #B9C5C2 48%, #D2CEC6 100%)",
        color: "#1B2321",
        fontFamily: "var(--font-outfit), system-ui, sans-serif",
      }}
      className="min-h-[100dvh] flex items-center justify-center p-6"
    >
      <div className="max-w-md w-full rounded-3xl border border-[#1B2321]/14 bg-[#F2F0EA]/96 p-7 shadow-[0_24px_54px_-26px_rgba(27,35,33,0.3)] space-y-4">
        <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#C96452]">
          PRANA-108 · Unexpected Error
        </div>
        <h1 className="text-xl font-extrabold">Something went wrong</h1>
        <p className="text-sm text-[#4A5854]">
          {error.message || "An unexpected client error occurred."}
        </p>
        <div className="flex flex-wrap gap-2 pt-2">
          <button
            type="button"
            onClick={reset}
            className="rounded-full bg-[#1B2321] hover:bg-[#2F3B38] px-4 py-2 text-xs font-bold text-[#F2F0EA] cursor-pointer"
          >
            Try Again
          </button>
          <Link
            href="/responder"
            className="rounded-full border border-[#1B2321]/18 bg-white px-4 py-2 text-xs font-bold text-[#1B2321] hover:bg-[#D5DDD9]"
          >
            Open Field Aid
          </Link>
        </div>
      </div>
    </div>
  );
}
