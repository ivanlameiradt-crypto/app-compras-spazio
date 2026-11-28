// supabase/functions/enviar-compra-avulsa/logica.ts
// Lógica pura da Edge Function enviar-compra-avulsa (pedido do Ivan, 10/10/2026): compra feita SEM cupom e SEM nota fiscal. O app manda o fornecedor (CNPJ), a forma de
// pagamento (os mesmos botões do cupom) e os itens (produto, quantidade NA UNIDADE DO BANCO e preço por essa unidade). A função grava uma linha `cupom` (origem 'avulsa',
// sem foto e sem chave fiscal) já PENDENTE e dispara o MESMO robô do cupom (lancar-cupom.yml): Pedido de compra manual no SisChef, estoque e, conforme a forma, financeiro à vista.
// Sem globais do Deno nem rede: banco e GitHub entram por `deps` (molde enviar-cupom/logica.ts). index.ts monta `deps` e chama `tratar`.

import { fraseDaRepetida, impressaoDaCompra, type Impressao, type Parecida } from './parecida.ts'

/** `outra_compra: true` = o Ivan viu o aviso "POSSÍVEL REPETIDA" e disse que É outra compra (E5): só então a compra é gravada mesmo com uma parecida já existente. */
export interface Corpo { envio_id?: unknown; fornecedor?: unknown; pagamento?: unknown; itens?: unknown; outra_compra?: unknown }
export interface UsuarioLinha { papel: string; ativo: boolean }
export interface Resultado { status: number; corpo: Record<string, unknown> }

export interface Deps {
  buscarUsuario(email: string): Promise<UsuarioLinha | null>
  /** Dos ids dados, os que existem na lista de produtos do app (itens_semana ou a planilha do Ivan). */
  produtosExistentes(ids: string[]): Promise<Set<string>>
  /** Insert sem duplicar (gravacao.ts): `duplicado: true` quando o foto_path já existia (duplo toque / reenvio). */
  inserirCupom(linha: Record<string, unknown>): Promise<{ id: string; duplicado?: boolean }>
  dispararLancamento(cupomId: string): Promise<void>
  /**
   * E5 (pedido do Ivan, 04/11/2026): as compras PARECIDAS (mesmo CNPJ e mesmo total) que já existem — cupom, compra avulsa e nota fiscal. Achou e o Ivan não disse que é outra compra: 409 com a
   * frase e nada é gravado. Erro da consulta: 503 (nunca libera às cegas). Ausente = nada muda (testes antigos).
   */
  buscarParecidas?(imp: Impressao): Promise<Parecida[]>
  /** O envio já gravado com este foto_path (duplo toque / reenvio depois de a rede cair)? É conferido ANTES da procura de parecidas: senão a compra acusaria a si mesma. Ausente = só o insert trava. */
  cupomDoEnvio?(fotoPath: string): Promise<{ id: string } | null>
}

export interface ParcelaBoleto { vencimento: string; valor: number }
export type Pagamento = { forma: 'sem_cartao' } | { forma: 'dinheiro' | 'tesouraria' | 'pix'; conta: string } | { forma: 'boleto'; parcelas: ParcelaBoleto[]; documento?: string }

/** Boleto a prazo (nota sem XML, 28/11/2026): 1 a 99 parcelas, cada uma com vencimento AAAA-MM-DD real e valor > 0, em reais com 2 casas. A SOMA contra o total da compra é conferida em `tratar`. */
function validarBoleto(p: Record<string, unknown>): { ok: true; pagamento: Pagamento } | { ok: false; erro: string } {
  const lista = Array.isArray(p.parcelas) ? p.parcelas : []
  if (lista.length < 1 || lista.length > 99) return { ok: false, erro: 'informe de 1 a 99 parcelas do boleto' }
  const parcelas: ParcelaBoleto[] = []
  for (let i = 0; i < lista.length; i++) {
    const x = lista[i] !== null && typeof lista[i] === 'object' ? (lista[i] as Record<string, unknown>) : {}
    const venc = typeof x.vencimento === 'string' ? x.vencimento.trim() : ''
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(venc)
    const d = m ? new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))) : null
    if (!m || !d || d.getUTCFullYear() !== Number(m[1]) || d.getUTCMonth() !== Number(m[2]) - 1 || d.getUTCDate() !== Number(m[3])) return { ok: false, erro: `parcela ${i + 1}: vencimento inválido` }
    const valor = typeof x.valor === 'number' ? Math.round(x.valor * 100) / 100 : NaN
    if (!Number.isFinite(valor) || !(valor > 0) || valor >= 100_000_000) return { ok: false, erro: `parcela ${i + 1}: valor inválido` }
    parcelas.push({ vencimento: venc, valor })
  }
  const doc = typeof p.documento === 'string' ? p.documento.replace(/\s+/g, ' ').trim().slice(0, 30) : ''
  return { ok: true, pagamento: doc ? { forma: 'boleto', parcelas, documento: doc } : { forma: 'boleto', parcelas } }
}

/** As contas que o robô sabe achar na tela 'Finalizar compra' (iguais às de src/cupom/formasPagamento.ts e do MAPA_PIX do robô). Qualquer outro texto é recusado aqui. */
export const CONTAS_PERMITIDAS: Record<'dinheiro' | 'tesouraria' | 'pix', string[]> = {
  dinheiro: ['DINHEIRO - À Vista'],
  tesouraria: ['TESOURARIA - À Vista'],
  // Nomes do SisChef de 30/10/2026 (robô PR 79): 'PAG BANK', sufixo '- À Vista' e sem Itaú. O texto tem de ser IGUAL ao do MAPA_PIX do robô.
  pix: [
    'CONTA BANCÁRIA - PAG BANK - I J LAMEIRA - À Vista', 'CONTA BANCÁRIA - PAG BANK - S P DELIVERY - À Vista',
    'CONTA BANCÁRIA - BRADESCO - I J LAMEIRA - À Vista', 'CONTA BANCÁRIA - BRADESCO - S P DELIVERY - À Vista',
    'CONTA BANCÁRIA - CAIXA - I J LAMEIRA - À Vista', 'CONTA BANCÁRIA - CAIXA - S P DELIVERY - À Vista',
  ],
}

export const MAX_ITENS = 60
export const QUANTIDADE_MAXIMA = 100_000
export const PRECO_MAXIMO = 100_000
const AVISO_DISPARO_FALHOU =
  'enviado, mas o disparo automático falhou — a compra ficou PENDENTE e nada vai lançá-la sozinha; só depois de uns 60 min o sistema a marca para você conferir'

const round2 = (v: number) => Math.round(v * 100) / 100
const round3 = (v: number) => Math.round(v * 1000) / 1000
const round4 = (v: number) => Math.round(v * 10000) / 10000
const ehNumPositivo = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0
const soDigitos = (v: unknown): string => String(v ?? '').replace(/\D/g, '')
const ID_ENVIO = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** O pagamento vem dos botões do Ivan: forma obrigatória; dinheiro, tesouraria e PIX exigem a conta certa. Nunca assume cartão. */
export function validarPagamento(pg: unknown): { ok: true; pagamento: Pagamento } | { ok: false; erro: string } {
  if (pg === null || typeof pg !== 'object') return { ok: false, erro: 'pagamento ausente' }
  const p = pg as Record<string, unknown>
  const forma = typeof p.forma === 'string' ? p.forma : ''
  if (forma === 'sem_cartao') return { ok: true, pagamento: { forma } }
  if (forma === 'boleto') return validarBoleto(p)
  if (forma === 'dinheiro' || forma === 'tesouraria' || forma === 'pix') {
    const conta = typeof p.conta === 'string' ? p.conta.trim() : ''
    if (!conta) return { ok: false, erro: 'escolha o banco/empresa do pagamento' }
    if (!CONTAS_PERMITIDAS[forma].includes(conta)) return { ok: false, erro: 'conta de pagamento desconhecida' }
    return { ok: true, pagamento: { forma, conta } }
  }
  return { ok: false, erro: 'forma de pagamento inválida' }
}

export interface ItemValido { produto_id: string; quantidade: number; preco: number; /** O nome do produto na lista do app (só para mostrar; o robô acha o produto pelo código). */ descricao: string }

export function validarItens(v: unknown): { ok: true; itens: ItemValido[] } | { ok: false; erro: string } {
  if (!Array.isArray(v) || v.length === 0) return { ok: false, erro: 'nenhum item' }
  if (v.length > MAX_ITENS) return { ok: false, erro: `itens demais (máximo ${MAX_ITENS})` }
  const itens: ItemValido[] = []
  const vistos = new Set<string>()
  for (let i = 0; i < v.length; i++) {
    const b = v[i]
    if (b === null || typeof b !== 'object') return { ok: false, erro: `item ${i + 1} em formato inválido` }
    const c = b as Record<string, unknown>
    const produtoId = String(c.produto_id ?? '').trim()
    if (!/^\d{1,12}$/.test(produtoId)) return { ok: false, erro: `item ${i + 1}: código do produto inválido` }
    if (vistos.has(produtoId)) return { ok: false, erro: `item ${i + 1}: produto repetido (junte as quantidades numa linha)` }
    vistos.add(produtoId)
    if (!ehNumPositivo(c.quantidade) || c.quantidade > QUANTIDADE_MAXIMA || round3(c.quantidade) <= 0) return { ok: false, erro: `item ${i + 1}: quantidade inválida` }
    if (!ehNumPositivo(c.preco) || c.preco > PRECO_MAXIMO || round4(c.preco) <= 0) return { ok: false, erro: `item ${i + 1}: preço inválido` }
    const descricao = typeof c.descricao === 'string' ? c.descricao.replace(/\s+/g, ' ').trim().slice(0, 120) : ''
    itens.push({ produto_id: produtoId, quantidade: round3(c.quantidade), preco: round4(c.preco), descricao })
  }
  return { ok: true, itens }
}

/** O item como o robô do cupom lê (cupom_contrato.validar_cupom): produto, `entrada_estoque` na unidade do produto, preço por essa unidade, sem desconto. */
export const itemDoCupom = (i: ItemValido): Record<string, unknown> => ({
  descricao_cupom: i.descricao || null, sugestao_produto: { id: i.produto_id }, entrada_estoque: i.quantidade, quantidade_cupom: i.quantidade, valor_unitario: i.preco, desconto_item: 0,
})

/** O total a pagar = a soma de quantidade × preço (já arredondados como o SisChef guarda), em centavos. */
export const totalDosItens = (itens: ItemValido[]): number => round2(itens.reduce((s, i) => s + i.quantidade * i.preco, 0))

export async function tratar(corpo: Corpo, chamador: string, deps: Deps): Promise<Resultado> {
  // 1. autoriza (admin ativo) — defesa em profundidade; a RLS é a trava real.
  const u = await deps.buscarUsuario(chamador.trim().toLowerCase())
  if (!u || !u.ativo || u.papel !== 'admin') return { status: 403, corpo: { erro: 'apenas o administrador pode fazer isso' } }

  // 2. valida a entrada.
  const c: Corpo = corpo !== null && typeof corpo === 'object' ? corpo : {}
  const envioId = typeof c.envio_id === 'string' ? c.envio_id.trim() : ''
  if (!ID_ENVIO.test(envioId)) return { status: 400, corpo: { erro: 'envio sem identificador' } }
  const f = c.fornecedor !== null && typeof c.fornecedor === 'object' ? (c.fornecedor as Record<string, unknown>) : {}
  const cnpj = soDigitos(f.cnpj)
  const nome = typeof f.nome === 'string' ? f.nome.replace(/\s+/g, ' ').trim().slice(0, 120) : ''
  if (cnpj.length !== 14) return { status: 400, corpo: { erro: 'fornecedor sem CNPJ válido' } }
  if (nome === '') return { status: 400, corpo: { erro: 'fornecedor sem nome' } }
  const pg = validarPagamento(c.pagamento)
  if (!pg.ok) return { status: 400, corpo: { erro: pg.erro } }
  const it = validarItens(c.itens)
  if (!it.ok) return { status: 400, corpo: { erro: it.erro } }
  const total = totalDosItens(it.itens)
  if (!(total > 0) || total >= 100_000_000) return { status: 400, corpo: { erro: 'total da compra inválido' } }
  if (pg.pagamento.forma === 'boleto') {
    const soma = Math.round(pg.pagamento.parcelas.reduce((s, x) => s + x.valor, 0) * 100) / 100
    if (Math.abs(soma - total) > 0.01) return { status: 400, corpo: { erro: 'a soma dos boletos não bate com o total dos itens' } }
  }

  // 3. todo produto tem de existir na lista do app (o robô acha o produto pelo código no SisChef).
  const existentes = await deps.produtosExistentes(it.itens.map((i) => i.produto_id))
  const faltando = it.itens.findIndex((i) => !existentes.has(i.produto_id))
  if (faltando >= 0) return { status: 400, corpo: { erro: `item ${faltando + 1}: produto não encontrado na lista` } }

  // 3b. duplo toque / reenvio do MESMO envio (foto_path = avulsa/<envio_id>) ANTES da procura de parecidas: a linha que o 1º envio acabou de gravar é "parecida" com a compra de agora
  // (mesmo CNPJ e total), e sem esta ordem o Ivan veria um aviso falso de uma compra que é ela mesma (revisão independente do E5, achado 7).
  const fotoPath = `avulsa/${envioId.toLowerCase()}`
  if (deps.cupomDoEnvio) {
    const ja = await deps.cupomDoEnvio(fotoPath)
    if (ja) return { status: 200, corpo: { cupom_id: ja.id, resumo: 'já recebido', duplicado: true } }
  }

  // 3c. E5: já existe compra do mesmo fornecedor com o mesmo total (cupom, avulsa ou nota)? Só AVISA (409 com a frase; nada é gravado): o Ivan responde com `outra_compra: true` ou desiste.
  // Sem CNPJ/total válidos não há impressão digital (aqui sempre há: já foram validados). A consulta que falha NÃO libera: 503 em texto simples.
  const outraCompra = c.outra_compra === true
  const imp = impressaoDaCompra(cnpj, total)
  if (deps.buscarParecidas && imp && !outraCompra) {
    let achadas: Parecida[]
    try { achadas = await deps.buscarParecidas(imp) } catch {
      return { status: 503, corpo: { erro: 'Não consegui conferir se esta compra é repetida agora. Tente de novo em instantes.' } }
    }
    if (achadas.length > 0) return { status: 409, corpo: { erro: fraseDaRepetida(achadas, imp.centavos) } }
  }

  // 4. grava (PENDENTE, sem foto e sem chave fiscal). `foto_path` = avulsa/<envio_id>: o índice único dele é a trava contra duplo toque (o reenvio devolve a mesma linha).
  // Com `outra_compra`, a decisão do Ivan fica na linha (quando e quem): nenhum cadeado confere esta compra de novo.
  const cupom = await deps.inserirCupom({
    estado: 'PENDENTE', origem: 'avulsa', teste: false, foto_path: fotoPath, chave: null,
    emitente_cnpj: cnpj, emitente_nome: nome, pagamento: pg.pagamento, valor_a_pagar: total, itens: it.itens.map(itemDoCupom), motivo: null,
    ...(outraCompra ? { outra_compra_ok_em: new Date().toISOString(), outra_compra_ok_por: chamador.trim().toLowerCase() } : {}),
  })
  if (cupom.duplicado) return { status: 200, corpo: { cupom_id: cupom.id, resumo: 'já recebido', duplicado: true } }

  // 5. dispara o robô. Falha de disparo NÃO derruba o envio: a linha fica PENDENTE e o aviso diz isso (o reaper só a marca para conferência após 60 min).
  let disparoOk = false
  try { await deps.dispararLancamento(cupom.id); disparoOk = true } catch { /* fica PENDENTE; quem registra o motivo é o index.ts */ }
  return { status: 200, corpo: { cupom_id: cupom.id, resumo: disparoOk ? 'enviado para lançar' : AVISO_DISPARO_FALHOU, estado: 'PENDENTE', disparo_ok: disparoOk } }
}

