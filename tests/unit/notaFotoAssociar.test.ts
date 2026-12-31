import { formaSugerida, sugerirProdutoDoItem } from '../../src/admin/notaFotoAssociar'
import type { ItemLido } from '../../src/admin/notaFotoRegras'
import type { ProdutoLembrado } from '../../src/admin/produtoLembrado'
import type { ProdutoCatalogo } from '../../src/lib/tipos'

const CAT: ProdutoCatalogo[] = [
  { produto_id: 1, nome: 'TOMATE ITALIANO', unidade: 'kg' },
  { produto_id: 2, nome: 'CEBOLA', unidade: 'kg' },
  { produto_id: 3, nome: 'CEBOLA ROXA', unidade: 'kg' },
  { produto_id: 4, nome: 'GUARANA DIET LATA', unidade: 'un' },
  { produto_id: 5, nome: 'ESCONDIDO', unidade: 'kg', oculto: true },
]
const item = (o: Partial<ItemLido>): ItemLido => ({ descricao: 'TOMATE ITALIANO KG', quantidade: 10, unidade: 'KG', valor_unitario: 5, valor_total: 50, incertos: [], ...o })
const lemb = (o: Partial<ProdutoLembrado>): ProdutoLembrado => ({
  cod_forn: '1', unidade_nota: 'UN', produto_id: 4, produto_nome: 'GUARANA DIET LATA', unidade: 'un', conversao: null, preco_ref: 3, vezes: 2, ultima_em: null,
  assinaturas: ['GUARANA DIET LATA 350ML'], ...o,
})

describe('sugerirProdutoDoItem: lembrado de compras anteriores', () => {
  const it4 = item({ descricao: 'Guarana Diet Lata 350ml', unidade: 'UN', valor_unitario: 3.2 })
  it('descrição igual à que o Ivan já decidiu (mesma unidade, preço na faixa): preenche como "lembrado"', () => {
    const s = sugerirProdutoDoItem(it4, CAT, [lemb({})])
    expect(s).toMatchObject({ produtoId: 4, origem: 'lembrado' })
    expect(s.unidade).toBe('un')
  })
  it('preço fora da faixa 0,8x a 1,2x: não preenche, só aponta o candidato', () => {
    const s = sugerirProdutoDoItem({ ...it4, valor_unitario: 6 }, CAT, [lemb({})])
    expect(s.produtoId).toBeNull()
    expect(s.candidato).toBe('GUARANA DIET LATA')
  })
  it('sem preço lido, unidade diferente ou com conversão (caixa): não preenche', () => {
    expect(sugerirProdutoDoItem({ ...it4, valor_unitario: null }, CAT, [lemb({})]).produtoId).toBeNull()
    expect(sugerirProdutoDoItem({ ...it4, unidade: 'CX' }, CAT, [lemb({})]).produtoId).toBeNull()
    expect(sugerirProdutoDoItem(it4, CAT, [lemb({ conversao: 12 })]).produtoId).toBeNull()
  })
  it('dois produtos diferentes lembrados para a mesma descrição: não escolhe', () => {
    const s = sugerirProdutoDoItem(it4, CAT, [lemb({}), lemb({ cod_forn: '2', produto_id: 2, produto_nome: 'CEBOLA' })])
    expect(s.produtoId).toBeNull()
  })
  it('unidade do produto diferente da nota: não preenche', () => {
    expect(sugerirProdutoDoItem(it4, CAT, [lemb({ produto_id: 2 })]).produtoId).toBeNull()
  })
  it('produto lembrado que não está mais no catálogo ou está oculto: ignora', () => {
    // o lembrado some, mas o nome ainda pode parecer com um produto do catálogo: aí vale como "parecido", nunca como "lembrado"
    expect(sugerirProdutoDoItem(it4, CAT, [lemb({ produto_id: 99 })]).origem).not.toBe('lembrado')
    expect(sugerirProdutoDoItem(it4, CAT, [lemb({ produto_id: 5 })]).origem).not.toBe('lembrado')
    expect(sugerirProdutoDoItem(item({ descricao: 'ITEM SEM PARECIDO', unidade: 'KG' }), CAT, [lemb({ produto_id: 5, assinaturas: ['ITEM SEM PARECIDO'] })]).produtoId).toBeNull()
  })
})

describe('sugerirProdutoDoItem: parecido com o nome', () => {
  it('todas as palavras de um único produto: preenche como "parecido"', () => {
    const s = sugerirProdutoDoItem(item({ descricao: 'TOMATE ITALIANO KG' }), CAT, [])
    expect(s).toMatchObject({ produtoId: 1, origem: 'parecido', unidade: 'kg' })
  })
  it('mais de um produto encaixa por igual ou só em parte: não preenche, mostra o candidato', () => {
    const s = sugerirProdutoDoItem(item({ descricao: 'CEBOLA ROXA GRANDE' }), CAT, [])
    expect(s.produtoId).toBe(3)   // ROXA só em CEBOLA ROXA: forte
    const f = sugerirProdutoDoItem(item({ descricao: 'TOMATE CEREJA' }), CAT, [])
    expect(f.produtoId).toBeNull()
    expect(f.candidato).toBe('TOMATE ITALIANO')
  })
  it('unidade da nota diferente da do produto: não preenche', () => {
    const s = sugerirProdutoDoItem(item({ descricao: 'TOMATE ITALIANO', unidade: 'CX' }), CAT, [])
    expect(s.produtoId).toBeNull()
    expect(s.candidato).toBe('TOMATE ITALIANO')
  })
  it('sem descrição, catálogo vazio ou sem nada parecido: vazio, sem inventar', () => {
    expect(sugerirProdutoDoItem(item({ descricao: null }), CAT, [])).toMatchObject({ produtoId: null, origem: null })
    expect(sugerirProdutoDoItem(item({}), [], [])).toMatchObject({ produtoId: null, origem: null })
    expect(sugerirProdutoDoItem(item({ descricao: 'PARAFUSO' }), CAT, [])).toMatchObject({ produtoId: null, origem: null })
  })
})

describe('formaSugerida', () => {
  it('usa a forma da última nota do fornecedor só se for boleto, dinheiro ou tesouraria', () => {
    expect(formaSugerida('75315333032655', { '75315333032655': 'boleto' })).toBe('boleto')
    expect(formaSugerida('75.315.333/0326-55', { '75315333032655': 'tesouraria' })).toBe('tesouraria')
    expect(formaSugerida('75315333032655', { '75315333032655': 'pix:itau|ij' })).toBeNull()
    expect(formaSugerida('75315333032655', {})).toBeNull()
    expect(formaSugerida(null, { x: 'boleto' })).toBeNull()
  })
})
