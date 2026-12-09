import { createHash } from "node:crypto";
import { createServer } from "node:http";

// ZIP containing release.txt with the contents "fixture".
export const sectorZip = Buffer.from(
  "504b030414000000000000002100ee40e50507000000070000000b00000072656c656173652e74787466697874757265" +
  "504b0102140314000000000000002100ee40e50507000000070000000b000000000000000000000080010000000072656c656173652e747874" +
  "504b0506000000000100010039000000300000000000",
  "hex",
);

export async function startR2Server() {
  const archives = new Map<string, Buffer>();
  const server = createServer(async (request, response) => {
    const url = new URL(request.url!, "http://127.0.0.1");
    const object = /^\/sectors\/navdata\/vatsys\/([\w.-]+)\.zip$/.exec(url.pathname);
    const version = object?.[1];
    const signed = request.headers.authorization?.startsWith("AWS4-HMAC-SHA256 Credential=test-access-key/");
    const presigned = request.method === "GET" && url.searchParams.has("X-Amz-Signature");
    if (!version) {
      response.writeHead(404).end();
    } else if (!presigned && (url.search || !signed ||
        !request.headers["x-amz-content-sha256"] || !request.headers["x-amz-date"] ||
        !request.headers["user-agent"]?.startsWith("vatprc-uniapi/"))) {
      response.writeHead(403).end();
    } else if (request.method === "PUT") {
      const chunks: Buffer[] = [];
      for await (const chunk of request) chunks.push(chunk);
      const archive = Buffer.concat(chunks);
      const hash = createHash("sha256").update(archive).digest("hex");
      if (request.headers["content-type"] !== "application/zip" || request.headers["x-amz-content-sha256"] !== hash) {
        response.writeHead(400).end();
      } else if (version === "2612.6" && archive.equals(sectorZip)) {
        response.writeHead(503).end();
      } else {
        archives.set(version, archive);
        response.writeHead(200).end();
      }
    } else if (request.method === "GET" && archives.has(version)) {
      const archive = archives.get(version)!;
      response.writeHead(200, { "Content-Type": "application/zip" });
      response.write(archive.subarray(0, 8));
      response.end(archive.subarray(8));
    } else {
      response.writeHead(404).end();
    }
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("R2 fixture did not bind a TCP port");
  }
  return {
    url: `http://127.0.0.1:${address.port}`,
    stop: () => new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
      server.closeIdleConnections();
    }),
  };
}
