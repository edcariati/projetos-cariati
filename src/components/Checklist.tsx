import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import type { Profile, ProjetoItem, ProjetoTarefa, Tempo } from '../lib/types';
import { SETOR, fmtData, fmtDur, fmtRelogio } from '../lib/labels';
import type { Cliente } from '../lib/types';
import { campoDoItem, valorCampo, valorParaBanco } from '../lib/camposInfo';
import { aoMudar, cronometroAtivo, iniciarCronometro, pararCronometro, segundosEntre } from '../lib/tempo';

const SEM_RECURSO = 'Este recurso ainda não está liberado no banco de dados do app. Avise o administrador.';
/** Tipos de item de aceite: o envio pede data e versão; a oficialização (cliente assinou) pede a data do aceite. */
const tipoAceite = (t: string | null | undefined): 'envio' | 'oficializado' | 'outro' | null => {
  const x = t ?? '';
  if (/revisar/i.test(x)) return null;
  if (/aceite oficializado|aprovad[ao]\b|dado aceite|aceite dado|aceite assinado/i.test(x)) return 'oficializado';
  if (/enviar\b.*\bpara (o )?aceite/i.test(x) && !/\bata\b/i.test(x)) return 'envio';
  return /aceite/i.test(x) ? 'outro' : null;
};

/** Tarefas e checklist de uma etapa (protocolo do escritório). A data e quem marcou ficam registrados sozinhos. */
export default function Checklist({ etapa, tarefas, itens, nomes, editavel, onChange, titulo = '', aberto, pessoas, meuId, podeAtribuir, aoMarcarItem, aoAtribuir, podeEditarLista, projetoId, cliente, aoSalvarCampo }: {
  etapa: string; tarefas: ProjetoTarefa[]; itens: ProjetoItem[]; nomes: Map<string, string>;
  editavel: boolean; onChange: () => void; titulo?: string; aberto?: boolean;
  pessoas?: Profile[]; meuId?: string; podeAtribuir?: boolean;
  /** Permite incluir e excluir itens do checklist deste projeto (o protocolo-modelo não muda). */
  podeEditarLista?: boolean;
  /** Quando informado, cada tarefa ganha o seu cronômetro (o tempo soma no total da etapa). */
  projetoId?: string;
  /** Cadastro do cliente: itens que pedem uma informação (metragem, lote, endereço…) abrem um campo que grava nele. */
  cliente?: Partial<Cliente> | null;
  aoSalvarCampo?: (campo: string, valor: string | number | boolean | null) => Promise<void>;
  /** Quando informados, a tela muda na hora e o servidor é atualizado em segundo plano (sem recarregar tudo). */
  aoMarcarItem?: (id: string, patch: Partial<ProjetoItem>) => void;
  aoAtribuir?: (id: string, patch: Partial<ProjetoTarefa>) => void;
}) {
  const [editando, setEditando] = useState(false);
  // a aba só fecha quando a pessoa fecha: marcar item, usar o cronômetro ou recarregar não a recolhe
  const [aberta, setAberta] = useState(!!aberto);
  useEffect(() => { if (aberto) setAberta(true); }, [aberto]);
  const [novoTexto, setNovoTexto] = useState<Record<string, string>>({});
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const minhas = tarefas.filter((t) => t.etapa_codigo === etapa).sort((a, b) => a.ordem - b.ordem);
  if (!minhas.length) return null;
  const doEtapa = itens.filter((i) => minhas.some((t) => t.id === i.tarefa_id));
  const feitos = doEtapa.filter((i) => i.feito).length;
  // tempo de cada item calculado pelas marcações (do item anterior até este), sem ninguém lançar; pausas longas ficam de fora
  const ordemFeitos = doEtapa.filter((i) => i.feito && i.feito_em).sort((a, b) => new Date(a.feito_em!).getTime() - new Date(b.feito_em!).getTime());
  const tempoDe = new Map<string, number>();
  ordemFeitos.forEach((i, k) => { if (!k) return; const d = (new Date(i.feito_em!).getTime() - new Date(ordemFeitos[k - 1].feito_em!).getTime()) / 1000; if (d >= 60 && d <= 8 * 3600) tempoDe.set(i.id, d); });

  async function alternar(i: ProjetoItem) {
    if (!aoMarcarItem) { await supabase.from('projeto_tarefa_itens').update({ feito: !i.feito }).eq('id', i.id); return onChange(); }
    const antes = { feito: i.feito, feito_por: i.feito_por, feito_em: i.feito_em };
    aoMarcarItem(i.id, !i.feito ? { feito: true, feito_por: meuId ?? i.feito_por, feito_em: new Date().toISOString() } : { feito: false, feito_por: null, feito_em: null });
    const { error } = await supabase.from('projeto_tarefa_itens').update({ feito: !i.feito }).eq('id', i.id);
    if (error) { aoMarcarItem(i.id, antes); onChange(); return; }
    if (!i.feito) {
      // automação: a data do aceite entra sozinha e o cronômetro liga se não houver nenhum rodando
      const ta = tipoAceite(i.texto);
      if (ta && !i.nota) await anotar(i, new Date().toLocaleDateString('pt-BR'));
      if (aberto && projetoId && !etapa.startsWith('P') && editavel) {
        try { if (!(await cronometroAtivo())) { await iniciarCronometro(projetoId, etapa, i.tarefa_id); setAviso('Cronômetro ligado sozinho ao marcar o item. Ele para quando você ficar parado ou tocar em ■.'); } } catch { /* sem cronômetro: segue sem */ }
      }
    }
  }

  async function incluir(t: ProjetoTarefa, ordemMax: number) {
    const texto = (novoTexto[t.id] ?? '').trim();
    if (!texto || !projetoId) return;
    setErro('');
    const { error } = await supabase.from('projeto_tarefa_itens').insert({ tarefa_id: t.id, projeto_id: projetoId, ordem: ordemMax + 1, texto });
    if (error) return setErro(/policy|permission|denied/i.test(error.message) ? SEM_RECURSO : error.message);
    setNovoTexto({ ...novoTexto, [t.id]: '' }); onChange();
  }
  async function excluir(i: ProjetoItem) {
    setErro('');
    const { error, data } = await supabase.from('projeto_tarefa_itens').delete().eq('id', i.id).select('id');
    if (error || !data?.length) return setErro(error?.message ?? SEM_RECURSO);
    onChange();
  }
  async function anotar(i: ProjetoItem, nota: string) {
    setErro('');
    const { error } = await supabase.from('projeto_tarefa_itens').update({ nota: nota.trim() || null }).eq('id', i.id);
    if (error) return setErro(SEM_RECURSO);
    aoMarcarItem?.(i.id, { nota: nota.trim() || null });
  }

  /** Informação pedida pelo item: grava no cadastro do cliente e marca o item. */
  async function salvarInfo(i: ProjetoItem, txt: string) {
    const k = campoDoItem(i.texto); if (!k || !aoSalvarCampo) return;
    setErro('');
    try { await aoSalvarCampo(String(k.campo), valorParaBanco(k, txt)); } catch (e) { return setErro((e as Error).message); }
    if (txt.trim() && !i.feito) await alternar(i);
  }
  async function agendar(i: ProjetoItem, valor: string) {
    setErro('');
    const iso = valor ? new Date(valor).toISOString() : null;
    const { error } = await supabase.from('projeto_tarefa_itens').update({ agenda_em: iso }).eq('id', i.id);
    if (error) return setErro(SEM_RECURSO);
    aoMarcarItem?.(i.id, { agenda_em: iso }); onChange();
    if (iso && !i.feito) await alternar(i);   // marcar a reunião conclui o item de agendamento
  }
  /** Fim previsto da reunião (a janela vai do início previsto até este horário). */
  async function agendarFim(i: ProjetoItem, valor: string) {
    setErro('');
    const iso = valor ? new Date(valor).toISOString() : null;
    const { error } = await supabase.from('projeto_tarefa_itens').update({ agenda_fim: iso }).eq('id', i.id);
    if (error) return setErro(SEM_RECURSO);
    aoMarcarItem?.(i.id, { agenda_fim: iso });
  }
  const paraCampoData = (iso: string | null | undefined) => { if (!iso) return ''; const d = new Date(iso); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
  // a reunião aparece na etapa dela com a data marcada na etapa de agendamento (a mais próxima antes dela)
  const agendaDaEtapa = itens.filter((x) => x.agenda_em).map((x) => ({ x, cod: tarefas.find((t) => t.id === x.tarefa_id)?.etapa_codigo ?? '' }))
    .filter((y) => y.cod <= etapa).sort((p, q) => (q.cod > p.cod ? 1 : q.cod < p.cod ? -1 : 0))[0]?.x.agenda_em ?? null;

  const linhaItem = (t: ProjetoTarefa, i: ProjetoItem, rotulo: string, prio?: string) => {
    const k = cliente && aoSalvarCampo ? campoDoItem(i.texto) : null;
    const pedeAgenda = /^(marcar|agendar)\b.*reuni/i.test(i.texto ?? '') || /^agendar\b/i.test(i.texto ?? '');
    return (
      <div className="ck-linha" key={i.id}>
        <ItemLinha i={i} rotulo={rotulo} nomes={nomes} editavel={editavel} alternar={alternar} prio={prio} tempo={tempoDe.get(i.id)} />
        {k && (i.feito || !!valorCampo(cliente, k)) && (
          <label className="ck-info pequeno">{k.rotulo}
            {k.tipo === 'sim_nao'
              ? <select disabled={!editavel} value={valorCampo(cliente, k)} onChange={(e) => salvarInfo(i, e.target.value)}><option value="">—</option><option value="sim">Sim</option><option value="nao">Não</option></select>
              : <input disabled={!editavel} inputMode={k.tipo === 'numero' ? 'decimal' : undefined} defaultValue={valorCampo(cliente, k)} placeholder={`Informe: ${k.rotulo.toLowerCase()}`} onBlur={(e) => e.target.value !== valorCampo(cliente, k) && salvarInfo(i, e.target.value)} />}
          </label>
        )}
        {pedeAgenda && (i.feito || !!i.agenda_em) && (
          <label className="ck-info pequeno">Data e horário da reunião
            <input type="datetime-local" disabled={!editavel} defaultValue={paraCampoData(i.agenda_em)} onBlur={(e) => e.target.value !== paraCampoData(i.agenda_em) && agendar(i, e.target.value)} />
          </label>
        )}
        {pedeAgenda && (i.feito || !!i.agenda_fim) && (
          <label className="ck-info pequeno">Horário previsto para terminar
            <input type="datetime-local" disabled={!editavel} defaultValue={paraCampoData(i.agenda_fim)} min={paraCampoData(i.agenda_em) || undefined} onBlur={(e) => e.target.value !== paraCampoData(i.agenda_fim) && agendarFim(i, e.target.value)} />
          </label>
        )}
        {editando && editavel && i.texto !== null && <button className="link perigo" aria-label={`Excluir o item ${i.texto}`} onClick={() => excluir(i)}>✕ excluir</button>}
        {tipoAceite(i.texto) && i.feito && editavel && (
          <label className="ck-aceite pequeno">{tipoAceite(i.texto) === 'oficializado' ? 'Data do aceite oficializado' : 'Data e versão do aceite'}
            <input key={i.nota ?? ''} defaultValue={i.nota ?? ''} placeholder={tipoAceite(i.texto) === 'oficializado' ? 'ex.: 14/10/2026' : 'ex.: 14/10/2026 · versão 2'} onBlur={(e) => e.target.value !== (i.nota ?? '') && anotar(i, e.target.value)} />
          </label>
        )}
        {tipoAceite(i.texto) && i.feito && !editavel && i.nota && <span className="pequeno mudo"> Aceite: {i.nota}</span>}
      </div>
    );
  };
  const campoNovo = (t: ProjetoTarefa, lista: ProjetoItem[]) => editando && editavel && projetoId && (
    <div className="nota">
      <input placeholder="Novo item deste checklist…" value={novoTexto[t.id] ?? ''} onChange={(e) => setNovoTexto({ ...novoTexto, [t.id]: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && incluir(t, lista.reduce((m, x) => Math.max(m, x.ordem), 0))} />
      <button onClick={() => incluir(t, lista.reduce((m, x) => Math.max(m, x.ordem), 0))}>+ Adicionar</button>
    </div>
  );

  async function atribuir(t: ProjetoTarefa, quem: string | null) {
    if (!aoAtribuir) { await supabase.from('projeto_tarefas').update({ responsavel_id: quem, atribuicao_manual: true }).eq('id', t.id); return onChange(); }
    const antes = { responsavel_id: t.responsavel_id, atribuicao_manual: t.atribuicao_manual };
    aoAtribuir(t.id, { responsavel_id: quem, atribuicao_manual: true });
    const { error } = await supabase.from('projeto_tarefas').update({ responsavel_id: quem, atribuicao_manual: true }).eq('id', t.id);
    if (error) { aoAtribuir(t.id, antes); onChange(); }
  }
  const Resp = ({ t }: { t: ProjetoTarefa }) => (
    <div className="ck-resp">
      <span className="mudo">{t.responsavel_id ? 'Responsável:' : 'Fila'}</span>{' '}
      <b>{t.responsavel_id ? nomes.get(t.responsavel_id) ?? '—' : t.setor_fila ? SETOR[t.setor_fila] : 'sem responsável'}</b>
      {t.atribuicao_manual && <span className="mudo"> (definido à mão)</span>}
      {meuId && t.responsavel_id !== meuId && editavel && <button className="link" onClick={() => atribuir(t, meuId)}>Assumir</button>}
      {podeAtribuir && pessoas && (
        <select aria-label="Passar a tarefa para" value={t.responsavel_id ?? ''} onChange={(e) => atribuir(t, e.target.value || null)}>
          <option value="">Fila do setor</option>
          {pessoas.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
        </select>
      )}
    </div>
  );

  return (
    <details className="checklist" open={aberta} onToggle={(e) => setAberta((e.currentTarget as HTMLDetailsElement).open)}>
      <summary><span className="chevron" aria-hidden="true">{aberta ? '⌃' : '⌄'}</span>{titulo ? <b>{titulo}</b> : <b className="mudo">Tarefas</b>}<span className={`ck-prog ${feitos === doEtapa.length ? 'ok' : ''}`}>{feitos}/{doEtapa.length}</span></summary>
      {podeEditarLista && projetoId && <div className="ck-edicao"><button className="icone-btn" title={editando ? 'Concluir a edição da lista' : 'Editar a lista (incluir ou excluir itens)'} aria-label={editando ? 'Concluir a edição da lista' : 'Editar a lista (incluir ou excluir itens)'} onClick={() => setEditando(!editando)}>{editando ? '✓' : '✎'}</button></div>}
      {erro && <p className="erro pequeno">{erro}</p>}
      {aviso && <p className="aviso pequeno" role="status">{aviso}</p>}
      {minhas.map((t) => {
        const lista = itens.filter((i) => i.tarefa_id === t.id).sort((a, b) => a.ordem - b.ordem);
        const unico = lista.length === 1 && lista[0].texto === null;
        return (
          <div className="ck-tarefa" key={t.id}>
            {unico ? <>
              {linhaItem(t, lista[0], t.titulo, t.prioridade)}
              {/^reuni[aã]o/i.test(t.titulo) && agendaDaEtapa && <p className="pequeno ck-agenda">Reunião marcada para <b>{new Date(agendaDaEtapa).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</b></p>}
              <Resp t={t} />{projetoId && <TarefaCrono projetoId={projetoId} etapa={t.etapa_codigo} tarefaId={t.id} />}
              {campoNovo(t, lista)}
            </> : <>
              <h4>{t.titulo}{t.prioridade !== 'Baixa' && <span className={`ck-prio ${t.prioridade}`}>{t.prioridade}</span>}</h4>
              {t.descricao && <p>{t.descricao}</p>}
              {/^reuni[aã]o/i.test(t.titulo) && agendaDaEtapa && <p className="pequeno ck-agenda">Reunião marcada para <b>{new Date(agendaDaEtapa).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</b></p>}
              <Resp t={t} />
              {projetoId && <TarefaCrono projetoId={projetoId} etapa={t.etapa_codigo} tarefaId={t.id} />}
              {lista.map((i) => linhaItem(t, i, i.texto ?? t.titulo))}
              {campoNovo(t, lista)}
            </>}
          </div>
        );
      })}
      <p className="ck-nota">Ao marcar um item, o app registra quem fez e a data. Não precisa digitar a data.</p>
    </details>
  );
}

function ItemLinha({ i, rotulo, nomes, editavel, alternar, prio, tempo }: {
  i: ProjetoItem; rotulo: string; nomes: Map<string, string>; editavel: boolean; alternar: (i: ProjetoItem) => void; prio?: string; tempo?: number;
}) {
  return (
    <label className={`ck-item ${i.feito ? 'feito' : ''}`}>
      <input type="checkbox" checked={i.feito} disabled={!editavel} onChange={() => alternar(i)} />
      <span className="ck-texto">{rotulo}{prio && prio !== 'Baixa' && <span className={`ck-prio ${prio}`} style={{ marginLeft: 8 }}>{prio}</span>}</span>
      {i.feito && <span className="ck-quem">{i.feito_por ? nomes.get(i.feito_por) ?? '' : ''} {i.feito_em ? fmtData(i.feito_em) : ''}</span>}
      {i.feito && tempo !== undefined && <span className="ck-tempo" title="Tempo desde o item anterior, calculado pelas marcações">≈ {fmtDur(tempo)}</span>}
    </label>
  );
}

/** Cronômetro de uma tarefa (atividade) da etapa: o tempo entra no total da etapa. */
function TarefaCrono({ projetoId, etapa, tarefaId }: { projetoId: string; etapa: string; tarefaId: string }) {
  const [reg, setReg] = useState<Tempo[] | null>(null);
  const [ativo, setAtivo] = useState<Tempo | null>(null);
  const [agora, setAgora] = useState(Date.now());
  const [erro, setErro] = useState('');
  const carregar = useCallback(async () => {
    const r = await supabase.from('tempos').select('*').eq('projeto_id', projetoId).eq('tarefa_id', tarefaId);
    if (r.error) { setReg(null); return; }   // banco sem a migração 0020: sem cronômetro por tarefa
    const lista = (r.data as Tempo[]) ?? [];
    setReg(lista); setAtivo(lista.find((t) => !t.finalizado_em) ?? null);
  }, [projetoId, tarefaId]);
  useEffect(() => { carregar(); return aoMudar(() => carregar()); }, [carregar]);
  useEffect(() => { if (!ativo) return; const t = setInterval(() => setAgora(Date.now()), 1000); return () => clearInterval(t); }, [ativo]);
  if (reg === null) return null;
  const fechado = reg.filter((t) => t.finalizado_em).reduce((s, t) => s + segundosEntre(t.iniciado_em, t.finalizado_em), 0);
  const sessao = ativo ? segundosEntre(ativo.iniciado_em, null, agora) : 0;
  async function alternar() { setErro(''); try { await (ativo ? pararCronometro() : iniciarCronometro(projetoId, etapa, tarefaId)); } catch (e) { setErro((e as Error).message); } }
  return (
    <div className={`ck-crono${ativo ? ' rodando' : ''}`}>
      <button className={ativo ? 'perigo' : ''} onClick={alternar} aria-label={ativo ? 'Parar o tempo desta atividade' : 'Iniciar o tempo desta atividade'}>{ativo ? '■' : '▶'}</button>
      <span className="pequeno">Tempo desta atividade: <b>{ativo ? fmtRelogio(sessao) : fmtDur(fechado)}</b>{ativo && fechado > 0 && <span className="mudo"> (+ {fmtDur(fechado)})</span>}</span>
      {erro && <span className="erro pequeno">{erro}</span>}
    </div>
  );
}
