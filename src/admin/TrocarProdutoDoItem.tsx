// OR-16 (28/12/2026): "Editar produto" de um item que o SisChef (ou o robô) JÁ associou sozinho, às vezes ao produto errado (NF 116471: "REQ. CHEDDAR" no lugar do
// cheddar fatiado). O botão abre a MESMA caixa de associação (AssociarProduto, modo "trocar"): busca na lista de insumos e conversão. A escolha vira uma decisão de TROCA
// (cot_nfe_trocar_produto): nada muda no SisChef agora; ao lançar, o robô troca o produto lá antes de lançar. Convive com o "Editar" da conversão (ConversaoItemAssociado).
// Estados: sem troca = só o botão; troca completa = a frase "Vai trocar de X para Y ao lançar" + Editar produto e Desfazer a troca; troca INCOMPLETA (falta a conversão
// que o SisChef vai pedir) = a caixa já fica aberta, como a de item sem produto; troca velha (o produto do item mudou no SisChef) = só o aviso, sem valer.
import { useEffect, useState } from 'react'
import AssociarProduto from './AssociarProduto'
import { AVISO_TROCA_VELHA, textoDaTroca } from './notaSefazRegras'
import type { AssociacaoApp, ItemNotaSefaz, ProdutoCatalogo } from '../lib/tipos'
import { Icone } from '../components/Icones'

export function TrocarProdutoDoItem({ item, n, notaChave, nomeNoSischef, troca, trocaVelha, completa, desabilitado, catalogo, catalogoFalhou, aoTentarCatalogo, salvar }: {
  item: ItemNotaSefaz
  n: number
  notaChave: string
  /** O nome do produto que o SisChef associou ao item (o que vai ser trocado). */
  nomeNoSischef: string
  /** A troca que vale (o produto do item no SisChef ainda é o que ela quer trocar), ou null. */
  troca: AssociacaoApp | null
  /** Uma troca gravada que ficou velha (o produto do item mudou no SisChef depois dela), ou null. */
  trocaVelha: AssociacaoApp | null
  /** A troca vale e está completa (não falta a conversão obrigatória). */
  completa: boolean
  desabilitado: boolean
  catalogo: ProdutoCatalogo[] | null
  catalogoFalhou: boolean
  aoTentarCatalogo?: () => void
  /** Grava a troca (produto) ou desfaz (null): cot_nfe_trocar_produto. Lança Error com texto claro se falhar. */
  salvar: (n: number, produtoId: number | null, lembrar?: boolean, conversao?: number | null) => Promise<void>
}) {
  const [aberta, setAberta] = useState(false)
  const [erro, setErro] = useState('')
  const [desfazendo, setDesfazendo] = useState(false)
  const incompleta = troca != null && !completa
  const mostrarCaixa = aberta || incompleta
  // a lista de produtos só é lida quando a caixa abre (a nota inteira não a pede: todos os itens já têm produto)
  useEffect(() => { if (mostrarCaixa && catalogo === null) aoTentarCatalogo?.() }, [mostrarCaixa, catalogo]) // eslint-disable-line react-hooks/exhaustive-deps
  const decisaoAtual = troca ?? null

  async function desfazer() {
    if (desfazendo) return
    setDesfazendo(true); setErro('')
    try { await salvar(n, null); setAberta(false) }
    catch (e) { setErro(e instanceof Error ? e.message : 'Não consegui desfazer a troca agora. Tente de novo.') }
    finally { setDesfazendo(false) }
  }

  return (
    <div className="trocar-produto" data-testid="trocar-produto">
      {troca != null && completa && !mostrarCaixa && (
        <p className="amarelo" data-testid="troca-resumo">{textoDaTroca(troca)}</p>
      )}
      {trocaVelha != null && troca == null && (
        <p className="amarelo" role="alert" data-testid="troca-velha">{AVISO_TROCA_VELHA}</p>
      )}
      {mostrarCaixa ? (
        <>
          <p className="amarelo" data-testid="troca-aviso">
            Você vai trocar o produto que o SisChef associou ({nomeNoSischef}). Ao lançar, o robô troca no SisChef antes de lançar.
          </p>
          <AssociarProduto modo="trocar" item={item} n={n} catalogo={catalogo} catalogoFalhou={catalogoFalhou} aoTentarCatalogo={aoTentarCatalogo}
            decisao={decisaoAtual} salvar={salvar} notaChave={notaChave} aoFechar={() => setAberta(false)} />
        </>
      ) : (
        <div className="acoes">
          <button type="button" className="botao secundario" disabled={desabilitado} data-testid="editar-produto" onClick={() => { setErro(''); setAberta(true) }}>
            <Icone nome="lancamentos" tamanho={18} /> Editar produto
          </button>
          {(troca != null || trocaVelha != null) && (
            <button type="button" className="botao secundario" disabled={desabilitado || desfazendo} data-testid="desfazer-troca" onClick={() => void desfazer()}>
              {desfazendo ? 'Desfazendo…' : 'Desfazer a troca'}
            </button>
          )}
        </div>
      )}
      {erro && <p className="erro" role="alert">{erro}</p>}
    </div>
  )
}
