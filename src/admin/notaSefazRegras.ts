// Regras puras da aba "Lançamento fiscal" (Fase 3; até 06/10/2026 "Lançamento de nota SEFAZ"): "Como pagar", memória por fornecedor, bloqueios e textos.
// Fica fora de src/lib/api.ts de propósito (sem rede nem React): os testes de tela trocam o api inteiro por um mock.
import { CONTAS_PIX } from '../cupom/formasPagamento'
import { conversaoDaDecisao, embalagemPeloNome, fardoPeloNome, leituraDaEntrada, pesoPeloNome, rotuloUnidade, situacaoConversao } from './associacaoRegras'
import { ehEmbalagemContada } from '../lib/unidadesDaLista'
import {
  boletosDaNotaPrevalecem, conversoesDesnecessarias, conversoesPedidasPeloRobo, explicarMotivoDoRobo, formaRecusadaPeloRobo, motivoPassageiro, motivoSemPrefixoTecnico, motivoXmlNaoLido, semSinalDeLancamento, type MotivoPassageiro,
} from './motivoDoRobo'
import type { BoletoDoRobo, ConversaoDesnecessaria, FormaLembrada, FraseConversao } from './motivoDoRobo'
import { fornecedorNovoNaNota } from './fornecedorRegras'
import { conversoesDaSugestao, falhaPassageiraDaSugestao, fraseItensMesmoCodigo, itensMesmoCodigoDeSugestoes } from './sugestoesDoRobo'
import type { AssociacaoApp, EstadoLancamentoNfe, ItemNotaSefaz, NotaSefazLista, ParcelaDigitada, ParcelaNota, SugestaoDoRobo } from '../lib/tipos'

/** Forma de pagamento já marcada quando não há nada gravado nem lembrado. */
export const FORMA_PADRAO = 'boleto'

/** Formas já PROVADAS ao vivo no SisChef (OLINDA, boleto; cartão = "só estoque", nota 113301 da De Marchi lançada pelo robô em 27/10/2026, run 40557196249).
 *  As outras têm texto de conta/opção ainda não confirmado na tela e, se errarem, só quebram DEPOIS do pedido criado (nota pela metade).
 *  Quando uma for provada num lançamento real, entra aqui. 'pix:pangbank|ij' (Pag Bank — Spazio) foi PROVADA em 31/10/2026 (JAMES 128432, rodada 41172029712:
 *  conta 59867, tipo DI, R$ 363,70). As outras contas do Pix seguem com o aviso. */
export const FORMAS_PROVADAS: string[] = ['boleto', 'cartao', 'pix:pangbank|ij']
export const AVISO_FORMA_NAO_PROVADA = 'Esta forma ainda não foi testada ao vivo no robô. No 1º lançamento real, use Boleto.'
export const formaNaoProvada = (forma: string): boolean => forma !== '' && !FORMAS_PROVADAS.includes(forma)

export interface OpcaoPagar { valor: string; rotulo: string }
/** Valores no formato que a Edge Function lancar-nfe aceita: boleto | dinheiro | tesouraria | cartao | pix:<banco>|<empresa>. */
export const OPCOES_ANTES_DO_PIX: OpcaoPagar[] = [
  { valor: 'boleto', rotulo: 'Boleto' },
  { valor: 'dinheiro', rotulo: 'Dinheiro à vista' },
  { valor: 'tesouraria', rotulo: 'Tesouraria à vista' },
]
export const OPCOES_PIX: OpcaoPagar[] = CONTAS_PIX.map((c) => ({ valor: `pix:${c.banco}|${c.empresa}`, rotulo: c.rotulo }))
export const OPCOES_DEPOIS_DO_PIX: OpcaoPagar[] = [{ valor: 'cartao', rotulo: 'Cartão (só estoque)' }]
const TODAS: OpcaoPagar[] = [...OPCOES_ANTES_DO_PIX, ...OPCOES_PIX, ...OPCOES_DEPOIS_DO_PIX]

/** A forma (já em minúscula, sem espaços nas pontas) se for uma das opções da tela; senão null. */
export function formaValida(forma: unknown): string | null {
  if (typeof forma !== 'string') return null
  const f = forma.trim().toLowerCase()
  return TODAS.some((o) => o.valor === f) ? f : null
}

/** Texto da forma para o aviso de confirmação ("PIX — Pag Bank — Spazio…", "Boleto"). */
export function rotuloForma(forma: string): string {
  const o = TODAS.find((x) => x.valor === forma)
  if (!o) return forma
  return OPCOES_PIX.includes(o) ? `PIX — ${o.rotulo}` : o.rotulo
}

// ---------- nota de bonificação (CFOP 5910/6910): entra SÓ no estoque, sem conta a pagar (pedido do Ivan, 27/10/2026: "sempre só estoque")
/** A forma "só estoque" (cartão): nenhuma parcela, nenhuma conta. É a que o robô e a Edge Function lancar-nfe aceitam, provada ao vivo em 27/10/2026. */
export const FORMA_SO_ESTOQUE = 'cartao'
/** A única opção do "Como pagar" numa bonificação sem cobrança (a lista normal continua chamando a mesma forma de "Cartão (só estoque)"). */
export const OPCAO_BONIFICACAO: OpcaoPagar = { valor: FORMA_SO_ESTOQUE, rotulo: 'Só estoque (bonificação)' }
/** CFOP de remessa em bonificação, doação ou brinde: 5910 (dentro do estado) e 6910 (para outro estado). É a MESMA lista do robô; amostra grátis (5911/6911) e o resto
 *  ficam de fora até o Ivan pedir. */
export const CFOPS_BONIFICACAO: string[] = ['5910', '6910']

/** O CFOP que o robô etiquetou no item (texto, sem espaços nas pontas), ou null: sem a etiqueta, ilegível ou que não é texto não conta (na dúvida, a nota é tratada como sempre). */
const cfopDoItem = (it: ItemNotaSefaz | null | undefined): string | null => (typeof it?.cfop === 'string' ? it.cfop.trim() : null)

/**
 * Nota de bonificação: TODOS os itens têm CFOP de bonificação (5910/6910). Nota mista (parte dos itens de venda), item sem CFOP, CFOP de outro tipo ou nota sem itens NÃO é.
 * Só olha os itens: o que a tela faz com isso depende dos boletos (`bonificacaoSemCobranca` e `bonificacaoComBoletos`).
 */
export function ehNotaDeBonificacao(n: NotaSefazLista): boolean {
  const itens = Array.isArray(n.itens) ? n.itens : []
  return itens.length > 0 && itens.every((it) => { const c = cfopDoItem(it); return c != null && CFOPS_BONIFICACAO.includes(c) })
}
/**
 * Bonificação E o XML foi lido e NÃO traz boletos (`parcelas` = lista vazia): só esta vira "só estoque" sozinha (forma cartão marcada e única opção, sem pedir boleto nem
 * parcelas). É a mesma conta do robô, por segurança do dinheiro: bonificação COM boleto é estranha e não pode virar "sem financeiro" calada; com o XML por ler (`parcelas`
 * nulo) ainda não se sabe, e a nota segue como qualquer outra.
 */
export const bonificacaoSemCobranca = (n: NotaSefazLista): boolean => ehNotaDeBonificacao(n) && Array.isArray(n.parcelas) && n.parcelas.length === 0
/** Bonificação que TRAZ boletos (1 ou mais): não marca nada sozinha; a tela avisa para conferir com o fornecedor se há algo a pagar antes de lançar. */
export const bonificacaoComBoletos = (n: NotaSefazLista): boolean => ehNotaDeBonificacao(n) && Array.isArray(n.parcelas) && n.parcelas.length > 0
/** Os CFOPs da nota de bonificação como o texto da tela os diz: "5910", "6910" ou "5910/6910"; nota que não é de bonificação = ''. */
export function cfopsDaBonificacao(n: NotaSefazLista): string {
  if (!ehNotaDeBonificacao(n)) return ''
  return [...new Set(n.itens.map((it) => cfopDoItem(it) as string))].sort().join('/')
}
export const AVISO_BONIFICACAO_COM_BOLETO = 'Esta nota tem CFOP de bonificação (5910/6910), mas traz boletos. Confira com o fornecedor se há algo a pagar antes de lançar.'
/** O que a pergunta "Confirmar?" diz no lugar de "pagamento: …" numa bonificação sem cobrança. */
export const TEXTO_CONFIRMA_BONIFICACAO = 'nota de bonificação: entra só no estoque, sem conta a pagar'
/** O robô devolveu a bonificação (REVISAR) por causa da forma de pagamento de uma tentativa antiga: ou pelo "sem boletos na nota" de sempre, ou pela trava nova dele ("nota de bonificação
 *  (CFOP 5910/6910): é um brinde do fornecedor…", com ou sem o "parou antes de gerar o pedido" na frente). Nos dois casos o que ele pedia — outra forma de pagamento — a tela já escolheu. */
export const devolvidaPorFormaDeBonificacao = (n: NotaSefazLista): boolean =>
  n.lancamento_estado === 'revisar' && (precisaEscolherForma(n) || /nota de bonifica[çc][ãa]o \(CFOP/i.test(n.lancamento_motivo ?? ''))
/** O texto no lugar do motivo do robô nessa devolução: o que a tela já fez e que agora é só lançar. */
export const TEXTO_BONIFICACAO_DEVOLVIDA = 'Precisa de você — nada foi lançado.\nPor quê: a nota não tem conta a pagar, e a forma de pagamento da tentativa anterior (por exemplo Boleto) criaria uma.\nO que fazer: como é uma nota de bonificação, a forma certa já está marcada (só estoque, sem conta a pagar). Toque em Lançar.'

// ---------- memória da última escolha, por fornecedor (emitente). Sempre em try/catch: a tela funciona sem localStorage.
const PREFIXO_MEMORIA = 'spazio.notaSefaz.forma.'
const chaveMemoria = (emitente: string): string => PREFIXO_MEMORIA + emitente.replace(/\s+/g, ' ').trim().toUpperCase()

/** Só Boleto, Dinheiro e Tesouraria podem vir pré-marcados: PIX (a conta pode ser a da empresa errada) e cartão (não cria pagamento
 *  no Sischef) exigem escolha deliberada em cada nota. */
const FORMAS_AUTOMATICAS = ['boleto', 'dinheiro', 'tesouraria']
export const podeVirMarcada = (forma: string | null | undefined): boolean => forma != null && FORMAS_AUTOMATICAS.includes(forma)

export function formaLembrada(emitente: string): string | null {
  try {
    const f = formaValida(localStorage.getItem(chaveMemoria(emitente)))
    return podeVirMarcada(f) ? f : null
  } catch { return null }
}
export function lembrarForma(emitente: string, forma: string): void {
  if (!podeVirMarcada(forma)) return // PIX e cartão nunca são memorizados
  try { localStorage.setItem(chaveMemoria(emitente), forma) } catch { /* sem armazenamento: segue sem lembrar */ }
}

// ---------- textos do estado
const SEM_BOLETO = 'A nota não tem boleto: escolha como pagar'

/** O motivo que o robô gravou, em português simples ("sem boletos na nota — pagamento manual" vira o aviso de escolher como pagar; os motivos que a regra
 *  reconhece — a conta de unidades que não bate, o frete, o UN DIFERE — viram "o que aconteceu + o que fazer", com o produto pelo NOME quando se passam os
 *  `itens` da nota; o resto segue como o robô escreveu, só sem o começo técnico "parou antes de gerar o pedido"). Pedido do Ivan, 21/10/2026. */
export function traduzirMotivo(motivo: string | null | undefined, itens?: ItemNotaSefaz[]): string {
  const t = (motivo ?? '').replace(/\s+/g, ' ').trim()
  const trocado = t.replace(/sem boletos?\s+na nota\s*[—–-]\s*pagamento manual/i, SEM_BOLETO)
  if (trocado !== t) return trocado
  if (/sem boletos?/i.test(t)) return SEM_BOLETO
  const explicado = explicarMotivoDoRobo(t, itens)
  if (explicado) return `${explicado.porque} O que fazer: ${explicado.fazer}`
  if (PARADA_SEM_MOTIVO_CONHECIDO.test(t)) return FRASE_PARADA_SEM_MOTIVO_CONHECIDO
  return motivoSemPrefixoTecnico(t)
}

/** O robô caiu com um erro que nenhuma regra do app reconhece: o motivo é o NOME DA EXCEÇÃO do programa ("TimeoutError: …") ou "resultado ilegível do motor: …" (revisão de 15/11/2026).
 *  Em vez do jargão, a frase simples; o texto original continua gravado na nota e no registro do robô. */
const PARADA_SEM_MOTIVO_CONHECIDO = /^(?:o robô parou antes de terminar:|resultado ilegível do motor:)/i
export const FRASE_PARADA_SEM_MOTIVO_CONHECIDO = 'O robô parou antes de terminar e o app não reconhece o motivo. O que fazer: confira no SisChef se já existe um pedido desta nota; se não existir, toque em Lançar de novo.'

/** A nota voltou do robô porque não tem boleto: a forma "boleto" já tentada não serve, o Ivan tem que escolher. */
export const precisaEscolherForma = (n: NotaSefazLista): boolean =>
  n.lancamento_estado === 'revisar' && /sem boletos?/i.test(n.lancamento_motivo ?? '')

/** A nota voltou do robô porque ele NÃO conseguiu ler o XML e a leitura das notas ainda não abriu esse XML (`parcelas` null): o SisChef só tinha o RESUMO e digitar as
 *  parcelas NÃO faz o robô lançar (De Marchi 113752, 31/10/2026). A tela deixa de mandar digitar e manda esperar o XML chegar. */
export const parouPorXmlNaoLido = (n: NotaSefazLista): boolean =>
  n.lancamento_estado === 'revisar' && n.parcelas == null && motivoXmlNaoLido(n.lancamento_motivo)

/** O robô devolveu a nota por um motivo PASSAGEIRO (rede, SisChef lento, login que caiu, leitura vazia…)? A frase curta e se o "Tentar de novo" é seguro (`repetir`: o texto prova que nada foi criado
 *  no SisChef); senão null. Só vale para a nota devolvida ("revisar"): a que ficou pela metade ("erro") tem a sua própria orientação e nunca ganha o botão. Pedido do Ivan, 14/11/2026. */
/** Frase da falha passageira PROVADA pela sugestão do robô (etapa 6): vale quando o robô diz que nada foi criado e o texto não mostra sinal de lançamento (conferido em `falhaPassageiraDaSugestao`). */
export const FRASE_FALHA_PASSAGEIRA_DA_SUGESTAO = 'Nada foi lançado. O robô parou por uma falha passageira do SisChef (demora ou conexão). Toque em Tentar de novo.'
export const passageiroDaNota = (n: NotaSefazLista): MotivoPassageiro | null => {
  if (n.lancamento_estado !== 'revisar') return null
  const pelTexto = motivoPassageiro(n.lancamento_motivo)
  if (pelTexto) return pelTexto
  // etapa 6: texto que o app não reconhece como passageiro, e que também não é outro caso conhecido (fornecedor novo, forma, XML, conta…): vale o dado do robô
  const texto = (n.lancamento_motivo ?? '').replace(/\s+/g, ' ').trim()
  const outroCaso = explicarMotivoDoRobo(texto, n.itens) !== null || fornecedorNovoNaNota(texto) || formaRecusadaPeloRobo(texto) !== null || boletosDaNotaPrevalecem(texto) !== null || motivoXmlNaoLido(texto) || /sem boletos?/i.test(texto)
  return !outroCaso && falhaPassageiraDaSugestao(n) ? { frase: FRASE_FALHA_PASSAGEIRA_DA_SUGESTAO, repetir: true } : null
}

/** Padrão do fornecedor no banco (a forma da última nota lançada dele; chave = CNPJ), ou null. */
export function formaPadraoDoFornecedor(n: NotaSefazLista, padroes: Record<string, string> | undefined): string | null {
  const f = n.cnpj_emitente && padroes ? formaValida(padroes[n.cnpj_emitente]) : null
  return podeVirMarcada(f) ? f : null
}

/** A forma Pix da conta Itaú, que o SisChef NÃO tem mais (30/10/2026): uma nota que ainda a traz gravada fica sem escolha (o Ivan decide) e a tela avisa. */
export const FORMA_ITAU_EXTINTA = 'pix:itau|ij'
export const AVISO_ITAU_EXTINTA = 'Esta nota estava com Pix no Itaú, e o SisChef não tem mais essa conta: escolha outra forma de pagamento.'

/** Forma que a tela começa mostrando: a gravada na nota, senão o padrão do fornecedor no banco, senão a lembrada neste celular,
 *  senão Boleto. '' = ainda sem escolha (a nota voltou do robô sem boleto: o robô para e o Ivan escolhe). Bonificação sem cobrança (CFOP 5910/6910 e o XML sem boletos)
 *  vem ANTES de tudo isso: sempre "só estoque" — inclusive quando o robô a devolveu por "sem boletos" ou quando há uma forma gravada de uma tentativa antiga. */
export function formaInicial(n: NotaSefazLista, padroes?: Record<string, string>): string {
  if (bonificacaoSemCobranca(n)) return FORMA_SO_ESTOQUE
  if (precisaEscolherForma(n)) return ''
  if (n.forma_pagamento === FORMA_ITAU_EXTINTA) return ''           // a conta Itaú não existe mais: não volta calada para Boleto (revisão independente de 31/10/2026, A9)
  return formaValida(n.forma_pagamento) ?? formaPadraoDoFornecedor(n, padroes) ?? formaLembrada(n.emitente) ?? FORMA_PADRAO
}

// ---------- bloqueios
// ETAPA 2 da associação pelo app (migração 20261212000001): o robô, ao lançar, aplica na tela do SisChef o produto que o Ivan confirmou no app. Por isso o
// item sem produto no SisChef só trava o Lançar enquanto a decisão do app para ele está INCOMPLETA: sem produto escolhido, ou com produto que o app TEM
// CERTEZA de estar em outra unidade (nota em UN, produto "(KG)") e sem a conversão (quanto vale 1 unidade da nota em unidades do produto — é o que o
// robô digita no modal do SisChef). Quando o app só DESCONFIA (a unidade "un" da lista é um chute pelo nome; produto novo não tem unidade), a decisão
// vale sem conversão: o robô lê o cadastro vivo do SisChef e, se precisar do fator, para a nota em "revisar" antes de gravar qualquer coisa
// (associacaoRegras.situacaoConversao explica o porquê).
export const AVISO_ITEM_SEM_PRODUTO = 'Item sem produto no SisChef: escolha o produto na caixa de associação (ou associe no SisChef) antes de lançar'
/** Todo item sem produto no SisChef já tem o produto confirmado no app, mas em algum deles as unidades diferem e falta a conversão. */
export const AVISO_FALTA_CONVERSAO = 'Produto confirmado no app, mas falta a conversão de unidade: informe na caixa de associação antes de lançar'
export const AVISO_CONTA_ESPECIAL = 'Conta especial: essa nota não é lançada pelo app'
/**
 * Nota que a leitura do SisChef trouxe sem itens: não há o que conferir, e o robô também recusa. No SisChef ela costuma aparecer como
 * "XML resumido": a SEFAZ só entrega o resumo da nota até o destinatário registrar a ciência da operação; só depois vem o XML completo.
 */
export const AVISO_SEM_ITENS = 'Esta nota chegou sem itens: no SisChef ela costuma aparecer como “XML resumido” (a Receita só entregou o resumo da nota, e o arquivo completo só vem depois da ciência da operação). Sem os itens não dá para conferir nem lançar. Se ela não vai ser lançada, descarte-a.'

const itemSemProduto = (it: ItemNotaSefaz): boolean =>
  it.produto_id == null || String(it.produto_id).trim() === '' || (it.associacao ?? '').trim().toLowerCase() === 'painel'
/** Item com produto de verdade no SisChef: o "✓ verde" do painel de conferir. Um item com ✓ nunca trava o Lançar; um sem ✓ trava, SALVO se a decisão
 *  do app para ele está completa (etapa 2: o robô aplica a decisão ao lançar — ver pendenciasParaLancar). */
export const itemAssociado = (it: ItemNotaSefaz): boolean => !itemSemProduto(it)
/** A escolha que o Ivan CONFIRMOU no app para este item (pelo número do item na NF), ou null. Só existe para item que ainda não tem produto de
 *  verdade no SisChef: se ele já vem associado de lá, vale o SisChef. */
export function decisaoDoItem(n: NotaSefazLista, it: ItemNotaSefaz): AssociacaoApp | null {
  if (it.n == null || !n.associacoes_app || !itemSemProduto(it)) return null
  return n.associacoes_app[String(it.n)] ?? null
}
/** TODO item que ainda NÃO tem produto de verdade no SisChef, com o produto que o Ivan confirmou no app para ele (se confirmou). `codigo`/`nome`
 *  nulos = ainda sem escolha no app. Era a lista do "associe no SisChef" da etapa 1; a tela da etapa 2 usa pendenciasParaLancar (o que ainda trava) e
 *  associacoesPeloRobo (o que o robô vai aplicar) e não a chama mais. Fica como regra pura (com teste): é a lista de quem prefere o caminho de
 *  associar direto no SisChef, se a tela voltar a querer mostrá-la. */
export interface PendenciaSischef { descricao: string; codigo: number | null; nome: string | null }
export function pendenciasNoSischef(n: NotaSefazLista): PendenciaSischef[] {
  return n.itens.filter(itemSemProduto).map((it) => {
    const d = decisaoDoItem(n, it)
    return { descricao: it.descricao ?? 'item', codigo: d?.produto_id ?? null, nome: d?.produto_nome ?? null }
  })
}

// ---------- item que JÁ vem associado no SisChef, mas com "UN DIFERE" (nota em UN, cadastro em KG, sem conversão registrada)
/** CÓD. FOR do item como o SisChef o mostra na descrição ("CÓD. FOR: 376611 CREME DE LEITE…" → "376611"); null quando não dá para ler. */
export const codForDoItem = (it: ItemNotaSefaz): string | null => /^\s*C[OÓ]D\.?\s*FOR\.?:?\s*(\S+)/i.exec(it.descricao ?? '')?.[1] ?? null
/** Os CÓD. FOR que o robô disse estarem com UN DIFERE sem conversão: o motivo é "UN DIFERE sem conversão na tela: CÓD. FOR 376611; 132534 (no app, …)". */
export function codsComUnDifere(motivo: string | null | undefined): string[] {
  const m = /UN DIFERE sem convers[ãa]o na tela:\s*([^(]*)/i.exec(motivo ?? '')
  return m ? [...new Set(m[1].match(/\d{2,}/g) ?? [])] : []
}
/** O robô parou (nota em "revisar") porque ESTE item, que já vem associado do SisChef, está com UN DIFERE e ninguém informou a conversão: é o que o Ivan tem
 *  de informar no app (a caixa de conversão do item). Não trava o Lançar — ele pode também registrar a conversão direto no SisChef. */
export function itemPedeConversao(n: NotaSefazLista, it: ItemNotaSefaz): boolean {
  if (n.lancamento_estado !== 'revisar' || !itemAssociado(it)) return false
  const cod = codForDoItem(it)
  return cod != null && codsComUnDifere(n.lancamento_motivo).includes(cod)
}
/** A conversão que o Ivan JÁ informou no app para um item que vem associado do SisChef (decisão com origem "sischef"), ou null. */
export function conversaoDeItemAssociado(n: NotaSefazLista, it: ItemNotaSefaz): number | null {
  if (it.n == null || !itemAssociado(it)) return null
  const d = n.associacoes_app?.[String(it.n)]
  return d != null && (d.origem ?? '').trim().toLowerCase() === 'sischef' ? conversaoDaDecisao(d) : null
}

// ---------- OR-16: trocar o produto de um item que o SisChef (ou o robô) já associou
/** O produto que o item tem no SisChef, como texto de código ("" quando não tem). */
const codigoDoItem = (it: ItemNotaSefaz): string => String(it.produto_id ?? '').trim()
const ehTroca = (d: AssociacaoApp | undefined | null): d is AssociacaoApp => d != null && (d.origem ?? '').trim().toLowerCase() === 'troca'
/**
 * A TROCA que o Ivan escolheu para um item que já vem associado do SisChef (decisão com origem "troca"), ou null. Só VALE enquanto o produto que ele
 * trocou (`trocar_de`) ainda é o do item no SisChef: se o item mudou lá, a troca ficou velha (trocaVelhaDoItem) e o robô não a aplica.
 */
export function trocaDoItem(n: NotaSefazLista, it: ItemNotaSefaz): AssociacaoApp | null {
  if (it.n == null || !itemAssociado(it)) return null
  const d = n.associacoes_app?.[String(it.n)]
  return ehTroca(d) && String(d.trocar_de ?? '').trim() === codigoDoItem(it) ? d : null
}
/** A troca gravada que NÃO vale mais, porque o produto do item mudou no SisChef depois dela (a tela avisa e deixa desfazer ou trocar de novo). */
export function trocaVelhaDoItem(n: NotaSefazLista, it: ItemNotaSefaz): AssociacaoApp | null {
  if (it.n == null || !itemAssociado(it)) return null
  const d = n.associacoes_app?.[String(it.n)]
  return ehTroca(d) && String(d.trocar_de ?? '').trim() !== codigoDoItem(it) ? d : null
}
export const AVISO_TROCA_VELHA = 'A troca ficou velha: o produto do item mudou no SisChef. Troque de novo ou desfaça a troca.'
/** "Vai trocar de X para Y ao lançar (você escolheu em dd/mm hh:mm)" — a frase da troca completa; a data sai quando a decisão não a trouxe. */
export function textoDaTroca(d: AssociacaoApp): string {
  const de = (d.trocar_de_nome ?? '').trim() || `produto ${d.trocar_de ?? ''}`.trim()
  const t = d.em ? new Date(d.em) : null
  const quando = t && !Number.isNaN(t.getTime())
    ? ` (você escolheu em ${String(t.getDate()).padStart(2, '0')}/${String(t.getMonth() + 1).padStart(2, '0')} ${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')})`
    : ''
  return `Vai trocar de ${de} para ${d.produto_nome} ao lançar${quando}`
}

/** A conversão da decisão foi informada (número > 0)? A régua é a mesma da caixa de associação (associacaoRegras.conversaoDaDecisao). */
const conversaoInformada = (d: AssociacaoApp): boolean => conversaoDaDecisao(d) != null
/**
 * O que ainda FALTA na decisão do app para um item sem produto no SisChef (texto para o Ivan), ou null = decisão completa. Só trava quando a conversão
 * é OBRIGATÓRIA (situacaoConversao: nota em UN/CX/… e produto "(KG)", CT ou PCT na lista — aí é certo que o SisChef vai pedir o fator) e ela não foi informada.
 * Nos outros casos ("opcional": produto "un", que é um chute pelo nome, ou produto novo sem unidade; "oculta": unidades iguais ou nota sem unidade) a
 * decisão está completa: o robô confere no cadastro vivo do SisChef e, se precisar da conversão, para a nota em "revisar" antes de gravar.
 */
function faltaNaDecisao(it: ItemNotaSefaz, d: AssociacaoApp | null): string | null {
  if (d == null) return it.n == null ? 'este item veio sem número na nota: associe no SisChef' : 'escolha o produto na caixa de associação'
  if (situacaoConversao(it.unidade_sischef, d.unidade) === 'obrigatoria' && !conversaoInformada(d)) {
    return `informe quanto vale 1 ${rotuloUnidade(it.unidade_sischef)} em ${rotuloUnidade(d.unidade)} na caixa de associação`
  }
  // O nome diz SIX PACK (fardo): com UN × UN o SisChef não pede conversão e cada fardo entraria como 1 unidade (NF 90049, 28/10/2026). A decisão só vale com o número informado;
  // "1" quer dizer que o produto do SisChef já é o fardo inteiro (o robô não multiplica por 1).
  const fardo = fardoPeloNome(it.descricao, it.unidade_sischef)
  if (fardo != null && !conversaoInformada(d)) {
    return `o nome da nota diz ${fardo.trecho}: informe quantas unidades do produto tem 1 ${rotuloUnidade(it.unidade_sischef) || 'unidade'} da nota (${fardo.fator}; se o produto já é o fardo inteiro, digite 1)`
  }
  return null
}

/** Itens da nota que o Ivan (ou o SisChef) ligou ao MESMO produto: quase sempre é engano (a Fanta escolhida como Coca-Cola na NF 90049, 28/10/2026; o SisChef marca "Repetido").
 *  Só avisa, não trava: duas linhas do mesmo produto com preços diferentes existem. Uma entrada por produto, com os números dos itens (na ordem da nota) e o nome. */
export interface ProdutoEmDoisItens { produto_id: number; nome: string; itens: number[] }
export function itensNoMesmoProduto(n: NotaSefazLista): ProdutoEmDoisItens[] {
  const porProduto = new Map<number, ProdutoEmDoisItens>()
  for (const it of n.itens) {
    if (it.n == null) continue
    let id: number | null = null
    let nome = ''
    if (itemSemProduto(it)) {
      const d = decisaoDoItem(n, it)
      if (d != null) { id = Number(d.produto_id); nome = d.produto_nome }
    } else if (trocaDoItem(n, it) != null) { // troca válida: conta o produto NOVO (OR-16)
      const d = trocaDoItem(n, it) as AssociacaoApp
      id = Number(d.produto_id); nome = d.produto_nome
    } else {
      id = Number(String(it.produto_id).trim())
      nome = (it.produto_nome ?? '').trim() || `produto ${id}`
    }
    if (id == null || !Number.isFinite(id) || id <= 0) continue
    const atual = porProduto.get(id)
    if (atual) atual.itens.push(it.n)
    else porProduto.set(id, { produto_id: id, nome, itens: [it.n] })
  }
  return [...porProduto.values()].filter((p) => p.itens.length >= 2)
}

/** A decisão do app para o item está COMPLETA (produto e, quando é certo que precisa, a conversão)? Só então o painel mostra o ✓ de "confirmado". */
export const decisaoCompleta = (it: ItemNotaSefaz, d: AssociacaoApp | null): boolean => d != null && faltaNaDecisao(it, d) == null

/**
 * O item ainda PEDE algo do Ivan no painel "Conferir itens e financeiro"? (pedido dele, 22/10/2026: o item confirmado sai da lista do que falta e vai para o resumo
 * dos confirmados, para a tela não ficar comprida). Pede quando:
 *  - não tem produto de verdade no SisChef e o app ainda não tem a decisão COMPLETA dele (falta o produto, ou a conversão que é certo que o SisChef vai pedir;
 *    item sem número na nota também, porque não há como decidi-lo no app) — o mesmo critério de `pendenciasParaLancar`;
 *  - já vem associado do SisChef, mas o robô parou dizendo que ele está com UN DIFERE e ninguém informou a conversão (`itemPedeConversao`).
 * Todo o resto está CONFIRMADO: o ✓ do SisChef ou a decisão completa do app.
 */
export function itemPedeAcao(n: NotaSefazLista, it: ItemNotaSefaz): boolean {
  if (itemSemProduto(it)) return faltaNaDecisao(it, decisaoDoItem(n, it)) != null
  const troca = trocaDoItem(n, it) // OR-16: troca incompleta (falta a conversão obrigatória) pede ação, como item sem produto
  if (troca != null) return faltaNaDecisao(it, troca) != null
  return itemPedeConversao(n, it) && conversaoDeItemAssociado(n, it) == null
}

// ---------- "Tirar a conversão e lançar de novo" (pedido do Ivan, 14/11/2026)
/** Um item cuja conversão o toque vai apagar: `via` diz por qual função do banco — "associar" regrava o MESMO produto sem o número (item escolhido no app: cot_nfe_associar);
 *  "converter" apaga a conversão de um item que já vem associado do SisChef (decisão de origem "sischef": cot_nfe_converter_item, que só apaga as dessa origem). */
export interface AlvoTirarConversao extends ConversaoDesnecessaria { via: 'associar' | 'converter'; produtoId: number }
export interface PlanoTirarConversao {
  /** Os itens que o robô apontou (para a frase). */
  itens: ConversaoDesnecessaria[]
  /** O que o motivo diz além disto ('' = só isto): com outro problema na nota, o toque só tira o número, não lança. */
  resto: string
  /** Os itens que AINDA têm o número gravado no app; vazio = já foi tirado (falta só lançar). */
  alvos: AlvoTirarConversao[]
  /** A nota como fica depois do toque (para saber, antes de gravar, se o Lançar vai estar liberado). */
  notaDepois: NotaSefazLista
}
/**
 * O robô devolveu a nota dizendo que o número informado na conversão de um item não serve, porque a nota e o produto já estão na mesma unidade (Long Way, 14/11/2026: o 0,24 do
 * pacote de 240 g)? Então o plano do botão "Tirar a conversão e lançar de novo": quais itens ainda têm o número e por onde apagá-lo. Fora desse caso, null.
 */
export function planoTirarConversao(n: NotaSefazLista): PlanoTirarConversao | null {
  if (n.lancamento_estado !== 'revisar') return null
  const lido = conversoesDaSugestao(n) ?? conversoesDesnecessarias(n.lancamento_motivo) // etapa 6: a sugestão do robô primeiro; sem ela, o texto como sempre
  if (!lido) return null
  const depois: Record<string, AssociacaoApp> = { ...(n.associacoes_app ?? {}) }
  const alvos: AlvoTirarConversao[] = []
  for (const c of lido.itens) {
    const d = n.associacoes_app?.[String(c.n)]
    const produtoId = Number(d?.produto_id)
    if (d == null || conversaoDaDecisao(d) == null || !Number.isInteger(produtoId) || produtoId <= 0) continue
    if ((d.origem ?? '').trim().toLowerCase() === 'sischef') {
      alvos.push({ ...c, via: 'converter', produtoId })
      delete depois[String(c.n)]
    } else {
      alvos.push({ ...c, via: 'associar', produtoId })
      depois[String(c.n)] = { ...d, conversao: null }
    }
  }
  return { itens: lido.itens, resto: lido.resto, alvos, notaDepois: { ...n, associacoes_app: depois } }
}

// ---------- sugestões com NÚMERO PRONTO (etapas 4 a 6 do inventário dos erros do robô, 14/11/2026; pedido do Ivan, leigo)
// O robô devolveu a nota ("revisar") porque falta ou está errado um número que o app tira de uma fonte CERTA: o nome do produto na nota ("168UN", "395G"), os boletos que a própria nota traz ou a forma de
// pagamento que o app lembra deste fornecedor. A faixa mostra o número com a conta e um botão que o aceita (grava pelas funções que já existem e lança junto, sob as mesmas travas do botão Lançar).
// REGRA DURA: com dúvida entre dois valores, ou sem a prova de que nada foi criado no SisChef, o plano é null e a tela mostra o que mostrava antes.

/** Um item cuja conversão o toque vai gravar. `via`: "associar" regrava o MESMO produto escolhido no app com a conversão (cot_nfe_associar); "converter" grava a conversão de um item que já vem associado do SisChef
 *  (cot_nfe_converter_item). `gravado`: o número sugerido já está gravado (falta só lançar). */
export interface SugestaoConversao extends FraseConversao { via: 'associar' | 'converter'; produtoId: number; gravado: boolean }
export interface PlanoConversaoSugerida {
  sugestoes: SugestaoConversao[]
  /** O que o motivo diz além disto ('' = só isto): com outro problema na nota, o toque só grava o número, não lança. */
  resto: string
  /** A nota como fica depois de gravar (para saber, antes, se o Lançar vai estar liberado). */
  notaDepois: NotaSefazLista
}
const nomeDaNota = (descricao: string): string => descricao.replace(/^\s*C[OÓ]D\.?\s*FOR\.?:?\s*\S+\s*(?:##)?\s*/i, '').replace(/\s*-\s*INSUMOS\s*$/i, '').replace(/\s+/g, ' ').trim()
/** Ketchup (ou catchup) em sachê, como o robô o reconhece (regra_ketchup.eh_ketchup_sachet). */
const ehKetchupSachet = (descricao: string): boolean => {
  const t = descricao.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase()
  return /KETCHUP|CATCHUP/.test(t) && /SACH|(?<![A-Z0-9])SCH?(?![A-Z0-9])/.test(t)
}
/** O número do NOME para um item com UN DIFERE: SÓ o peso ("395G"), com a nota em UN e o produto em KG (o de-para é por unidade; a unidade do produto é conferida em sugestaoDoItem). A embalagem genérica do nome ("C/ 12", "PCT/15",
 *  "168UN", "SIX PACK") NÃO entra aqui: com a nota em CX ou FD cabem vários pacotes numa caixa e o número sairia errado (revisão independente de 14/11/2026). Só o ketchup sachê usa o nome da embalagem, porque o robô valida esse número. */
function numeroDoNomeDoItem(it: ItemNotaSefaz): { numero: number; trecho: string } | null {
  // O nome que traz peso E embalagem ("56G C/ 30", "56G CX 30UN", "200G FD C/ 10") não diz o peso por unidade da nota: sem sugestão.
  if (embalagemPeloNome(it.descricao, 'UN') != null || /\b(?:C|PCT|CX|FD)\s*\/?\s*\d|\d\s*(?:UN|UND)\b/i.test(it.descricao ?? '')) return null
  const peso = pesoPeloNome(it.descricao, it.unidade_nota)
  return peso ? { numero: peso.kg, trecho: peso.trecho } : null
}
function sugestaoDoItem(n: NotaSefazLista, it: ItemNotaSefaz, numero: number, trecho: string, aceitaOutroGravado: boolean, tipo: 'peso' | 'ketchup'): SugestaoConversao | null {
  if (it.n == null || !Number.isInteger(it.n) || it.n <= 0) return null
  const d = n.associacoes_app?.[String(it.n)] ?? null
  const produtoDoApp = Number(d?.produto_id)
  const decididoNoApp = d != null && (d.origem ?? '').trim().toLowerCase() !== 'sischef' && Number.isInteger(produtoDoApp) && produtoDoApp > 0
  const produtoId = decididoNoApp ? produtoDoApp : Number(it.produto_id)
  if (!Number.isInteger(produtoId) || produtoId <= 0) return null
  const produtoNome = ((decididoNoApp ? d?.produto_nome : it.produto_nome) ?? '').trim() || (it.produto_nome ?? '').trim()
  if (produtoNome === '') return null
  const qtd = Number(it.qtd)
  if (it.qtd == null || !(qtd > 0)) return null
  // A nota lida precisa trazer a quantidade e a unidade ORIGINAIS e a linha não pode ter sido convertida pelo SisChef (senão a conta sairia "120 × 168"); sem isso, nenhuma sugestão.
  const unidadeNota = rotuloUnidade(it.unidade_nota)
  if (unidadeNota === '' || it.qtd_nota == null || Number(it.qtd_nota) !== qtd) return null
  // Cada lado com a sua unidade: a do produto é a da decisão do app (item sem produto no SisChef; lá a unidade_sischef é a da NOTA) ou, senão, a do SisChef.
  const unidadeProduto = rotuloUnidade(decididoNoApp ? d?.unidade : it.unidade_sischef)
  if (tipo === 'peso' ? !(unidadeNota === 'UN' && unidadeProduto === 'KG') : !(unidadeProduto === 'UN' && ['UN', 'CX', 'FD', 'PCT'].includes(unidadeNota))) return null
  const antes = conversaoDaDecisao(d)
  if (antes != null && antes !== numero && !aceitaOutroGravado) return null
  const leitura = leituraDaEntrada(qtd, null, numero, unidadeProduto)
  if (leitura == null) return null
  return { n: it.n, nome: nomeDaNota(it.descricao), produtoNome, numero, trecho, conta: leitura.conta, antes: antes != null && antes !== numero ? antes : null, via: decididoNoApp ? 'associar' : 'converter', produtoId, gravado: antes === numero }
}
/**
 * O robô parou pedindo uma conversão (UN DIFERE sem conversão, ou o ketchup sachê com o fator errado) e o NOME do item diz o número? Então o plano do botão "Usar N e lançar", com a conta à vista. Todos os itens que
 * o robô apontou precisam ter um número seguro, senão null. O ketchup só vale se o número que o robô diz é o MESMO que o nome do item diz e só há UM item de ketchup assim na nota.
 */
export function planoConversaoSugerida(n: NotaSefazLista): PlanoConversaoSugerida | null {
  if (n.lancamento_estado !== 'revisar') return null
  const texto = (n.lancamento_motivo ?? '').replace(/\s+/g, ' ').trim()
  if (!semSinalDeLancamento(texto)) return null
  const pedido = conversoesPedidasPeloRobo(texto)
  if (!pedido) return null
  const sugestoes: SugestaoConversao[] = []
  const juntar = (s: SugestaoConversao | null): boolean => {
    if (s == null) return false
    const ja = sugestoes.find((x) => x.n === s.n)
    if (ja) return ja.numero === s.numero
    sugestoes.push(s)
    return true
  }
  for (const cod of pedido.cods) {
    const itens = n.itens.filter((x) => codForDoItem(x) === cod)
    if (itens.length !== 1) return null
    const doNome = numeroDoNomeDoItem(itens[0])
    if (doNome == null || !juntar(sugestaoDoItem(n, itens[0], doNome.numero, doNome.trecho, false, 'peso'))) return null
  }
  for (const fator of pedido.fatores) {
    const candidatos = n.itens.filter((x) => ehKetchupSachet(x.descricao) && embalagemPeloNome(x.descricao, 'UN')?.fator === fator)
    if (candidatos.length !== 1) return null
    const trecho = embalagemPeloNome(candidatos[0].descricao, 'UN')?.trecho ?? String(fator)
    if (!juntar(sugestaoDoItem(n, candidatos[0], fator, trecho, true, 'ketchup'))) return null
  }
  if (sugestoes.length === 0) return null
  const depois: Record<string, AssociacaoApp> = { ...(n.associacoes_app ?? {}) }
  for (const s of sugestoes) {
    const d = depois[String(s.n)]
    depois[String(s.n)] = d ? { ...d, conversao: s.numero } : { produto_id: s.produtoId, produto_nome: s.produtoNome, unidade: null, conversao: s.numero, origem: s.via === 'converter' ? 'sischef' : 'app' }
  }
  return { sugestoes, resto: pedido.resto, notaDepois: { ...n, associacoes_app: depois } }
}

/** Usar os boletos da nota: o robô disse que o XML já traz boletos e que as parcelas digitadas eram outras; o app tem os MESMOS boletos e a soma deles fecha com o valor da nota. */
export interface PlanoBoletosDaNota { boletos: BoletoDoRobo[]; parcelas: ParcelaNota[]; soma: number; resto: string }
export function planoBoletosDaNota(n: NotaSefazLista): PlanoBoletosDaNota | null {
  if (n.lancamento_estado !== 'revisar') return null
  const texto = (n.lancamento_motivo ?? '').replace(/\s+/g, ' ').trim()
  if (!semSinalDeLancamento(texto)) return null
  const lido = boletosDaNotaPrevalecem(texto)
  if (!lido || ehPagamentoSemanal(n)) return null
  const fin = resumoFinanceiro(n)
  if (!fin.bate) return null
  const chave = (valor: number, vencimento: string | null): string => `${Math.round(valor * 100)}|${(vencimento ?? '').slice(0, 10)}`
  const doApp = fin.parcelas.map((p) => chave(p.valor, p.vencimento)).sort()
  const doRobo = lido.boletos.map((b) => chave(b.valor, b.vencimento)).sort()
  if (doApp.length !== doRobo.length || doApp.some((x, i) => x !== doRobo[i])) return null
  return { boletos: lido.boletos, parcelas: fin.parcelas, soma: fin.soma, resto: lido.resto }
}

/** A forma que o app lembra deste fornecedor, quando o robô recusou a forma da nota. Banco e aparelho lembrando formas DIFERENTES = dúvida = null. Só Boleto, Dinheiro e Tesouraria (Pix e cartão nunca vêm sozinhos). */
export function planoFormaLembrada(n: NotaSefazLista, padroes: Record<string, string> | undefined): FormaLembrada | null {
  if (n.lancamento_estado !== 'revisar') return null
  const texto = (n.lancamento_motivo ?? '').replace(/\s+/g, ' ').trim()
  if (!semSinalDeLancamento(texto)) return null
  const recusada = formaRecusadaPeloRobo(texto)
  if (!recusada) return null
  const doBanco = formaPadraoDoFornecedor(n, padroes)
  const doAparelho = formaLembrada(n.emitente)
  if (doBanco && doAparelho && doBanco !== doAparelho) return null
  const forma = doBanco ?? doAparelho
  if (!forma) return null
  // Boleto só quando a nota traz parcelas que fecham com o valor; Dinheiro e Tesouraria nunca quando o XML traz boletos (não criariam a conta a pagar).
  const fin = resumoFinanceiro(n)
  if (forma === 'boleto' ? !fin.bate : !fin.lido || fin.parcelas.length > 0) return null
  return forma ? { forma, rotulo: rotuloForma(forma), origem: doBanco ? 'banco' : 'aparelho', resto: recusada.resto } : null
}

/** Item sem produto no SisChef cuja decisão do app está INCOMPLETA: é o que ainda TRAVA o Lançar (etapa 2). `falta` diz o que fazer no app; as unidades
 *  vêm para a tela montar o pedido de conversão. `codigo`/`nome` nulos = ainda sem produto escolhido; com produto = falta só a conversão. */
export interface PendenciaParaLancar extends PendenciaSischef { n: number | null; falta: string; unidadeNota: string | null; unidadeProduto: string | null }
export function pendenciasParaLancar(n: NotaSefazLista): PendenciaParaLancar[] {
  const pendencias: PendenciaParaLancar[] = []
  for (const it of n.itens) {
    // OR-16: item que veio associado mas tem troca válida AINDA incompleta trava como item sem produto (o produto que conta é o NOVO)
    const d = itemSemProduto(it) ? decisaoDoItem(n, it) : trocaDoItem(n, it)
    if (!itemSemProduto(it) && d == null) continue
    const falta = faltaNaDecisao(it, d)
    if (falta == null) continue
    pendencias.push({
      descricao: it.descricao ?? 'item', codigo: d?.produto_id ?? null, nome: d?.produto_nome ?? null, n: it.n ?? null, falta,
      unidadeNota: it.unidade_sischef ?? null, unidadeProduto: d?.unidade ?? null,
    })
  }
  return pendencias
}

/** O que o robô vai associar na tela do SisChef ao lançar (etapa 2): item sem produto no SisChef com decisão COMPLETA do app. `conversao` = o que o
 *  robô digita no modal de conversão (null = não digita). Essa associação fica gravada no SisChef para as próximas notas do fornecedor: a tela avisa.
 *  `unidadeIncerta` = o app não tem certeza de que o robô vai conseguir associar sem parar: ou a conversão era "opcional" e ficou vazia (a unidade do
 *  produto na lista é um palpite; o robô pode parar pedindo o fator depois de olhar o cadastro vivo), ou a NOTA veio sem unidade (`unidadeNota` vazia:
 *  o robô não associa às cegas e para pedindo uma nova leitura). A decisão vale nos dois casos, mas a tela avisa ao lado do item, para o Ivan não
 *  se surpreender com um "revisar" logo depois de lançar. */
export interface AssociacaoPeloRobo {
  n: number; descricao: string; produto_id: number; produto_nome: string; conversao: number | null; unidadeNota: string | null; unidadeProduto: string | null
  unidadeIncerta: boolean
  /** OR-16: quando é uma TROCA (o item veio associado do SisChef), o produto de que o robô vai trocar; null = associação normal. */
  trocarDe?: { codigo: string; nome: string } | null
}
export function associacoesPeloRobo(n: NotaSefazLista): AssociacaoPeloRobo[] {
  const lista: AssociacaoPeloRobo[] = []
  for (const it of n.itens) {
    if (it.n == null) continue
    const semProduto = itemSemProduto(it)
    const d = semProduto ? decisaoDoItem(n, it) : trocaDoItem(n, it)
    if (d == null || faltaNaDecisao(it, d) != null) continue
    const conversao = conversaoDaDecisao(d)
    lista.push({
      n: it.n, descricao: it.descricao ?? 'item', produto_id: d.produto_id, produto_nome: d.produto_nome,
      conversao, unidadeNota: it.unidade_sischef ?? null, unidadeProduto: d.unidade ?? null,
      // sem conversão informada, a dúvida existe quando o app só desconfia das unidades (não "oculta") OU quando a nota nem trouxe a unidade
      unidadeIncerta: conversao == null && (rotuloUnidade(it.unidade_sischef) === '' || situacaoConversao(it.unidade_sischef, d.unidade) !== 'oculta'),
      ...(semProduto ? {} : { trocarDe: { codigo: String(d.trocar_de ?? ''), nome: (d.trocar_de_nome ?? '').trim() || `produto ${d.trocar_de ?? ''}` } }),
    })
  }
  return lista
}

/** Bloqueio que só diz "falta produto (ou conversão) no app/SisChef": a nota ainda NÃO pode ser lançada, mas dá para preparar o resto (forma de
 *  pagamento e parcelas). */
export const bloqueioDeProduto = (b: string): boolean => b === AVISO_ITEM_SEM_PRODUTO || b === AVISO_FALTA_CONVERSAO
const contaEspecial = (emitente: string): boolean => /KONDO|MERCADO\s+LIVRE/.test(emitente.toUpperCase())

/** Motivos (em português) pelos quais esta nota NÃO pode ser lançada pelo app; lista vazia = pode. Item sem produto no SisChef só conta enquanto a
 *  decisão do app para ele está incompleta (pendenciasParaLancar): com todas completas, o robô associa ao lançar. */
export function bloqueiosDaNota(n: NotaSefazLista): string[] {
  const b: string[] = []
  if (contaEspecial(n.emitente)) b.push(AVISO_CONTA_ESPECIAL)
  if (n.itens.length === 0) b.push(AVISO_SEM_ITENS)
  const pendencias = pendenciasParaLancar(n)
  if (pendencias.length > 0) b.push(pendencias.every((p) => p.codigo != null) ? AVISO_FALTA_CONVERSAO : AVISO_ITEM_SEM_PRODUTO)
  return b
}

// ---------- excluir (descartar) nota: regra 3 do Ivan (06/10), ampliada em 03/11/2026
/** Início do motivo guardado quando a nota foi excluída por não ter itens (a lista de excluídas o reconhece por ele). */
export const MOTIVO_SEM_ITENS = 'Sem itens (XML resumido)'

/**
 * Regra 3 do Ivan (06/10): só a nota que NÃO dava para lançar podia ser descartada. Em 03/11/2026 ele pediu "um botão excluir" para a nota que
 * não quer lançar mesmo estando em ordem (a De Marchi 113871, devolvida, só mostrava "Falta as parcelas" e ficou sem o botão): agora QUALQUER
 * nota da lista pode ser EXCLUÍDA (no banco, "descartada"): sai da lista e o robô nunca a lança; nada muda no SisChef nem na SEFAZ e dá para
 * desfazer. Nunca a pela metade ('erro': o pedido já existe no SisChef, a nota fica à vista até alguém conferir) nem a que o robô está
 * lançando agora. O banco confere tudo de novo (cot_nfe_descartar): a tela só esconde o botão onde o banco recusaria.
 */
export function podeDescartar(n: NotaSefazLista): boolean {
  const estado = n.lancamento_estado ?? null
  if (estado === 'erro') return false
  if (estado === 'lancando' && !lancandoPresa(n)) return false
  return true
}

/**
 * Por que a nota está sendo excluída (guardado na nota, até 300 letras): o(s) motivo(s) pelos quais ela não dá para lançar, se houver, e o que o
 * Ivan escreveu (`dito`, opcional: "devolvida"). Os motivos do app vêm primeiro (a lista de excluídas reconhece o "Sem itens" pelo começo).
 * Sem motivo nenhum devolve '' (o banco guarda nulo).
 */
export function motivoDoDescarte(n: NotaSefazLista, dito = ''): string {
  const partes: string[] = []
  if (n.itens.length === 0) partes.push(MOTIVO_SEM_ITENS)
  // o motivo gravado diz o que de fato travou: item ainda sem produto escolhido, ou produto já confirmado no app ao qual só faltava a conversão
  const pendencias = pendenciasParaLancar(n)
  if (pendencias.some((p) => p.codigo == null)) partes.push('Item sem produto no SisChef')
  if (pendencias.some((p) => p.codigo != null)) partes.push('Item confirmado no app sem a conversão de unidade')
  if (contaEspecial(n.emitente)) partes.push('Conta especial')
  if (n.lancamento_estado === 'revisar') partes.push(`O robô parou: ${traduzirMotivo(n.lancamento_motivo, n.itens) || 'confira a nota'}`)
  const escrito = dito.replace(/\s+/g, ' ').trim()
  if (escrito) partes.push(escrito)
  return partes.join('; ').slice(0, 300)
}

/** Nota descartada por não ter itens que AGORA veio com itens (o XML completo chegou): vale avisar o Ivan para ele reconsiderar. */
export const descartadaVoltouComItens = (n: NotaSefazLista): boolean =>
  (n.descartada_motivo ?? '').startsWith(MOTIVO_SEM_ITENS) && n.itens.length > 0

// ---------- 'lancando' preso
/** Mesmo limite da Edge Function lancar-nfe (MINUTOS_TRAVA): uma reserva 'lancando' mais velha que isto é dada como presa (o run
 *  caiu ou o GitHub o cancelou na fila) e o servidor aceita reservar de novo. A tela espelha a regra para não travar o botão. */
export const MINUTOS_PRESA = 30
export const AVISO_PRESA = 'O robô não respondeu em 30 min. Confira no SisChef se a nota entrou; se não entrou, pode lançar de novo.'

/** A nota está 'lancando' há mais de MINUTOS_PRESA (carimbo da reserva). Sem carimbo legível, NÃO é presa (fica travada). */
export function lancandoPresa(n: NotaSefazLista, agoraMs: number = Date.now()): boolean {
  if (n.lancamento_estado !== 'lancando' || !n.lancamento_estado_em) return false
  const desde = Date.parse(n.lancamento_estado_em)
  return Number.isFinite(desde) && agoraMs - desde > MINUTOS_PRESA * 60_000
}

/** Quem o robô está lançando agora, vista de OUTRA nota (o aviso "Aguarde" do Ivan, 31/10/2026: "qual nota?"): "A LTDA · NF 000094915", com o nome que a tela
 *  usa (`nomeDe`). null quando nenhuma outra nota está 'lancando' (a presa, há mais de 30 min, não conta — como no bloqueio do botão). */
export function quemEstaLancando(notas: NotaSefazLista[], chaveDestaNota: string, nomeDe: (n: NotaSefazLista) => string, agoraMs: number = Date.now()): string | null {
  const outra = notas.find((o) => o.chave !== chaveDestaNota && o.lancamento_estado === 'lancando' && !lancandoPresa(o, agoraMs))
  return outra ? `${nomeDe(outra)} · NF ${outra.numero}` : null
}

/**
 * Nota COM FRETE que o robô deixou de propósito com o pedido aberto no SisChef (desfecho FRETE_ABERTO, 10/10/2026): o estado vem como 'erro' (a aba não deixa lançar de
 * novo), mas NÃO é falha — falta o funcionário lançar o boleto do frete e finalizar a compra no SisChef. O motivo do robô traz "aberto na tela de pagamento com o frete".
 */
export const freteAberto = (estado: EstadoLancamentoNfe | null | undefined, motivo: string | null | undefined): boolean =>
  estado === 'erro' && /aberto na tela de pagamento com o frete/i.test(motivo ?? '')
export const TEXTO_FRETE_ABERTO = 'Pedido aberto no SisChef com o frete: falta lançar o boleto do frete e finalizar a compra lá (não lance de novo aqui)'

/** Texto do estado da nota (null = nunca disparada). Com os `itens` da nota, o motivo do robô que a regra reconhece vem em 3 linhas: que nada foi lançado, por
 *  quê (com o produto pelo nome) e o que fazer (a tela mostra as quebras de linha). */
export function textoDoEstado(estado: EstadoLancamentoNfe | null | undefined, motivo: string | null | undefined, itens?: ItemNotaSefaz[], sugestoes?: SugestaoDoRobo[] | null): string | null {
  const m = traduzirMotivo(motivo, itens)
  if (freteAberto(estado, motivo)) return TEXTO_FRETE_ABERTO
  switch (estado) {
    case 'lancando': return 'Lançando… (o robô está trabalhando)'
    case 'revisar': {
      const iguais = itensMesmoCodigoDeSugestoes(estado, motivo, sugestoes) // etapa 6: dois itens com o mesmo CÓD. FOR, vindo do dado do robô
      if (iguais) return fraseItensMesmoCodigo(iguais)
      const passageiro = motivoPassageiro(motivo) // frase curta de quem passa sozinho (e diz se algo foi lançado); a tela põe o botão "Tentar de novo" quando é seguro
      if (passageiro) return passageiro.frase
      const explicado = explicarMotivoDoRobo(motivo, itens)
      if (explicado) return `Precisa de você — nada foi lançado.\nPor quê: ${explicado.porque}\nO que fazer: ${explicado.fazer}`
      return m ? `Precisa de você: ${m}` : 'Precisa de você: confira a nota'
    }
    case 'erro': return 'Ficou pela metade — NÃO lance de novo (chame o Ivan/confira no SisChef)'
    case 'ensaio_ok': return m ? `Ensaio ok (nada foi criado): ${m}` : 'Ensaio ok (nada foi criado)'
    default: return null
  }
}

// ---------- etiqueta no título da nota FECHADA
export type TomEtiqueta = 'erro' | 'aviso' | 'ok' | 'andamento'
export interface EtiquetaNota { texto: string; tom: TomEtiqueta }
/**
 * A etiqueta curta que fica no TÍTULO da nota, ao lado do nome (pedido do Ivan, 21/10/2026: a nota começa fechada e só o título aparece).
 * Existe para o aviso importante NÃO sumir junto com a nota fechada: "Ficou pela metade" em vermelho, por exemplo, diz que não se lança de novo
 * antes de abrir. Cada etiqueta repete o que a nota já diz lá dentro (mesmas condições); a ordem é a de importância. Sem nada a dizer, null.
 */
export function etiquetaDaNota(p: {
  estado: EstadoLancamentoNfe | null | undefined
  /** o robô "lançando" há mais de 30 min (presa): vira "Precisa de você". */
  presa: boolean
  /** pedido aberto no SisChef com o frete (não é falha: falta o funcionário terminar lá). */
  freteAberto: boolean
  /** trava que o app não resolve (conta especial, nota sem itens…): só o Ivan, fora do app. */
  bloqueada: boolean
  /** falta produto/conversão em algum item, o frete a confirmar ou a data da MAUES a decidir. */
  faltaDecidir: boolean
  /** boleto sem duplicatas no XML e as parcelas digitadas ainda não fecham com o valor da nota. */
  faltaParcelas: boolean
  /** o financeiro do XML não fecha com o valor da nota, ou a nota é de bonificação mas traz boletos (aviso amarelo dentro da nota). */
  financeiroNaoFecha: boolean
  /** "Pronta para lançar": itens com produto, boletos que fecham, Boleto marcado — ou bonificação sem cobrança pronta em "só estoque". */
  pronta: boolean
  /** nenhuma forma de pagamento marcada (PIX e cartão nunca vêm marcados). */
  semForma: boolean
  /** algum item com o preço por unidade de estoque fora do normal (aviso amarelo dentro da nota; 29/10/2026). Ausente = não. */
  precoForaDoNormal?: boolean
}): EtiquetaNota | null {
  if (p.freteAberto) return { texto: 'Falta terminar no SisChef', tom: 'aviso' }
  if (p.estado === 'erro') return { texto: 'Ficou pela metade', tom: 'erro' }
  if (p.estado === 'lancando' && !p.presa) return { texto: 'Lançando…', tom: 'andamento' }
  if (p.estado === 'revisar' || p.presa) return { texto: 'Precisa de você', tom: 'aviso' }
  if (p.estado === 'ensaio_ok') return { texto: 'Ensaio ok', tom: 'ok' }
  if (p.bloqueada) return { texto: 'Precisa de você', tom: 'aviso' }
  if (p.faltaDecidir) return { texto: 'Falta decidir', tom: 'aviso' }
  if (p.faltaParcelas) return { texto: 'Falta as parcelas', tom: 'aviso' }
  if (p.financeiroNaoFecha) return { texto: 'Confira o financeiro', tom: 'aviso' }
  if (p.precoForaDoNormal) return { texto: 'Confira os preços', tom: 'aviso' }
  if (p.pronta) return { texto: 'Pronta', tom: 'ok' }
  if (p.semForma) return { texto: 'Falta como pagar', tom: 'aviso' }
  return null
}

// ---------- nota "pronta" (regra 2 do Ivan) e conferência do financeiro
/**
 * Diferença aceita entre a soma dos boletos e o valor da nota (R$): NENHUMA. Regra 4 do Ivan (06/10): o que importa é o total lançado ser igual ao
 * total da nota; as parcelas podem ser iguais ou diferentes, mas a soma tem de bater ao centavo. É a mesma exigência do robô (TOL_TOTAL = 0,005
 * sobre valores de 2 casas): se o app aceitasse 1 centavo de diferença, o robô pararia a nota depois do disparo.
 */
export const TOLERANCIA_FINANCEIRO = 0
/** Quantas notas seguidas em boleto, sem problema, para o fornecedor contar como "aprendido". */
export const NOTAS_PARA_APRENDER = 3

const arredondar = (v: number): number => Math.round(v * 100) / 100

export interface ResumoFinanceiro {
  /** XML lido (parcelas conhecidas)? */
  lido: boolean
  parcelas: ParcelaNota[]
  soma: number
  total: number | null
  /** soma - total, em reais (já arredondada); null se não dá para comparar. */
  diferenca: number | null
  /** Tem boleto e a soma fecha com o valor da nota. */
  bate: boolean
}

/** Financeiro da nota (boletos do XML contra o valor da nota), para o painel de conferir e para marcar a nota como pronta. */
export function resumoFinanceiro(n: NotaSefazLista): ResumoFinanceiro {
  const parcelas = Array.isArray(n.parcelas) ? n.parcelas : []
  const lido = Array.isArray(n.parcelas)
  const soma = arredondar(parcelas.reduce((t, p) => t + (Number.isFinite(p.valor) ? p.valor : 0), 0))
  const total = n.valor_nf == null ? null : arredondar(n.valor_nf)
  const diferenca = lido && total != null ? arredondar(soma - total) : null
  const bate = lido && parcelas.length > 0 && diferenca != null && Math.abs(diferenca) <= TOLERANCIA_FINANCEIRO
  return { lido, parcelas, soma, total, diferenca, bate }
}

export interface ProntidaoNota {
  pronta: boolean
  motivos: string[]
  /** O motivo ligado ao financeiro (boletos), ou null: a tela mostra só este, os de item/conta já têm aviso próprio. */
  financeiro: string | null
}

/**
 * Regra 2 do Ivan: a nota está "pronta" (só falta lançar) quando TODOS os itens estão associados no SisChef — ou, desde a etapa 2, têm decisão
 * completa do app, que o robô aplica ao lançar —, o pagamento é em boleto (a nota tem duplicatas) e os boletos fecham com o valor da nota.
 * Qualquer coisa fora disso vira motivo, em português, e a nota segue o fluxo normal (conferir e escolher como pagar). Nota bloqueada, lançando
 * ou pela metade nunca é "pronta". Exceções da bonificação (CFOP 5910/6910): sem cobrança (XML sem boletos) não precisa de boleto para estar pronta; COM boletos
 * nunca está pronta (o Ivan confere com o fornecedor se há algo a pagar).
 */
export function prontidaoDaNota(n: NotaSefazLista): ProntidaoNota {
  const motivos: string[] = []
  if (n.itens.length === 0) motivos.push('A nota chegou sem itens')
  const pendencias = pendenciasParaLancar(n)
  const semProduto = pendencias.filter((p) => p.codigo == null).length
  const semConversao = pendencias.length - semProduto
  if (semProduto > 0) motivos.push(semProduto === 1 ? '1 item sem produto no SisChef' : `${semProduto} itens sem produto no SisChef`)
  if (semConversao > 0) {
    motivos.push(semConversao === 1
      ? '1 item confirmado no app sem a conversão de unidade'
      : `${semConversao} itens confirmados no app sem a conversão de unidade`)
  }
  const f = resumoFinanceiro(n)
  let financeiro: string | null = null
  // Bonificação sem cobrança (CFOP 5910/6910, XML lido e sem boletos): entra só no estoque, não há boleto a conferir — a nota pode estar pronta sem ele.
  if (bonificacaoSemCobranca(n)) financeiro = null
  // Regra do Ivan (07/10): com o XML por ler, o que ele digitar no app vale — a nota segue NÃO pronta (não há boleto conferido), mas a tela abre o editor.
  else if (!f.lido) financeiro = 'Boletos ainda não lidos do arquivo da nota: se for boleto, digite as parcelas (o que você digitar vale; se o arquivo da nota trouxer boletos, eles prevalecem e o robô avisa)'
  else if (f.parcelas.length === 0) financeiro = 'O arquivo da nota não traz boletos: digite as parcelas ou escolha outra forma de pagamento'
  else if (!f.bate) financeiro = 'Os boletos não fecham com o valor da nota'
  if (financeiro) motivos.push(financeiro)
  // Bonificação que TRAZ boletos: nunca fica "pronta" sozinha — o Ivan confere com o fornecedor se há algo a pagar (a forma de pagamento segue a de sempre).
  if (bonificacaoComBoletos(n)) motivos.push(AVISO_BONIFICACAO_COM_BOLETO)
  if (contaEspecial(n.emitente)) motivos.push(AVISO_CONTA_ESPECIAL)
  if (freteAberto(n.lancamento_estado, n.lancamento_motivo)) motivos.push('Pedido aberto no SisChef com o frete: falta o boleto do frete e finalizar a compra lá')
  else if (n.lancamento_estado === 'erro') motivos.push('Ficou pela metade: não lance de novo')
  if (n.lancamento_estado === 'revisar' && n.lancamento_motivo) motivos.push(`Precisa de você: ${traduzirMotivo(n.lancamento_motivo, n.itens)}`)
  return { pronta: motivos.length === 0, motivos, financeiro }
}

/** O fornecedor já "aprendeu"? (NOTAS_PARA_APRENDER ou mais notas seguidas lançadas em boleto.) */
export function fornecedorAprendido(n: NotaSefazLista, seguidas: Record<string, number> | undefined): number {
  const c = n.cnpj_emitente ? seguidas?.[n.cnpj_emitente] ?? 0 : 0
  return c >= NOTAS_PARA_APRENDER ? c : 0
}

// ---------- parcelas DIGITADAS pelo Ivan (boleto cujo XML não traz as duplicatas)
/**
 * REGRA PROVISÓRIA (Ivan, 06/10/2026): fornecedores cujo XML vem SEM a forma de pagamento e sem duplicatas (falha DELES). A forma
 * real é decidida pelo Ivan em cada nota (boleto, cartão de crédito, outras): nunca assumir. Quando o fornecedor corrigir o XML o
 * Ivan avisa e o fornecedor sai desta lista. Chave = CNPJ (14 dígitos, sem pontuação).
 */
export const FORNECEDORES_XML_SEM_PAGAMENTO: Record<string, string> = { '03995515011363': 'MATEUS SUPERMERCADOS' }

/** Linha do editor: vencimento (aaaa-mm-dd, do campo de data) e valor como foi digitado (pt-BR). */
export interface LinhaParcela { vencimento: string; valor: string }

/** "1.234,56" / "1234,5" / "R$ 100" -> 1234.56 / 1234.5 / 100; texto fora do formato, zero ou negativo -> null. */
export function parseValorBr(texto: string): number | null {
  const t = texto.trim().replace(/^R\$\s*/i, '')
  if (!/^(\d{1,3}(\.\d{3})+|\d+)(,\d{1,2})?$/.test(t)) return null
  const n = Number(t.replace(/\./g, '').replace(',', '.'))
  return Number.isFinite(n) && n > 0 && n <= 10_000_000 ? Math.round(n * 100) / 100 : null
}
export const formatarValorBr = (v: number): string => v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/**
 * Divide o valor da nota em `n` parcelas IGUAIS ao centavo, com o centavo que sobra na ÚLTIMA — para a soma fechar com a nota (regra 4 do Ivan). R$ 1.794,49 em 3
 * não dá 3 valores iguais (598,16 × 3 = 1.794,48): fica 598,16 + 598,16 + 598,17. Devolve os valores no formato da tela ("598,16"), ou null se não dá para dividir.
 */
export function dividirEmParcelas(valorNota: number | null, n: number): string[] | null {
  if (valorNota == null || !Number.isInteger(n) || n < 1 || n > 60) return null
  const total = Math.round(valorNota * 100)
  const base = Math.floor(total / n)
  if (!(total > 0) || base <= 0) return null
  const resto = total - base * n
  return Array.from({ length: n }, (_, i) => formatarValorBr((i === n - 1 ? base + resto : base) / 100))
}

/**
 * O editor de parcelas aparece quando a forma é Boleto e o XML NÃO traz boletos que valham: ou o XML ainda não foi lido (parcelas null)
 * ou foi lido e veio sem duplicatas (parcelas []). Regra do Ivan (07/10/2026): "Quando não vier informando nada na nota, o que vai prevalecer
 * é o que eu determinar dentro do app. Se eu determinar que essa compra foi feita via boleto, eu vou clicar no botão boleto e você vai me
 * abrir as opções de eu botar a quantidade de parcelas, data do vencimento e o valor, e eu vou confirmar para lançar." Antes o editor só
 * abria com o XML lido e vazio; com o XML por ler o Ivan ficava esperando a próxima leitura sem poder fazer nada. Se a leitura trouxer
 * boletos de verdade (array com itens), eles prevalecem: o editor não abre, e o robô para em "revisar" se receber parcelas digitadas.
 */
export const precisaDigitarParcelas = (n: NotaSefazLista, forma: string): boolean =>
  forma === 'boleto' && (n.parcelas == null || (Array.isArray(n.parcelas) && n.parcelas.length === 0))

/** Linhas que o editor mostra ao abrir: o que já foi digitado (nota que voltou do robô) ou uma linha em branco. */
export function linhasIniciais(n: NotaSefazLista): LinhaParcela[] {
  const antigas = n.parcelas_manuais ?? []
  return antigas.length > 0
    ? antigas.map((p) => ({ vencimento: p.vencimento, valor: formatarValorBr(p.valor) }))
    : [{ vencimento: '', valor: '' }]
}

// ---------- rascunho das parcelas (no aparelho)
// O Ivan pode digitar as parcelas ANTES de o Lançar liberar (a nota ainda espera produto no SisChef) e a página pode ser recarregada no meio
// (a leitura do SisChef é atualizada, ele fecha o app...): sem rascunho, o que ele digitou se perdia. Fica só neste aparelho, por nota.
const chaveRascunho = (chave: string): string => `spazio.notaSefaz.parcelas.${chave}`
const rascunhoVazio = (ls: LinhaParcela[]): boolean => ls.every((l) => l.vencimento.trim() === '' && l.valor.trim() === '')

/** O que o Ivan já digitou nesta nota, ou null (nada guardado, ou o que estava guardado não presta). */
export function rascunhoDasParcelas(chave: string): LinhaParcela[] | null {
  try {
    const bruto = localStorage.getItem(chaveRascunho(chave))
    if (!bruto) return null
    const x: unknown = JSON.parse(bruto)
    if (!Array.isArray(x) || x.length < 1 || x.length > 60) return null
    const linhas: LinhaParcela[] = []
    for (const l of x) {
      const { vencimento, valor } = (l ?? {}) as Record<string, unknown>
      if (typeof vencimento !== 'string' || typeof valor !== 'string' || vencimento.length > 10 || valor.length > 20) return null
      linhas.push({ vencimento, valor })
    }
    return rascunhoVazio(linhas) ? null : linhas
  } catch { return null }
}
/** Guarda o que está no editor (editor em branco = apaga o rascunho). */
export function guardarRascunhoDasParcelas(chave: string, linhas: LinhaParcela[]): void {
  try {
    if (rascunhoVazio(linhas)) localStorage.removeItem(chaveRascunho(chave))
    else localStorage.setItem(chaveRascunho(chave), JSON.stringify(linhas.map((l) => ({ vencimento: l.vencimento, valor: l.valor }))))
  } catch { /* sem armazenamento: segue sem rascunho */ }
}
export function limparRascunhoDasParcelas(chave: string): void {
  try { localStorage.removeItem(chaveRascunho(chave)) } catch { /* idem */ }
}

export interface ResultadoParcelas {
  ok: boolean
  /** Por que ainda não dá para lançar (vazio quando ok). */
  motivo: string
  /** As parcelas válidas, no formato que a Edge Function recebe (só confiáveis quando ok). */
  parcelas: ParcelaDigitada[]
  /** Soma das linhas já válidas, em reais. */
  soma: number
  /** valor da nota - soma (positivo = falta, negativo = passou), em reais; null sem valor da nota. */
  falta: number | null
}

const dataValida = (iso: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false
  const d = new Date(`${iso}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso
}

/**
 * Confere o que o Ivan digitou: cada linha com vencimento e valor, vencimento não anterior à emissão e soma IGUAL ao valor da nota, ao centavo
 * (regra 4 do Ivan). Os valores das parcelas podem ser iguais ou diferentes: só a soma importa.
 */
export function validarParcelasDigitadas(todasAsLinhas: LinhaParcela[], valorNota: number | null, emissao: string): ResultadoParcelas {
  // Linha COMPLETAMENTE em branco (sem data e sem valor) é só uma linha aberta e não conta — não trava o Lançar (07/10, pedido do Ivan: o que ele digita é o que vale).
  // Linha pela metade (só a data, ou só o valor) continua travando, com o número da linha. Se TODAS estão em branco, vale a regra de sempre (pede a parcela 1).
  const emBranco = (l: LinhaParcela): boolean => l.vencimento.trim() === '' && l.valor.trim() === ''
  const algumaPreenchida = todasAsLinhas.some((l) => !emBranco(l))
  const comNumero = todasAsLinhas.map((l, i) => ({ l, n: i + 1 })).filter(({ l }) => !algumaPreenchida || !emBranco(l))
  const linhas = comNumero.map(({ l }) => l)
  const parcelas: ParcelaDigitada[] = []
  let motivo = ''
  comNumero.forEach(({ l, n }) => {
    const valor = parseValorBr(l.valor)
    if (valor != null) parcelas.push({ vencimento: l.vencimento, valor })
    if (motivo) return
    if (!dataValida(l.vencimento)) motivo = `Parcela ${n}: informe o vencimento`
    else if (emissao && l.vencimento < emissao) motivo = `Parcela ${n}: o vencimento é anterior à emissão da nota`
    else if (valor == null) motivo = `Parcela ${n}: informe o valor (ex.: 1.234,56)`
  })
  const cents = parcelas.reduce((t, p) => t + Math.round(p.valor * 100), 0)
  const soma = cents / 100
  const falta = valorNota == null ? null : Math.round(Math.round(valorNota * 100) - cents) / 100
  if (linhas.length === 0) motivo = 'Digite ao menos uma parcela'
  if (!motivo && falta == null) motivo = 'A nota está sem valor para conferir as parcelas'
  if (!motivo && falta != null && falta !== 0) {
    motivo = falta > 0 ? `Faltam ${formatarValorBr(falta)} para fechar com o valor da nota` : `Passou ${formatarValorBr(-falta)} do valor da nota`
  }
  const todasValidas = parcelas.length === linhas.length && linhas.every((l) => dataValida(l.vencimento))
  return { ok: motivo === '' && todasValidas, motivo, parcelas, soma, falta }
}

// ---------- pagamento SEMANAL na quarta (MAUES): o app mostra a quarta e a data pode ser editada
/**
 * Fornecedores que pagam a compra da SEMANA (domingo a sábado) numa única QUARTA-FEIRA, a seguinte ao sábado (regra do Ivan, 30/09/2026).
 * É o mesmo conjunto do robô (motor_logica.CNPJS_PAGAMENTO_SEMANAL_QUARTA) e da Edge Function lancar-nfe. Chave = CNPJ (14 dígitos).
 */
export const CNPJS_PAGAMENTO_SEMANAL_QUARTA: Record<string, string> = { '37638932000174': 'MAUES FOOD BRASIL' }

const DIA_MS = 86_400_000
const somarDias = (d: Date, dias: number): string => new Date(d.getTime() + dias * DIA_MS).toISOString().slice(0, 10)

/** O domingo e o sábado (aaaa-mm-dd) da semana da emissão, ou null se a data não existe. */
export function semanaDaCompra(emissao: string): { inicio: string; fim: string } | null {
  if (!dataValida(emissao)) return null
  const d = new Date(`${emissao}T00:00:00Z`)
  const dia = d.getUTCDay() // 0 = domingo … 6 = sábado
  return { inicio: somarDias(d, -dia), fim: somarDias(d, 6 - dia) }
}

/** A quarta-feira seguinte ao sábado da semana da emissão (aaaa-mm-dd) — a mesma conta do robô (quarta_do_pagamento); null se a data não existe. */
export function quartaDoPagamento(emissao: string): string | null {
  const s = semanaDaCompra(emissao)
  return s ? somarDias(new Date(`${s.fim}T00:00:00Z`), 4) : null
}

/** MAUES com os boletos já lidos do XML (e a emissão válida): a data de vencimento vale a quarta, e o Ivan pode editá-la. */
export const ehPagamentoSemanal = (n: NotaSefazLista): boolean =>
  !!n.cnpj_emitente && n.cnpj_emitente in CNPJS_PAGAMENTO_SEMANAL_QUARTA && Array.isArray(n.parcelas) && n.parcelas.length > 0 &&
  quartaDoPagamento(n.emissao) != null

export interface ParcelaSemanal {
  /** O vencimento que vale (a quarta, ou a data que o Ivan editou), aaaa-mm-dd. */
  vencimento: string
  valor: number
  /** O que o XML trouxe (a data do boleto), só para mostrar. */
  vencimentoXml: string | null
  /** O Ivan mudou a data (ela não é a quarta da regra). */
  editada: boolean
}
export interface PlanoSemanal {
  quarta: string
  semana: { inicio: string; fim: string }
  parcelas: ParcelaSemanal[]
  /** Pode lançar: datas válidas, não anteriores à emissão, e os boletos do XML fecham com o valor da nota. */
  ok: boolean
  motivo: string
}

/**
 * Plano de pagamento da MAUES: um boleto do XML por parcela (valor e quantidade são os do XML), cada um vencendo na quarta da regra ou na data
 * que o Ivan editou (`editadas[i]`; vazio = a quarta). Null quando a nota não é pagamento semanal.
 */
export function planoSemanal(n: NotaSefazLista, editadas: string[]): PlanoSemanal | null {
  if (!ehPagamentoSemanal(n)) return null
  const quarta = quartaDoPagamento(n.emissao) as string
  const semana = semanaDaCompra(n.emissao) as { inicio: string; fim: string }
  const parcelas: ParcelaSemanal[] = (n.parcelas as ParcelaNota[]).map((p, i) => {
    const vencimento = (editadas[i] ?? '').trim() || quarta
    return { vencimento, valor: p.valor, vencimentoXml: p.vencimento ?? null, editada: vencimento !== quarta }
  })
  let motivo = ''
  parcelas.forEach((p, i) => {
    if (motivo) return
    if (!dataValida(p.vencimento)) motivo = `Parcela ${i + 1}: informe uma data de vencimento válida`
    else if (n.emissao && p.vencimento < n.emissao) motivo = `Parcela ${i + 1}: o vencimento é anterior à emissão da nota`
  })
  if (!motivo && !resumoFinanceiro(n).bate) motivo = 'Os boletos do arquivo da nota não fecham com o valor da nota'
  return { quarta, semana, parcelas, ok: motivo === '', motivo }
}

/** = PASSOS_RETOMAVEIS do robô (lancar_nfe_nuvem.py) e da Edge Function lancar-nfe: passos em que o pedido parou ANTES de gravar estoque ou financeiro. */
export const PASSOS_QUE_O_ROBO_TERMINA = ['conferir o total do pedido', 'Gerar compra', 'pagamento', 'abrir o pedido da retomada', 'fechar o arredondamento do pedido']

/**
 * O botão "Terminar pedido" aparece? (11/11/2026) Só na nota pela metade que o robô sabe continuar sozinho: boleto do XML, sem parcelas
 * digitadas, parada num passo de antes de gravar, com o número do pedido no registro. É um resumo: a Edge Function e o robô repetem as
 * travas (frete, imposto, desconto…) e recusam com o motivo se não der.
 */
export function podeTerminarPedido(nota: Pick<NotaSefazLista, 'lancamento_estado' | 'lancamento_motivo' | 'forma_pagamento' | 'parcelas' | 'parcelas_manuais' | 'situacao' | 'lancada_em'>): boolean {
  if (nota.lancamento_estado !== 'erro' || nota.situacao !== 'na_fila' || nota.lancada_em) return false
  const motivo = String(nota.lancamento_motivo ?? '')
  if (freteAberto('erro', motivo)) return false
  if (!/\|\s*id:\s*\d+|pedido JÁ gerado \d+|(?:gerarCompraVenda|pedido)\.jsf\?id=\d+/.test(motivo)) return false
  if (motivo.includes('FINALIZADA') || motivo.includes('o robô parou antes de terminar') || motivo.includes('fala do pedido')) return false
  const passo = /no passo '([^']+)'/.exec(motivo.split(' | antes: ')[0])
  if (!passo || !PASSOS_QUE_O_ROBO_TERMINA.includes(passo[1])) return false
  if (String(nota.forma_pagamento ?? '').trim().toLowerCase() !== 'boleto') return false
  if (Array.isArray(nota.parcelas_manuais) && nota.parcelas_manuais.length > 0) return false
  return Array.isArray(nota.parcelas) && nota.parcelas.length > 0
}

/** Horários (hora de Belém) em que o robô lê as notas no SisChef, em minutos do dia: 07h55, 12h55 e 17h55; e a folga para a leitura chegar. */
const HORARIOS_DE_LEITURA = [7 * 60 + 55, 12 * 60 + 55, 17 * 60 + 55]
const FOLGA_DA_LEITURA_MIN = 60

/** A data da última leitura quando a lista está parada (passou um horário de leitura, mais a folga, sem leitura nova); null = em dia ou sem registro. */
export function listaParadaDesde(lidaEm: string | null, agora: Date = new Date()): string | null {
  if (!lidaEm) return null
  const BELEM = -3 * 3600_000 // Belém não tem horário de verão
  const limite = agora.getTime() + BELEM - FOLGA_DA_LEITURA_MIN * 60_000
  const dia = Math.floor(limite / 86_400_000) * 86_400_000
  const passados = [dia - 86_400_000, dia].flatMap((d) => HORARIOS_DE_LEITURA.map((m) => d + m * 60_000)).filter((h) => h <= limite)
  return new Date(lidaEm).getTime() + BELEM < Math.max(...passados) ? lidaEm : null
}
