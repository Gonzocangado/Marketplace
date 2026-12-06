-- =====================================================================
-- RC Confeitaria — Fases 1 e 2: contas unificadas + formações/inscrições
-- Executar no Supabase: SQL Editor > New query > colar > Run
-- É seguro executar mais de uma vez.
-- =====================================================================

-- 1) Perfis: tipo de conta e dados de contacto
alter table public.profiles add column if not exists telefone   text;
alter table public.profiles add column if not exists tipo_conta text default 'particular'; -- particular | empresa
alter table public.profiles add column if not exists nome_empresa text;
alter table public.profiles add column if not exists nif text;

-- Quem é "staff"? Ajuste a lista se os seus papéis tiverem outros nomes.
create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid()
      and coalesce(role::text,'cliente') not in ('cliente','vendedor','parceiro')
  );
$$;

-- 2) Formações
create table if not exists public.formacoes (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  descricao text,
  preco numeric default 0,
  com_material boolean default true,
  vagas int,                       -- vazio = sem limite
  data_inicio date,
  ativo boolean default true,
  criado_em timestamptz default now()
);

-- 3) Inscrições (o cliente pode inscrever-se sem ter conta)
create table if not exists public.inscricoes (
  id uuid primary key default gen_random_uuid(),
  formacao_id uuid not null references public.formacoes(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  nome text not null,
  telefone text not null,
  email text,
  notas text,
  estado text not null default 'pendente',  -- pendente | confirmada | cancelada
  criado_em timestamptz default now()
);
create index if not exists inscricoes_formacao_idx on public.inscricoes(formacao_id);

-- 4) Segurança (RLS)
alter table public.formacoes  enable row level security;
alter table public.inscricoes enable row level security;

drop policy if exists formacoes_ler    on public.formacoes;
drop policy if exists formacoes_staff  on public.formacoes;
drop policy if exists insc_criar       on public.inscricoes;
drop policy if exists insc_ver_minhas  on public.inscricoes;
drop policy if exists insc_staff       on public.inscricoes;

create policy formacoes_ler   on public.formacoes  for select using (ativo or public.is_staff());
create policy formacoes_staff on public.formacoes  for all    using (public.is_staff()) with check (public.is_staff());
create policy insc_criar      on public.inscricoes for insert with check (user_id is null or user_id = auth.uid());
create policy insc_ver_minhas on public.inscricoes for select using (user_id = auth.uid());
create policy insc_staff      on public.inscricoes for all    using (public.is_staff()) with check (public.is_staff());

-- 5) Limite de vagas
create or replace function public.check_vagas() returns trigger
language plpgsql security definer set search_path = public as $$
declare v int; n int;
begin
  select vagas into v from public.formacoes where id = new.formacao_id;
  if v is not null then
    select count(*) into n from public.inscricoes
      where formacao_id = new.formacao_id and estado <> 'cancelada';
    if n >= v then raise exception 'Sem vagas disponíveis'; end if;
  end if;
  return new;
end $$;
drop trigger if exists trg_check_vagas on public.inscricoes;
create trigger trg_check_vagas before insert on public.inscricoes
  for each row execute function public.check_vagas();

-- 6) Aviso no painel quando há nova inscrição (ignora erros se a tabela alertas for diferente)
create or replace function public.avisar_inscricao() returns trigger
language plpgsql security definer set search_path = public as $$
declare f text;
begin
  select nome into f from public.formacoes where id = new.formacao_id;
  begin
    insert into public.alertas(mensagem) values ('Nova inscrição: ' || new.nome || ' — ' || coalesce(f,'formação') || ' (' || new.telefone || ')');
  exception when others then null;
  end;
  return new;
end $$;
drop trigger if exists trg_avisar_inscricao on public.inscricoes;
create trigger trg_avisar_inscricao after insert on public.inscricoes
  for each row execute function public.avisar_inscricao();

-- 7) Dados iniciais (os cursos que já estavam no site)
insert into public.formacoes (nome, preco, com_material)
select v.nome, v.preco, v.cm from (values
  ('Culinária e Pastelaria', 85000, true),  ('Decoração', 30000, true),
  ('Makeup', 20000, true), ('Manicure e Pedicure', 15000, true), ('Cabeleireiro', 20000, true),
  ('Culinária e Pastelaria', 45000, false), ('Decoração', 15000, false),
  ('Makeup', 10000, false), ('Manicure e Pedicure', 7500, false), ('Cabeleireiro', 25000, false)
) as v(nome, preco, cm)
where not exists (select 1 from public.formacoes);

insert into public.formacoes (nome, descricao, preco, com_material)
select 'Workshop de Sobremesa',
       'Gelados caseiros, mini pudins caramelizados, iogurte fermentado e galetes tradicionais.', 0, false
where not exists (select 1 from public.formacoes where nome = 'Workshop de Sobremesa');
