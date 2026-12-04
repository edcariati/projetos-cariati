import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { confirmar } from './Dialogo';

interface Modelo { id: string; nome: string; padrao_arquivo: string | null }
interface Doc { id: string; modelo_id: string | null; nome: string; codigo_arquivo: string | null; arquivo_path: string; arquivo_nome: string; created_at: string; visivel_cliente: boolean; tarefa_id?: string | null }

const limpar = (n: string) => n.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w.-]+/g, '_');

/** Tamanho máximo de um arquivo anexado (limite do armazenamento). */
const MAX_MB = 50;

export default function Documentos({ projetoId, etapaCodigo, clienteCodigo, podeExcluir = true, tarefas = [] }: {
  projetoId: string; etapaCodigo: string; clienteCodigo: string | null; podeExcluir?: boolean; tarefas?: { id: string; titulo: string }[];
}) {
  const [tarefaSel, setTarefaSel] = useState('');   // tarefa à qual o próximo arquivo avulso fica ligado
  const [modelos, setModelos] = useState<Modelo[]>([]);
  const [docs, setDocs] = useState<Doc[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [erro, setErro] = useState('');

  const carregar = useCallback(async () => {
    const [m, d] = await Promise.all([
      supabase.from('documento_modelos').select('id,nome,padrao_arquivo').eq('etapa_codigo', etapaCodigo).order('ordem'),
      supabase.from('projeto_documentos').select('*').eq('projeto_id', projetoId).eq('etapa_codigo', etapaCodigo).order('created_at'),
    ]);
    setModelos((m.data as Modelo[]) ?? []); setDocs((d.data as Doc[]) ?? []);
  }, [projetoId, etapaCodigo]);
  useEffect(() => { carregar(); }, [carregar]);

  async function enviar(file: File, modelo: Modelo | null) {
    setErro('');
    if (file.size > MAX_MB * 1024 * 1024) { setErro(`O arquivo “${file.name}” tem ${(file.size / 1048576).toFixed(1).replace('.', ',')} MB e o máximo permitido é ${MAX_MB} MB. Gere o PDF em tamanho menor (exportar com qualidade reduzida ou dividir em partes) e anexe de novo.`); return; }
    setBusy(modelo?.id ?? 'avulso');
    try {
      const path = `${projetoId}/${etapaCodigo}/${Date.now()}-${limpar(file.name)}`;
      const up = await supabase.storage.from('documentos').upload(path, file);
      if (up.error) throw up.error;
      const codigo = modelo?.padrao_arquivo?.replace('CAXXXXXX', clienteCodigo ?? 'CAXXXXXX') ?? null;
      const ins = await supabase.from('projeto_documentos').insert({
        projeto_id: projetoId, etapa_codigo: etapaCodigo, modelo_id: modelo?.id ?? null,
        nome: modelo?.nome ?? file.name, codigo_arquivo: codigo, arquivo_path: path, arquivo_nome: file.name,
        ...(tarefaSel ? { tarefa_id: tarefaSel } : {}),
      });
      if (ins.error) throw ins.error;
      await supabase.from('historico').insert({ projeto_id: projetoId, etapa_codigo: etapaCodigo, tipo: 'nota', texto: `Documento anexado: ${modelo?.nome ?? file.name}` });
      await carregar();
    } catch (e) { const m = (e as Error).message; setErro(/exceeded the maximum allowed size/i.test(m) ? `O arquivo passou do tamanho máximo permitido (${MAX_MB} MB). Gere um PDF menor e anexe de novo.` : m); } finally { setBusy(null); }
  }

  async function abrir(d: Doc) {
    const { data, error } = await supabase.storage.from('documentos').createSignedUrl(d.arquivo_path, 120);
    if (error) return setErro(error.message);
    window.open(data.signedUrl, '_blank', 'noopener');
  }

  async function excluir(d: Doc) {
    if (!(await confirmar(`Excluir o arquivo “${d.arquivo_nome}”? Não dá para desfazer.`))) return;
    setErro('');
    const { data, error } = await supabase.from('projeto_documentos').delete().eq('id', d.id).select('id');
    if (error || !data?.length) { setErro(error?.message ?? 'Você não tem permissão para excluir este arquivo (ou o banco ainda não libera a exclusão).'); return; }
    await supabase.storage.from('documentos').remove([d.arquivo_path]);
    await supabase.from('historico').insert({ projeto_id: projetoId, etapa_codigo: etapaCodigo, tipo: 'nota', texto: `Documento excluído: ${d.arquivo_nome}` });
    await carregar();
  }
  async function liberar(d: Doc, valor: boolean) {
    setErro('');
    const { error } = await supabase.from('projeto_documentos').update({ visivel_cliente: valor }).eq('id', d.id);
    if (error) setErro(error.message);
    await carregar();
  }
  const tarefaDe = (d: Doc) => tarefas.find((t) => t.id === d.tarefa_id)?.titulo;
  const Ligada = ({ d }: { d: Doc }) => (tarefaDe(d) ? <span className="tag" title="Tarefa à qual este arquivo está ligado">↳ {tarefaDe(d)}</span> : null);
  const Excluir = ({ d }: { d: Doc }) => (podeExcluir ? <button type="button" className="link perigo pequeno" aria-label={`Excluir o arquivo ${d.arquivo_nome}`} onClick={() => excluir(d)}>Excluir</button> : null);
  const Liberar = ({ d }: { d: Doc }) => (
    <label className="check pequeno liberar"><input type="checkbox" checked={d.visivel_cliente} onChange={(e) => liberar(d, e.target.checked)} />Liberado para o cliente <span className="mudo" title="Marcado: o cliente vê e baixa este arquivo na área dele. Desmarcado: o arquivo é só interno do escritório.">(o cliente vê na área dele)</span></label>
  );

  const Envio = ({ modelo, rotulo }: { modelo: Modelo | null; rotulo: string }) => (
    <label className="upload">
      {busy === (modelo?.id ?? 'avulso') ? 'Enviando…' : rotulo}
      <small className="mudo" style={{ display: 'block' }}>máx. {MAX_MB} MB por arquivo</small>
      <input type="file" hidden disabled={busy !== null} onChange={(e) => { const f = e.target.files?.[0]; if (f) enviar(f, modelo); e.target.value = ''; }} />
    </label>
  );

  return (
    <div className="anexos">
      <b className="pequeno mudo">Documentos</b>
      {erro && <p className="erro">{erro}</p>}
      {modelos.filter((m) => m.padrao_arquivo).map((m) => {
        const feitos = docs.filter((d) => d.modelo_id === m.id);
        const codigo = m.padrao_arquivo?.replace('CAXXXXXX', clienteCodigo ?? 'CAXXXXXX');
        return (
          <div className="anexo" key={m.id}>
            <div className="grow">
              <div>{m.nome}</div>
              {feitos.map((d) => <div key={d.id} className="pequeno"><button className="link" onClick={() => abrir(d)}>📎 {d.arquivo_nome}</button><Ligada d={d} /><Excluir d={d} /><Liberar d={d} /></div>)}
            </div>
            {m.padrao_arquivo && <Envio modelo={m} rotulo={feitos.length ? '+ Nova versão' : 'Anexar'} />}
          </div>
        );
      })}
      {docs.filter((d) => !d.modelo_id).map((d) => (
        <div className="anexo" key={d.id}><div><button className="link" onClick={() => abrir(d)}>📎 {d.arquivo_nome}</button><Ligada d={d} /><Excluir d={d} /><Liberar d={d} /></div></div>
      ))}
      <div className="anexo">
        {tarefas.length > 0 && <select aria-label="Ligar o arquivo a uma tarefa" value={tarefaSel} onChange={(e) => setTarefaSel(e.target.value)}><option value="">Sem tarefa</option>{tarefas.map((t) => <option key={t.id} value={t.id}>Ligar a: {t.titulo}</option>)}</select>}
        <Envio modelo={null} rotulo="+ Outro arquivo" />
      </div>
    </div>
  );
}
