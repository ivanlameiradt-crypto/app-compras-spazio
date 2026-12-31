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
    expect(s.candidatoId).toBe(4)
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
  const ref = (preco: number, unidade = 'kg') => [{ preco, data: '2026-12-01', unidade }]
  const CATP: ProdutoCatalogo[] = [
    { produto_id: 1, nome: 'TOMATE ITALIANO', unidade: 'kg', compras: ref(5) },
    { produto_id: 2, nome: 'CEBOLA', unidade: 'kg', compras: ref(4) },
    { produto_id: 3, nome: 'CEBOLA ROXA', unidade: 'kg', compras: ref(6) },
    { produto_id: 6, nome: 'QUEIJO MUSSARELA', unidade: 'kg', compras: ref(40) },
    { produto_id: 7, nome: 'ARROZ BRANCO', unidade: 'kg', compras: ref(6) },
    { produto_id: 8, nome: 'SEM REFERENCIA', unidade: 'kg' },
  ]
  it('todas as palavras de um único produto, mesma unidade e preço na faixa do último preço: preenche como "parecido"', () => {
    const s = sugerirProdutoDoItem(item({ descricao: 'TOMATE ITALIANO KG', valor_unitario: 5.4 }), CATP, [])
    expect(s).toMatchObject({ produtoId: 1, origem: 'parecido', unidade: 'kg' })
  })
  it('queijo a R$ 0,00 ou sem preço: não preenche, só oferece o produto', () => {
    const s = sugerirProdutoDoItem(item({ descricao: 'QUEIJO MUSSARELA', valor_unitario: 0 }), CATP, [])
    expect(s).toMatchObject({ produtoId: null, origem: null, candidato: 'QUEIJO MUSSARELA', candidatoId: 6 })
    expect(sugerirProdutoDoItem(item({ descricao: 'QUEIJO MUSSARELA', valor_unitario: null }), CATP, []).produtoId).toBeNull()
  })
  it('arroz a R$ 25/kg quando o normal é R$ 6: fora da faixa, não preenche', () => {
    const s = sugerirProdutoDoItem(item({ descricao: 'ARROZ BRANCO', valor_unitario: 25 }), CATP, [])
    expect(s).toMatchObject({ produtoId: null, candidato: 'ARROZ BRANCO' })
    expect(sugerirProdutoDoItem(item({ descricao: 'ARROZ BRANCO', valor_unitario: 6.2 }), CATP, []).produtoId).toBe(7)
  })
  it('nota sem unidade: "CEBOLA ROXA" não vira "CEBOLA" (nem outro produto)', () => {
    const s = sugerirProdutoDoItem(item({ descricao: 'CEBOLA ROXA', unidade: null, valor_unitario: 6 }), CATP, [])
    expect(s.produtoId).toBeNull()
    expect(s.candidato).toBe('CEBOLA ROXA')
  })
  it('produto sem preço de referência no catálogo: não preenche', () => {
    expect(sugerirProdutoDoItem(item({ descricao: 'SEM REFERENCIA', valor_unitario: 5 }), CATP, []).produtoId).toBeNull()
  })
  it('unidade da nota diferente da do produto: não preenche', () => {
    const s = sugerirProdutoDoItem(item({ descricao: 'TOMATE ITALIANO', unidade: 'CX' }), CATP, [])
    expect(s.produtoId).toBeNull()
    expect(s.candidato).toBe('TOMATE ITALIANO')
  })
  it('mais de um produto encaixando ou só em parte: não preenche', () => {
    const f = sugerirProdutoDoItem(item({ descricao: 'TOMATE CEREJA' }), CATP, [])
    expect(f.produtoId).toBeNull()
    expect(f.candidato).toBe('TOMATE ITALIANO')
  })
  it('sem descrição, catálogo vazio ou sem nada parecido: vazio, sem inventar', () => {
    expect(sugerirProdutoDoItem(item({ descricao: null }), CATP, [])).toMatchObject({ produtoId: null, origem: null })
    expect(sugerirProdutoDoItem(item({}), [], [])).toMatchObject({ produtoId: null, origem: null })
    expect(sugerirProdutoDoItem(item({ descricao: 'PARAFUSO' }), CATP, [])).toMatchObject({ produtoId: null, origem: null })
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
