import { supabase } from './supabase';
import { nomeServico, perfilPorId } from './servicos';

export interface Entregavel {
  id: string; projeto_id: string; texto: string; origem: 'perfil' | 'servico' | 'avulso'; servico_id: string | null;
  etapa_codigo: string | null; ordem: number; feito: boolean; feito_por: string | null; feito_em: string | null; nota: string | null;
}

const REGRAS_ETAPA: [RegExp, string][] = [
  [/condom[ií]nio/i, '26'],
  [/aprova[cç][aã]o.*prefeitura|prefeitura|aprova ?digital|documenta[cç][aã]o t[eé]cnica|unifica|desmembr|averba|desdobro|regulariza|cno/i, '25'],
  [/habite-?se/i, 'H3'],
  [/briefing|ideia do cliente|programa de necessidades/i, '05'],
  [/levantamento|aferi/i, '06'],
  [/interiores/i, '17'],
  [/fotorrealismo|tour|3d|fachada|parte interna|volumetri/i, '11'],
  [/layout|fluxos|ventila|ilumina[cç][aã]o natural|cria[cç][aã]o personalizada|croqui|planta/i, '07'],
  [/projeto arquitet[oô]nico/i, '15'],
];

/** Etapa em que cada entrega do contrato é produzida (liga o perfil e os serviços ao fluxo). Mesmas regras da migration 0034. */
export function etapaDoEntregavel(texto: string, servicoId?: string | null): string | null {
  if (servicoId) {
    const cat = servicoId.replace(/-\d+$/, '');
    if (['estrutural', 'hidro', 'eletrico', 'reuso', 'pontos'].includes(cat)) return '19';
    if (cat === 'interiores') return /detalh|marcenaria|marmoraria|forro|esquadria|pontos t[eé]cnicos|luminot|eletros/i.test(texto) ? '18' : '17';
    if (cat === 'prefeitura') return /habite/i.test(texto) ? 'H3' : '25';
  }
  return REGRAS_ETAPA.find(([re]) => re.test(texto))?.[1] ?? null;
}

interface Contrato { perfil?: string | null; entregas?: string[] | null; servicos?: string[] | null }

/** O que o contrato promete: as entregas do perfil (já ajustadas no cadastro) e os serviços marcados no catálogo. */
export function listaDoContrato(c: Contrato): { texto: string; origem: 'perfil' | 'servico'; servico_id: string | null }[] {
  const vistos = new Set<string>();
  const out: { texto: string; origem: 'perfil' | 'servico'; servico_id: string | null }[] = [];
  const add = (texto: string, origem: 'perfil' | 'servico', servico_id: string | null) => {
    const k = texto.trim().toLowerCase();
    if (!k || vistos.has(k)) return;
    vistos.add(k); out.push({ texto: texto.trim(), origem, servico_id });
  };
  for (const e of c.entregas ?? perfilPorId(c.perfil)?.entregas ?? []) add(e, 'perfil', null);
  for (const id of c.servicos ?? []) add(nomeServico(id).nome, 'servico', id);
  return out;
}

/** Acrescenta ao projeto o que o contrato tem e a lista ainda não: nunca remove nem desmarca nada. Devolve quantos itens entraram. */
export async function sincronizarEntregaveis(projetoId: string, c: Contrato): Promise<number> {
  const { data, error } = await supabase.from('projeto_entregaveis').select('texto,ordem').eq('projeto_id', projetoId);
  if (error) throw error;
  const atuais = (data as { texto: string; ordem: number }[]) ?? [];
  const tem = new Set(atuais.map((x) => x.texto.trim().toLowerCase()));
  let ordem = atuais.reduce((m, x) => Math.max(m, x.ordem), 0);
  const novos = listaDoContrato(c).filter((x) => !tem.has(x.texto.toLowerCase()))
    .map((x) => ({ projeto_id: projetoId, texto: x.texto, origem: x.origem, servico_id: x.servico_id, etapa_codigo: etapaDoEntregavel(x.texto, x.servico_id), ordem: ++ordem }));
  if (!novos.length) return 0;
  const r = await supabase.from('projeto_entregaveis').insert(novos);
  if (r.error) throw r.error;
  return novos.length;
}
