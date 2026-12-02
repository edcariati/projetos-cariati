import { useEffect } from 'react';
import { supabase } from './supabase';
import { cronometroAtivo, pararEmHorario } from './tempo';

/** Sai da conta depois de alguns minutos sem uso (computador de uso compartilhado, tela esquecida aberta). */
export function useSairPorInatividade(minutos = 30) {
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const reinicia = () => { clearTimeout(t); t = setTimeout(() => { supabase.auth.signOut(); }, minutos * 60_000); };
    const eventos = ['pointerdown', 'keydown', 'scroll', 'touchstart'] as const;
    eventos.forEach((e) => addEventListener(e, reinicia, { passive: true }));
    reinicia();
    return () => { clearTimeout(t); eventos.forEach((e) => removeEventListener(e, reinicia)); };
  }, [minutos]);
}

/**
 * Cronômetro esquecido: se a pessoa fica parada, ele fecha sozinho no horário do último movimento real
 * (e não só quando ela volta ou é desconectada), para não somar horas que ninguém trabalhou.
 */
export function useCronometroOcioso(minutos = 15) {
  useEffect(() => {
    let ultima = Date.now(); let parado = false;
    const mexeu = () => { ultima = Date.now(); parado = false; };
    const eventos = ['pointerdown', 'keydown', 'scroll', 'touchstart'] as const;
    eventos.forEach((e) => addEventListener(e, mexeu, { passive: true }));
    const t = setInterval(async () => {
      if (parado || Date.now() - ultima < minutos * 60_000) return;
      parado = true;
      try {
        const r = await cronometroAtivo();
        if (r) await pararEmHorario(r.id, new Date(Math.max(ultima, new Date(r.iniciado_em).getTime())));
      } catch { /* sem rede: tenta de novo na próxima atividade */ parado = false; }
    }, 60_000);
    return () => { clearInterval(t); eventos.forEach((e) => removeEventListener(e, mexeu)); };
  }, [minutos]);
}
