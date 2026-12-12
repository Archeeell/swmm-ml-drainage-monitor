import { useEffect, useState, type RefObject } from "react";

const DESKTOP_MEDIA_QUERY = "(min-width: 1024px)";
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

function matchesMedia(query: string, fallback: boolean): boolean {
  if (typeof window === "undefined") {
    return fallback;
  }
  if (typeof window.matchMedia === "function") {
    return window.matchMedia(query).matches;
  }
  if (query === DESKTOP_MEDIA_QUERY) {
    return window.innerWidth >= 1024;
  }
  return fallback;
}

export function useMediaQuery(query: string, fallback = false): boolean {
  const [matches, setMatches] = useState(() => matchesMedia(query, fallback));

  useEffect(() => {
    if (typeof window === "undefined") return;

    if (typeof window.matchMedia === "function") {
      const mql = window.matchMedia(query);
      const sync = () => {
        setMatches(mql.matches);
      };
      sync();
      mql.addEventListener("change", sync);
      return () => {
        mql.removeEventListener("change", sync);
      };
    }

    if (query === DESKTOP_MEDIA_QUERY) {
      const onResize = () => {
        setMatches(window.innerWidth >= 1024);
      };
      onResize();
      window.addEventListener("resize", onResize);
      return () => {
        window.removeEventListener("resize", onResize);
      };
    }
  }, [query]);

  return matches;
}

export function useIsDesktop(): boolean {
  return useMediaQuery(DESKTOP_MEDIA_QUERY, true);
}

export function usePrefersReducedMotion(): boolean {
  return useMediaQuery(REDUCED_MOTION_QUERY, false);
}

export interface ElementSize {
  width: number;
  height: number;
}

export function useElementSize(
  ref: RefObject<HTMLElement | null>,
): ElementSize | null {
  const [size, setSize] = useState<ElementSize | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const update = () => {
      const rect = el.getBoundingClientRect();
      setSize((prev) => {
        if (prev && prev.width === rect.width && prev.height === rect.height) {
          return prev;
        }
        return { width: rect.width, height: rect.height };
      });
    };

    update();

    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", update);
      return () => {
        window.removeEventListener("resize", update);
      };
    }

    const observer = new ResizeObserver(() => {
      update();
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
    };
  }, [ref]);

  return size;
}
