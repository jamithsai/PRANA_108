"use client";

import { useEffect, useRef } from "react";
import QRCode from "qrcode";

interface QrCanvasProps {
  value: string;
  size?: number;
}

export function QrCanvas({ value, size = 160 }: QrCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!canvasRef.current || !value) return;
    QRCode.toCanvas(canvasRef.current, value, {
      width: size,
      margin: 2,
      color: {
        dark: "#090D12",
        light: "#FFFFFF",
      },
      errorCorrectionLevel: "M",
    }).catch(() => {
      // ignore transient render error
    });
  }, [value, size]);

  return (
    <canvas
      ref={canvasRef}
      width={size}
      height={size}
      className="rounded-lg border border-slate-300 bg-white"
      aria-label={`QR code for offline SOS packet ${value}`}
    />
  );
}
