// OR-16 (28/12/2026): "Editar produto" num item que o SisChef (ou o robô) já associou sozinho ao produto errado (NF 116471 De Marchi: "REQ. CHEDDAR" no lugar
// do cheddar fatiado). A escolha vira uma TROCA (api.trocarProdutoDoItem); o robô a aplica ao lançar.
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import * as api from '../../src/lib/api'
import NotaSefaz from '../../src/admin/NotaSefaz'
import type { NotaSefazLista, ProdutoCatalogo } from '../../src/lib/tipos'

vi.mock('../../src/lib/api')
const m = vi.mocked(api)

const CHAVE = '4'.repeat(44)
const REQ = 1855900
const CHEDDAR = 3476001
const MUSSARELA = 3476002
const CAT: ProdutoCatalogo[] = [
  { produto_id: REQ, nome: 'REQ. CHEDDAR - INSUMOS', unidade: 'un' },
  { produto_id: CHEDDAR, nome: 'CHEDDAR FATIADO - INSUMOS', unidade: 'un' },
  { produto_id: MUSSARELA, nome: 'MUSSARELA FATIADA - INSUMOS (KG)', unidade: 'kg' },
]
const troca = (extra: Record<string, unknown> = {}) => ({
  produto_id: CHEDDAR, produto_nome: 'CHEDDAR FATIADO - INSUMOS', unidade: 'un', conversao: null, origem: 'troca', trocar_de: String(REQ),
  trocar_de_nome: 'REQ. CHEDDAR - INSUMOS', por: 'ivan@spazio.invalid', em: '2026-12-28T15:30:00', ...extra,
})
/** A NF 116471 da De Marchi: o SisChef associou o item 1 a "REQ. CHEDDAR - INSUMOS". */
const marchi = (extra: Partial<NotaSefazLista> = {}): NotaSefazLista => ({
  chave: CHAVE, cnpj_emitente: '11111111000191', emitente: 'DE MARCHI', numero: '116471', emissao: '2026-12-20', valor_nf: 100,
  situacao: 'na_fila', lancada_em: null, nf_sischef: null, parcelas: [{ numero: '001', vencimento: '2027-01-10', valor: 100 }],
  itens: [{ n: 1, descricao: 'CÓD. FOR: 77 REQ. CHEDDAR - INSUMOS', qtd: 3, unidade_sischef: 'UN', produto_id: String(REQ), produto_nome: 'REQ. CHEDDAR - INSUMOS', associacao: 'sischef' }],
  associacoes_app: null,
  ...extra,
} as unknown as NotaSefazLista)

beforeEach(() => {
  vi.resetAllMocks()
  m.notasALancar.mockResolvedValue([])
  m.notasLancadas.mockResolvedValue([])
  m.formasPadraoPorFornecedor.mockResolvedValue({})
  m.lancamentosSeguidosEmBoleto.mockResolvedValue({})
  m.notasDescartadas.mockResolvedValue([])
  m.catalogoProdutos.mockResolvedValue(CAT)
  m.trocarProdutoDoItem.mockResolvedValue(undefined)
})
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

const abrirPainel = async () => {
  render(<NotaSefaz />)
  const painel = await screen.findByTestId('conferir')
  if (!painel.hasAttribute('open')) await userEvent.click(within(painel).getByText('Conferir itens e financeiro'))
  return within(painel)
}

describe('NotaSefaz — Editar produto: trocar o produto que o SisChef já associou (OR-16)', () => {
  it('o item que já vem associado ganha o botão "Editar produto" (e o "Editar" da conversão continua lá)', async () => {
    m.notasALancar.mockResolvedValue([marchi()])
    const painel = await abrirPainel()
    expect(await painel.findByRole('button', { name: 'Editar produto' })).toBeEnabled()
    expect(painel.getByRole('button', { name: 'Editar' })).toBeEnabled()
  })

  it('não aparece com o robô lançando a nota agora', async () => {
    m.notasALancar.mockResolvedValue([marchi({ lancamento_estado: 'lancando', lancamento_em: new Date().toISOString() } as never)])
    const painel = await abrirPainel()
    await painel.findByTestId('conferir-item')
    expect(painel.queryByRole('button', { name: 'Editar produto' })).not.toBeInTheDocument()
  })

  it('não aparece com a nota fora da fila', async () => {
    m.notasALancar.mockResolvedValue([marchi({ situacao: 'lancada' } as Partial<NotaSefazLista>)])
    render(<NotaSefaz />)
    await waitFor(() => expect(m.notasALancar).toHaveBeenCalled())
    expect(screen.queryByRole('button', { name: 'Editar produto' })).not.toBeInTheDocument()
  })

  it('escolher o produto certo grava a troca (cot_nfe_trocar_produto), com o aviso claro', async () => {
    m.notasALancar.mockResolvedValue([marchi()])
    m.trocarProdutoDoItem.mockImplementation(async () => { m.notasALancar.mockResolvedValue([marchi({ associacoes_app: { '1': troca() } as never })]) })
    const painel = await abrirPainel()
    await userEvent.click(await painel.findByRole('button', { name: 'Editar produto' }))
    expect(await painel.findByTestId('troca-aviso')).toHaveTextContent('Você vai trocar o produto que o SisChef associou (REQ. CHEDDAR - INSUMOS). Ao lançar, o robô troca no SisChef antes de lançar.')
    await userEvent.type(await painel.findByPlaceholderText('Nome, palavra-chave ou código'), 'cheddar')
    const achados = await painel.findByTestId('achados')
    expect(within(achados).queryByText('REQ. CHEDDAR - INSUMOS')).not.toBeInTheDocument() // o produto que o SisChef já tem não é oferecido
    await userEvent.click(within(achados).getByText('CHEDDAR FATIADO - INSUMOS'))
    expect(painel.queryByTestId('lembrar-descricao')).not.toBeInTheDocument() // troca não ensina palavra-chave
    await userEvent.click(painel.getByRole('button', { name: 'Confirmar a troca' }))
    await waitFor(() => expect(m.trocarProdutoDoItem).toHaveBeenCalledWith(CHAVE, 1, CHEDDAR, null))
    expect(m.associarItem).not.toHaveBeenCalled()
    expect(await painel.findByTestId('troca-resumo')).toHaveTextContent('Vai trocar de REQ. CHEDDAR - INSUMOS para CHEDDAR FATIADO - INSUMOS ao lançar (você escolheu em 28/12 15:30)')
    expect(await painel.findByTestId('item-ok')).toBeInTheDocument()
  })

  it('"Desfazer a troca" grava produto nulo e volta ao produto do SisChef', async () => {
    m.notasALancar.mockResolvedValue([marchi({ associacoes_app: { '1': troca() } as never })])
    m.trocarProdutoDoItem.mockImplementation(async () => { m.notasALancar.mockResolvedValue([marchi()]) })
    const painel = await abrirPainel()
    await userEvent.click(await painel.findByRole('button', { name: 'Desfazer a troca' }))
    await waitFor(() => expect(m.trocarProdutoDoItem).toHaveBeenCalledWith(CHAVE, 1, null, null))
    await waitFor(() => expect(painel.queryByTestId('troca-resumo')).not.toBeInTheDocument())
    expect(painel.getByRole('button', { name: 'Editar produto' })).toBeInTheDocument()
  })

  it('troca velha (o produto do item mudou no SisChef): avisa, não vale, não trava o Lançar e dá para desfazer', async () => {
    m.notasALancar.mockResolvedValue([marchi({ associacoes_app: { '1': troca({ trocar_de: '999' }) } as never })])
    const painel = await abrirPainel()
    expect(await painel.findByTestId('troca-velha')).toHaveTextContent('A troca ficou velha: o produto do item mudou no SisChef')
    expect(painel.queryByTestId('troca-resumo')).not.toBeInTheDocument()
    expect(painel.getByRole('button', { name: 'Desfazer a troca' })).toBeEnabled()
  })

  it('troca que precisa de conversão (nota em UN, produto em KG): a caixa fica aberta pedindo o número e o Lançar fica travado até informar', async () => {
    const paraKg = troca({ produto_id: MUSSARELA, produto_nome: 'MUSSARELA FATIADA - INSUMOS (KG)', unidade: 'kg', conversao: null })
    m.notasALancar.mockResolvedValue([marchi({ associacoes_app: { '1': paraKg } as never })])
    m.trocarProdutoDoItem.mockImplementation(async () => {
      m.notasALancar.mockResolvedValue([marchi({ associacoes_app: { '1': { ...paraKg, conversao: 0.5 } } as never })])
    })
    const painel = await abrirPainel()
    const campo = await painel.findByLabelText('Quanto vale 1 UN em KG?')
    expect(screen.getByRole('button', { name: 'Lançar' })).toBeDisabled()
    expect(await screen.findByTestId('lancar-travado')).toHaveTextContent('informe quanto vale 1 UN em KG')
    await userEvent.type(campo, '0,5')
    await userEvent.click(painel.getByRole('button', { name: 'Confirmar a troca' }))
    await waitFor(() => expect(m.trocarProdutoDoItem).toHaveBeenCalledWith(CHAVE, 1, MUSSARELA, 0.5))
    await waitFor(() => expect(screen.queryByTestId('lancar-travado')).not.toBeInTheDocument())
    expect(await screen.findByTestId('lancar-troca')).toHaveTextContent('trocar REQ. CHEDDAR - INSUMOS (cód. 1855900) por')
  })
})
