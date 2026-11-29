import { build } from 'esbuild'
import { createHash } from 'node:crypto'
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const root = fileURLToPath(new URL('../', import.meta.url))
const sdk = dirname(createRequire(import.meta.url).resolve('@mediapipe/tasks-vision'))
const runtime = resolve(root, 'public/runtime')
const models = {
  'gesture_recognizer.task': '97952348cf6a6a4915c2ea1496b4b37ebabc50cbbf80571435643c455f2b0482',
  'pose_landmarker_lite.task': '59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a',
}
for (const [name, expected] of Object.entries(models)) {
  const bytes = await readFile(resolve(root, 'public/models', name))
  if (createHash('sha256').update(bytes).digest('hex') !== expected) throw new Error('Invalid model bundle: ' + name)
}
await mkdir(runtime, { recursive: true })
await cp(resolve(sdk, 'wasm'), resolve(runtime, 'wasm'), { recursive: true })
const notices = [
  ['DM Sans', '@fontsource-variable/dm-sans/LICENSE'],
  ['IBM Plex Mono', '@fontsource/ibm-plex-mono/LICENSE'],
  ['React', 'react/LICENSE'], ['React DOM', 'react-dom/LICENSE'],
  ['Lucide', 'lucide-react/LICENSE'], ['Framer Motion', 'framer-motion/LICENSE.md'],
  ['Tailwind CSS', 'tailwindcss/LICENSE'],
]
const noticesText = await Promise.all(notices.map(async ([name, path]) =>
  name + '\n\n' + await readFile(resolve(root, 'node_modules', path), 'utf8')
))
await writeFile(resolve(runtime, 'notices.txt'), noticesText.join('\n\n'))
// Keep the classic worker while letting Vite fingerprint its URL with the app bundle.
const generated = resolve(root, 'src/vision/generated')
await mkdir(generated, {recursive: true})
await rm(resolve(runtime, 'landmarks.worker.js'), {force: true})
await build({
  entryPoints: [resolve(root, 'src/vision/landmarks.worker.ts')],
  outfile: resolve(generated, 'landmarks.worker.js'), bundle: true, format: 'iife',
  platform: 'browser', target: 'es2022', minify: true, legalComments: 'eof',
})
