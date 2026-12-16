"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import { useReducedMotion } from "framer-motion";

interface Tilt3DCardProps {
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
  maxTilt?: number;
  sheenOpacity?: number;
}

export function Tilt3DCard({
  children,
  className = "",
  style,
  maxTilt = 6,
  sheenOpacity = 0.24,
}: Tilt3DCardProps) {
  const prefersReduced = useReducedMotion();
  const cardRef = useRef<HTMLDivElement | null>(null);
  const sheenRef = useRef<HTMLDivElement | null>(null);
  const rxRef = useRef<gsap.QuickToFunc | null>(null);
  const ryRef = useRef<gsap.QuickToFunc | null>(null);

  useEffect(() => {
    if (prefersReduced || !cardRef.current) return;
    const ctx = gsap.context(() => {
      rxRef.current = gsap.quickTo(cardRef.current, "rotateX", {
        duration: 0.4,
        ease: "power3.out",
      });
      ryRef.current = gsap.quickTo(cardRef.current, "rotateY", {
        duration: 0.4,
        ease: "power3.out",
      });
    }, cardRef);
    return () => ctx.revert();
  }, [prefersReduced]);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (prefersReduced || !cardRef.current || !rxRef.current || !ryRef.current) {
      return;
    }
    const rect = cardRef.current.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    rxRef.current(-ny * maxTilt * 2);
    ryRef.current(nx * maxTilt * 2);
    if (sheenRef.current) {
      sheenRef.current.style.setProperty("--mx", `${(nx + 0.5) * 100}%`);
      sheenRef.current.style.setProperty("--my", `${(ny + 0.5) * 100}%`);
      sheenRef.current.style.opacity = String(sheenOpacity);
    }
  };

  const handlePointerLeave = () => {
    if (!prefersReduced && rxRef.current && ryRef.current) {
      rxRef.current(0);
      ryRef.current(0);
    }
    if (sheenRef.current) {
      sheenRef.current.style.opacity = "0";
    }
  };

  return (
    <div style={{ perspective: "1200px" }} className="h-full">
      <div
        ref={cardRef}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        style={{
          transformStyle: "preserve-3d",
          ...style,
        }}
        className={`relative h-full overflow-hidden ${className}`}
      >
        {!prefersReduced && (
          <div
            ref={sheenRef}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 transition-opacity duration-200"
            style={{
              opacity: 0,
              background:
                "radial-gradient(340px circle at var(--mx, 50%) var(--my, 50%), rgba(255,255,255,0.42), transparent 65%)",
            }}
          />
        )}
        <div className="relative z-10 h-full">{children}</div>
      </div>
    </div>
  );
}
