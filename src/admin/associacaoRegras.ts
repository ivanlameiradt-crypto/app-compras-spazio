// Regras puras da caixa de associação de produto (aba "Lançamento fiscal"): busca na lista de insumos do app, sugestão pelas palavras-chave do Ivan,
// quando a conversão de unidade é obrigatória/opcional/escondida (situacaoConversao) e como ela é lida e mostrada (etapa 2). Sem rede nem React (os
// testes de tela trocam o api inteiro por um mock).
import { normalizar } from '../lib/regras'
import type { AssociacaoApp, ItemNotaSefaz, ProdutoCatalogo } from '../lib/tipos'
import { ehEmbalagemContada } from '../lib/unidadesDaLista'

/** Quantos produtos a busca mostra de uma vez (o resto some atrás de "digite mais letras"). */
export const MAX_RESULTADOS = 8

/** `parcial`: nenhum produto tem TODAS as palavras digitadas; os mostrados têm ALGUMA (os mais parecidos primeiro). */
export interface ResultadoBusca { itens: ProdutoCatalogo[]; total: number; parcial?: boolean }

interface Campos { p: ProdutoCatalogo; nome: string; sischef: string; chaves: string; codigo: string }
const camposDe = (p: ProdutoCatalogo): Campos => ({
  p, nome: normalizar(p.nome), sischef: normalizar(p.nome_sischef ?? ''), chaves: normalizar(p.palavras ?? ''), codigo: String(p.produto_id),
})

/**
 * Procura na lista de insumos: TODAS as palavras digitadas têm de aparecer no nome (o corrigido ou o do SisChef), no código ou nas
 * palavras-chave do Ivan (sem acento e sem diferença de maiúsculas). Vêm primeiro os que casam só pelo nome/código — os que COMEÇAM com a 1ª
 * palavra, depois os que a têm no começo de alguma palavra, depois o resto —, e por último os que só casam graças às palavras-chave; empate:
 * nome mais curto, depois ordem alfabética. Texto vazio = nada (a caixa não despeja a lista inteira).
 *
 * Se NENHUM produto tem todas as palavras, a busca não termina em "nada": devolve os que têm ALGUMA (só palavras de 3 letras ou mais, para
 * "de" e "kg" não casarem com tudo), os que têm mais palavras primeiro, com `parcial: true` — o Ivan reconhece o produto e escolhe.
 */
export function buscarProdutos(catalogo: ProdutoCatalogo[], texto: string, limite = MAX_RESULTADOS): ResultadoBusca {
  const palavras = normalizar(texto).split(/\s+/).filter(Boolean)
  if (palavras.length === 0) return { itens: [], total: 0 }
  const campos = catalogo.filter((p) => !p.oculto).map(camposDe)                              // produto de receita da casa não é opção
  const noNomeOuCodigo = (c: Campos, w: string) => c.nome.includes(w) || c.sischef.includes(w) || c.codigo.includes(w)
  const noComeco = (c: Campos) => {
    const w = palavras[0]
    if (c.nome.startsWith(w) || c.sischef.startsWith(w)) return 0
    const inicioDePalavra = (s: string) => { const i = s.indexOf(w); return i > 0 && s[i - 1] === ' ' }
    return inicioDePalavra(c.nome) || inicioDePalavra(c.sischef) ? 1 : 2
  }
  const ordenar = (a: { p: ProdutoCatalogo; nota: number }, b: { p: ProdutoCatalogo; nota: number }) =>
    a.nota - b.nota || a.p.nome.length - b.p.nome.length || a.p.nome.localeCompare(b.p.nome, 'pt-BR')

  const achados: { p: ProdutoCatalogo; nota: number }[] = []
  for (const c of campos) {
    if (!palavras.every((w) => noNomeOuCodigo(c, w) || c.chaves.includes(w))) continue
    achados.push({ p: c.p, nota: palavras.every((w) => noNomeOuCodigo(c, w)) ? noComeco(c) : 3 })
  }
  if (achados.length > 0) {
    achados.sort(ordenar)
    return { itens: achados.slice(0, limite).map((x) => x.p), total: achados.length }
  }

  const longas = [...new Set(palavras.filter((w) => w.length >= 3))]
  const parecidos: { p: ProdutoCatalogo; nota: number; casadas: number }[] = []
  for (const c of campos) {
    const casadas = longas.filter((w) => noNomeOuCodigo(c, w) || c.chaves.includes(w)).length
    if (casadas > 0) parecidos.push({ p: c.p, nota: noComeco(c), casadas })
  }
  parecidos.sort((a, b) => b.casadas - a.casadas || ordenar(a, b))
  if (parecidos.length === 0) return { itens: [], total: 0 }
  return { itens: parecidos.slice(0, limite).map((x) => x.p), total: parecidos.length, parcial: true }
}

// ---------- sugestão pelas palavras-chave

/** Palavras que não ajudam a reconhecer um produto: ligações, unidades e embalagens (e "insumo", que está no nome de quase todos). */
const SEM_VALOR = new Set([
  'com', 'sem', 'para', 'por', 'dos', 'das', 'uma', 'uns', 'ate', 'und', 'unid', 'unidade', 'pct', 'pacote', 'caixa', 'pet', 'pack',
  'insumo', 'insumos', 'ltda', 'tipo',
])
/** As palavras de um texto (descrição da nota, nome ou palavras-chave) que servem para reconhecer o produto: só letras, 3 ou mais, sem acento. */
function palavrasUteis(texto: string): string[] {
  const todas = normalizar(texto).match(/[a-z]{3,}/g) ?? []
  return [...new Set(todas.filter((w) => !SEM_VALOR.has(w)))]
}
/**
 * A palavra da NOTA (`a`) reconhece a palavra do PRODUTO (`b`) se são iguais, se a da nota é o COMEÇO da do produto (abreviação: "muss" =
 * "mussarela", "cond" = "condensado", "resf" = "resfriada" — só com 4 letras ou mais, para "bis" não virar "biscoito") ou se a do produto é o
 * começo da da nota (plural: "queijos" para "queijo").
 */
const reconhece = (a: string, b: string): boolean => a === b || (a.length >= 4 && b.startsWith(a)) || (b.length >= 4 && a.startsWith(b))

export interface SugestaoPorPalavras { produto: ProdutoCatalogo; palavras: string[] }

/**
 * Sugere o produto pela descrição do item na nota, usando o nome e as palavras-chave que o Ivan escreveu ("queijo muss" é mussarela). Conta,
 * para cada produto, quantas palavras da nota ele reconhece; só sugere se o melhor reconhece 2 ou mais. Empate de contagem: fica o produto com
 * MENOS palavras do próprio nome que a nota não menciona — "Q. MUÇARELA" ganha de "QUEIJO MUÇARELA DE BÚFALA" para "QUEIJO MUSS ARGE LA PAULINA",
 * porque a variante (búfala) só vale quando a nota fala dela. Empate de verdade (nem isso desempata) = nada: o Ivan escolhe. Devolve também as
 * palavras da nota que casaram, para a tela mostrar o porquê. Só SUGERE: quem decide é o Ivan, e nada vai ao SisChef.
 */
export function sugestaoPorPalavras(it: ItemNotaSefaz, catalogo: ProdutoCatalogo[]): SugestaoPorPalavras | null {
  const daNota = palavrasUteis((it.descricao ?? '').replace(/^CÓD\. FOR:\s*\S+\s*/i, ''))
  if (daNota.length < 2) return null
  let melhor: SugestaoPorPalavras & { sobras: number } | null = null
  let empate = false
  for (const p of catalogo) {
    if (p.oculto) continue
    const doProduto = palavrasUteis(`${p.nome} ${p.nome_sischef ?? ''} ${p.palavras ?? ''}`)
    const casadas = daNota.filter((a) => doProduto.some((b) => reconhece(a, b)))
    if (casadas.length < 2) continue
    // palavras do nome mostrado que a nota não menciona (o nome do SisChef, que pode ter erro de digitação, não entra nessa conta)
    const sobras = palavrasUteis(p.nome).filter((w) => !daNota.some((a) => reconhece(a, w))).length
    if (melhor === null || casadas.length > melhor.palavras.length || (casadas.length === melhor.palavras.length && sobras < melhor.sobras)) {
      melhor = { produto: p, palavras: casadas, sobras }; empate = false
    } else if (casadas.length === melhor.palavras.length && sobras === melhor.sobras) {
      empate = true
    }
  }
  return melhor !== null && !empate ? { produto: melhor.produto, palavras: melhor.palavras } : null
}

/**
 * O nome para MOSTRAR de um produto já escolhido: o do catálogo (que traz o nome corrigido pelo Ivan; `noSischef` é o nome original, quando ele
 * foi corrigido) ou, sem o catálogo, o que ficou guardado na decisão. O guardado é sempre o nome do SisChef: o servidor não conhece o corrigido.
 */
export function nomeParaMostrar(catalogo: ProdutoCatalogo[] | null, id: number, guardado: string): { nome: string; noSischef?: string } {
  const p = catalogo?.find((x) => x.produto_id === id)
  return p ? { nome: p.nome, noSischef: p.nome_sischef } : { nome: guardado }
}

/** O que a caixa faz com o campo da conversão para este par de unidades (ver situacaoConversao). */
export type SituacaoConversao = 'obrigatoria' | 'opcional' | 'oculta'

/**
 * Decide se a caixa de associação PEDE a conversão de unidade, só OFERECE o campo, ou o esconde — comparando a unidade da nota (item.unidade_sischef,
 * já normalizada pelo robô: UN, KG, CX, L, PCT…) com a unidade do produto na lista do app (ProdutoCatalogo.unidade / AssociacaoApp.unidade).
 *
 * POR QUE três respostas e não só "igual/diferente": a unidade da lista do app é um PALPITE tirado do nome do produto. "kg" só aparece quando o nome
 * tem "(KG)" — isso é confiável. "un" é o que sobra para TODOS os outros nomes — é um chute: no cadastro vivo do SisChef o produto pode estar em UN,
 * mas também em PCT, CX, L… E produto novo (fora da lista semanal) não tem unidade nenhuma aqui. Quem tem a palavra final é o ROBÔ: antes de escrever
 * no SisChef ele lê o cadastro vivo e confere (nfe_decisoes_app.conferir_conversoes): se faltar conversão, ou se houver conversão com unidades iguais,
 * ele para a nota em "revisar" sem gravar nada. Por isso o app só OBRIGA quando tem certeza; nos outros casos deixa o Ivan informar se souber.
 *
 * Regra (nota = sem espaços, em maiúsculas; produto = sem espaços, em minúsculas; vazio/null = desconhecida):
 *  - nota desconhecida → "oculta" (sem a unidade da nota não há o que comparar; o robô também barra isso antes de associar);
 *  - produto "kg": nota "KG" → "oculta"; qualquer outra → "obrigatoria" (certeza de que o SisChef vai pedir o fator no modal "UN DIFERE");
 *  - produto "ct" ou "pct" (22/10/2026): a unidade NUNCA é palpite (só chega pela planilha do app, que é a do SisChef): nota igual → "oculta"; qualquer outra →
 *    "obrigatoria", como no kg (nota em UN e produto em CT: o SisChef pede "quantos CT vêm em 1 UN" no modal "UN DIFERE");
 *  - produto "un" (ou qualquer palpite que não seja "kg"): nota igual → "oculta"; diferente → "opcional" (pode ser que no SisChef sejam iguais);
 *  - produto desconhecida (produto novo) → "opcional".
 * "opcional" NUNCA trava o Lançar (notaSefazRegras.faltaNaDecisao); "oculta" ainda pode ser aberta por um link na caixa, para o caso raro de o
 * produto estar em outra unidade no SisChef apesar do nome.
 */
export function situacaoConversao(unidadeNota: string | null | undefined, unidadeProduto: string | null | undefined): SituacaoConversao {
  const nota = (unidadeNota ?? '').trim().toUpperCase()
  const produto = (unidadeProduto ?? '').trim().toLowerCase()
  if (nota === '') return 'oculta'
  if (produto === '') return 'opcional'
  if (produto === 'kg' || ehEmbalagemContada(produto)) return nota === produto.toUpperCase() ? 'oculta' : 'obrigatoria'
  return nota === produto.toUpperCase() ? 'oculta' : 'opcional'
}

/**
 * O palpite do robô de leitura para o item (item.sugestao). Se o produto está na lista de insumos do app, devolve o da lista (nome e unidade
 * dela). Se NÃO está — produto novo, criado no SisChef depois da lista semanal (ex.: CHOCOLATE BIS) —, devolve o palpite mesmo assim, marcado
 * `novo`, com o nome do palpite e sem unidade: o banco aceita esse produto só para ESTE item (cot_nfe_associar confere o código). Sem palpite
 * utilizável (sem código inteiro positivo ou sem nome): null.
 */
export function sugestaoNoCatalogo(it: ItemNotaSefaz, catalogo: ProdutoCatalogo[]): ProdutoCatalogo | null {
  const id = Number(it.sugestao?.id)
  if (!Number.isInteger(id) || id <= 0) return null
  const daLista = catalogo.find((p) => p.produto_id === id)
  if (daLista) return daLista.oculto ? null : daLista                                        // escondido: nem como palpite (não é produto de compra)
  const nome = (it.sugestao?.nome ?? '').replace(/\s+/g, ' ').trim()
  return nome === '' ? null : { produto_id: id, nome, unidade: null, novo: true }
}

// ---------- conversão de unidade (etapa 2: o número que o robô digita no modal "UN DIFERE" do SisChef ao associar o produto)

/** Unidade como a tela a mostra ("UN", "KG"); vazio quando desconhecida. */
export const rotuloUnidade = (u: string | null | undefined): string => (u ?? '').trim().toUpperCase()

/** Limites da conversão: os mesmos do banco (cot_nfe_associar) e do robô (motor_logica.conversao_decidida), que é quem digita o valor no SisChef. */
export const CONVERSAO_MAXIMA = 10_000
export const CONVERSAO_CASAS = 4

/**
 * "0,395" / "0.395" / ",5" / "2" → 0.395 / 0.395 / 0.5 / 2. Aceita vírgula ou ponto como decimal (ponto sem vírgula é decimal, não milhar: a conversão
 * é um número pequeno). Texto com ponto E vírgula ao mesmo tempo ("1.000,5") é recusado: não dá para saber qual é o milhar e qual é o decimal, e um
 * fator 1000 vezes errado ficaria gravado no SisChef para sempre. Válido só se > 0, ≤ 10000 e com até 4 casas; qualquer outra coisa (texto, zero,
 * negativo, 5 casas) → null, e o Confirmar fica desabilitado. Fail-closed de propósito: o que o robô digitar no modal do SisChef fica gravado para as
 * próximas notas do fornecedor.
 */
export function parseConversao(texto: string): number | null {
  const t = texto.trim()
  if (t.includes('.') && t.includes(',')) return null
  if (!new RegExp(`^(\\d{1,5}|\\d{0,5}[.,]\\d{1,${CONVERSAO_CASAS}})$`).test(t)) return null
  const n = Number(t.replace(',', '.'))
  return Number.isFinite(n) && n > 0 && n <= CONVERSAO_MAXIMA ? n : null
}
/**
 * 0.395 → "0,395"; 1000 → "1000" (jeito brasileiro na vírgula, até 4 casas, sem zeros à toa e SEM ponto de milhar). Sem milhar de propósito: o texto
 * volta para o campo da caixa (o "Trocar" pré-preenche com ele) e parseConversao lê "1.000" como 1 — com o milhar, uma conversão de 1000 viraria 1 em
 * silêncio. Regra: parseConversao(formatarConversao(v)) tem de ser v.
 */
export const formatarConversao = (v: number): string => v.toLocaleString('pt-BR', { useGrouping: false, maximumFractionDigits: CONVERSAO_CASAS })
/**
 * A conversão como a tela a mostra (eco "Vai gravar", linha "confirmado no app", bloco "o robô vai associar"). "1 UN = 0,395 KG" só quando a unidade
 * do produto é CONFIÁVEL — situacaoConversao "obrigatoria", isto é, produto com "(KG)" no nome ou em CT/PCT. Nos outros casos a unidade da lista do app é um palpite
 * ("un" para todo nome sem "(KG)") ou não existe (produto novo): escrever "1 UN = 2 UN" quando no SisChef o produto pode estar em PCT enganaria o
 * Ivan, então fica "1 UN = 2 na unidade do produto no SisChef" — a mesma frase nos três lugares, para a tela não se contradizer. Sem a unidade da
 * nota (decisão antiga, leitura sem unidade) não há com o que comparar: só "conversão 0,395".
 */
export function textoConversao(unidadeNota: string | null | undefined, unidadeProduto: string | null | undefined, conversao: number): string {
  const a = rotuloUnidade(unidadeNota)
  const v = formatarConversao(conversao)
  if (a === '') return `conversão ${v}`
  if (situacaoConversao(unidadeNota, unidadeProduto) === 'obrigatoria') return `1 ${a} = ${v} ${rotuloUnidade(unidadeProduto)}`
  return `1 ${a} = ${v} na unidade do produto no SisChef`
}
/**
 * O "1" digitado entre unidades que se SABE serem diferentes (pedido do Ivan, 02/11/2026: "quero o aviso do 1"). Nota em UN e produto em KG: o "1" grava "1 UN = 1 KG" no SisChef, e esse
 * de-para fica valendo para as próximas notas do produto. Digitar 1 é hábito; por isso, e só nesse caso, a tela pergunta "é isso mesmo?" — aviso amarelo que NÃO bloqueia (pode ser mesmo
 * 1: uma peça de 1 kg). `diferem` = quem chama SABE que as unidades diferem: na caixa de associação é situacaoConversao "obrigatoria" (produto em KG, CT ou PCT e nota em outra
 * unidade); na caixa do item já associado é o robô ter dito UN DIFERE (aí a unidade que a tela tem é a do produto; a da nota não vem, e o texto diz "unidade da nota").
 * Devolve o texto do aviso, ou null quando não há o que avisar (só o número 1 exato avisa; 1,5 ou 15 não). A tela só chama isto quando o Ivan DIGITOU o número e parou de digitar: o 1 que vem da
 * sugestão tirada do nome ("AÇÚCAR 1KG" = 1) ou do que já estava gravado não é "você digitou" (revisão independente de 02/11/2026). O exemplo da lata de 395 g já está na ajuda da caixa.
 */
export function avisoDoUm(conversao: number | null | undefined, unidadeNota: string | null | undefined, unidadeProduto: string | null | undefined, diferem: boolean): string | null {
  if (conversao !== 1 || !diferem) return null
  const nota = rotuloUnidade(unidadeNota) || 'unidade da nota'
  const produto = rotuloUnidade(unidadeProduto)
  const grava = produto !== '' ? `1 ${nota} = 1 ${produto}` : `1 ${nota} = 1 na unidade do produto no SisChef`
  const quanto = produto !== '' ? `quanto vale 1 ${nota} em ${produto}` : `quanto vale 1 ${nota} na unidade do produto no SisChef`
  return `Você digitou 1: isso grava “${grava}” no SisChef, e vale também para as próximas notas deste produto. É isso mesmo? Se não for, digite ${quanto}.`
}
/**
 * Sugestão de conversão tirada do NOME da nota: "LEITE COND TIROL SEMIDES TP 395G" em UN → 1 UN = 0,395 KG. O Ivan só confere e corrige (a caixa mostra
 * o número já preenchido); nunca vai ao SisChef sem o Confirmar dele. Só sugere quando há UM peso claro no nome (g ou kg) e a nota está em UN: nota em
 * CX/PCT não vale (a caixa pode ter vários pacotes: a "2,5KG" da SEARA é o pacote, não a caixa) e nome com "12X395G" (embalagem múltipla) também não.
 * Devolve o peso em kg (até 4 casas) e o trecho que o gerou ("395G"), para a tela explicar de onde veio.
 */
export function pesoPeloNome(descricao: string | null | undefined, unidadeNota: string | null | undefined): { kg: number; trecho: string } | null {
  if (rotuloUnidade(unidadeNota) !== 'UN') return null
  const t = (descricao ?? '').replace(/^CÓD\. FOR:\s*\S+\s*/i, '')
  if (/\d\s*[xX]\s*\d/.test(t)) return null
  const achados = [...t.matchAll(/(?:^|[^\d.,])(\d+(?:[.,]\d+)?)\s*(KG|GRS?|G)(?![A-Za-z])/gi)]
  if (achados.length !== 1) return null
  const numero = Number(achados[0][1].replace(',', '.'))
  const eKg = achados[0][2].toUpperCase() === 'KG'
  const kg = Math.round((eKg ? numero : numero / 1000) * 10_000) / 10_000
  if (!Number.isFinite(kg) || kg <= 0 || kg > 50) return null
  return { kg, trecho: `${achados[0][1]}${achados[0][2].toUpperCase()}` }
}

/** A conversão da decisão foi informada (número > 0)? Decisão gravada antes da etapa 2 não tem o campo: conta como não informada (null). */
export const conversaoDaDecisao = (d: AssociacaoApp | null | undefined): number | null =>
  d != null && typeof d.conversao === 'number' && Number.isFinite(d.conversao) && d.conversao > 0 ? d.conversao : null

// ---------- "Editar" em todo item (pedido do Ivan, 21/10/2026): a prévia do que entra no estoque e a sugestão tirada do nome

/**
 * Quanto entra no estoque: a quantidade que a tela mostra para o item × a conversão. Arredonda em 4 casas (as do SisChef) e tira o ruído do ponto flutuante
 * (3,18 × 0,395 = 1,2561, não 1,2560999…). Sem quantidade legível (> 0) ou sem conversão válida, null: a tela não mostra conta que não sabe fazer.
 */
export function quantidadeNoEstoque(qtd: number | null | undefined, conversao: number | null | undefined): number | null {
  const q = Number(qtd)
  if (qtd == null || !Number.isFinite(q) || !(q > 0) || conversao == null || !Number.isFinite(conversao) || !(conversao > 0)) return null
  return Math.round(q * conversao * 10 ** CONVERSAO_CASAS) / 10 ** CONVERSAO_CASAS
}
/**
 * De que quantidade a conta parte. Quando a linha já foi convertida no SisChef (quantidade da nota × conversão = a quantidade que a tela mostra), multiplicar de novo dobra
 * a conta: a NF 39162 (20 RL × 29 = 580 UN) aparecia como 580 × 29 = 16.820 (12/12/2026). Nesse caso parte da quantidade da nota; senão, da quantidade da tela.
 */
export function quantidadeAntesDaConversao(
  item: { qtd?: number | null; unidade_sischef?: string | null; qtd_nota?: number | null; unidade_nota?: string | null },
  conversao: number | null | undefined,
): { qtd: number | null | undefined; unidade: string | null | undefined } {
  const daNota = quantidadeNoEstoque(item.qtd_nota, conversao)
  const jaConvertida = conversao !== 1 && daNota != null && item.qtd != null && Math.abs(daNota - Number(item.qtd)) <= 0.0005 * Math.max(1, daNota)
  return jaConvertida ? { qtd: item.qtd_nota, unidade: item.unidade_nota } : { qtd: item.qtd, unidade: item.unidade_sischef }
}
/** Quantidade no jeito brasileiro, com milhar: 1680 → "1.680"; 3,95 → "3,95" (é quantidade de estoque, não o número digitado da conversão — esse não leva ponto). */
export const formatarQuantidade = (v: number): string => v.toLocaleString('pt-BR', { maximumFractionDigits: CONVERSAO_CASAS })

/**
 * O que vai ENTRAR no SisChef, dito com todas as letras (pedido do Ivan, 30/10/2026, olhando a NF 000970395 da Oliveira: Guaraná Diet em 10 CX de 12 → "vão entrar 120 UN").
 * `entra` é o total com a unidade do produto ("120 UN"; sem a unidade quando o produto não a tem na lista, como o produto novo) e `conta` a multiplicação à vista
 * ("10 CX × 12 = 120 UN"; a unidade da nota só aparece quando a leitura a trouxe). Sem quantidade legível (> 0) ou sem conversão válida: null, a tela não mostra conta que não sabe fazer.
 */
export function leituraDaEntrada(
  qtd: number | null | undefined, unidadeNota: string | null | undefined, conversao: number | null | undefined, unidadeProduto: string | null | undefined,
): { entra: string; conta: string } | null {
  const total = quantidadeNoEstoque(qtd, conversao)
  if (total == null || conversao == null) return null
  const comUnidade = (valor: string, unidade: string): string => (unidade === '' ? valor : `${valor} ${unidade}`)
  const entra = comUnidade(formatarQuantidade(total), rotuloUnidade(unidadeProduto))
  return { entra, conta: `${comUnidade(formatarQuantidade(Number(qtd)), rotuloUnidade(unidadeNota))} × ${formatarConversao(conversao)} = ${entra}` }
}

/** Unidades de peso e volume: um número no nome ("12UN") de uma nota nesses pesos não diz quantas unidades vêm em cada unidade da nota. */
const UNIDADES_DE_PESO_OU_VOLUME = ['KG', 'G', 'GR', 'GRS', 'L', 'LT', 'ML', 'M', 'MT']
/**
 * Sugestão de conversão tirada do NOME da nota para embalagem de várias unidades: "KETCHUP SACHE 168UN" ou "PCT 500 UND" (168 e 500 por unidade da nota) e
 * "PCT/15" ou "C/12". Só sugere quando o nome tem UM número só (dois números diferentes não dizem qual é a conta) e a nota não está em peso ou volume.
 * O Ivan só confere e corrige: a caixa mostra o botão "usar", nunca preenche nem grava sozinha (o mesmo cuidado do peso pelo nome, pesoPeloNome).
 * Devolve o fator e o trecho que o gerou ("168UN"), para a tela explicar de onde veio.
 */
export function embalagemPeloNome(descricao: string | null | undefined, unidadeNota: string | null | undefined): { fator: number; trecho: string } | null {
  if (UNIDADES_DE_PESO_OU_VOLUME.includes(rotuloUnidade(unidadeNota))) return null
  const t = (descricao ?? '').replace(/^CÓD\. FOR:\s*\S+\s*/i, '')
  const achados = new Map<number, string>() // número → o trecho que o gerou (o primeiro que apareceu, se o nome diz o mesmo número duas vezes)
  const anotar = (n: number, trecho: string) => { if (!achados.has(n)) achados.set(n, trecho) }
  // 168UN, 168 UN, 500 UND, 500 UNID: o número não pode estar colado em outra coisa (12X395G, 2,5UN, 1/2UN) nem em letras
  for (const m of t.matchAll(/(?:^|[^\dA-Za-z.,/])(\d{2,5})\s*(UNIDS?|UNDS?|UN)(?![A-Za-z])/gi)) anotar(Number(m[1]), `${m[1]}${m[2].toUpperCase()}`)
  // PCT/15 e C/12 ("com 12"); "PCT/15X4" é outra conta (15 vezes 4): fora
  for (const m of t.matchAll(/(?:^|[^A-Za-z])(PCT|C)\s*\/\s*(\d{1,5})(?![\d,.]|\s*[xX]\s*\d)/gi)) anotar(Number(m[2]), `${m[1].toUpperCase()}/${m[2]}`)
  // SIX PACK / SIXPACK: o fardo de 6 latas ou garrafas ("REFRIG COCA COLA LT SIX PACK 350ML", Mateus, 28/10/2026); "350ML" não conta como número de unidades
  for (const m of t.matchAll(/(?:^|[^A-Za-z])(SIX\s*PACK)(?![A-Za-z])/gi)) anotar(6, m[1].toUpperCase().replace(/\s+/g, ' '))
  if (achados.size !== 1) return null
  const [fator, trecho] = [...achados.entries()][0]
  return fator >= 2 && fator <= CONVERSAO_MAXIMA ? { fator, trecho } : null
}
/**
 * O nome da nota diz que cada unidade dela é um FARDO ("SIX PACK" = 6)? Mesma leitura de embalagemPeloNome, só do trecho SIX PACK. Diferente das outras embalagens do nome
 * (que o Ivan só vê como sugestão ao Editar), o fardo não pode passar batido: com a nota e o produto na mesma unidade (UN × UN) o SisChef não pede conversão nenhuma e
 * o estoque entra com 1 lata por fardo (NF 90049 do Mateus, 28/10/2026: Coca e Fanta "SIX PACK" entraram como 6 e 2 latas, em vez de 36 e 12, a R$ 21,79 e R$ 18,28 a lata).
 * Por isso o app abre o campo da conversão já com o número do nome e a decisão só vale com a conversão informada (digitar 1 diz "o produto já é o fardo inteiro").
 */
export function fardoPeloNome(descricao: string | null | undefined, unidadeNota: string | null | undefined): { fator: number; trecho: string } | null {
  const e = embalagemPeloNome(descricao, unidadeNota)
  return e != null && /^SIX ?PACK$/.test(e.trecho) ? e : null
}

/**
 * O produto genérico dos itens da nota que NÃO são insumo (utensílio, material: peneira, pano, tábua), pedido do Ivan em 25/11/2026 (NF 90565 do Mateus).
 * Associar o item a ele mantém o total da nota igual e o boleto sai com o valor que veio; o item não vira insumo nem entra na ficha técnica.
 * É o produto da lista cujo nome começa com "UTENSILIOS" (sem acento, qualquer caixa), cadastrado uma vez por "Cadastrar produto novo". Sem ele: null.
 */
export function produtoUtensilio(lista: ProdutoCatalogo[]): ProdutoCatalogo | null {
  return lista.find((p) => !p.oculto && normalizar(p.nome).startsWith('utensilios')) ?? null
}
