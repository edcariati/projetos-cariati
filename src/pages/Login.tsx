import { FormEvent, useState } from 'react';
import { supabase } from '../lib/supabase';
import logo from '../assets/logo-cariati.jpg';

export default function Login() {
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  const [busy, setBusy] = useState(false);
  const [manter, setManter] = useState(() => { try { return localStorage.getItem('manter-conectado') !== '0'; } catch { return true; } });

  async function entrar(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setErro('');
    const { error } = await supabase.auth.signInWithPassword({ email, password: senha });
    if (error) setErro('E-mail ou senha incorretos.');
    else {
      // “Manter-se conectado”: marcado, a sessão fica salva neste navegador; desmarcado, ela termina quando o navegador for fechado
      try { localStorage.setItem('manter-conectado', manter ? '1' : '0'); sessionStorage.setItem('sessao-ativa', '1'); } catch { /* sem armazenamento */ }
    }
    setBusy(false);
  }

  return (
    <div className="centro">
      <form className="card holo login" onSubmit={entrar}>
        <img className="logo-login" src={logo} alt="Cariati Arquitetura e Gestão" width="220" height="142" />
        <h1>Setor de Projetos</h1>
        <p className="mudo" style={{ margin: '-6px 0 0', textAlign: 'center' }}>Acesso restrito. Entre com seu e-mail e senha.</p>
        <label>E-mail<input id="login-email" name="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="username" /></label>
        <label>Senha<input id="login-senha" name="password" type="password" value={senha} onChange={(e) => setSenha(e.target.value)} required autoComplete="current-password" /></label>
        <label className="check"><input id="login-manter" type="checkbox" checked={manter} onChange={(e) => setManter(e.target.checked)} />Manter-se conectado neste aparelho</label>
        {erro && <p className="erro">{erro}</p>}
        <button className="primario" disabled={busy}>{busy ? 'Entrando…' : 'Entrar'}</button>
      </form>
    </div>
  );
}
