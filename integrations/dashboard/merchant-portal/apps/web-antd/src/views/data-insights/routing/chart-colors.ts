const routingRuleOrderSharePalette = [
  '#2e90fa',
  '#16a34a',
  '#ff8a3d',
  '#7a5af8',
  '#12b76a',
  '#f04438',
  '#0ea5e9',
  '#d946ef',
  '#eab308',
  '#0f766e',
  '#6366f1',
  '#f97316',
  '#e11d48',
  '#84cc16',
  '#9333ea',
  '#14b8a6',
] as const;

export function getRoutingRuleOrderShareColors(count: number): string[] {
  const colorCount = Math.max(0, count);
  const colors: string[] = [...routingRuleOrderSharePalette];

  for (let index = colors.length; index < colorCount; index++) {
    const hue = Math.round((index * 137.508) % 360);
    colors.push(`hsl(${hue}, 70%, 48%)`);
  }

  return colors.slice(0, colorCount);
}
