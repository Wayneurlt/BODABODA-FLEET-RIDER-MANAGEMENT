import { computed, watch } from 'vue';

export type ThemePreference = 'light' | 'dark' | 'system';
const KEY = 'bm.theme';

/** Where a theme change was triggered from: a click/keyboard event on the control, or a point. */
export type ThemeOrigin = Event | { x: number; y: number };

// While a reveal transition is pending, the class change must happen inside the transition
// callback (after the browser captured the "old" screenshot); other apply() calls wait.
let revealPending = false;

/**
 * Light/dark/system theme with persistence; toggles `.dark` on <html>.
 *
 * `set(pref, origin)` with an origin plays a circular reveal: the new theme grows out of the
 * control that was pressed until it fills the page (View Transitions API). It falls back to an
 * instant switch when the browser lacks the API, the user prefers reduced motion, or the
 * resolved theme does not actually change.
 */
export function useTheme() {
  const preference = useState<ThemePreference>('bm-theme', () =>
    import.meta.client ? ((localStorage.getItem(KEY) as ThemePreference) ?? 'system') : 'system',
  );

  const systemDark = () => import.meta.client && window.matchMedia('(prefers-color-scheme: dark)').matches;
  // The rider app is light-only in Release 1 (DESIGN_SYSTEM §9).
  const lightOnly = useRuntimeConfig().public.appKind === 'rider';
  const resolved = computed<'light' | 'dark'>(() =>
    lightOnly ? 'light' : preference.value === 'system' ? (systemDark() ? 'dark' : 'light') : preference.value,
  );

  /** Resolve fresh (not via the cached computed) so OS light/dark changes apply under "system". */
  const wantsDark = () => !lightOnly && (preference.value === 'system' ? systemDark() : preference.value === 'dark');

  function apply() {
    if (!import.meta.client || revealPending) return;
    document.documentElement.classList.toggle('dark', wantsDark());
  }

  function originPoint(origin: ThemeOrigin): { x: number; y: number } {
    if (!(origin instanceof Event)) return origin;
    const el = origin.currentTarget as Element | null;
    if (el?.getBoundingClientRect) {
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }
    const m = origin as MouseEvent;
    return { x: m.clientX ?? window.innerWidth / 2, y: m.clientY ?? 0 };
  }

  function set(p: ThemePreference, origin?: ThemeOrigin) {
    if (!import.meta.client) {
      preference.value = p;
      return;
    }
    const root = document.documentElement;
    const wasDark = root.classList.contains('dark');
    const doc = document as Document & {
      startViewTransition?: (cb: () => void) => { ready: Promise<void>; finished: Promise<void> };
    };
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    localStorage.setItem(KEY, p);
    // Hold the class change until the browser has captured the old screen (see revealPending).
    revealPending = true;
    preference.value = p;
    const willBeDark = wantsDark();

    if (!origin || reduce || !doc.startViewTransition || wasDark === willBeDark) {
      revealPending = false;
      apply();
      return;
    }

    // Read the button position now: currentTarget is cleared once the event finishes dispatching.
    const { x, y } = originPoint(origin);
    const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
    root.classList.add('bm-theme-reveal');
    let transition: { ready: Promise<void>; finished: Promise<void> };
    try {
      transition = doc.startViewTransition(() => {
        revealPending = false;
        apply();
      });
    } catch {
      revealPending = false;
      root.classList.remove('bm-theme-reveal');
      apply();
      return;
    }
    transition.ready
      .then(() => {
        root.animate(
          { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
          { duration: 620, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', pseudoElement: '::view-transition-new(root)' },
        );
      })
      .catch(() => undefined);
    transition.finished
      .catch(() => undefined)
      .finally(() => {
        revealPending = false;
        root.classList.remove('bm-theme-reveal');
        apply(); // in case the update callback never ran (transition skipped)
      });
  }

  watch(preference, apply);

  return { preference, resolved, set, apply };
}
