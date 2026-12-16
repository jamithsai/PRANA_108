"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion, useReducedMotion } from "framer-motion";
import {
  Ambulance,
  Compass,
  Flask,
  Hospital,
  ShieldWarning,
} from "@phosphor-icons/react";
import type { WSStatus } from "@/lib/ws";

interface TwilightDockProps {
  wsStatus?: WSStatus;
}

const OPS_ITEMS = [
  { href: "/", label: "Overview", Icon: Compass },
  { href: "/responder", label: "Field PWA", Icon: ShieldWarning },
  { href: "/dispatch", label: "108 Dispatch", Icon: Ambulance },
  { href: "/hospital", label: "Trauma ER", Icon: Hospital },
  { href: "/eval", label: "Eval Lab", Icon: Flask },
];

export function TwilightDock({ wsStatus = "disconnected" }: TwilightDockProps) {
  const pathname = usePathname();
  const prefersReduced = useReducedMotion();

  const wsColor =
    wsStatus === "connected"
      ? "#8AD1B3"
      : wsStatus === "connecting"
        ? "#E4B082"
        : "#E08E93";

  return (
    <div className="fixed bottom-4 inset-x-0 z-40 flex justify-center px-3 pointer-events-none">
      <nav
        aria-label="Twilight ops floating magnetic dock"
        style={{
          background: "rgba(58, 63, 88, 0.82)",
          boxShadow:
            "inset 0 1px 1px rgba(242,239,247,0.2), 0 22px 48px -12px rgba(14,16,30,0.78)",
        }}
        className="pointer-events-auto flex items-center gap-1 rounded-full border border-[#F2EFF7]/18 p-1.5 backdrop-blur-xl max-w-full overflow-x-auto"
      >
        {OPS_ITEMS.map(({ href, label, Icon }) => {
          const active =
            href === "/" ? pathname === "/" : pathname.startsWith(href);
          return (
            <motion.div
              key={href}
              whileHover={prefersReduced ? undefined : { y: -2 }}
              whileTap={prefersReduced ? undefined : { scale: 0.96 }}
            >
              <Link
                href={href}
                className={`flex min-h-[38px] items-center gap-1.5 rounded-full px-3 sm:px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                  active
                    ? "bg-[#F2EFF7] text-[#3A3F58] shadow-sm"
                    : "text-[#F2EFF7]/82 hover:bg-[#F2EFF7]/12 hover:text-[#F2EFF7]"
                }`}
              >
                <Icon
                  className="h-4 w-4 shrink-0"
                  weight={active ? "fill" : "light"}
                />
                <span className="hidden sm:inline">{label}</span>
              </Link>
            </motion.div>
          );
        })}

        <div
          className="ml-1 flex items-center gap-1.5 rounded-full border border-[#F2EFF7]/16 bg-[#364454]/80 px-2.5 py-1.5 font-mono text-[10px] font-bold shrink-0"
          style={{ color: wsColor }}
          title="Live WebSocket Status"
        >
          <span
            className="h-1.5 w-1.5 rounded-full"
            style={{ backgroundColor: wsColor }}
          />
          <span className="hidden md:inline">
            {wsStatus === "connected" ? "WS LIVE" : wsStatus.toUpperCase()}
          </span>
        </div>
      </nav>
    </div>
  );
}
