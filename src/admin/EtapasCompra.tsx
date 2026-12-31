// Etapas de fornecedor e de itens, compartilhadas pela "Compras avulsas" e pela "Fiscal sem XML" (29/11/2026): mesma busca, mesmo cadastro, mesma unidade do banco.
// Os dados ficam no pai (componentes controlados); aqui só a tela.
import type { ReactNode } from 'react'
import { Icone } from '../components/Icones'
import * as api from '../lib/api'
import { formatarReais } from '../lib/regras'
import { CONTAS_PIX, CONTA_DINHEIRO, CONTA_TESOURARIA } from '../cupom/formasPagamento'
import type { FormaCupom, PagamentoCupom, ProdutoCatalogo } from '../lib/tipos'
import { buscarProdutos, rotuloUnidade } from './associacaoRegras'
import CadastrarFornecedor from './CadastrarFornecedor'
import { ProdutoNaoCadastrado } from './CadastrarProduto'
import { ACOES_PRODUTO } from './acoesProduto'
import { buscarFornecedores, nomeDoConhecido, type FornecedorConhecido } from './fornecedorBusca'
import { formatarCnpj } from './fornecedorRegras'
import { faltaNaLinha, totalDaLinha, type LinhaAvulsa } from './compraAvulsaRegras'

/** As ações da caixa "Cadastrar fornecedor" (rede pelo api): as mesmas do cupom. Sem cupom para reenviar (a caixa usa `aoUsar`). */
export const ACOES_FORNECEDOR = {
  consultarCnpj: (cnpj: string) => api.consultarCnpj(cnpj),
  cadastrar: (p: Parameters<typeof api.pedirCadastroFornecedor>[0]) => api.pedirCadastroFornecedor(p),
  statusDoCadastro: (cnpj: string) => api.statusDoCadastroFornecedor(cnpj),
  reenviarCupom: async () => undefined,
}
/** Identificador de UMA compra (o servidor deduplica por ele; o pedido de cadastro do fornecedor também o leva). */
export const novoId = (): string =>
  globalThis.crypto?.randomUUID?.() ?? 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/[x]/g, () => Math.floor(Math.random() * 16).toString(16))

/** Monta o pagamento a partir dos botões; null = ainda incompleto (PIX sem banco/empresa). */
export function montarPagamento(forma: FormaCupom | null, contaPix: string | null): PagamentoCupom | null {
  if (forma === 'sem_cartao') return { forma: 'sem_cartao' }
  if (forma === 'dinheiro') return { forma: 'dinheiro', conta: CONTA_DINHEIRO }
  if (forma === 'tesouraria') return { forma: 'tesouraria', conta: CONTA_TESOURARIA }
  if (forma === 'pix') return contaPix ? { forma: 'pix', conta: contaPix } : null
  return null
}
/** Os botões de banco/empresa do PIX (iguais nas duas telas). */
export function EscolhaContaPix({ contaPix, desabilitado, aoEscolher }: { contaPix: string | null; desabilitado: boolean; aoEscolher: (conta: string) => void }) {
  return (
    <>
      <p className="sub">Banco e empresa do PIX</p>
      <div className="chips" role="group" aria-label="Banco e empresa do PIX">
        {CONTAS_PIX.map((c) => (
          <button key={c.conta} type="button" className={`chip${contaPix === c.conta ? ' ativo' : ''}`} aria-pressed={contaPix === c.conta} disabled={desabilitado}
            onClick={() => aoEscolher(c.conta)}>{c.rotulo}</button>
        ))}
      </div>
    </>
  )
}

export interface Linha extends LinhaAvulsa { chave: number; busca: string }
export const linhaVazia = (chave: number): Linha => ({ chave, produtoId: null, quantidade: '', preco: '', busca: '' })

export function EtapaFornecedor({ fornecedor, buscaForn, conhecidos, cadastrando, envioId, enviando, aoBuscar, aoEscolher, aoTrocar, aoCadastrar, aoVoltarDoCadastro }: {
  fornecedor: FornecedorConhecido | null; buscaForn: string; conhecidos: FornecedorConhecido[] | null; cadastrando: boolean; envioId: string; enviando: boolean
  aoBuscar: (texto: string) => void; aoEscolher: (f: FornecedorConhecido) => void; aoTrocar: () => void; aoCadastrar: () => void; aoVoltarDoCadastro: () => void
}) {
  return (
    <>
    {fornecedor ? (
      <p className="escolhido" data-testid="fornecedor-escolhido"><b>{nomeDoConhecido(fornecedor)}</b>
        <span className="un"> · CNPJ {formatarCnpj(fornecedor.cnpj)}</span>{' '}
        <button type="button" className="link" disabled={enviando} onClick={aoTrocar}>Trocar</button>
      </p>
    ) : cadastrando ? (
      <CadastrarFornecedor cupom={{ id: envioId, motivo: null }} acoes={ACOES_FORNECEDOR} aoReenviar={() => undefined} aoVoltar={aoVoltarDoCadastro}
        aoUsar={(f) => aoEscolher({ cnpj: f.cnpj, razao: f.razao, fantasia: f.fantasia })} />
    ) : (
      <>
        <label>Digite o nome ou o CNPJ do fornecedor
          <input type="text" value={buscaForn} placeholder="ex.: atacadão" autoComplete="off" onChange={(e) => aoBuscar(e.target.value)} data-testid="busca-fornecedor" />
        </label>
        {(() => {
          if (buscaForn.trim() === '') return null
          if (conhecidos === null) return <p className="sub">Carregando os fornecedores…</p>
          const achados = buscarFornecedores(conhecidos, buscaForn)
          return achados.length > 0 ? (
            <ul className="achados" data-testid="achados-fornecedor">
              {achados.map((f) => (
                <li key={f.cnpj}>
                  <button type="button" onClick={() => aoEscolher(f)}>
                    {nomeDoConhecido(f)}{f.fantasia && f.razao ? ` — ${f.razao}` : ''} · CNPJ {formatarCnpj(f.cnpj)}
                  </button>
                </li>
              ))}
            </ul>
          ) : <p className="amarelo" data-testid="fornecedor-nao-achado">Não achei esse fornecedor entre os que o app conhece.</p>
        })()}
        <button type="button" className="botao secundario" onClick={aoCadastrar} data-testid="cadastrar-fornecedor-novo">Fornecedor novo: cadastrar</button>
      </>
    )}
    </>
  )
}

/** Ajuda por item quando a linha veio da leitura da nota por foto (OR-28): o que a nota diz, alerta de unidade e o que a IA não leu. */
/** `sugestao` = de onde veio o produto que o app já escolheu sozinho (OR-29); `candidato` = o produto mais provável quando o app NÃO escolheu. */
export interface DicaDoItem { texto: string; alerta: string; faltam: string[]; sugestao?: string; candidato?: string; candidatoId?: number; candidatoUnidade?: string | null; aoAceitar?: () => void }

export function EtapaItens({ extra, linhas, catalogo, catalogoFalhou, enviando, carregarCatalogo, aoCadastrarProduto, mudar, adicionar, remover, dicas }: {
  linhas: Linha[]; catalogo: ProdutoCatalogo[] | null; catalogoFalhou: boolean; enviando: boolean; carregarCatalogo: () => void
  aoCadastrarProduto: (novo: ProdutoCatalogo) => void
  mudar: (chave: number, parte: Partial<Linha>) => void; adicionar: () => void; remover: (chave: number) => void
  dicas?: Record<number, DicaDoItem>
  /** OR-29: por item, o bloco da conversão de entrada no estoque (e se a quantidade e o preço ficam escondidos até o Ivan confirmar). */
  extra?: (l: Linha) => { conteudo: ReactNode; esconderValores: boolean } | null
}) {
  const produtoDe = (id: number | null) => (id === null ? null : catalogo?.find((p) => p.produto_id === id) ?? null)
  return (
    <>
    <ul className="itens-avulsa">
      {linhas.map((l, i) => {
        const p = produtoDe(l.produtoId)
        const un = p?.unidade ? rotuloUnidade(p.unidade) : ''
        const achados = l.produtoId === null && catalogo ? buscarProdutos(catalogo, l.busca).itens : []
        const t = totalDaLinha(l)
        const falta = faltaNaLinha(l)
        const ex = extra?.(l) ?? null
        return (
          <li key={l.chave} data-testid="linha-avulsa">
            <div className="linha-topo"><b>Item {i + 1}</b>
              {l.produtoId !== null && dicas?.[l.chave]?.sugestao && <span className="etiqueta-conferir" data-testid="etiqueta-conferir"><Icone nome="alerta" tamanho={18} /> Conferir</span>}
              <button type="button" className="link" disabled={enviando} onClick={() => remover(l.chave)} aria-label={`Tirar o item ${i + 1}`}>Tirar</button>
            </div>
            {l.produtoId === null ? (
              <>
                <label>Produto
                  <input type="text" value={l.busca} placeholder="Digite o nome do produto" autoComplete="off" onChange={(e) => mudar(l.chave, { busca: e.target.value })} data-testid="busca-produto" />
                </label>
                {l.busca.trim() !== '' && (
                  catalogo === null ? (
                    catalogoFalhou ? (
                      <>
                        <p className="erro" role="alert">Não consegui carregar a lista de produtos. Confira a internet e toque em “Tentar de novo”.</p>
                        <button type="button" className="botao secundario" onClick={carregarCatalogo} data-testid="tentar-lista-produtos">Tentar de novo</button>
                      </>
                    ) : <p className="sub">Carregando a lista de produtos…</p>
                  ) : (
                    <>
                      {achados.length > 0 && (
                        <ul className="achados" data-testid="achados">
                          {achados.map((a) => (
                            <li key={a.produto_id}>
                              <button type="button" onClick={() => mudar(l.chave, { produtoId: a.produto_id, busca: '', unidade: a.unidade })}>{a.nome}{a.unidade ? ` · ${rotuloUnidade(a.unidade)}` : ''}</button>
                            </li>
                          ))}
                        </ul>
                      )}
                      {/* sem resultado: aviso + botão; com resultados: só o botão discreto, sempre à mão (pedido do Ivan, 13/10) */}
                      <ProdutoNaoCadastrado descricaoDoItem={l.busca} acoes={ACOES_PRODUTO} origem={{ tipo: 'avulsa', item: i }} discreto={achados.length > 0}
                        aoUsar={(novo) => { aoCadastrarProduto(novo); mudar(l.chave, { produtoId: novo.produto_id, busca: '', unidade: novo.unidade }) }} />
                    </>
                  )
                )}
              </>
            ) : (
              <p className="escolhido" data-testid="produto-escolhido"><b>{p?.nome ?? `Produto ${l.produtoId}`}</b>{un && <span className="un"> · entra em {un}</span>}{' '}
                <button type="button" className="link" disabled={enviando} onClick={() => mudar(l.chave, { produtoId: null })}>Trocar</button></p>
            )}
            {l.produtoId !== null && ex?.conteudo}
            {l.produtoId !== null && !ex?.esconderValores && (
              <div className="par">
                <label className={dicas?.[l.chave]?.faltam.includes('a quantidade') ? 'campo-incerto' : undefined}>Quantidade{un ? ` (em ${un})` : ''}
                  <input type="text" inputMode="decimal" placeholder="0" value={l.quantidade} autoComplete="off" onChange={(e) => mudar(l.chave, { quantidade: e.target.value })} data-testid="quantidade-avulsa" />
                </label>
                <label className={dicas?.[l.chave]?.faltam.includes('o valor unitário') ? 'campo-incerto' : undefined}>Preço{un ? ` por ${un} (R$)` : ' (R$)'}
                  <input type="text" inputMode="decimal" placeholder="0,00" value={l.preco} autoComplete="off" onChange={(e) => mudar(l.chave, { preco: e.target.value })} data-testid="preco-avulsa" />
                </label>
              </div>
            )}
            {dicas?.[l.chave] && (
              <div data-testid="dica-item">
                {dicas[l.chave].texto && <p className="sub" data-testid="dica-nota">{dicas[l.chave].texto}</p>}
                {l.produtoId === null && (
                  <div className="escolha-produto" data-testid="dica-escolher">
                    <p><b>Escolha o produto.</b></p>
                    {dicas[l.chave].candidatoId != null && (
                      <button type="button" className="botao secundario usar-candidato" disabled={enviando} data-testid="usar-candidato"
                        onClick={() => mudar(l.chave, { produtoId: dicas[l.chave].candidatoId as number, busca: '', unidade: dicas[l.chave].candidatoUnidade ?? null })}>Usar: {dicas[l.chave].candidato}</button>
                    )}
                  </div>
                )}
                {l.produtoId !== null && dicas[l.chave].sugestao && (
                  <p className="sub" data-testid="dica-sugestao">{dicas[l.chave].sugestao}
                    {dicas[l.chave].aoAceitar && <> <button type="button" className="botao secundario aceitar-sugestao" disabled={enviando} onClick={dicas[l.chave].aoAceitar} data-testid="aceitar-sugestao">Está certo</button></>}
                  </p>
                )}
                {dicas[l.chave].alerta && l.produtoId !== null && <p className="amarelo" data-testid="dica-unidade">{dicas[l.chave].alerta}</p>}
                {dicas[l.chave].faltam.length > 0 && <p className="amarelo" data-testid="dica-incerto">Não consegui ler {dicas[l.chave].faltam.join(' nem ')}: digite.</p>}
              </div>
            )}
            {l.produtoId !== null && !ex?.esconderValores && (
              <p className="sub" data-testid="total-linha">{t !== null && falta === '' ? <>Total do item: <b>{formatarReais(t)}</b></> : `Falta: ${falta}.`}</p>
            )}
          </li>
        )
      })}
    </ul>
    <button type="button" className="botao secundario" onClick={adicionar} disabled={enviando} data-testid="adicionar-item">+ Adicionar outro item</button>
    </>
  )
}
