"use client";

import { useMemo, useState } from "react";
import { X } from "@phosphor-icons/react";
import type {
  AmbulanceOut,
  GeoJSONLineString,
  HospitalOut,
  IncidentOut,
} from "@/lib/types";

interface CorridorFallbackMapProps {
  hospitals: HospitalOut[];
  ambulances: AmbulanceOut[];
  selectedIncident: IncidentOut | null;
  onSelectHospital?: (hospital: HospitalOut) => void;
}

const SVG_W = 900;
const SVG_H = 540;
const PAD_X = 64;
const PAD_Y = 56;

export function CorridorFallbackMap({
  hospitals,
  ambulances,
  selectedIncident,
  onSelectHospital,
}: CorridorFallbackMapProps) {
  const [inspectedHospitalId, setInspectedHospitalId] = useState<string | null>(
    null
  );

  const bounds = useMemo(() => {
    const lats: number[] = [];
    const lngs: number[] = [];

    hospitals.forEach((h) => {
      lats.push(h.lat);
      lngs.push(h.lng);
    });
    ambulances.forEach((a) => {
      lats.push(a.lat);
      lngs.push(a.lng);
    });
    if (selectedIncident) {
      lats.push(selectedIncident.lat);
      lngs.push(selectedIncident.lng);
      selectedIncident.nearest_route_geojson?.coordinates.forEach(
        ([lng, lat]) => {
          lngs.push(lng);
          lats.push(lat);
        }
      );
      selectedIncident.recommended_route_geojson?.coordinates.forEach(
        ([lng, lat]) => {
          lngs.push(lng);
          lats.push(lat);
        }
      );
    }

    if (lats.length === 0 || lngs.length === 0) {
      return { minLat: 20.14, maxLat: 20.49, minLng: 85.6, maxLng: 85.94 };
    }

    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const minLng = Math.min(...lngs);
    const maxLng = Math.max(...lngs);

    const latSpan = Math.max(0.06, maxLat - minLat);
    const lngSpan = Math.max(0.08, maxLng - minLng);

    return {
      minLat: minLat - latSpan * 0.14,
      maxLat: maxLat + latSpan * 0.14,
      minLng: minLng - lngSpan * 0.14,
      maxLng: maxLng + lngSpan * 0.14,
    };
  }, [hospitals, ambulances, selectedIncident]);

  const project = (lng: number, lat: number): [number, number] => {
    const x =
      PAD_X +
      ((lng - bounds.minLng) / Math.max(1e-6, bounds.maxLng - bounds.minLng)) *
        (SVG_W - PAD_X * 2);
    const y =
      SVG_H -
      PAD_Y -
      ((lat - bounds.minLat) / Math.max(1e-6, bounds.maxLat - bounds.minLat)) *
        (SVG_H - PAD_Y * 2);
    return [Number(x.toFixed(1)), Number(y.toFixed(1))];
  };

  const toPoints = (line: GeoJSONLineString | null | undefined): string => {
    if (!line?.coordinates || line.coordinates.length < 2) return "";
    return line.coordinates
      .map(([lng, lat]) => project(lng, lat).join(","))
      .join(" ");
  };

  const nearestPts = toPoints(selectedIncident?.nearest_route_geojson);
  const recommendedPts = toPoints(selectedIncident?.recommended_route_geojson);
  const inspectedHospital =
    hospitals.find((h) => h.id === inspectedHospitalId) || null;

  return (
    <div className="relative h-full w-full min-h-[380px] overflow-hidden rounded-3xl border border-[#1B2321]/14 bg-[#DCE3DF] shadow-[0_22px_44px_-22px_rgba(27,35,33,0.28)]">
      {/* Subtle Top-Right 2D Fallback Badge */}
      <div className="absolute top-3 right-3 z-20 rounded-full border border-[#1B2321]/16 bg-[#F2F0EA]/96 px-3 py-1 font-mono text-[10px] font-bold text-[#3B6E82] shadow-sm">
        2D Corridor Fallback (WebGL2 off)
      </div>

      {/* Interactive NH-16 Mineral Topographic SVG Projection */}
      <svg
        viewBox={`0 0 ${SVG_W} ${SVG_H}`}
        preserveAspectRatio="xMidYMid meet"
        className="h-full w-full select-none"
        role="img"
        aria-label="NH-16 Khordha Bhubaneswar Cuttack 2D Tactical Corridor Map"
      >
        <defs>
          <linearGradient id="kc-map-bg" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#DCE3DF" />
            <stop offset="55%" stopColor="#CED8D3" />
            <stop offset="100%" stopColor="#D7D2C9" />
          </linearGradient>
          <pattern
            id="kc-map-grid"
            width="45"
            height="45"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M 45 0 L 0 0 0 45"
              fill="none"
              stroke="rgba(27,35,33,0.06)"
              strokeWidth="1"
            />
          </pattern>
        </defs>

        <rect width={SVG_W} height={SVG_H} fill="url(#kc-map-bg)" />
        <rect width={SVG_W} height={SVG_H} fill="url(#kc-map-grid)" />

        {/* Topographic Contours & NH-16 Highway Hint */}
        <g fill="none" stroke="rgba(27,35,33,0.12)" strokeWidth="1.1">
          <ellipse cx="260" cy="390" rx="190" ry="105" />
          <ellipse cx="260" cy="390" rx="120" ry="62" />
          <ellipse cx="670" cy="145" rx="210" ry="110" />
          <ellipse cx="670" cy="145" rx="135" ry="70" />
          <path
            d="M 35 460 Q 270 365 480 285 T 860 75"
            stroke="rgba(27,35,33,0.14)"
            strokeWidth="8"
            strokeLinecap="round"
          />
        </g>

        <text
          x="30"
          y="30"
          fill="rgba(27,35,33,0.58)"
          fontFamily="var(--font-jetbrains), monospace"
          fontSize="11"
          fontWeight="600"
        >
          NH-16 CORRIDOR · KHORDHA – BHUBANESWAR – CUTTACK (WGS84)
        </text>

        {/* Nearest Clinic Trap Route (Dashed Warm Ochre) */}
        {nearestPts && (
          <polyline
            points={nearestPts}
            fill="none"
            stroke="#B8843E"
            strokeWidth="4"
            strokeDasharray="8 7"
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity="0.95"
          />
        )}

        {/* Recommended Trauma-Matched Route (Solid Deep Sage + Teal Halo) */}
        {recommendedPts && (
          <>
            <polyline
              points={recommendedPts}
              fill="none"
              stroke="#3B6E82"
              strokeWidth="9"
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity="0.22"
            />
            <polyline
              points={recommendedPts}
              fill="none"
              stroke="#447A68"
              strokeWidth="4.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity="0.98"
            />
          </>
        )}

        {/* Hospital Markers */}
        {hospitals.map((h) => {
          const [cx, cy] = project(h.lng, h.lat);
          const isTraumaReady = h.has_ct && h.icu_beds_free > 0 && h.ot_ready;
          const isTrap = h.trauma_level === 0 || !h.has_ct;
          const color = isTraumaReady
            ? "#447A68"
            : isTrap
              ? "#B8843E"
              : "#3B6E82";
          const isSelected = inspectedHospitalId === h.id;
          const isMatched = selectedIncident?.matched_hospital_id === h.id;

          return (
            <g
              key={h.id}
              transform={`translate(${cx}, ${cy})`}
              className="cursor-pointer"
              onClick={() => {
                setInspectedHospitalId((prev) => (prev === h.id ? null : h.id));
                onSelectHospital?.(h);
              }}
            >
              {isMatched && (
                <circle
                  r="19"
                  fill="none"
                  stroke="#447A68"
                  strokeWidth="1.8"
                  strokeDasharray="3 3"
                />
              )}
              <rect
                x={h.trauma_level === 1 ? -13 : -10}
                y={h.trauma_level === 1 ? -13 : -10}
                width={h.trauma_level === 1 ? 26 : 20}
                height={h.trauma_level === 1 ? 26 : 20}
                rx="6"
                fill={isSelected ? color : "#F2F0EA"}
                stroke={color}
                strokeWidth="2"
              />
              <text
                textAnchor="middle"
                dy="3.5"
                fill={isSelected ? "#F2F0EA" : color}
                fontFamily="var(--font-jetbrains), monospace"
                fontSize="10"
                fontWeight="800"
              >
                {h.trauma_level > 0 ? `L${h.trauma_level}` : "P"}
              </text>
              {(h.trauma_level === 1 || isMatched || isTrap) && (
                <text
                  y="24"
                  textAnchor="middle"
                  fill="#1B2321"
                  fontFamily="var(--font-outfit), sans-serif"
                  fontSize="10"
                  fontWeight="700"
                >
                  {h.name.split(" (")[0].slice(0, 22)}
                </text>
              )}
            </g>
          );
        })}

        {/* Ambulance Pins */}
        {ambulances.map((amb) => {
          const [ax, ay] = project(amb.lng, amb.lat);
          const active = amb.status !== "AVAILABLE";
          const shortSign = `108 ${amb.callsign.replace("OD-108-", "")}`;
          return (
            <g key={amb.id} transform={`translate(${ax}, ${ay - 16})`}>
              <rect
                x="-38"
                y="-11"
                width="76"
                height="20"
                rx="10"
                fill={active ? "#3B6E82" : "#F2F0EA"}
                stroke={active ? "#1B2321" : "rgba(27,35,33,0.3)"}
                strokeWidth="1.4"
              />
              <text
                textAnchor="middle"
                dy="3"
                fill={active ? "#F2F0EA" : "#4A5854"}
                fontFamily="var(--font-jetbrains), monospace"
                fontSize="9.5"
                fontWeight="800"
              >
                {shortSign}
              </text>
            </g>
          );
        })}

        {/* Crash Beacon */}
        {selectedIncident &&
          (() => {
            const [ix, iy] = project(selectedIncident.lng, selectedIncident.lat);
            return (
              <g transform={`translate(${ix}, ${iy})`}>
                <circle
                  r="17"
                  fill="rgba(201,100,82,0.32)"
                  className="animate-beacon"
                />
                <circle
                  r="8"
                  fill="#C96452"
                  stroke="#F2F0EA"
                  strokeWidth="2"
                />
                <text
                  y="-16"
                  textAnchor="middle"
                  fill="#9E3F2E"
                  fontFamily="var(--font-jetbrains), monospace"
                  fontSize="10"
                  fontWeight="800"
                >
                  {selectedIncident.severity} CRASH
                </text>
              </g>
            );
          })()}
      </svg>

      {/* Interactive Hospital Popup Card */}
      {inspectedHospital && (
        <div className="absolute top-12 left-3 z-20 w-64 rounded-2xl border border-[#1B2321]/16 bg-[#F2F0EA] p-3.5 text-xs text-[#1B2321] shadow-xl">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="font-bold">{inspectedHospital.name}</div>
              <div className="text-[11px] text-[#4A5854]">
                {inspectedHospital.facility_type} ·{" "}
                {inspectedHospital.corridor_zone}
              </div>
            </div>
            <button
              type="button"
              aria-label="Close hospital details"
              onClick={() => setInspectedHospitalId(null)}
              className="rounded-full p-1 text-[#4A5854] hover:bg-[#1B2321]/10 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" weight="light" />
            </button>
          </div>
          <div className="mt-2.5 flex flex-wrap gap-1.5 font-mono text-[10px]">
            <span
              className="rounded-full px-2 py-0.5 bg-[#C9D1CE]/55 font-bold"
              style={{
                color: inspectedHospital.has_ct ? "#447A68" : "#C96452",
              }}
            >
              CT:{inspectedHospital.has_ct ? "OK" : "NO"}
            </span>
            <span
              className="rounded-full px-2 py-0.5 bg-[#C9D1CE]/55 font-bold"
              style={{
                color: inspectedHospital.has_blood_bank ? "#447A68" : "#C96452",
              }}
            >
              BLOOD:{inspectedHospital.has_blood_bank ? "OK" : "NO"}
            </span>
            <span
              className="rounded-full px-2 py-0.5 bg-[#C9D1CE]/55 font-bold"
              style={{
                color: inspectedHospital.has_neuro ? "#447A68" : "#B8843E",
              }}
            >
              NEURO:{inspectedHospital.has_neuro ? "OK" : "NO"}
            </span>
            <span
              className="rounded-full px-2 py-0.5 bg-[#C9D1CE]/55 font-bold"
              style={{
                color:
                  inspectedHospital.icu_beds_free > 0 ? "#447A68" : "#C96452",
              }}
            >
              ICU:{inspectedHospital.icu_beds_free}
            </span>
          </div>
        </div>
      )}

      {/* Consistent Mineral Legend */}
      <div className="pointer-events-none absolute bottom-3 left-3 flex flex-wrap items-center gap-2.5 rounded-full border border-[#1B2321]/14 bg-[#F2F0EA]/96 px-3.5 py-1.5 text-[11px] font-medium text-[#1B2321] shadow-sm">
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#C96452]" /> Crash Beacon
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-[#447A68]" /> Trauma-Ready
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-[#B8843E]" /> Trap PHC
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-0.5 w-4 bg-[#447A68]" /> Recommended
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-0.5 w-4 border-t-2 border-dashed border-[#B8843E]" />{" "}
          Nearest (Trap)
        </span>
      </div>
    </div>
  );
}
