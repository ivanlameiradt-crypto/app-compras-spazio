import { acharFornecedor, dicaDoItem, numeroParaCampo, preencherDaLeitura, type LeituraNota } from '../../src/admin/notaFotoRegras'

const CONHECIDOS = [
  { cnpj: '75315333032655', razao: 'ATACADAO S.A.', fantasia: 'ATACADÃO' },
  { cnpj: '11222333000181', razao: 'ATACADO DO NORTE LTDA', fantasia: '' },
]
const LEITURA: LeituraNota = {
  fornecedor: 'ATACADAO S.A.', cnpj: '75315333032655', numero: '4521', data: '2026-11-20', incertos: ['data'],
  itens: [{ descricao: 'TOMATE KG', quantidade: 2.35, unidade: 'KG', valor_unitario: 4.5, valor_total: 10.58, incertos: [] }],
}

describe('numeroParaCampo', () => {
  it('usa vírgula, sem zeros sobrando, e mantém 2 casas no dinheiro', () => {
    expect(numeroParaCampo(10, 0, 3)).toBe('10')
    expect(numeroParaCampo(2.35, 0, 3)).toBe('2,35')
    expect(numeroParaCampo(5, 2, 4)).toBe('5,00')
    expect(numeroParaCampo(4.5, 2, 4)).toBe('4,50')
    expect(numeroParaCampo(1.2345, 2, 4)).toBe('1,2345')
    expect(numeroParaCampo(null)).toBe('')
  })
})

describe('acharFornecedor', () => {
  it('pelo CNPJ exato, sem conferir nome', () => {
    expect(acharFornecedor({ fornecedor: 'qualquer', cnpj: '75.315.333/0326-55' }, CONHECIDOS).fornecedor).toBe(CONHECIDOS[0])   // com pontos e barra também casa
    expect(acharFornecedor({ fornecedor: 'qualquer', cnpj: '99999999000199' }, CONHECIDOS).fornecedor).toBeNull()
    expect(acharFornecedor({ fornecedor: 'x', cnpj: '75315333032655' }, CONHECIDOS)).toEqual({ fornecedor: CONHECIDOS[0], peloNome: false })
  })
  it('pelo nome só com UM candidato; com dois ou nenhum, deixa para o usuário', () => {
    expect(acharFornecedor({ fornecedor: 'atacadao s.a.', cnpj: null }, CONHECIDOS)).toEqual({ fornecedor: CONHECIDOS[0], peloNome: true })
    expect(acharFornecedor({ fornecedor: 'atacad', cnpj: null }, CONHECIDOS).fornecedor).toBeNull()
    expect(acharFornecedor({ fornecedor: 'padaria', cnpj: null }, CONHECIDOS).fornecedor).toBeNull()
    expect(acharFornecedor({ fornecedor: null, cnpj: null }, CONHECIDOS).fornecedor).toBeNull()
  })
})

describe('preencherDaLeitura', () => {
  it('monta os textos dos campos; data vazia segue marcada; CNPJ não vira marca de tela', () => {
    const p = preencherDaLeitura({ ...LEITURA, data: null, incertos: ['data', 'cnpj'] }, CONHECIDOS)
    expect(p).toMatchObject({ numero: '4521', data: '', buscaFornecedor: '', fornecedorPeloNome: false })
    expect([...p.incertos]).toEqual(['data'])
    expect(p.itens[0]).toMatchObject({ busca: 'TOMATE KG', quantidade: '2,35', preco: '4,50' })
  })
  it('valor que não veio fica vazio', () => {
    const p = preencherDaLeitura({ ...LEITURA, itens: [{ ...LEITURA.itens[0], quantidade: null, valor_unitario: null, incertos: ['quantidade', 'valor_unitario'] }] }, CONHECIDOS)
    expect(p.itens[0]).toMatchObject({ quantidade: '', preco: '', incertos: ['quantidade', 'valor_unitario'] })
  })
})

describe('dicaDoItem', () => {
  it('mostra o que a nota diz e alerta quando a unidade difere do produto', () => {
    expect(dicaDoItem(LEITURA.itens[0], 'kg')).toEqual({ texto: 'Na nota: “TOMATE KG” · 2,35 KG · R$ 4,50 cada · total R$ 10,58', alerta: '' })
    expect(dicaDoItem({ ...LEITURA.itens[0], unidade: 'CX' }, 'kg').alerta).toMatch(/A nota diz CX e o produto entra em kg/)
    expect(dicaDoItem({ ...LEITURA.itens[0], unidade: 'UND' }, 'un').alerta).toBe('')
  })
})
