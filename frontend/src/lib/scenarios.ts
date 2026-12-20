import type { IncidentMechanism, LanguageCode, TelemetryIngestRequest } from "./types";

export const NH16_CENTER: [number, number] = [85.79, 20.295];

interface HighwayStretchPreset {
  zone: string;
  lat: number;
  lng: number;
  speed_kmh: number;
  mechanism_hint: IncidentMechanism;
  peak_g: number;
  delta_v: number;
}

export const NH16_CRASH_PRESETS: HighwayStretchPreset[] = [
  {
    zone: "Pitapalli / Janla Stretch",
    lat: 20.2362,
    lng: 85.7248,
    speed_kmh: 72.0,
    mechanism_hint: "TWO_WHEELER_COLLISION",
    peak_g: 8.4,
    delta_v: 44.0,
  },
  {
    zone: "Khordha Bypass",
    lat: 20.1815,
    lng: 85.649,
    speed_kmh: 86.0,
    mechanism_hint: "HIGHWAY_HIGH_SPEED",
    peak_g: 9.2,
    delta_v: 52.0,
  },
  {
    zone: "Tamando / Khandagiri Junction",
    lat: 20.2518,
    lng: 85.7745,
    speed_kmh: 64.0,
    mechanism_hint: "PEDESTRIAN_STRIKE",
    peak_g: 7.5,
    delta_v: 36.0,
  },
  {
    zone: "Pahala / Phulnakhara Flyover",
    lat: 20.3385,
    lng: 85.8812,
    speed_kmh: 92.0,
    mechanism_hint: "ROLLOVER",
    peak_g: 9.8,
    delta_v: 58.0,
  },
  {
    zone: "Tangi Rural Corridor",
    lat: 20.155,
    lng: 85.598,
    speed_kmh: 78.0,
    mechanism_hint: "HIGHWAY_HIGH_SPEED",
    peak_g: 8.1,
    delta_v: 46.0,
  },
];

let crashScenarioCursor = 0;

export function buildHighwayCrashTelemetry(
  lang: LanguageCode = "en",
  presetIndex?: number
): TelemetryIngestRequest {
  const idx =
    presetIndex != null
      ? Math.abs(presetIndex) % NH16_CRASH_PRESETS.length
      : crashScenarioCursor++ % NH16_CRASH_PRESETS.length;
  const preset = NH16_CRASH_PRESETS[idx];

  return {
    lat: preset.lat,
    lng: preset.lng,
    speed_kmh: preset.speed_kmh,
    imu_features: {
      peak_g: preset.peak_g,
      jerk_max: 148.0,
      delta_v: preset.delta_v,
      post_impact_stillness: 0.91,
      pitch_roll_delta: 76.0,
      vertical_impulse_ratio: 0.27,
      duration_ms: 215.0,
    },
    audio_features: {
      rms_energy: 0.84,
      peak_db: -3.2,
      zero_crossing_rate: 0.36,
      spectral_centroid_hz: 3150.0,
      high_freq_burst_ratio: 0.59,
      low_freq_thud_ratio: 0.21,
      ambient_rain_noise: false,
    },
    device_mount_loose: false,
    network_dead_zone: false,
    mechanism_hint: preset.mechanism_hint,
    lang,
    auto_create_incident: true,
  };
}

export function buildDeepPotholeTelemetry(
  lang: LanguageCode = "en"
): TelemetryIngestRequest {
  // Sharp vertical Z-axis impulse + <80ms duration + low-frequency suspension thump -> rejected by multi-modal filter
  return {
    lat: 20.2752,
    lng: 85.7774,
    speed_kmh: 46.0,
    imu_features: {
      peak_g: 5.2,
      jerk_max: 112.0,
      delta_v: 4.5,
      post_impact_stillness: 0.08,
      pitch_roll_delta: 5.0,
      vertical_impulse_ratio: 0.89,
      duration_ms: 48.0,
    },
    audio_features: {
      rms_energy: 0.44,
      peak_db: -11.5,
      zero_crossing_rate: 0.09,
      spectral_centroid_hz: 240.0,
      high_freq_burst_ratio: 0.07,
      low_freq_thud_ratio: 0.82,
      ambient_rain_noise: false,
    },
    device_mount_loose: false,
    network_dead_zone: false,
    mechanism_hint: "TWO_WHEELER_COLLISION",
    lang,
    auto_create_incident: true,
  };
}

export function buildRuralDeadZoneTelemetry(
  lang: LanguageCode = "en"
): TelemetryIngestRequest {
  // NH-16 Khordha–Jatni bypass dead-zone stretch
  return {
    lat: 20.1755,
    lng: 85.6425,
    speed_kmh: 64.0,
    imu_features: {
      peak_g: 7.6,
      jerk_max: 132.0,
      delta_v: 38.0,
      post_impact_stillness: 0.88,
      pitch_roll_delta: 68.0,
      vertical_impulse_ratio: 0.31,
      duration_ms: 195.0,
    },
    audio_features: {
      rms_energy: 0.75,
      peak_db: -5.4,
      zero_crossing_rate: 0.31,
      spectral_centroid_hz: 2890.0,
      high_freq_burst_ratio: 0.51,
      low_freq_thud_ratio: 0.25,
      ambient_rain_noise: false,
    },
    device_mount_loose: false,
    network_dead_zone: true,
    mechanism_hint: "TWO_WHEELER_COLLISION",
    lang,
    auto_create_incident: true,
  };
}
