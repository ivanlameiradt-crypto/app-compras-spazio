-- App de Compras Spazio — OR-16 (28/12/2026): o Ivan pode TROCAR o produto de um item que o SisChef (ou o robô) já associou sozinho a um produto errado
-- (NF 116471 De Marchi: "REQ. CHEDDAR - INSUMOS" onde devia ir o cheddar fatiado).
-- Hoje cot_nfe_associar recusa item que já tem produto no SisChef ("este item já está associado no SisChef") e o robô ignora decisão em item associado.
-- Esta função grava a decisão de TROCA em cot_nfe.associacoes_app[n] com origem 'troca' e o campo `trocar_de` = produto que o item tinha no SisChef na hora da troca;
-- o robô (nfe_decisoes_app.decisoes_do_app) só aplica a troca se `trocar_de` ainda for o produto atual do item (senão para a nota e pede de novo).
-- Quem troca (e-mail), de qual produto para qual e quando ficam na própria decisão e em cot_registrar_mudanca (histórico). Só administrador (exigir_admin).
-- Não mexe em nota já lançada (situacao <> 'na_fila'), descartada, pela metade ou sendo lançada agora. Para DESFAZER uma troca: cot_nfe_associar(chave, n, null)
-- (a ramificação "p_produto_id is null" apaga a decisão do item) ou cot_nfe_trocar_produto(chave, n, null), que só apaga decisão de troca.
-- Para desfazer esta migração: drop function public.cot_nfe_trocar_produto(text, integer, bigint, numeric);

create or replace function public.cot_nfe_trocar_produto(p_chave text, p_n integer, p_produto_id bigint, p_conversao numeric default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_nf cot_nfe;
  v_item jsonb;
  v_atual text;
  v_atual_nome text;
  v_nome text;
  v_unidade text;
  v_origem text;
  v_antes jsonb;
  v_depois jsonb;
  v_planilha text;
begin
  perform exigir_admin();
  select * into v_nf from cot_nfe where chave = p_chave for update;
  if not found then raise exception 'nota não encontrada'; end if;
  if v_nf.situacao <> 'na_fila' then raise exception 'esta nota não está mais na fila: não dá para trocar o produto'; end if;
  if v_nf.descartada_em is not null then raise exception 'esta nota foi descartada: volte-a para a fila antes de trocar o produto'; end if;
  if v_nf.lancamento_estado = 'erro' then raise exception 'esta nota ficou pela metade: confira no SisChef'; end if;
  if v_nf.lancamento_estado = 'lancando' and coalesce(v_nf.lancamento_em, cot_agora()) > cot_agora() - interval '30 minutes' then
    raise exception 'o robô está lançando esta nota agora: aguarde terminar';
  end if;

  select t.e into v_item from jsonb_array_elements(coalesce(v_nf.itens, '[]'::jsonb)) as t(e) where t.e ->> 'n' = p_n::text limit 1;
  if v_item is null then raise exception 'item não encontrado na nota'; end if;
  v_antes := v_nf.associacoes_app -> p_n::text;

  if p_conversao is not null then
    if p_conversao <> round(p_conversao, 4) then raise exception 'a conversão aceita no máximo 4 casas decimais'; end if;
    if p_conversao <= 0 or p_conversao > 10000 then raise exception 'a conversão precisa ser maior que zero e até 10000'; end if;
  end if;

  if p_produto_id is null then -- desfaz SÓ uma decisão de troca (a conversão de item associado, origem 'sischef', não é daqui)
    if v_antes is not null and coalesce(v_antes ->> 'origem', '') = 'troca' then
      update cot_nfe set associacoes_app = nullif(associacoes_app - p_n::text, '{}'::jsonb), atualizado_em = cot_agora() where chave = p_chave;
      perform cot_registrar_mudanca('cot_nfe', p_chave, jsonb_build_object('associacao_app', jsonb_build_object('n', p_n, 'decisao', v_antes)),
        jsonb_build_object('associacao_app', jsonb_build_object('n', p_n, 'decisao', null)));
    end if;
    return;
  end if;

  v_atual := nullif(btrim(coalesce(v_item ->> 'produto_id', '')), '');
  if v_atual is null or coalesce(lower(btrim(v_item ->> 'associacao')), '') = 'painel' then
    raise exception 'este item não tem produto do SisChef: escolha o produto na caixa de associação';
  end if;
  if v_atual = p_produto_id::text then raise exception 'este já é o produto do item no SisChef'; end if;
  v_atual_nome := left(btrim(coalesce(v_item ->> 'produto_nome', '')), 200);

  select i.produto, i.unidade into v_nome, v_unidade from itens_semana i where i.produto_id = p_produto_id order by i.semana_id desc, i.id desc limit 1;
  if found then
    v_origem := 'lista';
  elsif coalesce(v_item #>> '{sugestao,id}', '') = p_produto_id::text and btrim(coalesce(v_item #>> '{sugestao,nome}', '')) <> '' then
    v_nome := left(btrim(v_item #>> '{sugestao,nome}'), 200); v_unidade := null; v_origem := 'sugestao';
  else
    raise exception 'produto fora da lista de insumos';
  end if;
  select lower(pl.unidade) into v_planilha from produto_planilha pl where pl.produto_id = p_produto_id;
  if v_planilha is not null then v_unidade := v_planilha; end if;
  v_nome := regexp_replace(btrim(v_nome), '\s+', ' ', 'g');

  -- origem 'troca' marca a decisão como troca (o app e o robô a leem por aqui); de onde veio a lista do produto vai em `fonte`
  v_depois := jsonb_build_object('produto_id', p_produto_id, 'produto_nome', v_nome, 'unidade', v_unidade, 'origem', 'troca', 'fonte', v_origem,
                                 'conversao', p_conversao,
                                 'trocar_de', v_atual, 'trocar_de_nome', v_atual_nome,
                                 'por', email_atual(), 'em', cot_agora());
  update cot_nfe set associacoes_app = coalesce(associacoes_app, '{}'::jsonb) || jsonb_build_object(p_n::text, v_depois), atualizado_em = cot_agora()
   where chave = p_chave;
  perform cot_registrar_mudanca('cot_nfe', p_chave, jsonb_build_object('associacao_app', jsonb_build_object('n', p_n, 'decisao', v_antes)),
    jsonb_build_object('associacao_app', jsonb_build_object('n', p_n, 'decisao', v_depois)));
end $$;

revoke execute on function public.cot_nfe_trocar_produto(text, integer, bigint, numeric) from public, anon, authenticated;
grant execute on function public.cot_nfe_trocar_produto(text, integer, bigint, numeric) to authenticated;
