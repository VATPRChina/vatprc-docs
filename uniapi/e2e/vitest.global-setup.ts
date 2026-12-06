import { startBackend } from "./lib/backend-server.js";
import { startVatsimServer } from "./lib/vatsim-server.js";

export default async function setup(context: {
  provide: (key: string, value: unknown) => void;
}) {
  const vatsim = await startVatsimServer();
  try {
    const backend = await startBackend({
      APP_UTILS__VATSIM_DATA_URL: vatsim.url,
      APP_STORAGE__SECTOR_R2__ENDPOINT: "https://r2.example.test",
      APP_STORAGE__SECTOR_R2__BUCKET: "sectors",
      APP_STORAGE__SECTOR_R2__ACCESS_KEY_ID: "test-access-key",
      APP_STORAGE__SECTOR_R2__SECRET_ACCESS_KEY: "test-secret-key",
    });
    context.provide("backendBaseUrl", backend.baseUrl);
    process.env.E2E_BACKEND_BASE_URL = backend.baseUrl;

    return async () => {
      try {
        await backend.stop();
      } finally {
        await vatsim.stop();
      }
    };
  } catch (error) {
    await vatsim.stop();
    throw error;
  }
}
