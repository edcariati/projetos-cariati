/** Agenda das mensagens ao cliente: quando o lembrete aparece para o profissional enviar a atualização. */
export interface AgendaMsg {
  id: string; projeto_id: string; titulo: string; modo: 'semanal' | 'intervalo' | 'unica' | 'desligado';
  dias_semana: number[]; intervalo_dias: number | null; data_unica: string | null; ativa: boolean;
}
export const DIAS_SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
export const DIAS_CURTOS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const DIA = 86_400_000;
const inicioDoDia = (t: number | string | Date) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d; };
const fmt = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });

/** Frase que descreve a agenda, ex.: “toda segunda e quinta”, “a cada 3 dias”, “em 04/12”. */
export function descreverAgenda(a: Pick<AgendaMsg, 'modo' | 'dias_semana' | 'intervalo_dias' | 'data_unica'>): string {
  if (a.modo === 'desligado') return 'lembrete desligado';
  if (a.modo === 'semanal') {
    const n = [...a.dias_semana].sort((x, y) => x - y).map((d) => DIAS_SEMANA[d]);
    return n.length ? `toda ${n.length > 1 ? n.slice(0, -1).join(', ') + ' e ' + n[n.length - 1] : n[0]}` : 'sem dia escolhido';
  }
  if (a.modo === 'intervalo') return `a cada ${a.intervalo_dias ?? 7} dia${(a.intervalo_dias ?? 7) === 1 ? '' : 's'}`;
  return a.data_unica ? `uma vez, em ${fmt(a.data_unica)}` : 'uma vez';
}

/**
 * Diz se o projeto está devendo mensagem hoje e por quê. `ultima` é o horário da última mensagem marcada como enviada.
 * Sem nenhuma agenda ativa vale o padrão antigo (a cada 7 dias).
 */
export function mensagemDevida(agendas: AgendaMsg[], ultima: number | null, criadoEm: string, agora = Date.now()): { motivo: string; agendaId: string | null; unica: boolean } | null {
  const ativas = agendas.filter((a) => a.ativa);
  if (ativas.some((a) => a.modo === 'desligado')) return null;
  const lista: Pick<AgendaMsg, 'id' | 'modo' | 'dias_semana' | 'intervalo_dias' | 'data_unica'>[] = ativas.length ? ativas : [{ id: '', modo: 'intervalo', dias_semana: [], intervalo_dias: 7, data_unica: null }];
  const hoje = inicioDoDia(agora);
  for (const a of lista) {
    if (a.modo === 'intervalo') {
      const n = a.intervalo_dias ?? 7;
      if (ultima === null) return { motivo: 'nunca enviada', agendaId: a.id || null, unica: false };
      const dias = Math.floor((hoje.getTime() - inicioDoDia(ultima).getTime()) / DIA);
      if (dias >= n) return { motivo: `há ${dias} dia${dias === 1 ? '' : 's'} · ${descreverAgenda(a)}`, agendaId: a.id || null, unica: false };
    } else if (a.modo === 'semanal') {
      const desde = ultima !== null ? inicioDoDia(ultima).getTime() + DIA : Math.max(inicioDoDia(criadoEm).getTime(), hoje.getTime() - 6 * DIA);
      for (let t = desde; t <= hoje.getTime(); t += DIA) if (a.dias_semana.includes(new Date(t).getDay())) return { motivo: descreverAgenda(a), agendaId: a.id, unica: false };
    } else if (a.modo === 'unica' && a.data_unica) {
      const alvo = inicioDoDia(a.data_unica + 'T12:00:00').getTime();
      if (alvo <= hoje.getTime() && (ultima === null || ultima < alvo)) return { motivo: descreverAgenda(a), agendaId: a.id, unica: true };
    }
  }
  return null;
}
