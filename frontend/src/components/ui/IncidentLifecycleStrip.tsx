"use client";

import { CheckCircle, Clock, ShieldWarning, WarningOctagon } from "@phosphor-icons/react";
import type { IncidentLifecycleOut } from "@/lib/types";

interface IncidentLifecycleStripProps {
  lifecycle: IncidentLifecycleOut | null | undefined;
  incidentId?: string;
  compact?: boolean;
  showDemoBadge?: boolean;
}

const CANONICAL_STEPS = [
  { key: "REPORTED", label: "Reported" },
  { key: "DISPATCHED", label: "Dispatched" },
  { key: "ACKNOWLEDGED", label: "Ack'd" },
  { key: "EN_ROUTE_TO_HOSPITAL", label: "En Route" },
  { key: "ARRIVED", label: "Arrived" },
  { key: "HANDOVER", label: "Handover" },
  { key: "CLOSED", label: "Closed" },
] as const;

function stepRank(status: string | undefined): number {
  switch (status) {
    case "PENDING_CONFIRMATION":
    case "ACTIVE":
    case "REPORTED":
      return 0;
    case "DISPATCHED":
      return 1;
    case "ACKNOWLEDGED":
      return 2;
    case "EN_ROUTE_TO_HOSPITAL":
      return 3;
    case "ARRIVED":
      return 4;
    case "HANDOVER":
      return 5;
    case "CLOSED":
      return 6;
    default:
      return 1;
  }
}

function formatEventTime(ts: string): string {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return ts;
  return d.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

export function IncidentLifecycleStrip({
  lifecycle,
  incidentId,
  compact = false,
  showDemoBadge = true,
}: IncidentLifecycleStripProps) {
  if (!lifecycle) return null;

  const currentIdx = stepRank(lifecycle.current_status);
  const ackStyle =
    lifecycle.hospital_ack_status === "ACCEPTED"
      ? "border-[#447A68]/45 bg-[#447A68]/15 text-[#2F6150]"
      : lifecycle.hospital_ack_status === "DECLINED_REROUTED"
        ? "border-[#C96452]/45 bg-[#C96452]/14 text-[#A94938]"
        : "border-[#B8843E]/40 bg-[#B8843E]/14 text-[#8A5D20]";

  const ackLabel =
    lifecycle.hospital_ack_status === "ACCEPTED"
      ? "ER ACCEPTED"
      : lifecycle.hospital_ack_status === "DECLINED_REROUTED"
        ? "DECLINED · AUTO-REROUTED"
        : "ER ACK PENDING";

  const recentEvents = compact ? lifecycle.events.slice(-3) : lifecycle.events.slice(-6);

  return (
    <div className="rounded-2xl border border-[#1B2321]/12 bg-[#D5DDD9]/55 p-3 space-y-2.5">
      {/* Top identity + ER ack + DEMO badge */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
          <span className="inline-flex items-center gap-1 font-extrabold text-[#1B2321]">
            <Clock className="h-3 w-3 text-[#3B6E82]" weight="bold" />
            <span>ID: {lifecycle.incident_id || incidentId}</span>
          </span>
          <span className={`rounded-full border px-2 py-0.5 font-extrabold ${ackStyle}`}>
            {ackLabel}
          </span>
          {showDemoBadge && (
            <span className="rounded-full border border-[#B8843E]/40 bg-[#F2F0EA] px-2 py-0.5 font-bold text-[#8A5D20]">
              DEMO / SIMULATED
            </span>
          )}
        </div>

        <span className="font-mono text-[10px] font-bold uppercase text-[#3B6E82]">
          {lifecycle.current_status.replaceAll("_", " ")}
        </span>
      </div>

      {/* Horizontal Canonical Stage Track */}
      <div className="grid grid-cols-7 gap-1">
        {CANONICAL_STEPS.map((step, idx) => {
          const done = idx <= currentIdx && lifecycle.current_status !== "CANCELLED";
          const active = idx === currentIdx && lifecycle.current_status !== "CANCELLED";
          return (
            <div key={step.key} className="space-y-1">
              <div
                className={`h-1.5 rounded-full transition-colors ${
                  active
                    ? "bg-[#3B6E82]"
                    : done
                      ? "bg-[#447A68]"
                      : "bg-[#1B2321]/12"
                }`}
              />
              <div
                className={`truncate text-center font-mono text-[8px] sm:text-[9px] font-bold ${
                  active
                    ? "text-[#1B2321]"
                    : done
                      ? "text-[#2F6150]"
                      : "text-[#4A5854]/65"
                }`}
              >
                {step.label}
              </div>
            </div>
          );
        })}
      </div>

      {/* Declined fallback notice */}
      {lifecycle.declined_hospital_ids.length > 0 && (
        <div className="flex items-start gap-1.5 rounded-xl border border-[#C96452]/35 bg-[#C96452]/10 px-2.5 py-1.5 text-[10px] font-semibold text-[#8E3222]">
          <WarningOctagon className="h-3.5 w-3.5 shrink-0 mt-0.5" weight="fill" />
          <span>
            Fallback active: bypassed declined facility (
            <span className="font-mono">{lifecycle.declined_hospital_ids.join(", ")}</span>)
            {lifecycle.matched_hospital_name ? ` → routed to ${lifecycle.matched_hospital_name}` : ""}
            {lifecycle.hospital_ack_reason ? ` · "${lifecycle.hospital_ack_reason}"` : ""}
          </span>
        </div>
      )}

      {/* Timestamped Event Feed */}
      {recentEvents.length > 0 && (
        <ul className="space-y-1 border-t border-[#1B2321]/10 pt-2">
          {recentEvents.map((ev, idx) => (
            <li
              key={`${ev.stage}-${ev.timestamp}-${idx}`}
              className="flex items-start justify-between gap-2 text-[10px] leading-snug"
            >
              <div className="flex items-start gap-1.5 min-w-0">
                {ev.stage.includes("DECLINED") ? (
                  <ShieldWarning className="h-3 w-3 shrink-0 mt-0.5 text-[#C96452]" weight="fill" />
                ) : (
                  <CheckCircle className="h-3 w-3 shrink-0 mt-0.5 text-[#447A68]" weight="fill" />
                )}
                <div className="min-w-0">
                  <span className="font-bold text-[#1B2321]">{ev.label}</span>
                  {ev.note && (
                    <span className="text-[#4A5854]"> — {ev.note}</span>
                  )}
                </div>
              </div>
              <span className="shrink-0 font-mono text-[9px] font-semibold text-[#4A5854] tabular-nums">
                {formatEventTime(ev.timestamp)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
