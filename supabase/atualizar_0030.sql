-- Agenda das mensagens ao cliente (0030). Para o banco que já tem as migrations até a 0029. Rode uma única vez.

-- Agenda das mensagens ao cliente: cada projeto pode ter o seu período (dias da semana, a cada N dias, uma vez em uma data) ou desligar o lembrete.
-- Sem nenhuma agenda cadastrada o lembrete segue o padrão antigo: a cada 7 dias.
create table if not exists mensagens_agenda (
  id uuid primary key default gen_random_uuid(),
  projeto_id uuid not null references projetos(id) on delete cascade,
  titulo text not null default 'Atualização ao cliente',
  modo text not null check (modo in ('semanal', 'intervalo', 'unica', 'desligado')),
  dias_semana int[] not null default '{}',          -- 0 = domingo … 6 = sábado
  intervalo_dias int check (intervalo_dias is null or intervalo_dias between 1 and 365),
  data_unica date,
  ativa boolean not null default true,
  criada_por uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists mensagens_agenda_projeto on mensagens_agenda (projeto_id);
alter table mensagens_agenda enable row level security;
drop policy if exists msgag_ler on mensagens_agenda;
create policy msgag_ler on mensagens_agenda for select to authenticated using (is_equipe() and pode_ver_projeto(projeto_id));
drop policy if exists msgag_criar on mensagens_agenda;
create policy msgag_criar on mensagens_agenda for insert to authenticated with check (is_equipe() and pode_ver_projeto(projeto_id));
drop policy if exists msgag_editar on mensagens_agenda;
create policy msgag_editar on mensagens_agenda for update to authenticated using (is_equipe() and pode_ver_projeto(projeto_id)) with check (is_equipe() and pode_ver_projeto(projeto_id));
drop policy if exists msgag_excluir on mensagens_agenda;
create policy msgag_excluir on mensagens_agenda for delete to authenticated using (is_equipe() and pode_ver_projeto(projeto_id));
grant select, insert, update, delete on mensagens_agenda to authenticated;
drop trigger if exists gestor_so_consulta on mensagens_agenda;
create trigger gestor_so_consulta before insert or update or delete on mensagens_agenda for each row execute function bloquear_gestor();
