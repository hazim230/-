import { useEffect, useRef, useState } from 'react';
import { getIdTokenOrNull } from '../lib/firebase.ts';
import type { ActivePresenceUser, RealtimeEvent } from '../shared/types.ts';

export function useRealtime(params: {
  enabled: boolean;
  onEvent: (event: RealtimeEvent) => void;
}) {
  const { enabled, onEvent } = params;
  const [connected, setConnected] = useState(false);
  const [activeUsers, setActiveUsers] = useState<ActivePresenceUser[]>([]);
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;

  useEffect(() => {
    if (!enabled) {
      setConnected(false);
      setActiveUsers([]);
      return;
    }

    let disposed = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let pingTimer: ReturnType<typeof setInterval> | null = null;
    let attempt = 0;

    const connect = async () => {
      if (disposed) return;
      const token = await getIdTokenOrNull();
      if (!token || disposed) return;

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${protocol}//${window.location.host}/ws`;

      try {
        ws = new WebSocket(url);
      } catch {
        scheduleReconnect();
        return;
      }

      ws.onopen = () => {
        if (disposed || !ws) return;
        attempt = 0;
        ws.send(JSON.stringify({ type: 'auth', token }));
        if (pingTimer) clearInterval(pingTimer);
        pingTimer = setInterval(() => {
          if (ws && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping' }));
          }
        }, 25000);
      };

      ws.onmessage = (evt) => {
        if (disposed) return;
        try {
          const data = JSON.parse(String(evt.data)) as
            | RealtimeEvent
            | { type: 'auth:ok'; activeUsers?: ActivePresenceUser[]; timestamp: string }
            | { type: 'pong' };
          if (data.type === 'auth:ok') {
            setConnected(true);
            if (Array.isArray(data.activeUsers)) setActiveUsers(data.activeUsers);
            return;
          }
          if (data.type === 'pong') return;
          if (data.type === 'presence:update' && Array.isArray(data.activeUsers)) {
            setActiveUsers(data.activeUsers);
            return;
          }
          onEventRef.current(data);
        } catch {
          // ignore malformed messages
        }
      };

      ws.onclose = () => {
        setConnected((prev) => (prev ? false : prev));
        if (pingTimer) clearInterval(pingTimer);
        if (!disposed) scheduleReconnect();
      };

      ws.onerror = () => {
        ws?.close();
      };
    };

    const scheduleReconnect = () => {
      if (disposed) return;
      const delay = Math.min(1000 * Math.pow(1.5, attempt), 12000);
      attempt += 1;
      reconnectTimer = setTimeout(connect, delay);
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (pingTimer) clearInterval(pingTimer);
      ws?.close();
    };
  }, [enabled]);

  return { connected, activeUsers };
}
