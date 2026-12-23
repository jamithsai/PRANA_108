import React from "react";
import Svg, { Circle, Line, Path, Polyline, Rect } from "react-native-svg";

interface IconProps {
  size?: number;
  color?: string;
}

export function ShieldIcon({ size = 20, color = "#1B2321" }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12 2L4 5.5V11.5C4 16.8 7.4 21.5 12 23C16.6 21.5 20 16.8 20 11.5V5.5L12 2Z"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M9 12L11 14L15 10"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function ActivityIcon({ size = 20, color = "#1B2321" }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Polyline
        points="22 12 18 12 15 21 9 3 6 12 2 12"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function HeartPulseIcon({ size = 20, color = "#1B2321" }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M19 14C20.5 12.5 22 10.8 22 8.5C22 5.4 19.6 3 16.5 3C14.7 3 13 3.9 12 5.2C11 3.9 9.3 3 7.5 3C4.4 3 2 5.4 2 8.5C2 10.8 3.5 12.5 5 14L12 21L19 14Z"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Polyline
        points="7 11 9.5 11 11 8.5 13 13.5 14.5 11 17 11"
        stroke={color}
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function WifiOffIcon({ size = 20, color = "#1B2321" }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Line
        x1="2"
        y1="2"
        x2="22"
        y2="22"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
      />
      <Path
        d="M8.5 16.5C10.4 14.6 13.6 14.6 15.5 16.5"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
      />
      <Path
        d="M5 13C7.2 10.8 10.1 9.8 13 10"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
      />
      <Path
        d="M2 9.5C5.2 6.6 9.2 5.4 13.2 5.8"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
      />
      <Circle cx="12" cy="19.5" r="1.2" fill={color} />
    </Svg>
  );
}

export function AmbulanceIcon({ size = 20, color = "#1B2321" }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect
        x="2"
        y="6"
        width="13"
        height="10"
        rx="2"
        stroke={color}
        strokeWidth={2}
      />
      <Path
        d="M15 9H19L22 12V16H15V9Z"
        stroke={color}
        strokeWidth={2}
        strokeLinejoin="round"
      />
      <Circle cx="6.5" cy="17.5" r="2" stroke={color} strokeWidth={2} />
      <Circle cx="18" cy="17.5" r="2" stroke={color} strokeWidth={2} />
      <Line x1="8.5" y1="9" x2="8.5" y2="13" stroke={color} strokeWidth={2} />
      <Line x1="6.5" y1="11" x2="10.5" y2="11" stroke={color} strokeWidth={2} />
    </Svg>
  );
}

export function VolumeIcon({ size = 20, color = "#1B2321" }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M11 5L6 9H2V15H6L11 19V5Z"
        stroke={color}
        strokeWidth={2}
        strokeLinejoin="round"
      />
      <Path
        d="M15.5 8.5C16.8 9.8 16.8 14.2 15.5 15.5"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
      />
      <Path
        d="M18.5 5.5C21.2 8.2 21.2 15.8 18.5 18.5"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
      />
    </Svg>
  );
}

export function AlertIcon({ size = 20, color = "#1B2321" }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12 3L2 20H22L12 3Z"
        stroke={color}
        strokeWidth={2}
        strokeLinejoin="round"
      />
      <Line x1="12" y1="9" x2="12" y2="14" stroke={color} strokeWidth={2} strokeLinecap="round" />
      <Circle cx="12" cy="17" r="1" fill={color} />
    </Svg>
  );
}

export function MapPinIcon({ size = 18, color = "#1B2321" }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12 21C12 21 19 14.6 19 9.5C19 5.6 15.9 2.5 12 2.5C8.1 2.5 5 5.6 5 9.5C5 14.6 12 21 12 21Z"
        stroke={color}
        strokeWidth={2}
      />
      <Circle cx="12" cy="9.5" r="2.5" stroke={color} strokeWidth={2} />
    </Svg>
  );
}

export function TimerIcon({ size = 20, color = "#1B2321" }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx="12" cy="13" r="8" stroke={color} strokeWidth={2} />
      <Line x1="12" y1="9" x2="12" y2="13" stroke={color} strokeWidth={2} strokeLinecap="round" />
      <Line x1="12" y1="13" x2="15" y2="14.5" stroke={color} strokeWidth={2} strokeLinecap="round" />
      <Line x1="9" y1="2" x2="15" y2="2" stroke={color} strokeWidth={2} strokeLinecap="round" />
    </Svg>
  );
}

export function ZapIcon({ size = 20, color = "#1B2321" }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M13 2L4 14H11L10 22L20 10H13L13 2Z"
        stroke={color}
        strokeWidth={2}
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function LockIcon({ size = 20, color = "#1B2321" }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect x="5" y="11" width="14" height="10" rx="2" stroke={color} strokeWidth={2} />
      <Path d="M8 11V7a4 4 0 0 1 8 0v4" stroke={color} strokeWidth={2} strokeLinecap="round" />
    </Svg>
  );
}

export function HospitalIcon({ size = 20, color = "#1B2321" }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect x="4" y="4" width="16" height="17" rx="2" stroke={color} strokeWidth={2} />
      <Line x1="12" y1="8" x2="12" y2="14" stroke={color} strokeWidth={2} strokeLinecap="round" />
      <Line x1="9" y1="11" x2="15" y2="11" stroke={color} strokeWidth={2} strokeLinecap="round" />
      <Line x1="9" y1="21" x2="9" y2="17" stroke={color} strokeWidth={2} />
      <Line x1="15" y1="21" x2="15" y2="17" stroke={color} strokeWidth={2} />
    </Svg>
  );
}

export function CheckCircleIcon({ size = 20, color = "#447A68" }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx="12" cy="12" r="9" stroke={color} strokeWidth={2} />
      <Path d="M8.5 12.2L10.8 14.5L15.8 9.5" stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function QrIcon({ size = 20, color = "#1B2321" }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect x="3" y="3" width="7" height="7" rx="1" stroke={color} strokeWidth={2} />
      <Rect x="14" y="3" width="7" height="7" rx="1" stroke={color} strokeWidth={2} />
      <Rect x="3" y="14" width="7" height="7" rx="1" stroke={color} strokeWidth={2} />
      <Rect x="14" y="14" width="3" height="3" fill={color} />
      <Rect x="18" y="18" width="3" height="3" fill={color} />
      <Rect x="18" y="14" width="3" height="2" fill={color} />
    </Svg>
  );
}

export function LogOutIcon({ size = 18, color = "#1B2321" }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" stroke={color} strokeWidth={2} strokeLinecap="round" />
      <Polyline points="16 17 21 12 16 7" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      <Line x1="21" y1="12" x2="9" y2="12" stroke={color} strokeWidth={2} strokeLinecap="round" />
    </Svg>
  );
}

export function UserIcon({ size = 20, color = "#1B2321" }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx="12" cy="8" r="4" stroke={color} strokeWidth={2} />
      <Path d="M4 20c0-3.5 3.6-6 8-6s8 2.5 8 6" stroke={color} strokeWidth={2} strokeLinecap="round" />
    </Svg>
  );
}
