-- Equipe toda e modelo novo nos projetos existentes (0029). Para o banco que já tem as migrations até a 0028. Rode uma única vez.

-- 1) Toda a equipe enxerga e edita todos os projetos e clientes (antes: cada profissional só os seus).
-- 2) Os projetos e clientes que já existem passam para o modelo novo: perfil e serviços copiados do cliente, entregáveis do contrato e tarefas dos protocolos.

create or replace function pode_ver_projeto(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from projetos pr where pr.id = p and (is_equipe() or pr.cliente_id = meu_cliente())) $$;

create or replace function projetos_visiveis() returns setof uuid
language sql stable security definer set search_path = public as $$
  select pr.id from projetos pr where is_equipe() or pr.cliente_id = meu_cliente()
$$;

-- ---------- Projetos antigos: perfil, serviços e observação vêm do cadastro do cliente ----------
update projetos pr set
  perfil = coalesce(pr.perfil, c.categoria),
  servicos = coalesce(pr.servicos, nullif(c.servicos, '{}')),
  servicos_observacao = coalesce(pr.servicos_observacao, c.servicos_observacao)
from clientes c
where c.id = pr.cliente_id and (pr.perfil is null or pr.servicos is null or pr.servicos_observacao is null);

-- ---------- Entregáveis do contrato dos projetos que ainda não têm a lista ----------
insert into projeto_entregaveis (projeto_id, texto, origem, servico_id, ordem)
select x.projeto_id, x.texto, x.origem, x.servico_id, row_number() over (partition by x.projeto_id order by x.o, x.n)
from (
  select pr.id projeto_id, e.texto, 'perfil' origem, null::text servico_id, 1 o, e.n
    from projetos pr
    left join perfis_cliente pc on pc.id = pr.perfil
    cross join lateral unnest(coalesce(pr.entregas, pc.entregas, '{}'::text[])) with ordinality as e(texto, n)
  union all
  select pr.id, si.nome, 'servico', si.id, 2, s.n
    from projetos pr
    cross join lateral unnest(coalesce(pr.servicos, '{}'::text[])) with ordinality as s(id, n)
    join servico_itens si on si.id = s.id
) x
where not exists (select 1 from projeto_entregaveis pe where pe.projeto_id = x.projeto_id and lower(trim(pe.texto)) = lower(trim(x.texto)))
  and x.texto is not null and trim(x.texto) <> '';

-- ---------- Tarefas dos protocolos: leva o modelo novo para projetos já abertos ----------
-- Regras: etapas concluídas não mudam. Tarefas do modelo que faltam entram. Em etapas que ainda não começaram, os itens passam a ser os do modelo.
-- Em etapas em andamento só entra o que falta e as trocas conhecidas (aceite → “… aprovada”); nada marcado é perdido.
create or replace function sincronizar_tarefas_projeto(p_projeto uuid) returns int
language plpgsql security definer set search_path = public as $$
declare pr projetos%rowtype; vars text[]; n int := 0; e record; m record; pt record; nova uuid;
begin
  select * into pr from projetos where id = p_projeto;
  if not found then return 0; end if;
  vars := case when pr.tipo_projeto = 'regularizacao' then array['todas', 'regularizacao'] else array['todas', pr.tipo_estudo::text] end;

  -- aceite só na etapa de aceite
  update projeto_tarefa_itens i set texto = case
      when t.etapa_codigo = '09' and pr.tipo_estudo::text = 'mais_projetos' then 'Estudo preliminar aprovado'
      when t.etapa_codigo = '09' then 'Planta baixa aprovada'
      when t.etapa_codigo = '13' and pr.tipo_estudo::text = 'ampliacao' then 'Estudo 3D aprovado'
      else 'Fachada aprovada' end
    from projeto_tarefas t
   where i.tarefa_id = t.id and t.projeto_id = p_projeto and t.etapa_codigo in ('09', '13')
     and i.texto in ('Aceite dado pelo cliente (registrar data e versão)', 'Ata e projeto: dado aceite pelo cliente');
  delete from projeto_tarefa_itens i using projeto_tarefas t
   where i.tarefa_id = t.id and t.projeto_id = p_projeto and t.etapa_codigo in ('07', '11')
     and i.texto = 'Aceite do cliente (registrar data e versão)' and not i.feito;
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
    for m in select * from tarefa_modelos tm where tm.etapa_codigo = e.etapa_codigo and tm.variante = any (vars) order by tm.ordem loop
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

do $$ declare r record; begin
  for r in select id from projetos where status in ('ativo', 'pausado') loop perform sincronizar_tarefas_projeto(r.id); end loop;
end $$;
