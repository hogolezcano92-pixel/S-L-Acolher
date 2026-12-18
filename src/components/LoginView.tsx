import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Building2,
  Eye,
  EyeOff,
  HeartHandshake,
  KeyRound,
  Lock,
  ShieldCheck,
  Stethoscope,
  Users,
} from 'lucide-react';
import { apiFetch, setSessionToken } from '../lib/api.ts';
import { BrandMark } from './BrandMark.tsx';
import type { AuthProfile, UserRole } from '../types.ts';

interface LoginViewProps {
  onAuthenticated: (profile: AuthProfile, notice: string | null) => void;
}

export const LoginView: React.FC<LoginViewProps> = ({ onAuthenticated }) => {
  const [hasAdmin, setHasAdmin] = useState<boolean | null>(null);
  const [selectedPortal, setSelectedPortal] = useState<UserRole>('gestao');
  const [mode, setMode] = useState<'login' | 'forgot' | 'reset' | 'register-admin'>('login');

  // Login state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Bootstrap admin state
  const [adminName, setAdminName] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPhone, setAdminPhone] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [bootstrapPasscode, setBootstrapPasscode] = useState('');

  // Recovery state
  const [recoveryEmail, setRecoveryEmail] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [recoveryNewPassword, setRecoveryNewPassword] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);
  const [showLoginIntro, setShowLoginIntro] = useState(true);

  useEffect(() => {
    const timer = window.setTimeout(() => setShowLoginIntro(false), 5000);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    apiFetch<{ hasAdmin: boolean }>('/api/auth/status')
      .then((res) => setHasAdmin(res.hasAdmin))
      .catch(() => setHasAdmin(true));
  }, []);

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!adminName.trim() || !adminEmail.includes('@') || adminPassword.length < 8) {
      setError('Preencha nome completo, e-mail válido e senha com pelo menos 8 caracteres.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; refreshToken: string; profile: AuthProfile }>(
        '/api/auth/bootstrap-admin',
        {
          method: 'POST',
          body: JSON.stringify({
            fullName: adminName,
            email: adminEmail,
            phone: adminPhone,
            password: adminPassword,
            bootstrapPasscode: bootstrapPasscode || undefined,
          }),
        },
      );
      setSessionToken(res.token, res.refreshToken);
      onAuthenticated(res.profile, 'Conta principal da Gestão Operacional ativada.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao configurar acesso inicial.');
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);

    if (!email.trim() || !email.includes('@')) {
      setError('Informe um endereço de e-mail válido.');
      return;
    }
    if (!password) {
      setError('Informe sua senha de acesso.');
      return;
    }

    setLoading(true);
    try {
      const res = await apiFetch<{
        token: string;
        refreshToken: string;
        profile: AuthProfile;
        redirectedNotice: string | null;
      }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          email,
          password,
          selectedRole: selectedPortal,
        }),
      });
      setSessionToken(res.token, res.refreshToken);
      onAuthenticated(res.profile, res.redirectedNotice);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível entrar.');
    } finally {
      setLoading(false);
    }
  };


  const handleAdditionalAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);
    if (!adminName.trim() || !adminEmail.includes('@') || adminPassword.length < 8 || !bootstrapPasscode.trim()) {
      setError('Preencha nome completo, e-mail válido, senha com pelo menos 8 caracteres e código de ativação.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/register-admin', {
        method: 'POST',
        body: JSON.stringify({
          fullName: adminName,
          email: adminEmail,
          phone: adminPhone,
          password: adminPassword,
          bootstrapPasscode,
        }),
      });
      setInfoMessage(res.message);
      setEmail(adminEmail);
      setPassword('');
      setAdminName('');
      setAdminEmail('');
      setAdminPhone('');
      setAdminPassword('');
      setBootstrapPasscode('');
      setMode('login');
      setSelectedPortal('gestao');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível cadastrar o gestor.');
    } finally {
      setLoading(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);
    if (!recoveryEmail.includes('@')) {
      setError('Informe um e-mail válido.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email: recoveryEmail }),
      });
      setInfoMessage(res.message);
      setMode('reset');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao solicitar recuperação.');
    } finally {
      setLoading(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);
    if (!recoveryEmail.includes('@') || !recoveryCode.trim() || recoveryNewPassword.length < 8) {
      setError('Informe e-mail, código temporário e nova senha (mínimo 8 caracteres).');
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({
          email: recoveryEmail,
          code: recoveryCode,
          newPassword: recoveryNewPassword,
        }),
      });
      setInfoMessage(res.message);
      setMode('login');
      setEmail(recoveryEmail);
      setPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Código inválido ou expirado.');
    } finally {
      setLoading(false);
    }
  };

  const portalCards: Array<{
    role: UserRole;
    title: string;
    desc: string;
    icon: React.ReactNode;
  }> = [
    {
      role: 'gestao',
      title: 'Gestão operacional',
      desc: 'Coordenação, escalas, equipe e relatórios',
      icon: <Building2 className="w-5 h-5" />,
    },
    {
      role: 'profissional',
      title: 'Profissional',
      desc: 'Check-in, diário de cuidados e sinais vitais',
      icon: <Stethoscope className="w-5 h-5" />,
    },
    {
      role: 'familiar',
      title: 'Familiar',
      desc: 'Acompanhamento seguro e transparente',
      icon: <Users className="w-5 h-5" />,
    },
  ];

  return (
    <div className="min-h-screen bg-[linear-gradient(135deg,#fff_0%,#fdf7fa_55%,#f8eaf0_100%)] flex flex-col lg:flex-row">
      {showLoginIntro && (
        <div className="sl-login-intro-overlay fixed inset-0 z-[120] flex items-center justify-center px-6" role="status" aria-live="polite" aria-label="S&L Acolher">
          <div className="text-center">
            <div className="mx-auto mb-5 flex h-24 w-24 items-center justify-center rounded-[2rem] bg-white/85 shadow-[0_18px_50px_rgba(105,55,78,0.12)]">
              <BrandMark className="h-16 w-16" />
            </div>
            <div className="font-display text-3xl font-bold tracking-tight text-[#A64D78]">S&amp;L Acolher</div>
            <div className="mt-1 text-sm font-semibold tracking-[0.2em] text-[#A64D78]">CUIDADOS</div>
            <div className="mx-auto mt-6 h-1 w-16 rounded-full bg-[#D98BA7]/70" />
          </div>
        </div>
      )}
      {/* Left: Auth & Brand Column */}
      <div className="flex-1 flex flex-col justify-center px-5 py-8 sm:px-10 lg:px-14 xl:px-20 bg-white/90 backdrop-blur-sm">
        <div className="w-full max-w-[520px] mx-auto">
          {/* Brand Lockup */}
          <div className="flex items-center gap-3 mb-10">
            <div className="w-14 h-14 rounded-2xl bg-[#F9EAF0] flex items-center justify-center shadow-sm">
              <BrandMark className="w-12 h-12" />
            </div>
            <div>
              <h1 className="font-display text-[1.65rem] font-bold tracking-tight text-[#A64D78]">
                S&amp;L ACOLHER
              </h1>
              <p className="text-sm text-[#89818A]">Gestão inteligente. Cuidado presente.</p>
            </div>
          </div>

          {hasAdmin === null ? (
            <div className="py-12 text-sm text-[#89818A]">Verificando ambiente...</div>
          ) : hasAdmin === false ? (
            /* First-run admin setup */
            <div>
              <div className="mb-6">
                <h2 className="font-display text-xl font-semibold text-[#39333A]">
                  Primeiro acesso da Gestão Operacional
                </h2>
                <p className="text-sm text-[#89818A] mt-1.5 leading-relaxed">
                  Configure a conta principal da responsável pela empresa para habilitar o sistema e cadastrar profissionais e familiares.
                </p>
              </div>

              {error && (
                <div className="mb-4 rounded-xl bg-[#F8E1E5] px-4 py-3 text-sm text-[#8C2D41]">
                  {error}
                </div>
              )}

              <form onSubmit={handleBootstrap} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-[#39333A] mb-1.5">
                    Nome completo da gestora
                  </label>
                  <input
                    type="text"
                    required
                    value={adminName}
                    onChange={(e) => setAdminName(e.target.value)}
                    placeholder="Ex.: Dra. Sofia Lins"
                    className="w-full rounded-xl border border-[#EFE4E9] bg-white px-3.5 py-2.5 text-sm text-[#39333A] placeholder:text-[#89818A]/70 focus:border-[#D98BA7] focus:outline-none"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#39333A] mb-1.5">
                      E-mail corporativo
                    </label>
                    <input
                      type="email"
                      required
                      value={adminEmail}
                      onChange={(e) => setAdminEmail(e.target.value)}
                      placeholder="gestao@slacolher.com.br"
                      className="w-full rounded-xl border border-[#EFE4E9] bg-white px-3.5 py-2.5 text-sm text-[#39333A] placeholder:text-[#89818A]/70 focus:border-[#D98BA7] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#39333A] mb-1.5">
                      Telefone (opcional)
                    </label>
                    <input
                      type="text"
                      value={adminPhone}
                      onChange={(e) => setAdminPhone(e.target.value)}
                      placeholder="(11) 99999-0000"
                      className="w-full rounded-xl border border-[#EFE4E9] bg-white px-3.5 py-2.5 text-sm text-[#39333A] placeholder:text-[#89818A]/70 focus:border-[#D98BA7] focus:outline-none"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#39333A] mb-1.5">
                    Senha de acesso (mínimo 8 caracteres)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    placeholder="Crie uma senha forte"
                    className="w-full rounded-xl border border-[#EFE4E9] bg-white px-3.5 py-2.5 text-sm text-[#39333A] placeholder:text-[#89818A]/70 focus:border-[#D98BA7] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#39333A] mb-1.5">
                    Código de ativação (se configurado no servidor)
                  </label>
                  <input
                    type="password"
                    value={bootstrapPasscode}
                    onChange={(e) => setBootstrapPasscode(e.target.value)}
                    placeholder="Deixe vazio se não exigido"
                    className="w-full rounded-xl border border-[#EFE4E9] bg-white px-3.5 py-2.5 text-sm text-[#39333A] placeholder:text-[#89818A]/70 focus:border-[#D98BA7] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full flex items-center justify-center gap-2 rounded-xl bg-[#D98BA7] hover:bg-[#C87493] text-white font-medium text-sm py-3 px-4 transition-colors disabled:opacity-60 cursor-pointer"
                >
                  {loading ? 'Ativando plataforma...' : 'Ativar conta da Gestão Operacional'}
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            </div>
          ) : (
            /* Standard Login & Recovery */
            <div>
              {mode === 'login' && (
                <>
                  <div className="mb-6">
                    <span className="inline-flex items-center rounded-full bg-[#F8EAF0] px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-[#B76B89] mb-3">Portal seguro</span>
                    <h2 className="font-display text-2xl font-semibold tracking-tight text-[#39333A]">
                      Acessar plataforma
                    </h2>
                    <p className="text-sm text-[#89818A] mt-2 leading-relaxed">
                      Escolha seu ambiente de acesso e entre com suas credenciais.
                    </p>
                  </div>

                  {/* 3 Role Orientation Options */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-7">
                    {portalCards.map((item) => {
                      const active = selectedPortal === item.role;
                      return (
                        <button
                          key={item.role}
                          type="button"
                          aria-pressed={active}
                          onClick={() => {
                            setSelectedPortal(item.role);
                            setError(null);
                          }}
                          className={`group relative min-h-[142px] text-left rounded-2xl p-4 border transition-all duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#D98BA7]/20 ${
                            active
                              ? 'border-[#D98BA7] bg-gradient-to-br from-[#FFF9FB] to-[#F9EAF0] shadow-[0_8px_24px_rgba(190,112,143,0.12)]'
                              : 'border-[#EFE4E9] bg-white hover:border-[#DDA6B9] hover:shadow-[0_8px_22px_rgba(80,45,60,0.06)]'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors ${
                              active ? 'bg-[#D98BA7] text-white' : 'bg-[#F9EEF2] text-[#C77D99] group-hover:bg-[#F4E0E8]'
                            }`}>
                              {item.icon}
                            </div>
                            <span className={`mt-1 w-4 h-4 rounded-full border flex items-center justify-center ${
                              active ? 'border-[#C87493] bg-[#C87493]' : 'border-[#E7DCE1] bg-white'
                            }`}>
                              {active && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                            </span>
                          </div>
                          <div className="mt-4 text-[13px] font-semibold leading-tight text-[#39333A]">
                            {item.title}
                          </div>
                          <div className="text-[11px] text-[#89818A] mt-1.5 leading-relaxed">
                            {item.desc}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {error && (
                    <div className="mb-4 rounded-xl bg-[#F8E1E5] px-4 py-3 text-sm text-[#8C2D41]">
                      {error}
                    </div>
                  )}
                  {infoMessage && (
                    <div className="mb-4 rounded-xl bg-[#DCEFE5] px-4 py-3 text-sm text-[#1F5B3F]">
                      {infoMessage}
                    </div>
                  )}

                  <form onSubmit={handleLogin} className="space-y-4">
                    <div>
                      <label className="block text-xs font-medium text-[#39333A] mb-1.5">
                        E-mail
                      </label>
                      <input
                        type="email"
                        autoComplete="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="seu.email@slacolher.com.br"
                        className="w-full rounded-xl border border-[#EFE4E9] bg-white px-3.5 py-2.5 text-sm text-[#39333A] placeholder:text-[#89818A]/70 focus:border-[#D98BA7] focus:outline-none"
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="block text-xs font-medium text-[#39333A]">
                          Senha
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            setError(null);
                            setInfoMessage(null);
                            setRecoveryEmail(email);
                            setMode('forgot');
                          }}
                          className="text-xs text-[#D98BA7] hover:text-[#C87493] font-medium cursor-pointer"
                        >
                          Esqueci minha senha
                        </button>
                      </div>
                      <div className="relative">
                        <input
                          type={showPassword ? 'text' : 'password'}
                          autoComplete="current-password"
                          required
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="••••••••"
                          className="w-full rounded-xl border border-[#EFE4E9] bg-white pl-3.5 pr-10 py-2.5 text-sm text-[#39333A] placeholder:text-[#89818A]/70 focus:border-[#D98BA7] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-[#89818A] hover:text-[#39333A] cursor-pointer"
                        >
                          {showPassword ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full flex items-center justify-center gap-2 rounded-xl bg-[#D98BA7] hover:bg-[#C87493] text-white font-medium text-sm py-3 px-4 transition-colors disabled:opacity-60 cursor-pointer"
                    >
                      <Lock className="w-4 h-4" />
                      {loading ? 'Validando acesso...' : 'Entrar na plataforma'}
                    </button>
                  </form>

                  <div className="mt-5 text-center">
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setInfoMessage(null);
                        setAdminName('');
                        setAdminEmail('');
                        setAdminPhone('');
                        setAdminPassword('');
                        setBootstrapPasscode('');
                        setMode('register-admin');
                      }}
                      className="inline-flex items-center justify-center rounded-xl border border-[#E8C8D5] bg-white px-4 py-2.5 text-sm font-semibold text-[#A64D78] hover:bg-[#FCF4F7] transition-colors cursor-pointer"
                    >
                      Cadastrar gestor operacional
                    </button>
                  </div>

                  <p className="mt-5 rounded-xl bg-[#FCF7F9] border border-[#F2E7EC] px-3.5 py-3 text-xs text-[#89818A] flex items-start gap-2">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#D98BA7] shrink-0" />
                    <span>
                      Autorização validada no servidor conforme o perfil vinculado à sua conta.
                    </span>
                  </p>
                  <p className="mt-4 text-center text-[11px] leading-relaxed text-[#9A9098]">
                    Primeiro acesso? A conta principal da Gestão é criada na ativação inicial. Os acessos de profissionais e familiares são cadastrados pela Gestão para manter cada vínculo protegido.
                  </p>
                </>
              )}

              {mode === 'register-admin' && (
                <div>
                  <h2 className="font-display text-xl font-semibold text-[#39333A]">
                    Cadastro de gestor operacional
                  </h2>
                  <p className="text-sm text-[#89818A] mt-1 mb-5 leading-relaxed">
                    Crie um acesso individual para outro responsável pela gestão. É necessário o código de ativação fornecido pela administração do sistema.
                  </p>
                  {error && (
                    <div className="mb-4 rounded-xl bg-[#F8E1E5] px-4 py-3 text-sm text-[#8C2D41]">{error}</div>
                  )}
                  <form onSubmit={handleAdditionalAdmin} className="space-y-4">
                    <div>
                      <label className="block text-xs font-medium text-[#39333A] mb-1.5">Nome completo</label>
                      <input type="text" required value={adminName} onChange={(e) => setAdminName(e.target.value)} placeholder="Nome do gestor" className="w-full rounded-xl border border-[#EFE4E9] bg-white px-3.5 py-2.5 text-sm text-[#39333A] focus:border-[#D98BA7] focus:outline-none" />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#39333A] mb-1.5">E-mail</label>
                      <input type="email" required value={adminEmail} onChange={(e) => setAdminEmail(e.target.value)} placeholder="gestor@empresa.com.br" className="w-full rounded-xl border border-[#EFE4E9] bg-white px-3.5 py-2.5 text-sm text-[#39333A] focus:border-[#D98BA7] focus:outline-none" />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#39333A] mb-1.5">Telefone (opcional)</label>
                      <input type="text" value={adminPhone} onChange={(e) => setAdminPhone(e.target.value)} placeholder="(11) 99999-0000" className="w-full rounded-xl border border-[#EFE4E9] bg-white px-3.5 py-2.5 text-sm text-[#39333A] focus:border-[#D98BA7] focus:outline-none" />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#39333A] mb-1.5">Senha (mínimo 8 caracteres)</label>
                      <input type="password" required minLength={8} autoComplete="new-password" value={adminPassword} onChange={(e) => setAdminPassword(e.target.value)} placeholder="Crie uma senha forte" className="w-full rounded-xl border border-[#EFE4E9] bg-white px-3.5 py-2.5 text-sm text-[#39333A] focus:border-[#D98BA7] focus:outline-none" />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#39333A] mb-1.5">Código de ativação</label>
                      <input type="password" required value={bootstrapPasscode} onChange={(e) => setBootstrapPasscode(e.target.value)} placeholder="Informe o código fornecido pela administração" className="w-full rounded-xl border border-[#EFE4E9] bg-white px-3.5 py-2.5 text-sm text-[#39333A] focus:border-[#D98BA7] focus:outline-none" />
                    </div>
                    <div className="flex items-center gap-3 pt-1">
                      <button type="button" onClick={() => { setError(null); setMode('login'); }} className="flex-1 rounded-xl border border-[#EFE4E9] bg-white py-3 px-4 text-sm font-medium text-[#39333A] hover:bg-[#FDF8FA] cursor-pointer">Voltar ao login</button>
                      <button type="submit" disabled={loading} className="flex-1 rounded-xl bg-[#D98BA7] hover:bg-[#C87493] text-white py-3 px-4 text-sm font-semibold disabled:opacity-60 cursor-pointer">{loading ? 'Cadastrando...' : 'Criar acesso'}</button>
                    </div>
                  </form>
                </div>
              )}

              {mode === 'forgot' && (
                <div>
                  <h2 className="font-display text-xl font-semibold text-[#39333A]">
                    Recuperar senha
                  </h2>
                  <p className="text-sm text-[#89818A] mt-1 mb-5">
                    Informe o e-mail cadastrado para gerar um código temporário de redefinição junto à coordenação.
                  </p>
                  {error && (
                    <div className="mb-4 rounded-xl bg-[#F8E1E5] px-4 py-3 text-sm text-[#8C2D41]">
                      {error}
                    </div>
                  )}
                  <form onSubmit={handleForgot} className="space-y-4">
                    <div>
                      <label className="block text-xs font-medium text-[#39333A] mb-1.5">
                        E-mail da conta
                      </label>
                      <input
                        type="email"
                        required
                        value={recoveryEmail}
                        onChange={(e) => setRecoveryEmail(e.target.value)}
                        placeholder="seu.email@slacolher.com.br"
                        className="w-full rounded-xl border border-[#EFE4E9] bg-white px-3.5 py-2.5 text-sm text-[#39333A] focus:border-[#D98BA7] focus:outline-none"
                      />
                    </div>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          setError(null);
                          setMode('login');
                        }}
                        className="flex-1 rounded-xl border border-[#EFE4E9] bg-white py-2.5 px-4 text-sm font-medium text-[#39333A] hover:bg-[#FDF8FA] cursor-pointer"
                      >
                        Voltar
                      </button>
                      <button
                        type="submit"
                        disabled={loading}
                        className="flex-1 rounded-xl bg-[#D98BA7] hover:bg-[#C87493] text-white py-2.5 px-4 text-sm font-medium cursor-pointer"
                      >
                        {loading ? 'Enviando...' : 'Solicitar código'}
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => setMode('reset')}
                      className="w-full text-center text-xs text-[#D98BA7] hover:underline cursor-pointer"
                    >
                      Já tenho um código de recuperação
                    </button>
                  </form>
                </div>
              )}

              {mode === 'reset' && (
                <div>
                  <h2 className="font-display text-xl font-semibold text-[#39333A]">
                    Definir nova senha
                  </h2>
                  <p className="text-sm text-[#89818A] mt-1 mb-5">
                    Insira o código temporário fornecido pela coordenação e defina sua nova senha.
                  </p>
                  {error && (
                    <div className="mb-4 rounded-xl bg-[#F8E1E5] px-4 py-3 text-sm text-[#8C2D41]">
                      {error}
                    </div>
                  )}
                  {infoMessage && (
                    <div className="mb-4 rounded-xl bg-[#DCEFE5] px-4 py-3 text-sm text-[#1F5B3F]">
                      {infoMessage}
                    </div>
                  )}
                  <form onSubmit={handleReset} className="space-y-4">
                    <div>
                      <label className="block text-xs font-medium text-[#39333A] mb-1.5">
                        E-mail
                      </label>
                      <input
                        type="email"
                        required
                        value={recoveryEmail}
                        onChange={(e) => setRecoveryEmail(e.target.value)}
                        className="w-full rounded-xl border border-[#EFE4E9] bg-white px-3.5 py-2.5 text-sm text-[#39333A] focus:border-[#D98BA7] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#39333A] mb-1.5">
                        Código de recuperação
                      </label>
                      <input
                        type="text"
                        required
                        value={recoveryCode}
                        onChange={(e) => setRecoveryCode(e.target.value)}
                        placeholder="Ex.: A4F9B2C1"
                        className="w-full rounded-xl border border-[#EFE4E9] bg-white px-3.5 py-2.5 text-sm font-mono-tabular uppercase text-[#39333A] focus:border-[#D98BA7] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#39333A] mb-1.5">
                        Nova senha (mínimo 8 caracteres)
                      </label>
                      <input
                        type="password"
                        required
                        minLength={8}
                        value={recoveryNewPassword}
                        onChange={(e) => setRecoveryNewPassword(e.target.value)}
                        className="w-full rounded-xl border border-[#EFE4E9] bg-white px-3.5 py-2.5 text-sm text-[#39333A] focus:border-[#D98BA7] focus:outline-none"
                      />
                    </div>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          setError(null);
                          setMode('login');
                        }}
                        className="flex-1 rounded-xl border border-[#EFE4E9] bg-white py-2.5 px-4 text-sm font-medium text-[#39333A] hover:bg-[#FDF8FA] cursor-pointer"
                      >
                        Cancelar
                      </button>
                      <button
                        type="submit"
                        disabled={loading}
                        className="flex-1 flex items-center justify-center gap-1.5 rounded-xl bg-[#D98BA7] hover:bg-[#C87493] text-white py-2.5 px-4 text-sm font-medium cursor-pointer"
                      >
                        <KeyRound className="w-4 h-4" />
                        {loading ? 'Salvando...' : 'Redefinir senha'}
                      </button>
                    </div>
                  </form>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Right: Calm Home Care Editorial Panel */}
      <div className="hidden lg:flex lg:w-[44%] xl:w-[46%] min-h-screen sticky top-0 relative bg-[#F7E8EE] overflow-hidden">
        {!imgFailed ? (
          <img
            src="/src/assets/images/login_care_atmosphere_1797458604208.jpg"
            alt="Ambiente residencial acolhedor de assistência Home Care"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-[#F7E8EE] via-[#FDF8FA] to-[#EFE4E9] flex items-center justify-center p-12">
            <HeartHandshake className="w-20 h-20 text-[#D98BA7]/40" />
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#39333A]/75 via-[#39333A]/20 to-transparent" />
        <div className="absolute bottom-12 left-10 right-10 text-white max-w-lg">
          <p className="text-xs tracking-wide text-[#F7E8EE] font-medium mb-2">
            Assistência Domiciliar S&amp;L Acolher
          </p>
          <h3 className="font-display text-[1.8rem] font-semibold leading-snug drop-shadow-sm">
            Organização clínica para a gestão, praticidade para o plantão e tranquilidade para cada família.
          </h3>
        </div>
      </div>
    </div>
  );
};
