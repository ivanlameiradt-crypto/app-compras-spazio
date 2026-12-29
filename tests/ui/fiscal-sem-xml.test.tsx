import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import * as api from '../../src/lib/api'
import FiscalSemXml from '../../src/admin/FiscalSemXml'
import type { ProdutoCatalogo } from '../../src/lib/tipos'

vi.mock('../../src/lib/api')
const m = vi.mocked(api)

const CATALOGO: ProdutoCatalogo[] = [{ produto_id: 1001, nome: 'TOMATE ITALIANO OU SALADETE - INSUMOS', unidade: 'kg' }]
const FORNECEDORES = [{ cnpj: '75315333032655', razao: 'ATACADAO S.A.', fantasia: 'ATACADÃO' }]

beforeEach(() => {
  vi.resetAllMocks()
  m.catalogoProdutos.mockResolvedValue(CATALOGO)
  m.fornecedoresConhecidos.mockResolvedValue(FORNECEDORES)
  m.enviarCompraAvulsa.mockResolvedValue({ cupom_id: 'c1', resumo: 'enviado para lançar', estado: 'PENDENTE', disparo_ok: true })
})

const forma = (nome: string) => userEvent.click(screen.getByRole('button', { name: nome }))
async function escolherFornecedor() {
  await userEvent.type(screen.getByTestId('busca-fornecedor'), 'ata')
  await userEvent.click(await within(await screen.findByTestId('achados-fornecedor')).findByRole('button', { name: /ATACADÃO/ }))
}
async function fornecedorENota() {
  await escolherFornecedor()
  await userEvent.type(screen.getByTestId('sem-xml-numero'), '4521')
  fireEvent.change(screen.getByTestId('sem-xml-data'), { target: { value: '2026-11-20' } })
}
/** 10 kg de tomate a R$ 5,00 = R$ 50,00 */
async function umItem() {
  await userEvent.type(screen.getByTestId('busca-produto'), 'tomate')
  await userEvent.click(await within(await screen.findByTestId('achados')).findByRole('button'))
  await userEvent.type(screen.getByTestId('quantidade-avulsa'), '10')
  await userEvent.type(screen.getByTestId('preco-avulsa'), '5,00')
}
const preencherParcela = async (i: number, venc: string, valor: string) => {
  const linhas = screen.getAllByTestId('linha-parcela')
  fireEvent.change(within(linhas[i]).getByLabelText(`Vencimento da parcela ${i + 1}`), { target: { value: venc } })
  await userEvent.type(within(linhas[i]).getByLabelText(`Valor da parcela ${i + 1}`), valor)
}

describe('Fiscal sem XML: tela e destino', () => {
  it('abre no modo foto, troca para digitar, mostra o destino e deixa o Lançar apagado', async () => {
    render(<FiscalSemXml />)
    expect(screen.getByTestId('painel-foto')).toBeInTheDocument()
    expect(screen.getByTestId('sem-xml-destino')).toHaveTextContent('I. J. LAMEIRA SILVA')
    expect(screen.getByTestId('sem-xml-lancar')).toBeDisabled()
    await userEvent.click(screen.getByTestId('modo-digitar'))
    expect(screen.queryByTestId('painel-foto')).toBeNull()
  })

  it('a foto só é recebida: diz que a leitura automática chega em breve', async () => {
    render(<FiscalSemXml />)
    await userEvent.upload(screen.getByTestId('sem-xml-arquivo'), new File(['x'], 'nota.jpg', { type: 'image/jpeg' }))
    expect(screen.getByTestId('sem-xml-foto-recebida')).toHaveTextContent('chega em breve; preencha digitando')
  })
})

describe('Fiscal sem XML: envio', () => {
  it('boleto em 2 parcelas: digita, confirma e envia o pagamento boleto com o número da nota', async () => {
    render(<FiscalSemXml />)
    await forma('Boleto')
    await fornecedorENota()
    await umItem()
    await userEvent.click(screen.getByTestId('quantos-2'))
    expect(screen.getByTestId('sem-xml-lancar')).toBeDisabled()
    await preencherParcela(0, '2026-12-10', '20,00')
    await preencherParcela(1, '2026-12-20', '30,00')
    expect(screen.getByTestId('resumo-parcelas')).toHaveTextContent('bate')
    await waitFor(() => expect(screen.getByTestId('sem-xml-lancar')).toBeEnabled())
    await userEvent.click(screen.getByTestId('sem-xml-lancar'))
    expect(screen.getByTestId('confirmar-sem-xml')).toHaveTextContent('boleto em 2 parcelas')
    await userEvent.click(screen.getByTestId('confirmar-lancamento'))
    await waitFor(() => expect(m.enviarCompraAvulsa).toHaveBeenCalledTimes(1))
    const env = m.enviarCompraAvulsa.mock.calls[0][0]
    expect(env.pagamento).toEqual({ forma: 'boleto', parcelas: [{ vencimento: '2026-12-10', valor: 20 }, { vencimento: '2026-12-20', valor: 30 }], documento: '4521' })
    expect(env.fornecedor.cnpj).toBe('75315333032655')
    expect(env.itens).toEqual([expect.objectContaining({ produto_id: 1001, quantidade: 10, preco: 5 })])
    expect(await screen.findByTestId('resultado-sem-xml')).toHaveTextContent('Nota enviada')
  })

  it('soma dos boletos que não bate com o total bloqueia o Lançar; "Preencher o que falta" resolve', async () => {
    render(<FiscalSemXml />)
    await forma('Boleto')
    await fornecedorENota()
    await umItem()
    await userEvent.click(screen.getByTestId('quantos-2'))
    await preencherParcela(0, '2026-12-10', '20,00')
    await preencherParcela(1, '2026-12-20', '10,00')
    expect(screen.getByTestId('resumo-parcelas')).toHaveTextContent('Faltam')
    expect(screen.getByTestId('sem-xml-lancar')).toBeDisabled()
    await userEvent.click(screen.getByTestId('preencher-ultima'))
    expect(screen.getByTestId('resumo-parcelas')).toHaveTextContent('bate')
    await waitFor(() => expect(screen.getByTestId('sem-xml-lancar')).toBeEnabled())
  })

  it('PIX sem banco/empresa bloqueia; com a conta escolhida envia à vista', async () => {
    render(<FiscalSemXml />)
    await forma('PIX')
    await fornecedorENota()
    await umItem()
    expect(screen.getByTestId('sem-xml-lancar')).toBeDisabled()
    expect(screen.getByTestId('falta-forma')).toHaveTextContent('banco e a empresa do PIX')
    await userEvent.click(screen.getByRole('button', { name: /Bradesco — Spazio/ }))
    await userEvent.click(screen.getByTestId('sem-xml-lancar'))
    await userEvent.click(screen.getByTestId('confirmar-lancamento'))
    await waitFor(() => expect(m.enviarCompraAvulsa).toHaveBeenCalledTimes(1))
    expect(m.enviarCompraAvulsa.mock.calls[0][0].pagamento).toEqual({ forma: 'pix', conta: 'CONTA BANCÁRIA - BRADESCO - I J LAMEIRA - À Vista' })
  })

  it('sem o número ou a data da nota o Lançar fica apagado', async () => {
    render(<FiscalSemXml />)
    await forma('Sem financeiro')
    await escolherFornecedor()
    await umItem()
    expect(screen.getByTestId('falta-nota')).toBeInTheDocument()
    expect(screen.getByTestId('sem-xml-lancar')).toBeDisabled()
  })

  it('o servidor avisa que parece repetida: mostra o aviso e o "É outra compra" reenvia com a marca', async () => {
    m.enviarCompraAvulsa.mockRejectedValueOnce(new Error('POSSÍVEL REPETIDA: já existe uma compra igual de ontem'))
    render(<FiscalSemXml />)
    await forma('Dinheiro')
    await fornecedorENota()
    await umItem()
    await userEvent.click(screen.getByTestId('sem-xml-lancar'))
    await userEvent.click(screen.getByTestId('confirmar-lancamento'))
    expect(await screen.findByTestId('aviso-repetida-sem-xml')).toBeInTheDocument()
    await userEvent.click(screen.getByTestId('outra-compra-sem-xml'))
    await waitFor(() => expect(m.enviarCompraAvulsa).toHaveBeenCalledTimes(2))
    expect(m.enviarCompraAvulsa.mock.calls[1][0].outra_compra).toBe(true)
  })
})
