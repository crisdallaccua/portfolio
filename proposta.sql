-- =====================================================================
-- PROPOSTAS COMERCIAIS: aberturas, escolhas das marcas e avisos
-- Onde colar: Supabase > SQL Editor > New query > colar tudo > Run.
-- Pode rodar mais de uma vez. Não apaga nada.
-- =====================================================================


-- 1. ABERTURAS: cada vez que a marca abre o link da proposta, entra uma linha.
create table if not exists public.proposta_visitas (
  id         uuid primary key default gen_random_uuid(),
  criado_em  timestamptz not null default now(),
  proposta   text not null                          -- o id do link, ex: exemplo
);
create index if not exists proposta_visitas_idx on public.proposta_visitas (proposta, criado_em);


-- 2. ESCOLHAS: o que a marca selecionou ao clicar em "Quero fechar".
create table if not exists public.proposta_respostas (
  id         uuid primary key default gen_random_uuid(),
  criado_em  timestamptz not null default now(),
  proposta   text not null,                         -- o id do link (ou "geral")
  marca      text,                                  -- nome da marca
  itens      jsonb not null default '[]'::jsonb,    -- o pacote e os adicionais escolhidos
  total      numeric(12, 2) not null default 0,     -- total estimado
  mensal     boolean not null default false         -- verdadeiro se o pacote é mensal
);
create index if not exists proposta_respostas_idx on public.proposta_respostas (proposta, criado_em);


-- 3. AVISO DE PRIMEIRA ABERTURA: para o e-mail "A marca abriu a proposta" sair uma vez só.
--    Quem grava aqui é só a função aviso-proposta (pelo servidor).
create table if not exists public.proposta_avisos (
  proposta   text primary key,
  criado_em  timestamptz not null default now()
);


-- 4. A TRANCA (RLS): a página só GRAVA aberturas e escolhas. Ler, só você.
alter table public.proposta_visitas   enable row level security;
alter table public.proposta_respostas enable row level security;
alter table public.proposta_avisos    enable row level security;

revoke all on public.proposta_visitas, public.proposta_respostas, public.proposta_avisos from anon;
grant insert on public.proposta_visitas, public.proposta_respostas to anon;
grant select, insert, update, delete on public.proposta_visitas, public.proposta_respostas, public.proposta_avisos to authenticated;

drop policy if exists "pagina registra abertura" on public.proposta_visitas;
create policy "pagina registra abertura" on public.proposta_visitas
  for insert to anon
  with check (char_length(proposta) between 1 and 120
    and criado_em > now() - interval '1 hour' and criado_em < now() + interval '1 hour');

drop policy if exists "marca envia escolha" on public.proposta_respostas;
create policy "marca envia escolha" on public.proposta_respostas
  for insert to anon
  with check (char_length(proposta) between 1 and 120
    and coalesce(char_length(marca), 0) <= 120
    and jsonb_typeof(itens) = 'array' and jsonb_array_length(itens) <= 20
    and octet_length(itens::text) <= 8000
    and total >= 0 and total < 1000000
    and criado_em > now() - interval '1 hour' and criado_em < now() + interval '1 hour');

drop policy if exists "cris faz tudo" on public.proposta_visitas;
create policy "cris faz tudo" on public.proposta_visitas
  for all to authenticated using (public.eh_a_cris()) with check (public.eh_a_cris());
drop policy if exists "cris faz tudo" on public.proposta_respostas;
create policy "cris faz tudo" on public.proposta_respostas
  for all to authenticated using (public.eh_a_cris()) with check (public.eh_a_cris());
drop policy if exists "cris faz tudo" on public.proposta_avisos;
create policy "cris faz tudo" on public.proposta_avisos
  for all to authenticated using (public.eh_a_cris()) with check (public.eh_a_cris());


-- 5. CONFERÊNCIA
select to_regclass('public.proposta_visitas') as aberturas,
       to_regclass('public.proposta_respostas') as escolhas,
       to_regclass('public.proposta_avisos') as avisos;
