-- 0034 · Entregas do contrato ligadas às etapas do fluxo (perfil e serviços → etapa que produz a entrega).
create or replace function etapa_do_entregavel(p_texto text, p_servico text) returns text language plpgsql immutable as $$
declare cat text := regexp_replace(coalesce(p_servico, ''), '-\d+$', '');
begin
  if p_servico is not null then
    if cat in ('estrutural', 'hidro', 'eletrico', 'reuso', 'pontos') then return '19'; end if;
    if cat = 'interiores' then return case when p_texto ~* 'detalh|marcenaria|marmoraria|forro|esquadria|pontos t[eé]cnicos|luminot|eletros' then '18' else '17' end; end if;
    if cat = 'prefeitura' then return case when p_texto ~* 'habite' then 'H3' else '25' end; end if;
  end if;
  return case
    when p_texto ~* 'condom[ií]nio' then '26'
    when p_texto ~* 'aprova[cç][aã]o.*prefeitura|prefeitura|aprova ?digital|documenta[cç][aã]o t[eé]cnica|unifica|desmembr|averba|desdobro|regulariza|cno' then '25'
    when p_texto ~* 'habite-?se' then 'H3'
    when p_texto ~* 'briefing|ideia do cliente|programa de necessidades' then '05'
    when p_texto ~* 'levantamento|aferi' then '06'
    when p_texto ~* 'interiores' then '17'
    when p_texto ~* 'fotorrealismo|tour|3d|fachada|parte interna|volumetri' then '11'
    when p_texto ~* 'layout|fluxos|ventila|ilumina[cç][aã]o natural|cria[cç][aã]o personalizada|croqui|planta' then '07'
    when p_texto ~* 'projeto arquitet[oô]nico' then '15'
    else null end;
end $$;
update projeto_entregaveis set etapa_codigo = etapa_do_entregavel(texto, servico_id)
 where etapa_codigo is null and exists (select 1 from etapa_modelos m where m.codigo = etapa_do_entregavel(texto, servico_id));
update projeto_entregaveis set texto = 'Aprovação e acompanhamento no condomínio (se necessário)' where texto = 'Projeto para Aprovação em Condomínio (se necessário)';
update projeto_entregaveis set texto = 'Aprovação e acompanhamento na Prefeitura + Documentação' where texto = 'Projeto para Aprovação na Prefeitura + Documentação';
delete from projeto_entregaveis where texto ilike 'Reunião de apresentação%' and not feito;
