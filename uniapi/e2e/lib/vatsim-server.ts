import { createServer } from "node:http";

export const controllerCid = process.env.E2E_CONTROLLER_CID ?? "1573922";
const timestamp = "2026-11-11T00:00:00Z";
const pilot = (callsign: string, departure: string, arrival: string) => ({
  cid: 1234567,
  name: "E2E Pilot",
  callsign,
  altitude: 0,
  last_updated: timestamp,
  flight_plan: {
    flight_rules: "I",
    departure,
    arrival,
    aircraft: "B738/M-SDE2E3FGHIRWY/LB1",
    altitude: "FL330",
    route: "DCT",
  },
});

export async function startVatsimServer() {
  const payload = JSON.stringify({
    general: { update_timestamp: timestamp },
    pilots: [
      pilot("E2E001", "ZBAA", "ZSPD"),
      pilot("E2E002", "ZSPD", "ZBAA"),
    ],
    prefiles: [pilot("E2E003", "ZBAA", "ZSPD")],
    controllers: [],
  });
  const member = `/v2/members/${controllerCid}`;
  const responses = new Map([
    ["/vatsim-data.json", payload],
    [member, JSON.stringify({ rating: 3 })],
    [
      `${member}/atc`,
      JSON.stringify({
        count: 1,
        items: [
          {
            connection_id: {
              callsign: "ZSPD_TWR",
              start: "2024-01-01T10:00:00Z",
              end: "2024-01-01T11:00:00Z",
            },
          },
        ],
      }),
    ],
  ]);
  const server = createServer((request, response) => {
    const body = responses.get(request.url?.split("?")[0] ?? "");
    if (!body) {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, { "Content-Type": "application/json" });
    response.end(body);
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (address === null || typeof address === "string") {
    throw new Error("VATSIM fixture server did not bind a TCP port");
  }
  return {
    url: `http://127.0.0.1:${address.port}/vatsim-data.json`,
    coreBaseUrl: `http://127.0.0.1:${address.port}/v2`,
    stop: () => new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
      server.closeIdleConnections();
    }),
  };
}
