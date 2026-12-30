// Edge Function (Deno) — leitura da foto/PDF da nota por IA, para pré-preencher "Fiscal sem XML" (OR-28, 30/12/2026). Lógica pura em logica.ts (testada pelo vitest);
// aqui só a ligação: Deno.serve, CORS, o cliente Supabase COM O LOGIN DO CHAMADOR (a função nota_foto_reservar exige administrador) e o SDK da Anthropic.
// A chave da Anthropic (ANTHROPIC_API_KEY) fica só nos Secrets; nunca vai ao repositório, ao log nem à resposta. A imagem e o texto da nota NUNCA vão para o log.
import { createClient } from 'npm:@supabase/supabase-js@2'
import Anthropic from 'npm:@anthropic-ai/sdk@0.70.0'
import { type Deps, type PedidoModelo, type Reserva, tratar } from './logica.ts'

const ORIGENS_PERMITIDAS = new Set(['https://ivanlameiradt-crypto.github.io', 'https://comprar.spazioburgerpizza.cloud', 'http://localhost:5173', 'http://localhost:4173'])
const MODELO = (Deno.env.get('NOTA_FOTO_MODELO') ?? '').trim() || 'claude-sonnet-5'

function cabecalhosCors(origem: string | null): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': origem && ORIGENS_PERMITIDAS.has(origem) ? origem : '',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  }
}
function resposta(status: number, corpo: unknown, cors: Record<string, string>): Response {
  return new Response(JSON.stringify(corpo), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
}

/** Erro do SDK da Anthropic → código da lógica (sem texto do erro: ele pode trazer pedaço do pedido). */
function erroDaApi(e: unknown): 'tempo' | 'ocupada' | 'sem_credito' | 'chave' | 'api' {
  const status = (e as { status?: number })?.status
  const nome = (e as { name?: string })?.name ?? ''
  const msg = (e instanceof Error ? e.message : String(e)) ?? ''
  if (/timeout/i.test(nome) || /timed out|timeout/i.test(msg)) return 'tempo'
  if (status === 429 || status === 529) return 'ocupada'
  if (status === 400 && /credit balance/i.test(msg)) return 'sem_credito'
  if (status === 401) return 'chave'
  return 'api'
}

Deno.serve(async (req: Request) => {
  const cors = cabecalhosCors(req.headers.get('origin'))
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors })
  if (req.method !== 'POST') return resposta(405, { ok: false, codigo: 'metodo', erro: 'Pedido não permitido.' }, cors)
  if (Number(req.headers.get('content-length') ?? '0') > 6_600_000) return resposta(413, { ok: false, codigo: 'entrada', erro: 'Arquivo grande demais. Bata outra foto ou escolha um PDF menor.' }, cors)

  try {
    const cabecalhoAuth = req.headers.get('authorization') ?? ''
    if (!cabecalhoAuth.replace(/^Bearer\s+/i, '')) return resposta(401, { ok: false, codigo: 'sessao', erro: 'Sua sessão acabou. Entre no app de novo.' }, cors)
    const url = Deno.env.get('SUPABASE_URL')
    const anon = Deno.env.get('SUPABASE_ANON_KEY')
    if (!url || !anon) return resposta(500, { ok: false, codigo: 'api', erro: 'Não consegui ler esta foto agora; bata outra ou digite.' }, cors)
    const sb = createClient(url, anon, { global: { headers: { Authorization: cabecalhoAuth } }, auth: { persistSession: false, autoRefreshToken: false } })
    const chaveIA = Deno.env.get('ANTHROPIC_API_KEY')

    const deps: Deps = {
      async reservar(limiteDia, limiteUsuario): Promise<Reserva> {
        const { data, error } = await sb.rpc('nota_foto_reservar', { p_limite_dia: limiteDia, p_limite_usuario: limiteUsuario })
        if (error) {
          if (/JWT|jwt|token/.test(error.message) || (error as { status?: number }).status === 401) return { erro: 'sessao' }
          if ((error as { code?: string }).code === '42501' || /administrador/.test(error.message)) return { erro: 'nao_admin' }
          return { erro: 'banco' }
        }
        const r = data as { ok: boolean; motivo?: 'dia' | 'usuario'; usadas_dia: number; usadas_usuario: number }
        return r.ok ? { ok: true, usadas_dia: r.usadas_dia, usadas_usuario: r.usadas_usuario } : { ok: false, motivo: r.motivo ?? 'dia' }
      },
      async chamarModelo(pedido: PedidoModelo) {
        try {
          const cliente = new Anthropic({ apiKey: chaveIA!, timeout: 110_000, maxRetries: 0 })
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const r = await cliente.messages.create(pedido as any)
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const texto = ((r as any).content ?? []).filter((b: { type: string }) => b.type === 'text').map((b: { text?: string }) => b.text ?? '').join('')
          return { ok: true as const, texto }
        } catch (e) {
          const codigo = erroDaApi(e)
          console.error('ler-nota-foto: IA falhou', codigo)   // só o código: nunca a mensagem, a imagem nem o texto da nota
          return { ok: false as const, erro: codigo }
        }
      },
      chaveExiste: () => !!chaveIA,
    }

    const corpo = await req.json().catch(() => null)
    const hoje = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10)   // dia de Brasília (−03)
    const r = await tratar(corpo, deps, MODELO, hoje)
    return resposta(r.status, r.corpo, cors)
  } catch {
    console.error('ler-nota-foto: erro interno')
    return resposta(500, { ok: false, codigo: 'api', erro: 'Não consegui ler esta foto agora; bata outra ou digite.' }, cors)
  }
})
