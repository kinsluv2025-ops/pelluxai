import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  XAxis,
  YAxis,
} from "recharts";

import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";

export type ChartSpec = {
  type: "bar" | "line" | "area" | "pie";
  title?: string;
  xKey: string;
  series: Array<{ key: string; label?: string; color?: string }>;
  data: Array<Record<string, string | number>>;
};

const PALETTE = [
  "var(--color-chart-1)",
  "var(--color-chart-2)",
  "var(--color-chart-3)",
  "var(--color-chart-4)",
  "var(--color-chart-5)",
];

/** Validates an assistant-authored chart block; returns null when unusable. */
export function parseChartSpec(raw: string): ChartSpec | null {
  try {
    const parsed = JSON.parse(raw) as Partial<ChartSpec>;
    const type = parsed.type ?? "bar";
    if (!["bar", "line", "area", "pie"].includes(type)) return null;
    if (!Array.isArray(parsed.data) || parsed.data.length === 0) return null;
    if (!Array.isArray(parsed.series) || parsed.series.length === 0) return null;
    if (typeof parsed.xKey !== "string" || !parsed.xKey) return null;
    return {
      type: type as ChartSpec["type"],
      ...(parsed.title ? { title: parsed.title } : {}),
      xKey: parsed.xKey,
      series: parsed.series.slice(0, 6),
      data: parsed.data.slice(0, 200),
    };
  } catch {
    return null;
  }
}

export function ChatChart({ spec }: { spec: ChartSpec }) {
  const config: ChartConfig = {};
  spec.series.forEach((s, i) => {
    const color: string = s.color ?? PALETTE[i % PALETTE.length] ?? "var(--color-chart-1)";
    config[s.key] = { label: s.label ?? s.key, color };
  });

  return (
    <figure className="my-4 rounded-xl border border-border bg-background p-4">
      {spec.title && (
        <figcaption className="mb-3 text-sm font-medium text-foreground">{spec.title}</figcaption>
      )}
      <ChartContainer config={config} className="h-[280px] w-full">
        {spec.type === "bar" ? (
          <BarChart data={spec.data}>
            <CartesianGrid vertical={false} strokeDasharray="3 3" />
            <XAxis
              dataKey={spec.xKey}
              tickLine={false}
              axisLine={false}
              tickMargin={8}
              className="fill-muted-foreground text-xs"
            />
            <YAxis tickLine={false} axisLine={false} width={40} className="fill-muted-foreground text-xs" />
            <ChartTooltip content={<ChartTooltipContent />} />
            <ChartLegend content={<ChartLegendContent />} />
            {spec.series.map((s) => (
              <Bar key={s.key} dataKey={s.key} fill={`var(--color-${s.key})`} radius={4} />
            ))}
          </BarChart>
        ) : spec.type === "line" ? (
          <LineChart data={spec.data}>
            <CartesianGrid vertical={false} strokeDasharray="3 3" />
            <XAxis
              dataKey={spec.xKey}
              tickLine={false}
              axisLine={false}
              tickMargin={8}
              className="fill-muted-foreground text-xs"
            />
            <YAxis tickLine={false} axisLine={false} width={40} className="fill-muted-foreground text-xs" />
            <ChartTooltip content={<ChartTooltipContent />} />
            <ChartLegend content={<ChartLegendContent />} />
            {spec.series.map((s) => (
              <Line
                key={s.key}
                type="monotone"
                dataKey={s.key}
                stroke={`var(--color-${s.key})`}
                strokeWidth={2}
                dot={false}
              />
            ))}
          </LineChart>
        ) : spec.type === "area" ? (
          <AreaChart data={spec.data}>
            <CartesianGrid vertical={false} strokeDasharray="3 3" />
            <XAxis
              dataKey={spec.xKey}
              tickLine={false}
              axisLine={false}
              tickMargin={8}
              className="fill-muted-foreground text-xs"
            />
            <YAxis tickLine={false} axisLine={false} width={40} className="fill-muted-foreground text-xs" />
            <ChartTooltip content={<ChartTooltipContent />} />
            <ChartLegend content={<ChartLegendContent />} />
            {spec.series.map((s) => (
              <Area
                key={s.key}
                type="monotone"
                dataKey={s.key}
                stroke={`var(--color-${s.key})`}
                fill={`var(--color-${s.key})`}
                fillOpacity={0.2}
              />
            ))}
          </AreaChart>
        ) : (
          <PieChart>
            <ChartTooltip content={<ChartTooltipContent />} />
            <Pie
              data={spec.data}
              dataKey={spec.series[0]!.key}
              nameKey={spec.xKey}
              outerRadius={100}
            >
              {spec.data.map((_, i) => (
                <Cell key={i} fill={PALETTE[i % PALETTE.length]} />
              ))}
            </Pie>
            <ChartLegend content={<ChartLegendContent nameKey={spec.xKey} />} />
          </PieChart>
        )}
      </ChartContainer>
    </figure>
  );
}
