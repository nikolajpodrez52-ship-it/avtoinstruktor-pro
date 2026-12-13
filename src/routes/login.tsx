import { createFileRoute } from "@tanstack/react-router";
import { GROK_PROVIDERS, authEnabled, signIn } from "@/lib/auth/client";

export const Route = createFileRoute("/login")({ component: Login });

function Login() {
  return (
    <main className="grid min-h-dvh place-items-center px-4 py-8">
      <section className="panel w-full max-w-sm">
        <p className="mark">₽</p>
        <h1>Автоинструктор PRO</h1>
        <p className="muted">Войдите, чтобы книга учеников синхронизировалась между телефонами.</p>
        {authEnabled ? (
          <div className="stack">
            {GROK_PROVIDERS.map((provider) => (
              <button
                key={provider.providerId}
                type="button"
                className="btn primary"
                onClick={() => signIn(provider.providerId, { callbackURL: "/" })}
              >
                Войти через {provider.label}
              </button>
            ))}
          </div>
        ) : (
          <p className="muted">Вход выключен.</p>
        )}
      </section>
    </main>
  );
}
