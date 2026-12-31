// Conversão de ENTRADA NO ESTOQUE para os itens lidos da foto (OR-29, 31/12/2026). A compra avulsa (enviar-compra-avulsa) recebe a quantidade JÁ na unidade do estoque e o preço por essa
// unidade (o servidor não converte): então a tela converte antes de enviar, com a MESMA régua do lançamento de nota (associacaoRegras: parseConversao, embalagemPeloNome, pesoPeloNome,
// leituraDaEntrada). Ex.: nota "4 CX", produto em kg, 1 CX = 2,5 kg → entram 10 kg, a R$ 40,00 o kg (o total do item não muda). Sem React nem rede.
import { embalagemPeloNome, pesoPeloNome } from './associacaoRegras'
import { unidadeNorm } from './cupomCorrigirRegras'
import { numeroParaCampo, type ItemLido } from './notaFotoRegras'
import { ehEmbalagemContada } from '../lib/unidadesDaLista'
import type { ProdutoCatalogo } from '../lib/tipos'

/** 'mesma' = nota e estoque na mesma unidade (nada a converter); 'fator' = a nota está em outra unidade (CX → kg): o Ivan confirma quanto vale 1 unidade da nota; 'direta' = não dá para calcular
 *  (quantidade ou preço não lidos, ou produto sem unidade): o Ivan digita a quantidade já na unidade do estoque e confirma. */
export type ModoEntrada = 'mesma' | 'fator' | 'direta'
export type SituacaoEntrada = 'nao_se_aplica' | 'sem_produto' | 'mesma' | 'pendente' | 'confirmada'
/** O que o Ivan confirmou para um item: o produto e o fator (null = a quantidade digitada já está na unidade do estoque). */
export interface ConfirmacaoEntrada { produtoId: number; fator: number | null }

export function modoDaEntrada(lido: ItemLido, produto: Pick<ProdutoCatalogo, 'unidade'>): ModoEntrada {
  if (!produto.unidade || !produto.unidade.trim()) return 'direta'
  const semPreco = lido.valor_unitario == null && lido.valor_total == null
  if (lido.quantidade == null || !(lido.quantidade > 0) || semPreco) return 'direta'
  const nota = unidadeNorm(lido.unidade)
  return nota !== '' && nota === unidadeNorm(produto.unidade) ? 'mesma' : 'fator'
}

export function situacaoDaEntrada(lido: ItemLido | undefined, produto: ProdutoCatalogo | null, conf: ConfirmacaoEntrada | undefined, produtoIdDaLinha: number | null): SituacaoEntrada {
  if (!lido) return 'nao_se_aplica'
  if (!produto || produtoIdDaLinha === null) return 'sem_produto'
  const modo = modoDaEntrada(lido, produto)
  if (modo === 'mesma') return 'mesma'
  const vale = conf !== undefined && conf.produtoId === produtoIdDaLinha && (modo === 'fator' ? conf.fator !== null : conf.fator === null)
  return vale ? 'confirmada' : 'pendente'
}

/** Menor fator (e menor quantidade que entra) aceito: abaixo disso a quantidade arredonda a zero. */
export const FATOR_MINIMO = 0.001
/** Por que este fator não vale (frase para o Ivan), ou null. */
export function problemaDoFator(lido: ItemLido, fator: number): string | null {
  if (fator < FATOR_MINIMO) return 'O menor valor aceito é 0,001.'
  return aplicarFator(lido, fator) === null && lido.quantidade != null ? 'Esse valor deixa a quantidade em zero.' : null
}
/** O "1" entre unidades diferentes: só pede para conferir (nada é gravado para as próximas notas). */
export function avisoDoFatorUm(fator: number | null, unidadeNota: string | null | undefined, unidadeEstoque: string | null | undefined): string | null {
  if (fator !== 1) return null
  const a = (unidadeNota ?? '').trim().toUpperCase() || 'unidade da nota', b = (unidadeEstoque ?? '').trim().toUpperCase() || 'unidade do estoque'
  return `Confira: 1 ${a} = 1 ${b}. É isso mesmo?`
}
const POR_EXTENSO: Record<string, string> = { CX: 'caixa', UN: 'unidade', UND: 'unidade', PCT: 'pacote', FD: 'fardo', SC: 'saco', LT: 'lata', GF: 'garrafa', PC: 'peça' }
export const nomeDaUnidade = (u: string | null | undefined): string => POR_EXTENSO[(u ?? '').trim().toUpperCase()] ?? (u ?? '').trim()

/** Quantidade, preço e total que entram no estoque com o fator confirmado. O preço sai do unitário lido (ou do total da linha ÷ quantidade) dividido pelo fator; o total do item não muda. */
export function aplicarFator(lido: ItemLido, fator: number): { quantidade: string; preco: string; entra: number } | null {
  const q = lido.quantidade
  if (q == null || !(q > 0) || !(fator > 0)) return null
  const unitario = lido.valor_unitario != null && lido.valor_unitario > 0 ? lido.valor_unitario : lido.valor_total != null && lido.valor_total > 0 ? lido.valor_total / q : null
  if (unitario == null) return null
  const entra = Math.round(q * fator * 1000) / 1000
  if (!(entra >= FATOR_MINIMO) || fator < FATOR_MINIMO) return null
  return { quantidade: numeroParaCampo(entra, 0, 3), preco: numeroParaCampo(unitario / fator, 2, 4), entra }
}

/** O número que o nome da nota sugere (só sugestão; o Ivan confere): embalagem ("C/12", "500 UND") ou peso (nota em UN e "395G" → 0,395 kg, só para produto em kg). */
export function sugestaoDeFator(lido: ItemLido, produto: Pick<ProdutoCatalogo, 'unidade'>): { fator: number; trecho: string } | null {
  if (ehEmbalagemContada(produto.unidade)) return null
  const e = embalagemPeloNome(lido.descricao, lido.unidade)
  if (e) return e
  if (unidadeNorm(produto.unidade) === 'kg') { const p = pesoPeloNome(lido.descricao, lido.unidade); if (p) return { fator: p.kg, trecho: p.trecho } }
  return null
}

/** "Nota: 4 CX" — o que a nota diz do item, para comparar com o que entra no estoque. */
export function fraseDaNota(lido: ItemLido): string {
  if (lido.quantidade == null) return 'Nota: quantidade não lida'
  const q = numeroParaCampo(lido.quantidade, 0, 3)
  return `Nota: ${q} ${lido.unidade ? lido.unidade.trim().toUpperCase() : '(sem unidade)'}`
}

/** A soma do que a NOTA diz de cada item (valor_total lido), só para conferir com a soma dos itens confirmados; qualquer item sem total lido = null (sem conferência). */
export function somaDaNotaLida(itens: readonly ItemLido[]): number | null {
  if (itens.length === 0 || itens.some((i) => i.valor_total == null || !(i.valor_total > 0))) return null
  return Math.round(itens.reduce((s, i) => s + (i.valor_total as number), 0) * 100) / 100
}
