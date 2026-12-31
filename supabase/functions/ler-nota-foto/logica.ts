// supabase/functions/ler-nota-foto/logica.ts
// Lógica pura da Edge Function ler-nota-foto (OR-28, 30/12/2026): lê a foto/PDF de uma nota por IA para PRE-PREENCHER a tela "Fiscal sem XML". Nada é lançado aqui: o Ivan sempre confere.
// Sem globais do Deno nem rede: banco (teto de leituras) e IA entram por `deps` (molde cot-ler-resposta/logica.ts). index.ts monta `deps` e chama `tratar`.
// Regras: (1) a IA nunca inventa: campo duvidoso, ilegível, fora de faixa ou que não bate nas contas vira null e entra em `incertos`; (2) o texto da nota é DADO (prompt + esquema);
// (3) nada da imagem nem do texto da nota vai para log; (4) teto diário de leituras: 40 no total e 15 por usuário.
import { PEDIDO_USUARIO, SISTEMA } from './prompt.ts'

export const LIMITE_DIA = 40
export const LIMITE_USUARIO = 15
/** Tamanho máximo do arquivo em base64 (≈ 4,5 MB de arquivo). A tela reduz a foto antes de enviar. */
export const MAX_BASE64 = 6_000_000
export const TIPOS_IMAGEM = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'] as const
export const TIPO_PDF = 'application/pdf'
export const MAX_ITENS = 120
/** PDF com mais páginas que isso é recusado ANTES de gastar leitura da IA (contagem simples dos objetos /Type /Page). */
export const MAX_PAGINAS_PDF = 5

/** Conta as páginas de um PDF pelos objetos `/Type /Page` (não conta `/Type /Pages`). PDF com páginas dentro de fluxo comprimido pode contar a menos: é uma trava simples, não uma leitura completa. */
export function contarPaginasPdf(base64: string): number {
  let texto = ''
  try { texto = atob(base64) } catch { return 0 }
  return (texto.match(/\/Type\s*\/Page(?![A-Za-z])/g) ?? []).length
}

export const CAMPOS_NOTA = ['fornecedor', 'cnpj', 'numero', 'data'] as const
export const CAMPOS_ITEM = ['descricao', 'quantidade', 'unidade', 'valor_unitario', 'valor_total'] as const
export type CampoNota = (typeof CAMPOS_NOTA)[number]
export type CampoItem = (typeof CAMPOS_ITEM)[number]

export interface ItemLido {
  descricao: string | null; quantidade: number | null; unidade: string | null; valor_unitario: number | null; valor_total: number | null
  incertos: CampoItem[]
}
export interface LeituraNota {
  fornecedor: string | null; cnpj: string | null; numero: string | null; data: string | null
  incertos: CampoNota[]; itens: ItemLido[]
}
export interface RespostaLeitura { ok: true; leitura: LeituraNota; avisos: string[]; foto_ruim: boolean; usadas_hoje: number; limite_dia: number }

export interface Corpo { arquivo_base64?: unknown; tipo?: unknown }
export interface Resultado { status: number; corpo: Record<string, unknown> }
export type CodigoErro = 'paginas' | 'metodo' | 'sessao' | 'nao_admin' | 'entrada' | 'limite' | 'sem_chave' | 'sem_credito' | 'ocupada' | 'tempo' | 'api' | 'banco' | 'ilegivel'

export type PedidoModelo = {
  model: string; max_tokens: number; temperature: number; system: string
  messages: { role: 'user'; content: Record<string, unknown>[] }[]
}
export type RespostaModelo = { ok: true; texto: string } | { ok: false; erro: 'tempo' | 'ocupada' | 'sem_credito' | 'chave' | 'api' }
export type Reserva = { ok: true; usadas_dia: number; usadas_usuario: number } | { ok: false; motivo: 'dia' | 'usuario' } | { erro: 'sessao' | 'nao_admin' | 'banco' }

export interface Deps {
  /** Conta UMA leitura no teto diário (função nota_foto_reservar, chamada com o login do chamador: só administrador passa). */
  reservar(limiteDia: number, limiteUsuario: number): Promise<Reserva>
  chamarModelo(pedido: PedidoModelo): Promise<RespostaModelo>
  chaveExiste(): boolean
}

export const MENSAGENS: Record<CodigoErro, string> = {
  metodo: 'Pedido não permitido.',
  sessao: 'Sua sessão acabou. Entre no app de novo.',
  nao_admin: 'Só o administrador pode ler a nota por foto.',
  paginas: 'PDF com muitas páginas: envie só a página da nota ou bata a foto.',
  entrada: 'Não consegui usar esse arquivo. Bata outra foto ou escolha um PDF menor.',
  limite: 'O limite diário de leituras por foto foi atingido; digite a nota.',
  sem_chave: 'A leitura por foto ainda não está ligada; digite a nota.',
  sem_credito: 'A leitura por foto está parada por falta de saldo; digite a nota.',
  ocupada: 'A leitura por foto está ocupada agora; tente de novo daqui a pouco ou digite.',
  tempo: 'A leitura por foto demorou demais; bata outra foto ou digite.',
  api: 'Não consegui ler esta foto agora; bata outra ou digite.',
  banco: 'Não consegui conferir o limite de leituras agora; digite a nota.',
  ilegivel: 'Não consegui ler esta foto; bata outra ou digite.',
}
const STATUS: Record<CodigoErro, number> = { metodo: 405, sessao: 401, nao_admin: 403, entrada: 400, paginas: 400, limite: 429, sem_chave: 503, sem_credito: 503, ocupada: 503, tempo: 504, api: 502, banco: 503, ilegivel: 502 }
const falha = (c: CodigoErro): Resultado => ({ status: STATUS[c], corpo: { ok: false, codigo: c, erro: MENSAGENS[c] } })

// ---------- entrada
export function validarEntrada(corpo: unknown): { ok: true; base64: string; tipo: string } | { ok: false } {
  if (corpo === null || typeof corpo !== 'object') return { ok: false }
  const c = corpo as Corpo
  const tipo = typeof c.tipo === 'string' ? c.tipo.toLowerCase().trim() : ''
  if (!(TIPOS_IMAGEM as readonly string[]).includes(tipo) && tipo !== TIPO_PDF) return { ok: false }
  const b64 = typeof c.arquivo_base64 === 'string' ? c.arquivo_base64.replace(/\s+/g, '') : ''
  if (b64.length < 100 || b64.length > MAX_BASE64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) return { ok: false }
  return { ok: true, base64: b64, tipo }
}

export function montarPedido(base64: string, tipo: string, modelo: string): PedidoModelo {
  const arquivo = tipo === TIPO_PDF
    ? { type: 'document', source: { type: 'base64', media_type: TIPO_PDF, data: base64 } }
    : { type: 'image', source: { type: 'base64', media_type: tipo, data: base64 } }
  return { model: modelo, max_tokens: 4096, temperature: 0, system: SISTEMA, messages: [{ role: 'user', content: [arquivo, { type: 'text', text: PEDIDO_USUARIO }] }] }
}

// ---------- validação da saída da IA (esquema)
const limpar = (v: unknown, max: number): string | null => {
  if (typeof v !== 'string') return null
  // eslint-disable-next-line no-control-regex
  const t = v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max)
  return t === '' ? null : t
}
const numero = (v: unknown, min: number, max: number): number | null =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : null
const arred = (n: number, casas: number): number => Math.round(n * 10 ** casas) / 10 ** casas

export function cnpjValido(texto: string): boolean {
  const d = texto.replace(/\D/g, '')
  if (d.length !== 14 || /^(\d)\1+$/.test(d)) return false
  const dv = (base: string): number => {
    let soma = 0, peso = base.length - 7
    for (const ch of base) { soma += Number(ch) * peso--; if (peso < 2) peso = 9 }
    const r = soma % 11
    return r < 2 ? 0 : 11 - r
  }
  return dv(d.slice(0, 12)) === Number(d[12]) && dv(d.slice(0, 13)) === Number(d[13])
}

function dataValida(v: unknown, hoje: string): string | null {
  if (typeof v !== 'string') return null
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v.trim())
  if (!m) return null
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])))
  if (d.getUTCFullYear() !== Number(m[1]) || d.getUTCMonth() !== Number(m[2]) - 1 || d.getUTCDate() !== Number(m[3])) return null
  const iso = v.trim()
  const amanha = new Date(`${hoje}T00:00:00Z`); amanha.setUTCDate(amanha.getUTCDate() + 1)
  if (iso < '2020-01-01' || iso > amanha.toISOString().slice(0, 10)) return null   // data no futuro ou muito antiga: leitura errada, não vale
  return iso
}

function listaDe<T extends string>(v: unknown, validos: readonly T[]): Set<T> {
  const s = new Set<T>()
  if (Array.isArray(v)) for (const x of v) if ((validos as readonly unknown[]).includes(x)) s.add(x as T)
  return s
}

/** Tira o JSON da resposta do modelo (aceita cerca de markdown). null = não é JSON. */
export function extrairJson(texto: string): unknown {
  const t = texto.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')
  const ini = t.indexOf('{'), fim = t.lastIndexOf('}')
  if (ini < 0 || fim <= ini) return null
  try { return JSON.parse(t.slice(ini, fim + 1)) } catch { return null }
}

export interface Validada { leitura: LeituraNota; e_nota: boolean; foto_ruim_ia: boolean }

/**
 * O que a IA disse vira só o que o app aceita. Valor fora do tipo ou da faixa, ou que a própria IA marcou como duvidoso, vira null e entra em `incertos`.
 * Conta que não fecha (quantidade × valor unitário ≠ total) deixa os DOIS valores vazios e marcados: nunca se escolhe um dos dois por conta própria.
 */
export function validarSaida(bruto: unknown, hoje: string): Validada | null {
  if (bruto === null || typeof bruto !== 'object' || Array.isArray(bruto)) return null
  const o = bruto as Record<string, unknown>
  const duvidaNota = listaDe(o.incertos, CAMPOS_NOTA)
  const incertos = new Set<CampoNota>()
  const campo = <T>(nome: CampoNota, valor: T | null, obrigatorio: boolean): T | null => {
    if (valor === null || duvidaNota.has(nome)) { if (obrigatorio || duvidaNota.has(nome)) incertos.add(nome); return null }
    return valor
  }
  const cnpjTxt = typeof o.cnpj === 'string' ? o.cnpj.replace(/\D/g, '') : null
  const cnpjOk = cnpjTxt !== null && cnpjTxt !== '' ? (cnpjValido(cnpjTxt) ? cnpjTxt : null) : null
  const cnpj = campo('cnpj', cnpjOk, cnpjTxt !== null && cnpjTxt !== '')   // CNPJ lido mas inválido = duvidoso; ausente = só vazio
  const fornecedor = campo('fornecedor', limpar(o.fornecedor, 120), true)
  const num = campo('numero', limpar(o.numero, 30), true)
  const data = campo('data', dataValida(o.data, hoje), true)

  const itens: ItemLido[] = []
  const lista = Array.isArray(o.itens) ? o.itens.slice(0, MAX_ITENS) : []
  for (const bruto_i of lista) {
    if (bruto_i === null || typeof bruto_i !== 'object') continue
    const i = bruto_i as Record<string, unknown>
    const duvida = listaDe(i.incertos, CAMPOS_ITEM)
    const inc = new Set<CampoItem>()
    const c = <T>(nome: CampoItem, valor: T | null): T | null => {
      if (valor === null || duvida.has(nome)) { inc.add(nome); return null }
      return valor
    }
    let q = c('quantidade', numero(i.quantidade, 0.001, 100_000))
    let vu = c('valor_unitario', numero(i.valor_unitario, 0.0001, 100_000))
    let vt = c('valor_total', numero(i.valor_total, 0.01, 10_000_000))
    const descricao = c('descricao', limpar(i.descricao, 120))
    const unidade = c('unidade', limpar(i.unidade, 10))
    if (q !== null && vu !== null && vt !== null && Math.abs(q * vu - vt) > Math.max(0.05, vt * 0.02)) {
      q = null; vu = null; vt = null; inc.add('quantidade'); inc.add('valor_unitario'); inc.add('valor_total')
    }
    if (descricao === null && q === null && vu === null && vt === null) continue   // linha sem nada legível: não vira item
    itens.push({
      descricao, unidade,
      quantidade: q === null ? null : arred(q, 3), valor_unitario: vu === null ? null : arred(vu, 4), valor_total: vt === null ? null : arred(vt, 2),
      incertos: CAMPOS_ITEM.filter((k) => inc.has(k)),
    })
  }
  return {
    leitura: { fornecedor, cnpj, numero: num, data, incertos: CAMPOS_NOTA.filter((k) => incertos.has(k)), itens },
    e_nota: o.e_nota !== false,
    foto_ruim_ia: o.foto_ruim === true,
  }
}

// ---------- avisos em português simples
const ROTULO_NOTA: Record<CampoNota, string> = { fornecedor: 'o fornecedor', cnpj: 'o CNPJ', numero: 'o número da nota', data: 'a data' }
const ROTULO_ITEM: Record<CampoItem, string> = { descricao: 'o nome', quantidade: 'a quantidade', unidade: 'a unidade', valor_unitario: 'o valor unitário', valor_total: 'o valor total' }

export function montarAvisos(l: LeituraNota): { avisos: string[]; foto_ruim: boolean } {
  const avisos: string[] = []
  for (const c of l.incertos) avisos.push(`Não consegui ler ${ROTULO_NOTA[c]}.`)
  if (l.itens.length === 0) avisos.push('Não consegui ler nenhum item da nota.')
  l.itens.forEach((it, n) => {
    for (const c of it.incertos) avisos.push(c === 'valor_unitario' || c === 'valor_total' ? `O ${ROTULO_ITEM[c].slice(2)} do item ${n + 1} está ilegível.` : `Não consegui ler ${ROTULO_ITEM[c]} do item ${n + 1}.`)
  })
  const principais = (['fornecedor', 'numero', 'data'] as const).filter((c) => l[c] === null).length
  const itensRuins = l.itens.filter((it) => it.incertos.length > 0).length
  const foto_ruim = l.itens.length === 0 || principais >= 2 || (l.itens.length > 0 && itensRuins * 2 >= l.itens.length && itensRuins >= 2)
  return { avisos, foto_ruim }
}

// ---------- fluxo
export async function tratar(corpo: unknown, deps: Deps, modelo: string, hoje: string): Promise<Resultado> {
  if (!deps.chaveExiste()) return falha('sem_chave')   // antes de gastar uma leitura do teto
  const e = validarEntrada(corpo)
  if (!e.ok) return falha('entrada')
  if (e.tipo === TIPO_PDF && contarPaginasPdf(e.base64) > MAX_PAGINAS_PDF) return falha('paginas')   // sem custo de IA e sem gastar leitura do teto
  let reserva: Reserva
  try { reserva = await deps.reservar(LIMITE_DIA, LIMITE_USUARIO) } catch { return falha('banco') }
  if ('erro' in reserva) return falha(reserva.erro)
  if (!reserva.ok) {
    return { status: STATUS.limite, corpo: { ok: false, codigo: 'limite', erro: reserva.motivo === 'usuario' ? 'Você já usou todas as leituras por foto de hoje; digite a nota.' : MENSAGENS.limite } }
  }
  const r = await deps.chamarModelo(montarPedido(e.base64, e.tipo, modelo))
  if (!r.ok) return falha(r.erro === 'chave' ? 'sem_chave' : r.erro)
  const v = validarSaida(extrairJson(r.texto), hoje)
  if (!v) return falha('ilegivel')
  if (!v.e_nota) {
    return { status: 200, corpo: { ok: true, leitura: { fornecedor: null, cnpj: null, numero: null, data: null, incertos: [], itens: [] }, avisos: ['Isso não parece uma nota de compra. Bata outra foto.'], foto_ruim: true, usadas_hoje: reserva.usadas_dia, limite_dia: LIMITE_DIA } }
  }
  const { avisos, foto_ruim } = montarAvisos(v.leitura)
  const todos = foto_ruim || v.foto_ruim_ia
  if (todos) avisos.push('A foto está difícil de ler. Bata outra, com a nota esticada, sem sombra e bem de perto.')
  const corpoOk: RespostaLeitura = { ok: true, leitura: v.leitura, avisos, foto_ruim: todos, usadas_hoje: reserva.usadas_dia, limite_dia: LIMITE_DIA }
  return { status: 200, corpo: corpoOk as unknown as Record<string, unknown> }
}
