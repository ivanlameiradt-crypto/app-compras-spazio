import { ultimaLeituraNotas } from '../../src/lib/api'
import { supabase } from '../../src/lib/supabase'

vi.mock('../../src/lib/supabase', () => ({ supabase: { from: vi.fn() } }))

it('só vale a última leitura completa (a pela metade não apaga o aviso de lista parada)', async () => {
  const passos: unknown[][] = []
  const cadeia: Record<string, unknown> = {}
  for (const m of ['select', 'eq', 'order', 'limit']) cadeia[m] = (...a: unknown[]) => { passos.push([m, ...a]); return cadeia }
  cadeia.maybeSingle = async () => ({ data: null, error: null, status: 200 })
  vi.mocked(supabase.from).mockReturnValue(cadeia as never)
  await expect(ultimaLeituraNotas()).resolves.toBeNull()
  expect(passos).toContainEqual(['eq', 'completa', true])
})
