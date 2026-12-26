// The simulator's examples (public/simulator/) use the course's own programs, whose code is kept
// in snippets/ only. Where it belongs, an example's file says "<<< @/snippets/gpio/polling.c", as
// the pages do, and this Vite plugin puts the snippet there: a changed snippet is in the simulator
// after the next build, and after a reload with `npm run dev`.
//
// In the build this happens before the service worker lists the files it keeps, so the examples
// also open offline. A snippet that is not there stops the build.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import type { Plugin } from 'vite'

const FOLDER = 'simulator/offline/assets/examples'
const INCLUDE = /"<<< @\/([^"]+)"/g

export function simulatorExamples(srcDir: string): Plugin {
  const folder = join(srcDir, 'public', FOLDER)
  const withCode = (name: string) =>
    readFileSync(join(folder, name), 'utf8').replace(INCLUDE, (_, snippet) => {
      const file = join(srcDir, snippet)
      if (!existsSync(file)) throw new Error(`${snippet} is missing, and the simulator's example ${name} needs it: if it was renamed, write the new name in public/${FOLDER}/${name}.`)
      return JSON.stringify(readFileSync(file, 'utf8').replace(/\r\n/g, '\n'))
    })

  return {
    name: 'simulator-examples',
    configureServer(server) {
      server.middlewares.use(`/${FOLDER}`, (req, res, next) => {
        const name = basename(req.url!.split('?')[0])
        if (!existsSync(join(folder, name))) return next()
        res.setHeader('Content-Type', 'text/javascript')
        res.end(withCode(name))
      })
    },
    // Only the client build has public/ in its output
    writeBundle({ dir }) {
      const out = join(dir!, FOLDER)
      if (existsSync(out)) for (const name of readdirSync(out)) writeFileSync(join(out, name), withCode(name))
    },
  }
}
