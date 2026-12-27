import type { Response } from 'express';

interface SseClient {
  slug: string;
  res: Response;
  heartbeat: ReturnType<typeof setInterval>;
}

/**
 * Lightweight, isolated Server-Sent Events hub for public catalog pages.
 * Never exposes internal employee names, cost prices, logs, or auth WebSocket details.
 * Sends only a minimal ping `{ type: 'catalog:updated' }` coalesced per 1.2s burst.
 */
class PublicCatalogEventsHub {
  private clients = new Set<SseClient>();
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingSlugs: Set<string> | 'ALL' = new Set();

  subscribe(slug: string, res: Response) {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();
    res.write(`data: ${JSON.stringify({ type: 'connected', ts: Date.now() })}\n\n`);

    const heartbeat = setInterval(() => {
      try {
        res.write(': keepalive\n\n');
      } catch {
        this.remove(client);
      }
    }, 25000);

    const client: SseClient = { slug, res, heartbeat };
    this.clients.add(client);

    res.on('close', () => {
      this.remove(client);
    });
  }

  private remove(client: SseClient) {
    clearInterval(client.heartbeat);
    this.clients.delete(client);
  }

  notifyChange(targetSlug?: string) {
    if (this.clients.size === 0) return;
    if (!targetSlug) {
      this.pendingSlugs = 'ALL';
    } else if (this.pendingSlugs !== 'ALL') {
      this.pendingSlugs.add(targetSlug);
    }

    if (this.flushTimer) return;
    this.flushTimer = setTimeout(() => {
      this.flushTimer = null;
      const scope = this.pendingSlugs;
      this.pendingSlugs = new Set();
      const payload = `data: ${JSON.stringify({ type: 'catalog:updated', ts: Date.now() })}\n\n`;
      for (const client of this.clients) {
        if (scope === 'ALL' || scope.has(client.slug)) {
          try {
            client.res.write(payload);
          } catch {
            this.remove(client);
          }
        }
      }
    }, 1200);
  }
}

export const publicCatalogEvents = new PublicCatalogEventsHub();
