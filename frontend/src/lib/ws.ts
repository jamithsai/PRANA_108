"use client";

import { useEffect, useRef, useState } from "react";
import type { WSEventEnvelope } from "./types";

export type WSStatus = "connecting" | "connected" | "disconnected";

function resolveWsUrl(): string {
  if (process.env.NEXT_PUBLIC_WS_URL) {
    return process.env.NEXT_PUBLIC_WS_URL;
  }
  const apiBase =
    process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000";
  return apiBase.replace(/^http/i, "ws").replace(/\/$/, "") + "/ws";
}

export function usePranaWebSocket(
  onEvent: (envelope: WSEventEnvelope<Record<string, unknown>>) => void
) {
  const [status, setStatus] = useState<WSStatus>("connecting");
  const [lastEventAt, setLastEventAt] = useState<string | null>(null);
  const handlerRef = useRef(onEvent);

  useEffect(() => {
    handlerRef.current = onEvent;
  }, [onEvent]);

  useEffect(() => {
    let active = true;
    let socket: WebSocket | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;

    const connect = () => {
      if (!active) return;
      if (typeof window === "undefined" || typeof WebSocket === "undefined") {
        setStatus("disconnected");
        return;
      }
      setStatus("connecting");

      try {
        socket = new WebSocket(resolveWsUrl());
      } catch {
        setStatus("disconnected");
        scheduleReconnect();
        return;
      }

      socket.onopen = () => {
        if (!active) return;
        attempt = 0;
        setStatus("connected");
      };

      socket.onmessage = (msg) => {
        if (!active) return;
        try {
          const parsed = JSON.parse(msg.data) as WSEventEnvelope<
            Record<string, unknown>
          >;
          if (parsed && parsed.event) {
            setLastEventAt(parsed.timestamp || new Date().toISOString());
            handlerRef.current(parsed);
          }
        } catch {
          // ignore keepalive/non-JSON frames
        }
      };

      socket.onerror = () => {
        if (!active) return;
        setStatus("disconnected");
      };

      socket.onclose = () => {
        if (!active) return;
        setStatus("disconnected");
        scheduleReconnect();
      };
    };

    const scheduleReconnect = () => {
      if (!active) return;
      const delay = Math.min(1000 * Math.pow(1.6, attempt), 8000);
      attempt += 1;
      retryTimer = setTimeout(connect, delay);
    };

    connect();

    return () => {
      active = false;
      if (retryTimer) clearTimeout(retryTimer);
      if (socket && socket.readyState <= WebSocket.OPEN) {
        socket.close();
      }
    };
  }, []);

  return { status, lastEventAt };
}
