import { defineConfig } from "cf/config";
import {
  everyAppWorker,
  type EveryAppWorkerManifest,
} from "@every-app/sdk/cloudflare";
import * as entrypoint from "./src/entry.worker.ts" with { type: "cf-worker" };
import config from "./everyapp.config.ts";

// The SDK types a feature as its secrets and settings alone; a feature that
// lists only a provider or capability needs the whole feature type.
const manifest = config as Omit<typeof config, "features"> &
  Pick<EveryAppWorkerManifest, "features">;

// The Worker is built from everyapp.config.ts. Nothing the Worker imports may
// be imported here: in dev the Cloudflare Vite plugin hides this file's
// imports from the Worker.
export default defineConfig((ctx) => ({
  worker: everyAppWorker({
    manifest,
    entrypoint,
    ctx,
    // Every minute: due reminders. 07:00 UTC: yesterday's summary.
    crons: ["* * * * *", "0 7 * * *"],
  }),
}));
