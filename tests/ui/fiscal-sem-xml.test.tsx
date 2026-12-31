import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import * as api from '../../src/lib/api'
import FiscalSemXml from '../../src/admin/FiscalSemXml'
import type { ProdutoCatalogo } from '../../src/lib/tipos'
import type { ItemLido } from '../../src/admin/notaFotoRegras'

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

  it('sem foto escolhida não mostra leitura nem aviso', () => {
    render(<FiscalSemXml />)
    expect(screen.queryByTestId('sem-xml-lendo')).toBeNull()
    expect(screen.queryByTestId('sem-xml-avisos')).toBeNull()
  })
})

const LEITURA_BOA = {
  ok: true as const, foto_ruim: false, usadas_hoje: 1, limite_dia: 40, avisos: [] as string[],
  leitura: { fornecedor: 'ATACADAO S.A.', cnpj: '75315333032655', numero: '4521', data: '2026-11-20', incertos: [] as never[],
    itens: [{ descricao: 'TOMATE ITALIANO KG', quantidade: 10, unidade: 'KG', valor_unitario: 5, valor_total: 50, incertos: [] as never[] }] },
}
const foto = (nome = 'nota.jpg') => new File(['x'], nome, { type: 'image/jpeg' })

describe('Fiscal sem XML: leitura da foto por IA (OR-28)', () => {
  it('mostra "Lendo a nota…" e depois preenche fornecedor, número, data e item, sem lançar nada', async () => {
    let soltar: (v: typeof LEITURA_BOA) => void = () => undefined
    m.lerNotaPorFoto.mockReturnValue(new Promise((r) => { soltar = r }))
    render(<FiscalSemXml />)
    await userEvent.upload(screen.getByTestId('sem-xml-arquivo'), foto())
    expect(await screen.findByTestId('sem-xml-lendo')).toHaveTextContent('Lendo a nota…')
    soltar(LEITURA_BOA)
    expect(await screen.findByTestId('sem-xml-foto-recebida')).toHaveTextContent('Confira tudo abaixo')
    expect(screen.getByTestId('fornecedor-escolhido')).toHaveTextContent('ATACADÃO')
    expect(screen.getByTestId('sem-xml-numero')).toHaveValue('4521')
    expect(screen.getByTestId('sem-xml-data')).toHaveValue('2026-11-20')
    expect(screen.getByTestId('busca-produto')).toHaveValue('TOMATE ITALIANO KG')
    expect(screen.getByTestId('dica-nota')).toHaveTextContent('Na nota: “TOMATE ITALIANO KG” · 10 KG · R$ 5,00 cada · total R$ 50,00')
    expect(screen.getByTestId('dica-escolher')).toBeInTheDocument()
    expect(screen.getByTestId('sem-xml-lancar')).toBeDisabled()
    expect(m.enviarCompraAvulsa).not.toHaveBeenCalled()
  })

  it('escolhido o produto, a quantidade e o preço lidos já estão nos campos, e o envio continua o de sempre', async () => {
    m.lerNotaPorFoto.mockResolvedValue(LEITURA_BOA)
    render(<FiscalSemXml />)
    await userEvent.upload(screen.getByTestId('sem-xml-arquivo'), foto())
    await screen.findByTestId('sem-xml-foto-recebida')
    await userEvent.click(await within(await screen.findByTestId('achados')).findByRole('button'))
    expect(screen.getByTestId('quantidade-avulsa')).toHaveValue('10')
    expect(screen.getByTestId('preco-avulsa')).toHaveValue('5,00')
    await forma('Dinheiro')
    await waitFor(() => expect(screen.getByTestId('sem-xml-lancar')).toBeEnabled())
    await userEvent.click(screen.getByTestId('sem-xml-lancar'))
    await userEvent.click(screen.getByTestId('confirmar-lancamento'))
    await waitFor(() => expect(m.enviarCompraAvulsa).toHaveBeenCalledTimes(1))
    expect(m.enviarCompraAvulsa.mock.calls[0][0].itens).toEqual([expect.objectContaining({ produto_id: 1001, quantidade: 10, preco: 5 })])
  })

  it('foto ruim: avisa campo a campo, deixa o campo vazio em amarelo e oferece bater outra foto', async () => {
    m.lerNotaPorFoto.mockResolvedValue({
      ...LEITURA_BOA, foto_ruim: true,
      avisos: ['Não consegui ler a data.', 'O valor unitário do item 1 está ilegível.', 'A foto está difícil de ler. Bata outra.'],
      leitura: { ...LEITURA_BOA.leitura, data: null, incertos: ['data' as const], itens: [{ ...LEITURA_BOA.leitura.itens[0], valor_unitario: null, incertos: ['valor_unitario' as const] }] },
    })
    render(<FiscalSemXml />)
    await userEvent.upload(screen.getByTestId('sem-xml-arquivo'), foto('ruim.jpg'))
    expect(await screen.findByTestId('sem-xml-foto-ruim')).toHaveTextContent('Bata outra foto')
    expect(screen.getByTestId('sem-xml-avisos')).toHaveTextContent('Não consegui ler a data.')
    expect(screen.getByTestId('sem-xml-avisos')).toHaveTextContent('O valor unitário do item 1 está ilegível.')
    expect(screen.getByTestId('sem-xml-data')).toHaveValue('')
    expect(screen.getByTestId('sem-xml-data').closest('label')).toHaveClass('campo-incerto')
    expect(screen.getByTestId('sem-xml-numero').closest('label')).not.toHaveClass('campo-incerto')
    expect(screen.getByTestId('dica-incerto')).toHaveTextContent('Não consegui ler o valor unitário')
    expect(screen.getByTestId('sem-xml-bater-outra')).toBeInTheDocument()
    expect(screen.getByTestId('sem-xml-lancar')).toBeDisabled()
    // digitar a data tira a marca amarela
    fireEvent.change(screen.getByTestId('sem-xml-data'), { target: { value: '2026-11-20' } })
    expect(screen.getByTestId('sem-xml-data').closest('label')).not.toHaveClass('campo-incerto')
  })

  it('fornecedor que o app não conhece: não escolhe sozinho, deixa o nome lido na busca', async () => {
    m.lerNotaPorFoto.mockResolvedValue({ ...LEITURA_BOA, leitura: { ...LEITURA_BOA.leitura, fornecedor: 'PADARIA DO ZE', cnpj: null } })
    render(<FiscalSemXml />)
    await userEvent.upload(screen.getByTestId('sem-xml-arquivo'), foto())
    await screen.findByTestId('sem-xml-foto-recebida')
    expect(screen.queryByTestId('fornecedor-escolhido')).toBeNull()
    expect(screen.getByTestId('busca-fornecedor')).toHaveValue('PADARIA DO ZE')
  })

  it('fornecedor achado só pelo nome: pede para conferir', async () => {
    m.lerNotaPorFoto.mockResolvedValue({ ...LEITURA_BOA, leitura: { ...LEITURA_BOA.leitura, fornecedor: 'Atacadao', cnpj: null } })
    render(<FiscalSemXml />)
    await userEvent.upload(screen.getByTestId('sem-xml-arquivo'), foto())
    expect(await screen.findByTestId('sem-xml-conferir-fornecedor')).toHaveTextContent('Confira')
  })

  it('unidade da nota diferente da do produto: alerta para conferir quantidade e preço', async () => {
    m.lerNotaPorFoto.mockResolvedValue({ ...LEITURA_BOA, leitura: { ...LEITURA_BOA.leitura, itens: [{ ...LEITURA_BOA.leitura.itens[0], unidade: 'CX' }] } })
    render(<FiscalSemXml />)
    await userEvent.upload(screen.getByTestId('sem-xml-arquivo'), foto())
    await userEvent.click(await within(await screen.findByTestId('achados')).findByRole('button'))
    expect(screen.getByTestId('dica-unidade')).toHaveTextContent('A nota diz CX e o produto entra em kg')
  })

  it('limite diário estourado: mostra a mensagem simples e cai no modo digitar', async () => {
    m.lerNotaPorFoto.mockRejectedValue(new Error('O limite diário de leituras por foto foi atingido; digite a nota.'))
    render(<FiscalSemXml />)
    await userEvent.upload(screen.getByTestId('sem-xml-arquivo'), foto())
    expect(await screen.findByTestId('leitura-erro')).toHaveTextContent('limite diário de leituras por foto foi atingido; digite a nota.')
    expect(screen.queryByTestId('painel-foto')).toBeNull()
    expect(screen.getByTestId('sem-xml-numero')).toHaveValue('')
    await fornecedorENota()   // dá para digitar normalmente
    expect(screen.getByTestId('sem-xml-numero')).toHaveValue('4521')
  })

  it('limite estourado: a mensagem tem "digite a nota" uma vez só', async () => {
    m.lerNotaPorFoto.mockRejectedValue(new Error('O limite diário de leituras por foto foi atingido; digite a nota.'))
    render(<FiscalSemXml />)
    await userEvent.upload(screen.getByTestId('sem-xml-arquivo'), foto())
    const texto = (await screen.findByTestId('leitura-erro')).textContent ?? ''
    expect(texto.match(/digit/gi)).toHaveLength(1)
  })

  it('leitura nova que falha tira o que a anterior preencheu, mas não o que o usuário mexeu; voltar a "Bater a foto" limpa o erro', async () => {
    m.lerNotaPorFoto.mockResolvedValueOnce(LEITURA_BOA).mockRejectedValueOnce(new Error('A leitura por foto está ocupada agora; tente de novo daqui a pouco ou digite.'))
    render(<FiscalSemXml />)
    await userEvent.upload(screen.getByTestId('sem-xml-arquivo'), foto())
    await screen.findByTestId('sem-xml-foto-recebida')
    await userEvent.type(screen.getByTestId('sem-xml-numero'), '9')   // o usuário mexeu no número: 45219 fica
    await userEvent.upload(screen.getByTestId('sem-xml-arquivo'), foto('outra.jpg'))
    expect(await screen.findByTestId('leitura-erro')).toBeInTheDocument()
    expect(screen.getByTestId('sem-xml-numero')).toHaveValue('45219')
    expect(screen.getByTestId('sem-xml-data')).toHaveValue('')
    expect(screen.queryByTestId('fornecedor-escolhido')).toBeNull()
    expect(screen.getByTestId('busca-produto')).toHaveValue('')
    expect(screen.queryByTestId('dica-item')).toBeNull()
    await userEvent.click(screen.getByTestId('modo-foto'))
    expect(screen.queryByTestId('leitura-erro')).toBeNull()
  })

  it('foto ruim nova no lugar de uma boa: não sobra a leitura anterior', async () => {
    m.lerNotaPorFoto.mockResolvedValueOnce(LEITURA_BOA).mockResolvedValueOnce({ ...LEITURA_BOA, foto_ruim: true, avisos: ['Não consegui ler nenhum item da nota.'], leitura: { fornecedor: null, cnpj: null, numero: null, data: null, incertos: ['numero' as const, 'data' as const], itens: [] } })
    render(<FiscalSemXml />)
    await userEvent.upload(screen.getByTestId('sem-xml-arquivo'), foto())
    await screen.findByTestId('sem-xml-foto-recebida')
    await userEvent.upload(screen.getByTestId('sem-xml-arquivo'), foto('b.jpg'))
    await screen.findByTestId('sem-xml-foto-ruim')
    expect(screen.getByTestId('sem-xml-numero')).toHaveValue('')
    expect(screen.getByTestId('busca-produto')).toHaveValue('')
    expect(screen.queryByTestId('fornecedor-escolhido')).toBeNull()
  })

  it('revisor de design: botão grande em português, aba "Foto da nota", faixa "Lendo a nota…" e dica da data', async () => {
    let soltar: (v: typeof LEITURA_BOA) => void = () => undefined
    m.lerNotaPorFoto.mockReturnValue(new Promise((r) => { soltar = r }))
    render(<FiscalSemXml />)
    expect(screen.getByTestId('modo-foto')).toHaveTextContent('Foto da nota')
    const botao = screen.getByTestId('sem-xml-botao-arquivo')
    expect(botao).toHaveClass('botao-arquivo')
    expect(botao).toHaveTextContent('Tirar foto ou escolher arquivo')
    const entrada = screen.getByTestId('sem-xml-arquivo')
    expect(entrada).toHaveAttribute('capture', 'environment')
    expect(entrada).toHaveAttribute('accept', 'image/*,application/pdf')
    expect(botao).toContainElement(entrada)
    expect(screen.getByTestId('sem-xml-dica-data')).toHaveTextContent('dia/mês/ano')
    await userEvent.upload(entrada, foto())
    const faixa = await screen.findByTestId('sem-xml-lendo')
    expect(faixa).toHaveClass('lendo-nota')
    expect(faixa.querySelector('.lendo-nota-giro')).not.toBeNull()
    soltar(LEITURA_BOA)
    await screen.findByTestId('sem-xml-foto-recebida')
    expect(screen.queryByTestId('sem-xml-dica-data')).toBeNull()
  })

  it('valor unitário duvidoso do item fica amarelo como a data; foto ruim tem "Bater outra foto" e "Digitar a nota" separados', async () => {
    m.lerNotaPorFoto.mockResolvedValue({
      ...LEITURA_BOA, foto_ruim: true, avisos: ['x'],
      leitura: { ...LEITURA_BOA.leitura, data: null, incertos: ['data' as const], itens: [{ ...LEITURA_BOA.leitura.itens[0], valor_unitario: null, incertos: ['valor_unitario' as const] }] },
    })
    render(<FiscalSemXml />)
    await userEvent.upload(screen.getByTestId('sem-xml-arquivo'), foto())
    await screen.findByTestId('sem-xml-foto-ruim')
    expect(screen.getByTestId('sem-xml-dica-data')).toHaveTextContent('Não consegui ler a data')
    await userEvent.click(await within(await screen.findByTestId('achados')).findByRole('button'))
    expect(screen.getByTestId('preco-avulsa').closest('label')).toHaveClass('campo-incerto')
    expect(screen.getByTestId('quantidade-avulsa').closest('label')).not.toHaveClass('campo-incerto')
    expect(screen.getByTestId('sem-xml-bater-outra')).toHaveTextContent('Bater outra foto')
    await userEvent.click(screen.getByTestId('sem-xml-digitar-nota'))
    expect(screen.queryByTestId('painel-foto')).toBeNull()
  })

  it('o PDF também vai para a leitura', async () => {
    m.lerNotaPorFoto.mockResolvedValue(LEITURA_BOA)
    render(<FiscalSemXml />)
    await userEvent.upload(screen.getByTestId('sem-xml-arquivo'), new File(['x'], 'nota.pdf', { type: 'application/pdf' }))
    await screen.findByTestId('sem-xml-foto-recebida')
    expect(m.lerNotaPorFoto.mock.calls[0][0].type).toBe('application/pdf')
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

describe('Fiscal sem XML: associação sugerida depois da leitura (OR-29)', () => {
  const kg = (preco: number) => [{ preco, data: '2026-12-01', unidade: 'kg' }]
  const CAT3: ProdutoCatalogo[] = [
    { produto_id: 1001, nome: 'TOMATE ITALIANO OU SALADETE - INSUMOS', unidade: 'kg' },
    { produto_id: 2001, nome: 'CEBOLA', unidade: 'kg', compras: kg(4) },
    { produto_id: 2002, nome: 'CEBOLA ROXA', unidade: 'kg', compras: kg(6) },
    { produto_id: 3001, nome: 'GUARANA DIET LATA', unidade: 'un' },
    { produto_id: 1002, nome: 'TOMATE CEREJA', unidade: 'kg', compras: kg(9) },
    { produto_id: 4001, nome: 'ARROZ BRANCO', unidade: 'kg', compras: kg(6) },
  ]
  const lembrado = { cod_forn: '77', unidade_nota: 'UN', produto_id: 3001, produto_nome: 'GUARANA DIET LATA', unidade: 'un', conversao: null, preco_ref: 3, vezes: 2, ultima_em: null, assinaturas: ['GUARANA DIET LATA 350ML'] }
  const lido = (descricao: string, unidade: string | null, preco: number | null) => ({ descricao, quantidade: 2, unidade, valor_unitario: preco, valor_total: preco === null ? null : preco * 2, incertos: [] as never[] })
  const LEITURA_3 = {
    ...LEITURA_BOA,
    leitura: { ...LEITURA_BOA.leitura, itens: [
      { ...lido('Guarana Diet Lata 350ml', 'UN', 3.2), quantidade: 12 },
      lido('CEBOLA', 'KG', 4.2),
      lido('TOMATE CEREJA BANDEJA', 'CX', 9),
      lido('ARROZ BRANCO', 'KG', 25),
    ] },
  }
  const preparar = (leitura: Awaited<ReturnType<typeof api.lerNotaPorFoto>> = LEITURA_3, padroes: Record<string, string> = {}) => {
    m.catalogoProdutos.mockResolvedValue(CAT3)
    m.produtoLembradoDoFornecedor.mockResolvedValue([lembrado])
    m.formasPadraoPorFornecedor.mockResolvedValue(padroes)
    m.lerNotaPorFoto.mockResolvedValue(leitura)
  }
  const enviarFoto = async () => { render(<FiscalSemXml />); await userEvent.upload(screen.getByTestId('sem-xml-arquivo'), foto()); await screen.findByTestId('sem-xml-foto-recebida') }

  it('preenche lembrado e parecido (com etiqueta Conferir e UMA faixa no topo); duvidoso fica vazio com "Usar: X"; nada é enviado', async () => {
    preparar()
    await enviarFoto()
    await waitFor(() => expect(screen.getAllByTestId('produto-escolhido').length).toBe(2))
    const itens = screen.getAllByTestId('linha-avulsa')
    expect(within(itens[0]).getByTestId('produto-escolhido')).toHaveTextContent('GUARANA DIET LATA')
    expect(within(itens[0]).getByTestId('etiqueta-conferir')).toHaveTextContent('Conferir')
    expect(within(itens[0]).getByTestId('dica-sugestao')).toHaveTextContent('compras anteriores')
    expect(within(itens[0]).getByTestId('quantidade-avulsa')).toHaveValue('12')
    expect(within(itens[1]).getByTestId('produto-escolhido')).toHaveTextContent('CEBOLA')
    expect(within(itens[1]).getByTestId('dica-sugestao')).toHaveTextContent('parecido com o nome')
    expect(screen.getByTestId('faixa-sugestoes')).toHaveTextContent(/itens foram sugeridos sozinhos\. Confira cada um antes de lançar\./)
    expect(screen.getAllByTestId('faixa-sugestoes')).toHaveLength(1)
    // arroz a R$ 25 (normal R$ 6): fica vazio, caixa "Escolha o produto" e botão de um toque
    expect(within(itens[3]).queryByTestId('produto-escolhido')).toBeNull()
    expect(within(itens[3]).getByTestId('dica-escolher')).toHaveTextContent('Escolha o produto.')
    expect(within(itens[3]).getByTestId('usar-candidato')).toHaveTextContent('Usar: ARROZ BRANCO')
    expect(within(itens[3]).getByTestId('dica-nota')).toHaveTextContent('Na nota:')
    expect(screen.queryByText(/Talvez seja/)).toBeNull()
    expect(screen.getByTestId('sem-xml-lancar')).toBeDisabled()
    expect(m.enviarCompraAvulsa).not.toHaveBeenCalled()
  })

  it('"Usar: X" aceita a dica com um toque e a marca de sugestão não aparece (foi o Ivan que escolheu)', async () => {
    preparar()
    await enviarFoto()
    await waitFor(() => expect(screen.getAllByTestId('produto-escolhido').length).toBe(2))
    const arroz = within(screen.getAllByTestId('linha-avulsa')[3])
    await userEvent.click(arroz.getByTestId('usar-candidato'))
    expect(arroz.getByTestId('produto-escolhido')).toHaveTextContent('ARROZ BRANCO')
    expect(arroz.queryByTestId('dica-sugestao')).toBeNull()
    expect(arroz.queryByTestId('etiqueta-conferir')).toBeNull()
  })

  it('o Ivan troca o produto sugerido: a etiqueta some e a faixa diminui', async () => {
    preparar()
    await enviarFoto()
    await waitFor(() => expect(screen.getAllByTestId('etiqueta-conferir').length).toBe(2))
    await userEvent.click(within(screen.getAllByTestId('linha-avulsa')[0]).getByRole('button', { name: 'Trocar' }))
    expect(screen.getAllByTestId('etiqueta-conferir')).toHaveLength(1)
    expect(screen.getByTestId('faixa-sugestoes')).toHaveTextContent('1 item foi sugerido sozinho')
  })

  it('se o Ivan digitou na busca do item enquanto a sugestão chegava, o que ele digitou fica', async () => {
    let soltar: (v: ProdutoLembradoLista) => void = () => undefined
    type ProdutoLembradoLista = Awaited<ReturnType<typeof api.produtoLembradoDoFornecedor>>
    preparar()
    m.produtoLembradoDoFornecedor.mockReturnValue(new Promise((r) => { soltar = r }))
    render(<FiscalSemXml />)
    await userEvent.upload(screen.getByTestId('sem-xml-arquivo'), foto())
    await screen.findByTestId('sem-xml-foto-recebida')
    const busca = within(screen.getAllByTestId('linha-avulsa')[0]).getByTestId('busca-produto')
    await userEvent.type(busca, ' X')
    soltar([lembrado])
    await waitFor(() => expect(screen.getAllByTestId('produto-escolhido').length).toBeGreaterThan(0))   // o item 2 (parecido) foi preenchido
    expect(within(screen.getAllByTestId('linha-avulsa')[0]).getByTestId('busca-produto')).toHaveValue('Guarana Diet Lata 350ml X')
    expect(within(screen.getAllByTestId('linha-avulsa')[0]).queryByTestId('produto-escolhido')).toBeNull()
  })

  it('fornecedor achado só pelo NOME: não usa o lembrado dele nem a forma de pagamento', async () => {
    preparar({ ...LEITURA_3, leitura: { ...LEITURA_3.leitura, fornecedor: 'Atacadao', cnpj: null } }, { '75315333032655': 'boleto' })
    await enviarFoto()
    await waitFor(() => expect(screen.getAllByTestId('produto-escolhido').length).toBeGreaterThan(0))
    expect(m.produtoLembradoDoFornecedor).not.toHaveBeenCalled()
    expect(m.formasPadraoPorFornecedor).not.toHaveBeenCalled()
    expect(within(screen.getAllByTestId('linha-avulsa')[0]).queryByTestId('produto-escolhido')).toBeNull()
    expect(screen.queryByTestId('sem-xml-forma-sugerida')).toBeNull()
  })

  it('tela de confirmação lista o produto de cada item e destaca os escolhidos sozinhos', async () => {
    preparar({ ...LEITURA_3, leitura: { ...LEITURA_3.leitura, itens: LEITURA_3.leitura.itens.slice(0, 2) } })
    await enviarFoto()
    await waitFor(() => expect(screen.getAllByTestId('produto-escolhido').length).toBe(2))
    await forma('Dinheiro')
    expect(screen.getByTestId('sem-xml-lancar')).toBeDisabled()   // enquanto o Ivan não aceita o que o app escolheu sozinho
    for (const b of screen.getAllByTestId('aceitar-sugestao')) await userEvent.click(b)
    await waitFor(() => expect(screen.getByTestId('sem-xml-lancar')).toBeEnabled())
    await userEvent.click(screen.getByTestId('sem-xml-lancar'))
    const lista = screen.getByTestId('confirmar-itens')
    expect(within(lista).getAllByTestId('confirmar-item')).toHaveLength(2)
    expect(lista).toHaveTextContent('GUARANA DIET LATA')
    expect(lista).toHaveTextContent('CEBOLA')
    expect(within(lista).getAllByTestId('confirmar-item-sugerido')).toHaveLength(2)
    expect(m.enviarCompraAvulsa).not.toHaveBeenCalled()
  })

  it('forma de pagamento: etiqueta "sugerido" no próprio botão; escolher outra tira a etiqueta', async () => {
    preparar(LEITURA_BOA, { '75315333032655': 'dinheiro' })
    await enviarFoto()
    expect(await screen.findByTestId('sem-xml-forma-sugerida')).toHaveTextContent('sugerido')
    expect(screen.getByRole('button', { name: /^Dinheiro/ })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: /^Dinheiro/ })).toContainElement(screen.getByTestId('sem-xml-forma-sugerida'))
    await forma('PIX')
    expect(screen.queryByTestId('sem-xml-forma-sugerida')).toBeNull()
  })

  it('se o Ivan já escolheu a forma, não mexe; se as consultas de apoio falham, a leitura segue como antes', async () => {
    preparar(LEITURA_BOA, { '75315333032655': 'dinheiro' })
    render(<FiscalSemXml />)
    await forma('PIX')
    await userEvent.upload(screen.getByTestId('sem-xml-arquivo'), foto())
    await screen.findByTestId('sem-xml-foto-recebida')
    await waitFor(() => expect(m.formasPadraoPorFornecedor).toHaveBeenCalled())
    expect(screen.queryByTestId('sem-xml-forma-sugerida')).toBeNull()
    expect(screen.getByRole('button', { name: 'PIX' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('consultas de apoio com erro: tudo vazio, o Ivan escolhe', async () => {
    preparar(LEITURA_BOA)
    m.produtoLembradoDoFornecedor.mockRejectedValue(new Error('x'))
    m.formasPadraoPorFornecedor.mockRejectedValue(new Error('x'))
    await enviarFoto()
    expect(screen.getByTestId('sem-xml-numero')).toHaveValue('4521')
    expect(screen.queryByTestId('sem-xml-forma-sugerida')).toBeNull()
    expect(screen.queryByTestId('faixa-sugestoes')).toBeNull()
  })
})

describe('Fiscal sem XML: conversão de entrada no estoque dos itens da foto (OR-29)', () => {
  const NUGGET: ProdutoCatalogo = { produto_id: 5001, nome: 'NUGGET SUPREME (KG)', unidade: 'kg', compras: [{ preco: 40, data: '2026-12-01', unidade: 'kg' }] }
  const lidoCx: ItemLido = { descricao: 'NUGGET SUPREME', quantidade: 4, unidade: 'CX', valor_unitario: 100, valor_total: 400, incertos: [] }
  const LEITURA_CX = { ...LEITURA_BOA, leitura: { ...LEITURA_BOA.leitura, itens: [lidoCx] } }
  async function lerENuggetEscolhido(leitura = LEITURA_CX) {
    m.catalogoProdutos.mockResolvedValue([NUGGET])
    m.produtoLembradoDoFornecedor.mockResolvedValue([])
    m.formasPadraoPorFornecedor.mockResolvedValue({})
    m.lerNotaPorFoto.mockResolvedValue(leitura)
    render(<FiscalSemXml />)
    await userEvent.upload(screen.getByTestId('sem-xml-arquivo'), foto())
    await screen.findByTestId('sem-xml-foto-recebida')
    // o produto pode já vir escolhido sozinho ("parecido"); senão o Ivan escolhe na lista
    await waitFor(() => expect(screen.queryByTestId('produto-escolhido') ?? screen.queryByTestId('achados')).not.toBeNull())
    if (!screen.queryByTestId('produto-escolhido')) await userEvent.click(within(screen.getByTestId('achados')).getByRole('button'))
  }

  it('4 CX de produto em kg: pede quanto vale 1 CX, esconde quantidade/preço e trava o Lançar até confirmar', async () => {
    await lerENuggetEscolhido()
    expect(screen.getByTestId('entrada-pendente')).toHaveTextContent('Nota: 4 CX')
    expect(screen.queryByTestId('quantidade-avulsa')).toBeNull()
    await forma('Dinheiro')
    expect(screen.getByTestId('sem-xml-lancar')).toBeDisabled()
    expect(screen.getByTestId('problema-avulsa')).toHaveTextContent('confirme quanto entra no estoque')
    expect(screen.getByTestId('total-geral')).toHaveTextContent('Soma dos itens confirmados (0 de 1): R$ 0,00')
    await userEvent.type(screen.getByTestId('entrada-fator'), '2,5')
    expect(screen.getByTestId('entrada-previa')).toHaveTextContent('4 CX × 2,5 = 10 KG')
    await userEvent.click(screen.getByTestId('entrada-confirmar'))
    expect(screen.getByTestId('entrada-resumo')).toHaveTextContent('Nota: 4 CX · Entra no estoque: 10 KG')
    expect(screen.getByTestId('quantidade-avulsa')).toHaveValue('10')
    expect(screen.getByTestId('preco-avulsa')).toHaveValue('40,00')
    expect(screen.getByTestId('total-geral')).toHaveTextContent('Total da nota: R$ 400,00')
    expect(screen.getByTestId('conferencia-total')).toHaveTextContent('A nota diz R$ 400,00; a soma dos itens dá R$ 400,00. Bate.')
    await waitFor(() => expect(screen.getByTestId('sem-xml-lancar')).toBeEnabled())
    await userEvent.click(screen.getByTestId('sem-xml-lancar'))
    expect(screen.getByTestId('confirmar-itens')).toHaveTextContent('NUGGET SUPREME (KG) · entra 10 kg')
    await userEvent.click(screen.getByTestId('confirmar-lancamento'))
    await waitFor(() => expect(m.enviarCompraAvulsa).toHaveBeenCalledTimes(1))
    expect(m.enviarCompraAvulsa.mock.calls[0][0].itens).toEqual([expect.objectContaining({ produto_id: 5001, quantidade: 10, preco: 40 })])
  })

  it('número inválido não confirma; "Mudar" volta a pedir a conversão', async () => {
    await lerENuggetEscolhido()
    await userEvent.type(screen.getByTestId('entrada-fator'), 'abc')
    expect(screen.getByTestId('entrada-invalido')).toBeInTheDocument()
    expect(screen.getByTestId('entrada-confirmar')).toBeDisabled()
    await userEvent.clear(screen.getByTestId('entrada-fator'))
    await userEvent.type(screen.getByTestId('entrada-fator'), '2')
    await userEvent.click(screen.getByTestId('entrada-confirmar'))
    expect(screen.getByTestId('quantidade-avulsa')).toHaveValue('8')
    await userEvent.click(screen.getByTestId('entrada-mudar'))
    expect(screen.getByTestId('entrada-pendente')).toBeInTheDocument()
    expect(screen.queryByTestId('quantidade-avulsa')).toBeNull()
  })

  it('digitar "1" entre CX e kg avisa se é isso mesmo, sem bloquear', async () => {
    await lerENuggetEscolhido()
    await userEvent.type(screen.getByTestId('entrada-fator'), '1')
    expect(screen.getByTestId('entrada-aviso-um')).toHaveTextContent('Confira: 1 CX = 1 KG')
    expect(screen.getByTestId('entrada-aviso-um')).not.toHaveTextContent(/grava|próximas|SisChef/)
    expect(screen.getByTestId('entrada-confirmar')).toBeEnabled()
  })

  it('a nota e o estoque na mesma unidade: mostra "Nota: 10 KG · Entra no estoque: 10 KG" e não pede nada', async () => {
    await lerENuggetEscolhido({ ...LEITURA_BOA, leitura: { ...LEITURA_BOA.leitura, itens: [{ ...lidoCx, quantidade: 10, unidade: 'KG', valor_unitario: 40, valor_total: 400 }] } })
    expect(screen.getByTestId('entrada-resumo')).toHaveTextContent('Nota: 10 KG · Entra no estoque: 10 KG')
    expect(screen.queryByTestId('entrada-pendente')).toBeNull()
  })

  it('quantidade não lida: o Ivan digita já em kg e confirma', async () => {
    await lerENuggetEscolhido({ ...LEITURA_BOA, leitura: { ...LEITURA_BOA.leitura, itens: [{ ...lidoCx, quantidade: null, incertos: ['quantidade' as const] }] } })
    expect(screen.getByTestId('entrada-confirmar')).toBeDisabled()
    await userEvent.type(screen.getByTestId('quantidade-avulsa'), '10')
    await userEvent.click(screen.getByTestId('entrada-confirmar'))
    expect(screen.getByTestId('entrada-resumo')).toHaveTextContent('Entra no estoque: 10 KG')
  })

  it('trocar o produto desfaz a confirmação e devolve os números da nota', async () => {
    await lerENuggetEscolhido()
    await userEvent.type(screen.getByTestId('entrada-fator'), '2,5')
    await userEvent.click(screen.getByTestId('entrada-confirmar'))
    await userEvent.click(within(screen.getByTestId('linha-avulsa')).getByRole('button', { name: 'Trocar' }))
    expect(screen.queryByTestId('entrada-resumo')).toBeNull()
    expect(screen.getByTestId('dica-escolher')).toBeInTheDocument()
  })

  it('a soma que a nota diz diferente da soma dos itens: avisa, mas não trava', async () => {
    await lerENuggetEscolhido({ ...LEITURA_BOA, leitura: { ...LEITURA_BOA.leitura, itens: [{ ...lidoCx, valor_total: 450 }] } })
    await userEvent.type(screen.getByTestId('entrada-fator'), '2,5')
    await userEvent.click(screen.getByTestId('entrada-confirmar'))
    expect(screen.getByTestId('conferencia-total')).toHaveTextContent('A nota diz R$ 450,00; a soma dos itens dá R$ 400,00')
    await forma('Dinheiro')
    await waitFor(() => expect(screen.getByTestId('sem-xml-lancar')).toBeEnabled())
  })
})

describe('Fiscal sem XML: rodada final de ajustes (OR-29)', () => {
  const NUGGET: ProdutoCatalogo = { produto_id: 5001, nome: 'NUGGET SUPREME (KG)', unidade: 'kg' }
  const TOMATE: ProdutoCatalogo = { produto_id: 5002, nome: 'TOMATE ITALIANO', unidade: 'kg' }
  const cx = (o: Partial<ItemLido> = {}): ItemLido => ({ descricao: 'NUGGET SUPREME', quantidade: 4, unidade: 'CX', valor_unitario: 100, valor_total: 400, incertos: [], ...o })
  const leitura = (itens: ItemLido[]) => ({ ...LEITURA_BOA, leitura: { ...LEITURA_BOA.leitura, itens } })
  async function ler(itens: ItemLido[], catalogo: ProdutoCatalogo[] = [NUGGET, TOMATE]) {
    m.catalogoProdutos.mockResolvedValue(catalogo)
    m.produtoLembradoDoFornecedor.mockResolvedValue([])
    m.formasPadraoPorFornecedor.mockResolvedValue({})
    m.lerNotaPorFoto.mockResolvedValue(leitura(itens))
    render(<FiscalSemXml />)
    await userEvent.upload(screen.getByTestId('sem-xml-arquivo'), foto())
    await screen.findByTestId('sem-xml-foto-recebida')
  }
  const escolher = async (linha: number, busca: string) => {
    const li = () => within(screen.getAllByTestId('linha-avulsa')[linha])
    const campo = li().getByTestId('busca-produto')
    await userEvent.clear(campo); await userEvent.type(campo, busca)
    await userEvent.click(within(await li().findByTestId('achados')).getAllByRole('button')[0])
  }

  it('GRAVE: confirmar 2,5, trocar para TOMATE e voltar ao NUGGET pergunta de novo, esconde quantidade e preço e trava o Lançar', async () => {
    await ler([cx()])
    await escolher(0, 'nugget')
    await userEvent.type(screen.getByTestId('entrada-fator'), '2,5')
    await userEvent.click(screen.getByTestId('entrada-confirmar'))
    expect(screen.getByTestId('quantidade-avulsa')).toHaveValue('10')
    const item = () => within(screen.getAllByTestId('linha-avulsa')[0])
    await userEvent.click(item().getByRole('button', { name: 'Trocar' }))
    await escolher(0, 'tomate')
    await userEvent.click(item().getByRole('button', { name: 'Trocar' }))
    await escolher(0, 'nugget')
    expect(screen.getByTestId('entrada-pendente')).toBeInTheDocument()
    expect(screen.queryByTestId('quantidade-avulsa')).toBeNull()
    expect(screen.queryByTestId('preco-avulsa')).toBeNull()
    await forma('Dinheiro')
    expect(screen.getByTestId('sem-xml-lancar')).toBeDisabled()
  })

  it('fator pequeno demais não confirma, com a frase clara', async () => {
    await ler([cx()])
    await escolher(0, 'nugget')
    await userEvent.type(screen.getByTestId('entrada-fator'), '0,0001')
    expect(screen.getByTestId('entrada-invalido')).toHaveTextContent('O menor valor aceito é 0,001')
    expect(screen.getByTestId('entrada-confirmar')).toBeDisabled()
    await userEvent.clear(screen.getByTestId('entrada-fator'))
    await userEvent.type(screen.getByTestId('entrada-fator'), '2,5')
    expect(screen.getByTestId('entrada-confirmar')).toBeEnabled()
  })

  it('depois de confirmado, o aviso amarelo "A nota diz CX e entra em kg" some', async () => {
    await ler([cx()])
    await escolher(0, 'nugget')
    expect(screen.getByTestId('dica-unidade')).toBeInTheDocument()
    await userEvent.type(screen.getByTestId('entrada-fator'), '2,5')
    await userEvent.click(screen.getByTestId('entrada-confirmar'))
    expect(screen.queryByTestId('dica-unidade')).toBeNull()
  })

  it('"Total da nota" só com TODOS os itens confirmados; antes, "Soma dos itens confirmados (N de M)" e sem conferência', async () => {
    await ler([cx(), cx({ descricao: 'TOMATE ITALIANO KG', quantidade: 2, unidade: 'KG', valor_unitario: 5, valor_total: 10 })], [NUGGET, { ...TOMATE, compras: [{ preco: 5, data: '2026-12-01', unidade: 'kg' }] }])
    await waitFor(() => expect(screen.getAllByTestId('linha-avulsa')).toHaveLength(2))
    await waitFor(() => expect(screen.getByTestId('etiqueta-conferir')).toBeInTheDocument())
    await escolher(0, 'nugget')
    await userEvent.type(screen.getByTestId('entrada-fator'), '2,5')
    await userEvent.click(screen.getByTestId('entrada-confirmar'))
    expect(screen.queryByTestId('conferencia-total')).toBeNull()
    expect(screen.getByTestId('total-geral')).toHaveTextContent(/Soma dos itens confirmados \(1 de 2\)/)
    expect(screen.getByTestId('total-geral')).not.toHaveTextContent('Total da nota')
    await userEvent.click(within(screen.getAllByTestId('linha-avulsa')[1]).getByTestId('aceitar-sugestao'))
    expect(screen.getByTestId('total-geral')).toHaveTextContent('Total da nota: R$ 410,00')
    expect(screen.getByTestId('conferencia-total')).toHaveTextContent('A nota diz R$ 410,00; a soma dos itens dá R$ 410,00')
  })

  it('item com "Conferir" não entra na soma dos confirmados até o Ivan dizer "Está certo"', async () => {
    await ler([cx({ descricao: 'TOMATE ITALIANO KG', quantidade: 2, unidade: 'KG', valor_unitario: 5, valor_total: 10 })], [{ ...TOMATE, compras: [{ preco: 5, data: '2026-12-01', unidade: 'kg' }] }])
    await waitFor(() => expect(screen.getByTestId('etiqueta-conferir')).toBeInTheDocument())
    expect(screen.getByTestId('total-geral')).toHaveTextContent('(0 de 1)')
    expect(screen.getByTestId('faixa-sugestoes')).toBeInTheDocument()
    await userEvent.click(screen.getByTestId('aceitar-sugestao'))
    expect(screen.queryByTestId('etiqueta-conferir')).toBeNull()
    expect(screen.queryByTestId('faixa-sugestoes')).toBeNull()
    expect(screen.getByTestId('total-geral')).toHaveTextContent('Total da nota: R$ 10,00')
  })
})
