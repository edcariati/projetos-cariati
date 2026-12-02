import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import type { Profile, TarefaAvulsa } from '../lib/types';
import { fmtData } from '../lib/labels';
import { usePerfil } from '../lib/perfil';
import { confirmar } from './Dialogo';

const hojeISO = () => new Date().toISOString().slice(0, 10);
const maisDias = (iso: string | null, n: number) => { const d = new Date((iso ?? hojeISO()) + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };

/**
 * Tarefas avulsas: atualização semanal, atualização no sistema, reuniões esporádicas… com data prevista e, se quiser, ligadas a um projeto.
 * Sem `projetoId`: as minhas tarefas (de todos os projetos). Com `projetoId`: só as deste projeto.
 */
export default function TarefasAvulsas({ projetoId, titulo = 'Tarefas avulsas', pessoas = [] }: { projetoId?: string; titulo?: string; pessoas?: Profile[] }) {
  const eu = usePerfil();
  const consulta = eu.perfil === 'gestor';
  const [lista, setLista] = useState<TarefaAvulsa[] | null>(null);
  const [indisponivel, setIndisponivel] = useState(false);
  const [projetos, setProjetos] = useState<{ id: string; nome: string }[]>([]);
  const [aberto, setAberto] = useState(false);
  const [f, setF] = useState({ titulo: '', data: '', projeto: projetoId ?? '', resp: eu.id, repetir: false });
  const [erro, setErro] = useState('');

  const carregar = useCallback(async () => {
    const { data, error } = await supabase.from('tarefas_avulsas').select('*, projetos(nome)').eq('feito', false).order('data_prevista', { ascending: true, nullsFirst: false });
    if (error) { setIndisponivel(true); return; }   // banco ainda sem a tabela: o bloco some
    // o banco já limita ao que a pessoa pode ver; aqui separo “deste projeto” de “minhas”
    setLista(((data as TarefaAvulsa[]) ?? []).filter((t) => (projetoId ? t.projeto_id === projetoId : t.responsavel_id === eu.id || t.criada_por === eu.id)));
  }, [projetoId, eu.id]);
  useEffect(() => { carregar(); }, [carregar]);
  useEffect(() => { if (aberto && !projetoId && !projetos.length) supabase.from('projetos').select('id,nome').eq('status', 'ativo').order('nome').then(({ data }) => setProjetos((data as { id: string; nome: string }[]) ?? [])); }, [aberto, projetoId, projetos.length]);
  if (indisponivel) return null;

  async function criar(e: FormEvent) {
    e.preventDefault(); setErro('');
    if (!f.titulo.trim()) { setErro('Escreva o que precisa ser feito.'); return; }
    const { error } = await supabase.from('tarefas_avulsas').insert({
      titulo: f.titulo.trim(), data_prevista: f.data || null, projeto_id: (projetoId ?? f.projeto) || null,
      responsavel_id: f.resp || eu.id, repetir_semanal: f.repetir,
    });
    if (error) return setErro(error.message);
    setF({ titulo: '', data: '', projeto: projetoId ?? '', resp: eu.id, repetir: false }); setAberto(false); carregar();
  }
  async function concluir(t: TarefaAvulsa) {
    setLista((l) => l && l.filter((x) => x.id !== t.id));
    const { error } = await supabase.from('tarefas_avulsas').update({ feito: true, feito_em: new Date().toISOString() }).eq('id', t.id);
    if (error) { setErro(error.message); carregar(); return; }
    if (t.repetir_semanal) await supabase.from('tarefas_avulsas').insert({ titulo: t.titulo, data_prevista: maisDias(t.data_prevista, 7), projeto_id: t.projeto_id, responsavel_id: t.responsavel_id, repetir_semanal: true });   // a semanal se renova sozinha
    carregar();
  }
  async function excluir(t: TarefaAvulsa) {
    if (!(await confirmar(`Excluir a tarefa “${t.titulo}”?`))) return;
    const { error } = await supabase.from('tarefas_avulsas').delete().eq('id', t.id);
    if (error) setErro(error.message); else carregar();
  }

  return (
    <section className="card tarefas-avulsas" aria-label={titulo}>
      <div className="acoes" style={{ justifyContent: 'space-between' }}>
        <h3 style={{ margin: 0 }}>{titulo} {lista && lista.length > 0 && <span className="badge">{lista.length}</span>}</h3>
        {!consulta && <button type="button" className="primario" onClick={() => setAberto(!aberto)}>{aberto ? 'Cancelar' : '+ Nova tarefa'}</button>}
      </div>
      {erro && <p className="erro pequeno">{erro}</p>}
      {aberto && (
        <form className="form avulsa-form" onSubmit={criar}>
          <label>O que fazer<input id="avulsa-titulo" autoFocus placeholder="Ex.: Atualização semanal ao cliente" value={f.titulo} onChange={(e) => setF({ ...f, titulo: e.target.value })} /></label>
          <div className="duas">
            <label>Data prevista<input id="avulsa-data" type="date" value={f.data} onChange={(e) => setF({ ...f, data: e.target.value })} /></label>
            {!projetoId && (
              <label>Projeto (opcional)
                <select id="avulsa-projeto" value={f.projeto} onChange={(e) => setF({ ...f, projeto: e.target.value })}>
                  <option value="">Sem projeto</option>
                  {projetos.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
                </select>
              </label>
            )}
          </div>
          {eu.perfil === 'admin' && pessoas.length > 0 && (
            <label>Responsável
              <select id="avulsa-resp" value={f.resp} onChange={(e) => setF({ ...f, resp: e.target.value })}>
                {pessoas.map((p) => <option key={p.id} value={p.id}>{p.id === eu.id ? `${p.nome} (eu)` : p.nome}</option>)}
              </select>
            </label>
          )}
          <label className="check"><input type="checkbox" checked={f.repetir} onChange={(e) => setF({ ...f, repetir: e.target.checked })} />Repetir toda semana (ao concluir, a próxima já é criada)</label>
          <div className="acoes"><button className="primario">Criar tarefa</button></div>
        </form>
      )}
      {lista === null ? <p className="mudo pequeno">Carregando…</p> : lista.length === 0 && !aberto ? (
        <p className="mudo pequeno" style={{ margin: '6px 0 0' }}>Nenhuma tarefa avulsa. Use “+ Nova tarefa” para lançar uma atualização semanal, uma reunião esporádica ou qualquer coisa que não está no fluxo.</p>
      ) : (
        <ul className="lista">
          {lista.map((t) => {
            const atrasada = !!t.data_prevista && t.data_prevista < hojeISO();
            return (
              <li key={t.id} className="avulsa-linha">
                <label className="ck-item"><input type="checkbox" disabled={consulta} checked={false} onChange={() => concluir(t)} aria-label={`Concluir ${t.titulo}`} />
                  <span className="ck-texto"><b>{t.titulo}</b>
                    {t.repetir_semanal && <span className="tag"> toda semana</span>}
                    {t.projeto_id && !projetoId && <> <Link className="tag" to={`/projetos/${t.projeto_id}`}>{t.projetos?.nome ?? 'Projeto'}</Link></>}
                    {t.data_prevista && <span className={`pequeno ${atrasada ? 'alerta' : 'mudo'}`}> · {atrasada ? 'atrasada, ' : ''}prevista para {fmtData(t.data_prevista)}</span>}
                  </span></label>
                {!consulta && (t.criada_por === eu.id || eu.perfil === 'admin') && <button type="button" className="link perigo pequeno" onClick={() => excluir(t)}>Excluir</button>}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
