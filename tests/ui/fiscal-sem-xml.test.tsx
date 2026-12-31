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
  const CAT2: ProdutoCatalogo[] = [
    ...CATALOGO,
    { produto_id: 2001, nome: 'CEBOLA', unidade: 'kg' },
    { produto_id: 3001, nome: 'GUARANA DIET LATA', unidade: 'un' },
  ]
  const lembrado = { cod_forn: '77', unidade_nota: 'UN', produto_id: 3001, produto_nome: 'GUARANA DIET LATA', unidade: 'un', conversao: null, preco_ref: 3, vezes: 2, ultima_em: null, assinaturas: ['GUARANA DIET LATA 350ML'] }
  const LEITURA_3 = {
    ...LEITURA_BOA,
    leitura: { ...LEITURA_BOA.leitura, itens: [
      { descricao: 'Guarana Diet Lata 350ml', quantidade: 12, unidade: 'UN', valor_unitario: 3.2, valor_total: 38.4, incertos: [] as never[] },
      { descricao: 'CEBOLA KG', quantidade: 2, unidade: 'KG', valor_unitario: 4, valor_total: 8, incertos: [] as never[] },
      { descricao: 'TOMATE ITALIANO KG', quantidade: 10, unidade: 'KG', valor_unitario: 5, valor_total: 50, incertos: [] as never[] },
    ] },
  }
  const CAT3: ProdutoCatalogo[] = [...CAT2, { produto_id: 2002, nome: 'CEBOLA ROXA', unidade: 'kg' }, { produto_id: 1002, nome: 'TOMATE CEREJA', unidade: 'kg' }]

  it('preenche o produto lembrado e o parecido com a marca de sugestão; o duvidoso fica vazio; nada é enviado', async () => {
    m.catalogoProdutos.mockResolvedValue(CAT3)
    m.produtoLembradoDoFornecedor.mockResolvedValue([lembrado])
    m.formasPadraoPorFornecedor.mockResolvedValue({})
    m.lerNotaPorFoto.mockResolvedValue(LEITURA_3)
    render(<FiscalSemXml />)
    await userEvent.upload(screen.getByTestId('sem-xml-arquivo'), foto())
    await screen.findByTestId('sem-xml-foto-recebida')
    await waitFor(() => expect(screen.getAllByTestId('produto-escolhido').length).toBeGreaterThan(0))
    const itens = screen.getAllByTestId('linha-avulsa')
    expect(within(itens[0]).getByTestId('produto-escolhido')).toHaveTextContent('GUARANA DIET LATA')
    expect(within(itens[0]).getByTestId('dica-sugestao')).toHaveTextContent('lembrado de compras anteriores')
    expect(within(itens[0]).getByTestId('quantidade-avulsa')).toHaveValue('12')
    // CEBOLA tem dois produtos que encaixam (CEBOLA e CEBOLA ROXA não: só "cebola" no item): único forte = CEBOLA
    expect(within(itens[1]).getByTestId('produto-escolhido')).toHaveTextContent('CEBOLA')
    expect(within(itens[1]).getByTestId('dica-sugestao')).toHaveTextContent('parecido com o nome')
    // tomate: "TOMATE ITALIANO OU SALADETE" não encaixa inteiro e há "TOMATE CEREJA": fica vazio, destacado
    expect(within(itens[2]).queryByTestId('produto-escolhido')).toBeNull()
    expect(within(itens[2]).getByTestId('dica-escolher')).toBeInTheDocument()
    expect(within(itens[2]).getByTestId('dica-candidato')).toHaveTextContent('Talvez seja')
    expect(screen.getByTestId('sem-xml-fornecedor-cnpj')).toHaveTextContent('CNPJ')
    expect(screen.getByTestId('sem-xml-lancar')).toBeDisabled()
    expect(m.enviarCompraAvulsa).not.toHaveBeenCalled()
  })

  it('o Ivan troca o produto sugerido: a marca de sugestão some', async () => {
    m.catalogoProdutos.mockResolvedValue(CAT2)
    m.produtoLembradoDoFornecedor.mockResolvedValue([lembrado])
    m.formasPadraoPorFornecedor.mockResolvedValue({})
    m.lerNotaPorFoto.mockResolvedValue(LEITURA_3)
    render(<FiscalSemXml />)
    await userEvent.upload(screen.getByTestId('sem-xml-arquivo'), foto())
    const primeiro = async () => within(screen.getAllByTestId('linha-avulsa')[0])
    await waitFor(async () => expect((await primeiro()).queryByTestId('dica-sugestao')).not.toBeNull())
    await userEvent.click((await primeiro()).getByRole('button', { name: 'Trocar' }))
    expect((await primeiro()).queryByTestId('dica-sugestao')).toBeNull()
    expect((await primeiro()).getByTestId('dica-escolher')).toBeInTheDocument()
  })

  it('forma de pagamento: sugere a da última nota do fornecedor, marcada; escolher outra tira a marca', async () => {
    m.produtoLembradoDoFornecedor.mockResolvedValue([])
    m.formasPadraoPorFornecedor.mockResolvedValue({ '75315333032655': 'dinheiro' })
    m.lerNotaPorFoto.mockResolvedValue(LEITURA_BOA)
    render(<FiscalSemXml />)
    await userEvent.upload(screen.getByTestId('sem-xml-arquivo'), foto())
    expect(await screen.findByTestId('sem-xml-forma-sugerida')).toHaveTextContent('Sugestão automática')
    expect(screen.getByRole('button', { name: 'Dinheiro' })).toHaveAttribute('aria-pressed', 'true')
    await forma('PIX')
    expect(screen.queryByTestId('sem-xml-forma-sugerida')).toBeNull()
  })

  it('sem padrão do fornecedor, ou se o Ivan já escolheu a forma: não mexe', async () => {
    m.produtoLembradoDoFornecedor.mockResolvedValue([])
    m.formasPadraoPorFornecedor.mockResolvedValue({})
    m.lerNotaPorFoto.mockResolvedValue(LEITURA_BOA)
    render(<FiscalSemXml />)
    await forma('PIX')
    await userEvent.upload(screen.getByTestId('sem-xml-arquivo'), foto())
    await screen.findByTestId('sem-xml-foto-recebida')
    expect(screen.queryByTestId('sem-xml-forma-sugerida')).toBeNull()
    expect(screen.getByRole('button', { name: 'PIX' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('se as consultas de apoio falham, a leitura segue como antes (o Ivan escolhe)', async () => {
    m.produtoLembradoDoFornecedor.mockRejectedValue(new Error('x'))
    m.formasPadraoPorFornecedor.mockRejectedValue(new Error('x'))
    m.lerNotaPorFoto.mockResolvedValue(LEITURA_BOA)
    render(<FiscalSemXml />)
    await userEvent.upload(screen.getByTestId('sem-xml-arquivo'), foto())
    await screen.findByTestId('sem-xml-foto-recebida')
    expect(screen.getByTestId('sem-xml-numero')).toHaveValue('4521')
    expect(screen.queryByTestId('sem-xml-forma-sugerida')).toBeNull()
  })
})
