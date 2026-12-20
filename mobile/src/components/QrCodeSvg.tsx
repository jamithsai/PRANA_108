import React, { useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import QRCode from "qrcode";
import Svg, { Rect } from "react-native-svg";
import { COLORS } from "../theme/tokens";

interface QrCodeSvgProps {
  value: string;
  size?: number;
}

export function QrCodeSvg({ value, size = 184 }: QrCodeSvgProps) {
  const matrix = useMemo(() => {
    try {
      const qr = QRCode.create(value || "P108:", { errorCorrectionLevel: "M" });
      const count = qr.modules.size;
      const cells: { row: number; col: number }[] = [];
      for (let r = 0; r < count; r += 1) {
        for (let c = 0; c < count; c += 1) {
          if (qr.modules.get(r, c)) {
            cells.push({ row: r, col: c });
          }
        }
      }
      return { count, cells };
    } catch {
      return null;
    }
  }, [value]);

  if (!matrix) {
    return (
      <View style={[styles.fallback, { width: size, height: size }]}>
        <Text style={styles.fallbackText}>QR Unavailable</Text>
      </View>
    );
  }

  const quietModules = 2;
  const totalModules = matrix.count + quietModules * 2;
  const cellSize = size / totalModules;

  return (
    <View style={[styles.frame, { width: size + 16, height: size + 16 }]}>
      <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <Rect x={0} y={0} width={size} height={size} fill={COLORS.white} />
        {matrix.cells.map((cell) => (
          <Rect
            key={`${cell.row}-${cell.col}`}
            x={(cell.col + quietModules) * cellSize}
            y={(cell.row + quietModules) * cellSize}
            width={cellSize + 0.15}
            height={cellSize + 0.15}
            fill={COLORS.ink}
          />
        ))}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    backgroundColor: COLORS.white,
    padding: 8,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    alignItems: "center",
    justifyContent: "center",
  },
  fallback: {
    backgroundColor: COLORS.cardMuted,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  fallbackText: {
    color: COLORS.inkMuted,
    fontSize: 12,
    fontWeight: "600",
  },
});
