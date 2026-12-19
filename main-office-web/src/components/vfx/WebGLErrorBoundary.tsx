import React, { Component, Suspense, lazy, useEffect, useState } from 'react';

export type CommandSceneVariant = 'login' | 'dashboard-strip';

const LazyCivicScene3D = lazy(() => import('./CivicScene3D'));

interface BoundaryProps {
  fallback: React.ReactNode;
  children: React.ReactNode;
}

interface BoundaryState {
  hasError: boolean;
}

export class WebGLErrorBoundary extends Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { hasError: false };

  static getDerivedStateFromError(): BoundaryState {
    return { hasError: true };
  }

  componentDidCatch(): void {
    // Gracefully fall back to static command gradient on WebGL errors
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false;
    }
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (event: MediaQueryListEvent) => setReduced(event.matches);
    setReduced(mq.matches);
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
    mq.addListener(onChange);
    return () => mq.removeListener(onChange);
  }, []);

  return reduced;
}

export function useWebGLSupport(): boolean {
  const [supported, setSupported] = useState<boolean>(false);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    try {
      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
      if (gl) {
        setSupported(true);
        const loseCtx = gl.getExtension('WEBGL_lose_context');
        loseCtx?.loseContext();
      } else {
        setSupported(false);
      }
    } catch {
      setSupported(false);
    }
  }, []);

  return supported;
}

export function useTabVisible(): boolean {
  const [visible, setVisible] = useState<boolean>(() =>
    typeof document === 'undefined' ? true : document.visibilityState === 'visible'
  );

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onVisChange = () => setVisible(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', onVisChange);
    return () => document.removeEventListener('visibilitychange', onVisChange);
  }, []);

  return visible;
}

interface LazyCivicSceneProps {
  variant: CommandSceneVariant;
  className?: string;
  fallbackClassName?: string;
}

export function LazyCivicScene({
  variant,
  className = '',
  fallbackClassName,
}: LazyCivicSceneProps) {
  const reducedMotion = usePrefersReducedMotion();
  const webglSupported = useWebGLSupport();
  const isVisible = useTabVisible();
  const [contextLost, setContextLost] = useState(false);

  const fallback = (
    <div
      aria-hidden="true"
      className={
        fallbackClassName ||
        (variant === 'login'
          ? 'pointer-events-none absolute inset-0 bg-gradient-to-br from-command-950 via-slate-900 to-command-800'
          : 'pointer-events-none absolute inset-0 bg-gradient-to-r from-command-950 via-slate-900 to-indigo-950')
      }
    />
  );

  if (reducedMotion || !webglSupported || contextLost) {
    return fallback;
  }

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 select-none overflow-hidden ${className}`}
    >
      <WebGLErrorBoundary fallback={fallback}>
        <Suspense fallback={fallback}>
          <LazyCivicScene3D
            variant={variant}
            isVisible={isVisible}
            onContextLost={() => setContextLost(true)}
          />
        </Suspense>
      </WebGLErrorBoundary>
    </div>
  );
}
