// npm run update-template            — brings the template's fixes into this site (a git merge)
// npm run update-template -- --check — only lists what is new in the template
//
// The template is a git remote named "template" (package.json → "template" says where it is; it is
// added the first time). Your own changes stay; the template's new commits are merged on top.
//
// A site made with "git clone" shares the template's history, so updates merge cleanly. A site made
// with GitHub's "Use this template" has a separate history: connect it once with
//   npm run update-template -- --connect <template commit you started from>
// (it records that commit as already merged, so only newer fixes come in).
//
// Files you change in every site (site.ts, texts.ts, emails.ts, wrangler.jsonc, schema.ts, your
// routes and pages) can conflict when the template changes them too: git then stops and shows
// them; fix them, `git add` them and `git commit` (or `git merge --abort` to undo).
import { execFileSync, spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
const { repository, branch = 'main' } = pkg.template ?? {}
const REMOTE = 'template'

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim()
const tryGit = (...args) => spawnSync('git', args, { encoding: 'utf8' })
function fail(message) {
  console.error(`update-template: ${message}`)
  process.exit(1)
}
const arg = (flag) => {
  const i = process.argv.indexOf(flag)
  return i === -1 ? undefined : process.argv[i + 1]
}

if (!repository) fail('package.json has no "template": { "repository": … } entry')
if (git('status', '--porcelain')) fail('commit or stash your changes first (the working tree must be clean)')

// the remote, added once
const remotes = git('remote').split('\n')
if (!remotes.includes(REMOTE)) {
  git('remote', 'add', REMOTE, repository)
  console.log(`Added the git remote "${REMOTE}" → ${repository}`)
}
console.log(`Fetching ${REMOTE}/${branch}…`)
git('fetch', REMOTE, branch)
const theirs = `${REMOTE}/${branch}`

const connect = arg('--connect')
if (connect) {
  // GitHub "Use this template": mark the commit the site started from as merged (nothing changes in files)
  if (tryGit('merge-base', '--is-ancestor', connect, theirs).status !== 0) fail(`${connect} is not a commit of ${theirs}`)
  git('merge', '-s', 'ours', '--allow-unrelated-histories', '-m', `Connect to the template at ${connect.slice(0, 7)}`, connect)
  console.log(`✔ Connected: ${connect.slice(0, 7)} counts as merged. Run npm run update-template for newer fixes.`)
  process.exit(0)
}

if (tryGit('merge-base', 'HEAD', theirs).status !== 0) {
  fail(
    'this site and the template have separate histories (made with "Use this template"?).\n' +
      `Connect once: npm run update-template -- --connect <the template commit you started from> (see git log ${theirs})`,
  )
}

const fresh = git('log', '--oneline', '--no-merges', `HEAD..${theirs}`)
if (!fresh) {
  console.log('✔ Up to date: nothing new in the template.')
  process.exit(0)
}
console.log(`New in the template:\n${fresh}\n`)
const migrations = git('diff', '--name-only', `HEAD...${theirs}`, '--', 'apps/api/drizzle/')
if (migrations) {
  console.log(
    'The template adds database migrations:\n' +
      migrations +
      "\nIf your site has migrations of its own, drizzle's journal (apps/api/drizzle/meta) can conflict:" +
      ' keep both sides, then run npm run db:generate to check that nothing is missing.\n',
  )
}
if (process.argv.includes('--check')) process.exit(0)

const merge = spawnSync('git', ['merge', '--no-edit', theirs], { stdio: 'inherit' })
if (merge.status !== 0) {
  fail('git stopped at conflicts. Fix the files it lists (git status), then git add them and git commit; or git merge --abort to undo.')
}
const changed = git('diff', '--name-only', 'HEAD@{1}', 'HEAD')
if (changed.split('\n').includes('package-lock.json')) {
  console.log('Dependencies changed: running npm install…')
  spawnSync('npm', ['install'], { stdio: 'inherit', shell: process.platform === 'win32' })
}
console.log('✔ Merged. Check it: npm run check (and npm run db:migrate:local if migrations came in). Then push.')
