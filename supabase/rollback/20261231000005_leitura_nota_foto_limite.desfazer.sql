-- DESFAZER 20261231000005_leitura_nota_foto_limite.sql: tira a função e a tabela do teto de leituras por foto (a contagem do dia se perde; nada mais depende dela).
-- Desfaça junto a Edge Function ler-nota-foto (ou ela passa a responder "sem controle de limite" e a tela cai no modo digitar).
drop function if exists public.nota_foto_reservar(int, int);
drop table if exists public.nota_foto_leitura;
