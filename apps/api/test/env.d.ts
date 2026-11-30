import type { D1Migration } from '@cloudflare/vitest-plugin'
import type { Bindings } from '../src/bindings'

declare global {
  namespace Cloudflare {
    interface Env extends Bindings {
      TEST_MIGRATIONS: D1Migration[]
      TEST_FIXTURE_MIGRATIONS: D1Migration[]
    }
    // types `exports.default` (from 'cloudflare:workers') as this Worker's fetch handler
    interface GlobalProps {
      mainModule: typeof import('../src/index')
    }
  }
}

