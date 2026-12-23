import { spawnSync } from 'node:child_process'
import process from 'node:process'

const task = process.argv[2]
if (task !== 'install' && task !== 'build') {
  throw new Error('Expected install or build')
}

// Vercel injects a pnpm cache setting that npm does not recognize.
const env = { ...process.env }
for (const name of Object.keys(env)) {
  if (name.toLowerCase() === 'npm_config_cache_dir') delete env[name]
}

const command = task === 'install' ? 'npm install' : 'npm run build'
const result = spawnSync(command, { env, shell: true, stdio: 'inherit' })
if (result.error) throw result.error
process.exitCode = result.status ?? 1
