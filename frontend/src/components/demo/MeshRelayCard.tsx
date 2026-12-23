"use client";

import { useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import {
  ArrowRight,
  Broadcast,
  CaretDown,
  CaretUp,
  CheckCircle,
  LockSimple,
  ShieldWarning,
  WarningOctagon,
} from "@phosphor-icons/react";
import { pranaApi } from "@/lib/api";
import type {
  LoRaSF,
  MedicalProfileIn,
  MeshMode,
  MeshRelayResponse,
} from "@/lib/types";

interface MeshRelayCardProps {
  lat: number;
  lng: number;
  corridorLabel: string;
  medicalProfile: MedicalProfileIn | null;
}

const MODE_OPTIONS: { id: MeshMode; label: string; hint: string }[] = [
  { id: "HYBRID_BLE_LORA", label: "Hybrid BLE → LoRa", hint: "Phone → Vehicle → Km-Post → 108" },
  { id: "BLE_ONLY", label: "BLE Phone Mesh", hint: "Passing vehicles only (2.4 GHz)" },
  { id: "LORA_IN865", label: "LoRa IN865", hint: "Direct solar highway pole (865 MHz)" },
];

export function MeshRelayCard({
  lat,
  lng,
  corridorLabel,
  medicalProfile,
}: MeshRelayCardProps) {
  const prefersReduced = useReducedMotion();
  const [mode, setMode] = useState<MeshMode>("HYBRID_BLE_LORA");
  const [loraSf, setLoraSf] = useState<LoRaSF>(9);
  const [busy, setBusy] = useState<"clean" | "corrupt" | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<MeshRelayResponse | null>(null);
  const [showSpec, setShowSpec] = useState(false);

  const runSimulation = async (corruptOneBit: boolean) => {
    setBusy(corruptOneBit ? "corrupt" : "clean");
    setErrorMsg(null);
    try {
      const res = await pranaApi.simulateMeshRelay({
        lat,
        lng,
        severity: "CRITICAL",
        mechanism: "TWO_WHEELER_COLLISION",
        avpu: "P",
        airway_ok: true,
        heavy_bleeding: true,
        helmet_on: true,
        peak_g: 8.4,
        blood_group: medicalProfile?.blood_group ?? "O-",
        medical_flags: medicalProfile?.surgical_red_flags ?? ["ON_BLOOD_THINNERS"],
        multi_victim: false,
        mode,
        lora_sf: loraSf,
        corrupt_one_bit: corruptOneBit,
      });
      setResult(res);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Failed to run BLE / LoRa mesh relay simulation."
      );
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="rounded-3xl border border-[#1B2321]/14 bg-[#F2F0EA]/96 p-5 sm:p-6 shadow-[0_18px_36px_-22px_rgba(27,35,33,0.24)] space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#3B6E82]">
            <Broadcast className="h-4 w-4 text-[#3B6E82]" weight="fill" />
            <span>Zero-Signal Fallback · IN865 &amp; BLE 5.0</span>
          </div>
          <h2 className="mt-0.5 text-base sm:text-lg font-extrabold text-[#1B2321]">
            Offline BLE / LoRa Mesh Relay Simulator
          </h2>
          <p className="text-xs text-[#4A5854]">
            Models how a <strong>27-byte zero-PII frame</strong> hops off{" "}
            <strong className="text-[#1B2321]">{corridorLabel}</strong> with 0
            cellular bars using real CRC-16/CCITT-FALSE verification.
          </p>
        </div>

        <span className="inline-flex items-center gap-1 rounded-full border border-[#447A68]/35 bg-[#447A68]/12 px-2.5 py-1 font-mono text-[10px] font-bold text-[#2F6150]">
          <LockSimple className="h-3.5 w-3.5" weight="fill" />
          <span>ZERO PII ON RF</span>
        </span>
      </div>

      {/* Mode & LoRa Spreading Factor Selectors */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {MODE_OPTIONS.map((opt) => {
            const active = mode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setMode(opt.id)}
                title={opt.hint}
                className={`rounded-full px-3 py-1.5 font-mono text-[10px] font-bold transition-colors cursor-pointer ${
                  active
                    ? "bg-[#1B2321] text-[#F2F0EA]"
                    : "border border-[#1B2321]/14 bg-[#D5DDD9]/70 text-[#1B2321] hover:bg-[#D5DDD9]"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        {mode !== "BLE_ONLY" && (
          <div className="inline-flex items-center gap-1 rounded-full border border-[#1B2321]/14 bg-[#D5DDD9]/60 p-0.5 font-mono text-[10px]">
            <span className="px-2 font-bold text-[#4A5854]">LoRa:</span>
            {([7, 9, 12] as LoRaSF[]).map((sf) => (
              <button
                key={sf}
                type="button"
                onClick={() => setLoraSf(sf)}
                className={`rounded-full px-2.5 py-1 font-bold cursor-pointer ${
                  loraSf === sf
                    ? "bg-[#3B6E82] text-[#F2F0EA]"
                    : "text-[#1B2321] hover:bg-[#F2F0EA]/70"
                }`}
              >
                SF{sf}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Action Buttons */}
      <div className="grid sm:grid-cols-2 gap-3">
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => void runSimulation(false)}
          className="min-h-[48px] rounded-2xl bg-[#3B6E82] hover:bg-[#2F5B6D] px-4 py-2.5 text-sm font-extrabold text-[#F2F0EA] inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 transition-colors"
        >
          <Broadcast className="h-4 w-4" weight="bold" />
          <span>
            {busy === "clean" ? "Relaying Hops..." : "Run Mesh Relay"}
          </span>
        </button>

        <button
          type="button"
          disabled={busy !== null}
          onClick={() => void runSimulation(true)}
          className="min-h-[48px] rounded-2xl border border-[#C96452]/45 bg-[#C96452]/12 hover:bg-[#C96452]/20 px-4 py-2.5 text-sm font-bold text-[#9E3F2E] inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 transition-colors"
        >
          <ShieldWarning className="h-4 w-4" weight="bold" />
          <span>
            {busy === "corrupt"
              ? "Injecting Bit Flip..."
              : "Test 1-Bit Corruption (CRC Reject)"}
          </span>
        </button>
      </div>

      {errorMsg && (
        <div className="rounded-2xl border border-[#B8843E]/55 bg-[#B8843E]/12 px-4 py-2.5 text-xs font-semibold text-[#8A5D20] flex items-center gap-2">
          <WarningOctagon className="h-4 w-4 shrink-0" weight="bold" />
          <span>{errorMsg}</span>
        </div>
      )}

      {result && (
        <div className="space-y-3 pt-1">
          {/* Explicit Rule 3 Confirmation / Rejection Banner */}
          <div
            className={`rounded-2xl border-2 px-4 py-3 text-xs font-bold flex flex-wrap items-center gap-2 ${
              result.crc_valid
                ? "border-[#447A68] bg-[#447A68]/12 text-[#2F5B4C]"
                : "border-[#C96452] bg-[#C96452]/12 text-[#9E3F2E]"
            }`}
          >
            {result.crc_valid ? (
              <CheckCircle className="h-4 w-4 shrink-0 text-[#447A68]" weight="fill" />
            ) : (
              <ShieldWarning className="h-4 w-4 shrink-0 text-[#C96452]" weight="fill" />
            )}
            <span>
              {result.crc_valid
                ? `Packet delivered across ${result.hops.length - 1} relay hop(s) — CRC-16 (0x${result.original_crc16_hex}) VERIFIED at 108 Gateway! Blood ${result.decoded_summary?.blood_group ?? "UNKNOWN"} · ${result.total_latency_ms} ms total.`
                : `Packet DROPPED safely at 108 Gateway! ${result.dropped_reason ?? "CRC-16 mismatch"} — corrupted RF frame cannot trigger a false dispatch.`}
            </span>
          </div>

          {/* Metrics Row */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono tabular-nums">
            <div className="rounded-2xl border border-[#1B2321]/10 bg-[#D5DDD9]/70 p-2.5">
              <div className="text-[9px] font-semibold text-[#4A5854]">
                OTA FRAME
              </div>
              <div className="text-sm font-extrabold text-[#1B2321]">
                {result.total_frame_bytes} / 31 B
              </div>
              <div className="text-[9px] font-bold text-[#447A68]">
                {result.mesh_header_bytes}B hdr + {result.raw_payload_bytes}B pld
              </div>
            </div>
            <div className="rounded-2xl border border-[#1B2321]/10 bg-[#D5DDD9]/70 p-2.5">
              <div className="text-[9px] font-semibold text-[#4A5854]">
                LORA SF{result.lora_sf} AIRTIME
              </div>
              <div className="text-sm font-extrabold text-[#3B6E82]">
                {result.lora_airtime_ms.toFixed(1)} ms
              </div>
              <div className="text-[9px] font-semibold text-[#4A5854]">
                {result.lora_frequency_mhz} MHz
              </div>
            </div>
            <div className="rounded-2xl border border-[#1B2321]/10 bg-[#D5DDD9]/70 p-2.5">
              <div className="text-[9px] font-semibold text-[#4A5854]">
                DEDUPE ID
              </div>
              <div className="text-sm font-extrabold text-[#1B2321]">
                0x{result.dedupe_id_hex}
              </div>
              <div className="text-[9px] font-semibold text-[#4A5854]">
                60m cache · TTL 5
              </div>
            </div>
            <div className="rounded-2xl border border-[#1B2321]/10 bg-[#D5DDD9]/70 p-2.5">
              <div className="text-[9px] font-semibold text-[#4A5854]">
                CRC-16 STATUS
              </div>
              <div
                className={`text-sm font-extrabold ${
                  result.crc_valid ? "text-[#2F5B4C]" : "text-[#9E3F2E]"
                }`}
              >
                {result.crc_valid ? "VERIFIED" : "REJECTED"}
              </div>
              <div className="text-[9px] font-semibold text-[#4A5854]">
                {result.sms_char_length} ch SMS OK
              </div>
            </div>
          </div>

          {/* Animated Hop-by-Hop Trace */}
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {result.hops.map((hop, i) => {
              const badgeClass =
                hop.status === "DELIVERED"
                  ? "border-[#447A68] bg-[#447A68]/12"
                  : hop.status === "DROPPED_CRC"
                    ? "border-[#C96452] bg-[#C96452]/12"
                    : hop.status === "FORWARDED"
                      ? "border-[#3B6E82]/50 bg-[#D5DDD9]/60"
                      : "border-[#1B2321]/16 bg-white/80";
              return (
                <motion.div
                  key={hop.node_id}
                  initial={prefersReduced ? undefined : { opacity: 0, y: 8 }}
                  animate={prefersReduced ? undefined : { opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.08, duration: 0.25 }}
                  className={`rounded-2xl border p-3 space-y-1 ${badgeClass}`}
                >
                  <div className="flex items-center justify-between gap-1 font-mono text-[9px] font-extrabold">
                    <span className="text-[#3B6E82]">
                      HOP {hop.hop_index} · {hop.status.replace("_", " ")}
                    </span>
                    {i < result.hops.length - 1 && (
                      <ArrowRight className="h-3 w-3 text-[#4A5854]" weight="bold" />
                    )}
                  </div>
                  <div className="text-xs font-extrabold text-[#1B2321] leading-snug">
                    {hop.label}
                  </div>
                  <div className="font-mono text-[10px] text-[#4A5854]">
                    {hop.transport}
                  </div>
                  <div className="pt-1 border-t border-[#1B2321]/10 flex items-center justify-between font-mono text-[9px] font-bold text-[#1B2321]/80 tabular-nums">
                    <span>
                      {hop.hop_index === 0 ? "TX 0dBm" : `${hop.rssi_dbm} dBm`}
                    </span>
                    <span>
                      {hop.airtime_ms.toFixed(1)}ms · TTL {hop.ttl_remaining}
                    </span>
                  </div>
                </motion.div>
              );
            })}
          </div>

          <p className="text-[10px] font-mono text-[#4A5854]">
            {result.spec_note}
          </p>
        </div>
      )}

      {/* Collapsible Protocol Spec Quick-Ref */}
      <div className="border-t border-[#1B2321]/10 pt-2">
        <button
          type="button"
          onClick={() => setShowSpec((v) => !v)}
          className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold text-[#3B6E82] hover:underline cursor-pointer"
        >
          {showSpec ? (
            <CaretUp className="h-3.5 w-3.5" weight="bold" />
          ) : (
            <CaretDown className="h-3.5 w-3.5" weight="bold" />
          )}
          <span>
            {showSpec ? "Hide" : "View"} 27-Byte IN865 Mesh Frame Specification
          </span>
        </button>

        {showSpec && (
          <div className="mt-2.5 rounded-2xl border border-[#1B2321]/12 bg-[#16201D] p-3.5 font-mono text-[10px] text-[#DCE6E2] space-y-1.5 leading-relaxed">
            <div>
              <span className="text-[#6FD3A8] font-bold">HEADER (8 B):</span>{" "}
              msg_id (2B SHA-256 dedupe) · ttl (1B, max 5) · hop_count (1B) ·
              rssi_hint (1B) · flags (1B) · rsv (2B)
            </div>
            <div>
              <span className="text-[#E0B06A] font-bold">PAYLOAD (17 B):</span>{" "}
              header bits (ver/sev/mech/AVPU/airway/bleeding/helmet) · GPS micro-deg
              (8B) · peak_g (2B) · epoch_min (4B) · medical_byte (1B blood + pre-op)
            </div>
            <div>
              <span className="text-[#E08A78] font-bold">TRAILER (2 B):</span>{" "}
              CRC-16/CCITT-FALSE (poly 0x1021, init 0xFFFF) — drops any flipped bit
            </div>
            <div className="text-[#9BAEA8]">
              Band: WPC India IN865 (865.0–867.0 MHz, ≤14 dBm) + BLE 5.0 2.4 GHz
              legacy adv (27 B ≤ 31 B max). Full doc: docs/BLE_LORA_MESH_SPEC.md
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
