// Aba "Fiscal sem XML" (pedido do Ivan, 28/11/2026): lançar nota que não chega por arquivo XML (papel, foto, PDF, nota de outra empresa) no SisChef da I. J. Lameira Silva,
// com estoque e financeiro. É um botão SEPARADO do "Fiscal" (nota da SEFAZ) e do "Cupom", com as mesmas funções: editar, associar, cadastrar, financeiro.
// ETAPA 1 (esta): a tela e os dois modos (Bater a foto / Digitar) já na barra do app. O envio ao robô e a leitura da foto por IA vêm nas etapas 2 e 3; até lá o botão "Lançar" fica apagado
// e a tela diz isso. Nada é enviado ao SisChef daqui.
import { useState } from 'react'
import TituloDaTela from '../components/TituloDaTela'
import { FORMAS } from '../cupom/formasPagamento'

type Modo = 'foto' | 'digitar'
type FormaFiscal = 'boleto' | 'pix' | 'dinheiro' | 'cartao'
const FORMAS_FISCAL: readonly { forma: FormaFiscal; rotulo: string }[] = [
  { forma: 'boleto', rotulo: 'Boleto' }, { forma: 'pix', rotulo: 'PIX' }, { forma: 'dinheiro', rotulo: 'Dinheiro' }, { forma: 'cartao', rotulo: 'Cartão' },
]
interface LinhaItem { produto: string; qtd: string; unidade: string; preco: string }
const itemVazio = (): LinhaItem => ({ produto: '', qtd: '', unidade: 'UN', preco: '' })

export default function FiscalSemXml() {
  const [modo, setModo] = useState<Modo>('foto')
  const [foto, setFoto] = useState<string | null>(null)
  const [cnpj, setCnpj] = useState('')
  const [numero, setNumero] = useState('')
  const [data, setData] = useState('')
  const [itens, setItens] = useState<LinhaItem[]>([itemVazio()])
  const [forma, setForma] = useState<FormaFiscal>('boleto')
  const mudarItem = (i: number, campo: keyof LinhaItem, v: string) => setItens(itens.map((l, j) => (j === i ? { ...l, [campo]: v } : l)))
  void FORMAS

  return (
    <section className="coluna cupom fiscal-sem-xml" data-testid="fiscal-sem-xml">
      <TituloDaTela>Fiscal sem XML</TituloDaTela>
      <p className="sub">Nota que não chegou por arquivo XML: papel, foto, PDF ou de outra empresa (ex.: SP Delivery). Entra no estoque e no financeiro da <b>I. J. Lameira Silva</b> no SisChef, com as mesmas funções do Fiscal e do Cupom.</p>
      <p className="amarelo" data-testid="sem-xml-em-construcao">Em construção: o envio ao SisChef e a leitura da foto ainda não estão ligados. Hoje dá para ver a tela e preencher; o Lançar fica apagado.</p>

      <div className="chips" role="tablist" aria-label="Como informar a nota">
        <button type="button" role="tab" className={`chip${modo === 'foto' ? ' ativo' : ''}`} aria-selected={modo === 'foto'} onClick={() => setModo('foto')} data-testid="modo-foto">Bater a foto</button>
        <button type="button" role="tab" className={`chip${modo === 'digitar' ? ' ativo' : ''}`} aria-selected={modo === 'digitar'} onClick={() => setModo('digitar')} data-testid="modo-digitar">Digitar</button>
      </div>

      {modo === 'foto' && (
        <div className="etapa" data-testid="painel-foto">
          <div className="grupo">1 · Foto ou PDF da nota</div>
          <label>Tirar a foto, escolher da galeria ou enviar um PDF
            <input type="file" accept="image/*,application/pdf" capture="environment" data-testid="sem-xml-arquivo"
              onChange={(e) => setFoto(e.target.files?.[0]?.name ?? null)} />
          </label>
          {foto && <p className="ok" data-testid="sem-xml-foto-recebida">Arquivo escolhido: {foto}. A leitura automática chega na etapa 3; por enquanto use “Digitar”.</p>}
        </div>
      )}

      <div className="etapa">
        <div className="grupo">{modo === 'foto' ? '2' : '1'} · Quem emitiu a nota</div>
        <label>CNPJ do emissor<input type="text" inputMode="numeric" value={cnpj} placeholder="só números" onChange={(e) => setCnpj(e.target.value)} data-testid="sem-xml-cnpj" /></label>
        <div className="dois-campos">
          <label>Número da nota<input type="text" inputMode="numeric" value={numero} onChange={(e) => setNumero(e.target.value)} data-testid="sem-xml-numero" /></label>
          <label>Data da nota<input type="date" value={data} onChange={(e) => setData(e.target.value)} data-testid="sem-xml-data" /></label>
        </div>
        <p className="ok" data-testid="sem-xml-destino"><b>Lança em: I. J. LAMEIRA SILVA</b> (SisChef: estoque e financeiro desta empresa), mesmo que o emissor seja outra.</p>
      </div>

      <div className="etapa">
        <div className="grupo">{modo === 'foto' ? '3' : '2'} · Itens</div>
        {itens.map((l, i) => (
          <div key={i} className="linha-parcela" data-testid="sem-xml-item">
            <label>Produto do SisChef<input type="text" value={l.produto} placeholder="Nome, palavra-chave ou código" onChange={(e) => mudarItem(i, 'produto', e.target.value)} /></label>
            <label>Quantidade<input type="text" inputMode="decimal" value={l.qtd} placeholder="0" onChange={(e) => mudarItem(i, 'qtd', e.target.value)} /></label>
            <label>Unidade da nota
              <select value={l.unidade} onChange={(e) => mudarItem(i, 'unidade', e.target.value)}>{['UN', 'KG', 'CX', 'PCT', 'FD', 'L'].map((u) => <option key={u}>{u}</option>)}</select>
            </label>
            <label>Preço por unidade<input type="text" inputMode="decimal" value={l.preco} placeholder="0,00" onChange={(e) => mudarItem(i, 'preco', e.target.value)} /></label>
            {itens.length > 1 && <button type="button" className="link" onClick={() => setItens(itens.filter((_, j) => j !== i))}>Remover item {i + 1}</button>}
          </div>
        ))}
        <button type="button" className="botao secundario" onClick={() => setItens([...itens, itemVazio()])} data-testid="sem-xml-mais-item">Adicionar outro item</button>
      </div>

      <div className="etapa">
        <div className="grupo">{modo === 'foto' ? '4' : '3'} · Financeiro</div>
        <div className="chips" role="group" aria-label="Forma de pagamento">
          {FORMAS_FISCAL.map((f) => (
            <button key={f.forma} type="button" className={`chip${forma === f.forma ? ' ativo' : ''}`} aria-pressed={forma === f.forma} onClick={() => setForma(f.forma)}>{f.rotulo}</button>
          ))}
        </div>
        {forma === 'boleto' && <p className="sub">Boleto: o app pergunta quantos são e lê o código de barras de cada um (como no Fiscal).</p>}
      </div>

      <div className="acoes">
        <button type="button" className="botao" disabled data-testid="sem-xml-lancar">Lançar (em construção)</button>
      </div>
    </section>
  )
}
