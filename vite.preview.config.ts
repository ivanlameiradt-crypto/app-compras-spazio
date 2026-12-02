// MODO DEMONSTRAÇÃO (`npm run demo`): o app de verdade, com o banco trocado por dados de exemplo.
import { defineConfig, mergeConfig } from 'vite'
import { fileURLToPath } from 'node:url'
import base from './vite.config'

const aqui = (p: string) => fileURLToPath(new URL(p, import.meta.url))
export default defineConfig((env) =>
  mergeConfig((typeof base === 'function' ? base(env as never) : base) as never, {
    resolve: {
      alias: [
        { find: /^(\.\.?\/)+lib\/api$/, replacement: aqui('./src/preview/apiDemo.ts') },
        { find: /^(\.\.?\/)+auth\/useSessao$/, replacement: aqui('./src/preview/useSessaoDemo.ts') },
      ],
    },
    server: { host: '127.0.0.1', port: 5199, strictPort: true },
  }),
)
