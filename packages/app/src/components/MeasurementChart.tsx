import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Polyline, Text as SvgText } from 'react-native-svg';
import { CHART_DAYS, formatDecimal, type ChartData, type ChartPoint } from '../domain/measurements';
import { useI18n } from '../i18n';
import { colors, spacing, type } from '../theme';

const HEIGHT = 180;
const PAD = { left: 44, right: 12, top: 12, bottom: 24 };

interface Scale {
  x: (day: number) => number;
  y: (value: number) => number;
  low: number;
  high: number;
}

function scaleFor(data: ChartData, width: number): Scale {
  const margin = Math.max(0.5, (data.max - data.min) * 0.15);
  const low = data.min - margin;
  const high = data.max + margin;
  const plotW = width - PAD.left - PAD.right;
  const plotH = HEIGHT - PAD.top - PAD.bottom;
  return {
    x: (day) => PAD.left + (day / (CHART_DAYS - 1)) * plotW,
    y: (value) => PAD.top + ((high - value) / (high - low)) * plotH,
    low,
    high,
  };
}

const pointsOf = (points: readonly ChartPoint[], s: Scale) => points.map((p) => `${s.x(p.day)},${s.y(p.value)}`).join(' ');

function Plot({ data, width }: Readonly<{ data: ChartData; width: number }>) {
  const s = scaleFor(data, width);
  const bottom = HEIGHT - PAD.bottom;
  return (
    <Svg width={width} height={HEIGHT}>
      <Line x1={PAD.left} y1={PAD.top} x2={PAD.left} y2={bottom} stroke={colors.border} strokeWidth={1} />
      <Line x1={PAD.left} y1={bottom} x2={width - PAD.right} y2={bottom} stroke={colors.border} strokeWidth={1} />
      <SvgText x={PAD.left - 6} y={s.y(data.max) + 5} fontSize={13} fill={colors.textMuted} textAnchor="end">
        {formatDecimal(data.max)}
      </SvgText>
      <SvgText x={PAD.left - 6} y={s.y(data.min) + 5} fontSize={13} fill={colors.textMuted} textAnchor="end">
        {formatDecimal(data.min)}
      </SvgText>
      <SvgText x={PAD.left} y={HEIGHT - 6} fontSize={12} fill={colors.textMuted}>
        {data.from.slice(5)}
      </SvgText>
      <SvgText x={width - PAD.right} y={HEIGHT - 6} fontSize={12} fill={colors.textMuted} textAnchor="end">
        {data.to.slice(5)}
      </SvgText>
      <Polyline points={pointsOf(data.values, s)} fill="none" stroke={colors.textMuted} strokeWidth={1.5} />
      {data.values.map((p) => (
        <Circle key={p.day} cx={s.x(p.day)} cy={s.y(p.value)} r={4} fill={colors.surface} stroke={colors.textMuted} strokeWidth={2} />
      ))}
      <Polyline points={pointsOf(data.average, s)} fill="none" stroke={colors.primary} strokeWidth={3.5} strokeLinejoin="round" />
    </Svg>
  );
}

/** Own line chart: daily values and the 7-day moving average over the last 8 weeks. */
export function MeasurementChart({ data, label }: Readonly<{ data: ChartData; label: string }>) {
  const { t } = useI18n();
  const [width, setWidth] = useState(0);
  return (
    <View accessible accessibilityLabel={label} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <Text style={styles.caption}>{t('measurements.chartTitle')}</Text>
      {width > 0 && <Plot data={data} width={width} />}
      <View style={styles.legend}>
        <View style={[styles.swatch, styles.swatchValue]} />
        <Text style={styles.caption}>{t('measurements.legendValue')}</Text>
        <View style={[styles.swatch, styles.swatchAverage]} />
        <Text style={styles.caption}>{t('measurements.legendAverage')}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  caption: { fontSize: type.small, color: colors.textMuted },
  legend: { flexDirection: 'row', alignItems: 'center', gap: spacing.s, flexWrap: 'wrap' },
  swatch: { width: 20, height: 4, borderRadius: 2 },
  swatchValue: { backgroundColor: colors.textMuted },
  swatchAverage: { backgroundColor: colors.primary, height: 6 },
});
