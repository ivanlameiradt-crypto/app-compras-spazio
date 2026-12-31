// MODO DEMONSTRAÇÃO (`npm run demo`): dados de exemplo no lugar do banco, só para olhar e testar as telas. Nunca vai no app publicado.
/* eslint-disable */
import { enfileirar, processar, type Op } from '../lib/fila'
export class ErroApi extends Error {
  status?: number
  code?: string
  constructor(mensagem: string, status?: number, code?: string) { super(mensagem); this.name = 'ErroApi'; this.status = status; this.code = code }
}
export class ErroRepetida extends Error { constructor(mensagem: string) { super(mensagem); this.name = 'ErroRepetida' } }
export class ErroIA extends Error {
  codigo: string
  constructor(codigo: string, mensagem: string) { super(mensagem); this.name = 'ErroIA'; this.codigo = codigo }
}
const dia = (d: number) => { const x = new Date(); x.setDate(x.getDate() + d); return x.toISOString().slice(0, 10) }
// Lista de exemplo da semana. Para ver o administrador aprovando a lista, abra com `?lista=rascunho`.
const listaRascunho = new URLSearchParams(window.location.search).get('lista') === 'rascunho'
const SEMANA = { id: 1, data_referencia: dia(-1), status: 'em_compra' as const, aprovada_por: 'ivan@spazio.com', aprovada_em: dia(-1) + 'T09:00:00Z' }
const itemSemana = (id: number, produto: string, unidade: 'kg' | 'un', estoque: number, minimo: number, sugerida: number, preco: number, bebida = false) => ({
  id, semana_id: 1, produto_id: 100 + id, produto, bebida, unidade, estoque, estoque_minimo: minimo, qtd_sugerida: sugerida, qtd_aprovada: sugerida,
  preco_estimado: preco, custo_medio: preco, data_ultima_compra: dia(-7), fornecedor_ultima: 'Atacadão', situacao: 'abaixo do mínimo', negativo: false,
  incluido: true, selos: [], regra: null, regra_motivo: null,
})
const ITENS = [
  itemSemana(1, 'Muçarela fatiada', 'kg', 4, 20, 20, 38.9),
  itemSemana(2, 'Presunto cozido', 'kg', 2, 10, 10, 29.5),
  itemSemana(3, 'Molho de tomate', 'un', 6, 48, 48, 4.2),
  itemSemana(4, 'Farinha de trigo', 'kg', 10, 100, 100, 5.1),
  itemSemana(5, 'Guardanapo', 'un', 100, 1000, 1000, 0.08),
  itemSemana(6, 'Refrigerante lata', 'un', 24, 120, 120, 3.4, true),
]
const LINHAS = [1, 2, 3].map((n) => ({
  id: 'l' + n, compra_id: 'c1', item_semana_id: n, qtd: [10, 5, 24][n - 1], preco_unit: [38.9, 29.5, 4.2][n - 1], resultado: 'comprado' as const,
  marcado_por: 'ana@spazio.com', marcado_em: dia(-1) + 'T14:00:00Z', produto: ITENS[n - 1].produto, unidade: ITENS[n - 1].unidade, preco_estimado: ITENS[n - 1].preco_estimado,
}))
const VENDEDORES = [
  { id: 1, codigo: 'V001', nome: 'Carlos', empresa: 'Atacadão', whatsapp: '91900000001', ativo: true },
  { id: 2, codigo: 'V002', nome: 'Marta', empresa: 'Distribuidora Norte', whatsapp: '91900000002', ativo: true },
]
// Compra do comprador na demonstração: guardada só na memória, some ao recarregar a página.
let compraAberta: { id: string; semana_id: number; loja: string; comprador: string; com_nota: null; foto_cupom: null; total_pago: null; status: 'aberta'; aberta_em: string; fechada_em: null } | null = null
let linhasAbertas: any[] = []
export async function executarOp(op: Op): Promise<void> {
  const a = op.args as any
  if (op.tipo === 'abrir_compra') {
    compraAberta = { id: a.p_id, semana_id: a.p_semana, loja: a.p_loja, comprador: 'ana@spazio.com', com_nota: null, foto_cupom: null, total_pago: null, status: 'aberta', aberta_em: new Date().toISOString(), fechada_em: null }
    linhasAbertas = []
  } else if (op.tipo === 'registrar_item') {
    linhasAbertas = linhasAbertas.filter((l) => l.item_semana_id !== a.p_item)
    linhasAbertas.push({ id: a.p_id, compra_id: a.p_compra, item_semana_id: a.p_item, qtd: a.p_qtd, preco_unit: a.p_preco, resultado: a.p_resultado, marcado_por: 'ana@spazio.com', marcado_em: new Date().toISOString() })
  } else if (op.tipo === 'desmarcar_item') {
    linhasAbertas = linhasAbertas.filter((l) => l.item_semana_id !== a.p_item)
  } else if (op.tipo === 'fechar_compra' || op.tipo === 'cancelar_compra') {
    compraAberta = null
    linhasAbertas = []
  }
}
export async function enviarOp(op: Op): Promise<void> {
  await enfileirar(op)
  void processar(executarOp).catch(() => undefined)
}
export const minhaCompraAberta = async () => compraAberta
const vazio = async (..._a: unknown[]): Promise<any> => undefined

export const abrirComoVendedor = vazio
export const adminFecharCompra = vazio
export const ajustarItem = vazio
export const aprovarCompra = vazio
export const aprovarSemana = vazio
export const associarItem = vazio
export const trocarProdutoDoItem = vazio
export const buscarUsuario = vazio
export const cancelarCompra = vazio
export const cancelarCotacao = vazio
export const chamar = vazio
export const chamarRet = vazio
export const checar = vazio
export const codigosDasCotacoes = vazio
export const comprasAbertas = async () => []
export const comprasAvulsasRecentes = async () => []
export const conferencia = vazio
export const confirmarCupom = vazio
export const confirmarEnvio = vazio
export const confirmarOutraCompra = vazio
export const congelarCotacao = vazio
export const consultarCnpj = vazio
export const converterItem = vazio
export const corrigirCompra = vazio
export const corrigirItemCompra = vazio
export const cotacoesAnterioresVivas = vazio
export const cotacoesDaSemana = vazio
export const cotacoesSubstituidasPor = vazio
export const criarAcesso = vazio
export const dadosEnvio = vazio
export const definirEntrega = vazio
export const definirNota = vazio
export const definirVendedor = vazio
export const descartarNota = vazio
export const descongelarCotacao = vazio
export const desempenho = vazio
export const desfazerPedido = vazio
export const desfazerRecebimento = vazio
export const desvincularNfe = vazio
export const dispensarCotacao = vazio
export const economiaSemanas = async () => []
export const encerrarSemana = vazio
export const entrarComSenha = vazio
export const enviarCompraAvulsa = vazio
export const enviarCupom = vazio
export const escolherSenhaInicial = vazio
export const esquecerEmbalagem = vazio
export const excluirCupom = vazio
// OR-29 (demonstração, dados FALSOS): fornecedor, produtos, o que o app "lembra" e a forma da última nota, para ver a associação sugerida da foto sem banco.
export const formasPadraoPorFornecedor = async () => ({ '75315333032655': 'boleto' } as Record<string, string>)
export const fornecedoresConhecidos = async () => [{ cnpj: '75315333032655', razao: 'ATACADAO S.A.', fantasia: 'ATACADÃO' }]
export const gravarPedido = vazio
export const historicoItem = vazio
export const iaGravada = vazio
export const iaLigar = vazio
export const iaStatus = vazio
export const itensDaCompra = async () => LINHAS
export const itensDaSemana = async () => ITENS
export const itensDasCotacoes = vazio
export const lancamentosSeguidosEmBoleto = async () => ({})
export const lancarNota = vazio
export const lembrarDescricao = vazio
export const lerComIA = vazio
/** Demonstração: leitura FALSA da nota por foto (nada vai à IA). Arquivo com "ruim" no nome simula foto ruim; com "limite", o teto do dia estourado. */
export const lerNotaPorFoto = async (arquivo?: File) => {
  const nome = arquivo?.name ?? ''
  if (/limite/i.test(nome)) throw new Error('O limite diário de leituras por foto foi atingido; digite a nota.')
  if (/ruim/i.test(nome)) {
    return { ok: true as const, foto_ruim: true, usadas_hoje: 1, limite_dia: 40,
      avisos: ['Não consegui ler a data.', 'O valor unitário do item 2 está ilegível.', 'A foto está difícil de ler. Bata outra, com a nota esticada, sem sombra e bem de perto.'],
      leitura: { fornecedor: 'ATACADAO S.A.', cnpj: null, numero: '4521', data: null, incertos: ['data' as const], itens: [
        { descricao: 'TOMATE ITALIANO KG', quantidade: 10, unidade: 'KG', valor_unitario: 5, valor_total: 50, incertos: [] },
        { descricao: 'CEBOLA KG', quantidade: 2, unidade: 'KG', valor_unitario: null, valor_total: 9, incertos: ['valor_unitario' as const] }] } }
  }
  return { ok: true as const, foto_ruim: false, usadas_hoje: 1, limite_dia: 40, avisos: [] as string[],
    leitura: { fornecedor: 'ATACADAO S.A.', cnpj: '75315333032655', numero: '4521', data: '2026-12-20', incertos: [] as never[], itens: [
      { descricao: 'TOMATE ITALIANO KG', quantidade: 10, unidade: 'KG', valor_unitario: 5, valor_total: 50, incertos: [] as never[] },   // "parecido com o nome"
      { descricao: 'Guarana Diet Lata 350ml', quantidade: 12, unidade: 'UN', valor_unitario: 3.2, valor_total: 38.4, incertos: [] as never[] },   // "lembrado de compras anteriores"
      { descricao: 'NUGGET SUPREME', quantidade: 4, unidade: 'CX', valor_unitario: 100, valor_total: 400, incertos: [] as never[] },   // nota em CX, estoque em kg: pede quanto vale 1 CX
      { descricao: 'ARROZ BRANCO', quantidade: 3, unidade: 'KG', valor_unitario: 25, valor_total: 75, incertos: [] as never[] }] } }   // duvidoso real: produto conhecido, mas preço fora da faixa (normal R$ 6): fica vazio com "Usar: ARROZ BRANCO"
}
export const liberarLoja = vazio
export const linhasDaSemana = async () => linhasAbertas
export const listarSemanas = async () => []
export const listarUsuarios = async () => [{ email: 'ivan@spazio.com', nome: 'Ivan', papel: 'admin', ativo: true }, { email: 'ana@spazio.com', nome: 'Ana', papel: 'comprador', ativo: true }]
export const listarVendedores = async () => VENDEDORES
export const lojasUsadas = async () => ["Spazio", "Kūkan"]
export const marcarEntrada = vazio
export const marcarItemCotacao = vazio
export const marcarLancada = vazio
export const marcasDaSemana = async () => []
export const memoriaDeEmbalagem = async () => []
export const moverCnpj = vazio
export const nfesDosPedidos = vazio
export const nfesSemPedido = vazio
export const nomesEquipe = async () => ({ "ivan@spazio.com": "Ivan", "ana@spazio.com": "Ana" })
export const notasALancar = async () => []
export const notasDescartadas = async () => []
export const notasLancadas = async () => []
export const novaVersao = vazio
export const painelEconomia = async () => null
export const pedidoDaCotacao = vazio
export const pedidosRecentes = vazio
export const pedirCadastroFornecedor = vazio
export const pedirCadastroProduto = vazio
export const prepararCotacoes = vazio
export const redefinirSenha = vazio
export const reenviarCupomDoFornecedor = vazio
export const registrarRecebimento = vazio
export const removerCnpj = vazio
export const responderComoAdmin = vazio
export const restaurarCupom = vazio
export const restaurarNota = vazio
export const resumosDasCotacoes = vazio
export const salvarUsuario = vazio
export const semanaEmCompra = async () => (listaRascunho ? null : SEMANA)
export const semanaParaRevisar = async () => (listaRascunho ? { ...SEMANA, status: 'rascunho' } : SEMANA)
export const statusDoCadastroFornecedor = vazio
export const statusDoCadastroProduto = vazio
export const subirFotoCupom = vazio
export const tentarConferirDeNovo = vazio
export const trocarCodigo = vazio
export const trocarMinhaSenha = vazio
export const ultimaLeituraNotas = vazio
export const unidadeDoProdutoNaPlanilha = async () => null
export const urlCupom = vazio
export const verificarRobo = vazio
export const vincularNfe = vazio
export const voltarACotar = vazio

// ---- exemplos ----
export const contarAguardando = async () => 2
export const sair = async () => undefined
export const semanaTravandoAprovacao = async () => null
export const comprasAbertasParaFechar = async () => []
export const filaLancamentos = async () => [
  { id: 'c1', semana_id: 1, loja: 'Spazio', comprador: 'ana@spazio.com', com_nota: true, foto_cupom: 'c1.jpg', total_pago: 1284.5, status: 'fechada',
    aberta_em: '2026-11-09T12:00:00Z', fechada_em: '2026-11-09T15:30:00Z', comprador_nome: 'Ana', itens: 12 },
  { id: 'c2', semana_id: 1, loja: 'Kūkan', comprador: 'ana@spazio.com', com_nota: false, foto_cupom: null, total_pago: 642, status: 'aprovada',
    aberta_em: '2026-11-08T12:00:00Z', fechada_em: '2026-11-08T16:10:00Z', comprador_nome: 'Ana', itens: 7 },
]
const item = (numero: number, nome: string, unidade: string, qtd: number) =>
  ({ numero, nome, unidade, qtd, embalagens: null, fator: null, embalagem: '', marca: null, chegou: 0, avaria: 0, resto: null })
export const pedidosAReceber = async () => [
  { cotacao_id: 1, vendedor: 'Atacadão', confirmado_em: dia(-2) + 'T12:00:00Z', confirmado_local: dia(-2) + 'T09:00', entrega_prevista: dia(-1), recebimento: 'aguardando',
    itens: [item(1, 'Muçarela fatiada', 'kg', 20), item(2, 'Presunto cozido', 'kg', 10), item(3, 'Molho de tomate', 'un', 48)], entregas: [] },
  { cotacao_id: 2, vendedor: 'Distribuidora Norte', confirmado_em: dia(-4) + 'T12:00:00Z', confirmado_local: dia(-4) + 'T10:00', entrega_prevista: dia(1), recebimento: 'parcial',
    itens: [item(4, 'Farinha de trigo', 'kg', 100)], entregas: [{ recebido_local: dia(-3) + 'T10:00', quem: 'Ana' }] },
  { cotacao_id: 3, vendedor: 'Mercadinho Central', confirmado_em: dia(0) + 'T12:00:00Z', confirmado_local: dia(0) + 'T08:00', entrega_prevista: dia(2), recebimento: 'aguardando',
    itens: [item(5, 'Guardanapo', 'un', 1000)], entregas: [] },
]
export const cuponsRecentes = async () => [
  { id: 'k1', estado: 'LANCADO', emitente_nome: 'Atacadão', valor_a_pagar: 312.4, pedido_sischef: '100000001', criado_em: dia(0) + 'T11:00:00Z', atualizado_em: dia(0) + 'T11:05:00Z', motivo: null, teste: false, itens: [] },
  { id: 'k2', estado: 'REVISAR', emitente_nome: 'Padaria Sol', valor_a_pagar: 87.9, pedido_sischef: null, criado_em: dia(-1) + 'T15:00:00Z', motivo: 'fornecedor não encontrado no SisChef', teste: false, itens: [] },
]
export const cuponsExcluidos = async () => []
export const catalogoProdutos = async () => {
  const kg = (preco: number) => [{ preco, data: '2026-12-01', unidade: 'kg' }]
  return [
    { produto_id: 9001, nome: 'TOMATE ITALIANO', unidade: 'kg', compras: kg(5) }, { produto_id: 9002, nome: 'GUARANA DIET LATA', unidade: 'un' },
    { produto_id: 9003, nome: 'CEBOLA', unidade: 'kg', compras: kg(4) }, { produto_id: 9004, nome: 'ARROZ BRANCO', unidade: 'kg', compras: kg(6) },
    { produto_id: 9005, nome: 'NUGGET SUPREME (KG)', unidade: 'kg', compras: kg(40) },
  ]
}
export const fantasiasDosFornecedores = async () => ({})

export const associarLembrado = vazio
export const recusarLembrado = vazio
export const salvarContagem = vazio
export const tentarDeNovoCupom = vazio
export const terminarPedidoDaNota = vazio
export const contagemDaSemana = async () => new Map<number, number>()
export const historicoDeCompras = async () => []
export const produtoLembradoDoFornecedor = async () => [{ cod_forn: '77', unidade_nota: 'UN', produto_id: 9002, produto_nome: 'GUARANA DIET LATA', unidade: 'un', conversao: null, preco_ref: 3, vezes: 2, ultima_em: null, assinaturas: ['GUARANA DIET LATA 350ML'] }]
