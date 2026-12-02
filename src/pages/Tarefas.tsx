import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import type { Profile } from '../lib/types';
import { SETOR, fmtData } from '../lib/labels';
import { ehParceiro, usePerfil, verTudo } from '../lib/perfil';
import { GrupoTarefas, carregarTarefas, unicaPorProjeto } from '../lib/tarefas';
import TarefasAvulsas from '../components/TarefasAvulsas';
import Checklist from '../components/Checklist';
import { REF_PADRAO } from '../lib/kpis';
import { Medidor } from '../components/graficos';
import Cronograma from '../components/Cronograma';
import Calendario from '../components/Calendario';
import { carregarCronograma } from '../lib/carga';
import type { Crono, Evento } from '../lib/cronograma';
import { Carregando, Vazio } from '../ui/Holo';
import { CronometroMini } from '../components/Cronometro';
import GanttEtapas from '../components/GanttEtapas';
import { useTemposDe } from '../lib/tempo';

type Vista = 'projetos' | 'checklists' | 'lista' | 'quadro' | 'kanban' | 'cronograma' | 'calendario';
const VISTAS: [Vista, string][] = [['projetos', 'Por projeto'], ['checklists', 'Checklists'], ['lista', 'Lista'], ['quadro', 'Quadro'], ['kanban', 'Kanban'], ['cronograma', 'Gantt'], ['calendario', 'Calendário']];

/** Fluxo de trabalho do profissional: as tarefas dos protocolos, já provisionadas e atribuídas a ele. */
export default function Tarefas() {
  const eu = usePerfil();
  const admin = eu.perfil === 'admin';
  const tudo = verTudo(eu);
  const parceiro = ehParceiro(eu);
  const [pessoas, setPessoas] = useState<Profile[]>([]);
  const [alvoId, setAlvoId] = useState(eu.id);
  const [grupos, setGrupos] = useState<GrupoTarefas[] | null>(null);
  const [vista, setVista] = useState<Vista>('projetos');
  const [mostrarTudo, setMostrarTudo] = useState<Record<string, boolean>>({});
  const todas = alvoId === 'todas';
  const [foco, setFoco] = useState<'' | 'agora' | 'concluida' | 'seguir'>('');
  const [abertos, setAbertos] = useState<Record<string, boolean>>({});
  const [chaveAbrir, setChaveAbrir] = useState(0);
  const [entregaveis, setEntregaveis] = useState<Map<string, { feitos: number; total: number }>>(new Map());
  const [agenda, setAgenda] = useState<{ crono: Crono; eventos: Evento[] } | null>(null);
  useEffect(() => { if ((vista === 'cronograma' || vista === 'calendario') && !agenda) carregarCronograma().then(setAgenda).catch(() => setAgenda({ crono: { linhas: [], inicio: Date.now(), fim: Date.now() }, eventos: [] })); }, [vista, agenda]);

  useEffect(() => {
    supabase.from('profiles').select('*').neq('perfil', 'cliente').eq('ativo', true).order('nome')
      .then(({ data }) => setPessoas((data as Profile[]) ?? []));
  }, []);
  const alvo = pessoas.find((p) => p.id === alvoId) ?? (alvoId === eu.id ? eu : null);

  const carregar = useCallback(async () => { if (todas) setGrupos(await carregarTarefas('todas')); else if (alvo) setGrupos(await carregarTarefas(alvo)); }, [alvo, todas]);
  useEffect(() => { carregar(); }, [carregar]);

  const marcarItem = (iid: string, patch: Partial<import('../lib/types').ProjetoItem>) => setGrupos((gs) => gs && gs.map((g) => {
    if (!g.itens.some((x) => x.id === iid)) return g;
    const itens = g.itens.map((x) => (x.id === iid ? { ...x, ...patch } : x));
    return { ...g, itens, pendentes: itens.filter((x) => !x.feito).length };
  }));
  const atribuirTarefa = (tid: string, patch: Partial<import('../lib/types').ProjetoTarefa>) => setGrupos((gs) => gs && gs.map((g) => (g.tarefas.some((t) => t.id === tid) ? { ...g, tarefas: g.tarefas.map((t) => (t.id === tid ? { ...t, ...patch } : t)) } : g)));
  const idsProj = [...new Set((grupos ?? []).map((g) => g.projeto.id))].sort().join(',');
  useEffect(() => {
    if (!idsProj) return;
    supabase.from('projeto_entregaveis').select('projeto_id,feito').in('projeto_id', idsProj.split(',')).then(({ data, error }) => {
      if (error) return;
      const m = new Map<string, { feitos: number; total: number }>();
      for (const x of (data as { projeto_id: string; feito: boolean }[]) ?? []) { const c = m.get(x.projeto_id) ?? { feitos: 0, total: 0 }; c.total++; if (x.feito) c.feitos++; m.set(x.projeto_id, c); }
      setEntregaveis(m);
    });
  }, [idsProj]);
  const temp = useTemposDe((grupos ?? []).map((g) => g.projeto.id));
  const [detalhe, setDetalhe] = useState('');
  const nomes = new Map(pessoas.map((p) => [p.id, p.nome]));
  const agora = grupos?.filter((g) => g.status === 'em_andamento') ?? [];
  const agoraUnica = grupos ? unicaPorProjeto(grupos) : [];   // uma atividade por projeto, a que está em aberto
  const [expandidos, setExpandidos] = useState<Record<string, boolean>>({});
  const atrasadas = grupos?.filter((g) => g.status === 'concluida') ?? [];
  const aSeguir = grupos?.filter((g) => g.status === 'pendente') ?? [];
  const itensAgora = agora.reduce((s, g) => s + g.pendentes, 0);
  const fila = alvo && !todas && (alvo.setor === 'administrativo' || alvo.setor === 'comercial');
  const atrasada = (g: GrupoTarefas) => g.diasNaEtapa !== null && g.diasNaEtapa > (REF_PADRAO[g.etapa.codigo] ?? 7);
  const quem = (g: GrupoTarefas) => [...new Set(g.tarefas.map((t) => (t.responsavel_id ? nomes.get(t.responsavel_id) ?? '—' : `Fila ${SETOR[t.setor_fila ?? 'administrativo']}`)))].join(', ');
  const total = (g: GrupoTarefas) => g.itens.length;
  const Situacao = ({ g }: { g: GrupoTarefas }) => (
    g.status === 'concluida' ? <span className="situ atrasada">▲ Pendência em etapa concluída</span>
      : g.status === 'pendente' ? <span className="mudo">A seguir</span>
      : parceiro ? <span className="situ ok">Em andamento</span>   // arquiteto parceiro não vê prazos
      : atrasada(g) ? <span className="situ grave">▲ Atrasada · {Math.round(g.diasNaEtapa!)} d</span> : <span className="situ ok">✓ Em andamento</span>
  );

  const grupoCard = (g: GrupoTarefas, aberto: boolean) => (
    <section className="card tarefa-grupo" key={g.projeto.id + g.etapa.codigo}>
      <div className="grupo-h">
        <h3><Link to={`/projetos/${g.projeto.id}`}>{g.projeto.nome}</Link></h3>
        <span className="mudo pequeno">{g.projeto.clientes?.nome} · etapa {g.etapa.codigo} · {g.etapa.titulo}</span>
        <span style={{ marginLeft: 'auto' }}><CronometroMini projetoId={g.projeto.id} etapaCodigo={g.etapa.codigo} fechadoSeg={temp.fechado.get(`${g.projeto.id}|${g.etapa.codigo}`) ?? 0} ativo={temp.ativo} bloqueio={g.projeto.status === 'pausado' ? 'Projeto pausado' : undefined} /></span>
      </div>
      <Checklist etapa={g.etapa.codigo} tarefas={g.tarefas} itens={g.itens} nomes={nomes} editavel={eu.perfil !== 'gestor'}
        meuId={eu.id} podeAtribuir={admin} pessoas={pessoas} onChange={carregar} aoMarcarItem={marcarItem} aoAtribuir={atribuirTarefa} aberto={aberto} titulo={`${g.pendentes} item(ns) a fazer`} />
    </section>
  );

  return (
    <>
      <div className="titulo"><h1>{todas ? 'Todas as tarefas' : alvoId === eu.id ? 'Minhas tarefas' : `Tarefas de ${alvo?.nome ?? ''}`}</h1></div>
      <p className="mudo">
        As tarefas dos protocolos nascem sozinhas quando o projeto é aberto e já chegam atribuídas: o responsável pelo projeto, o profissional da especialidade na equipe ou a fila do setor
        {fila ? ` (${SETOR[alvo!.setor]}). Use “Assumir” para pegar uma tarefa da fila.` : '.'}
      </p>
      <div className="filtros filtros-linha">
        {tudo && (
          <select id="tarefas-pessoa" value={alvoId} onChange={(e) => { setGrupos(null); setAlvoId(e.target.value); }}>
            <option value="todas">Todas as pessoas</option>
            {pessoas.map((p) => <option key={p.id} value={p.id}>{p.id === eu.id ? `${p.nome} (eu)` : p.nome}</option>)}
          </select>
        )}
        <div className="seg vistas" role="radiogroup" aria-label="Visualização">
          {VISTAS.filter(([k]) => !parceiro || (k !== 'cronograma' && k !== 'calendario')).map(([k, v]) => <button key={k} role="radio" aria-checked={vista === k} className={vista === k ? 'on' : ''} onClick={() => setVista(k)}>{v}</button>)}
        </div>
      </div>

      <div className="kpis">
        {([['agora', itensAgora, 'itens a fazer agora', ''], ['agora', agora.length, 'etapas em andamento', ''], ['concluida', atrasadas.length, 'pendências em etapas concluídas', atrasadas.length ? 'alerta' : ''], ['seguir', aSeguir.length, 'etapas a seguir (a próxima de cada projeto)', '']] as ['agora' | 'concluida' | 'seguir', number, string, string][]).map(([k, n, rot, cls]) => (
          <button key={rot} type="button" className={`kpi kpi-btn${foco === k ? ' on' : ''}`} aria-pressed={foco === k} onClick={() => { setFoco(foco === k ? '' : k); if (vista !== 'projetos' && vista !== 'checklists') setVista('projetos'); }} title="Clique para ver só estas tarefas; clique de novo para voltar">
            <b className={cls}>{n}</b><span>{rot}</span>
          </button>
        ))}
      </div>
      {alvoId === eu.id && vista !== 'cronograma' && vista !== 'calendario' && <TarefasAvulsas pessoas={pessoas} />}
      {foco && <p className="pequeno mudo">Mostrando só: {{ agora: 'etapas em andamento', concluida: 'pendências em etapas concluídas', seguir: 'próxima etapa de cada projeto' }[foco]}. <button className="link" onClick={() => setFoco('')}>Mostrar tudo</button></p>}

      {grupos === null && <Carregando tipo="cartoes" n={2} />}
      {grupos && grupos.length === 0 && <section className="card"><p className="mudo">Nenhuma tarefa para {todas ? 'os projetos visíveis' : alvoId === eu.id ? 'você' : alvo?.nome} no momento.</p></section>}

      {(vista === 'cronograma' || vista === 'calendario') && (
        <section className="card viz">
          <h2>{vista === 'cronograma' ? 'Gantt dos projetos em andamento' : 'Calendário de prazos'}</h2>
          <p className="mudo pequeno">Mostra todos os projetos que você pode ver, sem filtrar por pessoa. O prazo de cada etapa vem do prazo de referência (mediana da equipe ou padrão); as etapas seguintes são projetadas em sequência a partir de hoje.</p>
          {!agenda ? <Carregando n={3} /> : vista === 'cronograma'
            ? (agenda.crono.linhas.length === 0 ? <p className="mudo">Nenhum projeto em andamento.</p> : (
              <>
                <Cronograma crono={agenda.crono} />
                <label style={{ marginTop: 'var(--sp-4)' }}>Detalhar as etapas de um projeto
                  <select id="gantt-projeto" value={detalhe} onChange={(e) => setDetalhe(e.target.value)}>
                    <option value="">— escolher projeto —</option>
                    {agenda.crono.linhas.map((l) => <option key={l.projeto.id} value={l.projeto.id}>{l.projeto.nome}</option>)}
                  </select>
                </label>
                {agenda.crono.linhas.filter((l) => l.projeto.id === detalhe).map((l) => <GanttEtapas key={l.projeto.id} linha={l} inicio={agenda.crono.inicio} fim={agenda.crono.fim} />)}
              </>
            ))
            : <Calendario eventos={agenda.eventos} />}
        </section>
      )}

      {vista === 'lista' && grupos && grupos.length > 0 && (() => {
        const linhas = (foco === 'concluida' ? atrasadas : foco === 'seguir' ? aSeguir : agoraUnica);
        const proximas = (pid: string, exceto: GrupoTarefas) => grupos.filter((x) => x.projeto.id === pid && x !== exceto && x.status !== 'em_andamento');
        return (
          <div className="viz-tab card"><table className="tab-projetos">
            <thead><tr><th>Projeto</th><th>Etapa em andamento</th><th>Situação</th><th>Responsáveis</th><th>Itens</th></tr></thead>
            <tbody>
              {linhas.map((g) => {
                const mais = proximas(g.projeto.id, g), aberto = !!expandidos[g.projeto.id];
                return [
                  <tr key={g.projeto.id + g.etapa.codigo}>
                    <td>{mais.length > 0 && <button type="button" className="link" aria-expanded={aberto} aria-label={`${aberto ? 'Esconder' : 'Ver'} as próximas etapas de ${g.projeto.nome}`} onClick={() => setExpandidos({ ...expandidos, [g.projeto.id]: !aberto })}>{aberto ? '▾' : '▸'}</button>} <Link to={`/projetos/${g.projeto.id}`}><b>{g.projeto.nome}</b></Link><div className="mudo pequeno">{g.projeto.clientes?.nome}</div></td>
                    <td>{g.etapa.codigo} · {g.etapa.rotulo}</td>
                    <td><Situacao g={g} /></td>
                    <td>{quem(g)}</td>
                    <td><span className="viz-pct"><Medidor valor={total(g) - g.pendentes} max={Math.max(1, total(g))} aviso={2} perigo={2} rotulo="Itens feitos" /><em>{total(g) - g.pendentes}/{total(g)}</em></span></td>
                  </tr>,
                  ...(aberto ? mais.map((x) => (
                    <tr key={x.projeto.id + x.etapa.codigo + 'mais'} className="linha-sub">
                      <td className="mudo pequeno" style={{ paddingLeft: 28 }}>próxima</td><td className="mudo">{x.etapa.codigo} · {x.etapa.rotulo}</td><td><Situacao g={x} /></td><td className="mudo">{quem(x)}</td>
                      <td><span className="viz-pct"><Medidor valor={total(x) - x.pendentes} max={Math.max(1, total(x))} aviso={2} perigo={2} rotulo="Itens feitos" /><em>{total(x) - x.pendentes}/{total(x)}</em></span></td>
                    </tr>)) : []),
                ];
              })}
            </tbody>
          </table>{linhas.length === 0 && <p className="mudo pequeno">Nada aqui. Use os botões acima para trocar o filtro.</p>}</div>
        );
      })()}

      {vista === 'kanban' && grupos && grupos.length > 0 && (() => {
        type Cartao = { id: string; titulo: string; g: GrupoTarefas; feitos: number; total: number; prio: string; quem: string; col: 'aguardando' | 'afazer' | 'fazendo' | 'concluida' };
        const cartoes: Cartao[] = grupos.flatMap((g) => g.tarefas.map((t) => {
          const its = g.itens.filter((i) => i.tarefa_id === t.id), feitos = its.filter((i) => i.feito).length;
          const col = g.status === 'pendente' ? 'aguardando' : its.length > 0 && feitos === its.length ? 'concluida' : feitos > 0 ? 'fazendo' : 'afazer';
          return { id: t.id, titulo: t.titulo, g, feitos, total: its.length, prio: t.prioridade, quem: t.responsavel_id ? nomes.get(t.responsavel_id) ?? '—' : `Fila ${SETOR[t.setor_fila ?? 'administrativo']}`, col } as Cartao;
        }));
        const COLS: [Cartao['col'], string, string][] = [['concluida', 'Concluídas', 'var(--st-good)'], ['fazendo', 'Fazendo', 'var(--amber)'], ['afazer', 'A fazer', 'var(--s1)'], ['aguardando', 'Aguardando a etapa (a seguir)', 'var(--ink3)']];
        return (
          <>
            <p className="mudo pequeno">Cada cartão é uma tarefa dos protocolos. Ela anda sozinha: sai de “A fazer” quando o primeiro item é marcado e vai para “Concluídas” quando o último é marcado. Clique para abrir o checklist no projeto.</p>
            <div className="quadro kanban">
              {COLS.map(([k, titulo, cor]) => {
                const lista = cartoes.filter((c) => c.col === k);
                const lim = mostrarTudo['k' + k] ? lista.length : 12;
                return (
                  <section className="coluna" key={k} aria-label={titulo}>
                    <header><i style={{ background: cor }} /><b>{titulo}</b><span className="badge">{lista.length}</span></header>
                    <div className="coluna-corpo">
                      {lista.length === 0 && <p className="mudo pequeno">Nada aqui.</p>}
                      {lista.slice(0, lim).map((c) => (
                        <Link key={c.id} className="cartao-quadro" to={`/projetos/${c.g.projeto.id}`}>
                          <b>{c.titulo}</b>
                          <span className="mudo pequeno">{c.g.projeto.nome} · etapa {c.g.etapa.codigo}</span>
                          <span className="viz-pct"><Medidor valor={c.feitos} max={Math.max(1, c.total)} aviso={2} perigo={2} rotulo="Itens feitos" /><em>{c.feitos}/{c.total}</em></span>
                          <span className="rodape-cartao"><span className="mudo pequeno">{c.quem}</span><span className={`ck-prio ${c.prio}`}>{c.prio}</span></span>
                        </Link>
                      ))}
                      {lista.length > 12 && <button onClick={() => setMostrarTudo({ ...mostrarTudo, ['k' + k]: !mostrarTudo['k' + k] })}>{mostrarTudo['k' + k] ? 'Mostrar menos' : `Mostrar mais (${lista.length - 12})`}</button>}
                    </div>
                  </section>
                );
              })}
            </div>
          </>
        );
      })()}

      {vista === 'quadro' && grupos && grupos.length > 0 && (
        <div className="quadro">
          {([['Agora', agoraUnica, 'var(--s1)'], ['A seguir', aSeguir, 'var(--ink3)'], ['Pendências em etapas concluídas', atrasadas, 'var(--amber)']] as [string, GrupoTarefas[], string][]).map(([titulo, itens, cor]) => (
            <section className="coluna" key={titulo}>
              <header><i style={{ background: cor }} /><b>{titulo}</b><span className="badge">{itens.length}</span></header>
              <div className="coluna-corpo">
                {itens.length === 0 && <p className="mudo pequeno">Nada aqui.</p>}
 {(mostrarTudo[titulo] ? itens : itens.slice(0, 10)).map((g) => (
                  <Link key={g.projeto.id + g.etapa.codigo} className="cartao-quadro" to={`/projetos/${g.projeto.id}`}>
                    <b>{g.projeto.nome}</b>
                    <span className="mudo pequeno">{g.etapa.codigo} · {g.etapa.titulo}</span>
                    <span className="pequeno">{g.pendentes} de {total(g)} item(ns) a fazer</span>
                    <span className="rodape-cartao"><span className="mudo pequeno">{quem(g)}</span><Situacao g={g} /></span>
                  </Link>
                ))}
                {itens.length > 10 && <button onClick={() => setMostrarTudo({ ...mostrarTudo, [titulo]: !mostrarTudo[titulo] })}>{mostrarTudo[titulo] ? 'Mostrar menos' : `Mostrar mais (${itens.length - 10})`}</button>}
              </div>
            </section>
          ))}
        </div>
      )}

      {vista === 'projetos' && grupos && grupos.length > 0 && (() => {
        const visiveis = grupos.filter((g) => !foco || (foco === 'agora' ? g.status === 'em_andamento' : foco === 'concluida' ? g.status === 'concluida' : g.status === 'pendente'));
        const porProjeto = new Map<string, GrupoTarefas[]>();
        for (const g of visiveis) porProjeto.set(g.projeto.id, [...(porProjeto.get(g.projeto.id) ?? []), g]);
        const lista = [...porProjeto.values()].sort((a, b) => (a[0].projeto.nome).localeCompare(b[0].projeto.nome));
        return (
          <>
            <div className="acoes">
              <span className="mudo pequeno">{lista.length} projeto(s)</span>
              <button onClick={() => { setAbertos(Object.fromEntries(lista.map((l) => [l[0].projeto.id, true]))); setChaveAbrir((n) => n + 1); }}>Abrir todos</button>
              <button onClick={() => { setAbertos({}); setChaveAbrir((n) => n + 1); }}>Fechar todos</button>
            </div>
            {lista.map((gs) => {
              const p = gs[0].projeto;
              const and = gs.filter((g) => g.status === 'em_andamento'), pen = gs.filter((g) => g.status === 'concluida'), seg = gs.filter((g) => g.status === 'pendente');
              
              return (
                <details className="card projeto-grupo" key={`${p.id}-${chaveAbrir}`} open={!!abertos[p.id]} onToggle={(e) => { const o = (e.currentTarget as HTMLDetailsElement).open; setAbertos((a) => (a[p.id] === o ? a : { ...a, [p.id]: o })); }}>
                  <summary>
                    <b>{p.nome}</b><span className="mudo pequeno"> {p.clientes?.nome}</span>
                    <span className="resumo-projeto">
                      {entregaveis.get(p.id) && <Link className="tag" to={`/projetos/${p.id}`} onClick={(e) => e.stopPropagation()} title="Entregáveis do contrato deste cliente">Contrato: {entregaveis.get(p.id)!.feitos}/{entregaveis.get(p.id)!.total} entregas</Link>}
                      {and.length > 0 && <span className="tag e-em_andamento">{`${and[0].etapa.codigo} em andamento`} · {and[0].pendentes} item(ns)</span>}
                      {pen.length > 0 && <span className="tag pendencia">{pen.length} pendência(s)</span>}
                      {seg.length > 0 && <span className="tag">a seguir: {seg[0].etapa.codigo} · {seg[0].etapa.rotulo}</span>}
                    </span>
                  </summary>
                  {and.slice(0, 1).map((g) => grupoCard(g, true))}
                  {(and.length > 1 || pen.length > 0 || seg.length > 0) && (
                    <details className="grupo-etapas"><summary>Próximas etapas e pendências deste projeto</summary>
                      {and.slice(1).map((g) => grupoCard(g, true))}
                      {pen.map((g) => grupoCard(g, true))}
                      {seg.map((g) => grupoCard(g, false))}
                    </details>
                  )}
                </details>
              );
            })}
          </>
        );
      })()}

      {vista === 'checklists' && grupos && grupos.length > 0 && (() => {
        // visão de “a fazer agora”: uma lista corrida de itens para marcar, sem cartões por projeto
        const base = foco === 'concluida' ? atrasadas : foco === 'seguir' ? aSeguir : agoraUnica;
        const linhas = base.flatMap((g) => g.tarefas.flatMap((t) => g.itens.filter((i) => i.tarefa_id === t.id && !i.feito).map((i) => ({ g, t, i }))))
          .sort((a, b) => a.g.projeto.nome.localeCompare(b.g.projeto.nome) || a.g.etapa.ordem - b.g.etapa.ordem || a.t.ordem - b.t.ordem || a.i.ordem - b.i.ordem);
        const marcar = async (i: import('../lib/types').ProjetoItem) => {
          marcarItem(i.id, { feito: true, feito_por: eu.id, feito_em: new Date().toISOString() });
          const { error } = await supabase.from('projeto_tarefa_itens').update({ feito: true }).eq('id', i.id);
          if (error) marcarItem(i.id, { feito: false, feito_por: null, feito_em: null });
        };
        return (
          <section className="card lista-itens" aria-label="Itens a fazer">
            <h2>Itens a fazer <span className="badge">{linhas.length}</span></h2>
            <p className="mudo pequeno" style={{ margin: '0 0 8px' }}>Marque aqui o que já fez. Para informar datas, campos e documentos, abra o projeto.</p>
            {linhas.length === 0 && <p className="mudo">Nada a fazer neste filtro.</p>}
            <ul className="lista">
              {linhas.map(({ g, t, i }) => (
                <li key={i.id} className="item-solto">
                  <label className="ck-item"><input type="checkbox" checked={false} disabled={eu.perfil === 'gestor'} onChange={() => marcar(i)} aria-label={`Marcar: ${i.texto ?? t.titulo}`} />
                    <span className="ck-texto">{i.texto ?? t.titulo}{i.texto && t.titulo !== i.texto && <span className="mudo pequeno"> · {t.titulo}</span>}</span></label>
                  <Link className="tag" to={`/projetos/${g.projeto.id}`}>{g.projeto.nome} · {g.etapa.codigo}</Link>
                </li>
              ))}
            </ul>
          </section>
        );
      })()}
    </>
  );
}
