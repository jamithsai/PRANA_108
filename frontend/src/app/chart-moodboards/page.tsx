"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { motion, useReducedMotion } from "framer-motion";
import { Camera, Cube, Cylinder, Sparkle } from "@phosphor-icons/react";
import { OptionCapsules3D } from "@/components/chart-moodboards/OptionCapsules3D";
import { OptionDiorama3D } from "@/components/chart-moodboards/OptionDiorama3D";
import { OptionPillars3D } from "@/components/chart-moodboards/OptionPillars3D";

type ChartOptionId = "1" | "2" | "3";

function ChartMoodboardsInner() {
  const prefersReduced = useReducedMotion();
  const searchParams = useSearchParams();
  const q = searchParams.get("option");
  const initial: ChartOptionId = q === "2" || q === "3" ? q : "1";
  const [active, setActive] = useState<ChartOptionId>(initial);

  return (
    <div
      style={{
        background:
          "linear-gradient(145deg, #3A3F58 0%, #484D6B 52%, #364454 100%)",
        color: "#F2EFF7",
        fontFamily: "var(--font-figtree), system-ui, sans-serif",
      }}
      className="relative min-h-[100dvh] overflow-x-hidden pb-28"
    >
      {/* Twilight Ambient Orbs */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden"
      >
        <div
          className="absolute -top-24 -left-24 h-[420px] w-[420px] rounded-full blur-3xl opacity-25"
          style={{ backgroundColor: "#A6B8F0" }}
        />
        <div
          className="absolute bottom-0 right-0 h-[440px] w-[440px] rounded-full blur-3xl opacity-20"
          style={{ backgroundColor: "#8AD1B3" }}
        />
      </div>

      <main className="relative z-10 mx-auto max-w-[1440px] px-4 sm:px-6 pt-8 space-y-6">
        <header
          style={{
            background: "rgba(74, 81, 110, 0.55)",
            boxShadow: "inset 0 1px 1px rgba(242,239,247,0.16)",
          }}
          className="rounded-3xl border border-[#F2EFF7]/14 p-5 backdrop-blur-md flex flex-wrap items-center justify-between gap-4"
        >
          <div>
            <div className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#A6B8F0]">
              PRANA-108 /eval 3D Redesign Exploration · Zero WebGL2 Required
            </div>
            <h1
              style={{ fontFamily: "var(--font-syne), sans-serif" }}
              className="mt-1 text-2xl sm:text-3xl font-bold text-[#F2EFF7]"
            >
              3D Chart &amp; Confusion Matrix Mood Boards
            </h1>
          </div>

          <div className="rounded-full border border-[#8AD1B3]/35 bg-[#8AD1B3]/14 px-3.5 py-1.5 font-mono text-[11px] font-bold text-[#8AD1B3]">
            Pure CSS preserve-3d + GSAP · 240 Held-Out Windows
          </div>
        </header>

        {active === "1" && <OptionPillars3D />}
        {active === "2" && <OptionCapsules3D />}
        {active === "3" && <OptionDiorama3D />}
      </main>

      {/* Floating Magnetic Bottom Dock Switcher */}
      <div className="fixed bottom-4 inset-x-0 z-40 flex justify-center px-3 pointer-events-none">
        <nav
          aria-label="3D Chart Mood Board Switcher"
          style={{
            background: "rgba(58, 63, 88, 0.86)",
            boxShadow:
              "inset 0 1px 1px rgba(242,239,247,0.2), 0 22px 48px -12px rgba(14,16,30,0.78)",
          }}
          className="pointer-events-auto flex items-center gap-1.5 rounded-full border border-[#F2EFF7]/18 p-1.5 backdrop-blur-xl"
        >
          {(
            [
              { id: "1", label: "1 · Isometric 3D Pillars", Icon: Cube },
              { id: "2", label: "2 · Volumetric Capsules", Icon: Cylinder },
              { id: "3", label: "3 · 3D Diorama Stage", Icon: Camera },
            ] as const
          ).map(({ id, label, Icon }) => {
            const isSel = active === id;
            return (
              <motion.button
                key={id}
                type="button"
                data-chart-mb={id}
                onClick={() => setActive(id)}
                whileHover={prefersReduced ? undefined : { y: -2 }}
                whileTap={prefersReduced ? undefined : { scale: 0.96 }}
                className={`min-h-[40px] rounded-full px-4 py-2 text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                  isSel
                    ? "bg-[#F2EFF7] text-[#3A3F58] shadow-sm"
                    : "text-[#F2EFF7]/82 hover:bg-[#F2EFF7]/12"
                }`}
              >
                {isSel ? (
                  <Sparkle className="h-3.5 w-3.5" weight="fill" />
                ) : (
                  <Icon className="h-3.5 w-3.5" weight="light" />
                )}
                <span>{label}</span>
              </motion.button>
            );
          })}
        </nav>
      </div>
    </div>
  );
}

export default function ChartMoodboardsPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[100dvh] bg-[#3A3F58] flex items-center justify-center font-mono text-xs text-[#F2EFF7]">
          Loading 3D Chart Mood Boards...
        </div>
      }
    >
      <ChartMoodboardsInner />
    </Suspense>
  );
}
