"use client";
import { lazy, Suspense, type ComponentType } from "react";

/**
 * Lazy-load an on-demand panel/modal/host with React.lazy.
 *
 * next/dynamic preloads its chunks in the initial HTML (fetchPriority=low
 * preload links) even when the component is conditionally rendered and may
 * never open — on /files that meant ~11 extra chunk downloads competing
 * with the critical bundle. React.lazy only fetches when the component
 * actually renders (hosts render immediately after hydration; modals only
 * when opened).
 */
export function lazyPanel<P extends object>(
  loader: () => Promise<{ default: ComponentType<P> }>,
): ComponentType<P> {
  const Lazy = lazy(loader);
  function LazyPanel(props: P) {
    return (
      <Suspense fallback={null}>
        <Lazy {...props} />
      </Suspense>
    );
  }
  return LazyPanel;
}
