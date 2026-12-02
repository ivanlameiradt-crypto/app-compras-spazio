// MODO DEMONSTRAÇÃO (`npm run demo`): dados de exemplo no lugar do banco, só para olhar e testar as telas. Nunca vai no app publicado.
/* eslint-disable */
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
const vazio = async (..._a: unknown[]): Promise<any> => undefined
const dia = (d: number) => { const x = new Date(); x.setDate(x.getDate() + d); return x.toISOString().slice(0, 10) }

export const abrirComoVendedor = vazio
export const adminFecharCompra = vazio
export const ajustarItem = vazio
export const aprovarCompra = vazio
export const aprovarSemana = vazio
export const associarItem = vazio
export const buscarUsuario = vazio
export const cancelarCompra = vazio
export const cancelarCotacao = vazio
export const chamar = vazio
export const chamarRet = vazio
export const checar = vazio
export const codigosDasCotacoes = vazio
export const comprasAbertas = vazio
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
export const enviarOp = vazio
export const escolherSenhaInicial = vazio
export const esquecerEmbalagem = vazio
export const excluirCupom = vazio
export const executarOp = vazio
export const formasPadraoPorFornecedor = async () => ({})
export const fornecedoresConhecidos = async () => []
export const gravarPedido = vazio
export const historicoItem = vazio
export const iaGravada = vazio
export const iaLigar = vazio
export const iaStatus = vazio
export const itensDaCompra = vazio
export const itensDaSemana = vazio
export const itensDasCotacoes = vazio
export const lancamentosSeguidosEmBoleto = async () => ({})
export const lancarNota = vazio
export const lembrarDescricao = vazio
export const lerComIA = vazio
export const liberarLoja = vazio
export const linhasDaSemana = vazio
export const listarSemanas = async () => []
export const listarUsuarios = async () => [{ email: 'ivan@spazio.com', nome: 'Ivan', papel: 'admin', ativo: true }, { email: 'ana@spazio.com', nome: 'Ana', papel: 'comprador', ativo: true }]
export const listarVendedores = vazio
export const lojasUsadas = vazio
export const marcarEntrada = vazio
export const marcarItemCotacao = vazio
export const marcarLancada = vazio
export const marcasDaSemana = vazio
export const memoriaDeEmbalagem = async () => []
export const minhaCompraAberta = vazio
export const moverCnpj = vazio
export const nfesDosPedidos = vazio
export const nfesSemPedido = vazio
export const nomesEquipe = vazio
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
export const semanaEmCompra = vazio
export const semanaParaRevisar = vazio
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
  { id: 'k1', estado: 'LANCADO', emitente_nome: 'Atacadão', valor_a_pagar: 312.4, pedido_sischef: '165304322', criado_em: dia(0) + 'T11:00:00Z', atualizado_em: dia(0) + 'T11:05:00Z', motivo: null, teste: false, itens: [] },
  { id: 'k2', estado: 'REVISAR', emitente_nome: 'Padaria Sol', valor_a_pagar: 87.9, pedido_sischef: null, criado_em: dia(-1) + 'T15:00:00Z', motivo: 'fornecedor não encontrado no SisChef', teste: false, itens: [] },
]
export const cuponsExcluidos = async () => []
export const catalogoProdutos = async () => []
export const fantasiasDosFornecedores = async () => ({})

export const associarLembrado = vazio
export const recusarLembrado = vazio
export const salvarContagem = vazio
export const tentarDeNovoCupom = vazio
export const terminarPedidoDaNota = vazio
export const contagemDaSemana = async () => new Map<number, number>()
export const historicoDeCompras = async () => []
export const produtoLembradoDoFornecedor = async () => null
