/**
 * React hook for WebGL filter rendering.
 * Manages WebGL context and applies filters to images.
 */
import { useRef, useCallback, useEffect } from 'react';
import {
  initWebGLFilter,
  applyFilterWithWebGL,
  type WebGLFilterContext,
} from '@/lib/webgl-filter';
import type { FilterParams } from '@/lib/filters';

interface UseWebGLFilterOptions {
  width: number;
  height: number;
}

interface UseWebGLFilterResult {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  applyFilter: (
    image: HTMLImageElement | HTMLCanvasElement,
    params: FilterParams,
    faceBounds?: { x: number; y: number; width: number; height: number }
  ) => void;
  isSupported: boolean;
}

export function useWebGLFilter({ width, height }: UseWebGLFilterOptions): UseWebGLFilterResult {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const contextRef = useRef<WebGLFilterContext | null>(null);
  const isSupportedRef = useRef<boolean>(false);

  // Initialize WebGL context
  useEffect(() => {
    if (!canvasRef.current) return;

    const canvas = canvasRef.current;
    canvas.width = width;
    canvas.height = height;

    const ctx = initWebGLFilter(canvas);
    if (ctx) {
      contextRef.current = ctx;
      isSupportedRef.current = true;
    } else {
      console.warn('WebGL2 not supported, falling back to CSS filters');
      isSupportedRef.current = false;
    }

    return () => {
      contextRef.current = null;
    };
  }, [width, height]);

  const applyFilter = useCallback(
    (
      image: HTMLImageElement | HTMLCanvasElement,
      params: FilterParams,
      faceBounds?: { x: number; y: number; width: number; height: number }
    ) => {
      if (!contextRef.current) {
        console.warn('WebGL context not initialized');
        return;
      }

      applyFilterWithWebGL(contextRef.current, image, params, faceBounds);
    },
    []
  );

  return {
    canvasRef,
    applyFilter,
    isSupported: isSupportedRef.current,
  };
}