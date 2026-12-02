import { supabase } from './supabase';
import { buscarTudo } from './banco';
import type { EtapaModelo, Profile, Projeto, ProjetoEtapa, ProjetoItem, ProjetoTarefa } from './types';

export interface GrupoTarefas {
  projeto: Projeto & { clientes?: { nome: string } | null };
  etapa: EtapaModelo;
  status: ProjetoEtapa['status'];
  tarefas: ProjetoTarefa[];
  itens: ProjetoItem[];
  pendentes: number;
  /** dias desde que a etapa começou (só para etapa em andamento) */
  diasNaEtapa: number | null;
}

/** Uma atividade em andamento por projeto: a primeira do fluxo, que é a que está em aberto agora. */
export function unicaPorProjeto(grupos: GrupoTarefas[]): GrupoTarefas[] {
  const vistos = new Set<string>();
  return grupos.filter((g) => g.status === 'em_andamento').sort((a, b) => a.etapa.ordem - b.etapa.ordem)
    .filter((g) => { if (vistos.has(g.projeto.id)) return false; vistos.add(g.projeto.id); return true; });
}

/** Fila de trabalho de um profissional: tarefas atribuídas a ele e, se for do Administrativo ou Comercial, a fila do setor. */
export async function carregarTarefas(alvo: Profile | 'todas'): Promise<GrupoTarefas[]> {
  let tarefas: ProjetoTarefa[];
  if (alvo === 'todas') {
    tarefas = await buscarTudo<ProjetoTarefa>((de, ate) => supabase.from('projeto_tarefas').select('*').order('projeto_id').order('ordem').range(de, ate));
  } else {
    const consultas = [supabase.from('projeto_tarefas').select('*').eq('responsavel_id', alvo.id)];
    if (alvo.setor === 'administrativo' || alvo.setor === 'comercial') {
      consultas.push(supabase.from('projeto_tarefas').select('*').is('responsavel_id', null).eq('setor_fila', alvo.setor));
    }
    const lotes = await Promise.all(consultas);
    tarefas = lotes.flatMap((l) => (l.data as ProjetoTarefa[]) ?? []);
    // cronômetro ligado numa etapa cujas tarefas não são da pessoa: a etapa aparece (e conta como em andamento) mesmo assim
    const { data: rodando } = await supabase.from('tempos').select('projeto_id,etapa_codigo').eq('usuario_id', alvo.id).is('finalizado_em', null).limit(1);
    const r = ((rodando as { projeto_id: string; etapa_codigo: string }[]) ?? [])[0];
    if (r && !tarefas.some((t) => t.projeto_id === r.projeto_id && t.etapa_codigo === r.etapa_codigo)) {
      const { data: extra } = await supabase.from('projeto_tarefas').select('*').eq('projeto_id', r.projeto_id).eq('etapa_codigo', r.etapa_codigo);
      tarefas = [...tarefas, ...((extra as ProjetoTarefa[]) ?? [])];
    }
  }
  if (!tarefas.length) return [];

  const projIds = [...new Set(tarefas.map((t) => t.projeto_id))];
  const [it, pr, et, mo] = await Promise.all([
    alvo === 'todas'
      ? buscarTudo<ProjetoItem>((de, ate) => supabase.from('projeto_tarefa_itens').select('*').in('projeto_id', projIds).order('ordem').range(de, ate)).then((data) => ({ data }))
      : supabase.from('projeto_tarefa_itens').select('*').in('tarefa_id', tarefas.map((t) => t.id)).order('ordem'),
    supabase.from('projetos').select('*, clientes(nome)').in('id', projIds),
    supabase.from('projeto_etapas').select('*').in('projeto_id', projIds),
    supabase.from('etapa_modelos').select('*').order('ordem'),
  ]);
  const itens = (it.data as ProjetoItem[]) ?? [];
  const projetos = (pr.data as GrupoTarefas['projeto'][]) ?? [];
  const etapas = (et.data as ProjetoEtapa[]) ?? [];
  const modelos = (mo.data as EtapaModelo[]) ?? [];

  const grupos: GrupoTarefas[] = [];
  for (const p of projetos.filter((x) => x.status === 'ativo')) {
    for (const codigo of [...new Set(tarefas.filter((t) => t.projeto_id === p.id).map((t) => t.etapa_codigo))]) {
      const linhaEtapa = etapas.find((e) => e.projeto_id === p.id && e.etapa_codigo === codigo);
      const status = linhaEtapa?.status;
      const etapa = modelos.find((m) => m.codigo === codigo);
      if (!status || status === 'nao_aplicavel' || !etapa) continue;
      const ts = tarefas.filter((t) => t.projeto_id === p.id && t.etapa_codigo === codigo);
      const is = itens.filter((i) => ts.some((t) => t.id === i.tarefa_id));
      const pendentes = is.filter((i) => !i.feito).length;
      if (pendentes > 0 || status === 'em_andamento') grupos.push({ projeto: p, etapa, status, tarefas: ts, itens: is, pendentes,
        diasNaEtapa: status === 'em_andamento' && linhaEtapa?.iniciada_em ? (Date.now() - new Date(linhaEtapa.iniciada_em).getTime()) / 86_400_000 : null });
    }
  }
  grupos.sort((a, b) => a.etapa.ordem - b.etapa.ordem);
  // “A seguir” mostra só a próxima etapa de cada projeto (as demais já provisionadas ficam fora da fila)
  const proxima = new Map<string, GrupoTarefas>();
  for (const g of grupos) if (g.status === 'pendente' && !proxima.has(g.projeto.id)) proxima.set(g.projeto.id, g);
  return grupos.filter((g) => g.status !== 'pendente' || proxima.get(g.projeto.id) === g);
}
