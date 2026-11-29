-- =====================================================================
-- ROTEIROS NO PAINEL: aberturas do link e comentários resolvidos
-- Onde colar: Supabase > SQL Editor > New query > colar tudo > Run.
-- Pode rodar mais de uma vez. Não apaga nada.
-- =====================================================================


-- 1. ABERTURAS: cada vez que a marca abre o link do roteiro, entra uma linha aqui.
create table if not exists public.roteiro_visitas (
  id         uuid primary key default gen_random_uuid(),
  criado_em  timestamptz not null default now(),   -- data e hora da abertura
  roteiro    text not null                         -- o id do link, ex: optoculos-f6644421c8f33ede
);
create index if not exists roteiro_visitas_roteiro_idx on public.roteiro_visitas (roteiro, criado_em);

alter table public.roteiro_visitas enable row level security;
revoke all on public.roteiro_visitas from anon;
grant insert on public.roteiro_visitas to anon;
grant select, insert, update, delete on public.roteiro_visitas to authenticated;

-- a página do roteiro só pode GRAVAR (com tamanho e horário conferidos). Ler, só você.
drop policy if exists "pagina registra abertura" on public.roteiro_visitas;
create policy "pagina registra abertura" on public.roteiro_visitas
  for insert to anon
  with check (
    char_length(roteiro) between 1 and 120
    and criado_em > now() - interval '1 hour'
    and criado_em < now() + interval '1 hour'
  );
drop policy if exists "cris faz tudo" on public.roteiro_visitas;
create policy "cris faz tudo" on public.roteiro_visitas
  for all to authenticated using (public.eh_a_cris()) with check (public.eh_a_cris());


-- 2. AVISO DE PRIMEIRA ABERTURA: guarda quais roteiros já geraram o e-mail
--    "A marca abriu o roteiro", para o aviso sair uma vez só por link.
--    Quem grava aqui é só a função aviso-roteiro (pelo servidor). Ler, só você.
create table if not exists public.roteiro_avisos (
  roteiro    text primary key,
  criado_em  timestamptz not null default now()
);
alter table public.roteiro_avisos enable row level security;
revoke all on public.roteiro_avisos from anon;
grant select, insert, update, delete on public.roteiro_avisos to authenticated;
drop policy if exists "cris faz tudo" on public.roteiro_avisos;
create policy "cris faz tudo" on public.roteiro_avisos
  for all to authenticated using (public.eh_a_cris()) with check (public.eh_a_cris());


-- 3. COMENTÁRIOS RESOLVIDOS: em cada resposta, a lista do que você já marcou
--    como resolvido (ex: "cena:3", "geral"). A coluna "resolvida" continua valendo:
--    fica verdadeira quando tudo daquela resposta foi resolvido.
alter table public.roteiro_respostas add column if not exists resolvidos jsonb not null default '[]'::jsonb;


-- 4. CONFERÊNCIA
select
  to_regclass('public.roteiro_visitas') as tabela_aberturas,
  to_regclass('public.roteiro_avisos')  as tabela_avisos,
  (select count(*) from information_schema.columns
     where table_schema = 'public' and table_name = 'roteiro_respostas' and column_name = 'resolvidos') as coluna_resolvidos;
