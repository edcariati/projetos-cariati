-- Revisões 02 a 04 (0028). Para o banco que já tem as migrations até a 0027. Rode uma única vez.

-- Revisões 02 a 04 do sistema: excluir documentos, janela da reunião, tipos de Interiores, tarefas avulsas e aceite só na etapa de aceite.

-- ---------- Excluir documentos: a equipe que enxerga o projeto (antes: só o administrador) ----------
drop policy if exists projdoc_excluir on projeto_documentos;
create policy projdoc_excluir on projeto_documentos for delete to authenticated using (is_equipe() and pode_ver_projeto(projeto_id));
drop policy if exists documentos_excluir on storage.objects;
create policy documentos_excluir on storage.objects for delete to authenticated using (
  bucket_id = 'documentos' and is_equipe() and pode_ver_projeto(((storage.foldername(name))[1])::uuid));

-- ---------- Reunião: horário previsto para terminar (o início continua em agenda_em) ----------
alter table projeto_tarefa_itens add column if not exists agenda_fim timestamptz;

-- ---------- Interiores: estudo e detalhamento, esquemático com IA, esquemático com render profissional ----------
alter table projetos add column if not exists interiores_tipos text[];
insert into servico_itens (id, categoria_id, nome, ordem)
  select 'interiores-13', 'interiores', 'Interiores esquemático com IA', 13 where exists (select 1 from servico_categorias where id = 'interiores')
on conflict (id) do nothing;
insert into servico_itens (id, categoria_id, nome, ordem)
  select 'interiores-14', 'interiores', 'Interiores esquemático com render profissional', 14 where exists (select 1 from servico_categorias where id = 'interiores')
on conflict (id) do nothing;

-- ---------- Aceite: sai das etapas de estudo e de reunião, que passam a ter só a atividade “… aprovada” ----------
delete from tarefa_item_modelos i using tarefa_modelos t
 where i.tarefa_id = t.id and t.etapa_codigo in ('07', '11') and i.texto = 'Aceite do cliente (registrar data e versão)';
update tarefa_item_modelos i set texto = case
    when t.etapa_codigo = '09' and t.variante = 'mais_projetos' then 'Estudo preliminar aprovado'
    when t.etapa_codigo = '09' then 'Planta baixa aprovada'
    when t.etapa_codigo = '13' and t.variante = 'ampliacao' then 'Estudo 3D aprovado'
    else 'Fachada aprovada' end
  from tarefa_modelos t
 where i.tarefa_id = t.id and t.etapa_codigo in ('09', '13') and i.texto = 'Aceite dado pelo cliente (registrar data e versão)';

-- ---------- Tarefas avulsas (atualização semanal, atualização no sistema, reuniões esporádicas…) ----------
create table if not exists tarefas_avulsas (
  id uuid primary key default gen_random_uuid(),
  titulo text not null,
  data_prevista date,
  projeto_id uuid references projetos(id) on delete cascade,        -- opcional: ligada a um projeto
  responsavel_id uuid references profiles(id) on delete set null default auth.uid(),
  criada_por uuid references profiles(id) on delete set null default auth.uid(),
  repetir_semanal boolean not null default false,
  feito boolean not null default false,
  feito_em timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists tarefas_avulsas_resp on tarefas_avulsas (responsavel_id, feito);
create index if not exists tarefas_avulsas_proj on tarefas_avulsas (projeto_id);
alter table tarefas_avulsas enable row level security;
drop policy if exists avulsas_ler on tarefas_avulsas;
create policy avulsas_ler on tarefas_avulsas for select to authenticated using (
  is_equipe() and (responsavel_id = (select auth.uid()) or criada_por = (select auth.uid()) or is_admin() or is_gestor()
                   or (projeto_id is not null and pode_ver_projeto(projeto_id))));
drop policy if exists avulsas_criar on tarefas_avulsas;
create policy avulsas_criar on tarefas_avulsas for insert to authenticated with check (is_equipe());
drop policy if exists avulsas_editar on tarefas_avulsas;
create policy avulsas_editar on tarefas_avulsas for update to authenticated
  using (is_equipe() and (responsavel_id = (select auth.uid()) or criada_por = (select auth.uid()) or is_admin()))
  with check (is_equipe());
drop policy if exists avulsas_excluir on tarefas_avulsas;
create policy avulsas_excluir on tarefas_avulsas for delete to authenticated using (is_equipe() and (criada_por = (select auth.uid()) or is_admin()));
grant select, insert, update, delete on tarefas_avulsas to authenticated;
drop trigger if exists gestor_so_consulta on tarefas_avulsas;
create trigger gestor_so_consulta before insert or update or delete on tarefas_avulsas for each row execute function bloquear_gestor();
