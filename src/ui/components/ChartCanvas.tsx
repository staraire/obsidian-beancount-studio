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
    const baseLegend = (basePlugins.legend ?? {}) as Record<string, unknown>;
    const baseTooltip = (basePlugins.tooltip ?? {}) as Record<string, unknown>;
    const baseScales = baseOptions.scales as Record<string, unknown> | undefined;
    const isDoughnut = baseConfig.type === "doughnut" || baseConfig.type === "pie";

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
            labels: {
              color: textMuted,
              usePointStyle: true,
              pointStyle: "circle",
              boxWidth: 8,
              boxHeight: 8,
              padding: 14,
              font: { size: 12 },
              ...((baseLegend.labels as object) ?? {}),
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
                const s = (scale ?? {}) as Record<string, unknown>;
                return [
                  key,
                  {
                    ...s,
                    border: {
                      display: false,
                      ...((s.border as object) ?? {}),
                    },
                    grid:
                      key === "x"
                        ? { display: false, ...((s.grid as object) ?? {}) }
                        : {
                            color: borderCol,
                            drawTicks: false,
                            ...((s.grid as object) ?? {}),
                          },
                    ticks: {
                      color: textMuted,
                      padding: 6,
                      ...((s.ticks as object) ?? {}),
                    },
                  },
                ];
              })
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
