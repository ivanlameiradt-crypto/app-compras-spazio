// Aba "Lançamento fiscal" (Fase 3; até 06/10/2026 chamava-se "Lançamento de nota SEFAZ"). Lista as notas da fila da SEFAZ (cot_nfe, situacao 'na_fila'): por nota, "Como pagar"
// + botão Lançar (dois toques: Lançar → Confirmar) e o estado do robô; e os últimos lançamentos, com o detalhe clicável — o MESMO
// componente do cupom (DetalheLancamento). A segurança real é a RLS + a Edge Function lancar-nfe (admin, reserva da nota).
// ETAPA 2 da associação pelo app ("confirmou no app → pode lançar"): item sem produto no SisChef não trava mais o Lançar quando a decisão do app
// para ele está completa (produto e, quando é CERTO que as unidades diferem — nota em UN, produto "(KG)" —, a conversão) — ao lançar, o robô aplica a
// decisão na tela do SisChef, e a tela avisa embaixo do botão o que ele vai associar (fica gravado lá para as próximas notas do fornecedor). Quando o
// app só desconfia da unidade (produto "un" ou novo) e o Ivan não informou a conversão, a linha do item avisa que o robô confere no SisChef e pode parar.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import * as api from '../lib/api'
import { formatarDataHora, formatarReais } from '../lib/regras'
import type { ItemNotaSefaz, NfeAprendizado, NotaSefazLista, ProdutoCatalogo } from '../lib/tipos'
import DetalheLancamento, { type LinhaDetalhe } from '../components/DetalheLancamento'
import { cnpjDaChave, formatarCnpj, fornecedorNovoNaNota, nomeDoFornecedor } from './fornecedorRegras'
import CadastrarFornecedor from './CadastrarFornecedor'
import { unidadeDoProduto } from './unidadeEstoque'
import FreteDaNota, { type FreteConfirmado } from './FreteDaNota'
import { freteGravado, freteJaNaNota, type ItemParaRateio } from './freteRegras'
import AssociarProduto from './AssociarProduto'
import LerBoletoPorFoto from './LerBoletoPorFoto'
import type { BoletoLido } from './boletoRegras'
import { conversaoDaDecisao, nomeParaMostrar, rotuloUnidade, textoConversao } from './associacaoRegras'
import { ConversaoItemAssociado } from './ConversaoItemAssociado'
import { TrocarProdutoDoItem } from './TrocarProdutoDoItem'
import { memoriaDoItem } from './embalagemLembrada'
import { AVISO_DESCRICAO_MUDOU, descricaoMudou, oQueFazerComOLembrado, precisaRecusarLembrado, produtoLembradoDoItem, textoAssociadoSozinho, textoUsarLembrado, type ProdutoLembrado } from './produtoLembrado'
import AvisoPreco from './AvisoPreco'
import { Origem } from './Origem'
import { ContaAutomatica } from './ContaAutomatica'
import { contaDoItem } from './contaDoItem'
import { avisoDePrecoDoItem, itensComPrecoAcimaDoHabitual, itensComPrecoForaDoNormal } from './precoDaNota'
import { detalheDoPrecoForaDoNormal, textoAcimaDoHabitual } from './precoForaDoNormal'
import {
  AVISO_BONIFICACAO_COM_BOLETO, AVISO_FALTA_CONVERSAO, AVISO_FORMA_NAO_PROVADA, AVISO_ITAU_EXTINTA, AVISO_PRESA, FORMA_ITAU_EXTINTA, FORMA_SO_ESTOQUE, OPCAO_BONIFICACAO, OPCOES_ANTES_DO_PIX, OPCOES_DEPOIS_DO_PIX, OPCOES_PIX,
  TEXTO_BONIFICACAO_DEVOLVIDA, TEXTO_CONFIRMA_BONIFICACAO, associacoesPeloRobo, bloqueiosDaNota, trocaDoItem, trocaVelhaDoItem, decisaoCompleta, bonificacaoComBoletos, bonificacaoSemCobranca, cfopsDaBonificacao, devolvidaPorFormaDeBonificacao,
  formaInicial, formaNaoProvada, FORNECEDORES_XML_SEM_PAGAMENTO, bloqueioDeProduto, decisaoDoItem, descartadaVoltouComItens, guardarRascunhoDasParcelas,
  limparRascunhoDasParcelas, rascunhoDasParcelas, formaPadraoDoFornecedor, formatarValorBr, fornecedorAprendido, itemAssociado, lancandoPresa, lembrarForma, quemEstaLancando,
  linhasIniciais, motivoDoDescarte, parseValorBr, dividirEmParcelas, pendenciasParaLancar, podeDescartar, precisaDigitarParcelas, prontidaoDaNota, resumoFinanceiro, rotuloForma,
  textoDoEstado, listaParadaDesde, freteAberto, traduzirMotivo, validarParcelasDigitadas, ehPagamentoSemanal, planoSemanal, itemPedeAcao, itemPedeConversao, conversaoDeItemAssociado,
  etiquetaDaNota, itensNoMesmoProduto, parouPorXmlNaoLido, passageiroDaNota, planoTirarConversao, planoConversaoSugerida, planoBoletosDaNota, planoFormaLembrada, type LinhaParcela, type PlanoSemanal, type ResultadoParcelas,
} from './notaSefazRegras'
import TituloDaTela from '../components/TituloDaTela'
import { Icone } from '../components/Icones'
import TerminarPedido from './TerminarPedido'
import { fraseBoletosDaNota, fraseConversaoDesnecessaria, fraseConversaoGravada, fraseConversaoSugerida, fraseConversaoTirada, fraseFormaLembrada } from './motivoDoRobo'

/** Enquanto alguma nota está 'lancando', a lista é recarregada neste intervalo (ms). */
const INTERVALO_ATUALIZAR = 15_000
/** Com o app aberto e nenhuma nota lançando, a lista é relida neste intervalo; ao voltar para o app, relê se a última leitura tem mais que RELER_MIN_MS. */
const INTERVALO_RELER = 180_000
const RELER_MIN_MS = 15_000

/** As ações da caixa "Cadastrar fornecedor" (rede pelo api): as mesmas do cupom e da compra avulsa. Numa nota fiscal não há cupom para reenviar: a nota segue pelo "Lançar" dela. */
const ACOES_FORNECEDOR = {
  consultarCnpj: (cnpj: string) => api.consultarCnpj(cnpj),
  cadastrar: (p: Parameters<typeof api.pedirCadastroFornecedor>[0]) => api.pedirCadastroFornecedor(p),
  statusDoCadastro: (cnpj: string) => api.statusDoCadastroFornecedor(cnpj),
  reenviarCupom: async () => undefined,
}

/** emissao vem como AAAA-MM-DD; mostra dd/mm. */
const ddmm = (iso: string): string => { const p = iso.split('-'); return p.length === 3 ? `${p[2]}/${p[1]}` : iso }

/** Uma nota a lançar: "Como pagar", estado do robô, avisos de bloqueio e o botão Lançar em dois toques. */
/** emissao e vencimento vêm como AAAA-MM-DD; mostra dd/mm/aaaa (sem data = traço). */
const dataBr = (iso: string | null): string => { const p = (iso ?? '').split('-'); return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : '—' }
/** Tira o prefixo "CÓD. FOR: 123456 " que o SisChef põe na descrição, para o painel de conferir ficar legível. */
const semCodFor = (d: string): string => d.replace(/^CÓD\. FOR:\s*\S+\s*/i, '').trim() || d
/**
 * Os itens da nota para a conta do frete. A leitura do robô ainda não traz o VALOR de cada item; com UM item só, o valor dele é o da nota (menos o desconto, se houver). Com vários
 * itens devolve null: a tela mostra só o percentual e o SisChef reparte o frete (proporcional ao valor) ao lançar.
 */
const itensParaFrete = (nota: NotaSefazLista): ItemParaRateio[] | null => {
  if (nota.itens.length !== 1 || !(Number(nota.valor_nf) > 0)) return null
  const it = nota.itens[0]
  if (!(Number(it.qtd) > 0)) return null
  return [{ descricao: it.produto_nome?.trim() || semCodFor(it.descricao ?? 'item'), valor: Number(nota.valor_nf), quantidade: Number(it.qtd), unidade: (it.unidade_sischef ?? 'un').toLowerCase() }]
}

/** Item de uma nota JÁ LANÇADA para o detalhe de "Últimos lançamentos": na frente da descrição vai o número do produto associado no SisChef
 *  (Cód. Interno, o `produto_id`), no lugar do "CÓD. FOR" do fornecedor (pedido do Ivan, 06/10); depois a quantidade e a unidade. */
const linhaDoItem = (it: ItemNotaSefaz, catalogo: ProdutoCatalogo[] | null = null): LinhaDetalhe => {
  const codigo = it.produto_id != null && String(it.produto_id).trim() !== '' ? String(it.produto_id).trim() : null
  // a unidade é a do produto no banco (planilha do Ivan, a mesma do SisChef); sem o produto na lista, a que o robô leu na tela
  return { codigo, descricao: semCodFor(it.descricao ?? 'item'), quantidade: it.qtd, unidade: unidadeDoProduto(catalogo, it.produto_id) ?? it.unidade_sischef, valor: null }
}
/** Quantidade no jeito brasileiro: 19,918 (e não 19.918, que no Brasil lê-se como dezenove mil) e 1.000,5; sem quantidade, "?". */
const qtdBr = (q: number | null | undefined): string =>
  q == null || !Number.isFinite(Number(q)) ? '?' : Number(q).toLocaleString('pt-BR', { maximumFractionDigits: 4 })
const nomeDoProduto = (it: ItemNotaSefaz): string =>
  it.produto_nome?.trim() || (it.produto_id != null && String(it.produto_id).trim() !== '' ? `produto ${it.produto_id}` : 'sem produto')

/** O "ticket" verde de produto associado: bolinha verde com ✓ (desenhada em SVG, igual em qualquer aparelho; leitor de tela lê o rótulo).
 *  Duas leituras: produto que já está associado no SisChef (padrão) e produto que o Ivan CONFIRMOU no app ("confirmado"). */
function TickOk({ rotulo = 'produto associado no SisChef', testid = 'item-ok' }: { rotulo?: string; testid?: string }) {
  return (
    <svg className="tick-ok" viewBox="0 0 20 20" width="18" height="18" role="img" aria-label={rotulo} data-testid={testid}>
      <circle cx="10" cy="10" r="10" />
      <path d="M5.5 10.4l3 3 6-6.6" fill="none" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/** "Conferir": o que foi associado a cada item e o financeiro (boletos contra o valor da nota), para o Ivan abrir e checar. */
function PainelConferir({ nota, catalogo, catalogoFalhou, aoTentarCatalogo, podeAssociar, salvarAssociacao, salvarTroca, salvarConversaoItem, memoria, esquecerEmbalagem, lembrados = null }: {
  nota: NotaSefazLista
  /** Lista de insumos do app (null = carregando) e se a leitura dela falhou. */
  catalogo: ProdutoCatalogo[] | null
  catalogoFalhou: boolean
  /** Busca a lista de insumos de novo quando ela não carregou. */
  aoTentarCatalogo: () => void
  /** Dá para escolher produto agora? Não, se o robô está lançando a nota ou ela ficou pela metade (o banco também recusa). */
  podeAssociar: boolean
  salvarAssociacao: (n: number, produtoId: number | null, lembrar?: boolean, conversao?: number | null) => Promise<void>
  /** OR-16: guarda a TROCA do produto de um item que já vem associado do SisChef (produto nulo desfaz só a troca). */
  salvarTroca: (n: number, produtoId: number | null, lembrar?: boolean, conversao?: number | null) => Promise<void>
  /** Guarda a conversão de um item que já vem associado do SisChef com UN DIFERE (nula desfaz). */
  salvarConversaoItem: (n: number, conversao: number | null) => Promise<void>
  /** O que o robô lembra das notas já lançadas (memória de embalagem; vazia se ainda não leu ou se a leitura falhou) e o botão Esquecer. */
  memoria: NfeAprendizado[]
  esquecerEmbalagem: (linha: NfeAprendizado) => Promise<void>
  /** Produto lembrado por fornecedor (14/11/2026): o que o banco lembra das notas lançadas deste CNPJ (null = ainda não leu ou falhou). */
  lembrados?: { cnpj: string; lista: ProdutoLembrado[] } | null
}) {
  const f = resumoFinanceiro(nota)
  const [usandoLembrado, setUsandoLembrado] = useState(false) // o toque em "Usar o lembrado" gravando
  const quartaDaMaues = ehPagamentoSemanal(nota) ? planoSemanal(nota, [])?.quarta ?? null : null
  // Abre sozinho enquanto falta o Ivan escolher o produto de algum item (é lá que fica o campo para procurar e confirmar); depois o estado é dele.
  const [aberto, setAberto] = useState(() => nota.itens.some((it) => (!itemAssociado(it) && decisaoDoItem(nota, it) == null) || itemPedeConversao(nota, it)))
  // Pedido do Ivan (27/11/2026): quando o último item é conferido, o bloco fecha sozinho e sobra só a tela final com o Lançar.
  const algumPedeAcao = nota.itens.some((it) => (!itemAssociado(it) && decisaoDoItem(nota, it) == null) || itemPedeConversao(nota, it))
  useEffect(() => { if (!algumPedeAcao) setAberto(false) }, [algumPedeAcao])
  // Pedido do Ivan (22/10/2026): o item confirmado sai da lista do que falta e vai para o resumo dos confirmados — a lista fica só com o que ainda pede algo dele.
  // "Editar" de um item confirmado abre a caixa dele ali mesmo, no resumo; só "Desfazer a escolha" (ou o robô pedir de novo) o devolve para a lista do que falta.
  const todos = nota.itens.map((it, i) => ({ it, i }))
  const faltam = todos.filter(({ it }) => itemPedeAcao(nota, it))
  const confirmados = todos.filter(({ it }) => !itemPedeAcao(nota, it))
  const itemDoPainel = (it: ItemNotaSefaz, i: number) => {
    const ok = itemAssociado(it)
    const troca = trocaDoItem(nota, it) // OR-16: a troca que o Ivan escolheu para este item que veio associado (só vale se o produto do SisChef ainda é o que ela quer trocar)
    const trocaVelha = trocaVelhaDoItem(nota, it)
    const trocaIncompleta = troca != null && !decisaoCompleta(it, troca)
    // "Editar produto": item que vem associado, nota na fila e o robô sem estar lançando (o banco também recusa)
    const podeTrocar = ok && it.n != null && nota.situacao === 'na_fila' && podeAssociar
    const decisao = decisaoDoItem(nota, it) // o que o Ivan confirmou NO APP para este item (só existe se ele ainda não tem produto no SisChef)
    const conversao = conversaoDaDecisao(decisao) // o que o robô vai digitar no modal de conversão do SisChef (null = nada)
    // o rótulo do ✓ de confirmado também lê a conversão (leitor de tela), já que o texto dela fica na linha "confirmado no app" embaixo
    const rotuloConfirmado = conversao != null && decisao
      ? `produto confirmado no app, ${textoConversao(it.unidade_sischef, decisao.unidade, conversao)}`
      : 'produto confirmado no app'
    // Produto lembrado por fornecedor (14/11/2026): a marca só para a decisão que o APP gravou sozinho (origem 'lembrado'); a do Ivan que coincide não ganha marca.
    // Sem decisão e sem condição de gravar sozinho (preço fora da faixa, unidade diferente, recusado, limiar): o botão de um toque.
    const doLembrado = lembrados ? produtoLembradoDoItem(lembrados.lista, lembrados.cnpj, nota, it) : null
    const marcaLembrado = decisao && (decisao.origem ?? '').trim().toLowerCase() === 'lembrado'
      ? textoAssociadoSozinho(doLembrado && doLembrado.produto_id === decisao.produto_id ? doLembrado.ultima_em : null, it.unidade_sischef, conversao) : null
    const recusado = it.n != null && (nota.lembrado_recusado ?? []).includes(it.n)
    const sugestaoLembrada = !ok && !decisao && podeAssociar && it.n != null && oQueFazerComOLembrado(doLembrado, it, catalogo, recusado) === 'sugerir' ? doLembrado : null
    const lembrada = memoriaDoItem(memoria, nota, it) // a embalagem que o robô lembra para o código deste item (CNPJ + CÓD. FOR + unidade), se houver
    const avisoPreco = avisoDePrecoDoItem(nota, it, catalogo, memoria) // preço por unidade de estoque longe das últimas compras (só avisa)
    // A conta que já é AUTOMÁTICA ("48 PC × 15 = 720 UN", pedido do Ivan de 31/10/2026). Some quando o Ivan já informou o número dele neste item (a linha "Conversão informada" já diz tudo)
    // ou quando o robô lembra a embalagem (a caixa "O robô lembra…" já explica): nunca duas explicações para o mesmo item.
    const conta = !lembrada && conversaoDeItemAssociado(nota, it) == null ? contaDoItem(it) : null
    return (
      <li key={i} data-testid="conferir-item">
        <span>{semCodFor(it.descricao)} · {qtdBr(it.qtd)} {it.unidade_sischef ?? ''}<Origem de="nota" /></span>
        {/* ✓ verde na frente do nome: produto já associado no SisChef (sem texto embaixo) ou produto CONFIRMADO no app ("confirmado no app"
            embaixo, com a conversão quando houver). Sem ✓ = falta associar: o aviso fica escrito e, embaixo, a caixa para escolher o produto. */}
        {/* Decisão ainda INCOMPLETA (falta a conversão): sem ✓ e sem repetir o nome aqui — o cartão logo embaixo mostra "Produto que eu indiquei" e o botão Confirmar. */}
        {(!decisao || decisaoCompleta(it, decisao)) && (
          <b className="produto">
            {ok && !trocaIncompleta && <TickOk />}
            {decisao && <TickOk rotulo={rotuloConfirmado} testid="item-confirmado" />}
            <span>{decisao ? nomeParaMostrar(catalogo, decisao.produto_id, decisao.produto_nome).nome : nomeDoProduto(it)}{(ok || decisao) && <Origem de="sischef" />}</span>
          </b>
        )}
        {marcaLembrado && <span className="sub" data-testid="item-lembrado">{marcaLembrado}</span>}
        {sugestaoLembrada && it.n != null && (
          <button type="button" className="botao" data-testid="usar-lembrado" disabled={usandoLembrado}
            onClick={() => { const n = it.n as number; setUsandoLembrado(true); void salvarAssociacao(n, sugestaoLembrada.produto_id, false, sugestaoLembrada.conversao).catch(() => undefined).finally(() => setUsandoLembrado(false)) }}>
            {textoUsarLembrado(nomeParaMostrar(catalogo, sugestaoLembrada.produto_id, sugestaoLembrada.produto_nome ?? '').nome, sugestaoLembrada.conversao)}
          </button>
        )}
        {sugestaoLembrada && descricaoMudou(it, sugestaoLembrada) && <span className="sub" data-testid="lembrado-descricao-mudou">{AVISO_DESCRICAO_MUDOU}</span>}
        {conta && <ContaAutomatica conta={conta} />}
        {!ok && !decisao && <span className="sub">{(it.associacao ?? '').trim().toLowerCase() === 'painel' ? 'decidido no app (ainda não está no SisChef)' : 'sem associação'}</span>}
        {!ok && it.n != null && (decisao != null || podeAssociar) && (
          <AssociarProduto item={it} n={it.n} catalogo={catalogo} catalogoFalhou={catalogoFalhou} aoTentarCatalogo={aoTentarCatalogo} decisao={decisao} salvar={salvarAssociacao} notaChave={nota.chave} lembrada={lembrada} />
        )}
        {/* Item que já vem associado, mas o SisChef o marcou UN DIFERE: aparece SÓ quando o robô parou pedindo (ou o Ivan já informou) — vazio, para o Ivan dizer o número */}
        {ok && it.n != null && troca == null && (
          <ConversaoItemAssociado item={{ ...it, n: it.n }} atual={conversaoDeItemAssociado(nota, it)} pede={itemPedeConversao(nota, it)}
            desabilitado={!podeAssociar} salvar={salvarConversaoItem} buscarUnidade={api.unidadeDoProdutoNaPlanilha} lembrada={lembrada} esquecer={esquecerEmbalagem} />
        )}
        {/* OR-16: trocar o produto de um item que o SisChef já associou (o botão só existe com a nota na fila e o robô sem lançar; a troca já gravada continua aparecendo) */}
        {ok && it.n != null && (podeTrocar || troca != null || trocaVelha != null) && (
          <TrocarProdutoDoItem item={it} n={it.n} notaChave={nota.chave} nomeNoSischef={nomeDoProduto(it)} troca={troca} trocaVelha={trocaVelha}
            completa={troca != null && !trocaIncompleta} desabilitado={!podeTrocar} catalogo={catalogo} catalogoFalhou={catalogoFalhou} aoTentarCatalogo={aoTentarCatalogo} salvar={salvarTroca} />
        )}
        <AvisoPreco aviso={avisoPreco} />
      </li>
    )
  }
  return (
    <details className="conferir" data-testid="conferir" open={aberto} onToggle={(e) => setAberto((e.currentTarget as HTMLDetailsElement).open)}>
      <summary>Conferir itens e financeiro</summary>
      <div className="grupo">Itens e produtos associados</div>
      {nota.itens.length === 0 && <p className="sub" data-testid="conferir-sem-itens">Nenhum item lido: no SisChef esta nota costuma aparecer como “XML resumido” (só o resumo da nota, sem os itens).</p>}
      {nota.itens.length > 0 && (
        <p className={faltam.length === 0 ? 'ok' : 'sub'} role="status" aria-live="polite" data-testid="conferir-progresso">
          {faltam.length === 0
            ? `✓ ${todos.length === 1 ? 'O item está confirmado' : `Todos os ${todos.length} itens estão confirmados`}.`
            : `${faltam.length === 1 ? 'Falta' : 'Faltam'} confirmar ${faltam.length} de ${todos.length} ${todos.length === 1 ? 'item' : 'itens'}.`}
        </p>
      )}
      {/* Dois itens da nota no MESMO produto quase sempre é engano (a Fanta escolhida como Coca-Cola, NF 90049, 28/10/2026): só avisa, não trava. */}
      {itensNoMesmoProduto(nota).map((p) => (
        <p key={p.produto_id} className="amarelo" role="status" data-testid="itens-no-mesmo-produto">
          Atenção: os itens {p.itens.length > 2 ? `${p.itens.slice(0, -1).join(', ')} e ${p.itens[p.itens.length - 1]}` : p.itens.join(' e ')} da nota estão no mesmo produto ({p.nome}). Confira se não é engano.
        </p>
      ))}
      {faltam.length > 0 && <ul className="conferir-itens" data-testid="conferir-faltam">{faltam.map(({ it, i }) => itemDoPainel(it, i))}</ul>}
      {faltam.length > 0 && confirmados.length > 0 && <div className="grupo" data-testid="conferir-confirmados-titulo">Itens confirmados ({confirmados.length})</div>}
      {confirmados.length > 0 && <ul className="conferir-itens confirmados" data-testid="conferir-confirmados">{confirmados.map(({ it, i }) => itemDoPainel(it, i))}</ul>}
      <div className="grupo">Financeiro</div>
      {/* Regra do Ivan (07/10): com o XML por ler, o que ele determinar no app vale — não fica esperando a próxima leitura. Bonificação sem cobrança (CFOP 5910/6910 e o XML sem boletos): nada de boleto a digitar. */}
      {bonificacaoSemCobranca(nota) ? <p className="sub" data-testid="fin-bonificacao">Nota de bonificação: não tem boleto nem conta a pagar. Entra só no estoque.</p>
        : !f.lido ? <p className="sub" data-testid="fin-nao-lido">O arquivo da nota ainda não foi lido. Escolha a forma de pagamento; se for boleto, digite as parcelas abaixo: o que você digitar vale para o lançamento.</p>
        : f.parcelas.length === 0 ? <p className="sub" data-testid="fin-sem-boleto">O arquivo da nota não traz boletos (duplicatas). Digite as parcelas do boleto ou escolha outra forma de pagamento.</p>
        : (
          <>
            <ul className="conferir-itens">
              {f.parcelas.map((p, i) => (
                <li key={i} data-testid="conferir-parcela">
                  {/* MAUES paga a compra da semana numa quarta: o vencimento que vale é a quarta da regra, não a data do boleto do XML */}
                  <span>Parcela {p.numero ?? i + 1} · vence {dataBr(quartaDaMaues ?? p.vencimento)}{quartaDaMaues && ` (o arquivo da nota trouxe ${dataBr(p.vencimento)})`}</span>
                  <b>{formatarReais(p.valor)}</b>
                </li>
              ))}
            </ul>
            <p className={f.bate ? 'ok' : 'erro'} data-testid="fin-total">
              Soma dos boletos {formatarReais(f.soma)} · valor da nota {f.total == null ? '?' : formatarReais(f.total)} ·{' '}
              {f.bate ? 'bate' : `diferença de ${formatarReais(Math.abs(f.diferenca ?? 0))}`}
            </p>
          </>
        )}
    </details>
  )
}

/**
 * Editor das parcelas do boleto quando o XML não traz as duplicatas (falha do fornecedor, ex.: MATEUS) ou ainda nem foi lido (regra do Ivan,
 * 07/10: "o que eu determinar dentro do app prevalece"): o Ivan digita o vencimento e o valor de cada parcela e o robô as aplica no SisChef.
 * O Lançar só destrava quando a soma fecha com o valor da nota.
 */
function EditorParcelas({ nota, linhas, resultado, desabilitado, aguardandoProduto, onChange }: {
  nota: NotaSefazLista; linhas: LinhaParcela[]; resultado: ResultadoParcelas; desabilitado: boolean
  /** A nota ainda espera produto ser associado no SisChef: dá para digitar já, mas o Lançar só libera depois. */
  aguardandoProduto: boolean
  onChange: (l: LinhaParcela[]) => void
}) {
  const fornecedor = nota.cnpj_emitente ? FORNECEDORES_XML_SEM_PAGAMENTO[nota.cnpj_emitente] : undefined
  const xmlNaoLido = nota.parcelas == null // null = a leitura do SisChef ainda não abriu o XML desta nota ([] = leu e não há boletos)
  // O robô já tentou e só achou o resumo da nota: digitar parcelas não o faz lançar (De Marchi 113752, 31/10/2026). A tela deixa de mandar digitar e manda esperar o XML chegar.
  const soResumo = parouPorXmlNaoLido(nota)
  // Pedido do Ivan (27/11/2026): quando a soma dos boletos bate com a nota, os blocos recolhem num resumo (a tela não fica comprida); "Alterar boletos" reabre.
  const [editando, setEditando] = useState(false)
  useEffect(() => { if (resultado.ok) setEditando(false) }, [resultado.ok])
  const recolhido = resultado.ok && !editando
  // Pedido do Ivan (27/11/2026): antes de ler, o app pergunta QUANTOS boletos a nota tem; lê o 1º, abre o 2º sozinho, e assim até o último (aí vai ao resumo).
  const [perguntado, setPerguntado] = useState(false)
  const [vez, setVez] = useState<number | null>(null)   // índice do boleto cuja leitura está na vez (null = fora da sequência)
  const perguntando = !soResumo && !perguntado && linhas.every((l) => l.vencimento.trim() === '' && l.valor.trim() === '')
  const escolherQuantos = (n: number) => { onChange(Array.from({ length: n }, () => ({ vencimento: '', valor: '' }))); setPerguntado(true); setVez(0) }
  const mudar = (i: number, campo: keyof LinhaParcela, valor: string) => onChange(linhas.map((l, j) => (j === i ? { ...l, [campo]: valor } : l)))
  // Linhas "em uso": as que têm alguma coisa digitada (linha totalmente em branco é só uma linha aberta e não conta; se TODAS estão em branco, valem todas).
  const emBranco = (l: LinhaParcela): boolean => l.vencimento.trim() === '' && l.valor.trim() === ''
  const preenchidas = linhas.map((_, i) => i).filter((i) => !emBranco(linhas[i]))
  const alvo = preenchidas.length > 0 ? preenchidas : linhas.map((_, i) => i)
  const ultimaDoAlvo = alvo.length > 0 ? alvo[alvo.length - 1] : -1
  const completar = () => {
    if (resultado.falta == null || resultado.falta <= 0 || ultimaDoAlvo < 0) return
    const atual = parseValorBr(linhas[ultimaDoAlvo].valor) ?? 0 // o que a última já tem (0 se vazia ou ilegível: aí não entrou na soma)
    onChange(linhas.map((l, j) => (j === ultimaDoAlvo ? { ...l, valor: formatarValorBr(Math.round((atual + (resultado.falta ?? 0)) * 100) / 100) } : l)))
  }
  // Passou do valor da nota: tira o que passou da última (só se ela continua positiva).
  const ultimaAtual = ultimaDoAlvo >= 0 ? parseValorBr(linhas[ultimaDoAlvo].valor) : null
  const podeAjustar = resultado.falta != null && resultado.falta < 0 && ultimaAtual != null && Math.round((ultimaAtual + resultado.falta) * 100) > 0
  const ajustarUltima = () => {
    if (!podeAjustar || ultimaAtual == null || resultado.falta == null) return
    onChange(linhas.map((l, j) => (j === ultimaDoAlvo ? { ...l, valor: formatarValorBr(Math.round((ultimaAtual + resultado.falta!) * 100) / 100) } : l)))
  }
  // Divide o valor da nota igualmente nas linhas em uso (as datas ficam como estão); o centavo que sobra vai para a última. Só age quando o Ivan toca: nada é preenchido sozinho.
  const dividido = dividirEmParcelas(nota.valor_nf, alvo.length)
  const dividir = () => {
    if (!dividido) return
    let k = 0
    onChange(linhas.map((l, i) => (alvo.includes(i) ? { ...l, valor: dividido[k++] } : l)))
  }
  // Boleto lido pela foto (ou pelo número digitado): preenche a primeira linha em branco ou abre uma nova. Boleto que já está na lista não entra de novo.
  const receberBoleto = (b: BoletoLido, linha: number): { ok: boolean; texto: string } => {
    if (b.valor == null) return { ok: false, texto: 'Este boleto não traz o valor.' }
    const venc = b.vencimento ?? ''
    if (venc !== '' && linhas.some((l, j) => j !== linha && l.vencimento === venc && parseValorBr(l.valor) === b.valor)) return { ok: false, texto: 'Esse boleto já está na lista de parcelas.' }
    const nova: LinhaParcela = { vencimento: venc, valor: formatarValorBr(b.valor) }
    onChange(linhas.map((l, i) => (i === linha ? nova : l)))
    if (vez === linha) setVez(linha + 1 < linhas.length ? linha + 1 : null)   // sequência: o leitor do próximo boleto abre sozinho (ou termina)
    const hoje = new Date()
    const hojeIso = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}-${String(hoje.getDate()).padStart(2, '0')}`
    const base = venc === ''
      ? `Boleto lido: ${formatarReais(b.valor)}. Ele não traz data de vencimento: informe a data na parcela.`
      : `Boleto lido: vence ${dataBr(venc)} · ${formatarReais(b.valor)}. Confira nas parcelas abaixo.`
    return { ok: true, texto: venc !== '' && venc < hojeIso ? `${base} Atenção: esse vencimento já passou.` : base }
  }
  // Recomeça: uma linha só, sem data e sem valor (apaga também o rascunho guardado neste aparelho).
  const limpar = () => onChange([{ vencimento: '', valor: '' }])
  // "Valores iguais" que não fecham por 1 ou 2 centavos (R$ 1.794,49 / 3): explica e aponta a saída, em vez de só dizer "faltam 0,01".
  const iguaisMasNaoFecham = resultado.falta != null && resultado.falta !== 0 && Math.abs(resultado.falta) <= 0.05 && alvo.length >= 2 &&
    resultado.parcelas.length === alvo.length && resultado.parcelas.every((p) => p.valor === resultado.parcelas[0].valor)
  return (
    <div className="editor-parcelas" data-testid="editor-parcelas">
      <div className="amarelo">
        {soResumo ? 'Ainda não dá para saber os boletos desta nota: o arquivo completo da nota não chegou ao SisChef.' : (
          <>
            {fornecedor
              ? `O arquivo da nota da ${fornecedor} não traz a forma de pagamento nem os boletos (falha do fornecedor).`
              : xmlNaoLido ? 'A nota não veio informando os boletos.' : 'O arquivo desta nota não traz os boletos.'} Digite as parcelas do boleto: o robô as aplica no SisChef. Podem ser iguais ou diferentes; o que vale é a soma ser igual ao valor da nota.
          </>
        )}
      </div>
      {xmlNaoLido && (
        <p className="sub" data-testid="parcelas-xml-nao-lido">
          {soResumo
            ? 'O arquivo desta nota ainda não foi lido: o robô tentou e não conseguiu (o mais comum: o SisChef só tem o resumo, e o arquivo completo chega em algumas horas). Digitar as parcelas não adianta por enquanto: espere este aviso sumir e então toque em Lançar.'
            : 'O arquivo desta nota ainda não foi lido: as parcelas que você digitar valem. Se a leitura trouxer boletos diferentes, o robô para e avisa.'}
        </p>
      )}
      {aguardandoProduto && (
        <p className="sub" data-testid="parcelas-aguardando">
          Pode digitar as parcelas já: elas ficam guardadas neste aparelho. O Lançar só libera quando todo item tiver produto (associado no SisChef ou
          confirmado aqui no app, com a conversão de unidade se precisar).
        </p>
      )}
      {perguntando && (
        <div className="quantos-boletos" data-testid="quantos-boletos">
          <p><b>Quantos boletos tem esta nota?</b></p>
          <div className="acoes">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <button key={n} type="button" className="botao" disabled={desabilitado} onClick={() => escolherQuantos(n)} data-testid={`quantos-${n}`}>{n}</button>
            ))}
          </div>
          <button type="button" className="link" disabled={desabilitado} onClick={() => setPerguntado(true)} data-testid="quantos-digitar">Prefiro digitar as parcelas</button>
        </div>
      )}
      {recolhido && (
        <div className="boletos-resumo" data-testid="boletos-resumo">
          <ul className="conferir-itens">
            {resultado.parcelas.map((p, i) => (<li key={i}><span>Boleto {i + 1} · vence {dataBr(p.vencimento)}</span><b>{formatarReais(p.valor)}</b></li>))}
          </ul>
          <button type="button" className="link" disabled={desabilitado} onClick={() => setEditando(true)}>Alterar boletos</button>
        </div>
      )}
      <div hidden={recolhido || perguntando} data-testid="editor-linhas">
      {linhas.map((l, i) => (
        <div key={i} className="linha-parcela" data-testid="linha-parcela">
          <div className="boleto-titulo"><b>Boleto {i + 1} de {linhas.length}</b>{!emBranco(l) && parseValorBr(l.valor) != null && l.vencimento !== '' && <span className="boleto-lido">preenchido</span>}</div>
          <label>Vencimento da parcela {i + 1}
            <input type="date" value={l.vencimento} disabled={desabilitado} onChange={(e) => mudar(i, 'vencimento', e.target.value)} />
          </label>
          <label>Valor da parcela {i + 1}
            <input type="text" inputMode="decimal" placeholder="0,00" value={l.valor} disabled={desabilitado} onChange={(e) => mudar(i, 'valor', e.target.value)} />
          </label>
          {!soResumo && <LerBoletoPorFoto desabilitado={desabilitado} onBoleto={(b) => receberBoleto(b, i)} abrirAgora={vez === i} rotulo={emBranco(l) ? 'Ler código de barras' : 'Ler outro boleto'} />}
          {linhas.length > 1 && (
            <button type="button" className="link" disabled={desabilitado} onClick={() => onChange(linhas.filter((_, j) => j !== i))}>
              Remover parcela {i + 1}
            </button>
          )}
        </div>
      ))}
      <div className="acoes">
        <button type="button" className="botao secundario" disabled={desabilitado || linhas.length >= 60} onClick={() => onChange([...linhas, { vencimento: '', valor: '' }])}>
          Existe mais um boleto
        </button>
        <button type="button" className="botao secundario" disabled={desabilitado || dividido == null} onClick={dividir}>Dividir em parcelas iguais</button>
        {resultado.falta != null && resultado.falta > 0 && (
          <button type="button" className="botao secundario" disabled={desabilitado} onClick={completar}>Preencher o que falta na última</button>
        )}
        {podeAjustar && (
          <button type="button" className="botao secundario" disabled={desabilitado} onClick={ajustarUltima}>Ajustar a última parcela</button>
        )}
        <button type="button" className="link" disabled={desabilitado} onClick={limpar}>Limpar parcelas</button>
      </div>
      </div>
      {/* o que falta para o Lançar acender, em vermelho e logo acima do botão; bateu = verde. Linha em branco não conta; linha pela metade (só data ou só valor) trava com o número dela. */}
      <p className={resultado.ok ? 'ok' : resultado.motivo ? 'erro' : 'sub'} data-testid="resumo-parcelas">
        Soma {formatarReais(resultado.soma)} · nota {nota.valor_nf == null ? '?' : formatarReais(nota.valor_nf)}
        {resultado.ok ? ' · bate' : resultado.motivo ? ` · ${resultado.motivo}` : ''}
      </p>
      {iguaisMasNaoFecham && nota.valor_nf != null && (
        <p className="amarelo" data-testid="dica-centavo">
          {formatarValorBr(nota.valor_nf)} não divide em {alvo.length} partes iguais ao centavo. Toque em “Dividir em parcelas iguais”: a última leva o centavo que sobra e o Lançar acende.
        </p>
      )}
    </div>
  )
}

/**
 * MAUES paga a compra da semana (domingo a sábado) numa única quarta-feira, a seguinte ao sábado (regra do Ivan, 30/09). O XML traz outra data de
 * boleto, e o robô lança a quarta; por isso a tela mostra aqui a data que vai valer, já calculada, e deixa o Ivan EDITAR (pedido de 07/10). Com
 * boletos no XML só a data muda: quantidade e valores são os do XML (a Edge Function e o robô conferem de novo).
 */
function PagamentoSemanal({ plano, editando, desabilitado, onEditar, onMudar, onUsarQuarta }: {
  plano: PlanoSemanal; editando: boolean; desabilitado: boolean
  onEditar: () => void
  onMudar: (i: number, iso: string) => void
  onUsarQuarta: () => void
}) {
  const algumaEditada = plano.parcelas.some((p) => p.editada)
  const doXml = plano.parcelas.map((p) => dataBr(p.vencimentoXml)).filter((d, i, a) => a.indexOf(d) === i).join(', ')
  return (
    <div className="pagamento-semanal" data-testid="pagamento-semanal">
      <div className="grupo">Vencimento do boleto (MAUES paga na quarta)</div>
      <ul className="conferir-itens">
        {plano.parcelas.map((p, i) => (
          <li key={i}>
            <span>
              Parcela {i + 1} · vence {p.editada ? dataBr(p.vencimento) : `quarta, ${dataBr(p.vencimento)}`}{p.editada && ' · data alterada por você'}
            </span>
            <b>{formatarReais(p.valor)}</b>
          </li>
        ))}
      </ul>
      <p className="sub">
        Regra da MAUES: a compra da semana de {ddmm(plano.semana.inicio)} a {ddmm(plano.semana.fim)} é paga na quarta seguinte ao sábado.{' '}
        {algumaEditada
          ? `A quarta da regra é ${dataBr(plano.quarta)}. A data que você escolheu é a que o robô lança.`
          : `O arquivo da nota trouxe ${doXml}; vale a quarta.`}
      </p>
      {editando && plano.parcelas.map((p, i) => (
        <label key={i}>Vencimento da parcela {i + 1}
          <input type="date" value={p.vencimento} disabled={desabilitado} onChange={(e) => onMudar(i, e.target.value)} />
        </label>
      ))}
      {!plano.ok && <p className="erro" data-testid="erro-semanal">{plano.motivo}</p>}
      <div className="acoes">
        {!editando && (
          <button type="button" className="botao secundario" disabled={desabilitado} onClick={onEditar}>Mudar a data</button>
        )}
        {(editando || algumaEditada) && (
          <button type="button" className="botao secundario" disabled={desabilitado} onClick={onUsarQuarta}>Usar a quarta ({ddmm(plano.quarta)})</button>
        )}
      </div>
    </div>
  )
}

/** Depois de quanto tempo "lançando" a tela passa a perguntar sozinha ao servidor como terminou a execução do robô (uma nota leva ~3 min). */
const MINUTOS_ATE_VERIFICAR = 5
const INTERVALO_VERIFICAR = 60_000

/**
 * Nota "lançando": o botão "Verificar o robô" e a checagem automática. Em 07/10/2026 a execução da MERCURIO travou (o GitHub não instalou o
 * navegador) e a nota ficou "lançando", com o Lançar apagado, por 30 min — sem ninguém saber por quê. Aqui o app pergunta ao servidor (que consulta
 * o GitHub) como terminou a execução daquela nota: se caiu ANTES de tocar no SisChef, a nota volta liberada com a explicação; se caiu depois, fica
 * "pela metade" e travada; se ainda roda, diz que está rodando. Nada é lançado por esta pergunta.
 */
function VerificarRobo({ nota, recarregar }: { nota: NotaSefazLista; recarregar: () => Promise<void> }) {
  const [mensagem, setMensagem] = useState('')
  const [verificando, setVerificando] = useState(false)
  const ocupado = useRef(false)
  const verificar = useCallback(async (manual: boolean) => {
    if (ocupado.current) return
    ocupado.current = true
    setVerificando(true)
    try {
      const r = await api.verificarRobo(nota.chave)
      if (!r) return
      if (manual || r.situacao !== 'rodando') setMensagem(r.mensagem)
      if (r.mudou) await recarregar() // a nota passou a "precisa de você" (liberada) ou "pela metade": a lista mostra o estado novo
    } catch (e) {
      if (manual) setMensagem(e instanceof Error ? e.message : 'Não consegui verificar o robô agora. Tente de novo.')
    } finally {
      ocupado.current = false
      setVerificando(false)
    }
  }, [nota.chave, recarregar])
  useEffect(() => {
    const desde = Date.parse(nota.lancamento_estado_em ?? '')
    if (!Number.isFinite(desde)) return
    const tick = () => { if (Date.now() - desde >= MINUTOS_ATE_VERIFICAR * 60_000) void verificar(false) }
    tick()
    const id = setInterval(tick, INTERVALO_VERIFICAR)
    return () => clearInterval(id)
  }, [nota.lancamento_estado_em, verificar])
  return (
    <div className="verificar-robo" data-testid="verificar-robo">
      <button type="button" className="link" disabled={verificando} onClick={() => void verificar(true)}>
        {verificando ? 'Verificando…' : 'Verificar o robô'}
      </button>
      {mensagem && <div className="amarelo" data-testid="verificacao-msg">{mensagem}</div>}
    </div>
  )
}

interface PropsNota {
  nota: NotaSefazLista
  /** O nome que a linha mostra: o fantasia do app (fornecedor_app) ou, sem ele, a razão social. */
  nomeExibido?: string
  padroes: Record<string, string>
  /** Notas seguidas lançadas em boleto por fornecedor (CNPJ): 3 ou mais = fornecedor "aprendido". */
  seguidas: Record<string, number>
  /** Recarrega as listas (depois de lançar ou de descartar uma nota). */
  recarregar: () => Promise<void>
  /** Mostra já, na lista da tela, a decisão de produto/conversão que acabou de ser gravada (a releitura pode falhar e deixar a tela velha). */
  aplicarDecisao: (chave: string, n: number, produtoId: number | null, conversao: number | null) => void
  /** OR-16: o mesmo para a TROCA do produto de um item que já vem associado. */
  aplicarTroca: (chave: string, n: number, produtoId: number | null, conversao: number | null) => void
  /** Outra nota está 'lancando' (o robô é um por vez: o GitHub guarda só 1 disparo pendente e cancelaria o resto): quem é ela ("A LTDA · NF 000094915"); null = nenhuma. */
  outraLancando: string | null
  /** Algum "Confirmar" está enviando agora (nesta ou em outra nota). */
  emEnvio: boolean
  /** Pede a vez de enviar: false se já há um envio em curso (trava síncrona entre notas). */
  iniciarEnvio: () => boolean
  fimEnvio: () => void
  /** Lista de insumos do app para escolher o produto de um item sem produto (null = carregando) e se a leitura dela falhou. */
  catalogo: ProdutoCatalogo[] | null
  catalogoFalhou: boolean
  /** Busca a lista de insumos de novo quando ela não carregou (botão "Tentar de novo" da caixa de associar). */
  tentarCatalogo: () => void
  /** Lê a lista de insumos de novo (depois de "Lembrar esta descrição", que muda as palavras-chave de um produto). */
  recarregarCatalogo: () => Promise<void>
  /** O que o robô lembra das notas já lançadas (memória de embalagem; vazia se ainda não leu ou se a leitura falhou), o botão Esquecer e a releitura dela (depois de o Ivan corrigir um número). */
  memoria: NfeAprendizado[]
  esquecerEmbalagem: (linha: NfeAprendizado) => Promise<void>
  recarregarMemoria: () => Promise<void>
}
function NotaALancar({ nota, nomeExibido, padroes, seguidas, recarregar, aplicarDecisao, aplicarTroca, outraLancando, emEnvio, iniciarEnvio, fimEnvio, catalogo, catalogoFalhou, tentarCatalogo, recarregarCatalogo, memoria, esquecerEmbalagem, recarregarMemoria }: PropsNota) {
  // Só a escolha do usuário fica aqui; sem escolha, vale a forma gravada na nota / lembrada do fornecedor / Boleto.
  const [escolha, setEscolha] = useState<string | null>(null)
  const [confirmando, setConfirmando] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState('')
  const [mudandoForma, setMudandoForma] = useState(false)
  const [verTudo, setVerTudo] = useState(false) // nota pronta: por padrão só o resumo e o Lançar; "Ver itens e financeiro" abre tudo (pedido do Ivan, 27/11/2026)
  const [tirando, setTirando] = useState(false) // "Tirar a conversão e lançar de novo" gravando (14/11/2026)
  const [erroTirar, setErroTirar] = useState('')
  const [sugerindo, setSugerindo] = useState(false) // uma sugestão com número pronto (conversão, boletos da nota, forma lembrada) gravando/lançando (14/11/2026)
  const [erroSugestao, setErroSugestao] = useState('')
  const [descartando, setDescartando] = useState(false) // aberta a pergunta "Excluir a nota?"
  const [motivoDito, setMotivoDito] = useState('') // o que o Ivan escreveu em "Motivo (opcional)" da exclusão
  const [descartandoEnvio, setDescartandoEnvio] = useState(false)
  // parcelas digitadas (boleto sem duplicatas no XML): o rascunho deste aparelho (se houver) vale mais que o que o robô devolveu
  const [linhas, setLinhas] = useState<LinhaParcela[]>(() => rascunhoDasParcelas(nota.chave) ?? linhasIniciais(nota))
  function mudarLinhas(l: LinhaParcela[]) { setLinhas(l); guardarRascunhoDasParcelas(nota.chave, l) }
  // MAUES (pagamento semanal na quarta): datas que o Ivan editou, por parcela (vazio = a quarta da regra), e se a caixa de data está aberta
  const [datasSemanais, setDatasSemanais] = useState<string[]>([])
  const [editandoData, setEditandoData] = useState(false)
  // Frete (pedido do Ivan, 09/10): "Com frete" escolhido e o frete já confirmado; vai junto com o Lançar. Com frete escolhido e ainda não confirmado, o Lançar fica travado.
  // Nota que já tem frete gravado (foi lançada com frete e voltou para a fila) abre com ele marcado e confirmado, à vista: antes abria em "Sem frete" e o
  // relançamento ia sem o frete (A4, 13/11/2026). Vale só na abertura: depois manda o que o Ivan escolher na tela ("Mudar" ou "Sem frete").
  const [frete, setFrete] = useState<FreteConfirmado | null>(() => freteGravado(nota.frete_valor, nota.frete_tipo))
  const [comFrete, setComFrete] = useState(frete !== null)
  const fretePendente = comFrete && frete === null
  const detalhesRef = useRef<HTMLDetailsElement>(null) // o cartão da nota: recolhe sozinho depois do Lançar (pedido do Ivan, 27/11/2026)
  const trancado = useRef(false) // trava síncrona contra duplo toque (o `enviando` só vale depois do próximo desenho)
  // Itens cujo preço por unidade de estoque (total da linha ÷ o que entra no estoque) não se parece com o das últimas compras do produto (pedido do Ivan, 29/10/2026): só avisa, nunca trava.
  const precosFora = useMemo(() => itensComPrecoForaDoNormal(nota, catalogo, memoria), [nota, catalogo, memoria])
  const precosAltos = useMemo(() => itensComPrecoAcimaDoHabitual(nota, catalogo, memoria), [nota, catalogo, memoria])

  // Bonificação sem cobrança (pedido do Ivan, 27/10/2026 — CFOP 5910/6910 em TODOS os itens e o XML lido sem boletos): "só estoque" sozinho. Vale mais que qualquer escolha anterior desta tela
  // (o robô pode etiquetar a nota depois de o Ivan mexer no "Como pagar"). Com boletos no XML a tela só avisa; com o XML por ler a nota é como qualquer outra (notaSefazRegras).
  const soEstoque = bonificacaoSemCobranca(nota)
  const forma = soEstoque ? FORMA_SO_ESTOQUE : escolha ?? formaInicial(nota, padroes)
  const padraoDoFornecedor = formaPadraoDoFornecedor(nota, padroes)
  const prontidao = prontidaoDaNota(nota)
  const financeiro = resumoFinanceiro(nota)
  const aprendido = fornecedorAprendido(nota, seguidas)
  // Regra 2: nota pronta (itens associados + boletos que fecham) com Boleto marcado = só falta lançar. Mudando a forma, volta ao normal.
  const soLancar = prontidao.pronta && forma === 'boleto' && !mudandoForma
  // Bonificação sem cobrança pronta (itens com produto; não há boleto a conferir): também só falta lançar, em "só estoque".
  const prontaSoEstoque = soEstoque && prontidao.pronta
  const estado = nota.lancamento_estado ?? null
  const bloqueios = bloqueiosDaNota(nota)
  const presa = lancandoPresa(nota)
  // Bonificação que o robô devolveu por causa da forma de uma tentativa antiga ("sem boletos" ou a trava nova de bonificação): a escolha que ele pedia a tela já fez, e o texto diz que é só lançar.
  const estadoTexto = presa ? AVISO_PRESA : soEstoque && devolvidaPorFormaDeBonificacao(nota) ? TEXTO_BONIFICACAO_DEVOLVIDA : textoDoEstado(estado, nota.lancamento_motivo, nota.itens, nota.lancamento_sugestoes)
  // Motivo PASSAGEIRO (rede, SisChef lento, login que caiu…; 14/11/2026): frase curta + "Tentar de novo" quando o texto do robô prova que nada foi criado no SisChef. Nunca na bonificação já tratada acima.
  const passageiro = presa || (soEstoque && devolvidaPorFormaDeBonificacao(nota)) ? null : passageiroDaNota(nota)
  // 'erro' = pedido pela metade (nunca lançar de novo); 'lancando' = o robô já está nela (salvo se presa há mais de 30 min:
  // aí o servidor aceita reservar de novo, e o robô não relança nota que já saiu da fila do SisChef).
  const robotOuMetade = estado === 'erro' || (estado === 'lancando' && !presa)
  // Bonificação que TRAZ boletos: não marca nada sozinha; enquanto ainda dá para lançar, avisa para o Ivan conferir com o fornecedor se há algo a pagar.
  const avisoBonificacaoComBoleto = bonificacaoComBoletos(nota) && !robotOuMetade
  const travada = robotOuMetade || bloqueios.length > 0
  // Só falta produto no SisChef (ou nada trava): dá para escolher a forma de pagamento e digitar as parcelas já; o Lançar segue travado até lá.
  // Conta especial, nota sem itens, robô lançando e nota pela metade continuam sem nada para preparar.
  const podePreparar = !robotOuMetade && bloqueios.every(bloqueioDeProduto)
  const outraOcupando = outraLancando !== null || (emEnvio && !enviando)
  // Boleto cujo XML não traz as duplicatas (ou ainda não foi lido — regra do Ivan, 07/10: o que ele digitar vale): o Ivan digita as parcelas e o
  // Lançar só destrava quando a soma fecha com o valor da nota.
  const exigeParcelas = precisaDigitarParcelas(nota, forma)
  const resultadoParcelas = validarParcelasDigitadas(linhas, nota.valor_nf, nota.emissao)
  // MAUES com boletos no XML e Boleto marcado: a tela mostra a quarta (ou a data que o Ivan editou) e é ELA que vai ao robô, sempre explícita.
  const plano = forma === 'boleto' ? planoSemanal(nota, datasSemanais) : null
  const podeLancar = !travada && forma !== '' && !enviando && !outraOcupando && !fretePendente && (!exigeParcelas || resultadoParcelas.ok) && (!plano || plano.ok)
  // Etapa 2: o que AINDA trava o Lançar por item sem produto (decisão do app incompleta) e o que o robô vai associar no SisChef ao lançar (decisão completa).
  const pendencias = pendenciasParaLancar(nota)
  // Pronta (o Lançar está aceso: itens com produto, forma escolhida e boletos que fecham, e o robô não devolveu a nota): o cartão mostra só o resumo e o Lançar. Com aviso de preço fora do normal
  // ou com mensagem do robô ele fica aberto, para a mensagem ser lida; "Ver itens e financeiro" abre tudo (pedido do Ivan, 27/11/2026).
  const resumida = podeLancar && pendencias.length === 0 && estado == null && precosFora.length === 0 && !verTudo
  const prontaParaLancar = podeLancar && pendencias.length === 0 && estado == null && precosFora.length === 0
  useEffect(() => { if (!prontaParaLancar) setVerTudo(false) }, [prontaParaLancar]) // desmanchou a prontidão: da próxima vez que ficar pronta, recolhe de novo
  const peloRobo = associacoesPeloRobo(nota)
  // Escolher produto de um item sem produto: não com o robô lançando a nota nem com ela pela metade (o banco também recusa).
  const podeAssociar = estado !== 'erro' && !(estado === 'lancando' && !presa)
  // `conversao` = quanto vale 1 unidade da nota em unidades do produto (só quando as unidades diferem); sempre vai à RPC, nula quando não há.
  /**
   * TODA gravação de decisão por um toque do Ivan passa por aqui (a caixa do item, "Tirar a conversão", "Usar a conversão sugerida"). Se a decisão atual foi feita
   * sozinha pelo app (origem 'lembrado'), guarda a recusa ANTES: o toque dele vira decisão DELE (origem 'lista') e o app nunca mais associa o item sozinho.
   * Se a recusa não gravar, NÃO grava a troca (senão, ao recarregar, o app associaria de novo): o erro sobe para a tela.
   */
  async function gravarDecisaoDoIvan(n: number, produtoId: number | null, conversao: number | null) {
    if (precisaRecusarLembrado(nota.associacoes_app?.[String(n)])) {
      try { await api.recusarLembrado(nota.chave, n) } catch { throw new Error('Não consegui guardar a sua escolha agora. Confira a internet e tente de novo.') }
    }
    await api.associarItem(nota.chave, n, produtoId, conversao)
  }
  async function salvarAssociacao(n: number, produtoId: number | null, lembrar = false, conversao: number | null = null) {
    await gravarDecisaoDoIvan(n, produtoId, conversao ?? null)
    aplicarDecisao(nota.chave, n, produtoId, conversao ?? null) // a tela já reflete o que foi gravado, mesmo que a releitura abaixo falhe
    // "Lembrar esta descrição": só reforça a busca da próxima vez. Falhar aqui NÃO desfaz a confirmação (que já está no banco).
    if (lembrar && produtoId != null) {
      const descricao = nota.itens.find((x) => x.n === n)?.descricao
      if (descricao) {
        try { if (await Promise.resolve(api.lembrarDescricao(produtoId, descricao))) await recarregarCatalogo() } catch { /* segue sem lembrar */ }
      }
    }
    await recarregar() // a decisão vem do banco: o item passa a mostrar o ✓ de confirmado
  }

  /** OR-16: grava (ou desfaz, com produto nulo) a TROCA do produto de um item que o SisChef já associou; a tela já reflete o gravado e a releitura confirma. */
  async function salvarTroca(n: number, produtoId: number | null, _lembrar = false, conversao: number | null = null) {
    await api.trocarProdutoDoItem(nota.chave, n, produtoId, conversao ?? null)
    aplicarTroca(nota.chave, n, produtoId, conversao ?? null)
    await recarregar()
  }

  // Produto lembrado por fornecedor (pedido do Ivan, 14/11/2026): o produto que ele escolheu nas notas JÁ LANÇADAS deste CNPJ, por CÓD. FOR + unidade. Só é lido quando a nota
  // tem item sem produto; a leitura nunca lança (falha = lista vazia = tela de sempre).
  const cnpjNota = nota.cnpj_emitente || cnpjDaChave(nota.chave)
  const temItemSemProduto = nota.itens.some((it) => !itemAssociado(it))
  const [lembrados, setLembrados] = useState<{ cnpj: string; lista: ProdutoLembrado[] } | null>(null)
  useEffect(() => {
    if (!temItemSemProduto || !cnpjNota) return
    let vivo = true
    new Promise<ProdutoLembrado[]>((ok) => ok(api.produtoLembradoDoFornecedor(cnpjNota))) // um erro na hora da chamada também vira "nada lembrado"
      .then((lista) => { if (vivo) setLembrados({ cnpj: cnpjNota, lista: Array.isArray(lista) ? lista : [] }) })
      .catch(() => undefined)
    return () => { vivo = false }
  }, [cnpjNota, temItemSemProduto])
  // Associa SOZINHO (cot_nfe_associar_lembrado: origem 'lembrado', nunca sobrescreve, recusa o item recusado) o item sem produto no SisChef e sem decisão no app quando o
  // lembrado passa nas travas (produtoLembrado.oQueFazerComOLembrado: lista de insumos, limiar de notas, preço na faixa 0,8×–1,2×, mesma unidade, não recusado).
  // Uma tentativa por item nesta tela; a recusa do Ivan fica no banco (lembrado_recusado) e vale depois de recarregar.
  const jaTentou = useRef(new Set<number>())
  useEffect(() => {
    if (nota.situacao !== 'na_fila' || !podeAssociar || !catalogo || !lembrados || lembrados.lista.length === 0) return
    for (const it of nota.itens) {
      if (it.n == null || itemAssociado(it) || decisaoDoItem(nota, it) != null || jaTentou.current.has(it.n)) continue
      const l = produtoLembradoDoItem(lembrados.lista, lembrados.cnpj, nota, it)
      const recusado = (nota.lembrado_recusado ?? []).includes(it.n)
      if (!l || oQueFazerComOLembrado(l, it, catalogo, recusado) !== 'sozinho') continue
      jaTentou.current.add(it.n)
      new Promise<boolean>((ok) => ok(api.associarLembrado(nota.chave, it.n as number, l.produto_id, l.conversao)))
        .then((gravou) => { if (gravou) return recarregar() })
        .catch(() => undefined)
    }
  })

  // Conversão de um item que já vem associado do SisChef com UN DIFERE: grava e relê (a decisão vem do banco).
  async function salvarConversaoItem(n: number, conversao: number | null) {
    await api.converterItem(nota.chave, n, conversao)
    try { await recarregar() } catch { /* já está gravado: a caixa mostra o que foi guardado mesmo sem a releitura */ }
    void recarregarMemoria() // "Corrigir" a embalagem que o robô lembra passa por aqui: lê a memória de novo (a leitura nunca lança)
  }

  function escolher(nova: string) {
    setEscolha(nova); setConfirmando(false); setErro('')
    lembrarForma(nota.emitente, nova)
  }

  /** O disparo do robô, igual para o "Confirmar" do Lançar e para o "Tirar a conversão e lançar de novo": a forma, as parcelas e o frete que estão na tela. Quem chama já conferiu as travas. */
  async function enviarLancamento(formaEnvio: string = forma) {
    const exige = precisaDigitarParcelas(nota, formaEnvio) // com a forma da tela é o mesmo que exigeParcelas; a forma sugerida (mais abaixo) pode ser outra
    const planoEnvio = formaEnvio === 'boleto' ? planoSemanal(nota, datasSemanais) : null
    const parcelas = exige ? resultadoParcelas.parcelas : planoEnvio ? planoEnvio.parcelas.map((p) => ({ vencimento: p.vencimento, valor: p.valor })) : undefined
    if (frete) await api.lancarNota(nota.chave, formaEnvio, parcelas, frete)
    else if (parcelas) await api.lancarNota(nota.chave, formaEnvio, parcelas)
    else await api.lancarNota(nota.chave, formaEnvio)
    lembrarForma(nota.emitente, formaEnvio)
    limparRascunhoDasParcelas(nota.chave) // o robô já recebeu as parcelas
    if (detalhesRef.current) detalhesRef.current.open = false // o robô recebeu a nota: o cartão fecha e a etiqueta azul "Lançando…" fica à vista
  }

  async function confirmar() {
    if (!podeLancar || trancado.current || !iniciarEnvio()) return
    trancado.current = true
    setEnviando(true); setErro('')
    try {
      await enviarLancamento()
      setConfirmando(false)
      await recarregar() // recarrega: a nota passa a aparecer como "lançando"
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não consegui lançar agora. Tente de novo.')
      setConfirmando(false)
    } finally {
      trancado.current = false
      setEnviando(false)
      fimEnvio()
    }
  }

  // "Tirar a conversão e lançar de novo" (pedido do Ivan, 14/11/2026): o robô devolveu a nota porque o número informado na conversão de um item não serve (a nota e o produto já
  // estão na mesma unidade). O toque apaga o número no app (o produto escolhido continua) e dispara o mesmo lançamento do botão Lançar, com as mesmas travas — todas menos a
  // do item, que se confere na nota como ela fica DEPOIS de tirar o número. Com alguma trava (outra nota lançando, forma por escolher, parcelas por digitar, outro problema no
  // motivo), o toque só tira o número e a frase manda tocar em Lançar.
  const planoTirar = planoTirarConversao(nota)
  const faltaTirar = planoTirar != null && planoTirar.alvos.length > 0
  const lancaJunto = planoTirar != null && planoTirar.resto === '' && !robotOuMetade && bloqueiosDaNota(planoTirar.notaDepois).length === 0 && forma !== '' && !outraOcupando
    && !fretePendente && (!exigeParcelas || resultadoParcelas.ok) && (!plano || plano.ok)
  async function tirarConversao() {
    if (!planoTirar || !faltaTirar || !podeAssociar || trancado.current || enviando) return
    const lancar = lancaJunto && iniciarEnvio() // pede a vez de enviar já aqui: entre apagar e lançar, nenhuma outra nota entra na frente
    trancado.current = true
    setTirando(true); setErroTirar(''); setErro(''); setConfirmando(false)
    if (lancar) setEnviando(true)
    let tirou = false
    try {
      for (const a of planoTirar.alvos) {
        if (a.via === 'converter') { await api.converterItem(nota.chave, a.n, null); aplicarDecisao(nota.chave, a.n, null, null) }
        else { await gravarDecisaoDoIvan(a.n, a.produtoId, null); aplicarDecisao(nota.chave, a.n, a.produtoId, null) }
      }
      tirou = true
      if (lancar) await enviarLancamento()
    } catch (e) {
      const texto = e instanceof Error ? e.message.trim() : ''
      setErroTirar(tirou
        ? `Tirei o número, mas não consegui lançar agora${texto ? `: ${texto}` : '.'} Toque em Lançar para tentar de novo.`
        : texto || 'Não consegui tirar a conversão agora. Confira a internet e tente de novo.')
    }
    try { await recarregar() } catch { /* o que foi gravado já está na tela (aplicarDecisao); a próxima leitura confirma */ }
    trancado.current = false
    setTirando(false)
    if (lancar) { setEnviando(false); fimEnvio() }
  }

  // Sugestões com NÚMERO PRONTO (14/11/2026, pedido do Ivan): o número vem do nome do produto, dos boletos da própria nota ou da forma que o app lembra do fornecedor (notaSefazRegras). O toque do Ivan grava pelas
  // funções que já existem (as mesmas da caixa de conversão e do "Como pagar") e só lança junto sob as MESMAS travas do botão Lançar: sem elas (outra nota lançando, parcelas por digitar, outro problema no motivo…),
  // só grava e a frase manda tocar em Lançar. Nunca lança sozinho. Fica de fora quando já existe outra explicação (tirar a conversão) ou a nota está presa / é bonificação já tratada.
  const semSugestao = presa || (soEstoque && devolvidaPorFormaDeBonificacao(nota)) || planoTirar != null
  const planoConv = semSugestao ? null : planoConversaoSugerida(nota)
  const planoBol = semSugestao || planoConv ? null : planoBoletosDaNota(nota)
  const planoForma = semSugestao || planoConv || planoBol ? null : planoFormaLembrada(nota, padroes)
  const faltaGravarConv = planoConv != null && planoConv.sugestoes.some((s) => !s.gravado)
  // A forma lembrada só ESCOLHE a forma (nunca lança junto): o Lançar normal ainda pede o "Confirmar?" com a forma e as parcelas à vista (revisão independente de 14/11/2026).
  const numeroDoBotao = (n: number): string => n.toLocaleString('pt-BR', { useGrouping: false, maximumFractionDigits: 4 })
  /** O caminho comum das três sugestões: grava (se houver o que gravar), pede a vez de enviar já aqui (entre gravar e lançar nenhuma outra nota entra na frente) e lança com o mesmo disparo do Lançar. */
  async function aplicarSugestao(o: { gravar: () => Promise<void>; lancar: boolean; somenteSeLancar?: boolean; formaEnvio?: string; falhaDoLancamento: string }) {
    if (trancado.current || enviando || sugerindo) return
    const vaiLancar = o.lancar && iniciarEnvio()
    if (o.somenteSeLancar && !vaiLancar) return
    trancado.current = true
    setSugerindo(true); setErroSugestao(''); setErro(''); setConfirmando(false)
    if (vaiLancar) setEnviando(true)
    let gravou = false
    try {
      await o.gravar()
      gravou = true
      if (vaiLancar) await enviarLancamento(o.formaEnvio)
    } catch (e) {
      const texto = e instanceof Error ? e.message.trim() : ''
      setErroSugestao(gravou
        ? `${o.falhaDoLancamento}${texto ? `: ${texto}` : '.'} Toque em Lançar para tentar de novo.`
        : texto || 'Não consegui gravar agora. Confira a internet e tente de novo.')
    }
    try { await recarregar() } catch { /* o que foi gravado já está no banco; a próxima leitura confirma */ }
    trancado.current = false
    setSugerindo(false)
    if (vaiLancar) { setEnviando(false); fimEnvio() }
  }
  function usarConversaoSugerida() {
    if (!planoConv || !faltaGravarConv || !podeAssociar) return
    const alvos = planoConv.sugestoes.filter((s) => !s.gravado)
    void aplicarSugestao({
      lancar: false, falhaDoLancamento: '', // só GRAVA: o número vira de-para permanente no SisChef e o Ivan nunca o digitou; o Lançar é dele
      gravar: async () => {
        for (const s of alvos) {
          if (s.via === 'converter') await api.converterItem(nota.chave, s.n, s.numero)
          else { await gravarDecisaoDoIvan(s.n, s.produtoId, s.numero); aplicarDecisao(nota.chave, s.n, s.produtoId, s.numero) }
        }
      },
    })
  }

  // Regra 3 (ampliada em 03/11/2026): qualquer nota da lista pode ser excluída (sai da lista; nada muda no SisChef). Nunca a pela metade nem a lançando agora.
  const descartavel = podeDescartar(nota) && !enviando
  async function descartar() {
    if (descartandoEnvio) return
    setDescartandoEnvio(true); setErro('')
    try {
      await api.descartarNota(nota.chave, motivoDoDescarte(nota, motivoDito))
      await recarregar() // a nota sai de "Notas a lançar" e passa a aparecer em "Notas excluídas"
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não consegui excluir agora. Tente de novo.')
      setDescartando(false)
    } finally {
      setDescartandoEnvio(false)
    }
  }

  // Etiqueta curta do título (a nota começa FECHADA — pedido do Ivan, 21/10: só o título aparece até ele tocar): as mesmas condições dos avisos de dentro.
  const etiqueta = etiquetaDaNota({
    estado, presa, freteAberto: freteAberto(estado, nota.lancamento_motivo),
    bloqueada: bloqueios.length > 0 && !bloqueios.every(bloqueioDeProduto),
    faltaDecidir: pendencias.length > 0 || bloqueios.some(bloqueioDeProduto) || fretePendente || (plano != null && !plano.ok),
    faltaParcelas: exigeParcelas && podePreparar && !resultadoParcelas.ok,
    // bonificação com boletos também pede "Confira o financeiro" no título: sem isso ela poderia parecer "Pronta" e ser lançada sem abrir a nota (e sem ler o aviso)
    financeiroNaoFecha: (!soLancar && !exigeParcelas && !!prontidao.financeiro && bloqueios.length === 0 && estado == null) || avisoBonificacaoComBoleto,
    pronta: soLancar || prontaSoEstoque, semForma: forma === '',
    // preço fora do normal também pede "Confira os preços" no título: sem isso a nota poderia parecer "Pronta" e ser lançada sem abrir (e sem ler o aviso)
    precoForaDoNormal: precosFora.length > 0,
  })

  return (
    <li data-testid="nota-a-lancar" className="nota-lancar">
      {/* A nota começa FECHADA (só o título + a etiqueta de estado) e abre/fecha pelo título (pedido do Ivan, 21/10/2026: as notas ficavam compridas demais).
          Sem `open` controlado de propósito: o navegador guarda se está aberta (o React não mexe nesse atributo ao reler a lista) e o conteúdo fica sempre
          montado, então o que o Ivan digitou dentro não se perde ao fechar. */}
      <details className="nota-recolhivel" data-testid="nota-recolhivel" ref={detalhesRef}>
      <summary className="nota-titulo">
        <span className="nota-titulo-texto"><b>{nomeExibido ?? nota.emitente}</b> · NF {nota.numero} · {ddmm(nota.emissao)}{nota.valor_nf != null && ` · ${formatarReais(nota.valor_nf)}`}</span>
        {etiqueta && <span className={`nota-etiqueta etq-${etiqueta.tom}`} data-testid="nota-etiqueta">{etiqueta.texto}</span>}
      </summary>
      <div className={`nota-corpo${confirmando ? ' so-confirmar' : ''}${resumida ? ' resumida' : ''}`}>
      {resumida && (
        <div className="nota-resumo" data-testid="nota-resumo">
          {(() => {
            const parcelas = exigeParcelas ? resultadoParcelas.parcelas : plano?.parcelas ?? (forma === 'boleto' ? financeiro.parcelas : [])
            return parcelas.length > 0
              ? (<ul className="conferir-itens">{parcelas.map((p, i) => (<li key={i}><span>Boleto {i + 1} · vence {dataBr(p.vencimento)}</span><b>{formatarReais(p.valor)}</b></li>))}</ul>)
              : (<p className="sub">{soEstoque ? 'Nota de bonificação: entra só no estoque.' : `Pagamento: ${rotuloForma(forma)}`}</p>)
          })()}
          <button type="button" className="link" onClick={() => setVerTudo(true)} data-testid="ver-tudo">Ver itens e financeiro</button>
        </div>
      )}

      {/* Bonificação sem cobrança: uma informação calma (não é aviso) — o que é a nota e que ela entra só no estoque. */}
      {soEstoque && (
        <p className="nota-bonificacao" data-testid="nota-bonificacao">
          <b>Nota de bonificação:</b> o fornecedor mandou como brinde (CFOP {cfopsDaBonificacao(nota)}). Entra só no estoque, sem conta a pagar.
        </p>
      )}
      {avisoBonificacaoComBoleto && <div className="amarelo" data-testid="aviso-bonificacao-com-boleto">{AVISO_BONIFICACAO_COM_BOLETO}</div>}
      {soLancar && (
        <div className="ok" data-testid="nota-pronta">
          Pronta para lançar: todos os itens {peloRobo.length > 0 ? 'com produto (os confirmados no app, o robô associa ao lançar)' : 'associados'} e{' '}
          {financeiro.parcelas.length === 1 ? '1 boleto fecha' : `${financeiro.parcelas.length} boletos fecham`} com o valor da nota.
          {aprendido > 0 && <> Fornecedor aprendido ({aprendido} notas seguidas lançadas em boleto sem problema): pode só confirmar.</>}
        </div>
      )}
      {prontaSoEstoque && (
        <div className="ok" data-testid="nota-pronta">
          Pronta para lançar: todos os itens {peloRobo.length > 0 ? 'com produto (os confirmados no app, o robô associa ao lançar)' : 'associados'}. Não há boleto para conferir.
        </div>
      )}
      {!soLancar && !exigeParcelas && prontidao.financeiro && !bloqueios.length && estado == null && (
        <div className="amarelo" data-testid="aviso-financeiro">{prontidao.financeiro}</div>
      )}
      <PainelConferir nota={nota} catalogo={catalogo} catalogoFalhou={catalogoFalhou} aoTentarCatalogo={tentarCatalogo} podeAssociar={podeAssociar} salvarAssociacao={salvarAssociacao} salvarTroca={salvarTroca}
        salvarConversaoItem={salvarConversaoItem} memoria={memoria} esquecerEmbalagem={esquecerEmbalagem} lembrados={lembrados} />
      {/* Preço fora do normal: fica FORA do painel recolhido, para ninguém lançar sem ver. O quadro some sozinho quando o Ivan acerta a conversão do item. */}
      {precosFora.length > 0 && !robotOuMetade && (
        <div className="amarelo precos-fora" role="status" data-testid="precos-fora-do-normal">
          <b>{precosFora.length === 1 ? 'Um item está com o preço fora do normal' : `${precosFora.length} itens estão com o preço fora do normal`}: confira antes de lançar.</b>
          <ul>
            {precosFora.map(({ item, indice, aviso }) => (
              <li key={indice} data-testid="preco-fora-item">{semCodFor(item.descricao)}: {detalheDoPrecoForaDoNormal(aviso, formatarReais)}</li>
            ))}
          </ul>
          <p>Quase sempre é a embalagem: a “UN” da nota é um fardo, uma caixa ou um pacote. Abra “Conferir itens e financeiro” e toque em Editar no item para acertar a conversão.</p>
        </div>
      )}
      {precosAltos.length > 0 && !robotOuMetade && (
        <div className="sub precos-altos" role="status" data-testid="precos-acima-do-habitual">
          <b>{precosAltos.length === 1 ? 'Um item está mais caro que o habitual' : `${precosAltos.length} itens estão mais caros que o habitual`}</b> (só um aviso, o Lançar segue livre):
          <ul>
            {precosAltos.map(({ item, indice, aviso }) => (
              <li key={indice} data-testid="preco-alto-item">{semCodFor(item.descricao)}: {textoAcimaDoHabitual(aviso, formatarReais)}</li>
            ))}
          </ul>
        </div>
      )}
      {planoTirar ? (
        // o número informado na conversão não serve: a frase curta no lugar do texto do robô e o conserto de um toque
        <div className="amarelo" data-testid="status-nota">
          {['Precisa de você — nada foi lançado.',
            ...planoTirar.itens.map((c) => (faltaTirar || tirando ? fraseConversaoDesnecessaria(c) : fraseConversaoTirada(c))),
            ...(planoTirar.resto ? [`O robô também disse: ${planoTirar.resto}`] : [])].join('\n')}
          {(faltaTirar || tirando) && (
            <div className="acoes">
              <button type="button" className="botao" disabled={tirando || enviando || !podeAssociar} onClick={() => void tirarConversao()}>
                {tirando ? 'Gravando…' : `Tirar ${planoTirar.itens.length > 1 ? 'as conversões' : 'a conversão'}${lancaJunto ? ' e lançar de novo' : ''}`}
              </button>
            </div>
          )}
          {erroTirar && <p className="erro" role="alert" data-testid="tirar-conversao-erro">{erroTirar}</p>}
        </div>
      ) : planoConv || planoBol || planoForma ? (
        // sugestão com número pronto (nome do produto, boletos da nota ou forma lembrada): a frase curta com a conta e o botão que a aceita; o texto cru do robô fica recolhido logo abaixo
        <>
          <div className="amarelo" data-testid="status-nota">
            {planoConv && ['Nada foi lançado.',
              ...planoConv.sugestoes.map((s) => (s.gravado && !sugerindo ? fraseConversaoGravada(s) : fraseConversaoSugerida(s))),
              ...(planoConv.resto ? [`O robô também disse: ${planoConv.resto}`] : [])].join('\n')}
            {planoBol && ['Nada foi lançado.', fraseBoletosDaNota(planoBol.boletos, planoBol.soma),
              ...(planoBol.resto ? [`O robô também disse: ${planoBol.resto}`] : []),
              ...(forma !== 'boleto' ? ['Escolha Boleto em “Como pagar” para usar os boletos da nota.'] : [])].join('\n')}
            {planoForma && ['Nada foi lançado.', fraseFormaLembrada(planoForma),
              ...(planoForma.resto ? [`O robô também disse: ${planoForma.resto}`] : []),
              ...(forma === planoForma.forma ? ['Ela já está marcada em “Como pagar”: confira o resto e toque em Lançar.'] : [])].join('\n')}
            {planoConv && (faltaGravarConv || sugerindo) && (
              <div className="acoes">
                <button type="button" className="botao" disabled={sugerindo || enviando || !podeAssociar} onClick={usarConversaoSugerida}>
                  {sugerindo ? 'Gravando…' : `Usar ${planoConv.sugestoes.length > 1 ? 'as sugestões' : numeroDoBotao(planoConv.sugestoes[0].numero)}`}
                </button>
              </div>
            )}
            {planoBol && planoBol.resto === '' && (
              // o MESMO disparo do Lançar, com as mesmas travas (outra nota lançando, frete, produto…); os boletos já estão na nota, então não há o que gravar
              <div className="acoes">
                <button type="button" className="botao" disabled={!podeLancar || forma !== 'boleto' || sugerindo}
                  onClick={() => void aplicarSugestao({ gravar: async () => {}, lancar: true, somenteSeLancar: true, formaEnvio: 'boleto', falhaDoLancamento: 'Não consegui lançar agora' })}>
                  {enviando || sugerindo ? 'Enviando…' : 'Usar os boletos da nota e lançar'}
                </button>
              </div>
            )}
            {planoForma && planoForma.resto === '' && forma !== planoForma.forma && (
              <div className="acoes">
                <button type="button" className="botao" disabled={sugerindo || enviando}
                  onClick={() => void aplicarSugestao({ gravar: async () => { escolher(planoForma.forma) }, lancar: false, falhaDoLancamento: '' })}>
                  {sugerindo ? 'Gravando…' : `Usar ${planoForma.rotulo}`}
                </button>
              </div>
            )}
            {erroSugestao && <p className="erro" role="alert" data-testid="sugestao-erro">{erroSugestao}</p>}
          </div>
          <details className="texto-do-robo" data-testid="texto-do-robo">
            <summary>Ver o texto do robô</summary>
            <p>{nota.lancamento_motivo}</p>
          </details>
        </>
      ) : passageiro ? (
        // o texto técnico do robô fica guardado e à mão, recolhido, logo abaixo da frase
        <>
          <div className="amarelo" data-testid="status-nota">
            {passageiro.frase}
            {passageiro.repetir && (
              // o MESMO caminho do botão Lançar (confirmar): mesmas travas — outra nota lançando, forma, parcelas, frete, iniciarEnvio/fimEnvio
              <div className="acoes">
                <button type="button" className="botao" disabled={!podeLancar} onClick={() => { setErro(''); void confirmar() }}>
                  {enviando ? 'Enviando…' : 'Tentar de novo'}
                </button>
              </div>
            )}
          </div>
          <details className="texto-do-robo" data-testid="texto-do-robo">
            <summary>Ver o texto do robô</summary>
            <p>{nota.lancamento_motivo}</p>
          </details>
        </>
      ) : estadoTexto && (
        <div className={estado === 'erro' && !freteAberto(estado, nota.lancamento_motivo) ? 'erro' : estado === 'ensaio_ok' ? 'ok' : estado === 'lancando' && !presa ? 'andamento' : 'amarelo'} data-testid="status-nota">{estadoTexto}</div>
      )}
      {estado === 'erro' && nota.lancamento_motivo && <div className="sub">{traduzirMotivo(nota.lancamento_motivo, nota.itens)}</div>}
      {/* Terminar pedido (11/11/2026): o robô continua o pedido que ficou pela metade, quando é um caso que ele sabe terminar sozinho. */}
      {estado === 'erro' && <TerminarPedido nota={nota} ocupado={outraOcupando} aoPedir={() => { void recarregar() }} />}
      {/* Fornecedor novo (Plast Mais 8928, 31/10/2026): o robô só cadastra com a autorização do Ivan — o toque em "Cadastrar no SisChef" é ela. Depois, é só tocar em Lançar. */}
      {(estado === 'revisar' || estado === 'ensaio_ok') && fornecedorNovoNaNota(nota.lancamento_motivo) && (
        <CadastrarFornecedor paraNota cupom={{ id: nota.chave, motivo: null, emitente_nome: nota.emitente, emitente_cnpj: cnpjDaChave(nota.chave) || nota.cnpj_emitente }}
          acoes={ACOES_FORNECEDOR} aoReenviar={() => { void recarregar() }} recusadaEm={nota.lancamento_estado_em ?? null} ocupado={outraOcupando} />
      )}
      {estado === 'lancando' && <VerificarRobo nota={nota} recarregar={recarregar} />}
      {outraOcupando && !travada && <div className="amarelo" data-testid="aviso-outra">Aguarde: o robô está lançando outra nota{outraLancando ? ` (${outraLancando})` : ''}. Cada nota leva uns 3 minutos.</div>}
      {/* falta só a conversão (produto já confirmado no app) é amarelo: resolve-se aqui na caixa; o resto é vermelho */}
      {bloqueios.map((b) => <div key={b} className={b === AVISO_FALTA_CONVERSAO ? 'amarelo' : 'erro'} data-testid="bloqueio-nota">{b}</div>)}

      <FreteDaNota chave={nota.chave} valorNota={nota.valor_nf} freteNaNota={nota.v_frete} itens={itensParaFrete(nota)} comFrete={comFrete} aoTrocarModo={(v) => { setComFrete(v); if (!v) setFrete(null) }} confirmado={frete} aoMudar={setFrete} desabilitado={enviando || confirmando} soLeitura={robotOuMetade} />
      {fretePendente && <div className="amarelo" data-testid="frete-pendente">Confirme o frete (ou marque “Sem frete”) para poder lançar.</div>}

      {soEstoque ? (
        // bonificação sem cobrança: UMA só opção, já marcada e sem poder trocar (nota que entra só no estoque não tem outra forma de pagar)
        <label>Como pagar
          <select value={OPCAO_BONIFICACAO.valor} disabled>
            <option value={OPCAO_BONIFICACAO.valor}>{OPCAO_BONIFICACAO.rotulo}</option>
          </select>
        </label>
      ) : soLancar ? (
        <div className="sub" data-testid="pagamento-fixo">
          Pagamento: Boleto ({financeiro.parcelas.length} {financeiro.parcelas.length === 1 ? 'parcela' : 'parcelas'}){' '}
          <button type="button" className="link" onClick={() => setMudandoForma(true)}>mudar forma de pagamento</button>
        </div>
      ) : (
      <label>Como pagar
        <select value={forma} disabled={!podePreparar || enviando} onChange={(e) => escolher(e.target.value)}>
          {forma === '' && <option value="" disabled>Escolha como pagar…</option>}
          {OPCOES_ANTES_DO_PIX.map((o) => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}
          <optgroup label="PIX">
            {OPCOES_PIX.map((o) => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}
          </optgroup>
          {OPCOES_DEPOIS_DO_PIX.map((o) => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}
        </select>
      </label>
      )}
      {exigeParcelas && podePreparar && (
        <EditorParcelas nota={nota} linhas={linhas} resultado={resultadoParcelas} desabilitado={enviando || confirmando} aguardandoProduto={travada} onChange={mudarLinhas} />
      )}
      {plano && podePreparar && (
        <PagamentoSemanal
          plano={plano} editando={editandoData} desabilitado={enviando || confirmando}
          onEditar={() => setEditandoData(true)}
          onMudar={(i, iso) => setDatasSemanais((atual) => { const novo = [...atual]; novo[i] = iso; return novo })}
          onUsarQuarta={() => { setDatasSemanais([]); setEditandoData(false) }}
        />
      )}
      {padraoDoFornecedor && escolha === null && forma === padraoDoFornecedor && (
        <div className="sub" data-testid="padrao-fornecedor">Padrão deste fornecedor: {rotuloForma(padraoDoFornecedor)} (a forma da última nota lançada dele).</div>
      )}
      {formaNaoProvada(forma) && <div className="amarelo" data-testid="aviso-forma">{AVISO_FORMA_NAO_PROVADA}</div>}
      {nota.forma_pagamento === FORMA_ITAU_EXTINTA && escolha === null && <div className="amarelo" data-testid="aviso-itau">{AVISO_ITAU_EXTINTA}</div>}

      {confirmando ? (
        <div className="bloco-envio">
          <p>Vai lançar a NF {nota.numero} de {nota.emitente} — {soEstoque ? TEXTO_CONFIRMA_BONIFICACAO : `pagamento: ${rotuloForma(forma)}`}{frete && (freteJaNaNota(frete.valor, nota.v_frete)
            ? <>, com o frete de {formatarReais(frete.valor)} que já está no total da nota (não soma de novo)</>
            : <>, com frete de {formatarReais(frete.valor)} (só entra no preço do produto, não no financeiro)</>)}. Confirmar?</p>
          {precosFora.length > 0 && (
            <p className="amarelo" data-testid="confirmar-precos">
              Atenção: {precosFora.length === 1 ? '1 item está com o preço fora do normal' : `${precosFora.length} itens estão com o preço fora do normal`} (veja acima). Confirme só se estiver certo.
            </p>
          )}
          {(exigeParcelas || plano) && (
            <ul className="conferir-itens" data-testid="parcelas-confirmar">
              {(exigeParcelas ? resultadoParcelas.parcelas : plano?.parcelas ?? []).map((p, i) => (
                <li key={i}><span>Parcela {i + 1} · vence {dataBr(p.vencimento)}</span><b>{formatarReais(p.valor)}</b></li>
              ))}
              <li><span><b>Total</b></span><b>{formatarReais((exigeParcelas ? resultadoParcelas.parcelas : plano?.parcelas ?? []).reduce((s, p) => s + p.valor, 0))}</b></li>
            </ul>
          )}
          <div className="acoes">
            <button type="button" className="botao" disabled={!podeLancar} onClick={() => void confirmar()}>
              {enviando ? 'Enviando…' : 'Confirmar'}
            </button>
            <button type="button" className="botao secundario" disabled={enviando} onClick={() => setConfirmando(false)}>Cancelar</button>
          </div>
        </div>
      ) : (
        <div className="acoes">
          <button type="button" className="botao" disabled={!podeLancar} onClick={() => { setErro(''); setConfirmando(true) }}>Lançar</button>
        </div>
      )}
      {/* O Lançar apagado sem dizer por quê confunde: o motivo fica logo embaixo dele, com o que fazer (pedido do Ivan, 06/10 à noite).
          Etapa 2: o que trava é a decisão do app INCOMPLETA (sem produto, ou produto em outra unidade sem a conversão) — resolve-se aqui mesmo,
          na caixa de associação; associar direto no SisChef continua valendo (aí o botão libera na próxima leitura de lá). */}
      {!confirmando && !robotOuMetade && pendencias.length > 0 && (
        <div className="amarelo lancar-travado" data-testid="lancar-travado">
          <p>
            <b>
              O Lançar está apagado porque {pendencias.every((p) => p.codigo != null) ? 'falta a conversão de unidade de algum item' : 'falta produto no SisChef em algum item'}.
            </b>{' '}
            Decida aqui no app: ao lançar, o robô associa no SisChef (e grava a conversão, quando houver). Ou associe direto no SisChef.
          </p>
          <p>O que falta:</p>
          <ul>
            {pendencias.map((p, i) => {
              const nomes = p.codigo != null ? nomeParaMostrar(catalogo, p.codigo, p.nome ?? '') : null
              return (
                <li key={i} data-testid="lancar-travado-item">
                  <span>{semCodFor(p.descricao)}</span>{' → '}
                  {p.codigo != null
                    ? <><b>{p.codigo}</b>{nomes?.nome ? ` ${nomes.nome}` : ''}{nomes?.noSischef ? ` (no SisChef: ${nomes.noSischef})` : ''} · {p.falta}</>
                    : p.n != null ? <>escolha o produto em “Conferir itens e financeiro”</> : <>{p.falta}</>}
                </li>
              )
            })}
          </ul>
          <p className="sub">Se associar no SisChef, o botão libera na próxima leitura de lá.</p>
        </div>
      )}
      {/* Nada trava, mas há decisão do app a aplicar: antes de lançar, o Ivan vê o que o robô vai gravar no SisChef — o de-para por código do
          fornecedor é PERMANENTE lá (vale para as próximas notas), por isso o aviso fica junto do botão, inclusive na pergunta "Confirmar?". */}
      {!travada && peloRobo.length > 0 && (
        <div className="amarelo lancar-associa" data-testid="lancar-associa">
          <p><b>Ao lançar, o robô vai associar no SisChef:</b></p>
          <ul>
            {peloRobo.map((a) => {
              const nomes = nomeParaMostrar(catalogo, a.produto_id, a.produto_nome)
              return (
                <li key={a.n} data-testid="lancar-associa-item">
                  <span>item {a.n} {semCodFor(a.descricao)}</span>{' → '}
                  {a.trocarDe && <span data-testid="lancar-troca">trocar {a.trocarDe.nome} (cód. {a.trocarDe.codigo}) por </span>}
                  <b>{nomes.nome}</b> (cód. {a.produto_id}){nomes.noSischef ? ` (no SisChef: ${nomes.noSischef})` : ''}
                  {a.conversao != null && ` · ${textoConversao(a.unidadeNota, a.unidadeProduto, a.conversao)}`}
                  {/* A unidade que a lista do app tem para este produto é um palpite (ou não existe: produto novo) e o Ivan não informou a conversão.
                      A decisão vale, mas o robô confere no cadastro vivo do SisChef e pode parar a nota pedindo o fator — melhor avisar antes.
                      Se a NOTA veio sem unidade, o robô para antes de associar (não grava de-para às cegas): o aviso diz isso e a saída. */}
                  {a.unidadeIncerta && (rotuloUnidade(a.unidadeNota) === ''
                    ? <span className="sub"> · a leitura não trouxe a unidade deste item na nota: o robô vai parar antes de associar (atualize a lista de notas ou associe no SisChef)</span>
                    : <span className="sub"> · unidade no SisChef não confirmada pelo app: o robô confere lá e pode parar pedindo a conversão</span>)}
                </li>
              )
            })}
          </ul>
          <p className="sub">Essa associação fica gravada no SisChef para as próximas notas deste fornecedor.</p>
        </div>
      )}
      {descartavel && !confirmando && (descartando ? (
        <div className="bloco-envio" data-testid="confirmar-descarte">
          <p>Excluir a NF {nota.numero} de {nota.emitente}?</p>
          <p className="sub">
            Ela sai desta lista e nada é lançado. Não muda nada no SisChef nem na Receita: a compra continua pendente lá, sem entrada no estoque nem no
            financeiro. Dá para desfazer em “Notas excluídas”.{nota.itens.length === 0 && ' Se o arquivo completo da nota chegar depois, você vê um aviso lá.'}
          </p>
          <label>Motivo (opcional)
            <input type="text" value={motivoDito} maxLength={200} placeholder="ex.: devolvida" disabled={descartandoEnvio}
              data-testid="motivo-exclusao" onChange={(e) => setMotivoDito(e.target.value)} />
          </label>
          <div className="acoes">
            <button type="button" className="botao perigo" disabled={descartandoEnvio} onClick={() => void descartar()}>
              {descartandoEnvio ? 'Excluindo…' : 'Excluir'}
            </button>
            <button type="button" className="botao secundario" disabled={descartandoEnvio} onClick={() => { setDescartando(false); setMotivoDito('') }}>Cancelar</button>
          </div>
        </div>
      ) : (
        <div><button type="button" className="link perigo" data-testid="descartar-nota" onClick={() => { setErro(''); setDescartando(true) }}>Excluir nota</button></div>
      ))}
      {erro && <p className="erro" role="alert">{erro}</p>}
      </div>
      </details>
    </li>
  )
}

export default function NotaSefaz() {
  const [aLancar, setALancar] = useState<NotaSefazLista[]>([])
  const [lancadas, setLancadas] = useState<NotaSefazLista[]>([])
  const [descartadas, setDescartadas] = useState<NotaSefazLista[]>([]) // as que o Ivan descartou (ainda na fila do SisChef)
  const [voltando, setVoltando] = useState<string | null>(null) // chave da descartada que está voltando para a fila
  const [erroDescartadas, setErroDescartadas] = useState('')
  const envioRef = useRef(false)
  const [emEnvio, setEmEnvio] = useState(false)
  const iniciarEnvio = (): boolean => { if (envioRef.current) return false; envioRef.current = true; setEmEnvio(true); return true }
  const fimEnvio = (): void => { envioRef.current = false; setEmEnvio(false) }
  const [padroes, setPadroes] = useState<Record<string, string>>({}) // forma padrão por CNPJ (última nota lançada), vem do banco
  const [seguidas, setSeguidas] = useState<Record<string, number>>({}) // notas seguidas em boleto por CNPJ (fornecedor aprendido)
  const [falha, setFalha] = useState(false)
  const [carregando, setCarregando] = useState(true)
  const [ultimaLeitura, setUltimaLeitura] = useState<string | null>(null) // quando o robô leu as notas no SisChef pela última vez
  const pedidoDeCarga = useRef(0) // número da carga mais nova das notas
  const cargaAVistaPendente = useRef(false) // há uma carga não silenciosa (a primeira ou a do botão) ainda sem resposta aplicada
  const [expandido, setExpandido] = useState<string | null>(null) // qual lançada está aberta mostrando o detalhe
  // Lista de insumos do app (itens_semana) para escolher o produto de um item sem produto. Só é lida quando alguma nota tem esse tipo de item.
  const [catalogo, setCatalogo] = useState<ProdutoCatalogo[] | null>(null)
  const [catalogoFalhou, setCatalogoFalhou] = useState(false)
  // "Tentar de novo" da caixa de associar (13/11/2026): some o aviso e a leitura da lista roda de novo
  const [tentativaCatalogo, setTentativaCatalogo] = useState(0)
  // OR-16: a caixa de "Editar produto" (item que o SisChef já associou) pede a lista só quando o Ivan a abre
  const [catalogoPedido, setCatalogoPedido] = useState(false)
  const tentarCatalogo = () => { setCatalogoFalhou(false); setCatalogoPedido(true); setTentativaCatalogo((n) => n + 1) }
  // Nome fantasia por CNPJ (só existe no app; pedido do Ivan, 08/10): é o nome que as linhas mostram; a razão social fica no detalhe.
  const [fantasias, setFantasias] = useState<Record<string, string>>({})
  useEffect(() => {
    let vivo = true
    Promise.resolve(api.fantasiasDosFornecedores()).then((f) => { if (vivo) setFantasias(f ?? {}) }).catch(() => undefined)
    return () => { vivo = false }
  }, [])
  // Memória de embalagem (29/10/2026): o que o robô aprendeu das notas já lançadas. Lida ao abrir a tela, depois de o Ivan corrigir ou esquecer um número e, em silêncio, quando a lista de notas é relida
  // (ao voltar para o app e a cada poucos minutos: o robô pode ter aprendido algo desde a última leitura). É só um complemento: se a leitura falhar, a tela segue como sempre, sem memória e sem erro na frente
  // dele. Só vale a leitura que COMEÇOU por último (uma resposta atrasada de antes não traz de volta um número que o Ivan acabou de esquecer).
  const [memoria, setMemoria] = useState<NfeAprendizado[]>([])
  const leituraDaMemoria = useRef(0)
  async function recarregarMemoria(): Promise<void> {
    const minha = ++leituraDaMemoria.current
    try {
      const lida = await Promise.resolve(api.memoriaDeEmbalagem())
      if (Array.isArray(lida) && minha === leituraDaMemoria.current) setMemoria(lida)
    } catch { /* segue com o que já tinha */ }
  }
  useEffect(() => { void recarregarMemoria() }, [])
  /** "Esquecer": apaga a linha no banco (lança Error com texto claro se falhar: a caixa do item mostra) e já a tira da tela, sem esperar a leitura de confirmação que vem logo depois. */
  async function esquecerEmbalagem(linha: NfeAprendizado): Promise<void> {
    await api.esquecerEmbalagem(linha.emitente_cnpj, linha.cod_forn, linha.unidade_nota)
    leituraDaMemoria.current += 1
    setMemoria((m) => m.filter((x) => !(x.emitente_cnpj === linha.emitente_cnpj && x.cod_forn === linha.cod_forn && x.unidade_nota === linha.unidade_nota)))
    void recarregarMemoria()
  }
  const cnpjDe = (n: NotaSefazLista): string => n.cnpj_emitente || cnpjDaChave(n.chave)
  const nomeDe = (n: NotaSefazLista): string => nomeDoFornecedor(n.emitente, fantasias[cnpjDe(n)])

  // Devolve a promessa para o "Lançar" esperar a lista nova (a nota passa a 'lancando') antes de liberar o botão.
  // `silencioso` (releitura automática / depois do Lançar): uma falha passageira não esconde a lista que já está na tela.
  // Cada carga leva um número; só a MAIS NOVA mexe na tela (revisão do PR 91). Sem isso, a resposta atrasada de uma carga antiga destravava o "Tentar de novo"
  // no meio da carga do botão, ou a falha atrasada dela escondia a lista que a releitura mais nova já tinha trazido.
  function carregar(silencioso = false): Promise<void> {
    const pedido = ++pedidoDeCarga.current
    const aMaisNova = (): boolean => pedido === pedidoDeCarga.current
    if (!silencioso) { setCarregando(true); cargaAVistaPendente.current = true }
    // O padrão por fornecedor é só uma sugestão: se falhar, a tela segue sem ele (Boleto).
    const padrao = Promise.resolve(api.formasPadraoPorFornecedor()).catch(() => ({}))
    const aprendidos = Promise.resolve(api.lancamentosSeguidosEmBoleto()).catch(() => ({}))
    // As descartadas também são só um complemento: se a leitura delas falhar, a lista de notas a lançar segue normal.
    const descartadasLidas = Promise.resolve(api.notasDescartadas()).catch(() => [] as NotaSefazLista[])
    // Só para o aviso de lista parada: se falhar, a tela segue sem ele.
    void Promise.resolve().then(() => api.ultimaLeituraNotas())
      .then((u) => { if (aMaisNova()) setUltimaLeitura(u?.lida_em ?? null) }).catch(() => undefined)
    return Promise.all([api.notasALancar(), api.notasLancadas(), padrao, aprendidos, descartadasLidas])
      .then(([a, l, p, s, d]) => {
        if (!aMaisNova()) return
        setALancar(a); setLancadas(l); setPadroes(p ?? {}); setSeguidas(s ?? {}); setDescartadas(d ?? []); setFalha(false)
      })
      // a silenciosa que tomou o lugar de uma carga à vista (a primeira, ou a do botão) herda o aviso de falha dela: senão a tela ficaria vazia, sem aviso
      .catch(() => { if (aMaisNova() && (!silencioso || cargaAVistaPendente.current)) setFalha(true) })
      .finally(() => { if (aMaisNova()) { cargaAVistaPendente.current = false; setCarregando(false) } })
  }
  useEffect(() => { void carregar() }, [])

  // a lista de insumos também dá a unidade do estoque no detalhe de uma nota lançada aberta (regra do Ivan, 09/10) e as últimas compras de cada produto: com o total da linha (`valor`)
  // a tela confere o preço por unidade (aviso de preço fora do normal, 29/10/2026), mesmo quando todos os itens já vêm associados do SisChef
  const precisaCatalogo = aLancar.some((n) => n.itens.some((it) => !itemAssociado(it) || (typeof it.valor === 'number' && it.valor > 0))) || expandido !== null || catalogoPedido
  useEffect(() => {
    if (!precisaCatalogo || catalogo !== null) return
    let vivo = true
    Promise.resolve(api.catalogoProdutos())
      .then((c) => { if (vivo) { setCatalogo(c ?? []); setCatalogoFalhou(false) } })
      .catch(() => { if (vivo) setCatalogoFalhou(true) })
    return () => { vivo = false }
  }, [precisaCatalogo, catalogo, tentativaCatalogo])

  /**
   * Aplica NA HORA, na lista da tela, a decisão que acabou de ser gravada no banco (produto + conversão), sem esperar a releitura. Em 07/10 o Ivan
   * informou "1 CX = 5 KG" na SEARA, o banco gravou, mas a releitura da lista falhou em silêncio (rede) e a tela ficou velha: o Lançar continuou
   * apagado até ele sair do app. Agora a tela já reflete o que foi gravado; a releitura que vem depois só confirma (ou corrige) com o dado do servidor.
   */
  function aplicarDecisao(chave: string, n: number, produtoId: number | null, conversao: number | null) {
    setALancar((lista) => lista.map((nota) => {
      if (nota.chave !== chave) return nota
      const resto = { ...(nota.associacoes_app ?? {}) }
      if (produtoId == null) { delete resto[String(n)]; return { ...nota, associacoes_app: resto } }
      const item = nota.itens.find((x) => x.n === n)
      const antes = resto[String(n)]
      const doCatalogo = catalogo?.find((p) => p.produto_id === produtoId)
      const palpite = item?.sugestao && Number(item.sugestao.id) === produtoId ? item.sugestao.nome : null
      resto[String(n)] = {
        produto_id: produtoId,
        // o servidor guarda o nome do SisChef (não o corrigido); sem ele aqui, o que já estava guardado ou o palpite do robô
        produto_nome: doCatalogo?.nome_sischef ?? doCatalogo?.nome ?? (antes?.produto_id === produtoId ? antes.produto_nome : palpite) ?? `produto ${produtoId}`,
        unidade: doCatalogo ? doCatalogo.unidade : antes?.produto_id === produtoId ? antes.unidade : null,
        conversao,
        por: antes?.por ?? null,
        em: new Date().toISOString(),
      }
      return { ...nota, associacoes_app: resto }
    }))
  }

  /** OR-16: como `aplicarDecisao`, mas para a TROCA (guarda de que produto do SisChef se troca); produto nulo tira só uma decisão de troca. */
  function aplicarTroca(chave: string, n: number, produtoId: number | null, conversao: number | null) {
    setALancar((lista) => lista.map((nota) => {
      if (nota.chave !== chave) return nota
      const resto = { ...(nota.associacoes_app ?? {}) }
      const antes = resto[String(n)]
      if (produtoId == null) {
        if ((antes?.origem ?? '').trim().toLowerCase() === 'troca') delete resto[String(n)]
        return { ...nota, associacoes_app: resto }
      }
      const item = nota.itens.find((x) => x.n === n)
      const doCatalogo = catalogo?.find((p) => p.produto_id === produtoId)
      resto[String(n)] = {
        produto_id: produtoId,
        produto_nome: doCatalogo?.nome_sischef ?? doCatalogo?.nome ?? `produto ${produtoId}`,
        unidade: doCatalogo ? doCatalogo.unidade : null,
        conversao, origem: 'troca',
        trocar_de: String(item?.produto_id ?? '').trim(), trocar_de_nome: item?.produto_nome ?? null,
        por: antes?.por ?? null, em: new Date().toISOString(),
      }
      return { ...nota, associacoes_app: resto }
    }))
  }

  /** Lê a lista de insumos de novo (as palavras-chave mudaram). Falha passageira: fica a lista que já está na tela. */
  async function recarregarCatalogo(): Promise<void> {
    try { const c = await Promise.resolve(api.catalogoProdutos()); if (c) setCatalogo(c) } catch { /* mantém a lista atual */ }
  }

  /** Desfaz o descarte: a nota volta para "Notas a lançar". */
  async function voltar(chave: string) {
    if (voltando) return
    setVoltando(chave); setErroDescartadas('')
    try {
      await api.restaurarNota(chave)
      await carregar(true)
    } catch (e) {
      setErroDescartadas(e instanceof Error ? e.message : 'Não consegui voltar a nota para a fila. Tente de novo.')
    } finally {
      setVoltando(null)
    }
  }

  // Enquanto o robô trabalha em alguma nota, olha de novo a cada ~15 s (e para quando nenhuma estiver 'lancando' — presa não conta).
  const algumaLancando = aLancar.some((n) => n.lancamento_estado === 'lancando' && !lancandoPresa(n))
  useEffect(() => {
    if (!algumaLancando) return
    const id = setInterval(() => { void carregar(true) }, INTERVALO_ATUALIZAR)
    return () => clearInterval(id)
  }, [algumaLancando])

  // Relê as notas sozinho (pedido do Ivan, 07/10: não ter de sair do app para ver o que mudou — leitura das 7h40/12h40/17h40, lançamento, conversão):
  // ao VOLTAR para o app (do WhatsApp, por exemplo) e a cada poucos minutos com ele aberto. Silencioso: falha passageira não esconde a lista; o que o Ivan
  // digita fica nos componentes de cada nota e não é perdido (as notas são as mesmas, só os dados são trocados).
  useEffect(() => {
    let ultima = Date.now()
    const reler = () => {
      if (document.visibilityState !== 'visible' || Date.now() - ultima < RELER_MIN_MS) return
      ultima = Date.now()
      void carregar(true)
      void recarregarMemoria()
    }
    const aoVoltar = () => { if (document.visibilityState === 'visible') reler() }
    document.addEventListener('visibilitychange', aoVoltar)
    const id = setInterval(reler, INTERVALO_RELER)
    return () => { document.removeEventListener('visibilitychange', aoVoltar); clearInterval(id) }
  }, [])

  return (
    <section className="coluna cupom">
      <TituloDaTela>Lançamento fiscal</TituloDaTela>
      <p className="sub">Modo: eu disparo — você confere e manda lançar (o automático vem depois).</p>

      {listaParadaDesde(ultimaLeitura) && (
        <div className="erro" role="alert" data-testid="lista-parada">
          Lista parada: a última leitura do SisChef foi em {formatarDataHora(ultimaLeitura!)}. Pode aparecer nota que já foi lançada — confira no SisChef antes de lançar.
        </div>
      )}

      <div className="grupo">Notas a lançar</div>
      {falha && (
        <p className="erro" role="alert">
          Não consegui carregar as notas.{' '}
          {/* A5 (13/11/2026): antes o aviso não tinha saída; o botão refaz a carga (travado enquanto ela roda) */}
          <button type="button" className="link" disabled={carregando} onClick={() => { void carregar() }}>Tentar de novo</button>
        </p>
      )}
      {!falha && (aLancar.length === 0
        ? <p className="sub">{carregando ? 'Carregando…' : 'Nenhuma nota pendente da Receita agora.'}</p>
        : (
          <>
            <ul className="recentes">
              {aLancar.map((n) => <NotaALancar key={n.chave} nota={n} nomeExibido={nomeDe(n)} padroes={padroes} seguidas={seguidas} recarregar={() => carregar(true)} aplicarDecisao={aplicarDecisao} aplicarTroca={aplicarTroca}
                outraLancando={quemEstaLancando(aLancar, n.chave, nomeDe)}
                emEnvio={emEnvio} iniciarEnvio={iniciarEnvio} fimEnvio={fimEnvio} catalogo={catalogo} catalogoFalhou={catalogoFalhou} tentarCatalogo={tentarCatalogo}
                recarregarCatalogo={recarregarCatalogo} memoria={memoria} esquecerEmbalagem={esquecerEmbalagem} recarregarMemoria={recarregarMemoria} />)}
            </ul>
            <p className="sub">Confira, escolha como pagar e toque em “Lançar”: o robô faz o resto no SisChef.</p>
          </>
        ))}

      {!falha && descartadas.length > 0 && (
        <details className="conferir descartadas" data-testid="descartadas">
          <summary>
            Notas excluídas ({descartadas.length})
            {descartadas.some(descartadaVoltouComItens) && <b data-testid="descartadas-aviso"> · uma delas agora veio com itens</b>}
          </summary>
          <p className="sub">Estas notas saíram de “Notas a lançar” e o robô não as lança. Nada foi mudado no SisChef nem na Receita.</p>
          <ul className="conferir-itens">
            {descartadas.map((n) => (
              <li key={n.chave} data-testid="nota-descartada">
                <span><b>{nomeDe(n)}</b> · NF {n.numero} · {ddmm(n.emissao)}{n.valor_nf != null && <> · <b className="valor valor-linha">{formatarReais(n.valor_nf)}</b></>}</span>
                {n.descartada_motivo && <span className="sub">Motivo: {n.descartada_motivo}</span>}
                {descartadaVoltouComItens(n) && (
                  <span className="ok" data-testid="descartada-com-itens">
                    Esta nota agora veio com {n.itens.length} {n.itens.length === 1 ? 'item' : 'itens'} (o arquivo completo da nota chegou). Volte para a fila para conferir e lançar.
                  </span>
                )}
                <button type="button" className="link" disabled={voltando !== null} onClick={() => void voltar(n.chave)}>
                  {voltando === n.chave ? 'Voltando…' : 'Voltar para a fila'}
                </button>
              </li>
            ))}
          </ul>
          {erroDescartadas && <p className="erro" role="alert">{erroDescartadas}</p>}
        </details>
      )}

      <div className="grupo">Últimos lançamentos</div>
      {!falha && (lancadas.length === 0
        ? <p className="sub">{carregando ? '' : 'Nenhuma nota lançada ainda.'}</p>
        : (
          <ul className="recentes">
            {lancadas.map((n) => {
              const aberto = expandido === n.chave
              return (
                <li key={n.chave} data-testid="nota-lancada">
                  <button type="button" className="recente-linha" aria-expanded={aberto}
                    onClick={() => setExpandido(aberto ? null : n.chave)}>
                    <span><b>lançada ✓</b> · {nomeDe(n)} · NF {n.numero}{n.valor_nf != null && <> · <b className="valor valor-linha">{formatarReais(n.valor_nf)}</b></>}</span>
                    <span className="seta" aria-hidden="true"><Icone nome="dir" tamanho={18} className={aberto ? 'aberto' : undefined} /></span>
                  </button>
                  {aberto && <DetalheLancamento rotulo="NF no SisChef" pedido={n.nf_sischef} quando={n.lancada_em ? formatarDataHora(n.lancada_em) : null} rotuloQtd={false} itens={n.itens.map((it) => linhaDoItem(it, catalogo))}
                    fornecedor={`${n.emitente}${cnpjDe(n) ? ` · CNPJ ${formatarCnpj(cnpjDe(n))}` : ''}`} />}
                </li>
              )
            })}
          </ul>
        ))}
    </section>
  )
}
