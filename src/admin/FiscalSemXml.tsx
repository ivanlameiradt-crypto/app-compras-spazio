// Aba "Fiscal sem XML" (pedido do Ivan, 28/11/2026; envio real em 29/11/2026): lançar nota que não chega por arquivo XML (papel, foto, PDF, nota de outra empresa) no SisChef
// da I. J. Lameira Silva, com estoque e financeiro. Botão SEPARADO do "Fiscal" (nota da SEFAZ) e do "Cupom", com as mesmas funções: (1) como foi pago (boleto, PIX, dinheiro,
// tesouraria ou sem financeiro), (2) fornecedor (busca/CNPJ e cadastro, como na compra avulsa), (3) itens com produto da lista do app (quantidade NA UNIDADE DO BANCO), (4) financeiro:
// no boleto, quantos boletos e o leitor de código de barras de cada um. O envio usa a MESMA função da compra avulsa (enviar-compra-avulsa), que já aceita boleto com parcelas.
// OR-28 (30/12/2026): "Bater a foto" LÊ a foto/PDF por IA (Edge Function ler-nota-foto) e PREENCHE fornecedor, número, data e itens. Nada é lançado sozinho: o Ivan confere na tela e o envio é o de sempre.
// O que a IA não leu fica VAZIO e em amarelo, com o aviso campo a campo; foto ruim pede outra foto; limite diário estourado ou IA parada = mensagem simples e cai no modo digitar.
// OR-29 (31/12/2026): depois da leitura, o app SUGERE o produto de cada item (lembrado de compras anteriores ou parecido com o nome), o fornecedor pelo CNPJ e a forma de pagamento
// da última nota do fornecedor. Só preenche quando é confiável; tudo vem marcado como "sugestão automática" e o Ivan confere. O envio continua só pelo botão de sempre.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import * as api from '../lib/api'
import { formatarReais } from '../lib/regras'
import type { FormaCupom, PagamentoCupom, ProdutoCatalogo } from '../lib/tipos'
import TituloDaTela from '../components/TituloDaTela'
import { Icone } from '../components/Icones'
import { useNaoEnviado } from '../lib/naoEnviado'
import { nomeDoConhecido, type FornecedorConhecido } from './fornecedorBusca'
import { ConversaoDaFoto } from './ConversaoDaFoto'
import { aplicarFator, modoDaEntrada, situacaoDaEntrada, somaDaNotaLida, type ConfirmacaoEntrada } from './notaFotoConversao'
import { formaSugerida, sugerirProdutoDoItem, TEXTO_ORIGEM, type SugestaoDoItem } from './notaFotoAssociar'
import { dicaDoItem, preencherDaLeitura, type CampoNotaLido, type ItemPreenchido, type RespostaLeituraNota } from './notaFotoRegras'
import { faltaNaLinha, lerPreco, lerQuantidade, problemaDaCompra, totalGeral } from './compraAvulsaRegras'
import { REPETIDA_PREFIXO, ehErroRepetida } from './cupomRegras'
import { EscolhaContaPix, EtapaFornecedor, EtapaItens, linhaVazia, montarPagamento, novoId, type DicaDoItem, type Linha } from './EtapasCompra'
import LerBoletoPorFoto from './LerBoletoPorFoto'
import type { BoletoLido } from './boletoRegras'
import { formatarValorBr, parseValorBr, validarParcelasDigitadas, type LinhaParcela, type ResultadoParcelas } from './notaSefazRegras'

type Modo = 'foto' | 'digitar'
type FormaFiscal = 'boleto' | FormaCupom
const FORMAS_FISCAL: readonly { forma: FormaFiscal; rotulo: string }[] = [
  { forma: 'boleto', rotulo: 'Boleto' }, { forma: 'pix', rotulo: 'PIX' }, { forma: 'dinheiro', rotulo: 'Dinheiro' },
  { forma: 'tesouraria', rotulo: 'Tesouraria' }, { forma: 'sem_cartao', rotulo: 'Sem financeiro' },
]
const dataBr = (iso: string): string => { const p = iso.split('-'); return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : '—' }
const hojeIso = (): string => { const h = new Date(); return `${h.getFullYear()}-${String(h.getMonth() + 1).padStart(2, '0')}-${String(h.getDate()).padStart(2, '0')}` }
const mensagem = (e: unknown): string => (e instanceof Error && e.message ? e.message : 'Não consegui enviar agora. Tente de novo.')
const linhaParcelaVazia = (): LinhaParcela => ({ vencimento: '', valor: '' })

/** Os boletos da nota: pergunta quantos são (1 a 6), abre o leitor do próximo sozinho, deixa vencimento e valor editáveis e confere a soma com o total dos itens. */
function EditorBoletos({ total, linhas, resultado, desabilitado, aoMudar }: {
  total: number; linhas: LinhaParcela[]; resultado: ResultadoParcelas; desabilitado: boolean; aoMudar: (l: LinhaParcela[]) => void
}) {
  const [perguntado, setPerguntado] = useState(false)
  const [vez, setVez] = useState<number | null>(null)
  const emBranco = (l: LinhaParcela): boolean => l.vencimento.trim() === '' && l.valor.trim() === ''
  const perguntando = !perguntado && linhas.every(emBranco)
  const escolherQuantos = (n: number) => { aoMudar(Array.from({ length: n }, linhaParcelaVazia)); setPerguntado(true); setVez(0) }
  const mudar = (i: number, campo: keyof LinhaParcela, v: string) => aoMudar(linhas.map((l, j) => (j === i ? { ...l, [campo]: v } : l)))
  const receberBoleto = (b: BoletoLido, i: number): { ok: boolean; texto: string } => {
    if (b.valor == null) return { ok: false, texto: 'Este boleto não traz o valor.' }
    const venc = b.vencimento ?? ''
    if (venc !== '' && linhas.some((l, j) => j !== i && l.vencimento === venc && parseValorBr(l.valor) === b.valor)) return { ok: false, texto: 'Esse boleto já está na lista de parcelas.' }
    aoMudar(linhas.map((l, j) => (j === i ? { vencimento: venc, valor: formatarValorBr(b.valor as number) } : l)))
    if (vez === i) setVez(i + 1 < linhas.length ? i + 1 : null)   // o leitor do próximo boleto abre sozinho (ou termina)
    const base = venc === '' ? `Boleto lido: ${formatarReais(b.valor)}. Ele não traz data de vencimento: informe a data na parcela.` : `Boleto lido: vence ${dataBr(venc)} · ${formatarReais(b.valor)}. Confira nas parcelas abaixo.`
    return { ok: true, texto: venc !== '' && venc < hojeIso() ? `${base} Atenção: esse vencimento já passou.` : base }
  }
  const emUso = linhas.map((_, i) => i).filter((i) => !emBranco(linhas[i]))
  const ultima = emUso.length > 0 ? emUso[emUso.length - 1] : linhas.length - 1
  const completar = () => {
    if (resultado.falta == null || resultado.falta <= 0 || ultima < 0) return
    const atual = parseValorBr(linhas[ultima].valor) ?? 0
    aoMudar(linhas.map((l, j) => (j === ultima ? { ...l, valor: formatarValorBr(Math.round((atual + (resultado.falta as number)) * 100) / 100) } : l)))
  }
  return (
    <div className="editor-parcelas" data-testid="editor-boletos">
      {perguntando && (
        <div className="quantos-boletos" data-testid="quantos-boletos">
          <p><b>Quantos boletos tem esta nota?</b></p>
          <div className="acoes">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <button key={n} type="button" className="botao" disabled={desabilitado} onClick={() => escolherQuantos(n)} data-testid={`quantos-${n}`}>{n}</button>
            ))}
          </div>
          <button type="button" className="link" disabled={desabilitado} onClick={() => { aoMudar([linhaParcelaVazia()]); setPerguntado(true) }} data-testid="quantos-digitar">Prefiro digitar as parcelas</button>
        </div>
      )}
      {!perguntando && (
        <div data-testid="editor-linhas">
          {linhas.map((l, i) => (
            <div key={i} className="linha-parcela" data-testid="linha-parcela">
              <div className="boleto-titulo"><b>Boleto {i + 1} de {linhas.length}</b></div>
              <label>Vencimento da parcela {i + 1}
                <input type="date" value={l.vencimento} disabled={desabilitado} onChange={(e) => mudar(i, 'vencimento', e.target.value)} />
              </label>
              <label>Valor da parcela {i + 1}
                <input type="text" inputMode="decimal" placeholder="0,00" value={l.valor} disabled={desabilitado} onChange={(e) => mudar(i, 'valor', e.target.value)} />
              </label>
              <LerBoletoPorFoto desabilitado={desabilitado} onBoleto={(b) => receberBoleto(b, i)} abrirAgora={vez === i} rotulo={emBranco(l) ? 'Ler código de barras' : 'Ler outro boleto'} />
              {linhas.length > 1 && <button type="button" className="link" disabled={desabilitado} onClick={() => aoMudar(linhas.filter((_, j) => j !== i))}>Remover parcela {i + 1}</button>}
            </div>
          ))}
          <div className="acoes">
            <button type="button" className="botao secundario" disabled={desabilitado || linhas.length >= 6} onClick={() => aoMudar([...linhas, linhaParcelaVazia()])}>Existe mais um boleto</button>
            {resultado.falta != null && resultado.falta > 0 && (
              <button type="button" className="botao secundario" disabled={desabilitado} onClick={completar} data-testid="preencher-ultima">Preencher o que falta na última</button>
            )}
          </div>
        </div>
      )}
      <p className={resultado.ok ? 'ok' : resultado.motivo ? 'erro' : 'sub'} data-testid="resumo-parcelas">
        Soma dos boletos {formatarReais(resultado.soma)} · total dos itens {formatarReais(total)}
        {resultado.ok ? ' · bate' : resultado.motivo ? ` · ${resultado.motivo}` : ''}
      </p>
    </div>
  )
}

export default function FiscalSemXml() {
  const [modo, setModo] = useState<Modo>('foto')
  const [foto, setFoto] = useState<string | null>(null)
  const arquivoRef = useRef<HTMLInputElement>(null)
  const aplicado = useRef<{ numero: string; data: string; fornecedor: FornecedorConhecido | null; linhas: Linha[] } | null>(null)
  const [lendo, setLendo] = useState(false)
  const [leitura, setLeitura] = useState<{ avisos: string[]; fotoRuim: boolean; peloNome: boolean; peloCnpj: boolean } | null>(null)
  const [sugestoes, setSugestoes] = useState<Record<number, SugestaoDoItem>>({})
  const [aceitos, setAceitos] = useState<Set<number>>(new Set())
  const [conv, setConv] = useState<Record<number, ConfirmacaoEntrada>>({})
  const [formaAuto, setFormaAuto] = useState<FormaFiscal | null>(null)
  const catalogoRef = useRef<ProdutoCatalogo[] | null>(null)
  const leituraNo = useRef(0)
  const formaRef = useRef<FormaFiscal | null>(null)
  const [erroLeitura, setErroLeitura] = useState('')
  const [incertos, setIncertos] = useState<Set<CampoNotaLido>>(new Set())
  const [lidos, setLidos] = useState<Record<number, ItemPreenchido>>({})
  const [forma, setForma] = useState<FormaFiscal | null>(null)
  const [contaPix, setContaPix] = useState<string | null>(null)
  const [parcelas, setParcelas] = useState<LinhaParcela[]>([linhaParcelaVazia()])
  const [numero, setNumero] = useState('')
  const [data, setData] = useState('')
  const [catalogo, setCatalogo] = useState<ProdutoCatalogo[] | null>(null)
  const [catalogoFalhou, setCatalogoFalhou] = useState(false)
  const [conhecidos, setConhecidos] = useState<FornecedorConhecido[] | null>(null)
  const [buscaForn, setBuscaForn] = useState('')
  const [fornecedor, setFornecedor] = useState<FornecedorConhecido | null>(null)
  const [cadastrando, setCadastrando] = useState(false)
  const [linhas, setLinhas] = useState<Linha[]>([linhaVazia(1)])
  const [proxima, setProxima] = useState(2)
  const [envioId, setEnvioId] = useState(novoId)
  const [confirmando, setConfirmando] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState('')
  const [repetida, setRepetida] = useState<string | null>(null)
  const [resultado, setResultado] = useState<{ classe: 'ok' | 'amarelo'; texto: string } | null>(null)

  const carregarCatalogo = useCallback(() => {
    setCatalogoFalhou(false)
    api.catalogoProdutos().then((c) => setCatalogo(c)).catch(() => setCatalogoFalhou(true))
  }, [])
  useEffect(() => {
    let vivo = true
    carregarCatalogo()
    api.fornecedoresConhecidos().then((f) => { if (vivo) setConhecidos(f) }).catch(() => { if (vivo) setConhecidos([]) })
    return () => { vivo = false }
  }, [carregarCatalogo])
  useEffect(() => { setRepetida(null) }, [linhas, forma, contaPix, fornecedor, parcelas])
  catalogoRef.current = catalogo; formaRef.current = forma

  const algoDigitado = forma !== null || cadastrando || fornecedor !== null || numero.trim() !== '' || data !== '' ||
    parcelas.some((p) => p.vencimento !== '' || p.valor.trim() !== '') || linhas.some((l) => l.produtoId !== null || l.busca.trim() !== '' || l.quantidade.trim() !== '' || l.preco.trim() !== '')
  useNaoEnviado('fiscal-sem-xml', algoDigitado)

  const produtoDe = (id: number | null) => (id === null ? null : catalogo?.find((p) => p.produto_id === id) ?? null)
  // OR-29: item lido da foto só entra na soma depois que o Ivan confirma o que entra no estoque (produto certo + quantidade convertida + preço)
  const situacaoDe = (l: Linha) => situacaoDaEntrada(lidos[l.chave]?.lido, produtoDe(l.produtoId), conv[l.chave], l.produtoId)
  const pendentes = linhas.filter((l) => situacaoDe(l) === 'pendente')
  // item que o app escolheu sozinho e o Ivan ainda não aceitou (nem confirmou a conversão): não conta como confirmado
  const sugeridoSemAceite = (l: Linha): boolean => {
    const sg = sugestoes[l.chave]
    return !!sg && sg.origem !== null && sg.produtoId !== null && sg.produtoId === l.produtoId && !aceitos.has(l.chave) && situacaoDe(l) !== 'confirmada'
  }
  const confirmadas = linhas.filter((l) => { const s = situacaoDe(l); return (s === 'mesma' || s === 'confirmada' || s === 'nao_se_aplica') && faltaNaLinha(l) === '' && !sugeridoSemAceite(l) })
  const semAceite = linhas.filter(sugeridoSemAceite)
  const tudoConfirmado = linhas.length > 0 && confirmadas.length === linhas.length
  // quantidade e preço de item com a conversão ainda por confirmar valem em branco (ainda estão nos números da nota)
  const efetivas = linhas.map((l) => (situacaoDe(l) === 'pendente' && lidos[l.chave] && modoDaEntrada(lidos[l.chave].lido, produtoDe(l.produtoId) as ProdutoCatalogo) === 'fator' ? { ...l, quantidade: '', preco: '' } : l))
  const problema = pendentes.length > 0 ? `Item ${linhas.indexOf(pendentes[0]) + 1}: confirme quanto entra no estoque.`
    : semAceite.length > 0 ? `Item ${linhas.indexOf(semAceite[0]) + 1}: confira o produto que o app escolheu e toque em “Está certo”.` : problemaDaCompra(linhas)
  const total = totalGeral(efetivas)
  const somaConfirmada = totalGeral(confirmadas)
  const somaLida = somaDaNotaLida(Object.values(lidos).map((x) => x.lido))
  const boletos = useMemo(() => validarParcelasDigitadas(parcelas, total > 0 ? total : null, data), [parcelas, total, data])
  const documento = numero.trim().slice(0, 30)
  const boletoOk = boletos.ok && total > 0
  // Monta o pagamento: boleto = parcelas conferidas (soma = total dos itens); as outras formas como na compra avulsa; null = ainda incompleto
  const pagamento: PagamentoCupom | null = forma === null ? null
    : forma === 'boleto' ? (boletoOk ? { forma: 'boleto', parcelas: boletos.parcelas, ...(documento ? { documento } : {}) } : null)
      : montarPagamento(forma, contaPix)
  const pronta = pagamento !== null && fornecedor !== null && problema === '' && documento !== '' && data !== ''
  const rotuloForma = forma === 'boleto' ? `boleto em ${parcelas.length} ${parcelas.length === 1 ? 'parcela' : 'parcelas'}` : forma === 'pix' ? 'PIX' : forma === 'dinheiro' ? 'dinheiro à vista' : forma === 'tesouraria' ? 'tesouraria à vista' : 'sem financeiro (só estoque)'
  const falta = forma === null ? 'Escolha como foi pago.' : forma === 'pix' && !contaPix ? 'Escolha o banco e a empresa do PIX.'
    : forma === 'boleto' && !boletoOk ? (total > 0 ? `Boletos: ${boletos.motivo || 'confira as parcelas'}.` : 'Boletos: preencha os itens primeiro (a soma tem de bater com o total).') : ''

  // ---- leitura da foto (OR-28): lê por IA e pré-preenche; o Ivan confere
  const aplicarLeitura = (r: RespostaLeituraNota) => {
    const p = preencherDaLeitura(r.leitura, conhecidos ?? [])
    setFornecedor(p.fornecedor); setBuscaForn(p.buscaFornecedor); setCadastrando(false)
    setNumero(p.numero); setData(p.data); setIncertos(p.incertos)
    const novas: Linha[] = p.itens.map((it, i) => ({ chave: i + 1, produtoId: null, busca: it.busca, quantidade: it.quantidade, preco: it.preco, unidade: null }))
    setLinhas(novas.length > 0 ? novas : [linhaVazia(1)]); setProxima(Math.max(novas.length, 1) + 1)
    setLidos(Object.fromEntries(p.itens.map((it, i) => [i + 1, it]))); setConv({}); setAceitos(new Set())
    setLeitura({ avisos: r.avisos, fotoRuim: r.foto_ruim, peloNome: p.fornecedorPeloNome, peloCnpj: p.fornecedor !== null && !p.fornecedorPeloNome })
    setSugestoes({})
    aplicado.current = { numero: p.numero, data: p.data, fornecedor: p.fornecedor, linhas: novas }
    setConfirmando(false); setResultado(null); setRepetida(null)
  }
  /** Uma leitura nova começa limpando o que a ANTERIOR preencheu e o usuário não mexeu; o que ele digitou ou escolheu à mão fica. */
  function limparLeituraAnterior() {
    const a = aplicado.current
    leituraNo.current += 1   // uma leitura nova invalida a associação que ainda estava a caminho
    setLeitura(null); setIncertos(new Set()); setLidos({}); setConv({}); setAceitos(new Set()); setErroLeitura(''); setSugestoes({})
    if (formaAuto !== null) { setForma((f) => (f === formaAuto ? null : f)); setFormaAuto(null) }
    if (!a) return
    setNumero((v) => (v === a.numero ? '' : v)); setData((v) => (v === a.data ? '' : v))
    setFornecedor((f) => (f === a.fornecedor ? null : f)); setBuscaForn('')
    setLinhas((ls) => {
      const sobra = ls.filter((l) => !a.linhas.some((x) => x.chave === l.chave && x.produtoId === l.produtoId && x.busca === l.busca && x.quantidade === l.quantidade && x.preco === l.preco))
      return sobra.length > 0 ? sobra : [linhaVazia(1)]
    })
    aplicado.current = null
  }
  async function lerFoto(arquivo: File) {
    limparLeituraAnterior(); setFoto(arquivo.name); setLendo(true)
    try {
      const r = await api.lerNotaPorFoto(arquivo)
      aplicarLeitura(r)
      void associarSugestoes(r, leituraNo.current)
    } catch (e) {
      const t = mensagem(e); setErroLeitura(/digit/i.test(t) ? t : `${t} Você pode digitar a nota.`); setModo('digitar')   // limite do dia, IA parada, PDF grande: cai no modo digitar
    } finally {
      setLendo(false)
    }
  }
  /** Depois de preencher: sugere produto por item e a forma de pagamento. Só leitura; qualquer falha deixa tudo como está (o Ivan escolhe). */
  async function associarSugestoes(r: RespostaLeituraNota, numeroDaLeitura: number) {
    const pre = preencherDaLeitura(r.leitura, conhecidos ?? [])
    // fornecedor achado só pelo NOME não é seguro para usar o que se lembra dele (produtos e forma de pagamento): nesse caso só o "parecido" vale
    const f = pre.fornecedorPeloNome ? null : pre.fornecedor
    const ativo = () => leituraNo.current === numeroDaLeitura
    let cat: ProdutoCatalogo[] = catalogoRef.current ?? []
    if (cat.length === 0) { try { cat = (await api.catalogoProdutos()) ?? [] } catch { cat = [] } }
    let lembrados: Awaited<ReturnType<typeof api.produtoLembradoDoFornecedor>> = []
    let padroes: Record<string, string> = {}
    if (f) {
      try { lembrados = (await api.produtoLembradoDoFornecedor(f.cnpj)) ?? [] } catch { lembrados = [] }
      try { padroes = (await api.formasPadraoPorFornecedor()) ?? {} } catch { padroes = {} }
    }
    if (!ativo()) return
    const novas: typeof sugestoes = {}
    r.leitura.itens.forEach((it, i) => { novas[i + 1] = sugerirProdutoDoItem(it, cat, lembrados) })
    setSugestoes(novas)
    setLinhas((ls) => ls.map((l) => {
      const s = novas[l.chave]
      // só mexe na linha que o Ivan ainda não tocou: sem produto e com a busca ainda igual ao nome lido (se ele digitou algo, fica o que ele digitou)
      const original = r.leitura.itens[l.chave - 1]?.descricao ?? ''
      return s && s.produtoId !== null && l.produtoId === null && l.busca === original ? { ...l, produtoId: s.produtoId, busca: '', unidade: s.unidade } : l
    }))
    const sugerida = f ? formaSugerida(f.cnpj, padroes) : null
    if (sugerida && formaRef.current === null) { setForma(sugerida); setFormaAuto(sugerida) }
  }
  const tirarIncerto = (c: CampoNotaLido) => setIncertos((s) => { if (!s.has(c)) return s; const n = new Set(s); n.delete(c); return n })
  const itensSugeridos = semAceite.length
  const dicas: Record<number, DicaDoItem> = {}
  for (const l of linhas) {
    const lido = lidos[l.chave]
    if (!lido) continue
    const d = dicaDoItem(lido.lido, produtoDe(l.produtoId)?.unidade ?? null)
    const faltam = lido.incertos.filter((c) => (c === 'quantidade' ? l.quantidade.trim() === '' : c === 'valor_unitario' ? l.preco.trim() === '' : c === 'descricao' ? l.busca.trim() === '' && l.produtoId === null : false))
      .map((c) => (c === 'quantidade' ? 'a quantidade' : c === 'valor_unitario' ? 'o valor unitário' : 'o nome'))
    const sg = sugestoes[l.chave]
    dicas[l.chave] = { texto: d.texto, alerta: situacaoDe(l) === 'confirmada' ? '' : d.alerta, faltam,
      // a marca "sugestão automática" só vale enquanto o produto na linha é o que o app escolheu; se o Ivan trocar, some
      ...(sugeridoSemAceite(l) && sg?.origem ? { sugestao: TEXTO_ORIGEM[sg.origem], ...(situacaoDe(l) !== 'pendente' ? { aoAceitar: () => { setConfirmando(false); setAceitos((a) => new Set(a).add(l.chave)) } } : {}) } : {}),
      ...(sg && sg.produtoId === null && sg.candidato ? { candidato: sg.candidato, candidatoId: sg.candidatoId, candidatoUnidade: sg.candidatoUnidade } : {}) }
  }

  const veioDeSugestao = (l: Linha): boolean => { const sg = sugestoes[l.chave]; return !!sg && sg.origem !== null && sg.produtoId !== null && sg.produtoId === l.produtoId }
  const mudar = (chave: number, parte: Partial<Linha>) => { setConfirmando(false); setResultado(null); setLinhas((ls) => ls.map((l) => (l.chave === chave ? { ...l, ...parte } : l))) }
  /** Trocar o produto de um item lido da foto volta a quantidade e o preço ao que a NOTA diz: a conversão do produto anterior não vale mais. */
  const mudarItem = (chave: number, parte: Partial<Linha>) => {
    const lido = lidos[chave]
    if (parte.produtoId !== undefined) {   // outro produto = outra conversa: a confirmação e o aceite do produto anterior não valem
      setConv((c) => { const n = { ...c }; delete n[chave]; return n })
      setAceitos((a) => { const n = new Set(a); n.delete(chave); return n })
    }
    mudar(chave, parte.produtoId !== undefined && lido ? { ...parte, quantidade: lido.quantidade, preco: lido.preco } : parte)
  }
  const extra = (l: Linha) => {
    const lido = lidos[l.chave]?.lido, produto = produtoDe(l.produtoId)
    if (!lido || !produto) return null
    const sit = situacaoDe(l)
    return {
      esconderValores: sit === 'pendente' && modoDaEntrada(lido, produto) === 'fator',
      conteudo: (
        <ConversaoDaFoto lido={lido} produto={produto} situacao={sit} confirmacao={conv[l.chave]} quantidadeNaLinha={l.quantidade} precoNaLinha={l.preco} desabilitado={enviando}
          aoMudar={() => { setConfirmando(false); setConv((c) => { const n = { ...c }; delete n[l.chave]; return n }) }}
          aoConfirmar={(fator) => {
            if (fator !== null) { const ap = aplicarFator(lido, fator); if (!ap) return; mudar(l.chave, { quantidade: ap.quantidade, preco: ap.preco }) }
            setConv((c) => ({ ...c, [l.chave]: { produtoId: l.produtoId as number, fator } }))
          }} />
      ),
    }
  }
  const adicionar = () => { setConfirmando(false); setLinhas((ls) => [...ls, linhaVazia(proxima)]); setProxima((n) => n + 1) }
  const remover = (chave: number) => { setConfirmando(false); setLinhas((ls) => (ls.length > 1 ? ls.filter((l) => l.chave !== chave) : [linhaVazia(chave)])) }

  async function enviar(outraCompra = false) {
    if (!pronta || !pagamento || !fornecedor) return
    setEnviando(true); setErro('')
    try {
      const r = await api.enviarCompraAvulsa({
        envio_id: envioId,
        fornecedor: { cnpj: fornecedor.cnpj, nome: fornecedor.razao || nomeDoConhecido(fornecedor) },
        pagamento,
        itens: linhas.map((l) => ({ produto_id: l.produtoId as number, quantidade: lerQuantidade(l.quantidade, l.unidade) as number, preco: lerPreco(l.preco) as number, descricao: produtoDe(l.produtoId)?.nome })),
        ...(outraCompra ? { outra_compra: true } : {}),
      })
      setResultado({
        classe: r.disparo_ok === false ? 'amarelo' : 'ok',
        texto: r.duplicado ? 'Essa nota já tinha sido enviada: nada foi duplicado.' : r.disparo_ok === false ? r.resumo : 'Nota enviada. O robô lança no SisChef em 2 ou 3 minutos.',
      })
      // pronta para a próxima nota: tudo limpo, identificador novo
      setLinhas([linhaVazia(1)]); setProxima(2); setFornecedor(null); setBuscaForn(''); setConfirmando(false); setEnvioId(novoId()); setRepetida(null)
      setForma(null); setContaPix(null); setParcelas([linhaParcelaVazia()]); setNumero(''); setData(''); setFoto(null)
      setLeitura(null); setErroLeitura(''); setIncertos(new Set()); setLidos({}); setConv({}); setAceitos(new Set()); setSugestoes({}); setFormaAuto(null); leituraNo.current += 1
    } catch (e) {
      if (ehErroRepetida(e)) { setRepetida(e.message.slice(REPETIDA_PREFIXO.length).trim()); setConfirmando(false) }
      else setErro(mensagem(e))
    } finally {
      setEnviando(false)
    }
  }

  const n = (base: number) => (modo === 'foto' ? base + 1 : base)
  return (
    <section className="coluna cupom fiscal-sem-xml" data-testid="fiscal-sem-xml">
      <TituloDaTela>Fiscal sem XML</TituloDaTela>
      <p className="sub">Nota que não chegou por arquivo XML: papel, foto, PDF ou de outra empresa (ex.: SP Delivery). Entra no estoque e no financeiro da <b>I. J. Lameira Silva</b> no SisChef, com as mesmas funções do Fiscal e do Cupom.</p>

      <div className="chips" role="tablist" aria-label="Como informar a nota">
        <button type="button" role="tab" className={`chip${modo === 'foto' ? ' ativo' : ''}`} aria-selected={modo === 'foto'} onClick={() => { setModo('foto'); setErroLeitura('') }} data-testid="modo-foto">Foto da nota</button>
        <button type="button" role="tab" className={`chip${modo === 'digitar' ? ' ativo' : ''}`} aria-selected={modo === 'digitar'} onClick={() => setModo('digitar')} data-testid="modo-digitar">Digitar</button>
      </div>

      {(itensSugeridos > 0 || formaAuto !== null) && (
        <p className="faixa-sugestoes" role="status" data-testid="faixa-sugestoes"><Icone nome="alerta" tamanho={22} />
          <span>{itensSugeridos > 0 ? `${itensSugeridos === 1 ? '1 item foi sugerido sozinho' : `${itensSugeridos} itens foram sugeridos sozinhos`}. Confira cada um antes de lançar.` : ''}{itensSugeridos > 0 && formaAuto !== null ? ' ' : ''}{formaAuto !== null ? 'A forma de pagamento também veio sugerida: confira.' : ''}</span></p>
      )}
      {erroLeitura && <p className="amarelo" role="alert" data-testid="leitura-erro">{erroLeitura}</p>}
      {modo === 'foto' && (
        <div className="etapa" data-testid="painel-foto">
          <div className="grupo">1 · Foto ou PDF da nota</div>
          <label className="botao-arquivo" data-testid="sem-xml-botao-arquivo"><Icone nome="foto" tamanho={22} /> Tirar foto ou escolher arquivo
            <input ref={arquivoRef} type="file" accept="image/*,application/pdf" capture="environment" data-testid="sem-xml-arquivo" disabled={lendo}
              onChange={(e) => { const a = e.target.files?.[0]; e.target.value = ''; if (a) void lerFoto(a) }} />
          </label>
          {lendo && <p className="lendo-nota" role="status" data-testid="sem-xml-lendo"><span className="lendo-nota-giro" aria-hidden="true" />Lendo a nota…</p>}
          {!lendo && foto && leitura && !leitura.fotoRuim && <p className="ok" role="status" data-testid="sem-xml-foto-recebida">Nota lida ({foto}). Confira tudo abaixo antes de lançar: nada foi lançado.</p>}
          {!lendo && leitura && leitura.fotoRuim && (
            <div className="amarelo" role="alert" data-testid="sem-xml-foto-ruim">
              <p><b>A foto não ficou boa.</b> Bata outra foto para ler melhor, ou confira e digite o que faltou.</p>
              <div className="acoes">
                <button type="button" className="botao" onClick={() => arquivoRef.current?.click()} data-testid="sem-xml-bater-outra">Bater outra foto</button>
                <button type="button" className="botao secundario" onClick={() => setModo('digitar')} data-testid="sem-xml-digitar-nota">Digitar a nota</button>
              </div>
            </div>
          )}
          {!lendo && leitura && leitura.avisos.length > 0 && (
            <ul className="avisos-leitura" data-testid="sem-xml-avisos">
              {leitura.avisos.map((a, i) => <li key={i} className="amarelo">{a}</li>)}
            </ul>
          )}
        </div>
      )}

      <div className="etapa">
        <div className="grupo">{n(1)} · Como foi pago</div>
        <div className="chips" role="group" aria-label="Forma de pagamento">
          {FORMAS_FISCAL.map((f) => (
            <button key={f.forma} type="button" className={`chip${forma === f.forma ? ' ativo' : ''}`} aria-pressed={forma === f.forma} disabled={enviando}
              onClick={() => { setForma(f.forma); setFormaAuto(null); setContaPix(null); setConfirmando(false) }}>{f.rotulo}{forma === f.forma && formaAuto === f.forma && <span className="etiqueta-sugerido" data-testid="sem-xml-forma-sugerida">sugerido</span>}</button>
          ))}
        </div>
        {forma === 'pix' && <EscolhaContaPix contaPix={contaPix} desabilitado={enviando} aoEscolher={(c) => { setContaPix(c); setConfirmando(false) }} />}
        {forma === 'sem_cartao' && <p className="sub" data-testid="aviso-sem-financeiro">Só dá entrada no estoque: nada vai para o financeiro do SisChef.</p>}
        {(forma === 'dinheiro' || forma === 'tesouraria' || forma === 'pix') && <p className="sub" data-testid="aviso-com-financeiro">Entra no estoque e no financeiro, pago à vista hoje.</p>}
        {forma === 'boleto' && <p className="sub">Boleto: entra no estoque e no financeiro a pagar, com as parcelas que você informar abaixo.</p>}
      </div>

      <div className="etapa">
        <div className="grupo">{n(2)} · Fornecedor e nota</div>
        <EtapaFornecedor fornecedor={fornecedor} buscaForn={buscaForn} conhecidos={conhecidos} cadastrando={cadastrando} envioId={envioId} enviando={enviando}
          aoBuscar={setBuscaForn} aoEscolher={(f) => { setFornecedor(f); setBuscaForn(''); setCadastrando(false); setConfirmando(false); setLeitura((l) => (l ? { ...l, peloNome: false, peloCnpj: false } : l)) }}
          aoTrocar={() => { setFornecedor(null); setBuscaForn(''); setConfirmando(false); setLeitura((l) => (l ? { ...l, peloNome: false, peloCnpj: false } : l)) }} aoCadastrar={() => setCadastrando(true)} aoVoltarDoCadastro={() => setCadastrando(false)} />
        {fornecedor && leitura?.peloNome && <p className="amarelo" data-testid="sem-xml-conferir-fornecedor">Escolhi este fornecedor pelo nome que está na nota. Confira se é ele mesmo.</p>}
        {fornecedor === null && incertos.has('fornecedor') && <p className="amarelo" data-testid="sem-xml-fornecedor-incerto">Não consegui ler o fornecedor: escolha abaixo.</p>}
        <div className="dois-campos">
          <label className={incertos.has('numero') ? 'campo-incerto' : undefined} data-incerto={incertos.has('numero') ? 'sim' : undefined}>Número da nota<input type="text" inputMode="numeric" value={numero} autoComplete="off" onChange={(e) => { setNumero(e.target.value); tirarIncerto('numero'); setConfirmando(false) }} data-testid="sem-xml-numero" /></label>
          <label className={incertos.has('data') ? 'campo-incerto' : undefined} data-incerto={incertos.has('data') ? 'sim' : undefined}>Data da nota<input type="date" value={data} onChange={(e) => { setData(e.target.value); tirarIncerto('data'); setConfirmando(false) }} data-testid="sem-xml-data" /></label>
        </div>
        {data === '' && <p className="sub" data-testid="sem-xml-dica-data">{incertos.has('data') ? 'Não consegui ler a data: digite o dia, o mês e o ano (dia/mês/ano).' : 'Digite a data como dia/mês/ano.'}</p>}
        <p className="ok" data-testid="sem-xml-destino"><b>Lança em: I. J. LAMEIRA SILVA</b> (SisChef: estoque e financeiro desta empresa), mesmo que o emissor seja outra.</p>
      </div>

      <div className="etapa">
        <div className="grupo">{n(3)} · Itens</div>
        <EtapaItens linhas={linhas} catalogo={catalogo} catalogoFalhou={catalogoFalhou} enviando={enviando} carregarCatalogo={carregarCatalogo} dicas={dicas} extra={extra}
          aoCadastrarProduto={(novo) => setCatalogo((c) => [...(c ?? []).filter((x) => x.produto_id !== novo.produto_id), novo])} mudar={mudarItem} adicionar={adicionar} remover={remover} />
      </div>

      {forma === 'boleto' && (
        <div className="etapa">
          <div className="grupo">{n(4)} · Financeiro: boletos</div>
          <EditorBoletos total={total} linhas={parcelas} resultado={boletos} desabilitado={enviando} aoMudar={(l) => { setParcelas(l); setConfirmando(false) }} />
        </div>
      )}

      <div className="etapa resumo-avulsa">
        <div className="resumo-soma">
          <p data-testid="total-geral"><b>{tudoConfirmado ? `Total da nota: ${formatarReais(somaConfirmada)}` : `Soma dos itens confirmados (${confirmadas.length} de ${linhas.length}): ${formatarReais(somaConfirmada)}`}</b></p>
          {somaLida !== null && tudoConfirmado && Object.keys(lidos).length > 0 && (
            <p className={Math.abs(somaLida - somaConfirmada) > 0.05 ? 'amarelo' : 'sub'} data-testid="conferencia-total">A nota diz {formatarReais(somaLida)}; a soma dos itens dá {formatarReais(somaConfirmada)}.{Math.abs(somaLida - somaConfirmada) > 0.05 ? ' Confira os itens (isto não trava o lançamento).' : ' Bate.'}</p>
          )}
        </div>
        {falta !== '' && <p className="amarelo" data-testid="falta-forma">{falta}</p>}
        {fornecedor === null && <p className="amarelo" data-testid="falta-fornecedor">Informe o fornecedor.</p>}
        {(documento === '' || data === '') && <p className="amarelo" data-testid="falta-nota">Informe o número e a data da nota.</p>}
        {problema !== '' && <p className="amarelo" data-testid="problema-avulsa">{problema}</p>}
        {!confirmando ? (
          <button type="button" className="botao" disabled={!pronta || enviando} onClick={() => { setResultado(null); setErro(''); setConfirmando(true) }} data-testid="sem-xml-lancar">Lançar</button>
        ) : (
          <div className="associar" data-testid="confirmar-sem-xml">
            <p>Lançar no SisChef da <b>I. J. LAMEIRA SILVA</b> a nota <b>{documento}</b> de <b>{formatarReais(total)}</b> de <b>{fornecedor ? nomeDoConhecido(fornecedor) : ''}</b>, paga em <b>{rotuloForma}</b>, com {linhas.length} {linhas.length === 1 ? 'item' : 'itens'}:</p>
            <ul className="confirmar-itens" data-testid="confirmar-itens">
              {linhas.map((l) => (
                <li key={l.chave} data-testid="confirmar-item">{produtoDe(l.produtoId)?.nome ?? `Produto ${l.produtoId}`} · entra {l.quantidade} {produtoDe(l.produtoId)?.unidade ?? ''} · R$ {l.preco} cada
                  {veioDeSugestao(l) && <> <span className="sugerido" data-testid="confirmar-item-sugerido">escolhido sozinho: confira</span></>}</li>
              ))}
            </ul>
            <div className="acoes">
              <button type="button" className="botao" disabled={enviando} onClick={() => void enviar()} data-testid="confirmar-lancamento">{enviando ? 'Enviando…' : 'Confirmar e lançar'}</button>
              <button type="button" className="botao secundario" disabled={enviando} onClick={() => setConfirmando(false)}>Voltar</button>
            </div>
          </div>
        )}
        {repetida && (
          <div className="amarelo aviso-repetida" data-testid="aviso-repetida-sem-xml" role="group" aria-label="Parece repetida">
            <p><b>Parece repetida.</b> {repetida.charAt(0).toUpperCase() + repetida.slice(1)}</p>
            <p className="sub">Se é a MESMA nota, não precisa lançar de novo: toque em “Cancelar”. Se é OUTRA compra de verdade, toque em “É outra compra”.</p>
            <div className="acoes">
              <button type="button" className="botao" disabled={enviando} onClick={() => void enviar(true)} data-testid="outra-compra-sem-xml">{enviando ? 'Enviando…' : 'É outra compra: lançar mesmo assim'}</button>
              <button type="button" className="botao secundario" disabled={enviando} onClick={() => setRepetida(null)}>Cancelar</button>
            </div>
          </div>
        )}
        {erro && <p className="erro" role="alert" data-testid="erro-sem-xml">{erro}</p>}
        {resultado && <p className={resultado.classe} role="status" data-testid="resultado-sem-xml">{resultado.texto}</p>}
      </div>
    </section>
  )
}
