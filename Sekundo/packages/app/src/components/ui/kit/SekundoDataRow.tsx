/**
 * Sekundo v3 — Scannable Operational Row (`SekundoDataRow.tsx`)
 *
 * Replaces cluttered 7-button rows with a clean Linear/Drive-grade list row:
 * Leading badge/icon + non-truncated title + concise metadata + status badge +
 * 1 primary inline action + `⋯` overflow menu.
 */

import React from 'react';
import { View, Text, Pressable, StyleSheet, type ViewStyle } from 'react-native';
import { useSekundoTheme } from '../../../theme/ThemeContext';
import type { SekundoTone } from '../../../theme/tokens';
import { SekundoIcon, type SekundoIconName } from '../SekundoIcons';
import { SekundoBadge, SekundoButton } from './SekundoPrimitives';
import { SekundoOverflowMenu, type SekundoMenuAction } from './SekundoActionBar';

export interface SekundoDataRowProps {
  code?: string;
  icon?: SekundoIconName;
  title: string;
  subtitle?: string;
  status?: { label: string; tone: SekundoTone; icon?: SekundoIconName };
  selected?: boolean;
  onPress?: () => void;
  primaryAction?: {
    label: string;
    icon?: SekundoIconName;
    variant?: 'primary' | 'secondary' | 'success';
    onPress: () => void;
  };
  overflowActions?: SekundoMenuAction[];
  style?: ViewStyle;
}

export function SekundoDataRow({
  code,
  icon,
  title,
  subtitle,
  status,
  selected = false,
  onPress,
  primaryAction,
  overflowActions = [],
  style,
}: SekundoDataRowProps) {
  const { theme } = useSekundoTheme();
  const c = theme.colors;

  const content = (
    <View
      style={[
        styles.row,
        {
          backgroundColor: selected ? c.rowSelected : c.surface,
          borderColor: selected ? c.accent : c.border,
        },
        style,
      ]}
    >
      <View style={styles.mainLeft}>
        {code ? (
          <View style={[styles.codePill, { backgroundColor: c.surfaceMuted, borderColor: c.border }]}>
            <Text style={[styles.codeText, { color: c.inkSecondary }]}>{code}</Text>
          </View>
        ) : icon ? (
          <View style={[styles.iconBox, { backgroundColor: c.surfaceMuted }]}>
            <SekundoIcon name={icon} size={15} color={c.inkSecondary} />
          </View>
        ) : null}

        <View style={{ flex: 1, minWidth: 160 }}>
          <Text style={[styles.title, { color: c.inkPrimary }]}>{title}</Text>
          {subtitle ? (
            <Text style={[styles.subtitle, { color: c.inkMuted }]}>{subtitle}</Text>
          ) : null}
        </View>
      </View>

      <View style={styles.rightCluster}>
        {status ? <SekundoBadge label={status.label} tone={status.tone} icon={status.icon} /> : null}
        {primaryAction ? (
          <SekundoButton
            size="sm"
            variant={primaryAction.variant || 'secondary'}
            label={primaryAction.label}
            icon={primaryAction.icon}
            onPress={primaryAction.onPress}
          />
        ) : null}
        {overflowActions.length > 0 ? (
          <SekundoOverflowMenu actions={overflowActions} menuTitle={title} />
        ) : null}
      </View>
    </View>
  );

  if (onPress) {
    return (
      <Pressable onPress={onPress} accessibilityRole="button">
        {content}
      </Pressable>
    );
  }
  return content;
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 12,
    borderWidth: 1,
    borderRadius: 11,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  mainLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    minWidth: 200,
  },
  codePill: {
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 3,
    minWidth: 32,
    alignItems: 'center',
  },
  codeText: {
    fontSize: 11,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  iconBox: {
    width: 30,
    height: 30,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 14,
    fontWeight: '700',
    lineHeight: 20,
  },
  subtitle: {
    fontSize: 12,
    lineHeight: 17,
    marginTop: 2,
  },
  rightCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
});
