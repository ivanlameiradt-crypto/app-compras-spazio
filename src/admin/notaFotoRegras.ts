// Regras puras da leitura da nota por foto (OR-28, 30/12/2026): o que a Edge Function ler-nota-foto devolve vira o que a tela "Fiscal sem XML" preenche.
// Nada é lançado aqui: só texto para os campos, que o Ivan confere. Campo duvidoso chega VAZIO e marcado (a função já esvaziou; aqui só se repassa a marca).
import { buscarFornecedores, type FornecedorConhecido } from './fornecedorBusca'
import { soDigitos } from './fornecedorRegras'
import { unidadeNorm } from './cupomCorrigirRegras'

export type CampoNotaLido = 'fornecedor' | 'cnpj' | 'numero' | 'data'
export type CampoItemLido = 'descricao' | 'quantidade' | 'unidade' | 'valor_unitario' | 'valor_total'
export interface ItemLido {
  descricao: string | null; quantidade: number | null; unidade: string | null; valor_unitario: number | null; valor_total: number | null; incertos: CampoItemLido[]
}
export interface LeituraNota {
  fornecedor: string | null; cnpj: string | null; numero: string | null; data: string | null; incertos: CampoNotaLido[]; itens: ItemLido[]
}
/** Resposta da Edge Function ler-nota-foto. */
export interface RespostaLeituraNota { ok: true; leitura: LeituraNota; avisos: string[]; foto_ruim: boolean; usadas_hoje: number; limite_dia: number }

/** PDF com mais páginas que isso nem é enviado (a função de borda confere de novo). */
export const MAX_PAGINAS_PDF = 5
export const TEXTO_PDF_PAGINAS = 'PDF com muitas páginas: envie só a página da nota ou bata a foto.'
/** Conta as páginas pelo texto do PDF (objetos `/Type /Page`, sem contar `/Type /Pages`). Trava simples: PDF com páginas em fluxo comprimido pode contar a menos. */
export const contarPaginasDoPdf = (texto: string): number => (texto.match(/\/Type\s*\/Page(?![A-Za-z])/g) ?? []).length

/** Número para o campo de texto, no jeito do Ivan: vírgula nos decimais, sem milhar, sem zeros sobrando (mínimo 2 casas quando é dinheiro). */
export function numeroParaCampo(n: number | null, casasMin = 0, casasMax = 4): string {
  if (n === null) return ''
  let t = n.toFixed(casasMax)
  if (t.includes('.')) {
    t = t.replace(/0+$/, '')
    const casas = t.length - t.indexOf('.') - 1
    if (casas < casasMin) t += '0'.repeat(casasMin - casas)
    if (t.endsWith('.')) t = t.slice(0, -1)
  }
  return t.replace('.', ',')
}

export interface ItemPreenchido {
  /** Nome lido da nota: vai para a busca do produto (o Ivan escolhe o produto da lista do app). */
  busca: string
  quantidade: string
  preco: string
  lido: ItemLido
  /** O que está vazio ou duvidoso neste item (marcado em amarelo na tela). */
  incertos: CampoItemLido[]
}
export interface Preenchimento {
  fornecedor: FornecedorConhecido | null
  /** Fornecedor escolhido só pelo NOME (sem CNPJ batendo): a tela pede para conferir. */
  fornecedorPeloNome: boolean
  /** Fornecedor lido e não achado entre os conhecidos: vai para a caixa de busca. */
  buscaFornecedor: string
  numero: string
  data: string
  incertos: Set<CampoNotaLido>
  itens: ItemPreenchido[]
}

/** Fornecedor da nota entre os conhecidos: 1º pelo CNPJ (exato); senão pelo nome, só se achar UM único candidato; senão deixa para o Ivan escolher. */
export function acharFornecedor(l: Pick<LeituraNota, 'fornecedor' | 'cnpj'>, conhecidos: FornecedorConhecido[]): { fornecedor: FornecedorConhecido | null; peloNome: boolean } {
  const cnpj = soDigitos(l.cnpj ?? '')
  if (cnpj.length === 14) {
    const f = conhecidos.find((c) => c.cnpj === cnpj)
    if (f) return { fornecedor: f, peloNome: false }
  }
  if (l.fornecedor) {
    const achados = buscarFornecedores(conhecidos, l.fornecedor, 2)
    if (achados.length === 1) return { fornecedor: achados[0], peloNome: true }
  }
  return { fornecedor: null, peloNome: false }
}

export function preencherDaLeitura(l: LeituraNota, conhecidos: FornecedorConhecido[]): Preenchimento {
  const { fornecedor, peloNome } = acharFornecedor(l, conhecidos)
  return {
    fornecedor, fornecedorPeloNome: peloNome,
    buscaFornecedor: fornecedor ? '' : (l.fornecedor ?? ''),
    numero: l.numero ?? '', data: l.data ?? '',
    incertos: new Set(l.incertos.filter((c) => c !== 'cnpj')),
    itens: l.itens.map((it) => ({
      busca: it.descricao ?? '', quantidade: numeroParaCampo(it.quantidade, 0, 3), preco: numeroParaCampo(it.valor_unitario, 2, 4), lido: it, incertos: it.incertos,
    })),
  }
}

/** A frase de conferência de um item: o que a nota diz (para o Ivan comparar com o produto escolhido) e, se a unidade da nota difere da do produto, o alerta. */
export function dicaDoItem(it: ItemLido, unidadeDoProduto: string | null | undefined): { texto: string; alerta: string } {
  const partes: string[] = []
  if (it.descricao) partes.push(`“${it.descricao}”`)
  if (it.quantidade !== null) partes.push(`${numeroParaCampo(it.quantidade, 0, 3)}${it.unidade ? ` ${it.unidade}` : ''}`)
  if (it.valor_unitario !== null) partes.push(`R$ ${numeroParaCampo(it.valor_unitario, 2, 4)} cada`)
  if (it.valor_total !== null) partes.push(`total R$ ${numeroParaCampo(it.valor_total, 2, 2)}`)
  const texto = partes.length > 0 ? `Na nota: ${partes.join(' · ')}` : ''
  const alerta = it.unidade && unidadeDoProduto && unidadeNorm(it.unidade) !== unidadeNorm(unidadeDoProduto)
    ? `A nota diz ${it.unidade} e o produto entra em ${unidadeDoProduto}: confira a quantidade e o preço.` : ''
  return { texto, alerta }
}
