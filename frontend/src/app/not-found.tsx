import Link from "next/link";

export default function NotFound() {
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
        <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#3B6E82]">
          404 · Route Not Found
        </div>
        <h1 className="text-xl font-extrabold">Page not found</h1>
        <p className="text-sm text-[#4A5854]">
          This PRANA-108 route does not exist or may have moved.
        </p>
        <div className="flex flex-wrap gap-2 pt-2">
          <Link
            href="/"
            className="rounded-full bg-[#1B2321] hover:bg-[#2F3B38] px-4 py-2 text-xs font-bold text-[#F2F0EA]"
          >
            Overview
          </Link>
          <Link
            href="/responder"
            className="rounded-full border border-[#1B2321]/18 bg-white px-4 py-2 text-xs font-bold text-[#1B2321] hover:bg-[#D5DDD9]"
          >
            Field Aid
          </Link>
        </div>
      </div>
    </div>
  );
}
