-- Documento anexado pode ficar ligado a uma tarefa da etapa.
alter table projeto_documentos add column if not exists tarefa_id uuid references projeto_tarefas(id) on delete set null;
