"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  Ambulance,
  Check,
  Clock,
  Copy,
  Hospital,
  Lightning,
  LockKey,
  ShieldWarning,
  XCircle,
} from "@phosphor-icons/react";
import { CorridorMap } from "@/components/CorridorMap";
import { IncidentLifecycleStrip } from "@/components/ui/IncidentLifecycleStrip";
import { pranaApi } from "@/lib/api";
import { useCorridor } from "@/lib/corridor";
import {
  formatIncidentStatus,
  formatMechanism,
  formatNH16Stretch,
} from "@/lib/format";
import { buildHighwayCrashTelemetry } from "@/lib/scenarios";
import { getMyTrackingToken, saveMyTrackingToken } from "@/lib/tracking";
import type { IncidentLifecycleOut, PublicIncidentTrackOut } from "@/lib/types";

export function PublicDispatchTracker() {
  const { meta } = useCorridor();
  const [token, setToken] = useState<string | null>(null);
  const [inputCode, setInputCode] = useState("");
  const [trackData, setTrackData] = useState<PublicIncidentTrackOut | null>(null);
  const [lifecycle, setLifecycle] = useState<IncidentLifecycleOut | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const seqRef = useRef(0);

  const loadTracked = useCallback(async (tok: string) => {
    const seq = ++seqRef.current;
    try {
      const data = await pranaApi.trackIncident(tok);
      if (seq !== seqRef.current) return;
      setTrackData(data);
      setError(null);
      if (data.incident?.id) {
        const lc = await pranaApi
          .getIncidentLifecycle(data.incident.id, tok)
          .catch(() => null);
        if (seq === seqRef.current) setLifecycle(lc);
      }
    } catch {
      if (seq !== seqRef.current) return;
      setError("Could not find an active emergency for that tracking code.");
      setTrackData(null);
      setLifecycle(null);
      saveMyTrackingToken(null);
      setToken(null);
    }
  }, []);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      const saved = getMyTrackingToken();
      if (saved) {
        setToken(saved);
        void loadTracked(saved);
      }
    });
    return () => {
      active = false;
      seqRef.current += 1;
    };
  }, [loadTracked]);

  useEffect(() => {
    const status = trackData?.incident.status;
    if (!token || status === "ARRIVED" || status === "CANCELLED") return;
    const timer = setInterval(() => {
      void loadTracked(token);
    }, 3000);
    return () => clearInterval(timer);
  }, [token, trackData?.incident.status, loadTracked]);

  const handleSimulateMyCrash = async () => {
    setBusy(true);
    setError(null);
    try {
      const payload = buildHighwayCrashTelemetry(meta.defaultLang);
      payload.lat = meta.crashPresets.primary.lat;
      payload.lng = meta.crashPresets.primary.lng;
      const res = await pranaApi.ingestTelemetry(payload);
      const tok = res.incident?.tracking_token;
      if (tok) {
        saveMyTrackingToken(tok);
        setToken(tok);
        await loadTracked(tok);
      } else {
        setError("Impact did not trigger an emergency dispatch.");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not trigger demo alert.");
    } finally {
      setBusy(false);
    }
  };

  const handleLookup = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = inputCode.trim();
    if (!cleaned) return;
    setBusy(true);
    setError(null);
    try {
      const data = await pranaApi.trackIncident(cleaned);
      saveMyTrackingToken(cleaned);
      setToken(cleaned);
      setTrackData(data);
      setInputCode("");
    } catch {
      setError("Tracking code not found. Check the code shared with you.");
    } finally {
      setBusy(false);
    }
  };

  const handleCancel = async () => {
    if (!trackData) return;
    setBusy(true);
    try {
      await pranaApi.cancelIncident(trackData.incident.id, token);
      if (token) await loadTracked(token);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not cancel incident.");
    } finally {
      setBusy(false);
    }
  };

  const handleClear = () => {
    saveMyTrackingToken(null);
    setToken(null);
    setTrackData(null);
    setError(null);
  };

  const handleCopyCode = async () => {
    if (!token) return;
    try {
      await navigator.clipboard.writeText(token);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  // No personal active incident yet — show calm citizen entry card (ZERO fleet info!)
  if (!trackData) {
    return (
      <main className="relative z-10 mx-auto w-full max-w-3xl flex-1 px-4 py-8 sm:px-6">
        <section className="rounded-3xl border border-[#1B2321]/14 bg-[#F2F0EA]/98 p-6 sm:p-8 shadow-[0_20px_50px_-24px_rgba(27,35,33,0.28)] space-y-6">
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div>
              <div className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#3B6E82]">
                Citizen Emergency Tracker · Private View
              </div>
              <h1 className="mt-1 text-2xl sm:text-3xl font-extrabold text-[#1B2321]">
                Track Your 108 Ambulance
              </h1>
              <p className="mt-1.5 text-sm text-[#4A5854] max-w-xl">
                For privacy and safety, the public view shows{" "}
                <strong>only your own emergency dispatch</strong> — never other
                people&apos;s crashes or the city-wide ambulance fleet.
              </p>
            </div>
            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 rounded-full border border-[#1B2321]/16 bg-white px-3.5 py-2 font-mono text-[10px] font-bold text-[#1B2321] hover:bg-[#1B2321] hover:text-[#F2F0EA] transition-colors"
            >
              <LockKey className="h-3.5 w-3.5" weight="bold" />
              108 / ER Staff Login
            </Link>
          </div>

          {error && (
            <div className="rounded-2xl border border-[#C96452]/40 bg-[#C96452]/10 px-4 py-2.5 text-xs font-semibold text-[#8E3222]">
              {error}
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              disabled={busy}
              onClick={handleSimulateMyCrash}
              className="rounded-2xl bg-[#C96452] hover:bg-[#b55544] p-4 text-left text-[#F2F0EA] shadow-sm transition-colors cursor-pointer disabled:opacity-60"
            >
              <div className="flex items-center gap-2 text-sm font-extrabold">
                <Lightning className="h-4 w-4" weight="fill" />
                <span>
                  {busy ? "Detecting & Dispatching..." : "Demo: Simulate Crash on My Phone"}
                </span>
              </div>
              <p className="mt-1 text-xs text-[#F2F0EA]/85">
                Tests automatic crash detection on {meta.crashPresets.primary.label}
                {" → "}auto-dispatches 108{" → "}shows ONLY your ambulance here.
              </p>
            </button>

            <Link
              href="/responder"
              className="rounded-2xl border border-[#1B2321]/14 bg-white/80 hover:bg-white p-4 text-left transition-colors"
            >
              <div className="flex items-center gap-2 text-sm font-extrabold text-[#1B2321]">
                <ShieldWarning className="h-4 w-4 text-[#447A68]" weight="bold" />
                <span>Report Crash / Field Aid</span>
              </div>
              <p className="mt-1 text-xs text-[#4A5854]">
                Bystander injury reporting, Medical ID QR, voice first-aid in
                EN/HI/OR/TE, and offline 31B SOS.
              </p>
            </Link>
          </div>

          <form
            onSubmit={handleLookup}
            className="border-t border-[#1B2321]/12 pt-5 flex flex-col sm:flex-row gap-2"
          >
            <input
              type="text"
              value={inputCode}
              onChange={(e) => setInputCode(e.target.value)}
              placeholder="Have a family tracking code? (e.g. trk-...)"
              className="flex-1 rounded-full border border-[#1B2321]/18 bg-white px-4 py-2.5 text-xs text-[#1B2321] outline-none focus:border-[#3B6E82]"
            />
            <button
              type="submit"
              disabled={busy || !inputCode.trim()}
              className="rounded-full bg-[#1B2321] px-5 py-2.5 text-xs font-bold text-[#F2F0EA] hover:bg-[#2F3B38] disabled:opacity-50 cursor-pointer"
            >
              Track Code
            </button>
          </form>
        </section>
      </main>
    );
  }

  const { incident, assigned_ambulance: amb, destination_hospital: hosp } = trackData;

  return (
    <main className="relative z-10 mx-auto w-full max-w-[1320px] flex-1 px-4 py-4 sm:px-6 space-y-4">
      <div className="rounded-2xl border border-[#1B2321]/14 bg-[#F2F0EA]/96 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#447A68]">
            Your Active 108 Dispatch · Private Tracker
          </div>
          <h1 className="text-base sm:text-lg font-extrabold text-[#1B2321]">
            {amb ? `${amb.callsign} is assigned to your alert` : "Assigning nearest 108 unit..."}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopyCode}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#1B2321]/14 bg-white px-3 py-1.5 font-mono text-[10px] font-bold text-[#1B2321] cursor-pointer"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-[#447A68]" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{copied ? "Copied Code" : "Share Code"}</span>
          </button>
          {incident.status !== "CANCELLED" && (
            <button
              type="button"
              disabled={busy}
              onClick={handleCancel}
              className="inline-flex items-center gap-1 rounded-full border border-[#C96452]/40 bg-[#C96452]/10 px-3 py-1.5 text-xs font-bold text-[#9E3B2B] hover:bg-[#C96452]/20 cursor-pointer disabled:opacity-50"
            >
              <XCircle className="h-3.5 w-3.5" weight="bold" />
              False Alarm
            </button>
          )}
          <button
            type="button"
            onClick={handleClear}
            className="rounded-full border border-[#1B2321]/16 bg-[#D5DDD9] px-3 py-1.5 text-xs font-bold text-[#1B2321] cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-12">
        {/* Strictly ONLY this user's crash, ONE assigned ambulance, and ONE destination hospital */}
        <section className="lg:col-span-8">
          <CorridorMap
            hospitals={hosp ? [hosp] : []}
            ambulances={amb ? [amb] : []}
            selectedIncident={incident}
            activeAmbulance={amb}
          />
        </section>

        <section className="lg:col-span-4 space-y-3">
          <div className="rounded-3xl border border-[#1B2321]/12 bg-[#F2F0EA]/96 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <span className="rounded-full bg-[#C96452] px-2.5 py-0.5 font-mono text-[10px] font-bold text-white">
                {incident.severity}
              </span>
              <span className="font-mono text-[11px] font-bold text-[#3B6E82]">
                {formatIncidentStatus(incident.status)}
              </span>
            </div>

            <div>
              <div className="text-xs font-bold text-[#4A5854]">
                {formatNH16Stretch(incident.lat, incident.lng)}
              </div>
              <div className="text-sm font-extrabold text-[#1B2321] mt-0.5">
                {formatMechanism(incident.mechanism)}
              </div>
            </div>

            <div className="rounded-2xl border border-[#1B2321]/10 bg-[#D5DDD9]/70 p-3.5 space-y-2">
              <div className="flex items-center gap-2 text-xs font-extrabold text-[#1B2321]">
                <Ambulance className="h-4 w-4 text-[#3B6E82]" weight="bold" />
                <span>{amb ? `${amb.callsign} (${amb.vehicle_type})` : "Pending Unit"}</span>
              </div>
              {incident.recommended_eta_minutes != null && (
                <div className="flex items-center gap-1.5 font-mono text-sm font-extrabold text-[#2F6150]">
                  <Clock className="h-4 w-4" weight="bold" />
                  <span>ETA ~{incident.recommended_eta_minutes.toFixed(0)} min</span>
                </div>
              )}
              {amb && (
                <div className="h-2 w-full overflow-hidden rounded-full bg-white/80">
                  <div
                    className="h-full rounded-full bg-[#447A68] transition-all"
                    style={{ width: `${Math.min(100, Math.max(8, amb.progress_pct))}%` }}
                  />
                </div>
              )}
            </div>

            {hosp && (
              <div className="rounded-2xl border border-[#447A68]/30 bg-[#447A68]/10 p-3.5 space-y-1">
                <div className="flex items-center gap-1.5 font-mono text-[10px] font-bold text-[#2F6150]">
                  <Hospital className="h-3.5 w-3.5" weight="bold" />
                  <span>DESTINATION TRAUMA HOSPITAL</span>
                </div>
                <div className="text-sm font-extrabold text-[#1B2321]">
                  {hosp.name}
                </div>
                {incident.referral_trap_reason && (
                  <p className="text-[11px] text-[#2F5B4C] leading-snug pt-0.5">
                    {incident.referral_trap_reason}
                  </p>
                )}
              </div>
            )}

            <IncidentLifecycleStrip
              lifecycle={lifecycle}
              incidentId={incident.id}
              compact
            />

            <Link
              href="/responder"
              className="block w-full rounded-full bg-[#1B2321] py-2.5 text-center text-xs font-bold text-[#F2F0EA] hover:bg-[#2F3B38]"
            >
              Open First-Aid Voice Guide
            </Link>
          </div>
        </section>
      </div>
    </main>
  );
}
