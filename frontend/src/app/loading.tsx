export default function Loading() {
  return (
    <div
      style={{
        background:
          "linear-gradient(140deg, #C9D1CE 0%, #B9C5C2 48%, #D2CEC6 100%)",
      }}
      className="min-h-[100dvh] flex items-center justify-center p-6"
    >
      <div className="rounded-full border border-[#1B2321]/14 bg-[#F2F0EA]/96 px-5 py-2.5 font-mono text-xs font-bold text-[#3B6E82] shadow-sm">
        Loading PRANA-108…
      </div>
    </div>
  );
}
