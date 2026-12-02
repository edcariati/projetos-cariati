import { useEffect } from 'react';
import { supabase } from './supabase';
import { cronometroAtivo, pararEmHorario } from './tempo';

/**
 * Sai da conta só depois de muito tempo SEM USO com a tela do app aberta e visível (computador esquecido ligado).
 * Ficar em outra aba ou em outro programa não conta, e voltar para o app nunca desconecta: o relógio recomeça ao voltar.
 * A saída vale só para este navegador (scope local), sem derrubar o acesso das outras pessoas e dos outros aparelhos.
 */
export function useSairPorInatividade(minutos = 480) {
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const para = () => { if (t) clearTimeout(t); t = undefined; };
    const reinicia = () => {
      para();
      if (document.visibilityState !== 'visible') return;   // aba escondida: não conta
      t = setTimeout(() => { supabase.auth.signOut({ scope: 'local' }); }, minutos * 60_000);
    };
    const eventos = ['pointerdown', 'pointermove', 'keydown', 'scroll', 'touchstart', 'focus'] as const;
    eventos.forEach((e) => addEventListener(e, reinicia, { passive: true }));
    document.addEventListener('visibilitychange', reinicia);
    reinicia();
    return () => { para(); eventos.forEach((e) => removeEventListener(e, reinicia)); document.removeEventListener('visibilitychange', reinicia); };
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
