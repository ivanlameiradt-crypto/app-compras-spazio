import { leituraDaEntrada, quantidadeAntesDaConversao } from '../../src/admin/associacaoRegras'
import { freteJaNaNota } from '../../src/admin/freteRegras'

// NF 39162 da Aliança (12/12/2026): 20 rolos × 29 = 580 UN. A leitura seguinte já traz qtd = 580 e a tela multiplicava de novo (580 × 29 = 16.820).
const item = { qtd: 580, unidade_sischef: 'UN', qtd_nota: 20, unidade_nota: 'RL' }

describe('quantidadeAntesDaConversao', () => {
  it('linha que o SisChef já converteu: a conta parte da quantidade da nota', () => {
    expect(quantidadeAntesDaConversao(item, 29)).toEqual({ qtd: 20, unidade: 'RL' })
    const q = quantidadeAntesDaConversao(item, 29)
    expect(leituraDaEntrada(q.qtd, q.unidade, 29, 'UN')?.conta).toBe('20 RL × 29 = 580 UN')
  })
  it('linha ainda não convertida, sem a quantidade da nota ou com conversão 1: fica como era', () => {
    expect(quantidadeAntesDaConversao({ ...item, qtd: 20 }, 29)).toEqual({ qtd: 20, unidade: 'UN' })
    expect(quantidadeAntesDaConversao({ qtd: 580, unidade_sischef: 'UN' }, 29)).toEqual({ qtd: 580, unidade: 'UN' })
    expect(quantidadeAntesDaConversao(item, 1)).toEqual({ qtd: 580, unidade: 'UN' })
    expect(quantidadeAntesDaConversao(item, null)).toEqual({ qtd: 580, unidade: 'UN' })
  })
})

describe('freteJaNaNota', () => {
  it('o frete igual ao do arquivo da nota já está no total (tolera centavos)', () => {
    expect(freteJaNaNota(127.4, 127.4)).toBe(true)
    expect(freteJaNaNota(127.4, 127.41)).toBe(true)
  })
  it('frete pago por fora ou nota sem frete: não está', () => {
    expect(freteJaNaNota(300, 45)).toBe(false)
    expect(freteJaNaNota(300, 0)).toBe(false)
    expect(freteJaNaNota(300, null)).toBe(false)
    expect(freteJaNaNota(null, 45)).toBe(false)
  })
})
