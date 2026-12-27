import type { Server as HttpServer } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import { adminAuth } from '../lib/firebase-admin.ts';
import { syncFirebaseUser } from '../db/queries.ts';
import type { ActivePresenceUser, AppUser, RealtimeEvent } from '../shared/types.ts';

interface AuthenticatedClient {
  ws: WebSocket;
  user: AppUser | null;
  isAlive: boolean;
}

class RealtimeHub {
  private wss: WebSocketServer | null = null;
  private clients = new Set<AuthenticatedClient>();
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;

  attach(server: HttpServer) {
    this.wss = new WebSocketServer({ server, path: '/ws' });

    this.wss.on('connection', (ws) => {
      const client: AuthenticatedClient = { ws, user: null, isAlive: true };
      this.clients.add(client);

      ws.on('pong', () => {
        client.isAlive = true;
      });

      ws.on('message', async (raw) => {
        try {
          const text = raw.toString('utf8');
          const msg = JSON.parse(text) as { type?: string; token?: string };
          if (msg.type === 'auth' && typeof msg.token === 'string' && msg.token.trim()) {
            const decoded = await adminAuth.verifyIdToken(msg.token.trim());
            if (!decoded.email) {
              ws.close(4001, 'Missing email');
              return;
            }
            const user = await syncFirebaseUser({
              uid: decoded.uid,
              email: decoded.email,
              displayName: decoded.name ?? null,
              avatarUrl: decoded.picture ?? null,
            });
            if (!user.isActive) {
              ws.close(4003, 'Inactive user');
              return;
            }
            client.user = user;
            ws.send(
              JSON.stringify({
                type: 'auth:ok',
                activeUsers: this.getActiveUsers(),
                timestamp: new Date().toISOString(),
              })
            );
            this.broadcastPresence();
          } else if (msg.type === 'ping') {
            ws.send(JSON.stringify({ type: 'pong' }));
          }
        } catch (err) {
          console.error('WebSocket auth/message error:', err);
          ws.close(4001, 'Unauthorized');
        }
      });

      ws.on('close', () => {
        this.clients.delete(client);
        if (client.user) this.broadcastPresence();
      });

      ws.on('error', () => {
        this.clients.delete(client);
      });
    });

    this.heartbeatTimer = setInterval(() => {
      for (const client of this.clients) {
        if (!client.isAlive) {
          client.ws.terminate();
          this.clients.delete(client);
          continue;
        }
        client.isAlive = false;
        client.ws.ping();
      }
    }, 30000);
  }

  getActiveUsers(): ActivePresenceUser[] {
    const byId = new Map<number, ActivePresenceUser>();
    for (const c of this.clients) {
      if (c.user && c.ws.readyState === WebSocket.OPEN) {
        byId.set(c.user.id, {
          id: c.user.id,
          displayName: c.user.displayName,
          role: c.user.role,
          avatarUrl: c.user.avatarUrl,
        });
      }
    }
    return Array.from(byId.values());
  }

  broadcast(event: RealtimeEvent) {
    const payload = JSON.stringify(event);
    for (const c of this.clients) {
      if (c.user && c.ws.readyState === WebSocket.OPEN) {
        c.ws.send(payload);
      }
    }
  }

  broadcastToAdmins(event: RealtimeEvent) {
    const payload = JSON.stringify(event);
    for (const c of this.clients) {
      if (c.user && c.user.role === 'admin' && c.ws.readyState === WebSocket.OPEN) {
        c.ws.send(payload);
      }
    }
  }

  broadcastPresence() {
    this.broadcast({
      type: 'presence:update',
      activeUsers: this.getActiveUsers(),
      timestamp: new Date().toISOString(),
    });
  }

  close() {
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    this.wss?.close();
  }
}

export const realtimeHub = new RealtimeHub();
