"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import {
  CheckCircle,
  Heart,
  IdentificationCard,
  PencilSimple,
  PhoneCall,
  QrCode,
  ShieldWarning,
  Trash,
  UserPlus,
  X,
} from "@phosphor-icons/react";
import { QrCanvas } from "@/components/QrCanvas";
import { SURGICAL_RED_FLAG_OPTIONS, formatRedFlag } from "@/lib/format";
import type {
  BloodGroup,
  ContactAlertOut,
  EmergencyContactIn,
  IncidentOut,
  MedicalProfileIn,
} from "@/lib/types";

const BLOOD_GROUPS: BloodGroup[] = [
  "O+",
  "O-",
  "A+",
  "A-",
  "B+",
  "B-",
  "AB+",
  "AB-",
  "UNKNOWN",
];

interface MedicalProfileModalProps {
  open: boolean;
  isFirstTime: boolean;
  initialProfile: MedicalProfileIn | null;
  saving: boolean;
  onSave: (profile: MedicalProfileIn) => Promise<void>;
  onSkip: () => void;
  onClose: () => void;
}

export function MedicalProfileModal({
  open,
  isFirstTime,
  initialProfile,
  saving,
  onSave,
  onSkip,
  onClose,
}: MedicalProfileModalProps) {
  const [fullName, setFullName] = useState(initialProfile?.full_name ?? "");
  const [age, setAge] = useState(
    initialProfile?.age != null ? String(initialProfile.age) : ""
  );
  const [phone, setPhone] = useState(initialProfile?.phone ?? "");
  const [bloodGroup, setBloodGroup] = useState<BloodGroup>(
    initialProfile?.blood_group ?? "UNKNOWN"
  );
  const [abhaId, setAbhaId] = useState(initialProfile?.abha_id ?? "");
  const [redFlags, setRedFlags] = useState<string[]>(
    initialProfile?.surgical_red_flags ?? []
  );
  const [allergies, setAllergies] = useState(initialProfile?.allergies ?? "");
  const [medications, setMedications] = useState(
    initialProfile?.medications ?? ""
  );
  const [notes, setNotes] = useState(initialProfile?.medical_notes ?? "");
  const [contacts, setContacts] = useState<EmergencyContactIn[]>(
    initialProfile?.contacts && initialProfile.contacts.length > 0
      ? initialProfile.contacts
      : [{ name: "", relation: "Family", phone: "" }]
  );
  const [autoAlert, setAutoAlert] = useState(
    initialProfile?.auto_alert_contacts ?? true
  );
  const [localError, setLocalError] = useState<string | null>(null);

  if (!open || typeof document === "undefined") return null;

  const toggleFlag = (code: string) => {
    setRedFlags((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

  const updateContact = (
    idx: number,
    field: keyof EmergencyContactIn,
    val: string
  ) => {
    setContacts((prev) =>
      prev.map((c, i) => (i === idx ? { ...c, [field]: val } : c))
    );
  };

  const addContact = () => {
    if (contacts.length >= 3) return;
    setContacts((prev) => [...prev, { name: "", relation: "Family", phone: "" }]);
  };

  const removeContact = (idx: number) => {
    setContacts((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = fullName.trim();
    if (!trimmedName) {
      setLocalError("Please enter your full name or choose Skip for Bystander Mode.");
      return;
    }
    setLocalError(null);
    const cleanedContacts = contacts
      .map((c) => ({
        name: c.name.trim(),
        relation: c.relation.trim() || "Family",
        phone: c.phone.trim(),
      }))
      .filter((c) => c.name.length > 0 && c.phone.length >= 5);

    const parsedAge = age.trim() ? Number.parseInt(age.trim(), 10) : null;
    await onSave({
      id: initialProfile?.id ?? undefined,
      full_name: trimmedName,
      age: Number.isFinite(parsedAge) ? parsedAge : null,
      phone: phone.trim() || null,
      blood_group: bloodGroup,
      abha_id: abhaId.trim() || null,
      surgical_red_flags: redFlags,
      allergies: allergies.trim(),
      medications: medications.trim(),
      medical_notes: notes.trim(),
      contacts: cleanedContacts,
      auto_alert_contacts: autoAlert,
    });
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Set Up Your Emergency Medical ID"
      className="fixed inset-0 z-[9999] bg-[#1B2321]/60 p-3 sm:p-6 flex items-center justify-center"
      onClick={isFirstTime ? onSkip : onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[90dvh] overflow-y-auto rounded-3xl border border-[#1B2321]/18 bg-[#F2F0EA] p-5 sm:p-6 shadow-[0_30px_70px_-20px_rgba(27,35,33,0.48)] space-y-5 text-[#1B2321]"
      >
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#1B2321]/12 pb-4">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#C96452] text-[#F2F0EA]">
              <IdentificationCard className="h-6 w-6" weight="bold" />
            </div>
            <div>
              <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#3B6E82]">
                GOLDEN-HOUR MEDICAL ID &amp; ICE CONTACTS
              </div>
              <h2 className="text-xl font-extrabold text-[#1B2321]">
                Set Up Your Emergency Medical ID
              </h2>
              <p className="text-xs text-[#4A5854]">
                Shared automatically with 108 ambulances, Trauma ERs, and your
                family if a crash happens.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={isFirstTime ? onSkip : onClose}
            className="rounded-full border border-[#1B2321]/16 bg-[#D5DDD9] hover:bg-[#c5d0cb] px-3 py-1.5 font-mono text-xs font-bold text-[#1B2321] inline-flex items-center gap-1 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" weight="bold" />
            <span>{isFirstTime ? "Skip for Bystander Mode" : "Close"}</span>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {localError && (
            <div className="rounded-2xl border border-[#C96452]/50 bg-[#C96452]/12 px-3.5 py-2 text-xs font-bold text-[#A94938]">
              {localError}
            </div>
          )}

          {/* Basic Identity + ABHA */}
          <div className="grid sm:grid-cols-3 gap-3">
            <label className="sm:col-span-2 block space-y-1">
              <span className="font-mono text-[10px] font-bold uppercase text-[#4A5854]">
                Full Name *
              </span>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g. Aarav Mohanty"
                className="w-full rounded-xl border border-[#1B2321]/18 bg-white px-3 py-2.5 text-sm font-semibold text-[#1B2321] focus:border-[#3B6E82] focus:outline-none"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-mono text-[10px] font-bold uppercase text-[#4A5854]">
                Age
              </span>
              <input
                type="number"
                min={1}
                max={120}
                value={age}
                onChange={(e) => setAge(e.target.value)}
                placeholder="29"
                className="w-full rounded-xl border border-[#1B2321]/18 bg-white px-3 py-2.5 text-sm font-semibold text-[#1B2321] focus:border-[#3B6E82] focus:outline-none"
              />
            </label>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="font-mono text-[10px] font-bold uppercase text-[#4A5854]">
                Phone Number (Optional)
              </span>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91-9437001122"
                className="w-full rounded-xl border border-[#1B2321]/18 bg-white px-3 py-2.5 text-sm font-semibold text-[#1B2321] focus:border-[#3B6E82] focus:outline-none"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-mono text-[10px] font-bold uppercase text-[#4A5854]">
                14-Digit ABHA Health ID (Optional)
              </span>
              <input
                type="text"
                value={abhaId}
                onChange={(e) => setAbhaId(e.target.value)}
                placeholder="91-1234-5678-9012"
                className="w-full rounded-xl border border-[#1B2321]/18 bg-white px-3 py-2.5 font-mono text-sm font-semibold text-[#1B2321] focus:border-[#3B6E82] focus:outline-none"
              />
            </label>
          </div>

          {/* Blood Group */}
          <div className="space-y-1.5">
            <div className="font-mono text-[10px] font-bold uppercase text-[#4A5854]">
              Blood Group (Used for Blood-Bank Trauma Hospital Matching)
            </div>
            <div className="flex flex-wrap gap-1.5">
              {BLOOD_GROUPS.map((bg) => {
                const active = bloodGroup === bg;
                return (
                  <button
                    key={bg}
                    type="button"
                    onClick={() => setBloodGroup(bg)}
                    className={`min-h-[40px] rounded-xl border px-3 font-mono text-xs font-extrabold transition-colors cursor-pointer ${
                      active
                        ? "border-[#C96452] bg-[#C96452] text-[#F2F0EA]"
                        : "border-[#1B2321]/15 bg-[#D5DDD9]/70 text-[#1B2321] hover:bg-[#D5DDD9]"
                    }`}
                  >
                    {bg}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Pre-Op Surgical Red Flags */}
          <div className="space-y-1.5">
            <div className="font-mono text-[10px] font-bold uppercase text-[#A94938]">
              Pre-Op Surgical Red Flags (Alerts ER Surgeons Before Arrival)
            </div>
            <div className="flex flex-wrap gap-2">
              {SURGICAL_RED_FLAG_OPTIONS.map((opt) => {
                const active = redFlags.includes(opt.code);
                return (
                  <button
                    key={opt.code}
                    type="button"
                    onClick={() => toggleFlag(opt.code)}
                    className={`min-h-[40px] rounded-full border px-3.5 text-xs font-bold transition-colors cursor-pointer ${
                      active
                        ? "border-[#C96452] bg-[#C96452] text-[#F2F0EA]"
                        : "border-[#1B2321]/16 bg-white text-[#1B2321] hover:bg-[#D5DDD9]"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="font-mono text-[10px] font-bold uppercase text-[#4A5854]">
                Allergies
              </span>
              <input
                type="text"
                value={allergies}
                onChange={(e) => setAllergies(e.target.value)}
                placeholder="e.g. Penicillin, Lidocaine"
                className="w-full rounded-xl border border-[#1B2321]/18 bg-white px-3 py-2 text-xs font-semibold text-[#1B2321] focus:border-[#3B6E82] focus:outline-none"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-mono text-[10px] font-bold uppercase text-[#4A5854]">
                Current Medications / Notes
              </span>
              <input
                type="text"
                value={medications}
                onChange={(e) => setMedications(e.target.value)}
                placeholder="e.g. Clopidogrel, Insulin"
                className="w-full rounded-xl border border-[#1B2321]/18 bg-white px-3 py-2 text-xs font-semibold text-[#1B2321] focus:border-[#3B6E82] focus:outline-none"
              />
            </label>
          </div>

          <label className="block space-y-1">
            <span className="font-mono text-[10px] font-bold uppercase text-[#4A5854]">
              Extra Medical Notes (Optional)
            </span>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Pacemaker installed 2024"
              className="w-full rounded-xl border border-[#1B2321]/18 bg-white px-3 py-2 text-xs font-semibold text-[#1B2321] focus:border-[#3B6E82] focus:outline-none"
            />
          </label>

          {/* 1-3 Emergency Contacts */}
          <div className="rounded-2xl border border-[#1B2321]/12 bg-[#D5DDD9]/65 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-mono text-[11px] font-bold uppercase text-[#2B586B]">
                Emergency Contacts (ICE · Up to 3)
              </div>
              {contacts.length < 3 && (
                <button
                  type="button"
                  onClick={addContact}
                  className="rounded-full border border-[#3B6E82]/40 bg-white px-3 py-1 font-mono text-[10px] font-bold text-[#2B586B] inline-flex items-center gap-1 cursor-pointer"
                >
                  <UserPlus className="h-3.5 w-3.5" weight="bold" />
                  <span>Add Contact</span>
                </button>
              )}
            </div>

            <div className="space-y-2">
              {contacts.map((c, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                >
                  <input
                    type="text"
                    value={c.name}
                    onChange={(e) => updateContact(idx, "name", e.target.value)}
                    placeholder="Contact Name"
                    className="sm:col-span-4 rounded-xl border border-[#1B2321]/15 bg-white px-3 py-2 text-xs font-semibold text-[#1B2321]"
                  />
                  <input
                    type="text"
                    value={c.relation}
                    onChange={(e) =>
                      updateContact(idx, "relation", e.target.value)
                    }
                    placeholder="Relation (Spouse)"
                    className="sm:col-span-3 rounded-xl border border-[#1B2321]/15 bg-white px-3 py-2 text-xs font-semibold text-[#1B2321]"
                  />
                  <input
                    type="tel"
                    value={c.phone}
                    onChange={(e) =>
                      updateContact(idx, "phone", e.target.value)
                    }
                    placeholder="+91-9861002211"
                    className="sm:col-span-4 rounded-xl border border-[#1B2321]/15 bg-white px-3 py-2 font-mono text-xs font-semibold text-[#1B2321]"
                  />
                  <button
                    type="button"
                    onClick={() => removeContact(idx)}
                    aria-label="Remove contact"
                    className="sm:col-span-1 flex h-9 items-center justify-center rounded-xl border border-[#C96452]/35 bg-white text-[#C96452] hover:bg-[#C96452]/10 cursor-pointer"
                  >
                    <Trash className="h-3.5 w-3.5" weight="bold" />
                  </button>
                </div>
              ))}
            </div>

            <label className="flex items-center gap-2 text-xs font-semibold text-[#1B2321] cursor-pointer">
              <input
                type="checkbox"
                checked={autoAlert}
                onChange={(e) => setAutoAlert(e.target.checked)}
                className="h-4 w-4 accent-[#447A68]"
              />
              <span>
                Automatically send live GPS + Hospital SMS alerts to my ICE
                contacts when a crash is confirmed
              </span>
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
            {isFirstTime && (
              <button
                type="button"
                onClick={onSkip}
                className="min-h-[48px] rounded-2xl border border-[#1B2321]/20 bg-white px-4 text-xs font-bold text-[#1B2321] hover:bg-[#D5DDD9] cursor-pointer"
              >
                Skip for Bystander Mode
              </button>
            )}
            <button
              type="submit"
              disabled={saving}
              className="min-h-[48px] rounded-2xl bg-[#1B2321] hover:bg-[#2A3532] px-6 text-sm font-extrabold text-[#F2F0EA] cursor-pointer disabled:opacity-60"
            >
              {saving ? "Saving Medical ID..." : "Save Medical ID & Contacts"}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}

interface CrashQrModalProps {
  open: boolean;
  incident: IncidentOut | null;
  profile: MedicalProfileIn | null;
  qrValue: string;
  alertsSent: ContactAlertOut[];
  busyNotify: boolean;
  onClose: () => void;
  onBystanderUpdate: (payload: {
    bloodGroup: BloodGroup;
    redFlags: string[];
    abhaId: string;
    medicalSummary: string;
    contact: EmergencyContactIn | null;
  }) => Promise<void>;
}

export function CrashMedicalQrModal({
  open,
  incident,
  profile,
  qrValue,
  alertsSent,
  busyNotify,
  onClose,
  onBystanderUpdate,
}: CrashQrModalProps) {
  const [editOpen, setEditOpen] = useState(false);
  const [bystanderBlood, setBystanderBlood] = useState<BloodGroup>(
    incident?.blood_group || profile?.blood_group || "UNKNOWN"
  );
  const [bystanderFlags, setBystanderFlags] = useState<string[]>(
    incident?.pre_op_red_flags?.length
      ? incident.pre_op_red_flags
      : profile?.surgical_red_flags ?? []
  );
  const [bystanderAbha, setBystanderAbha] = useState(
    incident?.abha_id || profile?.abha_id || ""
  );
  const [bystanderNotes, setBystanderNotes] = useState(
    incident?.medical_summary || ""
  );
  const [iceName, setIceName] = useState("");
  const [iceRelation, setIceRelation] = useState("Family");
  const [icePhone, setIcePhone] = useState("");

  if (!open || typeof document === "undefined") return null;

  const activeBlood =
    incident?.blood_group && incident.blood_group !== "UNKNOWN"
      ? incident.blood_group
      : profile?.blood_group || "UNKNOWN";
  const activeFlags =
    incident?.pre_op_red_flags && incident.pre_op_red_flags.length > 0
      ? incident.pre_op_red_flags
      : profile?.surgical_red_flags ?? [];
  const activeAbha = incident?.abha_id || profile?.abha_id || null;
  const hasHighRisk =
    activeFlags.length > 0 ||
    activeBlood.endsWith("-");

  const toggleFlag = (code: string) => {
    setBystanderFlags((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

  const handleSaveBystander = async (e: React.FormEvent) => {
    e.preventDefault();
    const contact =
      iceName.trim() && icePhone.trim().length >= 5
        ? {
            name: iceName.trim(),
            relation: iceRelation.trim() || "Family",
            phone: icePhone.trim(),
          }
        : null;
    await onBystanderUpdate({
      bloodGroup: bystanderBlood,
      redFlags: bystanderFlags,
      abhaId: bystanderAbha.trim(),
      medicalSummary: bystanderNotes.trim(),
      contact,
    });
    setEditOpen(false);
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Scan QR Code for Victim Medical Details & Pre-Op Flags"
      className="fixed inset-0 z-[9999] bg-[#1B2321]/65 p-3 sm:p-6 flex items-center justify-center"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[92dvh] overflow-y-auto rounded-3xl border-2 border-[#C96452] bg-[#F2F0EA] p-5 sm:p-6 shadow-[0_32px_72px_-18px_rgba(27,35,33,0.52)] space-y-5 text-[#1B2321]"
      >
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#1B2321]/12 pb-4">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#C96452] text-[#F2F0EA]">
              <QrCode className="h-6 w-6" weight="bold" />
            </div>
            <div>
              <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#A94938]">
                108 &amp; TRAUMA ER INSTANT HANDOFF · {incident?.id || "ACTIVE"}
              </div>
              <h2 className="text-lg sm:text-xl font-extrabold text-[#1B2321]">
                Scan QR Code for Victim Medical Details &amp; Pre-Op Flags
              </h2>
              <p className="text-xs text-[#4A5854]">
                Paramedics and ER surgeons scan this card for Blood Group,
                Surgical Red Flags, ABHA ID, and notified family contacts.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-[#1B2321]/16 bg-[#D5DDD9] hover:bg-[#c5d0cb] px-3 py-1.5 font-mono text-xs font-bold text-[#1B2321] inline-flex items-center gap-1 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" weight="bold" />
            <span>Close</span>
          </button>
        </div>

        {/* QR + Critical Pre-Op Medical Readout */}
        <div className="flex flex-col sm:flex-row items-center gap-5 rounded-2xl border border-[#1B2321]/12 bg-[#D5DDD9]/70 p-4">
          <div className="shrink-0 rounded-2xl border border-[#1B2321]/14 bg-white p-2.5 shadow-sm">
            <QrCanvas value={qrValue} size={164} />
          </div>

          <div className="flex-1 w-full space-y-3">
            <div
              className={`rounded-2xl border-2 p-3 space-y-1.5 ${
                hasHighRisk
                  ? "border-[#C96452] bg-[#C96452]/12"
                  : "border-[#447A68]/55 bg-[#447A68]/12"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-mono text-xs font-extrabold text-[#A94938]">
                  {hasHighRisk ? (
                    <ShieldWarning className="h-4 w-4" weight="fill" />
                  ) : (
                    <Heart className="h-4 w-4 text-[#2F6150]" weight="fill" />
                  )}
                  <span>
                    BLOOD GROUP:{" "}
                    <span className="text-base">{activeBlood}</span>
                  </span>
                </span>
                {activeAbha && (
                  <span className="rounded-full bg-white px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#2F6150] border border-[#447A68]/35">
                    ABHA: {activeAbha}
                  </span>
                )}
              </div>

              {activeFlags.length > 0 ? (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {activeFlags.map((flag) => (
                    <span
                      key={flag}
                      className="rounded-full bg-[#C96452] px-2.5 py-0.5 font-mono text-[10px] font-extrabold text-[#F2F0EA]"
                    >
                      {formatRedFlag(flag)}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-xs font-medium text-[#4A5854]">
                  No pre-op surgical red flags recorded yet — bystander can add
                  below if known.
                </p>
              )}
            </div>

            {profile?.full_name && (
              <div className="rounded-xl border border-[#1B2321]/10 bg-white/80 px-3 py-2 text-xs">
                <strong>Patient:</strong> {profile.full_name}
                {profile.age ? ` (${profile.age}y)` : ""}
                {profile.allergies ? ` · Allergies: ${profile.allergies}` : ""}
              </div>
            )}

            {incident?.matched_hospital_name && (
              <div className="rounded-xl border border-[#447A68]/35 bg-[#447A68]/10 px-3 py-2 text-xs font-semibold text-[#2F6150]">
                108 Routing to: <strong>{incident.matched_hospital_name}</strong>
                {incident.recommended_eta_minutes != null
                  ? ` (~${incident.recommended_eta_minutes.toFixed(0)} min)`
                  : ""}
              </div>
            )}
          </div>
        </div>

        {/* Emergency Contacts Alerted Confirmation */}
        <div className="rounded-2xl border border-[#3B6E82]/35 bg-white p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-extrabold text-[#2B586B]">
              <PhoneCall className="h-4 w-4" weight="fill" />
              <span>
                ICE Emergency Contacts Alerted ({alertsSent.length})
              </span>
            </div>
            {alertsSent.length > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#447A68]/15 px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#2F6150]">
                <CheckCircle className="h-3.5 w-3.5" weight="fill" />
                <span>SMS DISPATCHED</span>
              </span>
            )}
          </div>

          {alertsSent.length > 0 ? (
            <div className="space-y-1.5">
              {alertsSent.map((a, idx) => (
                <div
                  key={`${a.phone}-${idx}`}
                  className="rounded-xl border border-[#1B2321]/10 bg-[#D5DDD9]/50 px-3 py-2 text-xs"
                >
                  <div className="flex items-center justify-between font-bold text-[#1B2321]">
                    <span>
                      {a.contact_name} ({a.relation})
                    </span>
                    <span className="font-mono text-[11px] text-[#2B586B]">
                      {a.phone} · {a.status}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-[#4A5854]">
                    {a.message_preview}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-[#4A5854]">
              No family phone numbers added yet. Use the Bystander button below
              to notify family or record blood/allergy details.
            </p>
          )}
        </div>

        {/* Bystander: Add / Update Victim Details */}
        <div className="rounded-2xl border border-[#1B2321]/14 bg-[#D5DDD9]/55 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-xs font-extrabold text-[#1B2321]">
                Bystander: Add / Update Victim Details
              </div>
              <div className="text-[11px] text-[#4A5854]">
                Found victim&apos;s ID card, medic-alert bracelet, or family
                number? Update live for ER &amp; 108.
              </div>
            </div>
            <button
              type="button"
              onClick={() => setEditOpen((v) => !v)}
              className="rounded-full border border-[#1B2321]/18 bg-white hover:bg-[#F2F0EA] px-3 py-1.5 font-mono text-[11px] font-bold text-[#1B2321] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <PencilSimple className="h-3.5 w-3.5" weight="bold" />
              <span>{editOpen ? "Hide Form" : "Edit Details"}</span>
            </button>
          </div>

          {editOpen && (
            <form onSubmit={handleSaveBystander} className="space-y-3 pt-1">
              <div className="flex flex-wrap gap-1.5">
                {BLOOD_GROUPS.map((bg) => (
                  <button
                    key={bg}
                    type="button"
                    onClick={() => setBystanderBlood(bg)}
                    className={`rounded-lg border px-2.5 py-1 font-mono text-[11px] font-bold cursor-pointer ${
                      bystanderBlood === bg
                        ? "border-[#C96452] bg-[#C96452] text-[#F2F0EA]"
                        : "border-[#1B2321]/14 bg-white text-[#1B2321]"
                    }`}
                  >
                    {bg}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap gap-1.5">
                {SURGICAL_RED_FLAG_OPTIONS.map((opt) => (
                  <button
                    key={opt.code}
                    type="button"
                    onClick={() => toggleFlag(opt.code)}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-bold cursor-pointer ${
                      bystanderFlags.includes(opt.code)
                        ? "border-[#C96452] bg-[#C96452] text-[#F2F0EA]"
                        : "border-[#1B2321]/14 bg-white text-[#1B2321]"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="grid sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={bystanderAbha}
                  onChange={(e) => setBystanderAbha(e.target.value)}
                  placeholder="ABHA ID (optional)"
                  className="rounded-xl border border-[#1B2321]/15 bg-white px-3 py-2 font-mono text-xs text-[#1B2321]"
                />
                <input
                  type="text"
                  value={bystanderNotes}
                  onChange={(e) => setBystanderNotes(e.target.value)}
                  placeholder="Medical notes / bracelet info"
                  className="rounded-xl border border-[#1B2321]/15 bg-white px-3 py-2 text-xs text-[#1B2321]"
                />
              </div>

              <div className="grid sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  value={iceName}
                  onChange={(e) => setIceName(e.target.value)}
                  placeholder="Family Contact Name"
                  className="rounded-xl border border-[#1B2321]/15 bg-white px-3 py-2 text-xs text-[#1B2321]"
                />
                <input
                  type="text"
                  value={iceRelation}
                  onChange={(e) => setIceRelation(e.target.value)}
                  placeholder="Relation"
                  className="rounded-xl border border-[#1B2321]/15 bg-white px-3 py-2 text-xs text-[#1B2321]"
                />
                <input
                  type="tel"
                  value={icePhone}
                  onChange={(e) => setIcePhone(e.target.value)}
                  placeholder="+91 Phone"
                  className="rounded-xl border border-[#1B2321]/15 bg-white px-3 py-2 font-mono text-xs text-[#1B2321]"
                />
              </div>

              <button
                type="submit"
                disabled={busyNotify}
                className="w-full min-h-[44px] rounded-xl bg-[#1B2321] hover:bg-[#2A3532] text-xs font-extrabold text-[#F2F0EA] cursor-pointer disabled:opacity-60"
              >
                {busyNotify
                  ? "Updating ER & Alerting Contacts..."
                  : "Save Victim Details & Notify Contacts"}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
