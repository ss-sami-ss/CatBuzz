import { createServer, type IncomingMessage } from "node:http";
import { WebSocket, WebSocketServer } from "ws";
import { Uuid } from "@/shared/contracts/common";

const heartbeatMs = 15_000;
type RoomKind = "groups" | "conversations";
type Authorize = (request: Request, id: string) => Promise<void>;
type MemberConnection = { request: Request; id: string; kind: RoomKind; authorize: Authorize; alive: boolean; checking: boolean; dirty: boolean };

export function createGroupRealtimeServer(origin: string, authorizeGroup: Authorize, authorizeConversation?: Authorize) {
  const clients = new Map<WebSocket, MemberConnection>();
  const server = createServer((_request, response) => response.writeHead(404).end());
  const websocket = new WebSocketServer({ noServer: true, maxPayload: 1024, perMessageDeflate: false });

  function parseUpgrade(incoming: IncomingMessage) {
    if (incoming.headers.origin !== origin) return null;
    const path = /^\/realtime\/(groups|conversations)\/([a-z0-9-]+)$/i.exec(incoming.url ?? "");
    const kind = path?.[1]?.toLowerCase() as RoomKind | undefined;
    const id = Uuid.safeParse(path?.[2]);
    const authorize = kind === "groups" ? authorizeGroup : authorizeConversation;
    if (!kind || !id.success || !authorize) return null;
    const cookie = incoming.headers.cookie;
    return {
      id: id.data.toLowerCase(), kind, authorize,
      request: new Request(origin, { headers: cookie ? { cookie } : {} }),
    };
  }

  server.on("upgrade", async (incoming, socket, head) => {
    socket.on("error", () => socket.destroy());
    const upgrade = parseUpgrade(incoming);
    if (!upgrade) {
      socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
      return;
    }
    const timeout = setTimeout(() => socket.destroy(), 5_000);
    try {
      await upgrade.authorize(upgrade.request, upgrade.id);
    } catch {
      socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
      return;
    } finally {
      clearTimeout(timeout);
    }
    if (socket.destroyed) return;
    websocket.handleUpgrade(incoming, socket, head, (client) => {
      const connection = { ...upgrade, alive: true, checking: false, dirty: false };
      clients.set(client, connection);
      client.on("pong", () => { connection.alive = true; });
      client.on("message", () => client.close(1008));
      client.on("error", () => client.terminate());
      client.on("close", () => clients.delete(client));
      void refresh(client, connection);
    });
  });

  async function refresh(client: WebSocket, connection: MemberConnection) {
    if (client.readyState !== WebSocket.OPEN) return;
    connection.dirty = true;
    if (connection.checking) return;
    connection.checking = true;
    try {
      while (connection.dirty) {
        connection.dirty = false;
        await connection.authorize(connection.request, connection.id);
      }
      if (client.readyState === WebSocket.OPEN) client.send("sync");
    } catch {
      client.close(1008);
    } finally {
      connection.checking = false;
    }
  }

  const heartbeat = setInterval(() => {
    for (const [client, connection] of clients) {
      if (!connection.alive) {
        client.terminate();
        continue;
      }
      if (client.readyState !== WebSocket.OPEN) continue;
      connection.alive = false;
      client.ping();
      void refresh(client, connection);
    }
  }, heartbeatMs);
  heartbeat.unref();
  server.on("close", () => clearInterval(heartbeat));

  return {
    server,
    notify(id: string, kind: RoomKind = "groups") {
      for (const [client, connection] of clients) {
        if (connection.kind === kind && connection.id === id) void refresh(client, connection);
      }
    },
    close() {
      for (const client of clients.keys()) client.terminate();
      websocket.close();
      return new Promise<void>((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
      });
    },
  };
}
