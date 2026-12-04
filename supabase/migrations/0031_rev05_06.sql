-- 0031 · Análise rev05/06 (dezembro): protocolos reescritos, novas etapas de aprovação legal, pausa com prazo, rótulos e entregas.

alter table projetos add column if not exists pausa_ate date;

-- variantes de tarefas de cada etapa: depende do tipo de estudo, do tipo de projeto e (na etapa 06) do tipo de aprovação
create or replace function variantes_etapa(pr projetos, cod text) returns text[]
language plpgsql stable as $$
declare v text[];
begin
  v := case when pr.tipo_projeto = 'regularizacao' then array['todas','regularizacao'] else array['todas', pr.tipo_estudo::text] end;
  if cod = '06' then
    if coalesce(pr.tipo_aprovacao,'') ilike '%regulariz%' and not 'regularizacao' = any(v) then v := array_append(v, 'regularizacao'::text); end if;
    if coalesce(pr.tipo_aprovacao,'') ilike '%ampli%' and not 'ampliacao' = any(v) then v := array_append(v, 'ampliacao'::text); end if;
  end if;
  return v;
end $$;

-- novas etapas: 25 Aprovação legal e 26 Aprovação legal no condomínio, logo depois do projeto legal (16)
update etapa_modelos set ordem = ordem + 2 where ordem >= 17 and codigo not in ('25','26');
insert into etapa_modelos (codigo, ordem, fase, titulo, rotulo, setores, cliente_participa, entrada, saida, regra, opcional, aceite_formal, escopo) values
('25',17,3,'Aprovação legal','Aprovação legal','{projetos,administrativo}',true,'Projeto legal pronto e assinado','Aprovação emitida pela prefeitura','Dar entrada no Aprova Digital, acompanhar e salvar os documentos emitidos',false,false,'legal'),
('26',18,3,'Aprovação legal no condomínio','Aprov. condomínio','{projetos,administrativo}',true,'Projeto legal pronto','Aprovação do condomínio','Só nos projetos em condomínio',true,false,'legal')
on conflict (codigo) do nothing;

create or replace function _tm(p_etapa text, p_var text, p_ordem int, p_titulo text, p_pri text, p_itens text[]) returns void language plpgsql as $$
declare nt uuid; n int := 0; x text;
begin
  insert into tarefa_modelos (etapa_codigo, variante, ordem, titulo, descricao, prioridade) values (p_etapa, p_var, p_ordem, p_titulo, null, p_pri) returning id into nt;
  foreach x in array coalesce(p_itens, '{}') loop n := n + 1; insert into tarefa_item_modelos (tarefa_id, ordem, texto) values (nt, n, x); end loop;
end $$;

do $$ begin
  delete from tarefa_modelos where etapa_codigo = '09';
  perform _tm('09','todas',1,'IMPRIMIR ATA DA REUNIÃO','Alta',array[]::text[]);
  perform _tm('09','todas',2,'PREPARAÇÃO DA SALA DE REUNIÃO','Alta',array[]::text[]);
  perform _tm('09','todas',3,'REUNIÃO REALIZADA (registrar horário real de início e fim)','Alta',array[]::text[]);
  perform _tm('09','todas',4,'ESTUDO APROVADO OU À REVISAR','Alta',array[]::text[]);
  perform _tm('09','todas',5,'REDIGIR ATA E SOLICITAR AO ADMINISTRATIVO O ENVIO PARA ASSINATURA','Alta',array[]::text[]);
  delete from tarefa_modelos where etapa_codigo = '13';
  perform _tm('13','todas',1,'IMPRIMIR ATA DA REUNIÃO','Alta',array[]::text[]);
  perform _tm('13','todas',2,'PREPARAÇÃO DA SALA DE REUNIÃO','Alta',array[]::text[]);
  perform _tm('13','todas',3,'REUNIÃO REALIZADA (registrar horário real de início e fim)','Alta',array[]::text[]);
  perform _tm('13','todas',4,'ESTUDO APROVADO OU À REVISAR','Alta',array[]::text[]);
  perform _tm('13','todas',5,'REDIGIR ATA E SOLICITAR AO ADMINISTRATIVO O ENVIO PARA ASSINATURA','Alta',array[]::text[]);
  delete from tarefa_modelos where etapa_codigo = '10';
  perform _tm('10','todas',1,'EMITIR DOCUMENTO DE ACEITE','Alta',array[]::text[]);
  perform _tm('10','todas',2,'SOLICITAR AO ADMINISTRATIVO O ENVIO DO DOCUMENTO PARA ACEITE','Alta',array[]::text[]);
  perform _tm('10','todas',3,'DOCUMENTO COM ACEITE OFICIALIZADO','Alta',array[]::text[]);
  delete from tarefa_modelos where etapa_codigo = '14';
  perform _tm('14','todas',1,'EMITIR DOCUMENTO DE ACEITE','Alta',array[]::text[]);
  perform _tm('14','todas',2,'SOLICITAR AO ADMINISTRATIVO O ENVIO DO DOCUMENTO PARA ACEITE','Alta',array[]::text[]);
  perform _tm('14','todas',3,'DOCUMENTO COM ACEITE OFICIALIZADO','Alta',array[]::text[]);
  delete from tarefa_modelos where etapa_codigo = '07' and variante = 'padrao';
  perform _tm('07','padrao',2,'Estudo layout','Alta',array['Elaboração inicial (REVIN)']::text[]);
  delete from tarefa_modelos where etapa_codigo = '07' and variante = 'ampliacao';
  perform _tm('07','ampliacao',3,'Estudo layout','Alta',array['Elaboração inicial (REVIN)']::text[]);
  delete from tarefa_modelos where etapa_codigo = '07' and variante = 'mais_projetos';
  perform _tm('07','mais_projetos',4,'Estudo preliminar: formatar croqui e fazer fachadas','Alta',array['Elaboração inicial (REVIN)']::text[]);
  delete from tarefa_modelos where etapa_codigo = '11' and variante = 'padrao';
  perform _tm('11','padrao',1,'Estudo fachada','Alta',array['Elaboração inicial (REVIN)']::text[]);
  delete from tarefa_modelos where etapa_codigo = '11' and variante = 'ampliacao';
  perform _tm('11','ampliacao',2,'Estudo 3D','Alta',array['Elaboração inicial (REVIN)']::text[]);
  delete from tarefa_modelos where etapa_codigo = '15';
  perform _tm('15','todas',1,'Solicitar ao cliente os documentos que faltam','Alta',array['Conferir no que foi coletado o que ainda falta (identidade e CPF, contrato do lote, IPTU, comprovante de endereço, matrícula)', 'Solicitar ao cliente os documentos faltantes']::text[]);
  perform _tm('15','todas',2,'Emissão da procuração','Alta',array['Atualizar a database', 'Emitir a procuração', 'Coletar a assinatura do cliente', 'Coletar a assinatura do responsável técnico']::text[]);
  perform _tm('15','todas',3,'Solicitação da ficha cadastral com histórico','Média',array['Solicitar a ficha cadastral com histórico']::text[]);
  perform _tm('15','todas',4,'Projeto arquitetônico','Alta',array['Elaborar o projeto arquitetônico (registrar o tempo)', 'Análise interna (registrar o tempo)', 'Coletar a assinatura do profissional responsável']::text[]);
  delete from tarefa_modelos where etapa_codigo = '16';
  perform _tm('16','todas',1,'Projeto legal (Lei do contorno ou planta aberta)','Alta',array[]::text[]);
  perform _tm('16','todas',2,'Memorial descritivo','Alta',array[]::text[]);
  perform _tm('16','todas',3,'Termo de compromisso','Alta',array[]::text[]);
  perform _tm('16','todas',4,'Termo de veracidade','Alta',array[]::text[]);
  perform _tm('16','todas',5,'Análise interna','Alta',array[]::text[]);
  perform _tm('16','todas',6,'Solicitação de prosseguimento da etapa ao cliente','Alta',array[]::text[]);
  perform _tm('16','todas',7,'Emissão da RRT','Alta',array[]::text[]);
  perform _tm('16','todas',8,'Atualizar a database','Alta',array[]::text[]);
  perform _tm('16','todas',9,'Atualizar os documentos emitidos','Alta',array[]::text[]);
  perform _tm('16','todas',10,'Coleta de assinatura do profissional responsável','Alta',array[]::text[]);
  perform _tm('16','todas',11,'Solicitação da matrícula atualizada','Alta',array[]::text[]);
  delete from tarefa_modelos where etapa_codigo in ('25','26');
  perform _tm('25','todas',1,'Verificar os documentos antes da entrada','Alta',array[]::text[]);
  perform _tm('25','todas',2,'Preencher o sistema da prefeitura (Aprova Digital)','Alta',array[]::text[]);
  perform _tm('25','todas',3,'Atualizar a database com as informações do protocolo','Alta',array[]::text[]);
  perform _tm('25','todas',4,'Emitir o protocolo de acompanhamento','Alta',array[]::text[]);
  perform _tm('25','todas',5,'Enviar a guia, se houver, ao cliente','Alta',array[]::text[]);
  perform _tm('25','todas',6,'Anexar o comprovante de pagamento','Alta',array[]::text[]);
  perform _tm('25','todas',7,'Salvar os documentos de aprovação emitidos pela prefeitura','Alta',array[]::text[]);
  perform _tm('25','todas',8,'Notificar o cliente do deferimento e solicitar ao administrativo o agendamento da entrega','Alta',array[]::text[]);
  perform _tm('26','todas',1,'Contatar o condomínio','Alta',array[]::text[]);
  perform _tm('26','todas',2,'Dar entrada no condomínio','Alta',array[]::text[]);
  perform _tm('26','todas',3,'Emitir o protocolo','Alta',array[]::text[]);
  perform _tm('26','todas',4,'Enviar a taxa ao cliente','Alta',array[]::text[]);
  perform _tm('26','todas',5,'Anexar o comprovante da taxa','Alta',array[]::text[]);
  perform _tm('26','todas',6,'Salvar os documentos do condomínio','Alta',array[]::text[]);
  perform _tm('26','todas',7,'Notificar o cliente','Alta',array[]::text[]);
end $$;
drop function _tm(text, text, int, text, text, text[]);

-- projetos novos: etapas por tipo (condomínio só se houver) e tarefas pelas variantes da etapa
create or replace function instanciar_etapas() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into projeto_etapas (projeto_id, etapa_codigo, status)
  select new.id, m.codigo,
    case
      when m.fase = 5 then 'nao_aplicavel'::etapa_status
      when m.escopo = 'legal' and not new.tem_legal then 'nao_aplicavel'
      when m.codigo = '26' and not new.tem_condominio then 'nao_aplicavel'
      when m.escopo = 'interiores' and not new.tem_interiores then 'nao_aplicavel'
      when m.escopo = 'complementares' and not new.tem_complementares then 'nao_aplicavel'
      when m.escopo = 'habitese' and not new.tem_habitese then 'nao_aplicavel'
      when new.tipo_estudo = 'mais_projetos' and m.codigo in ('11','12','13','14') then 'nao_aplicavel'
      when new.tipo_projeto = 'regularizacao' and m.codigo in ('03','04','05') then 'nao_aplicavel'
      when (new.tipo_estudo = 'ampliacao' or new.tipo_projeto = 'ampliacao') and m.codigo = '04' then 'nao_aplicavel'
      else 'pendente'
    end
  from etapa_modelos m;
  update projeto_etapas set status = 'em_andamento', iniciada_em = now() where projeto_id = new.id and etapa_codigo = '01';
  insert into historico (projeto_id, etapa_codigo, tipo, texto) values (new.id, '01', 'etapa_iniciada', 'Projeto criado');
  perform inserir_tarefas(new.id, e.etapa_codigo, variantes_etapa(new, e.etapa_codigo))
  from projeto_etapas e join etapa_modelos m on m.codigo = e.etapa_codigo
  where e.projeto_id = new.id and e.status <> 'nao_aplicavel' and (m.fase <= 4 or m.fase = 6);
  return new;
end $$;

-- projetos que já existem: as etapas novas entram (só onde o projeto legal ainda não terminou)
insert into projeto_etapas (projeto_id, etapa_codigo, status)
select pr.id, m.codigo,
  case when not pr.tem_legal then 'nao_aplicavel'::etapa_status
       when exists (select 1 from projeto_etapas x where x.projeto_id = pr.id and x.etapa_codigo = '16' and x.status = 'concluida') then 'nao_aplicavel'
       when m.codigo = '26' and not pr.tem_condominio then 'nao_aplicavel'
       else 'pendente' end
from projetos pr cross join etapa_modelos m
where m.codigo in ('25','26') and not exists (select 1 from projeto_etapas x where x.projeto_id = pr.id and x.etapa_codigo = m.codigo);

create or replace function sincronizar_tarefas_projeto(p_projeto uuid) returns int
language plpgsql security definer set search_path = public as $$
declare pr projetos%rowtype; n int := 0; e record; m record; pt record; nova uuid;
begin
  select * into pr from projetos where id = p_projeto;
  if not found then return 0; end if;

  delete from projeto_tarefas t
   where t.projeto_id = p_projeto and t.etapa_codigo = '19' and t.titulo = 'Avaliação interna'
     and not exists (select 1 from projeto_tarefa_itens i where i.tarefa_id = t.id and i.feito);

  for e in select pe.etapa_codigo, pe.status from projeto_etapas pe
            where pe.projeto_id = p_projeto and pe.status in ('pendente', 'em_andamento') and pe.etapa_codigo ~ '^([0-9]{2}|H[0-9])$' loop
    -- etapa que ainda não começou: tarefas sem nada marcado que não existem mais no modelo saem
    if e.status = 'pendente' then
      delete from projeto_tarefas t
       where t.projeto_id = p_projeto and t.etapa_codigo = e.etapa_codigo
         and not exists (select 1 from tarefa_modelos tm where tm.etapa_codigo = e.etapa_codigo and tm.titulo = t.titulo)
         and not exists (select 1 from projeto_tarefa_itens i where i.tarefa_id = t.id and i.feito);
    end if;
    for m in select * from tarefa_modelos tm where tm.etapa_codigo = e.etapa_codigo and tm.variante = any (variantes_etapa(pr, e.etapa_codigo)) order by tm.ordem loop
      select * into pt from projeto_tarefas t where t.projeto_id = p_projeto and t.etapa_codigo = m.etapa_codigo and t.titulo = m.titulo limit 1;
      if not found then
        insert into projeto_tarefas (projeto_id, etapa_codigo, modelo_id, ordem, titulo, descricao, prioridade, responsavel_id, setor_fila)
        values (p_projeto, m.etapa_codigo, m.id, m.ordem, m.titulo, m.descricao, m.prioridade, responsavel_etapa(p_projeto, m.etapa_codigo), fila_etapa(m.etapa_codigo))
        returning id into nova;
        insert into projeto_tarefa_itens (tarefa_id, projeto_id, ordem, texto)
          select nova, p_projeto, coalesce(i.ordem, 1), i.texto from (select 1) x left join tarefa_item_modelos i on i.tarefa_id = m.id;
        n := n + 1;
      elsif e.status = 'pendente' and not exists (select 1 from projeto_tarefa_itens i where i.tarefa_id = pt.id and i.feito) then
        delete from projeto_tarefa_itens where tarefa_id = pt.id;
        insert into projeto_tarefa_itens (tarefa_id, projeto_id, ordem, texto)
          select pt.id, p_projeto, coalesce(i.ordem, 1), i.texto from (select 1) x left join tarefa_item_modelos i on i.tarefa_id = m.id;
        update projeto_tarefas set modelo_id = m.id, descricao = m.descricao, prioridade = m.prioridade, ordem = m.ordem where id = pt.id;
      end if;
    end loop;
  end loop;
  return n;
end $$;
revoke execute on function sincronizar_tarefas_projeto(uuid) from public, anon, authenticated;

-- a trava proteger_tarefa impede trocar o modelo; desligada só durante esta carga
alter table projeto_tarefas disable trigger tarefas_proteger;
update projeto_tarefas set modelo_id = null where modelo_id is not null and not exists (select 1 from tarefa_modelos m where m.id = modelo_id);
do $$ declare r record; begin
  for r in select id from projetos where status in ('ativo', 'pausado') loop perform sincronizar_tarefas_projeto(r.id); end loop;
end $$;
alter table projeto_tarefas enable trigger tarefas_proteger;

-- rótulos e entregas dos perfis
update servico_categorias set nome = 'Projeto de Interiores' where id = 'interiores';
update perfis_cliente set entregas = array(
  select case
    when e = 'Projeto para Aprovação na Prefeitura + Documentação' then 'Aprovação e acompanhamento na Prefeitura + Documentação'
    when e = 'Projeto para Aprovação em Condomínio (se necessário)' then 'Aprovação e acompanhamento no condomínio (se necessário)'
    else e end
  from unnest(entregas) with ordinality t(e, n) where e not ilike 'Reunião de apresentação%' order by n);
