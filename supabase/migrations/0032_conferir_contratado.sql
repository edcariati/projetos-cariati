-- Tarefa de conferência do contrato na etapa 02 e fases renomeadas só na tela.
do $$ declare nt uuid; r record; begin
  delete from tarefa_modelos where etapa_codigo = '02' and titulo = 'Projetos: conferir o que foi contratado';
  insert into tarefa_modelos (etapa_codigo, variante, ordem, titulo, descricao, prioridade) values ('02','todas',0,'Projetos: conferir o que foi contratado','Antes de iniciar, o profissional confere o contrato: perfil, serviços e entregas (bloco “Entregas contratadas” do projeto).','Alta') returning id into nt;
  insert into tarefa_item_modelos (tarefa_id, ordem, texto) values (nt,1,'Conferi o perfil e os serviços contratados (estudo, aprovações, interiores, complementares, Habite-se)');
  insert into tarefa_item_modelos (tarefa_id, ordem, texto) values (nt,2,'Conferi as entregas do contrato e ajustei a lista do projeto, se faltava ou sobrava algo');
  insert into tarefa_item_modelos (tarefa_id, ordem, texto) values (nt,3,'Divergências com o contrato avisadas ao Comercial');
  alter table projeto_tarefas disable trigger tarefas_proteger;
  for r in select id from projetos where status in ('ativo','pausado') loop perform sincronizar_tarefas_projeto(r.id); end loop;
  alter table projeto_tarefas enable trigger tarefas_proteger;
end $$;
