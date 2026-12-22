import React, { useEffect, useRef } from "react";
import Chart, { type ChartConfiguration, type ChartType } from "chart.js/auto";

interface ChartCanvasProps<T extends ChartType = ChartType> {
  config: ChartConfiguration<T>;
  height?: number;
}

export function ChartCanvas<T extends ChartType = ChartType>({
  config,
  height = 260,
}: ChartCanvasProps<T>) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<Chart | null>(null);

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

    const baseConfig = config as unknown as ChartConfiguration;
    const baseOptions = (baseConfig.options ?? {}) as Record<string, unknown>;
    const basePlugins = (baseOptions.plugins ?? {}) as Record<string, unknown>;
    const baseScales = baseOptions.scales as Record<string, unknown> | undefined;

    const mergedConfig: ChartConfiguration = {
      ...baseConfig,
      options: {
        responsive: true,
        maintainAspectRatio: false,
        color: textMuted,
        ...baseOptions,
        plugins: {
          legend: {
            labels: { color: textMuted, boxWidth: 12, padding: 12 },
          },
          ...basePlugins,
        },
        scales: baseScales
          ? Object.fromEntries(
              Object.entries(baseScales).map(([key, scale]) => [
                key,
                {
                  grid: { color: borderCol },
                  ticks: { color: textMuted },
                  ...(scale as object),
                },
              ])
            )
          : undefined,
      } as ChartConfiguration["options"],
    };

    chartRef.current = new Chart(canvas, mergedConfig);

    return () => {
      chartRef.current?.destroy();
      chartRef.current = null;
    };
  }, [config]);

  return (
    <div className="bcs-chart-wrap" style={{ height }}>
      <canvas ref={canvasRef} />
    </div>
  );
}
