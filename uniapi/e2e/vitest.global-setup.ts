import { startBackend } from "./lib/backend-server.js";
import { startR2Server } from "./lib/r2-server.js";
import { startVatsimServer } from "./lib/vatsim-server.js";

export default async function setup(context: {
  provide: (key: string, value: unknown) => void;
}) {
  const vatsim = await startVatsimServer();
  const r2 = await startR2Server().catch(async (error) => {
    await vatsim.stop();
    throw error;
  });
  try {
    const backend = await startBackend({
      APP_UTILS__VATSIM_DATA_URL: vatsim.url,
      APP_UTILS__VATSIM_CORE_BASE_URL: vatsim.coreBaseUrl,
      APP_STORAGE__SECTOR_R2__ENDPOINT: r2.url,
      APP_STORAGE__SECTOR_R2__BUCKET: "sectors",
      APP_STORAGE__SECTOR_R2__ACCESS_KEY_ID: "test-access-key",
      APP_STORAGE__SECTOR_R2__SECRET_ACCESS_KEY: "test-secret-key",
    });
    context.provide("backendBaseUrl", backend.baseUrl);
    context.provide("r2BaseUrl", r2.url);
    process.env.E2E_BACKEND_BASE_URL = backend.baseUrl;

    return async () => {
      try {
        await backend.stop();
      } finally {
        await Promise.all([vatsim.stop(), r2.stop()]);
      }
    };
  } catch (error) {
    await Promise.all([vatsim.stop(), r2.stop()]);
    throw error;
  }
}
