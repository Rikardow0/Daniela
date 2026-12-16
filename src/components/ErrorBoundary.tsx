import React from 'react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const message =
      error instanceof Error
        ? error.message
        : 'Se produjo un error inesperado al cargar la aplicación.';
    return { hasError: true, errorMessage: message };
  }

  componentDidCatch(error: unknown): void {
    console.error('Hanabira ErrorBoundary:', error);
  }

  private handleReload = () => {
    window.location.reload();
  };

  private handleResetLocalData = () => {
    try {
      if (typeof indexedDB !== 'undefined') {
        indexedDB.deleteDatabase('hanabira_manga_library');
      }
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem('hanabira_sample_seeded_v1');
        window.localStorage.removeItem('hanabira_theme_preference');
      }
    } catch {
      // Ignore cleanup errors
    }
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#FAF7F8] text-[#231920] dark:bg-[#110E14] dark:text-[#F4EFF6] p-6">
          <div className="w-full max-w-md rounded-2xl border border-[#EADFE4] dark:border-[#2D2436] bg-white dark:bg-[#1A1520] p-8 text-center space-y-4">
            <h1 className="font-editorial text-3xl font-semibold">
              Hanabira encontró un problema
            </h1>
            <p className="text-sm text-[#6E5D66] dark:text-[#A596AE]">
              No se pudo mostrar esta pantalla correctamente. Puedes recargar o restablecer los datos locales.
            </p>
            {this.state.errorMessage && (
              <p className="text-xs text-[#9A2148] dark:text-[#F088AA] break-words">
                {this.state.errorMessage}
              </p>
            )}
            <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={this.handleReload}
                className="px-4 py-2.5 text-sm font-medium rounded-xl bg-[#C83E6B] hover:bg-[#A92E57] text-white transition-colors"
              >
                Recargar
              </button>
              <button
                type="button"
                onClick={this.handleResetLocalData}
                className="px-4 py-2.5 text-sm font-medium rounded-xl border border-[#DFCFD6] dark:border-[#3A2E46] hover:bg-[#FAF4F6] dark:hover:bg-[#251D2D] transition-colors"
              >
                Restablecer biblioteca local
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
