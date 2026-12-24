import { useEffect, useRef } from "react";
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
  const scrollRef = useRef<HTMLDivElement | null>(null);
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

    const baseConfig = config as ChartConfiguration;
    const baseOptions = baseConfig.options ?? {};
    const basePlugins = baseOptions.plugins ?? {};
    const baseLegend = basePlugins.legend ?? {};
    const baseTooltip = basePlugins.tooltip ?? {};
    const baseScales = baseOptions.scales;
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
              ...baseLegend.labels,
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
  }, [config, scrollToEnd]);

  if (minWidth && minWidth > 0) {
    return (
      <div ref={scrollRef} className="bcs-chart-scroll">
        <div
          className="bcs-chart-wrap"
          style={{ height, minWidth: `${minWidth}px` }}
        >
          <canvas ref={canvasRef} />
        </div>
      </div>
    );
  }

  return (
    <div className="bcs-chart-wrap" style={{ height }}>
      <canvas ref={canvasRef} />
    </div>
  );
}
