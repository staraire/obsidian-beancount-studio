import { useEffect, useRef, useState } from "react";
import Chart, { type ChartConfiguration, type ChartType } from "chart.js/auto";

interface ChartCanvasProps<T extends ChartType = ChartType> {
  config: ChartConfiguration<T>;
  height?: number;
  minWidth?: number;
  scrollToEnd?: boolean;
}

export function ChartCanvas<T extends ChartType = ChartType>({
  config,
  height = 260,
  minWidth,
  scrollToEnd = false,
}: ChartCanvasProps<T>) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<Chart | null>(null);
  const [isNarrow, setIsNarrow] = useState<boolean>(
    () => typeof window !== "undefined" && window.innerWidth < 480
  );

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;

    let rafId = 0;
    let timerId = 0;

    const syncSize = () => {
      const w = wrap.clientWidth || (typeof window !== "undefined" ? window.innerWidth : 1024);
      setIsNarrow((prev) => (prev === (w < 480) ? prev : w < 480));
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        chartRef.current?.resize();
      });
    };

    const handleOrientation = () => {
      syncSize();
      if (timerId) window.clearTimeout(timerId);
      timerId = window.setTimeout(syncSize, 180);
    };

    syncSize();
    const ro =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(syncSize) : null;
    ro?.observe(wrap);
    window.addEventListener("resize", syncSize);
    window.addEventListener("orientationchange", handleOrientation);

    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", syncSize);
      window.removeEventListener("orientationchange", handleOrientation);
      if (rafId) window.cancelAnimationFrame(rafId);
      if (timerId) window.clearTimeout(timerId);
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    if (chartRef.current) {
      chartRef.current.destroy();
      chartRef.current = null;
    }

    const styles = getComputedStyle(canvas);
    const textMuted = styles.getPropertyValue("--text-muted").trim() || "#64748b";
    const borderCol =
      styles.getPropertyValue("--background-modifier-border").trim() || "#e2e8f0";

    const baseConfig = config as ChartConfiguration;
    const baseOptions = baseConfig.options ?? {};
    const basePlugins = baseOptions.plugins ?? {};
    const baseLegend = basePlugins.legend ?? {};
    const baseTooltip = basePlugins.tooltip ?? {};
    const baseScales = baseOptions.scales;
    const isDoughnut = baseConfig.type === "doughnut" || baseConfig.type === "pie";
    const stackLegendBottom =
      isDoughnut &&
      isNarrow &&
      (!baseLegend.position || baseLegend.position === "right");

    const mergedConfig: ChartConfiguration = {
      ...baseConfig,
      options: {
        responsive: true,
        maintainAspectRatio: false,
        color: textMuted,
        ...(isDoughnut
          ? {}
          : {
              interaction: {
                mode: "index",
                intersect: false,
              },
            }),
        ...baseOptions,
        plugins: {
          ...basePlugins,
          legend: {
            ...baseLegend,
            ...(stackLegendBottom ? { position: "bottom" } : {}),
            labels: {
              color: textMuted,
              usePointStyle: true,
              pointStyle: "circle",
              boxWidth: 8,
              boxHeight: 8,
              padding: stackLegendBottom ? 8 : 14,
              font: { size: stackLegendBottom ? 11 : 12 },
              ...baseLegend.labels,
              ...(stackLegendBottom
                ? {
                    padding: 8,
                    boxWidth: 8,
                    boxHeight: 8,
                    font: { size: 11 },
                  }
                : {}),
            },
          },
          tooltip: {
            padding: 10,
            cornerRadius: 8,
            boxPadding: 4,
            usePointStyle: true,
            ...baseTooltip,
          },
        },
        scales: baseScales
          ? Object.fromEntries(
              Object.entries(baseScales).map(([key, scale]) => {
                const s = scale ?? {};
                return [
                  key,
                  {
                    ...s,
                    border: {
                      display: false,
                      ...("border" in s ? s.border : undefined),
                    },
                    grid:
                      key === "x"
                        ? { display: false, ...s.grid }
                        : {
                            color: borderCol,
                            drawTicks: false,
                            ...s.grid,
                          },
                    ticks: {
                      color: textMuted,
                      padding: 6,
                      ...s.ticks,
                    },
                  },
                ];
              })
            )
          : undefined,
      },
    };

    chartRef.current = new Chart(canvas, mergedConfig);
    if (scrollToEnd && scrollRef.current) {
      scrollRef.current.scrollLeft = scrollRef.current.scrollWidth;
    }

    return () => {
      chartRef.current?.destroy();
      chartRef.current = null;
    };
  }, [config, scrollToEnd, isNarrow]);

  const isDoughnutType = config.type === "doughnut" || config.type === "pie";
  const effectiveHeight =
    isDoughnutType && isNarrow ? Math.max(height, 320) : height;

  if (minWidth && minWidth > 0) {
    return (
      <div ref={scrollRef} className="bcs-chart-scroll">
        <div
          ref={wrapRef}
          className="bcs-chart-wrap"
          style={{ height: effectiveHeight, minWidth: `${minWidth}px` }}
        >
          <canvas ref={canvasRef} />
        </div>
      </div>
    );
  }

  return (
    <div ref={wrapRef} className="bcs-chart-wrap" style={{ height: effectiveHeight }}>
      <canvas ref={canvasRef} />
    </div>
  );
}
