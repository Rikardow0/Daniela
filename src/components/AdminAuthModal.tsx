import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  Eye,
  EyeOff,
  Lock,
  LogOut,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  isVerifiedAdminUser,
  signInAdminWithGoogle,
  signOutAdmin,
} from '../firebase';
import {
  type DeviceLockState,
  verifyAdminPasswordAttempt,
} from '../utils/adminLock';

interface AdminAuthModalProps {
  isOpen: boolean;
  isAdminUnlocked: boolean;
  lockState: DeviceLockState;
  firebaseUser: User | null;
  onClose: () => void;
  onLockStateChange: (next: DeviceLockState) => void;
  onAdminUnlocked: () => void;
  onExitAdmin: () => void;
}

export function AdminAuthModal({
  isOpen,
  isAdminUnlocked,
  lockState,
  firebaseUser,
  onClose,
  onLockStateChange,
  onAdminUnlocked,
  onExitAdmin,
}: AdminAuthModalProps) {
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isChecking, setIsChecking] = useState(false);
  const [isConnectingGoogle, setIsConnectingGoogle] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setPassword('');
      setShowPassword(false);
      setErrorMsg(null);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isCloudAdmin = isVerifiedAdminUser(firebaseUser);
  const isWrongGoogleAccount = Boolean(firebaseUser && !isCloudAdmin);

  const handleSubmitPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lockState.isBlocked || isChecking) return;

    setIsChecking(true);
    setErrorMsg(null);
    try {
      const res = await verifyAdminPasswordAttempt(password);
      onLockStateChange(res.state);
      setPassword('');
      if (res.success) {
        onAdminUnlocked();
      } else if (res.state.isBlocked) {
        setErrorMsg(
          'Dispositivo bloqueado: superaste el límite de 3 intentos fallidos consecutivos.'
        );
      } else if (res.remainingAttempts === 1) {
        setErrorMsg(
          'Contraseña incorrecta. Te queda 1 intento antes de bloquear este dispositivo.'
        );
      } else {
        setErrorMsg(
          `Contraseña incorrecta. Te quedan ${res.remainingAttempts} intentos antes de bloquear este dispositivo.`
        );
      }
    } finally {
      setIsChecking(false);
    }
  };

  const handleConnectGoogle = async () => {
    setIsConnectingGoogle(true);
    setErrorMsg(null);
    try {
      const user = await signInAdminWithGoogle();
      if (!isVerifiedAdminUser(user)) {
        setErrorMsg(
          `Iniciaste sesión como ${user.email || 'otra cuenta'}, pero solo ${BOOTSTRAPPED_ADMIN_EMAIL} tiene permisos de administrador para publicar en la nube.`
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('auth/unauthorized-domain')) {
        setErrorMsg(
          'Este dominio externo todavía no está autorizado en Firebase Auth. Agrégalo en Firebase Console → Authentication → Settings → Authorized domains, o administra desde la app principal.'
        );
      } else if (!msg.includes('auth/popup-closed-by-user')) {
        setErrorMsg('No se pudo conectar con Google. Intenta de nuevo.');
      }
    } finally {
      setIsConnectingGoogle(false);
    }
  };

  const handleSwitchAccount = async () => {
    try {
      await signOutAdmin();
    } catch {
      // Ignore
    }
    await handleConnectGoogle();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#140E18]/65 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-2xl border border-[#EADFE4] dark:border-[#31263B] bg-white dark:bg-[#19131F] overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#EFE6EA] dark:border-[#2B2233]">
          <div className="flex items-center gap-2.5">
            {lockState.isBlocked ? (
              <ShieldAlert className="w-5 h-5 text-[#B4234E] dark:text-[#F088AA]" />
            ) : isAdminUnlocked ? (
              <ShieldCheck className="w-5 h-5 text-[#1E7A4E] dark:text-[#7CD9A9]" />
            ) : (
              <Lock className="w-5 h-5 text-[#C83E6B] dark:text-[#E56B94]" />
            )}
            <h2
              id="admin-modal-title"
              className="font-editorial text-2xl font-semibold text-[#231920] dark:text-[#F4EFF6]"
            >
              {lockState.isBlocked
                ? 'Acceso bloqueado'
                : isAdminUnlocked
                  ? 'Modo administrador'
                  : 'Acceso administrador'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="h-9 w-9 flex items-center justify-center rounded-xl text-[#6E5D66] dark:text-[#A596AE] hover:bg-[#FAF4F6] dark:hover:bg-[#261E2E] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5">
          {lockState.isBlocked ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-[#F3C5D2] dark:border-[#5D2437] bg-[#FDF2F5] dark:bg-[#2C1620] p-4 flex items-start gap-3">
                <ShieldAlert className="w-5 h-5 text-[#B4234E] dark:text-[#F088AA] shrink-0 mt-0.5" />
                <div className="text-sm text-[#7D1A38] dark:text-[#F6B4C8] space-y-1">
                  <p className="font-semibold">
                    Este dispositivo ha sido bloqueado
                  </p>
                  <p className="text-xs leading-relaxed opacity-90">
                    Se registraron 3 intentos fallidos consecutivos de contraseña.
                    El ingreso al modo administrador quedó deshabilitado en este
                    dispositivo, pero puedes seguir leyendo la biblioteca con
                    normalidad.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="w-full py-2.5 text-sm font-medium rounded-xl border border-[#DFCFD6] dark:border-[#3A2E46] text-[#231920] dark:text-[#F4EFF6] hover:bg-[#FAF4F6] dark:hover:bg-[#251D2D] transition-colors"
              >
                Volver a la biblioteca
              </button>
            </div>
          ) : !isAdminUnlocked ? (
            <form onSubmit={handleSubmitPassword} className="space-y-4">
              <p className="text-sm text-[#5E4E57] dark:text-[#B4A5BE] leading-relaxed">
                Ingresa la contraseña para habilitar la carga, edición y
                publicación de capítulos en la nube.
              </p>

              <div className="space-y-1.5">
                <label
                  htmlFor="admin-password-input"
                  className="block text-xs font-medium text-[#5E4E57] dark:text-[#B4A5BE]"
                >
                  Contraseña
                </label>
                <div className="relative">
                  <input
                    id="admin-password-input"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoFocus
                    autoComplete="off"
                    required
                    placeholder="Escribe la contraseña…"
                    className="w-full rounded-xl border border-[#E2D4DA] dark:border-[#34293F] bg-[#FAF7F8] dark:bg-[#130E18] pl-4 pr-11 py-2.5 text-sm text-[#231920] dark:text-[#F4EFF6] placeholder:text-[#96868F] dark:placeholder:text-[#786A84]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={
                      showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'
                    }
                    className="absolute right-2 top-1/2 -translate-y-1/2 h-8 w-8 flex items-center justify-center rounded-lg text-[#7F6E78] dark:text-[#9686A1] hover:bg-[#EFE6EA] dark:hover:bg-[#261E2E] transition-colors"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              {lockState.failedAttempts > 0 && !errorMsg && (
                <p className="text-xs text-[#9A2148] dark:text-[#F088AA]">
                  Intentos restantes antes de bloquear este dispositivo:{' '}
                  <strong>{3 - lockState.failedAttempts}</strong> de 3.
                </p>
              )}

              {errorMsg && (
                <div className="rounded-xl border border-[#F3C5D2] dark:border-[#5D2437] bg-[#FDF2F5] dark:bg-[#2C1620] px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-[#9A2148] dark:text-[#F6B4C8]">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2.5 text-sm font-medium rounded-xl text-[#5E4E57] dark:text-[#B4A5BE] hover:bg-[#FAF4F6] dark:hover:bg-[#251D2D] transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isChecking || !password.trim()}
                  className="px-5 py-2.5 text-sm font-medium rounded-xl bg-[#C83E6B] hover:bg-[#A92E57] disabled:opacity-50 text-white transition-colors"
                >
                  {isChecking ? 'Verificando…' : 'Entrar'}
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-4">
              <div className="rounded-xl border border-[#CBE4D6] dark:border-[#264D3B] bg-[#F2FAF5] dark:bg-[#13261E] p-4 flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-[#1E7A4E] dark:text-[#7CD9A9] shrink-0 mt-0.5" />
                <div className="text-sm text-[#1E5C3E] dark:text-[#A3E8C4] space-y-1">
                  <p className="font-semibold">Contraseña verificada</p>
                  <p className="text-xs leading-relaxed opacity-90">
                    Ya puedes subir, ordenar y administrar los capítulos de
                    Hanabira.
                  </p>
                </div>
              </div>

              {/* Cloud Admin Auth Section */}
              <div className="rounded-xl border border-[#EADFE4] dark:border-[#2D2436] bg-[#FAF7F8] dark:bg-[#140F1A] p-4 space-y-3">
                <div className="flex items-center gap-2 text-sm font-medium text-[#231920] dark:text-[#F4EFF6]">
                  <Cloud className="w-4 h-4 text-[#C83E6B] dark:text-[#E56B94]" />
                  <span>Publicación en la nube (todos los dispositivos)</span>
                </div>

                {isCloudAdmin ? (
                  <p className="text-xs text-[#1E5C3E] dark:text-[#8BE0B5] leading-relaxed">
                    Conectado como{' '}
                    <strong>{firebaseUser?.email}</strong>. Todo lo que subas se
                    guardará automáticamente en la nube para que se vea en
                    cualquier dispositivo.
                  </p>
                ) : isWrongGoogleAccount ? (
                  <div className="space-y-2.5">
                    <p className="text-xs text-[#9A2148] dark:text-[#F088AA] leading-relaxed">
                      Conectado como <strong>{firebaseUser?.email}</strong>.
                      Para publicar en la nube debes iniciar con{' '}
                      <strong>{BOOTSTRAPPED_ADMIN_EMAIL}</strong>.
                    </p>
                    <button
                      type="button"
                      onClick={handleSwitchAccount}
                      disabled={isConnectingGoogle}
                      className="w-full py-2.5 text-xs font-medium rounded-xl bg-[#C83E6B] hover:bg-[#A92E57] disabled:opacity-50 text-white transition-colors"
                    >
                      {isConnectingGoogle
                        ? 'Conectando…'
                        : 'Cambiar de cuenta de Google'}
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <p className="text-xs text-[#5E4E57] dark:text-[#B4A5BE] leading-relaxed">
                      Conecta tu cuenta de Google administradora para autorizar
                      la subida y sincronización de capítulos en la nube.
                    </p>
                    <button
                      type="button"
                      onClick={handleConnectGoogle}
                      disabled={isConnectingGoogle}
                      className="w-full py-2.5 text-xs font-medium rounded-xl bg-[#C83E6B] hover:bg-[#A92E57] disabled:opacity-50 text-white transition-colors"
                    >
                      {isConnectingGoogle
                        ? 'Conectando con Google…'
                        : 'Conectar con Google para subir a la nube'}
                    </button>
                  </div>
                )}

                {errorMsg && (
                  <div className="rounded-xl border border-[#F3C5D2] dark:border-[#5D2437] bg-[#FDF2F5] dark:bg-[#2C1620] px-3 py-2 text-xs text-[#9A2148] dark:text-[#F6B4C8]">
                    {errorMsg}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    onExitAdmin();
                    onClose();
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-xl text-[#9A2148] dark:text-[#F088AA] hover:bg-[#FDF2F5] dark:hover:bg-[#2C1A23] transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Salir de Admin
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-5 py-2.5 text-sm font-medium rounded-xl bg-[#C83E6B] hover:bg-[#A92E57] text-white transition-colors"
                >
                  Continuar
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
