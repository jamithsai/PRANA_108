"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useReducedMotion } from "framer-motion";
import {
  Ambulance,
  ArrowsOutSimple,
  Crosshair,
  Hospital,
  Minus,
  NavigationArrow,
  Plus,
  Target,
  X,
} from "@phosphor-icons/react";
import "leaflet/dist/leaflet.css";
import type { LayerGroup, Map as LeafletMap, TileLayer } from "leaflet";
import { formatNH16Stretch } from "@/lib/format";
import type {
  AmbulanceOut,
  GreenCorridorPlanOut,
  HospitalOut,
  IncidentOut,
} from "@/lib/types";

interface CorridorMapProps {
  hospitals: HospitalOut[];
  ambulances: AmbulanceOut[];
  selectedIncident: IncidentOut | null;
  onSelectHospital?: (h: HospitalOut) => void;
  activeAmbulance?: AmbulanceOut | null;
  onAdvanceAmbulance?: () => void;
  busy?: string | null;
  greenCorridor?: GreenCorridorPlanOut | null;
}

const DEFAULT_CENTER: [number, number] = [20.295, 85.795];
const CORRIDOR_BOUNDS_OD: [[number, number], [number, number]] = [
  [20.14, 85.56],
  [20.49, 85.94],
];
const CORRIDOR_BOUNDS_HYD: [[number, number], [number, number]] = [
  [17.24, 78.24],
  [17.56, 78.70],
];

function escapeHtml(raw: string): string {
  return String(raw)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function createPopupCard(title: string, lines: string[], badge?: string) {
  const wrap = document.createElement("div");
  wrap.style.fontFamily = "var(--font-outfit), system-ui, sans-serif";
  wrap.style.fontSize = "12px";
  wrap.style.lineHeight = "1.4";
  wrap.style.color = "#1B2321";

  const head = document.createElement("div");
  head.style.fontWeight = "800";
  head.style.marginBottom = "3px";
  head.textContent = title;
  wrap.appendChild(head);

  if (badge) {
    const tag = document.createElement("div");
    tag.style.fontFamily = "var(--font-jetbrains), monospace";
    tag.style.fontSize = "10px";
    tag.style.fontWeight = "700";
    tag.style.color = "#2F6150";
    tag.style.marginBottom = "4px";
    tag.textContent = badge;
    wrap.appendChild(tag);
  }

  lines.forEach((line) => {
    const row = document.createElement("div");
    row.style.fontSize = "11px";
    row.style.color = "#4A5854";
    row.textContent = line;
    wrap.appendChild(row);
  });

  return wrap;
}

function isMapAlive(map: LeafletMap | null): map is LeafletMap {
  if (!map) return false;
  try {
    const container = map.getContainer();
    return Boolean(container && container.isConnected);
  } catch {
    return false;
  }
}

interface LeafletStageProps {
  hospitals: HospitalOut[];
  ambulances: AmbulanceOut[];
  selectedIncident: IncidentOut | null;
  onSelectHospital?: (h: HospitalOut) => void;
  focusTarget?: { lat: number; lng: number; seq: number } | null;
  onRequestEnlarge?: () => void;
  isModal?: boolean;
  greenCorridor?: GreenCorridorPlanOut | null;
}

function LeafletStage({
  hospitals,
  ambulances,
  selectedIncident,
  onSelectHospital,
  focusTarget,
  onRequestEnlarge,
  isModal = false,
  greenCorridor = null,
}: LeafletStageProps) {
  const prefersReduced = useReducedMotion();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const leafletRef = useRef<typeof import("leaflet") | null>(null);
  const overlayLayerRef = useRef<LayerGroup | null>(null);
  const onSelectHospitalRef = useRef(onSelectHospital);
  const [tileSource, setTileSource] = useState<"OSM" | "OSM-HOT">("OSM");
  const [mapReady, setMapReady] = useState(false);
  const corridorShort =
    hospitals[0]?.corridor === "hyderabad-nh65" ? "NH-65 / ORR" : "NH-16";

  useEffect(() => {
    onSelectHospitalRef.current = onSelectHospital;
  }, [onSelectHospital]);

  const computeFitBounds = useCallback(
    (L: typeof import("leaflet")) => {
      const pts: [number, number][] = [];
      if (selectedIncident) {
        pts.push([selectedIncident.lat, selectedIncident.lng]);
        selectedIncident.recommended_route_geojson?.coordinates.forEach((c) => {
          pts.push([c[1], c[0]]);
        });
        selectedIncident.nearest_route_geojson?.coordinates.forEach((c) => {
          pts.push([c[1], c[0]]);
        });
      }
      if (pts.length < 2) {
        hospitals.forEach((h) => pts.push([h.lat, h.lng]));
        ambulances.forEach((a) => pts.push([a.lat, a.lng]));
      }
      if (pts.length >= 2) {
        return L.latLngBounds(pts);
      }
      return L.latLngBounds(
        hospitals[0]?.corridor === "hyderabad-nh65"
          ? CORRIDOR_BOUNDS_HYD
          : CORRIDOR_BOUNDS_OD
      );
    },
    [ambulances, hospitals, selectedIncident]
  );

  useEffect(() => {
    let cancelled = false;
    let observer: ResizeObserver | null = null;
    let mapInstance: LeafletMap | null = null;
    let initTimer: ReturnType<typeof setTimeout> | null = null;

    const mountMap = async () => {
      const el = containerRef.current;
      if (!el || !el.isConnected) return;

      const leafletMod = await import("leaflet");
      const L = leafletMod.default ?? leafletMod;
      if (cancelled || !containerRef.current || !containerRef.current.isConnected) {
        return;
      }

      // Clear any stale _leaflet_id / DOM residue from React StrictMode double-mount or Fast Refresh
      const targetEl = containerRef.current as HTMLDivElement & {
        _leaflet_id?: number;
      };
      if (targetEl._leaflet_id) {
        delete targetEl._leaflet_id;
        targetEl.innerHTML = "";
      }

      leafletRef.current = L;
      mapInstance = L.map(targetEl, {
        center: DEFAULT_CENTER,
        zoom: isModal ? 12 : 11,
        zoomControl: false,
        scrollWheelZoom: true,
        dragging: true,
        doubleClickZoom: true,
        touchZoom: true,
        zoomAnimation: false,
        markerZoomAnimation: false,
        fadeAnimation: false,
      });

      const osmLayer: TileLayer = L.tileLayer(
        "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
        {
          maxZoom: 19,
          attribution: "&copy; OpenStreetMap contributors",
        }
      ).addTo(mapInstance);

      let tileErrors = 0;
      let switchedToHot = false;
      osmLayer.on("tileerror", () => {
        tileErrors += 1;
        if (
          tileErrors >= 3 &&
          !switchedToHot &&
          !cancelled &&
          isMapAlive(mapInstance)
        ) {
          switchedToHot = true;
          mapInstance.removeLayer(osmLayer);
          L.tileLayer("https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png", {
            subdomains: "abc",
            maxZoom: 19,
            attribution: "&copy; OpenStreetMap, HOT",
          }).addTo(mapInstance);
          if (!cancelled) setTileSource("OSM-HOT");
        }
      });

      const overlayGroup = L.layerGroup().addTo(mapInstance);
      mapRef.current = mapInstance;
      overlayLayerRef.current = overlayGroup;

      if (typeof ResizeObserver !== "undefined") {
        observer = new ResizeObserver(() => {
          if (cancelled || !isMapAlive(mapInstance)) return;
          mapInstance.invalidateSize({ animate: false });
        });
        observer.observe(targetEl);
      }

      initTimer = setTimeout(() => {
        if (cancelled || !isMapAlive(mapInstance)) return;
        mapInstance.invalidateSize({ animate: false });
      }, 60);

      if (!cancelled && isMapAlive(mapInstance)) {
        setMapReady(true);
      }
    };

    void mountMap();

    return () => {
      cancelled = true;
      if (initTimer !== null) {
        clearTimeout(initTimer);
        initTimer = null;
      }
      observer?.disconnect();
      observer = null;
      try {
        overlayLayerRef.current?.clearLayers();
        mapInstance?.stop();
        mapInstance?.remove();
      } catch {
        // ignore StrictMode / Fast Refresh unmount races
      }
      mapRef.current = null;
      overlayLayerRef.current = null;
      leafletRef.current = null;
      setMapReady(false);
    };
  }, [isModal]);

  useEffect(() => {
    const map = mapRef.current;
    const L = leafletRef.current;
    if (!mapReady || !isMapAlive(map) || !L || hospitals.length === 0) return;
    const bounds = computeFitBounds(L);
    map.fitBounds(bounds, { padding: [36, 36], maxZoom: 13, animate: false });
    // Re-fit smoothly whenever the active corridor's hospital set changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapReady, hospitals[0]?.corridor, hospitals[0]?.id]);

  useEffect(() => {
    const map = mapRef.current;
    const L = leafletRef.current;
    const group = overlayLayerRef.current;
    if (!mapReady || !isMapAlive(map) || !L || !group) return;

    group.clearLayers();

    // 1. Route polylines (flip GeoJSON [lng, lat] -> Leaflet [lat, lng])
    if (selectedIncident?.nearest_route_geojson?.coordinates?.length) {
      const trapCoords: [number, number][] =
        selectedIncident.nearest_route_geojson.coordinates.map((c) => [
          c[1],
          c[0],
        ]);
      L.polyline(trapCoords, {
        color: "#B8843E",
        weight: 3.5,
        dashArray: "7 6",
        opacity: 0.92,
      })
        .bindPopup(
          createPopupCard(
            selectedIncident.nearest_hospital_name || "Nearest Trap Clinic",
            [
              selectedIncident.referral_trap_reason ||
                "High secondary referral risk",
              selectedIncident.nearest_eta_minutes != null
                ? `Nearest ETA: ${selectedIncident.nearest_eta_minutes.toFixed(1)} min`
                : "Bypassed route",
            ],
            "REFERRAL TRAP ROUTE"
          )
        )
        .addTo(group);
    }

    if (selectedIncident?.recommended_route_geojson?.coordinates?.length) {
      const recCoords: [number, number][] =
        selectedIncident.recommended_route_geojson.coordinates.map((c) => [
          c[1],
          c[0],
        ]);
      L.polyline(recCoords, {
        color: greenCorridor?.wave_active ? "#D2F4E5" : "#F2F0EA",
        weight: greenCorridor?.wave_active ? 10 : 8,
        opacity: greenCorridor?.wave_active ? 0.96 : 0.92,
      }).addTo(group);
      L.polyline(recCoords, {
        color: greenCorridor?.wave_active ? "#159966" : "#447A68",
        weight: 4.5,
        opacity: 0.96,
      })
        .bindPopup(
          createPopupCard(
            selectedIncident.matched_hospital_name || "Trauma-Matched ER",
            [
              selectedIncident.recommended_eta_minutes != null
                ? `Direct ETA: ${selectedIncident.recommended_eta_minutes.toFixed(1)} min`
                : "Verified trauma-ready corridor",
              ...(greenCorridor?.wave_active
                ? [
                    `Green Wave ACTIVE · ${greenCorridor.green_locked_count} signal(s) locked`,
                  ]
                : []),
            ],
            greenCorridor?.wave_active
              ? "GREEN CORRIDOR ACTIVE"
              : "RECOMMENDED DIRECT ROUTE"
          )
        )
        .addTo(group);
    }

    // 1b. Predictive Green Corridor traffic signal markers (crew-only overlay)
    if (greenCorridor?.signals?.length) {
      greenCorridor.signals.forEach((sig) => {
        const isLocked = sig.state === "GREEN_LOCKED";
        const isQueued = sig.state === "HOLD_QUEUE";
        const isCleared = sig.state === "CLEARED";
        const dotColor = isLocked
          ? "#159966"
          : isQueued
            ? "#B8843E"
            : isCleared
              ? "#7E8E89"
              : "#3B6E82";
        const chipBg = isLocked
          ? "#102A20"
          : isQueued
            ? "#4A3211"
            : "#F2F0EA";
        const chipFg = isLocked || isQueued ? "#F2F0EA" : "#1B2321";
        const shortTag = isLocked
          ? `G${sig.order}`
          : isQueued
            ? `Q`
            : isCleared
              ? `✓`
              : `${sig.order}`;
        const ringShadow = isLocked
          ? "0 0 0 4px rgba(21,153,102,0.28), 0 3px 8px rgba(27,35,33,0.32)"
          : "0 3px 8px rgba(27,35,33,0.26)";

        const icon = L.divIcon({
          className: "",
          iconSize: [22, 22],
          iconAnchor: [11, 11],
          html: `<div title="${escapeHtml(sig.name)}" style="width:22px;height:22px;border-radius:999px;background:${chipBg};border:2px solid ${dotColor};color:${chipFg};font-family:var(--font-jetbrains),monospace;font-size:9px;font-weight:800;display:flex;align-items:center;justify-content:center;box-shadow:${ringShadow};cursor:pointer;">${escapeHtml(shortTag)}</div>`,
        });

        L.marker([sig.lat, sig.lng], { icon, zIndexOffset: 220 })
          .bindPopup(
            createPopupCard(
              `${sig.order}. ${sig.name}`,
              [
                `Zone: ${sig.zone} · ${sig.distance_from_ambulance_km.toFixed(1)} km ahead`,
                `ETA to junction: ${sig.eta_seconds}s · Window: ${sig.preemption_window}`,
                `Est. delay saved: ${sig.estimated_saved_sec}s (simulated)`,
              ],
              isLocked
                ? "GREEN WAVE LOCKED"
                : isQueued
                  ? "HOLD QUEUE (NEXT)"
                  : isCleared
                    ? "PASSED / CLEARED"
                    : "SIGNAL STANDBY"
            )
          )
          .addTo(group);
      });
    }

    // 2. Hospital custom L.divIcon pins
    hospitals.forEach((h) => {
      const isMatched = h.id === selectedIncident?.matched_hospital_id;
      const isTrap = h.id === selectedIncident?.nearest_hospital_id && !isMatched;
      const ready = h.has_ct && h.has_blood_bank && h.icu_beds_free > 0;
      const bg = isTrap
        ? "#B8843E"
        : ready || isMatched
          ? "#447A68"
          : "#8A7A68";
      const label = h.trauma_level === 0 ? "P" : `L${h.trauma_level}`;

      const icon = L.divIcon({
        className: "",
        iconSize: [28, 28],
        iconAnchor: [14, 14],
        html: `<div style="width:28px;height:28px;border-radius:9px;background:${bg};border:${
          isMatched ? "2.5px solid #1B2321" : "2px solid #F2F0EA"
        };display:flex;align-items:center;justify-content:center;color:#F2F0EA;font-family:var(--font-jetbrains),monospace;font-size:10px;font-weight:800;box-shadow:0 4px 12px rgba(27,35,33,0.32);cursor:pointer;">${label}</div>`,
      });

      const marker = L.marker([h.lat, h.lng], { icon })
        .bindPopup(
          createPopupCard(
            h.name,
            [
              `${h.facility_type} · ${h.corridor_zone}`,
              `CT: ${h.has_ct ? "OK" : "NO"} · Blood: ${h.has_blood_bank ? "OK" : "NO"} · Neuro: ${h.has_neuro ? "OK" : "NO"}`,
              `ICU Free: ${h.icu_beds_free} · OT: ${h.ot_ready ? "READY" : "OFF"}`,
            ],
            isMatched
              ? "ASSIGNED TRAUMA MATCH"
              : isTrap
                ? "BYPASSED REFERRAL TRAP"
                : undefined
          )
        )
        .addTo(group);

      marker.on("click", () => {
        onSelectHospitalRef.current?.(h);
      });
    });

    // 3. 108 Ambulance pills (sized to avoid clipping long callsigns)
    ambulances.forEach((a) => {
      const active = a.status !== "AVAILABLE";
      const icon = L.divIcon({
        className: "",
        iconSize: [112, 24],
        iconAnchor: [56, 12],
        html: `<div style="width:112px;display:flex;justify-content:center;"><span style="padding:3px 9px;border-radius:999px;background:${
          active ? "#3B6E82" : "#5F706B"
        };border:2px solid #F2F0EA;color:#F2F0EA;font-family:var(--font-jetbrains),monospace;font-size:10px;font-weight:800;white-space:nowrap;box-shadow:0 4px 12px rgba(27,35,33,0.34);cursor:pointer;">${escapeHtml(a.callsign)}</span></div>`,
      });

      L.marker([a.lat, a.lng], { icon, zIndexOffset: 250 })
        .bindPopup(
          createPopupCard(
            `${a.callsign} (${a.vehicle_type})`,
            [
              `Status: ${a.status} · Base: ${a.base_station}`,
              a.eta_minutes != null
                ? `ETA: ${a.eta_minutes.toFixed(1)} min · Route: ${a.progress_pct.toFixed(0)}%`
                : `Standby on ${corridorShort} sector`,
            ],
            active ? "ACTIVE 108 UNIT" : "STANDBY"
          )
        )
        .addTo(group);
    });

    // 4. Crash Beacon marker
    if (selectedIncident) {
      const icon = L.divIcon({
        className: "",
        iconSize: [34, 34],
        iconAnchor: [17, 17],
        html: `<div style="position:relative;width:34px;height:34px;display:flex;align-items:center;justify-content:center;cursor:pointer;"><span class="${
          prefersReduced ? "" : "animate-beacon "
        }" style="position:absolute;inset:0;border-radius:999px;background:rgba(201,100,82,0.42);"></span><span style="position:relative;width:16px;height:16px;border-radius:999px;background:#C96452;border:2.5px solid #F2F0EA;box-shadow:0 3px 10px rgba(27,35,33,0.35);"></span></div>`,
      });

      L.marker([selectedIncident.lat, selectedIncident.lng], {
        icon,
        zIndexOffset: 400,
      })
        .bindPopup(
          createPopupCard(
            `${selectedIncident.severity} · ${selectedIncident.id}`,
            [
              `Mechanism: ${selectedIncident.mechanism}`,
              `GPS: ${selectedIncident.lat.toFixed(4)}°N, ${selectedIncident.lng.toFixed(4)}°E`,
              `Crash Score: ${(selectedIncident.crash_probability * 100).toFixed(0)}% · AVPU: ${selectedIncident.avpu}`,
            ],
            selectedIncident.matched_hospital_name
              ? `Matched: ${selectedIncident.matched_hospital_name}`
              : undefined
          )
        )
        .addTo(group);
    }

    const incId = selectedIncident?.id ?? null;
    const incLat = selectedIncident?.lat ?? null;
    const incLng = selectedIncident?.lng ?? null;

    if (isMapAlive(map)) {
      const bounds = computeFitBounds(L);
      map.fitBounds(bounds, {
        padding: isModal ? [56, 56] : [48, 48],
        maxZoom: 14,
        animate: false,
      });
    }
    void incId;
    void incLat;
    void incLng;
  }, [
    ambulances,
    computeFitBounds,
    corridorShort,
    greenCorridor,
    hospitals,
    isModal,
    mapReady,
    prefersReduced,
    selectedIncident,
  ]);

  useEffect(() => {
    if (!focusTarget || !isMapAlive(mapRef.current)) return;
    mapRef.current.setView([focusTarget.lat, focusTarget.lng], 14, {
      animate: false,
    });
  }, [focusTarget]);

  const handleZoomIn = () => {
    if (!isMapAlive(mapRef.current)) return;
    mapRef.current.zoomIn(1, { animate: false });
  };

  const handleZoomOut = () => {
    if (!isMapAlive(mapRef.current)) return;
    mapRef.current.zoomOut(1, { animate: false });
  };

  const handleFitRoute = () => {
    const map = mapRef.current;
    const L = leafletRef.current;
    if (!isMapAlive(map) || !L) return;
    const bounds = computeFitBounds(L);
    map.fitBounds(bounds, {
      padding: isModal ? [56, 56] : [48, 48],
      maxZoom: 14,
      animate: false,
    });
  };

  const handleFocusCrash = () => {
    if (!selectedIncident || !isMapAlive(mapRef.current)) return;
    mapRef.current.setView([selectedIncident.lat, selectedIncident.lng], 14, {
      animate: false,
    });
  };

  return (
    <div
      onWheel={(e) => e.stopPropagation()}
      style={{ isolation: "isolate" }}
      className="relative h-full w-full min-h-[380px] overflow-hidden rounded-3xl border border-[#1B2321]/14 bg-[#DCE3DF] shadow-[0_22px_44px_-22px_rgba(27,35,33,0.28)]"
    >
      <div ref={containerRef} className="h-full w-full" />

      {/* Non-overlapping Top Stack: Controls Row + Selected Incident Banner */}
      <div className="pointer-events-none absolute top-3 inset-x-3 z-[800] flex flex-col gap-2 items-start">
        <div className="w-full flex flex-wrap items-center justify-between gap-2">
          <div className="rounded-full border border-[#1B2321]/16 bg-[#F2F0EA]/96 px-3 py-1 font-mono text-[10px] font-bold text-[#3B6E82] shadow-sm">
            {isModal
              ? `${corridorShort} STREET CORRIDOR · ${tileSource} LIVE · SCROLL TO ZOOM`
              : `${corridorShort} · ${tileSource} STREET MAP`}
          </div>

          <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
            <div className="flex items-center rounded-full border border-[#1B2321]/16 bg-[#F2F0EA]/96 p-0.5 shadow-sm">
              <button
                type="button"
                onClick={handleZoomIn}
                aria-label="Zoom in"
                title="Zoom in"
                className="flex h-7 w-7 items-center justify-center rounded-full text-[#1B2321] hover:bg-[#D5DDD9] cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" weight="bold" />
              </button>
              <button
                type="button"
                onClick={handleZoomOut}
                aria-label="Zoom out"
                title="Zoom out"
                className="flex h-7 w-7 items-center justify-center rounded-full text-[#1B2321] hover:bg-[#D5DDD9] cursor-pointer"
              >
                <Minus className="h-3.5 w-3.5" weight="bold" />
              </button>
            </div>

            <button
              type="button"
              onClick={handleFitRoute}
              className="inline-flex items-center gap-1 rounded-full border border-[#1B2321]/16 bg-[#F2F0EA]/96 hover:bg-[#D5DDD9] px-2.5 py-1.5 font-mono text-[10px] font-bold text-[#1B2321] shadow-sm cursor-pointer"
            >
              <Target className="h-3.5 w-3.5 text-[#447A68]" weight="bold" />
              <span>Fit Route</span>
            </button>

            <button
              type="button"
              onClick={handleFocusCrash}
              disabled={!selectedIncident}
              className="inline-flex items-center gap-1 rounded-full border border-[#1B2321]/16 bg-[#F2F0EA]/96 hover:bg-[#D5DDD9] px-2.5 py-1.5 font-mono text-[10px] font-bold text-[#1B2321] shadow-sm cursor-pointer disabled:opacity-45"
            >
              <Crosshair className="h-3.5 w-3.5 text-[#C96452]" weight="bold" />
              <span>Focus Crash</span>
            </button>

            {!isModal && onRequestEnlarge && (
              <button
                type="button"
                onClick={onRequestEnlarge}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#1B2321] hover:bg-[#2c3835] px-3 py-1.5 font-mono text-[10px] font-extrabold text-[#F2F0EA] shadow-md cursor-pointer transition-colors"
              >
                <ArrowsOutSimple className="h-3.5 w-3.5" weight="bold" />
                <span>Enlarge Map</span>
              </button>
            )}
          </div>
        </div>

        {/* Selected Incident Map Banner */}
        {selectedIncident && (
          <div className="max-w-full truncate rounded-full border border-[#C96452]/40 bg-[#F2F0EA]/96 px-3 py-1 font-mono text-[10px] font-bold text-[#1B2321] shadow-sm">
            <span className="text-[#C96452]">TRACKING:</span>{" "}
            {formatNH16Stretch(selectedIncident.lat, selectedIncident.lng)} (
            {selectedIncident.lat.toFixed(4)}, {selectedIncident.lng.toFixed(4)}) →{" "}
            <span className="text-[#2F6150]">
              {selectedIncident.matched_hospital_name || "Matching Hospital"}
            </span>
          </div>
        )}
      </div>

      {/* Mineral Legend */}
      <div className="pointer-events-none absolute bottom-3 left-3 z-[800] flex flex-wrap items-center gap-2.5 rounded-full border border-[#1B2321]/14 bg-[#F2F0EA]/96 px-3.5 py-1.5 text-[11px] font-medium text-[#1B2321] shadow-sm">
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#C96452]" /> Crash Location
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-[#447A68]" /> Ready Trauma Hospital
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-[#B8843E]" /> Skipped Clinic
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-0.5 w-4 bg-[#447A68]" /> Best Hospital Route
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-0.5 w-4 border-t-2 border-dashed border-[#B8843E]" />{" "}
          Skipped Clinic Route
        </span>
        {greenCorridor && (
          <span className="flex items-center gap-1.5 font-bold text-[#0F6E4A]">
            <span className="h-2.5 w-2.5 rounded-full bg-[#159966]" /> Green
            Wave Signals ({greenCorridor.green_locked_count} locked)
          </span>
        )}
      </div>
    </div>
  );
}

export function CorridorMap({
  hospitals,
  ambulances,
  selectedIncident,
  onSelectHospital,
  activeAmbulance,
  onAdvanceAmbulance,
  busy,
  greenCorridor = null,
}: CorridorMapProps) {
  const [enlarged, setEnlarged] = useState(false);
  const [modalFocus, setModalFocus] = useState<{
    lat: number;
    lng: number;
    seq: number;
  } | null>(null);

  useEffect(() => {
    if (!enlarged) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setEnlarged(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [enlarged]);

  const resolvedAmb =
    activeAmbulance ??
    ambulances.find(
      (a) => a.assigned_incident_id === selectedIncident?.id
    ) ??
    null;

  const modalCorridorLabel =
    hospitals[0]?.corridor === "hyderabad-nh65" ? "NH-65 / ORR" : "NH-16";

  const modalNode =
    enlarged && typeof document !== "undefined"
      ? createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Enlarged ${modalCorridorLabel} Golden-Hour Route Theater`}
            className="fixed inset-0 z-[9999] bg-[#1B2321]/60 p-3 sm:p-6 flex items-stretch justify-center"
            onClick={() => setEnlarged(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full h-full rounded-3xl border border-[#1B2321]/18 bg-[#F2F0EA] shadow-[0_32px_80px_-20px_rgba(27,35,33,0.45)] flex flex-col overflow-hidden"
            >
              {/* Modal Top Header */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1B2321]/12 px-5 py-3.5 bg-[#F2F0EA]">
                <div className="flex flex-wrap items-center gap-3">
                  <h2 className="text-base sm:text-lg font-extrabold text-[#1B2321]">
                    {modalCorridorLabel} Golden-Hour Route Theater
                  </h2>
                  {selectedIncident && (
                    <span className="rounded-full bg-[#C96452]/14 border border-[#C96452]/35 px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#A94938]">
                      {selectedIncident.severity} · {selectedIncident.id}
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setEnlarged(false)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#1B2321]/16 bg-[#D5DDD9] hover:bg-[#c5d0cb] px-3.5 py-1.5 font-mono text-xs font-bold text-[#1B2321] cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" weight="bold" />
                  <span>Close (Esc)</span>
                </button>
              </div>

              {/* Modal Body: ~75% Interactive Map + ~25% Live Route & Trauma Summary */}
              <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-4 p-4 bg-[#DCE3DF]/45">
                <div className="lg:col-span-9 min-h-[360px] h-full">
                  <LeafletStage
                    isModal
                    hospitals={hospitals}
                    ambulances={ambulances}
                    selectedIncident={selectedIncident}
                    onSelectHospital={onSelectHospital}
                    focusTarget={modalFocus}
                    greenCorridor={greenCorridor}
                  />
                </div>

                <aside className="lg:col-span-3 flex flex-col gap-3 overflow-y-auto pr-1">
                  {/* Trauma-Matched Recommended Route */}
                  <div className="rounded-2xl border-2 border-[#447A68]/65 bg-[#F2F0EA] p-3.5 space-y-1.5">
                    <div className="flex items-center justify-between font-mono text-[10px] font-bold text-[#2F6150]">
                      <span>TRAUMA-MATCHED PATH</span>
                      <span>
                        {selectedIncident?.recommended_eta_minutes != null
                          ? `${selectedIncident.recommended_eta_minutes.toFixed(1)} min`
                          : "—"}
                      </span>
                    </div>
                    <div className="text-sm font-extrabold text-[#1B2321]">
                      {selectedIncident?.matched_hospital_name ||
                        "Select an incident"}
                    </div>
                    <p className="text-[11px] text-[#4A5854]">
                      Verified Level-1/2 CT, Blood Bank, ICU &amp; OT ready.
                    </p>
                  </div>

                  {/* Bypassed Nearest Trap */}
                  <div className="rounded-2xl border-2 border-[#B8843E]/60 bg-[#F2F0EA] p-3.5 space-y-1.5">
                    <div className="flex items-center justify-between font-mono text-[10px] font-bold text-[#8A5D20]">
                      <span>NEAREST TRAP (BYPASSED)</span>
                      <span>
                        {selectedIncident?.nearest_eta_minutes != null
                          ? `${selectedIncident.nearest_eta_minutes.toFixed(1)} min`
                          : "—"}
                      </span>
                    </div>
                    <div className="text-sm font-extrabold text-[#1B2321]">
                      {selectedIncident?.nearest_hospital_name ||
                        "Peripheral PHC"}
                    </div>
                    <p className="text-[11px] text-[#4A5854]">
                      {selectedIncident?.referral_trap_reason ||
                        "Missing critical trauma resources — secondary transfer delay avoided."}
                    </p>
                  </div>

                  {/* Assigned 108 Unit */}
                  <div className="rounded-2xl border border-[#1B2321]/14 bg-[#F2F0EA] p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between font-mono text-[10px] font-bold text-[#3B6E82]">
                      <span className="inline-flex items-center gap-1">
                        <Ambulance className="h-3.5 w-3.5" weight="bold" />
                        <span>108 UNIT LIVE</span>
                      </span>
                      <span>{resolvedAmb?.callsign || "STANDBY"}</span>
                    </div>

                    {resolvedAmb ? (
                      <>
                        <div className="flex items-center justify-between font-mono text-xs font-bold text-[#1B2321] tabular-nums">
                          <span>{resolvedAmb.status}</span>
                          <span>
                            {resolvedAmb.eta_minutes != null
                              ? `${resolvedAmb.eta_minutes.toFixed(1)}m · `
                              : ""}
                            {resolvedAmb.progress_pct.toFixed(0)}%
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-[#D5DDD9]">
                          <div
                            className="h-full bg-[#3B6E82]"
                            style={{
                              width: `${Math.min(100, resolvedAmb.progress_pct)}%`,
                            }}
                          />
                        </div>
                        {onAdvanceAmbulance && (
                          <button
                            type="button"
                            onClick={onAdvanceAmbulance}
                            disabled={busy !== null}
                            className="w-full rounded-full border border-[#3B6E82]/45 bg-[#3B6E82]/14 hover:bg-[#3B6E82]/24 py-1.5 font-mono text-[11px] font-bold text-[#2B586B] inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            <NavigationArrow
                              className="h-3.5 w-3.5"
                              weight="bold"
                            />
                            <span>Move Ambulance Closer (+20%)</span>
                          </button>
                        )}
                      </>
                    ) : (
                      <p className="text-[11px] text-[#4A5854]">
                        Click any incident or hospital pin to inspect live unit
                        progression.
                      </p>
                    )}
                  </div>

                  {/* Quick Hospital Focus List */}
                  <div className="rounded-2xl border border-[#1B2321]/14 bg-[#F2F0EA] p-3.5 space-y-2 flex-1 min-h-0 flex flex-col">
                    <div className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase text-[#4A5854]">
                      <Hospital
                        className="h-3.5 w-3.5 text-[#447A68]"
                        weight="bold"
                      />
                      <span>{modalCorridorLabel} Facilities (Click to Center)</span>
                    </div>
                    <div className="space-y-1.5 overflow-y-auto pr-1">
                      {hospitals.map((h) => {
                        const isMatch =
                          h.id === selectedIncident?.matched_hospital_id;
                        return (
                          <button
                            key={h.id}
                            type="button"
                            onClick={() => {
                              setModalFocus((prev) => ({
                                lat: h.lat,
                                lng: h.lng,
                                seq: (prev?.seq ?? 0) + 1,
                              }));
                              onSelectHospital?.(h);
                            }}
                            className={`w-full text-left rounded-xl border px-2.5 py-2 text-[11px] transition-colors cursor-pointer ${
                              isMatch
                                ? "border-[#447A68] bg-[#447A68]/12"
                                : "border-[#1B2321]/10 bg-[#D5DDD9]/60 hover:bg-[#D5DDD9]"
                            }`}
                          >
                            <div className="font-bold text-[#1B2321] truncate">
                              {h.name}
                            </div>
                            <div className="font-mono text-[10px] text-[#4A5854]">
                              L{h.trauma_level || "PHC"} · ICU:{h.icu_beds_free}{" "}
                              · {h.has_ct ? "CT OK" : "No CT"}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </aside>
              </div>
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <>
      <LeafletStage
        hospitals={hospitals}
        ambulances={ambulances}
        selectedIncident={selectedIncident}
        onSelectHospital={onSelectHospital}
        onRequestEnlarge={() => setEnlarged(true)}
        greenCorridor={greenCorridor}
      />
      {modalNode}
    </>
  );
}
