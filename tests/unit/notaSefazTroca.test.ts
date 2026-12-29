// OR-16: regras puras da TROCA do produto de um item que o SisChef já associou (trocaDoItem e o que muda em pendências, ações e "o robô vai fazer").
import {
  trocaDoItem, trocaVelhaDoItem, textoDaTroca, pendenciasParaLancar, associacoesPeloRobo, itemPedeAcao, itensNoMesmoProduto, bloqueiosDaNota,
  AVISO_FALTA_CONVERSAO,
} from '../../src/admin/notaSefazRegras'
import type { AssociacaoApp, NotaSefazLista } from '../../src/lib/tipos'

const REQ = 1855900 // produto errado que o SisChef associou
const CHEDDAR = 3476001 // o certo
const item = (extra: Record<string, unknown> = {}) =>
  ({ n: 1, descricao: 'CÓD. FOR: 5 REQ. CHEDDAR - INSUMOS', qtd: 2, unidade_sischef: 'UN', produto_id: String(REQ), produto_nome: 'REQ. CHEDDAR - INSUMOS', associacao: 'sischef', ...extra })
const troca = (extra: Partial<AssociacaoApp> = {}): AssociacaoApp =>
  ({ produto_id: CHEDDAR, produto_nome: 'CHEDDAR FATIADO - INSUMOS', unidade: 'un', conversao: null, origem: 'troca', trocar_de: String(REQ), trocar_de_nome: 'REQ. CHEDDAR - INSUMOS',
    por: 'ivan@x.com', em: '2026-12-28T15:30:00', ...extra })
const nota = (d?: AssociacaoApp | null, itens = [item()]): NotaSefazLista => ({
  chave: '0'.repeat(44), emitente: 'DE MARCHI', numero: '116471', emissao: '2026-12-20', valor_nf: 10, situacao: 'na_fila', lancada_em: null, nf_sischef: null,
  itens: itens as never, ...(d ? { associacoes_app: { '1': d } } : {}),
})

describe('trocaDoItem / trocaVelhaDoItem', () => {
  it('troca com trocar_de igual ao produto atual do item vale; sem troca, não há', () => {
    expect(trocaDoItem(nota(), item() as never)).toBeNull()
    expect(trocaDoItem(nota(troca()), item() as never)?.produto_id).toBe(CHEDDAR)
    expect(trocaVelhaDoItem(nota(troca()), item() as never)).toBeNull()
  })
  it('troca velha (o produto do item mudou no SisChef) NÃO vale e é reconhecida como velha', () => {
    const n = nota(troca({ trocar_de: '999' }))
    expect(trocaDoItem(n, n.itens[0])).toBeNull()
    expect(trocaVelhaDoItem(n, n.itens[0])?.trocar_de).toBe('999')
  })
  it('decisão de outra origem ("sischef", "lista") nunca é troca; item sem produto no SisChef não tem troca', () => {
    expect(trocaDoItem(nota(troca({ origem: 'sischef' })), item() as never)).toBeNull()
    expect(trocaVelhaDoItem(nota(troca({ origem: 'lista' })), item() as never)).toBeNull()
    const semProduto = nota(troca(), [item({ produto_id: null, associacao: null })])
    expect(trocaDoItem(semProduto, semProduto.itens[0])).toBeNull()
  })
  it('o texto diz de quem para quem e quando; sem data, sai sem o parênteses', () => {
    expect(textoDaTroca(troca())).toBe('Vai trocar de REQ. CHEDDAR - INSUMOS para CHEDDAR FATIADO - INSUMOS ao lançar (você escolheu em 28/12 15:30)')
    expect(textoDaTroca(troca({ em: null }))).toBe('Vai trocar de REQ. CHEDDAR - INSUMOS para CHEDDAR FATIADO - INSUMOS ao lançar')
  })
})

describe('a troca no resto das regras (o produto que conta é o NOVO)', () => {
  it('troca completa: item confirmado, não trava o Lançar e o robô vai trocar (com o produto de antes)', () => {
    const n = nota(troca())
    expect(itemPedeAcao(n, n.itens[0])).toBe(false)
    expect(pendenciasParaLancar(n)).toEqual([])
    expect(bloqueiosDaNota(n)).toEqual([])
    const [a] = associacoesPeloRobo(n)
    expect(a).toMatchObject({ n: 1, produto_id: CHEDDAR, produto_nome: 'CHEDDAR FATIADO - INSUMOS', trocarDe: { codigo: String(REQ), nome: 'REQ. CHEDDAR - INSUMOS' } })
  })
  it('troca incompleta (nota em UN × produto em KG sem conversão): pede ação e trava o Lançar com o aviso da conversão', () => {
    const n = nota(troca({ unidade: 'kg', conversao: null }))
    expect(itemPedeAcao(n, n.itens[0])).toBe(true)
    expect(pendenciasParaLancar(n)).toHaveLength(1)
    expect(pendenciasParaLancar(n)[0]).toMatchObject({ n: 1, codigo: CHEDDAR })
    expect(bloqueiosDaNota(n)).toContain(AVISO_FALTA_CONVERSAO)
    expect(associacoesPeloRobo(n)).toEqual([])
    const com = nota(troca({ unidade: 'kg', conversao: 0.5 }))
    expect(itemPedeAcao(com, com.itens[0])).toBe(false)
    expect(bloqueiosDaNota(com)).toEqual([])
  })
  it('troca velha não trava, não pede ação e o robô não troca', () => {
    const n = nota(troca({ trocar_de: '999', unidade: 'kg' }))
    expect(itemPedeAcao(n, n.itens[0])).toBe(false)
    expect(pendenciasParaLancar(n)).toEqual([])
    expect(associacoesPeloRobo(n)).toEqual([])
  })
  it('itensNoMesmoProduto conta o produto NOVO da troca (e o antigo deixa de contar)', () => {
    const dois = [item(), item({ n: 2, produto_id: String(CHEDDAR), produto_nome: 'CHEDDAR FATIADO - INSUMOS' })]
    expect(itensNoMesmoProduto(nota(null, dois))).toEqual([])
    expect(itensNoMesmoProduto(nota(troca(), dois))).toEqual([{ produto_id: CHEDDAR, nome: 'CHEDDAR FATIADO - INSUMOS', itens: [1, 2] }])
  })
})
