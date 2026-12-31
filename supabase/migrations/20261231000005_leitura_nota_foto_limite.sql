-- 30/12/2026 — OR-28: "Fiscal sem XML" passa a LER a foto/PDF da nota por IA (Edge Function ler-nota-foto). Esta migração cria o TETO DE GASTO da IA:
-- uma linha por leitura feita, e a função `nota_foto_reservar` que conta as do dia (dia de Brasília) no total e por usuário e recusa ao estourar.
-- Só o administrador usa (eh_admin dentro da função e na regra de leitura da tabela). A tabela não guarda a imagem nem o texto da nota: só quem leu e quando.
-- Os limites (40 por dia no total e 15 por usuário) ficam na Edge Function (constantes em logica.ts) e chegam aqui como parâmetros.
-- Desfazer: supabase/rollback/20261231000005_leitura_nota_foto_limite.desfazer.sql.

create table public.nota_foto_leitura (
  id bigserial primary key,
  usuario_email text not null,
  dia date not null,
  criado_em timestamptz not null default now()
);
create index nota_foto_leitura_dia_usuario on public.nota_foto_leitura (dia, usuario_email);

alter table public.nota_foto_leitura enable row level security;
create policy nota_foto_leitura_ler on public.nota_foto_leitura for select to authenticated using (eh_admin());

revoke all on public.nota_foto_leitura from anon, authenticated;
grant select on public.nota_foto_leitura to authenticated;
grant all on public.nota_foto_leitura to service_role;
revoke all on sequence public.nota_foto_leitura_id_seq from anon, authenticated;   -- ninguém do app usa a sequência (a função, SECURITY DEFINER, grava)
grant usage, select on sequence public.nota_foto_leitura_id_seq to service_role;

-- Reserva UMA leitura: confere os dois limites e, se couber, grava a linha. Devolve {ok, usadas_dia, usadas_usuario} ou {ok:false, motivo:'dia'|'usuario', ...}.
create or replace function public.nota_foto_reservar(p_limite_dia int, p_limite_usuario int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_dia date := cot_data_local(cot_agora());
  v_email text := email_atual();
  v_total int; v_meu int;
begin
  perform exigir_admin();
  if p_limite_dia is null or p_limite_dia < 1 or p_limite_dia > 1000 or p_limite_usuario is null or p_limite_usuario < 1 or p_limite_usuario > 1000 then
    raise exception 'limite inválido';
  end if;
  perform pg_advisory_xact_lock(hashtext('nota_foto_leitura'));   -- duas chamadas juntas não passam do limite
  select count(*) into v_total from nota_foto_leitura where dia = v_dia;
  select count(*) into v_meu from nota_foto_leitura where dia = v_dia and usuario_email = v_email;
  if v_total >= p_limite_dia then
    return jsonb_build_object('ok', false, 'motivo', 'dia', 'usadas_dia', v_total, 'usadas_usuario', v_meu);
  end if;
  if v_meu >= p_limite_usuario then
    return jsonb_build_object('ok', false, 'motivo', 'usuario', 'usadas_dia', v_total, 'usadas_usuario', v_meu);
  end if;
  insert into nota_foto_leitura (usuario_email, dia) values (v_email, v_dia);
  return jsonb_build_object('ok', true, 'usadas_dia', v_total + 1, 'usadas_usuario', v_meu + 1);
end $$;

revoke execute on function public.nota_foto_reservar(int, int) from public, anon;
grant execute on function public.nota_foto_reservar(int, int) to authenticated, service_role;
