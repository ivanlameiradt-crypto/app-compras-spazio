// Associação SUGERIDA depois da leitura da foto (OR-29, 31/12/2026): para cada item lido, qual produto do catálogo; e a forma de pagamento do fornecedor.
// Tudo aqui é SUGESTÃO: só preenche quando é confiável; na dúvida devolve vazio (com o "candidato" para o Ivan ver). Nada é lançado. Sem rede nem React.
//  - 'lembrado': a descrição lida bate (mesma "assinatura") com uma que o Ivan JÁ decidiu em nota deste fornecedor (cot_nfe_produto_lembrado); mesma unidade, sem
//    conversão de embalagem, preço por unidade entre 0,8x e 1,2x do lembrado e produto da mesma unidade. A foto não traz o CÓD. FOR: por isso a chave é a descrição.
//  - 'parecido': regra da palavra-chave (palavraChave.ts), só quando é "forte" (todas as palavras de UM produto, nenhum outro encaixa tão bem) e a unidade não discorda.
import type { ProdutoCatalogo } from '../lib/tipos'
import { unidadeNorm } from './cupomCorrigirRegras'
import { soDigitos } from './fornecedorRegras'
import { podeVirMarcada } from './notaSefazRegras'
import { sugerirPorPalavras } from './palavraChave'
import type { ItemLido } from './notaFotoRegras'
import { assinaturaDaDescricao, RAZAO_PRECO_MAX, RAZAO_PRECO_MIN, type ProdutoLembrado } from './produtoLembrado'

export type OrigemSugestao = 'lembrado' | 'parecido'
export interface SugestaoDoItem {
  /** Produto sugerido (só quando confiável); null = o Ivan escolhe. */
  produtoId: number | null
  origem: OrigemSugestao | null
  /** Unidade do produto (vai para a linha, como quando o Ivan escolhe à mão). */
  unidade: string | null
  /** Quando não deu para preencher: o produto mais provável, só para o Ivan aceitar com um toque ("Usar: X"). */
  candidato?: string
  candidatoId?: number
  candidatoUnidade?: string | null
}
const VAZIA: SugestaoDoItem = { produtoId: null, origem: null, unidade: null }

export const TEXTO_ORIGEM: Record<OrigemSugestao, string> = {
  lembrado: 'Escolhido sozinho: igual ao de compras anteriores deste fornecedor.',
  parecido: 'Escolhido sozinho: parecido com o nome que está na nota.',
}
const comoCandidato = (p: ProdutoCatalogo): Pick<SugestaoDoItem, 'candidato' | 'candidatoId' | 'candidatoUnidade'> => ({ candidato: p.nome, candidatoId: p.produto_id, candidatoUnidade: p.unidade })

/** Preço de referência do produto no catálogo: a compra mais recente na MESMA unidade do produto; sem ela = null (e então o "parecido" não preenche). */
export function precoDeReferencia(p: ProdutoCatalogo): number | null {
  const c = (p.compras ?? []).find((x) => x.preco > 0 && unidadeNorm(x.unidade) !== '' && unidadeNorm(x.unidade) === unidadeNorm(p.unidade))
  return c ? c.preco : null
}
const naFaixa = (preco: number, ref: number): boolean => preco / ref >= RAZAO_PRECO_MIN - 1e-9 && preco / ref <= RAZAO_PRECO_MAX + 1e-9

const unidadesDiferem = (a: string | null | undefined, b: string | null | undefined): boolean => {
  const x = unidadeNorm(a), y = unidadeNorm(b)
  return x !== '' && y !== '' && x !== y
}

export function sugerirProdutoDoItem(item: ItemLido, catalogo: readonly ProdutoCatalogo[], lembrados: readonly ProdutoLembrado[]): SugestaoDoItem {
  const descricao = (item.descricao ?? '').trim()
  if (descricao === '' || catalogo.length === 0) return VAZIA
  const doCatalogo = (id: number) => catalogo.find((p) => p.produto_id === id && !p.oculto) ?? null

  // 1) lembrado: descrição igual à que o Ivan já decidiu
  const assinatura = assinaturaDaDescricao(descricao)
  const iguais = assinatura === '' ? [] : lembrados.filter((l) => (l.assinaturas ?? []).includes(assinatura))
  const ids = new Set(iguais.map((l) => l.produto_id))
  if (ids.size === 1) {
    const l = iguais[0]
    const p = doCatalogo(l.produto_id)
    if (p) {
      const semConversao = iguais.every((x) => x.conversao == null || x.conversao === 1)
      const mesmaUnidadeDaNota = !!item.unidade && unidadeNorm(item.unidade) === unidadeNorm(l.unidade_nota)
      const preco = item.valor_unitario, ref = l.preco_ref
      const precoNaFaixa = preco != null && preco > 0 && ref != null && ref > 0 && preco / ref >= RAZAO_PRECO_MIN - 1e-9 && preco / ref <= RAZAO_PRECO_MAX + 1e-9
      const unidadeDoProduto = !!p.unidade && !unidadesDiferem(item.unidade, p.unidade)
      if (semConversao && mesmaUnidadeDaNota && precoNaFaixa && unidadeDoProduto) return { produtoId: p.produto_id, origem: 'lembrado', unidade: p.unidade }
      return { ...VAZIA, ...comoCandidato(p) }   // conhecido, mas algo não fecha: o Ivan confere
    }
  }
  if (ids.size > 1) return VAZIA   // decisões diferentes para a mesma descrição: não escolhe

  // 2) parecido com o nome (regra da palavra-chave)
  const s = sugerirPorPalavras(catalogo as ProdutoCatalogo[], descricao, item.unidade)
  if (!s) return VAZIA
  // "parecido" é o palpite mais fraco: exige unidade lida IGUAL à do produto, preço lido > 0 e dentro de 0,8x a 1,2x do preço de referência do produto (sem referência, não preenche)
  const p = s.produto
  const unidadeIgual = !!item.unidade && !!p.unidade && unidadeNorm(item.unidade) === unidadeNorm(p.unidade)
  const preco = item.valor_unitario
  const ref = precoDeReferencia(p)
  const precoOk = preco != null && preco > 0 && ref != null && naFaixa(preco, ref)
  if (s.forca === 'forte' && unidadeIgual && precoOk) return { produtoId: p.produto_id, origem: 'parecido', unidade: p.unidade }
  return { ...VAZIA, ...comoCandidato(p) }
}

/** Forma de pagamento sugerida: a da última nota lançada do fornecedor (padrão do banco), só boleto, dinheiro ou tesouraria (PIX e cartão nunca vêm marcados). */
export function formaSugerida(cnpj: string | null | undefined, padroes: Record<string, string> | null | undefined): 'boleto' | 'dinheiro' | 'tesouraria' | null {
  const d = soDigitos(cnpj ?? '')
  const f = d.length === 14 && padroes ? padroes[d] : null
  return f && podeVirMarcada(f) ? (f as 'boleto' | 'dinheiro' | 'tesouraria') : null
}
