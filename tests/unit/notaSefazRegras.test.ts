import {
  listaParadaDesde,
  FORMA_PADRAO, bloqueiosDaNota, formaInicial, formaLembrada, formaValida, lembrarForma, precisaEscolherForma, rotuloForma, textoDoEstado,
  traduzirMotivo, formaNaoProvada, lancandoPresa, MINUTOS_PRESA, formaPadraoDoFornecedor, podeVirMarcada, parseValorBr, formatarValorBr, validarParcelasDigitadas, linhasIniciais, precisaDigitarParcelas, FORNECEDORES_XML_SEM_PAGAMENTO, prontidaoDaNota, resumoFinanceiro, fornecedorAprendido, NOTAS_PARA_APRENDER,
  podeDescartar, motivoDoDescarte, descartadaVoltouComItens, MOTIVO_SEM_ITENS, itemAssociado, decisaoDoItem,
  AVISO_ITEM_SEM_PRODUTO, AVISO_CONTA_ESPECIAL, AVISO_SEM_ITENS, AVISO_FALTA_CONVERSAO, bloqueioDeProduto,
  rascunhoDasParcelas, guardarRascunhoDasParcelas, limparRascunhoDasParcelas, pendenciasNoSischef, pendenciasParaLancar, associacoesPeloRobo, itemPedeAcao, itensNoMesmoProduto,
  quemEstaLancando, FORMA_ITAU_EXTINTA, parouPorXmlNaoLido,
} from '../../src/admin/notaSefazRegras'
import { CONTAS_PIX } from '../../src/cupom/formasPagamento'
import type { NotaSefazLista } from '../../src/lib/tipos'

const nota = (extra: Partial<NotaSefazLista> = {}): NotaSefazLista => ({
  chave: '0'.repeat(44), emitente: 'ATACADAO S.A.', numero: '1', emissao: '2026-10-03', valor_nf: 10, situacao: 'na_fila',
  lancada_em: null, nf_sischef: null, itens: [{ descricao: 'X', qtd: 1, unidade_sischef: 'KG', produto_id: 7, associacao: 'sischef' }], ...extra,
})

describe('notaSefazRegras', () => {
  it('as formas do app são exatamente as que a Edge Function lancar-nfe aceita', () => {
    expect(formaValida('Boleto ')).toBe('boleto')
    for (const c of CONTAS_PIX) expect(formaValida(`pix:${c.banco}|${c.empresa}`)).toBe(`pix:${c.banco}|${c.empresa}`)
    // 'pix:itau|ij' era válida até 30/10/2026: o SisChef não tem mais a conta Itaú e o robô a recusaria
    for (const ruim of ['pix', 'pix:itau|sp', 'pix:itau|ij', 'dinheiro à vista', '', null, undefined, 3]) expect(formaValida(ruim)).toBeNull()
  })

  it('rotuloForma: PIX leva o nome da conta; desconhecida volta como veio', () => {
    expect(rotuloForma('boleto')).toBe('Boleto')
    expect(rotuloForma('pix:caixa|sp')).toBe('PIX — Caixa — Kūkan (S P Delivery)')
    expect(rotuloForma('cartao')).toBe('Cartão (só estoque)')
    expect(rotuloForma('outra')).toBe('outra')
  })

  it('memória por fornecedor: ignora maiúsculas/espaços e valor estragado', () => {
    expect(formaLembrada('MATEUS')).toBeNull()
    lembrarForma('Mateus  Supermercados', 'dinheiro')
    expect(formaLembrada(' MATEUS SUPERMERCADOS ')).toBe('dinheiro')
    localStorage.setItem('spazio.notaSefaz.forma.MATEUS SUPERMERCADOS', 'lixo')
    expect(formaLembrada('Mateus Supermercados')).toBeNull()
  })

  it('formaInicial: gravada > lembrada > Boleto', () => {
    expect(formaInicial(nota())).toBe(FORMA_PADRAO)
    lembrarForma('ATACADAO S.A.', 'tesouraria')
    expect(formaInicial(nota())).toBe('tesouraria')
    expect(formaInicial(nota({ forma_pagamento: 'pix:caixa|ij' }))).toBe('pix:caixa|ij')
    // a conta Itaú não existe mais no SisChef (30/10/2026): uma nota que ainda a traz gravada NÃO volta calada para Boleto nem para a forma lembrada — fica sem escolha ('') e a tela avisa
    expect(formaInicial(nota({ forma_pagamento: 'pix:itau|ij' }))).toBe('')
    expect(FORMA_ITAU_EXTINTA).toBe('pix:itau|ij')
    expect(formaInicial(nota({ forma_pagamento: 'invalida' }))).toBe('tesouraria')
  })

  it('formaInicial: nota sem boleto não vem com Boleto marcado', () => {
    const n = nota({ forma_pagamento: 'boleto', lancamento_estado: 'revisar', lancamento_motivo: 'sem boletos na nota — pagamento manual' })
    expect(precisaEscolherForma(n)).toBe(true)
    expect(formaInicial(n)).toBe('')
  })

  it('parouPorXmlNaoLido: só quando o robô devolveu a nota por NÃO ler o XML e a leitura das notas ainda não abriu esse XML (parcelas null)', () => {
    const base = { lancamento_estado: 'revisar' as const, lancamento_motivo: 'não consegui ler o XML da nota (sem XML)' }
    expect(parouPorXmlNaoLido(nota({ ...base, parcelas: null }))).toBe(true)
    expect(parouPorXmlNaoLido(nota({ ...base }))).toBe(true)                                                 // parcelas ausente também é "XML por ler"
    expect(parouPorXmlNaoLido(nota({ ...base, parcelas: null, lancamento_motivo: 'parou antes de gerar o pedido (nada lançado): não consegui ler o XML da nota (link Ações não clicou (Timeout))' }))).toBe(true)
    expect(parouPorXmlNaoLido(nota({ ...base, parcelas: [] }))).toBe(false)                                  // a leitura já abriu o XML (sem boletos): o editor de sempre
    expect(parouPorXmlNaoLido(nota({ ...base, parcelas: [{ numero: '1', vencimento: '2026-11-05', valor: 10 }] }))).toBe(false)
    expect(parouPorXmlNaoLido(nota({ ...base, parcelas: null, lancamento_estado: 'erro' }))).toBe(false)     // "pela metade" é outro aviso
    expect(parouPorXmlNaoLido(nota({ ...base, parcelas: null, lancamento_estado: 'ensaio_ok' }))).toBe(false)
    expect(parouPorXmlNaoLido(nota({ ...base, parcelas: null, lancamento_motivo: 'frete desligado' }))).toBe(false)
    expect(parouPorXmlNaoLido(nota({ ...base, parcelas: null, lancamento_motivo: null }))).toBe(false)
    expect(parouPorXmlNaoLido(nota({ parcelas: null }))).toBe(false)                                         // nota nunca disparada
  })

  it('traduzirMotivo', () => {
    expect(traduzirMotivo('sem boletos na nota — pagamento manual')).toBe('A nota não tem boleto: escolha como pagar')
    expect(traduzirMotivo('Sem boletos na nota - pagamento manual')).toBe('A nota não tem boleto: escolha como pagar')
    expect(traduzirMotivo('sem boleto')).toBe('A nota não tem boleto: escolha como pagar')
    expect(traduzirMotivo('  item   sem  unidade ')).toBe('item sem unidade')
    expect(traduzirMotivo(null)).toBe('')
  })

  it('traduzirMotivo: queda do robô com erro desconhecido vira a frase simples (sem o nome da exceção do programa)', () => {
    const frase = 'O robô parou antes de terminar e o app não reconhece o motivo. O que fazer: confira no SisChef se já existe um pedido desta nota; se não existir, toque em Lançar de novo.'
    expect(traduzirMotivo('o robô parou antes de terminar: KeyError: \'itens\' — confira no SisChef se algo foi criado antes de lançar de novo')).toBe(frase)
    expect(traduzirMotivo('resultado ilegível do motor: \'xyz\'')).toBe(frase)
    expect(traduzirMotivo('RETOMADA: o robô parou antes de terminar (KeyError) — confira o pedido no SisChef antes de tentar de novo')).not.toBe(frase) // a retomada tem a sua própria orientação
  })

  it('bloqueiosDaNota', () => {
    expect(bloqueiosDaNota(nota())).toEqual([])
    expect(bloqueiosDaNota(nota({ emitente: 'kondo comercio' }))).toEqual(['Conta especial: essa nota não é lançada pelo app'])
    expect(bloqueiosDaNota(nota({ emitente: 'MERCADO   LIVRE' }))).toHaveLength(1)
    const semProduto = { descricao: 'Y', qtd: 1, unidade_sischef: 'KG', produto_id: null }
    expect(bloqueiosDaNota(nota({ itens: [semProduto] }))).toEqual(['Item sem produto no SisChef: escolha o produto na caixa de associação (ou associe no SisChef) antes de lançar'])
    expect(bloqueiosDaNota(nota({ itens: [{ ...semProduto, produto_id: 5, associacao: ' Painel ' }] }))).toHaveLength(1)
    expect(bloqueiosDaNota(nota({ emitente: 'KONDO', itens: [semProduto] }))).toHaveLength(2)
  })

  describe('decisão do app (associacoes_app): o que o Ivan confirmou para o item sem produto', () => {
    const dec = (id: number) => ({ produto_id: id, produto_nome: `PRODUTO ${id}`, unidade: 'un' })
    const sem = (n: number | null) => ({ descricao: 'Y', qtd: 1, unidade_sischef: 'UN', produto_id: null, n })

    it('decisaoDoItem: acha pelo número do item; sem número, sem decisões ou item de outro número = null', () => {
      const n = nota({ itens: [sem(1), sem(2), sem(null)], associacoes_app: { '2': dec(5) } })
      expect(decisaoDoItem(n, n.itens[0])).toBeNull()
      expect(decisaoDoItem(n, n.itens[1])).toEqual(dec(5))
      expect(decisaoDoItem(n, n.itens[2])).toBeNull()
      expect(decisaoDoItem(nota({ itens: [sem(2)] }), sem(2))).toBeNull()                             // nota sem decisões
      expect(decisaoDoItem(nota({ itens: [sem(2)], associacoes_app: null }), sem(2))).toBeNull()
    })

    it('pendenciasNoSischef: o que o Ivan precisa associar LÁ (só itens sem produto de verdade), com o produto que ele confirmou no app, se confirmou', () => {
      const associado = { descricao: 'Z', qtd: 1, unidade_sischef: 'UN', produto_id: 9, associacao: 'sischef', n: 1 }
      const n = nota({ itens: [associado, { ...sem(2), descricao: 'A' }, { ...sem(3), descricao: 'B' }], associacoes_app: { '3': dec(5) } })
      expect(pendenciasNoSischef(n)).toEqual([
        { descricao: 'A', codigo: null, nome: null },                       // ainda sem escolha no app
        { descricao: 'B', codigo: 5, nome: 'PRODUTO 5' },                   // confirmado no app: é este que se associa no SisChef
      ])
      expect(pendenciasNoSischef(nota())).toEqual([])                       // tudo associado: nada a fazer lá
    })

    it('se o item já vem associado de verdade do SisChef, vale o SisChef (a decisão do app é ignorada); item "painel" ainda conta', () => {
      const associado = { descricao: 'Z', qtd: 1, unidade_sischef: 'UN', produto_id: 9, associacao: 'sischef', n: 1 }
      const painel = { descricao: 'W', qtd: 1, unidade_sischef: 'UN', produto_id: 9, associacao: 'painel', n: 2 }
      const n = nota({ itens: [associado, painel], associacoes_app: { '1': dec(5), '2': dec(6) } })
      expect(decisaoDoItem(n, associado)).toBeNull()
      expect(decisaoDoItem(n, painel)).toEqual(dec(6))
    })

    it('etapa 2: a decisão COMPLETA destrava o Lançar (o robô aplica ao lançar); sem decisão = aviso de sempre; misto = o de sempre; só falta conversão = aviso próprio', () => {
      expect(bloqueiosDaNota(nota({ itens: [sem(1)] }))).toEqual([AVISO_ITEM_SEM_PRODUTO])
      expect(bloqueiosDaNota(nota({ itens: [sem(1)], associacoes_app: { '1': dec(5) } }))).toEqual([])            // produto em UN, nota em UN: completa
      expect(bloqueiosDaNota(nota({ itens: [sem(1), sem(2)], associacoes_app: { '1': dec(5), '2': dec(6) } }))).toEqual([])
      expect(bloqueiosDaNota(nota({ itens: [sem(1), sem(2)], associacoes_app: { '1': dec(5) } }))).toEqual([AVISO_ITEM_SEM_PRODUTO])
      const comAssociado = { descricao: 'Z', qtd: 1, unidade_sischef: 'UN', produto_id: 9, associacao: 'sischef', n: 3 }
      expect(bloqueiosDaNota(nota({ itens: [comAssociado, sem(1)], associacoes_app: { '1': dec(5) } }))).toEqual([])
      expect(bloqueiosDaNota(nota({ itens: [comAssociado] }))).toEqual([])                              // todo associado no SisChef: pode lançar
      // produto em KG para item em UN: sem a conversão a decisão está incompleta (o robô não saberia o que digitar no modal do SisChef)
      const kg = { ...dec(5), unidade: 'kg' }
      expect(bloqueiosDaNota(nota({ itens: [sem(1)], associacoes_app: { '1': kg } }))).toEqual([AVISO_FALTA_CONVERSAO])
      expect(bloqueiosDaNota(nota({ itens: [sem(1)], associacoes_app: { '1': { ...kg, conversao: 0.395 } } }))).toEqual([])
      expect(bloqueiosDaNota(nota({ itens: [sem(1), sem(2)], associacoes_app: { '1': kg } }))).toEqual([AVISO_ITEM_SEM_PRODUTO]) // um ainda sem produto: vale o aviso de sempre
      expect(bloqueiosDaNota(nota({ itens: [sem(1)], associacoes_app: { '1': kg }, emitente: 'KONDO' }))).toEqual([AVISO_CONTA_ESPECIAL, AVISO_FALTA_CONVERSAO])
      // nota "pronta" (regra 2): a decisão completa vale como item associado
      const boleto = { valor_nf: 10, parcelas: [{ numero: '1', vencimento: '2026-11-01', valor: 10 }] }
      expect(prontidaoDaNota(nota({ itens: [sem(1)], associacoes_app: { '1': dec(5) }, ...boleto })).pronta).toBe(true)
      expect(prontidaoDaNota(nota({ itens: [sem(1)], associacoes_app: { '1': kg }, ...boleto })).motivos).toEqual(['1 item confirmado no app sem a conversão de unidade'])
      expect(prontidaoDaNota(nota({ itens: [sem(1), sem(2)], associacoes_app: { '1': kg, '2': kg }, ...boleto })).motivos).toEqual(['2 itens confirmados no app sem a conversão de unidade'])
      expect(prontidaoDaNota(nota({ itens: [sem(1), sem(2)], associacoes_app: { '1': kg }, ...boleto })).motivos)
        .toEqual(['1 item sem produto no SisChef', '1 item confirmado no app sem a conversão de unidade'])
    })

    describe('etapa 2: pendenciasParaLancar (o que AINDA trava) e associacoesPeloRobo (o que o robô aplica no SisChef ao lançar)', () => {
      const item = (n: number | null, unidade: string | null, extra: Record<string, unknown> = {}) =>
        ({ descricao: `ITEM ${n}`, qtd: 1, unidade_sischef: unidade, produto_id: null, n, ...extra })
      const decisao = (id: number, unidade: string | null, conversao?: number | null) =>
        ({ produto_id: id, produto_nome: `PRODUTO ${id}`, unidade, ...(conversao === undefined ? {} : { conversao }) })

      it('sem decisão → pendência "escolha o produto" (sem código) e nada para o robô', () => {
        const n = nota({ itens: [item(1, 'UN')] })
        expect(pendenciasParaLancar(n)).toEqual([
          { descricao: 'ITEM 1', codigo: null, nome: null, n: 1, falta: 'escolha o produto na caixa de associação', unidadeNota: 'UN', unidadeProduto: null },
        ])
        expect(associacoesPeloRobo(n)).toEqual([])
      })

      it('decisão completa (unidades iguais, mesmo com maiúscula diferente) → sem pendência; o robô associa, sem conversão e sem dúvida de unidade', () => {
        const n = nota({ itens: [item(1, 'UN')], associacoes_app: { '1': decisao(5, 'un') } })
        expect(pendenciasParaLancar(n)).toEqual([])
        expect(associacoesPeloRobo(n)).toEqual([
          { n: 1, descricao: 'ITEM 1', produto_id: 5, produto_nome: 'PRODUTO 5', conversao: null, unidadeNota: 'UN', unidadeProduto: 'un', unidadeIncerta: false },
        ])
        expect(associacoesPeloRobo(nota({ itens: [item(1, 'KG')], associacoes_app: { '1': decisao(5, 'kg') } }))).toMatchObject([{ conversao: null, unidadeIncerta: false }])
      })

      it('unidades diferentes (UN × KG) sem conversão → pendência pedindo a conversão (com o produto já escolhido); com conversão → ok e o robô leva o número', () => {
        const semConv = nota({ itens: [item(1, 'UN')], associacoes_app: { '1': decisao(5, 'kg') } })
        expect(pendenciasParaLancar(semConv)).toEqual([
          { descricao: 'ITEM 1', codigo: 5, nome: 'PRODUTO 5', n: 1, falta: 'informe quanto vale 1 UN em KG na caixa de associação', unidadeNota: 'UN', unidadeProduto: 'kg' },
        ])
        expect(associacoesPeloRobo(semConv)).toEqual([])
        expect(pendenciasParaLancar(nota({ itens: [item(1, 'UN')], associacoes_app: { '1': decisao(5, 'kg', null) } }))).toHaveLength(1)    // null explícito = sem conversão
        expect(pendenciasParaLancar(nota({ itens: [item(1, 'UN')], associacoes_app: { '1': decisao(5, 'kg', 0) } }))).toHaveLength(1)       // zero não é conversão
        const comConv = nota({ itens: [item(1, 'UN')], associacoes_app: { '1': decisao(5, 'kg', 0.395) } })
        expect(pendenciasParaLancar(comConv)).toEqual([])
        expect(associacoesPeloRobo(comConv)).toEqual([
          { n: 1, descricao: 'ITEM 1', produto_id: 5, produto_nome: 'PRODUTO 5', conversao: 0.395, unidadeNota: 'UN', unidadeProduto: 'kg', unidadeIncerta: false },
        ])
        // produto "(KG)" é a única unidade confiável da lista: CX e L contra KG também OBRIGAM
        expect(pendenciasParaLancar(nota({ itens: [item(1, 'CX')], associacoes_app: { '1': decisao(5, 'kg') } })).map((p) => p.falta))
          .toEqual(['informe quanto vale 1 CX em KG na caixa de associação'])
        expect(pendenciasParaLancar(nota({ itens: [item(1, 'L')], associacoes_app: { '1': decisao(5, 'kg') } }))).toHaveLength(1)
      })

      it('nota em KG (ou CX, PCT…) e produto "un" na lista: a conversão é só OPCIONAL — não trava, e o robô é avisado de que a unidade é incerta', () => {
        // Impasse (a) da revisão: "un" é o palpite da lista para todo nome sem "(KG)"; no SisChef o produto pode estar em KG mesmo. Se o app obrigasse
        // "1 KG em UN", o Ivan digitaria 1 e o robô recusaria ("mesma unidade: tire a conversão"). Agora a decisão vale sem conversão e o robô confere.
        const semConv = nota({ itens: [item(1, 'KG')], associacoes_app: { '1': decisao(5, 'un') } })
        expect(pendenciasParaLancar(semConv)).toEqual([])
        expect(bloqueiosDaNota(semConv)).toEqual([])
        expect(associacoesPeloRobo(semConv)).toEqual([
          { n: 1, descricao: 'ITEM 1', produto_id: 5, produto_nome: 'PRODUTO 5', conversao: null, unidadeNota: 'KG', unidadeProduto: 'un', unidadeIncerta: true },
        ])
        // se o Ivan informou a conversão (ele sabe que no SisChef é em UN), ela vai e a dúvida some
        const comConv = nota({ itens: [item(1, 'KG')], associacoes_app: { '1': decisao(5, 'un', 2) } })
        expect(pendenciasParaLancar(comConv)).toEqual([])
        expect(associacoesPeloRobo(comConv)).toMatchObject([{ conversao: 2, unidadeIncerta: false }])
        for (const un of ['CX', 'PCT', 'L']) {
          expect(pendenciasParaLancar(nota({ itens: [item(1, un)], associacoes_app: { '1': decisao(5, 'un') } }))).toEqual([])
          expect(associacoesPeloRobo(nota({ itens: [item(1, un)], associacoes_app: { '1': decisao(5, 'un') } }))).toMatchObject([{ unidadeIncerta: true }])
        }
        // nota "pronta" (regra 2): a decisão opcional sem conversão também conta como completa
        const boleto = { valor_nf: 10, parcelas: [{ numero: '1', vencimento: '2026-11-01', valor: 10 }] }
        expect(prontidaoDaNota(nota({ ...semConv, ...boleto })).pronta).toBe(true)
        expect(podeDescartar(nota({ ...semConv }))).toBe(true)  // 03/11/2026: qualquer nota da lista pode ser excluída, mesmo sem nada travando
      })

      it('unidade do produto desconhecida (null: produto novo, fora da lista) → opcional: não trava, robô avisado da dúvida; unidade da nota ausente → nada a comparar', () => {
        const produtoNovo = nota({ itens: [item(1, 'UN')], associacoes_app: { '1': decisao(5, null) } })
        expect(pendenciasParaLancar(produtoNovo)).toEqual([])
        expect(associacoesPeloRobo(produtoNovo)).toMatchObject([{ n: 1, produto_id: 5, conversao: null, unidadeNota: 'UN', unidadeProduto: null, unidadeIncerta: true }])
        expect(associacoesPeloRobo(nota({ itens: [item(1, 'KG')], associacoes_app: { '1': decisao(5, null, 0.5) } }))).toMatchObject([{ conversao: 0.5, unidadeIncerta: false }])
        // nota SEM unidade: nada trava (não há o que pedir ao Ivan), mas o robô NÃO associa às cegas — para antes de gravar, pedindo nova leitura.
        // Revisão adversarial: antes `unidadeIncerta` era false aqui ("oculta") e a tela liberava sem avisar; agora avisa, para o Ivan não se surpreender.
        for (const vazia of [null, '', '  ']) {
          const semUnidadeNota = nota({ itens: [item(1, vazia)], associacoes_app: { '1': decisao(5, 'kg') } })
          expect(pendenciasParaLancar(semUnidadeNota)).toEqual([])
          expect(associacoesPeloRobo(semUnidadeNota)).toMatchObject([{ unidadeNota: vazia, conversao: null, unidadeIncerta: true }])
        }
        // com a conversão informada a dúvida some (o Ivan já disse o fator; se a nota continuar sem unidade, o robô ainda para, mas isso é dele)
        expect(associacoesPeloRobo(nota({ itens: [item(1, null)], associacoes_app: { '1': decisao(5, 'kg', 0.5) } }))).toMatchObject([{ unidadeIncerta: false }])
      })

      it('item que JÁ tem produto no SisChef nunca é pendência nem associação pelo robô (mesmo com decisão gravada); item "painel" conta como sem produto', () => {
        const associado = item(1, 'UN', { produto_id: 9, associacao: 'sischef' })
        const painel = item(2, 'UN', { produto_id: 9, associacao: 'painel' })
        const n = nota({ itens: [associado, painel], associacoes_app: { '1': decisao(5, 'kg'), '2': decisao(6, 'un') } })
        expect(pendenciasParaLancar(n)).toEqual([])
        expect(associacoesPeloRobo(n).map((a) => a.n)).toEqual([2])
        expect(pendenciasParaLancar(nota({ itens: [associado] }))).toEqual([])
        expect(pendenciasParaLancar(nota({ itens: [painel] })).map((p) => p.falta)).toEqual(['escolha o produto na caixa de associação'])
      })

      it('item sem número na NF não tem como receber decisão: pendência própria (associe no SisChef) e nunca vai ao robô', () => {
        const n = nota({ itens: [item(null, 'UN')], associacoes_app: { 'null': decisao(5, 'un') } })
        expect(pendenciasParaLancar(n).map((p) => [p.n, p.falta])).toEqual([[null, 'este item veio sem número na nota: associe no SisChef']])
        expect(associacoesPeloRobo(n)).toEqual([])
      })

      it('nota mista: a ordem dos itens é mantida e cada lista só tem o seu', () => {
        const n = nota({
          itens: [item(1, 'UN', { produto_id: 9, associacao: 'sischef' }), item(2, 'UN'), item(3, 'UN'), item(4, 'UN'), item(5, 'UN')],
          associacoes_app: { '3': decisao(5, 'un'), '4': decisao(6, 'kg'), '5': decisao(7, 'kg', 2) },
        })
        expect(pendenciasParaLancar(n).map((p) => p.n)).toEqual([2, 4])
        expect(associacoesPeloRobo(n).map((a) => [a.n, a.conversao])).toEqual([[3, null], [5, 2]])
        expect(pendenciasNoSischef(n).map((p) => p.codigo)).toEqual([null, 5, 6, 7])                   // a lista da etapa 1 segue com TODOS os sem produto
      })

      it('nota mista com unidades variadas: só o UN × "kg" sem conversão trava; KG × "un", produto novo e CX × "un" seguem para o robô, marcados como incertos', () => {
        const n = nota({
          itens: [item(1, 'UN'), item(2, 'KG'), item(3, 'CX'), item(4, 'UN'), item(5, 'KG'), item(6, 'PCT')],
          associacoes_app: {
            '1': decisao(5, 'kg'),            // UN × kg sem conversão: trava (obrigatória)
            '2': decisao(6, 'un'),            // KG × un: opcional, vazio → incerta
            '3': decisao(7, null),            // produto novo em CX: opcional, vazio → incerta
            '4': decisao(8, 'un'),            // UN × un: oculta → certa
            '5': decisao(9, 'kg'),            // KG × kg: oculta → certa
            '6': decisao(10, 'un', 12),       // PCT × un com conversão: opcional preenchida → certa
          },
        })
        expect(pendenciasParaLancar(n).map((p) => [p.n, p.falta])).toEqual([[1, 'informe quanto vale 1 UN em KG na caixa de associação']])
        expect(bloqueiosDaNota(n)).toEqual([AVISO_FALTA_CONVERSAO])
        expect(associacoesPeloRobo(n).map((a) => [a.n, a.conversao, a.unidadeIncerta])).toEqual([
          [2, null, true], [3, null, true], [4, null, false], [5, null, false], [6, 12, false],
        ])
      })
    })
  })

  it('bloqueioDeProduto: só os avisos de "falta produto" deixam preparar a nota (forma de pagamento e parcelas); conta especial e nota sem itens não', () => {
    expect(bloqueioDeProduto(AVISO_ITEM_SEM_PRODUTO)).toBe(true)
    expect(bloqueioDeProduto(AVISO_FALTA_CONVERSAO)).toBe(true)
    expect(bloqueioDeProduto(AVISO_CONTA_ESPECIAL)).toBe(false)
    expect(bloqueioDeProduto(AVISO_SEM_ITENS)).toBe(false)
    expect(bloqueioDeProduto('qualquer outro')).toBe(false)
  })

  describe('rascunho das parcelas digitadas (fica no aparelho, por nota)', () => {
    const CH = '1'.repeat(44)
    const linhas = [{ vencimento: '2026-11-05', valor: '60,00' }, { vencimento: '2026-11-12', valor: '' }]

    it('guarda e devolve o que foi digitado; cada nota tem o seu', () => {
      expect(rascunhoDasParcelas(CH)).toBeNull()
      guardarRascunhoDasParcelas(CH, linhas)
      expect(rascunhoDasParcelas(CH)).toEqual(linhas)
      expect(rascunhoDasParcelas('2'.repeat(44))).toBeNull()
      guardarRascunhoDasParcelas(CH, [{ vencimento: '2026-12-01', valor: '10' }])             // digitar de novo troca o rascunho
      expect(rascunhoDasParcelas(CH)).toEqual([{ vencimento: '2026-12-01', valor: '10' }])
    })

    it('editor em branco apaga o rascunho (não guarda linha vazia); limpar apaga', () => {
      guardarRascunhoDasParcelas(CH, linhas)
      guardarRascunhoDasParcelas(CH, [{ vencimento: '', valor: '' }, { vencimento: ' ', valor: '  ' }])
      expect(rascunhoDasParcelas(CH)).toBeNull()
      expect(localStorage.length).toBe(0)
      guardarRascunhoDasParcelas(CH, linhas)
      limparRascunhoDasParcelas(CH)
      expect(rascunhoDasParcelas(CH)).toBeNull()
      expect(localStorage.length).toBe(0)
    })

    it('rascunho estragado ou fora do formato é ignorado (nunca quebra a tela)', () => {
      const chave = `spazio.notaSefaz.parcelas.${CH}`
      for (const ruim of ['lixo', '{}', 'null', '[]', '[1]', '[{"vencimento":5,"valor":"1"}]', '[{"vencimento":"2026-11-05"}]',
        JSON.stringify([{ vencimento: '2026-11-05'.padEnd(30, 'x'), valor: '1' }]), JSON.stringify([{ vencimento: '', valor: '' }]),
        JSON.stringify(Array.from({ length: 61 }, () => ({ vencimento: '2026-11-05', valor: '1' })))]) {
        localStorage.setItem(chave, ruim)
        expect(rascunhoDasParcelas(CH)).toBeNull()
      }
    })

    it('sem armazenamento (localStorage que dá erro): não quebra, só não guarda', () => {
      const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('cheio') })
      const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('bloqueado') })
      expect(() => guardarRascunhoDasParcelas(CH, linhas)).not.toThrow()
      expect(rascunhoDasParcelas(CH)).toBeNull()
      spy.mockRestore(); get.mockRestore()
    })
  })

  it('itemAssociado (o ✓ verde do painel de conferir): é o mesmo critério que trava ou libera o Lançar', () => {
    const base = { descricao: 'Y', qtd: 1, unidade_sischef: 'KG' }
    const casos: [string, Parameters<typeof itemAssociado>[0], boolean][] = [
      ['produto associado no SisChef', { ...base, produto_id: 7, associacao: 'sischef' }, true],
      ['produto sem o campo associacao (robô antigo): o Lançar não trava por ele', { ...base, produto_id: 7 }, true],
      ['sem produto', { ...base, produto_id: null }, false],
      ['sem produto, mesmo dito "sischef"', { ...base, produto_id: null, associacao: 'sischef' }, false],
      ['decidido só no app (painel)', { ...base, produto_id: 7, associacao: ' Painel ' }, false],
    ]
    for (const [, item, esperado] of casos) {
      expect(itemAssociado(item)).toBe(esperado)
      expect(bloqueiosDaNota(nota({ itens: [item] })).length === 0).toBe(esperado) // ✓ e Lançar liberado andam juntos
    }
  })

  it('bloqueiosDaNota: nota que chegou sem itens (a leitura não abriu a nota) não pode ser lançada', () => {
    const b = bloqueiosDaNota(nota({ itens: [] }))
    expect(b).toHaveLength(1)
    expect(b[0]).toContain('chegou sem itens')
  })

  describe('excluir (descartar) nota: regra 3, ampliada em 03/11/2026', () => {
    const semProduto = { descricao: 'Y', qtd: 1, unidade_sischef: 'KG', produto_id: null }

    it('QUALQUER nota da lista pode ser excluída: a que não dá para lançar e também a que está em ordem (pedido do Ivan, 03/11/2026)', () => {
      // a que o app trava ou em que o robô parou
      expect(podeDescartar(nota({ itens: [] }))).toBe(true)
      expect(podeDescartar(nota({ itens: [semProduto] }))).toBe(true)
      expect(podeDescartar(nota({ emitente: 'KONDO COMERCIO' }))).toBe(true)
      expect(podeDescartar(nota({ lancamento_estado: 'revisar', lancamento_motivo: 'total diferente' }))).toBe(true)
      // nota em UN e produto "(KG)" sem a conversão: trava (obrigatória)
      expect(podeDescartar(nota({ itens: [{ ...semProduto, unidade_sischef: 'UN', n: 1 }], associacoes_app: { '1': { produto_id: 5, produto_nome: 'P', unidade: 'kg' } } }))).toBe(true)
      // a que está em ordem (antes ficava sem o botão: a De Marchi 113871, devolvida, só mostrava "Falta as parcelas")
      const decidido = nota({ itens: [{ ...semProduto, n: 1 }], associacoes_app: { '1': { produto_id: 5, produto_nome: 'P', unidade: 'kg' } } })
      expect(podeDescartar(decidido)).toBe(true)
      expect(podeDescartar(nota())).toBe(true)
      expect(podeDescartar(nota({ parcelas: [] }))).toBe(true)
      expect(podeDescartar(nota({ parcelas: null }))).toBe(true)                  // XML por ler: só falta digitar as parcelas
      expect(podeDescartar(nota({ lancamento_estado: 'ensaio_ok' }))).toBe(true)
    })

    it('NUNCA a pela metade (erro) nem a que o robô está lançando agora (com ou sem problema); a reserva presa (> 30 min) pode', () => {
      const minAtras = (min: number) => new Date(Date.now() - min * 60_000).toISOString() // relógio real: podeDescartar usa Date.now()
      for (const itens of [[], undefined]) {
        const base = itens ? { itens } : {}                                      // sem itens e também a que está em ordem
        expect(podeDescartar(nota({ ...base, lancamento_estado: 'erro' }))).toBe(false)
        expect(podeDescartar(nota({ ...base, lancamento_estado: 'lancando', lancamento_estado_em: new Date().toISOString() }))).toBe(false)
        expect(podeDescartar(nota({ ...base, lancamento_estado: 'lancando', lancamento_estado_em: minAtras(5) }))).toBe(false)
        expect(podeDescartar(nota({ ...base, lancamento_estado: 'lancando', lancamento_estado_em: minAtras(31) }))).toBe(true) // reserva presa
      }
    })

    it('motivoDoDescarte: diz o que impede de lançar (e cabe nos 300 do banco)', () => {
      expect(motivoDoDescarte(nota({ itens: [] }))).toBe(MOTIVO_SEM_ITENS)
      expect(motivoDoDescarte(nota({ itens: [semProduto] }))).toBe('Item sem produto no SisChef')
      expect(motivoDoDescarte(nota({ emitente: 'MERCADO LIVRE LTDA', itens: [semProduto] }))).toBe('Item sem produto no SisChef; Conta especial')
      // etapa 2: produto JÁ confirmado no app (nota em UN, produto "(KG)") ao qual só falta a conversão — o motivo gravado diz isso, não "sem produto"
      const soFaltaConversao = { itens: [{ ...semProduto, unidade_sischef: 'UN', n: 1 }], associacoes_app: { '1': { produto_id: 5, produto_nome: 'P', unidade: 'kg' } } }
      expect(motivoDoDescarte(nota(soFaltaConversao))).toBe('Item confirmado no app sem a conversão de unidade')
      // um item de cada tipo: os dois motivos, nesta ordem
      expect(motivoDoDescarte(nota({ ...soFaltaConversao, itens: [...soFaltaConversao.itens, { ...semProduto, n: 2 }] })))
        .toBe('Item sem produto no SisChef; Item confirmado no app sem a conversão de unidade')
      expect(motivoDoDescarte(nota({ lancamento_estado: 'revisar', lancamento_motivo: 'sem boletos na nota — pagamento manual' })))
        .toBe('O robô parou: A nota não tem boleto: escolha como pagar')
      expect(motivoDoDescarte(nota({ lancamento_estado: 'revisar', lancamento_motivo: null }))).toBe('O robô parou: confira a nota')
      expect(motivoDoDescarte(nota({ lancamento_estado: 'revisar', lancamento_motivo: 'x'.repeat(900) })).length).toBe(300)
    })

    it('motivoDoDescarte: o que o Ivan escreveu vai DEPOIS dos motivos do app; sem motivo nenhum fica vazio; espaços sobrando somem; cabe nos 300', () => {
      expect(motivoDoDescarte(nota(), 'devolvida')).toBe('devolvida')
      expect(motivoDoDescarte(nota())).toBe('')
      expect(motivoDoDescarte(nota(), '   ')).toBe('')
      expect(motivoDoDescarte(nota({ itens: [] }), 'devolvida')).toBe('Sem itens (XML resumido); devolvida')
      expect(motivoDoDescarte(nota({ itens: [] }), ' devolvida \n ao  fornecedor ')).toBe('Sem itens (XML resumido); devolvida ao fornecedor')
      expect(motivoDoDescarte(nota({ itens: [] }), 'x'.repeat(900)).length).toBe(300)
      // a lista de excluídas reconhece "Sem itens" pelo começo do motivo: com o texto do Ivan junto ainda reconhece
      expect(descartadaVoltouComItens(nota({ descartada_motivo: motivoDoDescarte(nota({ itens: [] }), 'devolvida') }))).toBe(true)
    })

    it('descartadaVoltouComItens: só a descartada por falta de itens que agora tem itens', () => {
      expect(descartadaVoltouComItens(nota({ descartada_motivo: MOTIVO_SEM_ITENS }))).toBe(true)
      expect(descartadaVoltouComItens(nota({ descartada_motivo: MOTIVO_SEM_ITENS, itens: [] }))).toBe(false)
      expect(descartadaVoltouComItens(nota({ descartada_motivo: 'Item sem produto no SisChef' }))).toBe(false)
      expect(descartadaVoltouComItens(nota({ descartada_motivo: null }))).toBe(false)
    })
  })

  it('textoDoEstado', () => {
    expect(textoDoEstado(null, null)).toBeNull()
    expect(textoDoEstado('lancando', null)).toBe('Lançando… (o robô está trabalhando)')
    expect(textoDoEstado('revisar', 'x')).toBe('Precisa de você: x')
    expect(textoDoEstado('erro', 'x')).toContain('NÃO lance de novo')
    expect(textoDoEstado('ensaio_ok', null)).toBe('Ensaio ok (nada foi criado)')
  })

  it('formaNaoProvada: boleto e cartão (só estoque) foram provados ao vivo; as outras não', () => {
    // cartão: nota 113301 da De Marchi, lançada pelo robô em 27/10/2026 (run 40557196249) — por isso a bonificação sozinha não leva o aviso de "forma não testada"
    expect(formaNaoProvada('boleto')).toBe(false)
    expect(formaNaoProvada('cartao')).toBe(false)
    expect(formaNaoProvada('')).toBe(false)
    for (const f of ['dinheiro', 'tesouraria', 'pix:bradesco|ij']) expect(formaNaoProvada(f)).toBe(true)
  })

  it('lancandoPresa: só "lancando" com carimbo mais velho que 30 min (o mesmo limite da Edge Function)', () => {
    const agora = Date.parse('2026-10-06T12:00:00Z')
    const em = (min: number) => new Date(agora - min * 60_000).toISOString()
    expect(MINUTOS_PRESA).toBe(30)
    expect(lancandoPresa(nota({ lancamento_estado: 'lancando', lancamento_estado_em: em(31) }), agora)).toBe(true)
    expect(lancandoPresa(nota({ lancamento_estado: 'lancando', lancamento_estado_em: em(29) }), agora)).toBe(false)
    expect(lancandoPresa(nota({ lancamento_estado: 'lancando', lancamento_estado_em: null }), agora)).toBe(false)
    expect(lancandoPresa(nota({ lancamento_estado: 'lancando', lancamento_estado_em: 'lixo' }), agora)).toBe(false)
    expect(lancandoPresa(nota({ lancamento_estado: 'erro', lancamento_estado_em: em(120) }), agora)).toBe(false)
  })

  it('quemEstaLancando: o nome e a NF da OUTRA nota que o robô está lançando (o "Aguarde" diz qual); a própria, a presa e as demais não contam', () => {
    const agora = Date.parse('2026-10-31T12:00:00Z')
    const em = (min: number) => new Date(agora - min * 60_000).toISOString()
    const nome = (n: NotaSefazLista) => `Fantasia ${n.emitente}`
    const a = nota({ chave: 'a'.repeat(44), emitente: 'A LTDA', numero: '000094915', lancamento_estado: 'lancando', lancamento_estado_em: em(1) })
    const b = nota({ chave: 'b'.repeat(44), emitente: 'B LTDA', numero: '000008928' })
    expect(quemEstaLancando([a, b], b.chave, nome, agora)).toBe('Fantasia A LTDA · NF 000094915')
    expect(quemEstaLancando([a, b], a.chave, nome, agora)).toBeNull()                       // a própria nota só mostra "Lançando…"
    expect(quemEstaLancando([b], b.chave, nome, agora)).toBeNull()                          // ninguém lançando
    const presa = nota({ chave: 'c'.repeat(44), emitente: 'C LTDA', numero: '1', lancamento_estado: 'lancando', lancamento_estado_em: em(31) })
    expect(quemEstaLancando([presa, b], b.chave, nome, agora)).toBeNull()                   // presa há mais de 30 min não bloqueia
    const outroEstado = nota({ chave: 'd'.repeat(44), emitente: 'D LTDA', numero: '2', lancamento_estado: 'revisar', lancamento_estado_em: em(1) })
    expect(quemEstaLancando([outroEstado, b], b.chave, nome, agora)).toBeNull()
    expect(quemEstaLancando([], b.chave, nome, agora)).toBeNull()
  })

  it('formaInicial: gravada na nota > padrão do banco > lembrada no celular > Boleto', () => {
    localStorage.clear()
    const n = nota({ cnpj_emitente: '111' })
    expect(formaInicial(n, { '111': 'tesouraria' })).toBe('tesouraria')
    lembrarForma(n.emitente, 'dinheiro')
    expect(formaInicial(n, { '111': 'tesouraria' })).toBe('tesouraria') // banco vale mais que o celular
    expect(formaInicial(n, {})).toBe('dinheiro')                         // sem padrão no banco: o do celular
    expect(formaInicial(nota({ cnpj_emitente: '111', forma_pagamento: 'boleto' }), { '111': 'tesouraria' })).toBe('boleto') // a da própria nota vence
    localStorage.clear()
    expect(formaInicial(n, undefined)).toBe('boleto')
  })

  it('PIX e cartão nunca vêm pré-marcados nem são memorizados', () => {
    localStorage.clear()
    expect(['boleto', 'dinheiro', 'tesouraria'].every(podeVirMarcada)).toBe(true)
    expect(['pix:bradesco|ij', 'cartao', '', null, undefined].some(podeVirMarcada)).toBe(false)
    lembrarForma('ATACADAO S.A.', 'pix:bradesco|ij')
    lembrarForma('ATACADAO S.A.', 'cartao')
    expect(formaLembrada('ATACADAO S.A.')).toBeNull()
    expect(formaPadraoDoFornecedor(nota({ cnpj_emitente: '222' }), { '222': 'cartao' })).toBeNull()
    expect(formaPadraoDoFornecedor(nota({ cnpj_emitente: null }), { '222': 'boleto' })).toBeNull()
  })

  describe('nota pronta (regra 2) e financeiro', () => {
    const boletos = (...v: number[]) => v.map((valor, i) => ({ numero: String(i + 1), vencimento: '2026-11-05', valor }))

    it('resumoFinanceiro: boletos que somam o valor da nota batem; sem leitura / sem boleto / diferença não batem', () => {
      expect(resumoFinanceiro(nota({ valor_nf: 100, parcelas: boletos(50, 50) }))).toMatchObject({ lido: true, soma: 100, diferenca: 0, bate: true })
      // regra 4: parcelas iguais OU diferentes, mas a soma tem de ser IGUAL ao valor da nota, ao centavo (como o robô)
      expect(resumoFinanceiro(nota({ valor_nf: 100, parcelas: boletos(33.34, 33.33, 33.33) })).bate).toBe(true)
      expect(resumoFinanceiro(nota({ valor_nf: 100, parcelas: boletos(70, 20, 10) })).bate).toBe(true)
      expect(resumoFinanceiro(nota({ valor_nf: 100.01, parcelas: boletos(33.34, 33.33, 33.33) }))).toMatchObject({ bate: false, diferenca: -0.01 })
      expect(resumoFinanceiro(nota({ valor_nf: 100, parcelas: boletos(33.34, 33.34, 33.33) }))).toMatchObject({ bate: false, diferenca: 0.01 })
      expect(resumoFinanceiro(nota({ valor_nf: 100, parcelas: boletos(50, 49) }))).toMatchObject({ bate: false, diferenca: -1 })
      expect(resumoFinanceiro(nota({ valor_nf: 100, parcelas: [] }))).toMatchObject({ lido: true, bate: false })
      expect(resumoFinanceiro(nota({ valor_nf: 100, parcelas: null }))).toMatchObject({ lido: false, bate: false, diferenca: null })
      expect(resumoFinanceiro(nota({ valor_nf: 0.1 + 0.2, parcelas: boletos(0.3) })).bate).toBe(true)                 // sem erro de ponto flutuante
    })

    it('prontidaoDaNota: pronta só com itens associados + boletos que fecham', () => {
      const ok = nota({ valor_nf: 100, parcelas: boletos(60, 40) })
      expect(prontidaoDaNota(ok)).toEqual({ pronta: true, motivos: [], financeiro: null })
      const semProduto = nota({ valor_nf: 100, parcelas: boletos(100), itens: [{ descricao: 'X', qtd: 1, unidade_sischef: 'KG', produto_id: null }] })
      expect(prontidaoDaNota(semProduto)).toMatchObject({ pronta: false, financeiro: null })
      expect(prontidaoDaNota(semProduto).motivos).toEqual(['1 item sem produto no SisChef'])
      const painel = nota({ valor_nf: 100, parcelas: boletos(100), itens: [{ descricao: 'X', qtd: 1, unidade_sischef: 'KG', produto_id: 7, associacao: 'painel' }] })
      expect(prontidaoDaNota(painel).pronta).toBe(false) // decidido no app mas ainda não associado no SisChef
    })

    it.each([
      // regra do Ivan (07/10): com o XML por ler, a nota segue NÃO pronta, mas o motivo já diz que o que ele digitar vale (antes dizia só "próxima leitura")
      ['XML ainda não lido', null, 'Boletos ainda não lidos do arquivo da nota: se for boleto, digite as parcelas (o que você digitar vale; se o arquivo da nota trouxer boletos, eles prevalecem e o robô avisa)'],
      ['nota sem boleto (à vista)', [], 'O arquivo da nota não traz boletos: digite as parcelas ou escolha outra forma de pagamento'],
      ['boletos que não fecham', boletos(10), 'Os boletos não fecham com o valor da nota'],
    ])('prontidaoDaNota: %s não é pronta e explica', (_n, parcelas, motivo) => {
      const r = prontidaoDaNota(nota({ valor_nf: 100, parcelas }))
      expect(r).toMatchObject({ pronta: false, financeiro: motivo })
    })

    it('prontidaoDaNota: conta especial, nota pela metade e nota que voltou do robô nunca são prontas', () => {
      const b = { valor_nf: 100, parcelas: boletos(100) }
      expect(prontidaoDaNota(nota({ ...b, emitente: 'KONDO COMERCIO' })).pronta).toBe(false)
      expect(prontidaoDaNota(nota({ ...b, lancamento_estado: 'erro' })).pronta).toBe(false)
      expect(prontidaoDaNota(nota({ ...b, lancamento_estado: 'revisar', lancamento_motivo: 'total diferente' })).motivos.join(' ')).toContain('total diferente')
      expect(prontidaoDaNota(nota({ ...b, itens: [] })).pronta).toBe(false)
    })

    it('fornecedorAprendido: só com 3 ou mais notas seguidas em boleto', () => {
      const n = nota({ cnpj_emitente: '111' })
      expect(NOTAS_PARA_APRENDER).toBe(3)
      expect(fornecedorAprendido(n, { '111': 2 })).toBe(0)
      expect(fornecedorAprendido(n, { '111': 3 })).toBe(3)
      expect(fornecedorAprendido(n, { '999': 9 })).toBe(0)
      expect(fornecedorAprendido(nota({ cnpj_emitente: null }), { '111': 9 })).toBe(0)
      expect(fornecedorAprendido(n, undefined)).toBe(0)
    })
  })

  describe('parcelas digitadas (boleto cujo XML não traz as duplicatas)', () => {
    it('parseValorBr: pt-BR com milhar e vírgula; o resto é recusado', () => {
      expect(parseValorBr('1.234,56')).toBe(1234.56)
      expect(parseValorBr('1234,5')).toBe(1234.5)
      expect(parseValorBr('R$ 100')).toBe(100)
      expect(parseValorBr(' 430,20 ')).toBe(430.2)
      for (const ruim of ['', 'abc', '0', '0,00', '-5', '1,234.56', '12,345', '1.2', '1.23', '10000000,01', '1..000,00']) expect([ruim, parseValorBr(ruim)]).toEqual([ruim, null])
    })

    it('formatarValorBr: duas casas, milhar com ponto', () => {
      expect(formatarValorBr(1234.5)).toBe('1.234,50')
      expect(formatarValorBr(430.2)).toBe('430,20')
    })

    it('a regra provisória cobre a MATEUS pelo CNPJ (e só ela)', () => {
      expect(FORNECEDORES_XML_SEM_PAGAMENTO).toEqual({ '03995515011363': 'MATEUS SUPERMERCADOS' })
    })

    it('precisaDigitarParcelas: boleto sem boletos que valham — XML lido e vazio OU XML ainda não lido (regra do Ivan, 07/10)', () => {
      const n = (parcelas: NotaSefazLista['parcelas']) => nota({ parcelas })
      expect(precisaDigitarParcelas(n([]), 'boleto')).toBe(true)
      expect(precisaDigitarParcelas(n([]), 'dinheiro')).toBe(false)
      expect(precisaDigitarParcelas(n([]), 'cartao')).toBe(false)
      // XML ainda não lido: antes era false (esperava a próxima leitura); agora o Ivan digita e o que ele digitar vale
      expect(precisaDigitarParcelas(n(null), 'boleto')).toBe(true)
      expect(precisaDigitarParcelas(n(undefined), 'boleto')).toBe(true)                  // sem o campo = o mesmo que null
      expect(precisaDigitarParcelas(n(null), 'pix:bradesco|ij')).toBe(false)
      expect(precisaDigitarParcelas(n(null), 'dinheiro')).toBe(false)
      // o XML já traz boletos: eles prevalecem, nada a digitar
      expect(precisaDigitarParcelas(n([{ numero: '1', vencimento: '2026-11-05', valor: 1 }]), 'boleto')).toBe(false)
    })

    it('linhasIniciais: uma linha em branco, ou o que o Ivan já tinha digitado', () => {
      expect(linhasIniciais(nota({}))).toEqual([{ vencimento: '', valor: '' }])
      expect(linhasIniciais(nota({ parcelas_manuais: [{ vencimento: '2026-11-05', valor: 1234.5 }] }))).toEqual([{ vencimento: '2026-11-05', valor: '1.234,50' }])
    })

    describe('validarParcelasDigitadas', () => {
      const L = (vencimento: string, valor: string) => ({ vencimento, valor })
      it('fecha com o valor da nota: ok e devolve as parcelas no formato da função', () => {
        const r = validarParcelasDigitadas([L('2026-11-05', '60,00'), L('2026-11-12', '40')], 100, '2026-10-05')
        expect(r).toEqual({ ok: true, motivo: '', parcelas: [{ vencimento: '2026-11-05', valor: 60 }, { vencimento: '2026-11-12', valor: 40 }], soma: 100, falta: 0 })
      })
      it('regra 4: qualquer diferença no total, até de 1 centavo, NÃO fecha (o robô também recusa)', () => {
        expect(validarParcelasDigitadas([L('2026-11-05', '100,01')], 100, '2026-10-05')).toMatchObject({ ok: false, falta: -0.01, motivo: 'Passou 0,01 do valor da nota' })
        expect(validarParcelasDigitadas([L('2026-11-05', '99,99')], 100, '2026-10-05')).toMatchObject({ ok: false, falta: 0.01, motivo: 'Faltam 0,01 para fechar com o valor da nota' })
        expect(validarParcelasDigitadas([L('2026-11-05', '100,00')], 100, '2026-10-05').ok).toBe(true)
      })
      it('regra 4: parcelas de valores DIFERENTES fecham quando a soma é igual ao valor da nota', () => {
        const r = validarParcelasDigitadas([L('2026-11-05', '70,00'), L('2026-11-15', '20,50'), L('2026-11-25', '9,50')], 100, '2026-10-05')
        expect(r).toMatchObject({ ok: true, motivo: '', soma: 100, falta: 0 })
        expect(r.parcelas.map((p) => p.valor)).toEqual([70, 20.5, 9.5])
        // e as iguais com resto de centavo (100 / 3): 33,33 + 33,33 + 33,34
        expect(validarParcelasDigitadas([L('2026-11-05', '33,33'), L('2026-11-15', '33,33'), L('2026-11-25', '33,34')], 100, '2026-10-05').ok).toBe(true)
        expect(validarParcelasDigitadas([L('2026-11-05', '33,33'), L('2026-11-15', '33,33'), L('2026-11-25', '33,33')], 100, '2026-10-05').ok).toBe(false)
      })
      it('diz o que falta ou o que passou', () => {
        expect(validarParcelasDigitadas([L('2026-11-05', '60,00')], 100, '2026-10-05')).toMatchObject({ ok: false, falta: 40, motivo: 'Faltam 40,00 para fechar com o valor da nota' })
        expect(validarParcelasDigitadas([L('2026-11-05', '130,50')], 100, '2026-10-05')).toMatchObject({ ok: false, falta: -30.5, motivo: 'Passou 30,50 do valor da nota' })
      })
      it('linha incompleta ou inválida trava com o motivo da 1ª linha ruim', () => {
        expect(validarParcelasDigitadas([L('', '100,00')], 100, '2026-10-05').motivo).toBe('Parcela 1: informe o vencimento')
        expect(validarParcelasDigitadas([L('2026-02-30', '100,00')], 100, '2026-10-05').motivo).toBe('Parcela 1: informe o vencimento')
        expect(validarParcelasDigitadas([L('2026-11-05', '')], 100, '2026-10-05').motivo).toBe('Parcela 1: informe o valor (ex.: 1.234,56)')
        expect(validarParcelasDigitadas([L('2026-11-05', '50'), L('2026-11-12', 'x')], 100, '2026-10-05').motivo).toBe('Parcela 2: informe o valor (ex.: 1.234,56)')
        expect(validarParcelasDigitadas([L('2026-11-05', '50'), L('2026-11-12', 'x')], 100, '2026-10-05').ok).toBe(false)
      })
      it('vencimento anterior à emissão é recusado (erro de digitação de data)', () => {
        expect(validarParcelasDigitadas([L('2025-11-05', '100,00')], 100, '2026-10-05').motivo).toBe('Parcela 1: o vencimento é anterior à emissão da nota')
        expect(validarParcelasDigitadas([L('2026-10-05', '100,00')], 100, '2026-10-05').ok).toBe(true) // no dia da emissão vale
      })
      it('sem linhas ou sem valor da nota não libera', () => {
        expect(validarParcelasDigitadas([], 100, '2026-10-05')).toMatchObject({ ok: false, motivo: 'Digite ao menos uma parcela' })
        expect(validarParcelasDigitadas([L('2026-11-05', '100,00')], null, '2026-10-05')).toMatchObject({ ok: false, falta: null })
      })
    })
  })

  // Pedido do Ivan (22/10/2026): o item confirmado sai da lista do que falta e vai para o resumo dos confirmados.
  describe('itemPedeAcao: o item ainda pede algo do Ivan no painel de conferir?', () => {
    const it0 = (n: number | null, unidade: string | null, extra: Record<string, unknown> = {}) =>
      ({ descricao: `CÓD. FOR: 376611 ITEM ${n}`, qtd: 1, unidade_sischef: unidade, produto_id: null, n, ...extra })
    const dec = (unidade: string | null, extra: Record<string, unknown> = {}) => ({ produto_id: 5, produto_nome: 'PRODUTO 5', unidade, ...extra })
    const pede = (n: NotaSefazLista) => n.itens.map((i) => itemPedeAcao(n, i))

    it('sem produto e sem decisão do app → pede (falta escolher o produto); item sem número na nota também (não há como decidir no app)', () => {
      expect(pede(nota({ itens: [it0(1, 'UN'), it0(null, 'UN')] }))).toEqual([true, true])
    })

    it('decisão completa do app (unidades iguais) → confirmado, não pede; "decidido no app" (associacao painel) segue a mesma regra', () => {
      expect(pede(nota({ itens: [it0(1, 'UN')], associacoes_app: { '1': dec('un') } }))).toEqual([false])
      expect(pede(nota({ itens: [it0(1, 'UN', { produto_id: 55, associacao: 'painel' })], associacoes_app: { '1': dec('un') } }))).toEqual([false])
      expect(pede(nota({ itens: [it0(1, 'UN', { produto_id: 55, associacao: 'painel' })] }))).toEqual([true])      // decidido no painel mas sem a decisão gravada: ainda falta
    })

    it('decisão sem a conversão obrigatória (nota em UN, produto em KG, CT ou PCT) → ainda pede; com a conversão → confirmado', () => {
      for (const un of ['kg', 'ct', 'pct']) {
        expect(pede(nota({ itens: [it0(1, 'UN')], associacoes_app: { '1': dec(un) } }))).toEqual([true])
        expect(pede(nota({ itens: [it0(1, 'UN')], associacoes_app: { '1': dec(un, { conversao: 0 }) } }))).toEqual([true])       // zero não é conversão
        expect(pede(nota({ itens: [it0(1, 'UN')], associacoes_app: { '1': dec(un, { conversao: 2 }) } }))).toEqual([false])
      }
    })

    it('produto só "opcional" (nota em KG, produto "un" na lista) → a decisão basta: não pede', () => {
      expect(pede(nota({ itens: [it0(1, 'KG')], associacoes_app: { '1': dec('un') } }))).toEqual([false])
    })

    it('já associado no SisChef (✓) → confirmado; só volta a pedir quando o robô parou com UN DIFERE nesse item e ninguém informou a conversão', () => {
      const assoc = (extra: Record<string, unknown> = {}) => it0(3, 'UN', { produto_id: 77, associacao: 'sischef', ...extra })
      expect(pede(nota({ itens: [assoc()] }))).toEqual([false])
      const parou = { lancamento_estado: 'revisar', lancamento_motivo: 'parou antes de gerar o pedido (nada lançado): UN DIFERE sem conversão na tela: CÓD. FOR 376611 (no app, informe a conversão)' } as Partial<NotaSefazLista>
      expect(pede(nota({ itens: [assoc()], ...parou }))).toEqual([true])
      const informada = { '3': { produto_id: 77, produto_nome: 'P', unidade: null, conversao: 2, origem: 'sischef' } }
      expect(pede(nota({ itens: [assoc()], associacoes_app: informada, ...parou }))).toEqual([false])                    // informou: sai da lista do que falta
    })
  })
})

describe('fardo "SIX PACK" e itens no mesmo produto (Mateus NF 90049, 28/10/2026)', () => {
  const COCA = 1836982
  const dec = (id: number, nome: string, conversao: number | null = null) => ({ produto_id: id, produto_nome: nome, unidade: 'un', origem: 'lista', por: 'ivan@spazio.invalid', em: '2026-10-27T18:35:53Z', conversao })
  const six = (extra: Partial<NotaSefazLista> = {}) => nota({
    itens: [
      { n: 1, descricao: 'CÓD. FOR: 420713 REFRIG COCA COLA LT SIX PACK 350ML', qtd: 6, unidade_sischef: 'UN', produto_id: null },
      { n: 6, descricao: 'CÓD. FOR: 456548 REFRIG FANTA LAR SIX PACK 350ML', qtd: 2, unidade_sischef: 'UN', produto_id: null },
    ],
    associacoes_app: { '1': dec(COCA, 'COCA COLA 350 ML'), '6': dec(COCA, 'COCA COLA 350 ML') },
    ...extra,
  })

  it('decisão sem a conversão em item SIX PACK (UN × UN) é INCOMPLETA: trava o Lançar com o motivo do nome', () => {
    const n = six()
    expect(pendenciasParaLancar(n).map((p) => p.n)).toEqual([1, 6])
    expect(pendenciasParaLancar(n)[0].falta).toBe('o nome da nota diz SIX PACK: informe quantas unidades do produto tem 1 UN da nota (6; se o produto já é o fardo inteiro, digite 1)')
    expect(bloqueiosDaNota(n)).toEqual([AVISO_FALTA_CONVERSAO])
    expect(itemPedeAcao(n, n.itens[0])).toBe(true)
    expect(associacoesPeloRobo(n)).toEqual([])
  })

  it('com a conversão informada (6, ou 1 = o produto já é o fardo) a decisão vale e o robô recebe o número', () => {
    const n = six({ associacoes_app: { '1': dec(COCA, 'COCA COLA 350 ML', 6), '6': dec(2722189, 'FANTA LARANJA 350 ML', 1) } })
    expect(pendenciasParaLancar(n)).toEqual([])
    expect(bloqueiosDaNota(n)).toEqual([])
    expect(associacoesPeloRobo(n).map((a) => [a.n, a.produto_id, a.conversao])).toEqual([[1, COCA, 6], [6, 2722189, 1]])
  })

  it('nome sem SIX PACK em UN × UN segue como sempre: decisão sem número vale', () => {
    const n = nota({
      itens: [{ n: 3, descricao: 'CÓD. FOR: 515972 CHOC LACTA BIS ORIGINAL PACK 302,4G', qtd: 15, unidade_sischef: 'UN', produto_id: null }],
      associacoes_app: { '3': dec(3476455, 'CHOCOLATE BIS ORIGINAL - INSUMOS') },
    })
    expect(pendenciasParaLancar(n)).toEqual([])
    expect(bloqueiosDaNota(n)).toEqual([])
  })

  it('itensNoMesmoProduto: dois itens da decisão do app no mesmo produto viram um aviso, na ordem da nota', () => {
    expect(itensNoMesmoProduto(six())).toEqual([{ produto_id: COCA, nome: 'COCA COLA 350 ML', itens: [1, 6] }])
  })

  it('itensNoMesmoProduto: item que já vem associado do SisChef conta com o produto dele, junto com o da decisão', () => {
    const n = nota({
      itens: [
        { n: 1, descricao: 'COCA 350', qtd: 6, unidade_sischef: 'UN', produto_id: COCA, produto_nome: 'COCA COLA 350 ML', associacao: 'sischef' },
        { n: 2, descricao: 'COCA 350 OUTRA', qtd: 2, unidade_sischef: 'UN', produto_id: null },
        { n: 3, descricao: 'OUTRO', qtd: 2, unidade_sischef: 'UN', produto_id: 99, produto_nome: 'OUTRO PRODUTO', associacao: 'sischef' },
      ],
      associacoes_app: { '2': dec(COCA, 'COCA COLA 350 ML', 6) },
    })
    expect(itensNoMesmoProduto(n)).toEqual([{ produto_id: COCA, nome: 'COCA COLA 350 ML', itens: [1, 2] }])
  })

  it('itensNoMesmoProduto: cada item no seu produto, item sem número e item sem decisão não geram aviso', () => {
    expect(itensNoMesmoProduto(six({ associacoes_app: { '1': dec(COCA, 'COCA COLA 350 ML', 6), '6': dec(2722189, 'FANTA LARANJA 350 ML', 6) } }))).toEqual([])
    expect(itensNoMesmoProduto(six({ associacoes_app: {} }))).toEqual([])
    const semNumero = nota({ itens: [{ descricao: 'A', qtd: 1, unidade_sischef: 'UN', produto_id: 5, associacao: 'sischef' }, { descricao: 'B', qtd: 1, unidade_sischef: 'UN', produto_id: 5, associacao: 'sischef' }] })
    expect(itensNoMesmoProduto(semNumero)).toEqual([])
  })
})

// Aviso de lista parada (12/12/2026): a leitura do robô falhou um dia inteiro e o app continuou mostrando nota já lançada, sem avisar.
describe('lista parada', () => {
  const em = (belem: string) => new Date(`${belem}:00-03:00`)
  const iso = (belem: string) => em(belem).toISOString()
  it('em dia: a última leitura cobre o último horário (07h55, 12h55, 17h55, com 1 hora de folga)', () => {
    expect(listaParadaDesde(iso('2026-12-11T12:57'), em('2026-12-11T18:30'))).toBeNull() // a das 17h55 ainda está na folga
    expect(listaParadaDesde(iso('2026-12-11T17:58'), em('2026-12-12T08:30'))).toBeNull() // de madrugada vale a da véspera
    expect(listaParadaDesde(iso('2026-12-12T16:35'), em('2026-12-12T17:00'))).toBeNull() // leitura pedida à mão
  })
  it('parada: passou um horário (mais a folga) sem leitura', () => {
    expect(listaParadaDesde(iso('2026-12-11T12:57'), em('2026-12-11T19:00'))).toBe(iso('2026-12-11T12:57'))
    expect(listaParadaDesde(iso('2026-12-11T17:58'), em('2026-12-12T09:00'))).toBe(iso('2026-12-11T17:58'))
  })
  it('sem registro de leitura não acusa nada', () => {
    expect(listaParadaDesde(null, em('2026-12-12T09:00'))).toBeNull()
  })
})
