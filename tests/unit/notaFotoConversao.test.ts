import { aplicarFator, avisoDoFatorUm, nomeDaUnidade, problemaDoFator, fraseDaNota, modoDaEntrada, situacaoDaEntrada, somaDaNotaLida, sugestaoDeFator } from '../../src/admin/notaFotoConversao'
import type { ItemLido } from '../../src/admin/notaFotoRegras'
import type { ProdutoCatalogo } from '../../src/lib/tipos'

const KG: ProdutoCatalogo = { produto_id: 1, nome: 'NUGGET SUPREME (KG)', unidade: 'kg' }
const UN: ProdutoCatalogo = { produto_id: 2, nome: 'GUARANA LATA', unidade: 'un' }
const SEM: ProdutoCatalogo = { produto_id: 3, nome: 'NOVO', unidade: null }
const item = (o: Partial<ItemLido> = {}): ItemLido => ({ descricao: 'NUGGET SUPREME', quantidade: 4, unidade: 'CX', valor_unitario: 100, valor_total: 400, incertos: [], ...o })

describe('modoDaEntrada', () => {
  it('mesma unidade: não pede fator', () => expect(modoDaEntrada(item({ unidade: 'KG' }), KG)).toBe('mesma'))
  it('"UND" e "UN" são a mesma unidade', () => expect(modoDaEntrada(item({ unidade: 'UND' }), UN)).toBe('mesma'))
  it('4 CX para um produto em kg: pede o fator (o caso do nugget)', () => expect(modoDaEntrada(item(), KG)).toBe('fator'))
  it('nota sem unidade: pede o fator', () => expect(modoDaEntrada(item({ unidade: null }), KG)).toBe('fator'))
  it('sem quantidade lida, sem preço, ou produto sem unidade: o Ivan digita já na unidade do estoque', () => {
    expect(modoDaEntrada(item({ quantidade: null }), KG)).toBe('direta')
    expect(modoDaEntrada(item({ valor_unitario: null, valor_total: null }), KG)).toBe('direta')
    expect(modoDaEntrada(item(), SEM)).toBe('direta')
  })
})

describe('aplicarFator', () => {
  it('4 CX × 2,5 kg = 10 kg, e o total do item não muda (R$ 100 por CX → R$ 40 por kg)', () => {
    expect(aplicarFator(item(), 2.5)).toEqual({ quantidade: '10', preco: '40,00', entra: 10 })
  })
  it('sem preço unitário, usa o total da linha', () => {
    expect(aplicarFator(item({ valor_unitario: null }), 2.5)?.preco).toBe('40,00')
  })
  it('sem quantidade ou sem preço: null', () => {
    expect(aplicarFator(item({ quantidade: null }), 2)).toBeNull()
    expect(aplicarFator(item({ valor_unitario: null, valor_total: null }), 2)).toBeNull()
  })
})

describe('sugestaoDeFator', () => {
  it('tira do nome: "C/12" → 12', () => expect(sugestaoDeFator(item({ descricao: 'REFRIG LATA C/12' }), UN)?.fator).toBe(12))
  it('sem número claro no nome: nada', () => expect(sugestaoDeFator(item(), KG)).toBeNull())
})

describe('situacaoDaEntrada', () => {
  const pre = (c: { produtoId: number; fator: number | null } | undefined, p: ProdutoCatalogo | null, l = item()) => situacaoDaEntrada(l, p, c, p?.produto_id ?? null)
  it('sem leitura (item digitado): não se aplica', () => expect(situacaoDaEntrada(undefined, KG, undefined, 1)).toBe('nao_se_aplica'))
  it('sem produto: espera o produto', () => expect(pre(undefined, null)).toBe('sem_produto'))
  it('mesma unidade: ok sem confirmar', () => expect(pre(undefined, KG, item({ unidade: 'KG' }))).toBe('mesma'))
  it('CX para kg: pendente até confirmar; confirmação de OUTRO produto não vale', () => {
    expect(pre(undefined, KG)).toBe('pendente')
    expect(pre({ produtoId: 1, fator: 2.5 }, KG)).toBe('confirmada')
    expect(pre({ produtoId: 99, fator: 2.5 }, KG)).toBe('pendente')
  })
  it('direta: só confirmada com fator null', () => {
    const l = item({ quantidade: null })
    expect(pre(undefined, KG, l)).toBe('pendente')
    expect(pre({ produtoId: 1, fator: null }, KG, l)).toBe('confirmada')
  })
})

describe('fraseDaNota e somaDaNotaLida', () => {
  it('"Nota: 4 CX"', () => expect(fraseDaNota(item())).toBe('Nota: 4 CX'))
  it('sem unidade ou sem quantidade', () => {
    expect(fraseDaNota(item({ unidade: null }))).toBe('Nota: 4 (sem unidade)')
    expect(fraseDaNota(item({ quantidade: null }))).toBe('Nota: quantidade não lida')
  })
  it('soma o que a nota diz de cada item (para conferência); item sem total lido = null', () => {
    expect(somaDaNotaLida([item(), item({ valor_total: 50.5 })])).toBe(450.5)
    expect(somaDaNotaLida([item(), item({ valor_total: null })])).toBeNull()
    expect(somaDaNotaLida([])).toBeNull()
  })
})

describe('fator pequeno demais e aviso do 1', () => {
  it('fator abaixo de 0,001 ou quantidade que arredonda a zero: recusa com frase clara', () => {
    expect(problemaDoFator(item(), 0.0005)).toMatch(/menor valor/i)
    expect(problemaDoFator(item({ quantidade: 0.4 }), 0.001)).toBe('Esse valor deixa a quantidade em zero.')
    expect(problemaDoFator(item(), 2.5)).toBeNull()
    expect(aplicarFator(item({ quantidade: 0.4 }), 0.001)).toBeNull()
  })
  it('aviso do 1 não diz que grava nada', () => {
    const a = avisoDoFatorUm(1, 'CX', 'kg') as string
    expect(a).toContain('1 CX = 1 KG')
    expect(a).not.toMatch(/grava|próximas|SisChef/i)
    expect(avisoDoFatorUm(2, 'CX', 'kg')).toBeNull()
  })
  it('nome da unidade por extenso', () => {
    expect(nomeDaUnidade('CX')).toBe('caixa')
    expect(nomeDaUnidade('XYZ')).toBe('XYZ')
  })
})
