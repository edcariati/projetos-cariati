import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { usePerfil } from '../lib/perfil';
import { type AgendaMsg, mensagemDevida } from '../lib/mensagens';

interface P { id: string; nome: string; created_at: string; clientes?: { nome: string } | null }

/** Lembrete das mensagens aos clientes: aparece quando o período definido em cada projeto chega (padrão: a cada 7 dias). */
export default function AtualizacaoSemanal() {
  const eu = usePerfil();
  const [projetos, setProjetos] = useState<P[]>([]);
  const [ultima, setUltima] = useState<Map<string, number>>(new Map());
  const [agendas, setAgendas] = useState<Map<string, AgendaMsg[]>>(new Map());
  const [msg, setMsg] = useState('');
  const carregar = useCallback(async () => {
    const [p, h, a] = await Promise.all([
      supabase.from('projetos').select('id,nome,created_at,clientes(nome)').eq('status', 'ativo').order('nome'),
      supabase.from('historico').select('projeto_id,created_at').eq('tipo', 'atualizacao_cliente').order('created_at', { ascending: false }),
      supabase.from('mensagens_agenda').select('*').eq('ativa', true),
    ]);
    setProjetos((p.data as unknown as P[]) ?? []);
    const m = new Map<string, number>();
    for (const x of (h.data as { projeto_id: string; created_at: string }[]) ?? []) if (!m.has(x.projeto_id)) m.set(x.projeto_id, new Date(x.created_at).getTime());
    setUltima(m);
    const ag = new Map<string, AgendaMsg[]>();   // banco sem a tabela: ninguém tem agenda e vale o padrão de 7 dias
    if (!a.error) for (const x of (a.data as AgendaMsg[]) ?? []) ag.set(x.projeto_id, [...(ag.get(x.projeto_id) ?? []), x]);
    setAgendas(ag);
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  const linhas = projetos.map((p) => ({ p, dev: mensagemDevida(agendas.get(p.id) ?? [], ultima.get(p.id) ?? null, p.created_at) }))
    .filter((x) => x.dev !== null) as { p: P; dev: NonNullable<ReturnType<typeof mensagemDevida>> }[];
  async function enviada(p: P, unica: boolean, agendaId: string | null) {
    setMsg('');
    const { error } = await supabase.from('historico').insert({ projeto_id: p.id, tipo: 'atualizacao_cliente', texto: 'Mensagem de atualização enviada ao cliente' });
    if (error) return setMsg(error.message);
    if (unica && agendaId) await supabase.from('mensagens_agenda').update({ ativa: false }).eq('id', agendaId);   // a mensagem única se encerra depois de enviada
    carregar();
  }
  if (linhas.length === 0) return null;
  const consulta = eu.perfil === 'gestor';
  return (
    <section className="card" aria-label="Mensagens aos clientes">
      <h2>Mensagens aos clientes <span className="badge">{linhas.length}</span></h2>
      <p className="mudo pequeno">O período de cada projeto é definido dentro dele, em “Mensagens ao cliente” (toda segunda, a cada 3 dias, uma vez em uma data…). Marque quando enviar; o próximo aviso segue o período.</p>
      <ul className="lista">
        {linhas.slice(0, 15).map(({ p, dev }) => (
          <li key={p.id} className="linha-atualizacao">
            <Link to={`/projetos/${p.id}`}><b>{p.nome}</b><span className="mudo"> · {p.clientes?.nome}</span></Link>
            <span className="mudo pequeno">{dev.motivo}</span>
            {!consulta && <button onClick={() => enviada(p, dev.unica, dev.agendaId)}>Mensagem enviada</button>}
          </li>
        ))}
      </ul>
      {msg && <p className="erro pequeno">{msg}</p>}
    </section>
  );
}
