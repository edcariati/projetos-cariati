import { FormEvent, useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { usePerfil } from '../lib/perfil';
import { type AgendaMsg, DIAS_CURTOS, descreverAgenda } from '../lib/mensagens';
import { confirmar } from './Dialogo';

const maisDias = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };

/** Define o período das mensagens ao cliente deste projeto: dias da semana, a cada N dias, uma vez (daqui a N dias ou em uma data) ou desligado. */
export default function MensagensCliente({ projetoId }: { projetoId: string }) {
  const eu = usePerfil();
  const consulta = eu.perfil === 'gestor';
  const [lista, setLista] = useState<AgendaMsg[] | null>(null);
  const [indisponivel, setIndisponivel] = useState(false);
  const [novo, setNovo] = useState(false);
  const [f, setF] = useState<{ modo: AgendaMsg['modo'] | 'daqui'; dias: number[]; n: string; data: string }>({ modo: 'semanal', dias: [1], n: '3', data: '' });
  const [erro, setErro] = useState('');

  const carregar = useCallback(async () => {
    const { data, error } = await supabase.from('mensagens_agenda').select('*').eq('projeto_id', projetoId).eq('ativa', true).order('created_at');
    if (error) { setIndisponivel(true); return; }
    setLista((data as AgendaMsg[]) ?? []);
  }, [projetoId]);
  useEffect(() => { carregar(); }, [carregar]);
  if (indisponivel) return null;

  async function criar(e: FormEvent) {
    e.preventDefault(); setErro('');
    const n = Math.round(Number(f.n));
    let corpo: Partial<AgendaMsg>;
    if (f.modo === 'semanal') {
      if (!f.dias.length) { setErro('Marque pelo menos um dia da semana.'); return; }
      corpo = { modo: 'semanal', dias_semana: [...f.dias].sort(), intervalo_dias: null, data_unica: null };
    } else if (f.modo === 'intervalo') {
      if (!(n >= 1 && n <= 365)) { setErro('Informe de 1 a 365 dias.'); return; }
      corpo = { modo: 'intervalo', intervalo_dias: n, dias_semana: [], data_unica: null };
    } else if (f.modo === 'daqui') {
      if (!(n >= 1 && n <= 365)) { setErro('Informe de 1 a 365 dias.'); return; }
      corpo = { modo: 'unica', data_unica: maisDias(n), dias_semana: [], intervalo_dias: null };
    } else if (f.modo === 'unica') {
      if (!f.data) { setErro('Escolha a data.'); return; }
      corpo = { modo: 'unica', data_unica: f.data, dias_semana: [], intervalo_dias: null };
    } else corpo = { modo: 'desligado', dias_semana: [], intervalo_dias: null, data_unica: null };
    const { error } = await supabase.from('mensagens_agenda').insert({ projeto_id: projetoId, ...corpo });
    if (error) return setErro(error.message);
    setNovo(false); carregar();
  }
  async function remover(a: AgendaMsg) {
    if (!(await confirmar(`Remover “${descreverAgenda(a)}”?`))) return;
    const { error } = await supabase.from('mensagens_agenda').delete().eq('id', a.id);
    if (error) setErro(error.message); else carregar();
  }

  return (
    <section className="card" aria-label="Mensagens ao cliente">
      <div className="acoes" style={{ justifyContent: 'space-between' }}>
        <h3 style={{ margin: 0 }}>Mensagens ao cliente</h3>
        {!consulta && <button type="button" onClick={() => setNovo(!novo)}>{novo ? 'Cancelar' : '+ Definir período'}</button>}
      </div>
      <p className="mudo pequeno" style={{ margin: '4px 0 6px' }}>Quando o lembrete de mandar a atualização aparece para a equipe. Sem nada definido, avisa a cada 7 dias.</p>
      {erro && <p className="erro pequeno">{erro}</p>}
      {lista !== null && lista.length === 0 && !novo && <p className="pequeno">Período atual: <b>a cada 7 dias</b> (padrão).</p>}
      <ul className="lista">
        {(lista ?? []).map((a) => (
          <li key={a.id} className="avulsa-linha"><span><b>{descreverAgenda(a)}</b></span>{!consulta && <button type="button" className="link perigo pequeno" onClick={() => remover(a)}>Remover</button>}</li>
        ))}
      </ul>
      {novo && (
        <form className="form" onSubmit={criar}>
          <label>Como enviar
            <select id="msg-modo" value={f.modo} onChange={(e) => setF({ ...f, modo: e.target.value as typeof f.modo })}>
              <option value="semanal">Toda semana, em dias escolhidos (ex.: toda segunda)</option>
              <option value="intervalo">A cada alguns dias (ex.: a cada 3 dias)</option>
              <option value="daqui">Uma vez, daqui a alguns dias (ex.: daqui a 2 dias)</option>
              <option value="unica">Uma vez, em uma data</option>
              <option value="desligado">Não lembrar neste projeto</option>
            </select>
          </label>
          {f.modo === 'semanal' && (
            <div role="group" aria-label="Dias da semana" className="etiquetas">
              {DIAS_CURTOS.map((d, i) => <label key={d} className="check"><input type="checkbox" checked={f.dias.includes(i)} onChange={() => setF({ ...f, dias: f.dias.includes(i) ? f.dias.filter((x) => x !== i) : [...f.dias, i] })} />{d}</label>)}
            </div>
          )}
          {(f.modo === 'intervalo' || f.modo === 'daqui') && <label>{f.modo === 'intervalo' ? 'A cada quantos dias' : 'Daqui a quantos dias'}<input id="msg-dias" type="number" min={1} max={365} value={f.n} onChange={(e) => setF({ ...f, n: e.target.value })} /></label>}
          {f.modo === 'unica' && <label>Data<input id="msg-data" type="date" value={f.data} onChange={(e) => setF({ ...f, data: e.target.value })} /></label>}
          <div className="acoes"><button className="primario">Salvar período</button></div>
        </form>
      )}
    </section>
  );
}
