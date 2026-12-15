export type ToastTone = 'success' | 'error' | 'info';
export interface Toast {
  id: number;
  tone: ToastTone;
  title: string;
  description?: string;
}

let counter = 0;

/** Global toasts, rendered by <BmToaster/>. Errors stay until dismissed. */
export function useToast() {
  const toasts = useState<Toast[]>('bm-toasts', () => []);

  function push(tone: ToastTone, title: string, description?: string) {
    const id = ++counter;
    toasts.value = [...toasts.value.slice(-3), { id, tone, title, description }];
    if (tone !== 'error' && import.meta.client) setTimeout(() => dismiss(id), 5000);
    return id;
  }
  function dismiss(id: number) {
    toasts.value = toasts.value.filter((t) => t.id !== id);
  }

  return {
    toasts,
    dismiss,
    success: (title: string, description?: string) => push('success', title, description),
    error: (title: string, description?: string) => push('error', title, description),
    info: (title: string, description?: string) => push('info', title, description),
  };
}
