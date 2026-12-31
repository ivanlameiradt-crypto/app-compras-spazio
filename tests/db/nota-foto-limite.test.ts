import { bancoPorArquivo, como } from './banco'
import { ADMIN, JOAO, semear } from './fixture'
import type { PGlite } from '@electric-sql/pglite'

// OR-28: teto diário de leituras da nota por foto (nota_foto_reservar + tabela nota_foto_leitura). Só administrador; RLS ligada.
const ADMIN2 = 'ivan2@spazio.com'
const atual = bancoPorArquivo(async (db: PGlite) => {
  await db.exec('truncate nota_foto_leitura restart identity')
  await semear(db)
  await db.query(`insert into usuarios (email, nome, papel, ativo) values ($1, 'Ivan 2', 'admin', true)`, [ADMIN2])
})
const banco = () => atual()
const reservar = async (db: PGlite, quem: string, dia = 3, usuario = 2) =>
  (await como(db, quem, 'select nota_foto_reservar($1, $2) as r', [dia, usuario]))[0].r as { ok: boolean; motivo?: string; usadas_dia: number; usadas_usuario: number }

describe('nota_foto_reservar', () => {
  it('conta as leituras do dia e do usuário', async () => {
    const db = banco()
    expect(await reservar(db, ADMIN)).toEqual({ ok: true, usadas_dia: 1, usadas_usuario: 1 })
    expect(await reservar(db, ADMIN)).toEqual({ ok: true, usadas_dia: 2, usadas_usuario: 2 })
  })
  it('recusa ao estourar o limite do usuário, sem gravar linha a mais', async () => {
    const db = banco()
    await reservar(db, ADMIN); await reservar(db, ADMIN)
    const r = await reservar(db, ADMIN)
    expect(r).toMatchObject({ ok: false, motivo: 'usuario', usadas_usuario: 2 })
    expect(await como(db, 'service', 'select count(*)::int as n from nota_foto_leitura')).toEqual([{ n: 2 }])
  })
  it('recusa ao estourar o limite do dia (total), mesmo para outro admin', async () => {
    const db = banco()
    await reservar(db, ADMIN); await reservar(db, ADMIN); await reservar(db, ADMIN2)
    expect(await reservar(db, ADMIN2)).toMatchObject({ ok: false, motivo: 'dia', usadas_dia: 3 })
  })
  it('o dia seguinte começa de novo', async () => {
    const db = banco()
    await reservar(db, ADMIN); await reservar(db, ADMIN)
    await db.query(`update nota_foto_leitura set dia = dia - 1`)
    expect(await reservar(db, ADMIN)).toMatchObject({ ok: true, usadas_dia: 1 })
  })
  it('comprador, anônimo e limite absurdo são recusados', async () => {
    const db = banco()
    await expect(reservar(db, JOAO)).rejects.toThrow(/administrador/)
    await expect(reservar(db, 'anon')).rejects.toThrow()
    await expect(como(db, ADMIN, 'select nota_foto_reservar(0, 1)')).rejects.toThrow(/limite inválido/)
    await expect(como(db, ADMIN, 'select nota_foto_reservar(5000, 1)')).rejects.toThrow(/limite inválido/)
    expect(await como(db, 'service', 'select count(*)::int as n from nota_foto_leitura')).toEqual([{ n: 0 }])
  })
})

describe('nota_foto_leitura: RLS', () => {
  it('a tabela tem RLS ligada; só administrador lê; ninguém escreve direto', async () => {
    const db = banco()
    expect(await como(db, 'service', `select relrowsecurity as r from pg_class where relname = 'nota_foto_leitura'`)).toEqual([{ r: true }])
    await reservar(db, ADMIN)
    expect(await como(db, ADMIN, 'select count(*)::int as n from nota_foto_leitura')).toEqual([{ n: 1 }])
    expect(await como(db, JOAO, 'select count(*)::int as n from nota_foto_leitura')).toEqual([{ n: 0 }])
    await expect(como(db, ADMIN, `insert into nota_foto_leitura (usuario_email, dia) values ('x', current_date)`)).rejects.toThrow()
    await expect(como(db, 'anon', 'select 1 from nota_foto_leitura')).rejects.toThrow()
  })
})
