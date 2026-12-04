import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import type { EtapaModelo } from '../lib/types';
import { FASES, numFase } from '../lib/labels';
import { confirmar, pedirTexto } from '../components/Dialogo';

interface ItemM { id: string; tarefa_id: string; ordem: number; texto: string | null }
interface TarefaM { id: string; etapa_codigo: string; variante: string; ordem: number; titulo: string; descricao: string | null; prioridade: 'Alta' | 'Média' | 'Baixa' }
const VARIANTES: Record<string, string> = { todas: 'Todos os projetos', padrao: 'Estudo padrão', ampliacao: 'Ampliação', mais_projetos: '+ Projetos', regularizacao: 'Regularização', apos_solicitacao: 'Após pausa a pedido', apos_ausencia: 'Após falta de retorno' };

/** Administração: protocolo (tarefas e itens) de cada etapa e criação de etapas novas. Vale para projetos novos e para etapas ainda não iniciadas. */
export default function ModelosEtapas() {
  const [etapas, setEtapas] = useState<EtapaModelo[]>([]);
  const [tarefas, setTarefas] = useState<TarefaM[]>([]);
  const [itens, setItens] = useState<ItemM[]>([]);
  const [sel, setSel] = useState('');
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');

  const carregar = useCallback(async () => {
    const [e, t, i] = await Promise.all([
      supabase.from('etapa_modelos').select('*').order('ordem'),
      supabase.from('tarefa_modelos').select('*').order('ordem'),
      supabase.from('tarefa_item_modelos').select('*').order('ordem'),
    ]);
    setEtapas((e.data as EtapaModelo[]) ?? []); setTarefas((t.data as TarefaM[]) ?? []); setItens((i.data as ItemM[]) ?? []);
  }, []);
  useEffect(() => { carregar(); }, [carregar]);
  useEffect(() => { if (!sel && etapas.length) setSel(etapas[0].codigo); }, [etapas, sel]);

  const run = async (fn: () => PromiseLike<{ error: { message: string } | null }>, ok = '') => {
    setErro(''); setAviso('');
    const { error } = await fn();
    if (error) setErro(error.message); else { if (ok) setAviso(ok); await carregar(); }
  };
  const etapa = etapas.find((e) => e.codigo === sel);
  const daEtapa = tarefas.filter((t) => t.etapa_codigo === sel);

  async function novaEtapa() {
    const titulo = await pedirTexto('Nome da nova etapa (ela entra logo depois da etapa selecionada):');
    if (!titulo?.trim() || !etapa) return;
    const nums = etapas.map((e) => Number(e.codigo)).filter((n) => !Number.isNaN(n));
    const codigo = String(Math.max(...nums, 26) + 1).padStart(2, '0');
    await run(async () => {
      const a = await supabase.from('etapa_modelos').select('codigo,ordem').gt('ordem', etapa.ordem).order('ordem', { ascending: false });
      for (const x of (a.data as { codigo: string; ordem: number }[]) ?? []) { const r = await supabase.from('etapa_modelos').update({ ordem: x.ordem + 1 }).eq('codigo', x.codigo); if (r.error) return r; }
      return supabase.from('etapa_modelos').insert({ codigo, ordem: etapa.ordem + 1, fase: etapa.fase, titulo: titulo.trim(), rotulo: titulo.trim().slice(0, 18), setores: etapa.setores, cliente_participa: false, opcional: true, aceite_formal: false, escopo: etapa.escopo, horas_padrao: 0 });
    }, `Etapa ${codigo} criada. Ela entra nos próximos projetos; cada tarefa pode ser incluída abaixo.`);
    setSel(codigo);
  }
  async function novaTarefa() {
    const titulo = await pedirTexto('Título da nova tarefa:');
    if (!titulo?.trim()) return;
    const ordem = daEtapa.reduce((m, t) => Math.max(m, t.ordem), 0) + 1;
    await run(() => supabase.from('tarefa_modelos').insert({ etapa_codigo: sel, variante: 'todas', ordem, titulo: titulo.trim(), prioridade: 'Média' }));
  }
  async function novoItem(t: TarefaM) {
    const texto = await pedirTexto('Texto do item:');
    if (!texto?.trim()) return;
    const ordem = itens.filter((i) => i.tarefa_id === t.id).reduce((m, i) => Math.max(m, i.ordem), 0) + 1;
    await run(() => supabase.from('tarefa_item_modelos').insert({ tarefa_id: t.id, ordem, texto: texto.trim() }));
  }
  async function excluirTarefa(t: TarefaM) {
    if (!(await confirmar(`Excluir a tarefa “${t.titulo}” do modelo? Projetos já abertos mantêm o que já têm.`))) return;
    await run(() => supabase.from('tarefa_modelos').delete().eq('id', t.id));
  }

  return (
    <>
      <div className="titulo"><div><h1>Modelos das etapas</h1><p className="mudo pequeno" style={{ margin: '2px 0 0' }}>Tarefas e itens de cada etapa. Mudanças valem para projetos novos e para etapas que ainda não começaram; o que já foi marcado não é apagado.</p></div></div>
      {erro && <p className="erro">{erro}</p>}{aviso && <p className="aviso" role="status">{aviso}</p>}
      <div className="modelos-grid">
        <nav className="card modelos-lista" aria-label="Etapas">
          {etapas.map((e) => (
            <button key={e.codigo} type="button" className={`link modelo-etapa ${sel === e.codigo ? 'on' : ''}`} onClick={() => setSel(e.codigo)}>
              <b>{e.codigo}</b> {e.titulo} <span className="mudo pequeno">· {e.fase === 5 ? 'Pausa' : `${numFase(e.fase)}. ${FASES[e.fase]}`}</span>
            </button>
          ))}
        </nav>
        {etapa && (
          <section className="card">
            <div className="acoes" style={{ justifyContent: 'space-between' }}>
              <h2 style={{ margin: 0 }}>{etapa.codigo} · {etapa.titulo}</h2>
              <button type="button" onClick={novaEtapa}>+ Nova etapa depois desta</button>
            </div>
            <div className="duas">
              <label>Nome da etapa<input key={etapa.codigo + 't'} defaultValue={etapa.titulo} onBlur={(e) => e.target.value.trim() && e.target.value !== etapa.titulo && run(() => supabase.from('etapa_modelos').update({ titulo: e.target.value.trim() }).eq('codigo', etapa.codigo))} /></label>
              <label>Nome curto<input key={etapa.codigo + 'r'} defaultValue={etapa.rotulo} onBlur={(e) => e.target.value.trim() && e.target.value !== etapa.rotulo && run(() => supabase.from('etapa_modelos').update({ rotulo: e.target.value.trim() }).eq('codigo', etapa.codigo))} /></label>
            </div>
            <label>Regra da etapa<textarea key={etapa.codigo + 'g'} rows={2} defaultValue={etapa.regra ?? ''} onBlur={(e) => e.target.value !== (etapa.regra ?? '') && run(() => supabase.from('etapa_modelos').update({ regra: e.target.value }).eq('codigo', etapa.codigo))} /></label>
            <div className="acoes" style={{ justifyContent: 'space-between' }}><h3 style={{ margin: 0 }}>Tarefas</h3><button type="button" className="primario" onClick={novaTarefa}>+ Nova tarefa</button></div>
            {daEtapa.length === 0 && <p className="mudo pequeno">Esta etapa ainda não tem tarefas.</p>}
            {daEtapa.map((t) => (
              <div className="ck-tarefa" key={t.id}>
                <div className="acoes" style={{ alignItems: 'center' }}>
                  <input aria-label="Título da tarefa" key={t.id + t.titulo} defaultValue={t.titulo} style={{ flex: 1 }} onBlur={(e) => e.target.value.trim() && e.target.value !== t.titulo && run(() => supabase.from('tarefa_modelos').update({ titulo: e.target.value.trim() }).eq('id', t.id))} />
                  <select aria-label="Vale para" value={t.variante} onChange={(e) => run(() => supabase.from('tarefa_modelos').update({ variante: e.target.value }).eq('id', t.id))}>
                    {Object.entries(VARIANTES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                  <select aria-label="Prioridade" value={t.prioridade} onChange={(e) => run(() => supabase.from('tarefa_modelos').update({ prioridade: e.target.value }).eq('id', t.id))}><option>Alta</option><option>Média</option><option>Baixa</option></select>
                  <button type="button" className="link perigo pequeno" onClick={() => excluirTarefa(t)}>Excluir</button>
                </div>
                <ul className="lista">
                  {itens.filter((i) => i.tarefa_id === t.id && i.texto !== null).map((i) => (
                    <li key={i.id} className="acoes" style={{ alignItems: 'center' }}>
                      <input aria-label="Item" key={i.id + i.texto} defaultValue={i.texto ?? ''} style={{ flex: 1 }} onBlur={(e) => e.target.value.trim() && e.target.value !== i.texto && run(() => supabase.from('tarefa_item_modelos').update({ texto: e.target.value.trim() }).eq('id', i.id))} />
                      <button type="button" className="link perigo pequeno" aria-label={`Excluir o item ${i.texto}`} onClick={() => run(() => supabase.from('tarefa_item_modelos').delete().eq('id', i.id))}>✕</button>
                    </li>
                  ))}
                </ul>
                <button type="button" className="link pequeno" onClick={() => novoItem(t)}>+ Item</button>
              </div>
            ))}
          </section>
        )}
      </div>
    </>
  );
}
