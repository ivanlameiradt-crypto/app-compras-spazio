// A conversão de entrada no estoque de UM item lido da foto (OR-29, 31/12/2026): mesma conta e mesmas regras da conversão do lançamento de nota (associacaoRegras), com os textos do estoque.
// Mostra sempre "Nota: 4 CX · Entra no estoque: 10 KG" e só libera o item depois do Confirmar do Ivan (quando a unidade da nota não é a do estoque). Nada aqui lança nada.
import { useState } from 'react'
import { Icone } from '../components/Icones'
import type { ProdutoCatalogo } from '../lib/tipos'
import { avisoDoUm, formatarConversao, formatarQuantidade, leituraDaEntrada, parseConversao, rotuloUnidade } from './associacaoRegras'
import { fraseDaNota, modoDaEntrada, sugestaoDeFator, type ConfirmacaoEntrada, type SituacaoEntrada } from './notaFotoConversao'
import { lerPreco, lerQuantidade } from './compraAvulsaRegras'
import type { ItemLido } from './notaFotoRegras'

const semSisChef = (t: string | null): string | null => (t ? t.replace(/ no SisChef/g, ' no estoque').replace(/SisChef/g, 'estoque') : t)

export function ConversaoDaFoto({ lido, produto, situacao, confirmacao, quantidadeNaLinha, precoNaLinha, desabilitado, aoConfirmar, aoMudar }: {
  lido: ItemLido; produto: ProdutoCatalogo; situacao: SituacaoEntrada; confirmacao: ConfirmacaoEntrada | undefined
  /** O que está nos campos de quantidade e preço do item (já na unidade do estoque). */
  quantidadeNaLinha: string; precoNaLinha: string
  desabilitado: boolean
  aoConfirmar: (fator: number | null) => void; aoMudar: () => void
}) {
  const [texto, setTexto] = useState('')
  const modo = modoDaEntrada(lido, produto)
  const unidadeEstoque = rotuloUnidade(produto.unidade)
  const unidadeNota = rotuloUnidade(lido.unidade)
  const sugestao = sugestaoDeFator(lido, produto)
  const fator = texto.trim() !== '' ? parseConversao(texto) : null
  const invalido = texto.trim() !== '' && fator === null
  const conta = fator !== null && lido.quantidade != null ? leituraDaEntrada(lido.quantidade, lido.unidade, fator, produto.unidade) : null
  const aviso = semSisChef(avisoDoUm(fator, lido.unidade, produto.unidade, true))
  const qLinha = lerQuantidade(quantidadeNaLinha, produto.unidade)
  const entraNaLinha = qLinha !== null ? `${formatarQuantidade(qLinha)}${unidadeEstoque ? ` ${unidadeEstoque}` : ''}` : null

  if (situacao === 'mesma') {
    return <p className="sub" data-testid="entrada-resumo">{fraseDaNota(lido)} · Entra no estoque: <b>{entraNaLinha ?? '—'}</b></p>
  }
  if (situacao === 'confirmada') {
    const c = confirmacao?.fator != null && lido.quantidade != null ? leituraDaEntrada(lido.quantidade, lido.unidade, confirmacao.fator, produto.unidade) : null
    return (
      <div className="entrada-confirmada" data-testid="entrada-resumo">
        <p><span className="etiqueta-ok"><Icone nome="check" tamanho={16} /> Confirmado</span> {fraseDaNota(lido)} · Entra no estoque: <b>{entraNaLinha ?? '—'}</b></p>
        {c && <p className="sub" data-testid="entrada-conta">Conta: {c.conta}</p>}
        <button type="button" className="link" disabled={desabilitado} onClick={() => { setTexto(''); aoMudar() }} data-testid="entrada-mudar">Mudar</button>
      </div>
    )
  }
  if (modo === 'direta') {
    const pronto = qLinha !== null && lerPreco(precoNaLinha) !== null
    return (
      <div className="escolha-produto" data-testid="entrada-pendente">
        <p><b>Quanto entra no estoque?</b> {fraseDaNota(lido)}.</p>
        <p className="sub">Não consegui calcular sozinho. Digite abaixo a quantidade{unidadeEstoque ? ` em ${unidadeEstoque}` : ' na unidade do estoque'} (é a que entra no estoque) e o preço por {unidadeEstoque || 'unidade do estoque'}.</p>
        <button type="button" className="botao" disabled={desabilitado || !pronto} onClick={() => aoConfirmar(null)} data-testid="entrada-confirmar">Confirmar o que entra no estoque</button>
      </div>
    )
  }
  return (
    <div className="escolha-produto" data-testid="entrada-pendente">
      <p><b>Quanto entra no estoque?</b> {fraseDaNota(lido)}; este produto é contado em {unidadeEstoque || 'outra unidade'}.</p>
      <label>Quanto vale 1 {unidadeNota || 'unidade da nota'}{unidadeEstoque ? ` em ${unidadeEstoque}` : ''}?
        <input type="text" inputMode="decimal" autoComplete="off" placeholder="0,000" value={texto} disabled={desabilitado} onChange={(e) => setTexto(e.target.value)} data-testid="entrada-fator" />
      </label>
      <p className="sub">Ex.: a nota traz 4 CX e cada CX tem 2,5 kg → digite <b>2,5</b> (entram 10 kg).</p>
      {sugestao && texto.trim() === '' && (
        <button type="button" className="botao secundario usar-candidato" disabled={desabilitado} onClick={() => setTexto(formatarConversao(sugestao.fator))} data-testid="entrada-usar-sugestao">
          Usar {formatarConversao(sugestao.fator)} (do nome: {sugestao.trecho})
        </button>
      )}
      {invalido && <p className="erro" data-testid="entrada-invalido">Digite um número maior que zero (com vírgula ou ponto, até 4 casas).</p>}
      {aviso && <p className="amarelo" data-testid="entrada-aviso-um"><Icone nome="alerta" tamanho={20} className="no-texto" />{aviso}</p>}
      {conta && <p className="sub" data-testid="entrada-previa">Entram no estoque: <b>{conta.entra}</b>. Conta: {conta.conta}</p>}
      <button type="button" className="botao" disabled={desabilitado || fator === null} onClick={() => aoConfirmar(fator)} data-testid="entrada-confirmar">Confirmar o que entra no estoque</button>
    </div>
  )
}
