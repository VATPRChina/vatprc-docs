import { createServer } from "node:http";

// ZIP end-of-central-directory record for an empty archive.
export const sectorZip = Buffer.from("504b0506000000000000000000000000000000000000", "hex");

export async function startR2Server() {
  const archives = new Set(["2612.1", "2612.1-beta", "2612.4-beta", "2612.5-beta"]);
  const server = createServer((request, response) => {
    const url = new URL(request.url!, "http://127.0.0.1");
    const object = /^\/sectors\/navdata\/vatsys\/([\w.-]+)\.zip$/.exec(url.pathname);
    const signed = request.headers.authorization?.startsWith("AWS4-HMAC-SHA256 Credential=test-access-key/");
    if (request.method !== "GET" || url.search || !signed ||
        !request.headers["x-amz-content-sha256"] || !request.headers["x-amz-date"] ||
        !request.headers["user-agent"]?.startsWith("vatprc-uniapi/")) {
      response.writeHead(403).end();
    } else if (object?.[1] === "2612.3") {
      response.writeHead(200).end();
    } else if (object && archives.has(object[1])) {
      response.writeHead(200, { "Content-Type": "application/zip" });
      response.write(sectorZip.subarray(0, 8));
      response.end(sectorZip.subarray(8));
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
