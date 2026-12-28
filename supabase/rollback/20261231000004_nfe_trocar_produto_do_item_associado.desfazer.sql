-- Desfaz a migração 20261231000004 (OR-16): remove a função de trocar produto de item associado. Decisões de troca já gravadas em cot_nfe.associacoes_app (origem 'troca') ficam; o robô antigo as ignora.
drop function if exists public.cot_nfe_trocar_produto(text, integer, bigint, numeric);
