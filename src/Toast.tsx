import { toast } from "sonner";

export type ToastKind = "ok" | "err" | "info";

export const TOAST_DURATION_MS = 4200;

const APP_TOAST_ID = "app-toast";
const SONNER_KIND = { ok: "success", err: "error", info: "info" } as const;

let dismissTimer: number | null = null;

function clearDismissTimer() {
  if (dismissTimer !== null) {
    window.clearTimeout(dismissTimer);
    dismissTimer = null;
  }
}

export function dismissToast() {
  clearDismissTimer();
  toast.dismiss(APP_TOAST_ID);
}

/**
 * 固定 id：同一时间只留一条提示，新提示替换旧的，重复调用也不会叠出多条。
 * macOS 非激活面板（NSPanel）下 WKWebView 的 mouseleave / document.hidden 容易让 sonner 内部倒计时永久暂停，
 * 因此额外挂一个兜底定时器确保到点必定关闭。
 */
export function showToast(
  kind: ToastKind,
  title: string,
  description?: string,
  duration: number = TOAST_DURATION_MS,
) {
  clearDismissTimer();
  toast[SONNER_KIND[kind]](title, {
    id: APP_TOAST_ID,
    description,
    duration,
    onDismiss: clearDismissTimer,
    onAutoClose: clearDismissTimer,
  });
  if (Number.isFinite(duration)) {
    dismissTimer = window.setTimeout(() => {
      dismissTimer = null;
      toast.dismiss(APP_TOAST_ID);
    }, duration);
  }
}
