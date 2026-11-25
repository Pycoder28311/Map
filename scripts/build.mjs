// npm run build: builds the website (apps/web/dist), which the Worker then serves.
//
// The checks (typecheck + lint + all tests, `npm run check`) run first ONLY when asked:
//  - `npm run build:tested`, or
//  - in Cloudflare's build (Workers Builds), when the last commit's message contains [run tests].
// If a check fails, the build stops, so Cloudflare doesn't deploy. Otherwise no tests run.
// The tests never use Cloudflare: a local Workers runtime and a throw-away D1 (0 reads, 0 writes).
import { execFileSync, spawnSync } from 'node:child_process'

const MARKER = '[run tests]'
const inCloudflareBuild = process.env.WORKERS_CI === '1'

function lastCommitMessage() {
  try {
    return execFileSync('git', ['log', '-1', '--format=%B'], { encoding: 'utf8' })
  } catch {
    return '' // no git (e.g. a copied folder): nothing asked for
  }
}

function run(script) {
  const result = spawnSync('npm', ['run', script], { stdio: 'inherit', shell: process.platform === 'win32' })
  if (result.status !== 0) process.exit(result.status ?? 1)
}

const asked = process.argv.includes('--with-tests') || (inCloudflareBuild && lastCommitMessage().includes(MARKER))

if (asked) {
  console.log('\n▶ Running the checks before the build (typecheck, lint, tests)\n')
  run('check')
  console.log('\n✔ All checks passed\n')
} else if (inCloudflareBuild) {
  console.log(`Checks skipped (add ${MARKER} to the commit message to run them before a deploy)`)
}

run('build:web')
