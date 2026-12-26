import { bindings, defineConfig, defineWorker } from "cf/config";

export default defineConfig({
  worker: defineWorker({
    name: "biommar-platform",
    entrypoint: "vinext/server/fetch-handler",
    compatibilityDate: "2026-12-09",
    domains: ["ammar-rizk.com"],
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*", "!/images/*", "!/favicon.ico"],
    },
    env: {
      ASSETS: bindings.assets(),
    },
  }),
});
