import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const server = await createServer({
  root,
  server: { middlewareMode: true, hmr: false },
  appType: 'custom',
  logLevel: 'error',
})

try {
  const suites = [
    '/src/games/LogicBattle/ilha/combate/eventosCombate.test.ts',
    '/src/games/LogicBattle/ilha/combate/hitboxesAnatomicas.test.ts',
    '/src/games/LogicBattle/ilha/combate/catalogoArmas.test.ts',
    '/src/games/LogicBattle/ilha/combate/tiroNoAtlas.test.ts',
    '/src/games/LogicBattle/ilha/relevo/springArm3p.test.ts',
    '/src/games/LogicBattle/ilha/visual/cicloDiaNoite.test.ts',
    '/src/games/LogicBattle/ilha/combate/faunaNoturna.test.ts',
    '/src/games/LogicBattle/ilha/construcaoManual.test.ts',
  ]
  for (const suite of suites) {
    const mod = await server.ssrLoadModule(suite)
    mod.run()
  }
  console.log('combate: ok')
} finally {
  await server.close()
}
