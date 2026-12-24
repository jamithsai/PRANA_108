"use client";

import { useEffect, useRef, useState } from "react";
import { getMyTrackingToken } from "./tracking";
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
  onEvent: (envelope: WSEventEnvelope<Record<string, unknown>>) => void,
  enabled = true
) {
  const [status, setStatus] = useState<WSStatus>(
    enabled ? "connecting" : "disconnected"
  );
  const [lastEventAt, setLastEventAt] = useState<string | null>(null);
  const handlerRef = useRef(onEvent);

  useEffect(() => {
    handlerRef.current = onEvent;
  }, [onEvent]);

  useEffect(() => {
    if (!enabled) {
      return;
    }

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
        if (!active || !socket) return;
        attempt = 0;
        // Authenticate via in-band first frame (never place JWT in URL query strings)
        try {
          const authToken = window.localStorage.getItem("prana108_auth_token");
          if (authToken) {
            socket.send(JSON.stringify({ type: "auth", token: authToken }));
          } else {
            const trackToken = getMyTrackingToken();
            if (trackToken) {
              socket.send(
                JSON.stringify({ type: "track", tracking_token: trackToken })
              );
            }
          }
        } catch {
          // ignore storage errors
        }
        setStatus("connected");
      };

      socket.onmessage = (msg) => {
        if (!active) return;
        try {
          const parsed = JSON.parse(msg.data) as WSEventEnvelope<
            Record<string, unknown>
          >;
          const eventName = parsed?.event ? String(parsed.event) : "";
          if (
            eventName &&
            eventName !== "auth.ok" &&
            eventName !== "track.ok" &&
            eventName !== "auth.error"
          ) {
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
  }, [enabled]);

  return {
    status: enabled ? status : "disconnected",
    lastEventAt,
  };
}
