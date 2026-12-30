import { existsSync } from 'node:fs'
import { bindings, defineConfig, exports } from 'cf/config'
import * as entrypoint from './src/worker/index.ts' with { type: 'cf-worker' }

/** Your own address, from `.env`. Without one the site is at nock.<your account>.workers.dev. */
if (existsSync('.env')) process.loadEnvFile('.env')
const domain = process.env.NOCK_DOMAIN

export default defineConfig({
  worker: {
    name: 'nock',
    entrypoint,
    compatibilityDate: '2026-12-01',
    compatibilityFlags: ['nodejs_compat'],
    workersDev: !domain,
    domains: domain ? [domain] : [],
    // The app's own files carry no secrets. Everything else asks the Worker, which asks who it is.
    assets: { htmlHandling: 'none', runWorkerFirst: ['/*', '!/assets/*'] },
    observability: { enabled: true, headSamplingRate: 1 },
    env: {
      Accounts: bindings.durableObject({ worker: 'nock', exportName: 'Accounts' }),
      Workspace: bindings.durableObject({ worker: 'nock', exportName: 'Workspace' }),
      Page: bindings.durableObject({ worker: 'nock', exportName: 'Page' }),
      Files: bindings.durableObject({ worker: 'nock', exportName: 'Files' }),
      ASSETS: bindings.assets(),
      BROWSER: bindings.browser(),
      IMAGES: bindings.images(),
      /** The admin's email, and the end of the link /join/SETUP_KEY where they choose their password. See the README. */
      ADMIN_EMAIL: bindings.secret(),
      SETUP_KEY: bindings.secret(),
    },
    exports: {
      Accounts: exports.durableObject({ storage: 'sqlite' }),
      Workspace: exports.durableObject({ storage: 'sqlite' }),
      Page: exports.durableObject({ storage: 'sqlite' }),
      Files: exports.durableObject({ storage: 'sqlite' }),
    },
  },
})
