function sentryTarget(dsn: string) {
  const url = new URL(dsn);
  const project = url.pathname.replaceAll("/", "");
  return {
    key: url.username,
    envelope: `${url.protocol}//${url.host}/api/${project}/envelope/`,
  };
}

function eventId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function sentryEnabled() {
  return Boolean(import.meta.env.VITE_SENTRY_DSN);
}

export function pushAppEnabled() {
  return Boolean(import.meta.env.VITE_ONESIGNAL_APP_ID);
}

async function sendSentry(error: unknown) {
  const dsn = import.meta.env.VITE_SENTRY_DSN;
  if (!dsn) return;
  const target = sentryTarget(dsn);
  const id = eventId();
  const message = error instanceof Error ? error.message : String(error);
  const stack = error instanceof Error ? error.stack : undefined;
  const header = JSON.stringify({ event_id: id, dsn, sent_at: new Date().toISOString() });
  const item = JSON.stringify({ type: "event" });
  const body = JSON.stringify({
    event_id: id,
    platform: "javascript",
    message,
    exception: { values: [{ type: "Error", value: message, stacktrace: stack ? { frames: [{ filename: "app", function: stack }] } : undefined }] },
  });
  await fetch(target.envelope, {
    method: "POST",
    headers: { "content-type": "application/x-sentry-envelope", "x-sentry-auth": `Sentry sentry_version=7, sentry_key=${target.key}` },
    body: `${header}\n${item}\n${body}`,
  });
}

export function initMonitoring() {
  if (typeof window === "undefined" || !sentryEnabled()) return;
  window.addEventListener("error", (event) => {
    void sendSentry(event.error ?? event.message);
  });
  window.addEventListener("unhandledrejection", (event) => {
    void sendSentry(event.reason);
  });
}

type OneSignalApi = { init: (options: { appId: string; allowLocalhostAsSecureOrigin?: boolean }) => Promise<void>; Notifications?: { requestPermission: () => Promise<void> } };

declare global {
  interface Window {
    OneSignalDeferred?: Array<(oneSignal: OneSignalApi) => void | Promise<void>>;
    OneSignal?: OneSignalApi;
  }
}

export function initPush() {
  const appId = import.meta.env.VITE_ONESIGNAL_APP_ID;
  if (typeof window === "undefined" || !appId || document.querySelector("script[data-onesignal]")) return;
  window.OneSignalDeferred = window.OneSignalDeferred || [];
  window.OneSignalDeferred.push(async (oneSignal) => {
    await oneSignal.init({ appId, allowLocalhostAsSecureOrigin: true });
    window.OneSignal = oneSignal;
  });
  const script = document.createElement("script");
  script.src = "https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js";
  script.defer = true;
  script.dataset.onesignal = "1";
  document.head.appendChild(script);
}

export async function askReminders() {
  if (typeof Notification === "undefined") return "unsupported" as const;
  const permission = await Notification.requestPermission();
  try {
    await window.OneSignal?.Notifications?.requestPermission();
  } catch {
    // OneSignal is optional. The browser permission is enough for local reminders.
  }
  return permission;
}

export function remind(title: string, body: string) {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
  new Notification(title, { body, icon: "/icon-192.png" });
}
