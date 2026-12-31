import { PGlite } from '@electric-sql/pglite'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

// Base e ordem das migrations da Fase 2 (desenho DESIGN-fase-2.md, §1.3 passo 1 e §10.3, X1 e X2).
//
// A BASE é 1A + 1B (o commit 74508da). Cada bloco da Fase 2 (E1, D1, C1, D2, B, A, C2, limpeza da C)
// acrescenta:
//   - o nome do arquivo da migration nova em ORDEM_ESPERADA, na ordem de aplicação (§8.2);
//   - em X2, os hashes de base do cabeçalho `-- base: <função>=<sha256>` das funções que ele reescreve
//     (tabela §8.4) e, para o E1 e a D1, a checagem de que o md5(prosrc) das funções existentes não muda.
// E1 (20261015000001_economia) já entrou: não reescreve nenhuma função da 1B (X2 do md5).

const AQUI = dirname(fileURLToPath(import.meta.url))
const MIGRATIONS = join(AQUI, '../../supabase/migrations')

// A migration de storage só existe no Supabase (igual ao filtro de tests/db/banco.ts): não entra no pglite.
function arquivosNoDisco(): string[] {
  return readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith('.sql') && !f.includes('storage'))
    .sort()
}

// Ordem de aplicação (§8.2), sem a de storage. A Fase 2 acrescenta os nomes novos ao fim, em ordem:
// ...20261015000001_economia (E1), ...20261015000002_recebimento_nfe (D1), ...20261029000001_cadastros (C1),
// ...20261029000002_falta_definitiva (D2), ...20261104000001_ia_leitura (B), ...20261126000001_cadastros_regras (C2).
// A A (...20261111000001_cotacao_cruzada) e a limpeza (...20261203000001) ainda não estão no disco.
const BASE = [
  '20260922000001_esquema.sql',
  '20260922000002_rpc.sql',
  '20260922000004_ajustes.sql',
  '20260922000005_cancelar_idempotente.sql',
  '20260928000001_selos.sql',
  '20261001000001_cotacao.sql',
]
const E1 = '20261015000001_economia.sql'
const D1 = '20261015000002_recebimento_nfe.sql'
const C1 = '20261029000001_cadastros.sql'
const D2 = '20261029000002_falta_definitiva.sql'
const B = '20261104000001_ia_leitura.sql'
const C2 = '20261126000001_cadastros_regras.sql'
// Fase 3 (lançar a NF-e pelo App): a coluna da trava (lancamento_em) e a forma de pagamento + estado do disparo.
const F3A = '20261205000001_nfe_lancamento.sql'
const F3B = '20261206000001_nfe_lancar.sql'
const F3C = '20261207000001_nfe_parcelas.sql'
const F3D = '20261208000001_nfe_parcelas_manuais.sql'
const F3E = '20261209000001_nfe_descartar.sql'
const F3F = '20261210000001_nfe_associacao_app.sql'
const F3G = '20261211000001_produto_busca.sql' // palavras-chave e nome corrigido dos produtos (caixa de associação)
const F3H = '20261211000002_produto_busca_ocultar.sql' // produto de receita (não é de compra) some da caixa de associação
const F3I = '20261212000001_nfe_associacao_conversao.sql' // etapa 2 da associação: a decisão do app ganha a conversão de unidade (cot_nfe_associar c/ 4 parâmetros)
const F3J = '20261213000001_nfe_conversao_item_associado.sql' // conversão de unidade para item que já vem associado no SisChef com UN DIFERE (cot_nfe_converter_item)
const F3K = '20261214000001_produto_planilha.sql' // a unidade de cada produto vem da planilha do Ivan (produto_planilha)
const F3L = '20261215000001_nfe_associar_unidade_planilha.sql' // a unidade da decisão do app vem da planilha do Ivan (cot_nfe_associar)
const F3O = '20261218000001_nfe_frete.sql' // frete da nota fiscal (cot_nfe.frete_valor / frete_tipo)
const F3P = '20261220000001_produto_cadastro.sql' // cadastro de produto novo pelo app (produto_cadastro + produto_cadastro_concluir)
const F3Q = '20261221000001_produto_cadastro_correcoes.sql' // correções da revisão nº 2 (14/10): reescreve SÓ produto_cadastro_concluir (a F3P já está em produção)
const F3R = '20261222000001_unidades_ct_pct.sql' // a lista do app aceita produtos em CT e PCT (22/10): troca o check de produto_planilha.unidade e reescreve SÓ produto_cadastro_concluir (a F3Q já está em produção)
const F3S = '20261223000001_nfe_aprendizado.sql' // memória de embalagem das notas fiscais (29/10/2026): nfe_aprendizado + nfe_aprendizado_ler/gravar (só cria; as 2 funções são do robô, para anon)
const F3U = '20261225000001_cupom_excluir.sql' // excluir cupom e compra avulsa (03/11/2026): estado EXCLUIDO + cupom_excluir/cupom_restaurar (só cria as 2 funções e mexe no CHECK e nas colunas de cupom; são do admin, para authenticated)
const F3V = '20261226000001_cupom_outra_compra.sql' // compra repetida, E5 (05/11/2026): só acrescenta 2 colunas em cupom (outra_compra_ok_em/por, a decisão "é outra compra" do Ivan); nenhuma função nem tabela nova
const F3W = '20261227000001_compra_historico.sql' // histórico de compras do SisChef (11/11/2026): compra_historico_produto + compra_historico + compra_historico_gravar (só cria; a gravação é do robô, para anon)
const F3X = '20261228000001_compra_contagem.sql' // contagem da prateleira da lista da semana (11/11/2026): compra_contagem + compra_contagem_salvar (só cria; a função é do app, para authenticated)
const F3Y = '20261229000001_sugestoes_estruturadas_do_robo.sql' // sugestões estruturadas do robô (14/11/2026): colunas cot_nfe.lancamento_sugestoes e cupom.sugestoes + cot_nfe_marcar_estado lê p->'sugestoes' (só acrescenta; sem 3º parâmetro)
const F3Z = '20261230000001_produto_lembrado_por_fornecedor.sql' // produto lembrado por fornecedor (14/11/2026): cot_nfe_produto_lembrado coluna cot_nfe.lembrado_recusado + cot_nfe_produto_lembrado, cot_nfe_associar_lembrado e cot_nfe_recusar_lembrado (só cria; funções do admin, para authenticated)
const F3ZA = '20261231000001_produto_lembrado_embalagem.sql' // produto lembrado, correções da revisão de 15/11/2026: assinatura da descrição da embalagem, notas pela metade fora da memória, unidade única, recusa validada (só create or replace das 3 funções + 1 função interna)
const F3ZB = '20261231000002_cardapio_levantamentos_sugestoes.sql' // levantamento de cardápio de concorrente (12-13/11/2026, já na produção; arquivo entrou em 16/11): cardapio_levantamentos + cardapio_sugestoes, só do service_role (robô e backup)
const F3ZC = '20261231000003_nfe_retencao_nao_apaga_o_que_foi_usado.sql' // retenção de cot_nfe corrigida (19/11/2026): a limpeza de 30 dias não apaga mais a nota lançada, descartada ou trabalhada (só create or replace de cot_nfe_sincronizar)
const F3ZD = '20261231000004_nfe_trocar_produto_do_item_associado.sql' // OR-16 (28/12/2026): trocar o produto de um item que o SisChef já associou (só cria cot_nfe_trocar_produto; admin, para authenticated)
const F3T = '20261224000001_nfe_aprendizado_esquecer.sql' // memória de embalagem, fase 2 (29/10/2026): nfe_aprendizado_esquecer, o "Esquecer" do app (só cria a função; é do admin, para authenticated)
const F3N = '20261217000001_fornecedor_cadastro.sql' // cadastro de fornecedor pelo app (fornecedor_cadastro, fornecedor_app)
const F3M = '20261216000001_produto_planilha_descricao.sql' // produto acrescentado pela planilha (descrição) entra na lista de insumos e em cot_nfe_associar
// A C1 entra entre a D1 e a D2 (nome 29-01 < 29-02); a C2 vem depois da B; as da Fase 3 são as últimas por nome.
const ATE_D1 = [...BASE, E1, D1]
const ATE_C1 = [...BASE, E1, D1, C1]
const ANTES_DE_B = [...BASE, E1, D1, C1, D2]
const ANTES_DE_C2 = [...BASE, E1, D1, C1, D2, B]
const F3ZE = '20261231000005_leitura_nota_foto_limite.sql' // OR-28 (30/12/2026): teto diário de leituras da nota por foto (tabela nota_foto_leitura + nota_foto_reservar; admin)
const ORDEM_ESPERADA = [...BASE, E1, D1, C1, D2, B, C2, F3A, F3B, F3C, F3D, F3E, F3F, F3G, F3H, F3I, F3J, F3K, F3L, F3M, F3N, F3O, F3P, F3Q, F3R, F3S, F3T, F3U, F3V, F3W, F3X, F3Y, F3Z, F3ZA, F3ZB, F3ZC, F3ZD, F3ZE]

// Retrato do esquema da base (1A + 1B). Cresce a cada bloco que cria tabela ou view.
const TABELAS_ESPERADAS = [
  'cardapio_levantamentos', // levantamento de cardápio de concorrente (só service_role)
  'cardapio_sugestoes', // as fichas do levantamento (só service_role)
  'compra_contagem', // contagem da prateleira da lista da semana
  'compra_historico', // histórico de compras do SisChef (as últimas compras de cada produto)
  'compra_historico_produto', // o produto do SisChef desse histórico
  'compras',
  'compras_itens',
  'cot_avisos',
  'cot_cadastros_aplicados',
  'cot_catalogo',
  'cot_categorias',
  'cot_codigos',
  'cot_cotacoes',
  'cot_envios',
  'cot_fator_descartes', // C2
  'cot_feriados',
  'cot_fornecedores',
  'cot_fornecedores_cnpj',
  'cot_ia_config',
  'cot_itens',
  'cot_leituras_ia',
  'cot_limites',
  'cot_nfe',
  'cot_nfe_leituras',
  'cot_pedidos',
  'cot_pedidos_acomp',
  'cot_produto_busca', // Fase 3: palavras-chave e nome corrigido dos produtos
  'cot_recebimentos',
  'cot_vendedores',
  'cupom', // tabela do robô do cupom (copiada no shim): só as funções cupom_excluir/cupom_restaurar do app mexem nela
  'fornecedor_app', // nome fantasia por CNPJ, só do app
  'fornecedor_cadastro', // pedidos de cadastro de fornecedor no SisChef feitos pelo app
  'historico_alteracoes',
  'itens_semana',
  'lista_regras', // C2
  'nfe_aprendizado', // memória de embalagem das notas fiscais (fornecedor + código na nota + unidade → produto e fator)
  'nota_foto_leitura', // OR-28: uma linha por leitura da nota por foto (teto diário da IA; só admin lê)
  'produto_cadastro', // pedidos de cadastro de produto novo no SisChef feitos pelo app
  'produto_planilha', // a unidade do SisChef de cada produto, da planilha do Ivan
  'semanas',
  'usuarios',
]
const VIEWS_ESPERADAS = ['cot_conferencia', 'cot_desempenho', 'cot_economia', 'cot_economia_linhas',
  'cot_historico_itens', 'cot_historico_semanas', 'cot_ia_uso', 'cot_itens_admin', 'cot_resumo'] // C2 acrescenta as duas de histórico

const shim = () => readFileSync(join(AQUI, 'shim-supabase.sql'), 'utf8')
const migration = (f: string) => readFileSync(join(MIGRATIONS, f), 'utf8')

async function tabelas(db: PGlite): Promise<string[]> {
  const r = await db.query<{ table_name: string }>(
    `select table_name from information_schema.tables
       where table_schema = 'public' and table_type = 'BASE TABLE' order by table_name`,
  )
  return r.rows.map((x) => x.table_name)
}
async function views(db: PGlite): Promise<string[]> {
  const r = await db.query<{ table_name: string }>(
    `select table_name from information_schema.tables
       where table_schema = 'public' and table_type = 'VIEW' order by table_name`,
  )
  return r.rows.map((x) => x.table_name)
}

/** Mapa assinatura → md5(prosrc) de toda função de public (para conferir que uma migration não reescreve). */
async function md5Funcoes(db: PGlite): Promise<Map<string, string>> {
  const r = await db.query<{ f: string; h: string }>(
    `select regexp_replace(p.oid::regprocedure::text, '\\s', '', 'g') as f, md5(p.prosrc) as h
       from pg_proc p where p.pronamespace = 'public'::regnamespace`,
  )
  return new Map(r.rows.map((x) => [x.f, x.h]))
}

/** O corpo (prosrc) de uma função de public pela assinatura, como está gravado. */
async function prosrc(db: PGlite, assinatura: string): Promise<string> {
  const r = await db.query<{ s: string }>(
    `select p.prosrc as s from pg_proc p
       where p.pronamespace = 'public'::regnamespace
         and regexp_replace(p.oid::regprocedure::text, '\\s', '', 'g') = $1`,
    [assinatura],
  )
  return r.rows[0]?.s ?? ''
}

describe('Fase 2 — base e ordem das migrations', () => {
  it('X1: aplica a base em ordem no pglite sem erro e o esquema bate', async () => {
    // Nenhuma migration foi acrescentada sem entrar na ordem esperada (senão o bloco a esqueceu).
    expect(arquivosNoDisco()).toEqual(ORDEM_ESPERADA)

    const db = new PGlite()
    try {
      await db.exec(shim())
      for (const f of ORDEM_ESPERADA) {
        await db.exec(migration(f)) // db.exec rejeita se a migration tiver erro de SQL
      }
      expect(await tabelas(db)).toEqual(TABELAS_ESPERADAS)
      expect(await views(db)).toEqual(VIEWS_ESPERADAS)
    } finally {
      await db.close()
    }
  })

  it('X2: nenhuma migration referencia objeto ainda não criado', async () => {
    // Aplica uma por uma, em ordem. Se uma migration referenciar um objeto que só é criado por outra
    // mais nova, o db.exec dela quebra aqui, apontando o arquivo.
    const db = new PGlite()
    try {
      await db.exec(shim())
      for (const f of ORDEM_ESPERADA) {
        try {
          await db.exec(migration(f))
        } catch (e) {
          throw new Error(`migration fora de ordem ou referenciando objeto ainda não criado: ${f}\n${(e as Error).message}`)
        }
      }
    } finally {
      await db.close()
    }
  })

  it('X2: o E1 não reescreve nenhuma função da 1B (md5(prosrc) igual antes e depois)', async () => {
    const db = new PGlite()
    try {
      await db.exec(shim())
      for (const f of BASE) await db.exec(migration(f))
      const antes = await md5Funcoes(db)
      await db.exec(migration(E1))
      const depois = await md5Funcoes(db)
      // toda função que existia antes do E1 continua com o mesmo corpo (o E1 só cria objetos novos)
      for (const [nome, hash] of antes) {
        expect([nome, depois.get(nome)]).toEqual([nome, hash])
      }
    } finally {
      await db.close()
    }
  })

  it('X2 (D1): a migration de recebimento/NF-e não reescreve nenhuma função da 1B/E1 (md5 igual)', async () => {
    const db = new PGlite()
    try {
      await db.exec(shim())
      for (const f of [...BASE, E1]) await db.exec(migration(f))
      const antes = await md5Funcoes(db)
      await db.exec(migration(D1))
      const depois = await md5Funcoes(db)
      // toda função que existia antes da D1 continua com o mesmo corpo (a D1 só cria objetos novos)
      for (const [nome, hash] of antes) {
        expect([nome, depois.get(nome)]).toEqual([nome, hash])
      }
    } finally {
      await db.close()
    }
  })

  const COT_MARCAS = 'cot_marcas(bigint)'
  it('X2 (D2): a migration da falta definitiva reescreve SÓ a cot_marcas (partindo da versão da 1B)', async () => {
    const db = new PGlite()
    try {
      await db.exec(shim())
      for (const f of ATE_D1) await db.exec(migration(f))
      const antes = await md5Funcoes(db)
      await db.exec(migration(D2))
      const depois = await md5Funcoes(db)
      // toda função de antes, menos a cot_marcas, continua com o corpo idêntico
      for (const [nome, hash] of antes) {
        if (nome === COT_MARCAS) continue
        expect([nome, depois.get(nome)]).toEqual([nome, hash])
      }
      // a cot_marcas muda
      expect(depois.get(COT_MARCAS)).not.toEqual(antes.get(COT_MARCAS))
    } finally {
      await db.close()
    }
  })

  // md5Funcoes/prosrc usam oid::regprocedure::text, que omite o schema public quando ele está no search_path.
  const COT_RESPONDER = 'cot_responder_admin(bigint,uuid,jsonb,jsonb,text)'

  it('X2 (B): a migration da IA reescreve SÓ cot_responder_admin, e só a lista de origens (B.6.1)', async () => {
    const db = new PGlite()
    try {
      await db.exec(shim())
      for (const f of ANTES_DE_B) await db.exec(migration(f))
      const antes = await md5Funcoes(db)
      const corpoAntes = await prosrc(db, COT_RESPONDER)
      await db.exec(migration(B))
      const depois = await md5Funcoes(db)
      const corpoDepois = await prosrc(db, COT_RESPONDER)

      // toda função de antes, menos a cot_responder_admin, continua com o corpo idêntico
      for (const [nome, hash] of antes) {
        if (nome === COT_RESPONDER) continue
        expect([nome, depois.get(nome)]).toEqual([nome, hash])
      }
      // a cot_responder_admin muda; a única diferença é o 'ivan_ia' a mais na lista de origens (fim de linha CRLF/LF
      // não conta: não muda o comportamento da função)
      const semCr = (s: string) => s.replace(/\r/g, '')
      expect(semCr(corpoDepois)).not.toEqual(semCr(corpoAntes))
      expect(semCr(corpoDepois).replace(", 'ivan_ia'", '')).toEqual(semCr(corpoAntes))
    } finally {
      await db.close()
    }
  })

  it('X2 (C1): a migration dos cadastros no App não reescreve nenhuma função da 1A/1B/E1/D1 (só cria)', async () => {
    const db = new PGlite()
    try {
      await db.exec(shim())
      for (const f of ATE_D1) await db.exec(migration(f))
      const antes = await md5Funcoes(db)
      await db.exec(migration(C1))
      const depois = await md5Funcoes(db)
      // toda função que existia antes da C1 continua com o mesmo corpo (a C1 só acrescenta objetos)
      for (const [nome, hash] of antes) {
        expect([nome, depois.get(nome)]).toEqual([nome, hash])
      }
    } finally {
      await db.close()
    }
  })

  // md5Funcoes/prosrc usam oid::regprocedure::text, que omite o schema public quando ele está no search_path.
  const REESCRITAS_C2 = ['importar_semana(jsonb)', 'cot_exportar_cadastros()', 'cot_produtos_cadastro()']
  it('X2 (C2): a última migration reescreve SÓ importar_semana, cot_exportar_cadastros e cot_produtos_cadastro', async () => {
    const db = new PGlite()
    try {
      await db.exec(shim())
      for (const f of ANTES_DE_C2) await db.exec(migration(f))
      const antes = await md5Funcoes(db)
      await db.exec(migration(C2))
      const depois = await md5Funcoes(db)
      // toda função de antes, menos as três reescritas, continua com o corpo idêntico
      for (const [nome, hash] of antes) {
        if (REESCRITAS_C2.includes(nome)) continue
        expect([nome, depois.get(nome)]).toEqual([nome, hash])
      }
      // as três mudam
      for (const nome of REESCRITAS_C2) {
        expect([nome, depois.get(nome)]).not.toEqual([nome, antes.get(nome)])
      }
    } finally {
      await db.close()
    }
  })

  // A F3P já está em produção: a F3Q só pode trocar o CORPO da produto_cadastro_concluir (mesma assinatura, mesmas permissões, security definer com
  // search_path = public) e acrescentar a coluna ultimo_disparo_em (D3), e tem de poder ser reaplicada sem efeito.
  const CONCLUIR = 'produto_cadastro_concluir(uuid,text,bigint,text,text,text,jsonb)'
  it('X2 (F3Q): as correções reescrevem SÓ produto_cadastro_concluir (mesma assinatura e permissões), só acrescentam ultimo_disparo_em, e reaplicá-las não muda nada', async () => {
    const db = new PGlite()
    const atributos = async () => (await db.query<{ acl: string; definer: boolean; config: string[] | null }>(
      `select proacl::text as acl, prosecdef as definer, proconfig as config from pg_proc where oid = 'public.${CONCLUIR}'::regprocedure`)).rows[0]
    const colunas = async () => (await db.query<{ c: string; tipo: string; nulo: string; padrao: string | null }>(
      `select column_name as c, data_type as tipo, is_nullable as nulo, column_default as padrao from information_schema.columns
        where table_schema = 'public' and table_name = 'produto_cadastro' order by ordinal_position`)).rows
    const permissoesDaTabela = async () => (await db.query<{ acl: string }>(`select relacl::text as acl from pg_class where oid = 'public.produto_cadastro'::regclass`)).rows[0]
    try {
      await db.exec(shim())
      for (const f of ORDEM_ESPERADA.slice(0, ORDEM_ESPERADA.indexOf(F3Q))) await db.exec(migration(f))
      const antes = await md5Funcoes(db)
      const atributosAntes = await atributos()
      const colunasAntes = await colunas()
      const tabelaAntes = await permissoesDaTabela()
      await db.exec(migration(F3Q))
      const depois = await md5Funcoes(db)
      // D3: só a coluna nova, no fim; as de antes ficam iguais; as permissões da tabela também
      const colunasDepois = await colunas()
      expect(colunasDepois.slice(0, colunasAntes.length)).toEqual(colunasAntes)
      expect(colunasDepois.slice(colunasAntes.length)).toEqual([{ c: 'ultimo_disparo_em', tipo: 'timestamp with time zone', nulo: 'NO', padrao: 'now()' }])
      expect(await permissoesDaTabela()).toEqual(tabelaAntes)
      // toda função de antes, menos a concluir, continua com o corpo idêntico; nenhuma função nova nem sumida (a assinatura é a mesma)
      for (const [nome, hash] of antes) {
        if (nome === CONCLUIR) continue
        expect([nome, depois.get(nome)]).toEqual([nome, hash])
      }
      expect([...depois.keys()].sort()).toEqual([...antes.keys()].sort())
      expect(depois.get(CONCLUIR)).not.toEqual(antes.get(CONCLUIR))
      // as mesmas permissões e atributos: só a service_role executa; security definer com search_path = public
      expect(await atributos()).toEqual(atributosAntes)
      expect(atributosAntes).toMatchObject({ definer: true, config: ['search_path=public'] })
      for (const [papel, pode] of [['anon', false], ['authenticated', false], ['service_role', true]] as const) {
        const r = await db.query<{ ok: boolean }>(`select has_function_privilege($1, 'public.${CONCLUIR}', 'execute') as ok`, [papel])
        expect([papel, r.rows[0].ok]).toEqual([papel, pode])
      }
      // reaplicar (idempotente): nada muda
      await db.exec(migration(F3Q))
      expect(await md5Funcoes(db)).toEqual(depois)
      expect(await atributos()).toEqual(atributosAntes)
      expect(await colunas()).toEqual(colunasDepois)
      expect(await permissoesDaTabela()).toEqual(tabelaAntes)
    } finally {
      await db.close()
    }
  })

  // A F3Q já está em produção: a F3R só pode (1) trocar a regra de produto_planilha.unidade (KG, UN, CT, PCT), sem mexer nas outras regras, colunas nem permissões da
  // tabela, e (2) trocar o CORPO da produto_cadastro_concluir (mesma assinatura, mesmas permissões, security definer com search_path = public); e pode ser reaplicada sem efeito.
  it('X3 (F3R): CT e PCT só trocam a regra da unidade da planilha e o corpo de produto_cadastro_concluir (mesma assinatura e permissões), e reaplicar não muda nada', async () => {
    const db = new PGlite()
    const atributos = async () => (await db.query<{ acl: string; definer: boolean; config: string[] | null }>(
      `select proacl::text as acl, prosecdef as definer, proconfig as config from pg_proc where oid = 'public.${CONCLUIR}'::regprocedure`)).rows[0]
    const regras = async () => (await db.query<{ nome: string; def: string }>(
      `select conname as nome, pg_get_constraintdef(oid) as def from pg_constraint where conrelid = 'public.produto_planilha'::regclass order by conname`)).rows
    const colunas = async () => (await db.query<{ c: string; tipo: string; nulo: string; padrao: string | null }>(
      `select column_name as c, data_type as tipo, is_nullable as nulo, column_default as padrao from information_schema.columns
        where table_schema = 'public' and table_name = 'produto_planilha' order by ordinal_position`)).rows
    const permissoesDaTabela = async () => (await db.query<{ acl: string }>(`select relacl::text as acl from pg_class where oid = 'public.produto_planilha'::regclass`)).rows[0]
    try {
      await db.exec(shim())
      for (const f of ORDEM_ESPERADA.slice(0, ORDEM_ESPERADA.indexOf(F3R))) await db.exec(migration(f))
      const antes = await md5Funcoes(db)
      const atributosAntes = await atributos()
      const regrasAntes = await regras()
      const colunasAntes = await colunas()
      const tabelaAntes = await permissoesDaTabela()
      expect(regrasAntes.find((r) => r.nome === 'produto_planilha_unidade_check')?.def).toMatch(/'KG'::text, 'UN'::text\]/)       // antes: só KG e UN
      await db.exec(migration(F3R))
      const depois = await md5Funcoes(db)
      // (1) a tabela: só a regra da unidade muda (agora KG, UN, CT, PCT); as outras regras, as colunas e as permissões ficam iguais
      const regrasDepois = await regras()
      expect(regrasDepois.map((r) => r.nome)).toEqual(regrasAntes.map((r) => r.nome))
      for (const r of regrasDepois) {
        if (r.nome === 'produto_planilha_unidade_check') continue
        expect([r.nome, r.def]).toEqual([r.nome, regrasAntes.find((a) => a.nome === r.nome)?.def])
      }
      const regraDaUnidade = regrasDepois.find((r) => r.nome === 'produto_planilha_unidade_check')?.def ?? ''
      for (const u of ['KG', 'UN', 'CT', 'PCT']) expect(regraDaUnidade, u).toContain(`'${u}'`)
      expect(await colunas()).toEqual(colunasAntes)
      expect(await permissoesDaTabela()).toEqual(tabelaAntes)
      // (2) toda função de antes, menos a concluir, continua com o corpo idêntico; nenhuma função nova nem sumida (a assinatura é a mesma)
      for (const [nome, hash] of antes) {
        if (nome === CONCLUIR) continue
        expect([nome, depois.get(nome)]).toEqual([nome, hash])
      }
      expect([...depois.keys()].sort()).toEqual([...antes.keys()].sort())
      expect(depois.get(CONCLUIR)).not.toEqual(antes.get(CONCLUIR))
      // as mesmas permissões e atributos: só a service_role executa; security definer com search_path = public
      expect(await atributos()).toEqual(atributosAntes)
      expect(atributosAntes).toMatchObject({ definer: true, config: ['search_path=public'] })
      for (const [papel, pode] of [['anon', false], ['authenticated', false], ['service_role', true]] as const) {
        const r = await db.query<{ ok: boolean }>(`select has_function_privilege($1, 'public.${CONCLUIR}', 'execute') as ok`, [papel])
        expect([papel, r.rows[0].ok]).toEqual([papel, pode])
      }
      // reaplicar (idempotente): nada muda
      await db.exec(migration(F3R))
      expect(await md5Funcoes(db)).toEqual(depois)
      expect(await atributos()).toEqual(atributosAntes)
      expect(await regras()).toEqual(regrasDepois)
      expect(await colunas()).toEqual(colunasAntes)
      expect(await permissoesDaTabela()).toEqual(tabelaAntes)
    } finally {
      await db.close()
    }
  })

  // A F3S só CRIA (a tabela nfe_aprendizado e as 2 funções do robô): nenhuma função de antes muda de corpo nem de permissão (o que pegaria um `revoke ... on all functions`
  // esquecido), nenhuma tabela de antes muda de permissão, e as 2 funções novas nascem só para o anon (o robô, com o segredo): nem authenticated nem o público.
  it('X2 (F3S): a memória de embalagem das NF-e só cria — nada de antes muda de corpo nem de permissão; as 2 funções novas são só do anon', async () => {
    const db = new PGlite()
    const funcoes = async () => (await db.query<{ f: string; h: string; acl: string | null }>(
      `select regexp_replace(p.oid::regprocedure::text, '\\s', '', 'g') as f, md5(p.prosrc) as h, p.proacl::text as acl
         from pg_proc p where p.pronamespace = 'public'::regnamespace order by 1`)).rows
    const tabelasEPermissoes = async () => (await db.query<{ t: string; acl: string | null }>(
      `select c.relname as t, c.relacl::text as acl from pg_class c
        where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm') order by 1`)).rows
    const NOVAS = ['nfe_aprendizado_gravar(text,jsonb)', 'nfe_aprendizado_ler(text,text)']
    try {
      await db.exec(shim())
      for (const f of ORDEM_ESPERADA.slice(0, ORDEM_ESPERADA.indexOf(F3S))) await db.exec(migration(f))
      const funcoesAntes = await funcoes()
      const tabelasAntes = await tabelasEPermissoes()
      await db.exec(migration(F3S))
      const funcoesDepois = await funcoes()
      const tabelasDepois = await tabelasEPermissoes()
      const existiam = new Set(funcoesAntes.map((x) => x.f))
      // o que existia continua igual (corpo e permissões); o que apareceu é só o esperado
      expect(funcoesDepois.filter((x) => existiam.has(x.f))).toEqual(funcoesAntes)
      expect(funcoesDepois.filter((x) => !existiam.has(x.f)).map((x) => x.f)).toEqual(NOVAS)
      expect(tabelasDepois.filter((x) => tabelasAntes.some((a) => a.t === x.t))).toEqual(tabelasAntes)
      expect(tabelasDepois.filter((x) => !tabelasAntes.some((a) => a.t === x.t)).map((x) => x.t)).toEqual(['nfe_aprendizado'])
      for (const f of NOVAS) {
        for (const [papel, pode] of [['anon', true], ['authenticated', false]] as const) {
          const r = await db.query<{ ok: boolean }>(`select has_function_privilege($1, 'public.${f}', 'execute') as ok`, [papel])
          expect([f, papel, r.rows[0].ok]).toEqual([f, papel, pode])
        }
      }
    } finally {
      await db.close()
    }
  })

  // A F3T só CRIA UMA função (o "Esquecer" do app): nenhuma função de antes muda de corpo nem de permissão (nem as 2 do robô que a F3S criou), nenhuma tabela nasce nem muda de
  // permissão, e a função nova nasce só para o admin logado (authenticated), nunca para o anon nem para o público.
  it('X2 (F3T): o "esquecer" da memória de embalagem só cria uma função — nada de antes muda de corpo nem de permissão; a nova é só do authenticated', async () => {
    const db = new PGlite()
    const funcoes = async () => (await db.query<{ f: string; h: string; acl: string | null }>(
      `select regexp_replace(p.oid::regprocedure::text, '\\s', '', 'g') as f, md5(p.prosrc) as h, p.proacl::text as acl
         from pg_proc p where p.pronamespace = 'public'::regnamespace order by 1`)).rows
    const tabelasEPermissoes = async () => (await db.query<{ t: string; acl: string | null }>(
      `select c.relname as t, c.relacl::text as acl from pg_class c
        where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm') order by 1`)).rows
    const NOVA = 'nfe_aprendizado_esquecer(text,text,text)'
    try {
      await db.exec(shim())
      for (const f of ORDEM_ESPERADA.slice(0, ORDEM_ESPERADA.indexOf(F3T))) await db.exec(migration(f))
      const funcoesAntes = await funcoes()
      const tabelasAntes = await tabelasEPermissoes()
      await db.exec(migration(F3T))
      const funcoesDepois = await funcoes()
      const tabelasDepois = await tabelasEPermissoes()
      const existiam = new Set(funcoesAntes.map((x) => x.f))
      // o que existia continua igual (corpo e permissões); o que apareceu é só a função esperada
      expect(funcoesDepois.filter((x) => existiam.has(x.f))).toEqual(funcoesAntes)
      expect(funcoesDepois.filter((x) => !existiam.has(x.f)).map((x) => x.f)).toEqual([NOVA])
      expect(tabelasDepois).toEqual(tabelasAntes)                                      // nenhuma tabela nasceu, sumiu ou mudou de permissão
      for (const [papel, pode] of [['authenticated', true], ['anon', false]] as const) {
        const r = await db.query<{ ok: boolean }>(`select has_function_privilege($1, 'public.${NOVA}', 'execute') as ok`, [papel])
        expect([papel, r.rows[0].ok]).toEqual([papel, pode])
      }
    } finally {
      await db.close()
    }
  })

  // A F3U (excluir cupom e compra avulsa) só CRIA 2 funções e mexe na tabela do robô (o CHECK do estado e colunas novas): nenhuma função de antes muda de corpo nem de permissão,
  // nenhuma tabela nasce, some ou muda de permissão (nem a `cupom`: ALTER TABLE não mexe nos grants), e as 2 funções novas nascem só para o admin logado (authenticated).
  it('X2 (F3U): excluir cupom só cria 2 funções — nada de antes muda de corpo nem de permissão; as novas são só do authenticated', async () => {
    const db = new PGlite()
    const funcoes = async () => (await db.query<{ f: string; h: string; acl: string | null }>(
      `select regexp_replace(p.oid::regprocedure::text, '\\s', '', 'g') as f, md5(p.prosrc) as h, p.proacl::text as acl
         from pg_proc p where p.pronamespace = 'public'::regnamespace order by 1`)).rows
    const tabelasEPermissoes = async () => (await db.query<{ t: string; acl: string | null }>(
      `select c.relname as t, c.relacl::text as acl from pg_class c
        where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm') order by 1`)).rows
    const NOVAS = ['cupom_excluir(uuid,text)', 'cupom_restaurar(uuid)']
    try {
      await db.exec(shim())
      for (const f of ORDEM_ESPERADA.slice(0, ORDEM_ESPERADA.indexOf(F3U))) await db.exec(migration(f))
      const funcoesAntes = await funcoes()
      const tabelasAntes = await tabelasEPermissoes()
      await db.exec(migration(F3U))
      const funcoesDepois = await funcoes()
      const tabelasDepois = await tabelasEPermissoes()
      const existiam = new Set(funcoesAntes.map((x) => x.f))
      // o que existia continua igual (corpo e permissões); o que apareceu é só o esperado
      expect(funcoesDepois.filter((x) => existiam.has(x.f))).toEqual(funcoesAntes)
      expect(funcoesDepois.filter((x) => !existiam.has(x.f)).map((x) => x.f)).toEqual(NOVAS)
      expect(tabelasDepois).toEqual(tabelasAntes)                                      // nenhuma tabela nasceu, sumiu ou mudou de permissão
      for (const f of NOVAS) {
        for (const [papel, pode] of [['authenticated', true], ['anon', false]] as const) {
          const r = await db.query<{ ok: boolean }>(`select has_function_privilege($1, 'public.${f}', 'execute') as ok`, [papel])
          expect([f, papel, r.rows[0].ok]).toEqual([f, papel, pode])
        }
      }
    } finally {
      await db.close()
    }
  })
})
