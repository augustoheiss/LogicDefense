/**
 * Sekundo v3 — Canonical UI Primitives (`SekundoPrimitives.tsx`)
 *
 * Restrained, high-contrast, 3-theme-native operational components:
 * - `SekundoButton`         (primary | secondary | ghost | danger | success)
 * - `SekundoBadge`          (neutral | accent | emerald | amber | violet | danger)
 * - `SekundoSegmentedTabs`  (Linear/Office tab bar with SVG icons + badge counts)
 * - `SekundoStatStrip`      (Compact tabular-nums KPI bar)
 * - `SekundoEmptyState`     (Actionable empty state — never a blank dark screen)
 * - `SekundoField`          (Labeled input with inline hint/error)
 * - `SekundoCard`           (Single-elevation 1px bordered container)
 * - `SekundoSectionHeader`  (Clean heading + right slot, zero banned eyebrows)
 * - `SekundoInspectorDrawer`(Desktop side panel / Mobile modal sheet)
 */

import React from 'react';
import {
  View,
  Text,
  Pressable,
  TextInput,
  Modal,
  ScrollView,
  StyleSheet,
  Platform,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { useSekundoTheme } from '../../../theme/ThemeContext';
import { getToneColors, type SekundoTone } from '../../../theme/tokens';
import { SekundoIcon, type SekundoIconName } from '../SekundoIcons';

export interface SekundoButtonProps {
  label?: string;
  icon?: SekundoIconName;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'success';
  size?: 'sm' | 'md';
  disabled?: boolean;
  onPress: () => void;
  accessibilityLabel?: string;
  testID?: string;
  style?: ViewStyle;
}

export function SekundoButton({
  label,
  icon,
  variant = 'secondary',
  size = 'md',
  disabled = false,
  onPress,
  accessibilityLabel,
  testID,
  style,
}: SekundoButtonProps) {
  const { theme } = useSekundoTheme();
  const c = theme.colors;

  const palette =
    variant === 'primary'
      ? { bg: c.accent, border: c.accent, fg: c.accentInk }
      : variant === 'danger'
      ? { bg: c.dangerSoft, border: c.danger, fg: c.danger }
      : variant === 'success'
      ? { bg: c.emeraldSoft, border: c.emerald, fg: c.emerald }
      : variant === 'ghost'
      ? { bg: 'transparent', border: 'transparent', fg: c.inkSecondary }
      : { bg: c.surface, border: c.border, fg: c.inkPrimary };

  const height = size === 'sm' ? 32 : 38;
  const px = label ? (size === 'sm' ? 10 : 14) : 0;

  return (
    <Pressable
      testID={testID}
      disabled={disabled}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || label}
      {...(Platform.OS === 'web' && (accessibilityLabel || label)
        ? ({ title: accessibilityLabel || label } as any)
        : {})}
      style={[
        styles.button,
        {
          minHeight: height,
          minWidth: label ? undefined : height,
          paddingHorizontal: px,
          backgroundColor: palette.bg,
          borderColor: palette.border,
          opacity: disabled ? 0.5 : 1,
        },
        style,
      ]}
    >
      {icon ? <SekundoIcon name={icon} size={size === 'sm' ? 14 : 15} color={palette.fg} /> : null}
      {label ? (
        <Text
          style={[
            styles.buttonText,
            { color: palette.fg, fontSize: size === 'sm' ? 12 : 13 },
          ]}
          numberOfLines={1}
        >
          {label}
        </Text>
      ) : null}
    </Pressable>
  );
}

export interface SekundoBadgeProps {
  label: string;
  tone?: SekundoTone;
  icon?: SekundoIconName;
  style?: ViewStyle;
}

export function SekundoBadge({ label, tone = 'neutral', icon, style }: SekundoBadgeProps) {
  const { theme } = useSekundoTheme();
  const t = getToneColors(theme, tone);
  return (
    <View
      style={[
        styles.badge,
        { backgroundColor: t.bg, borderColor: tone === 'neutral' ? theme.colors.border : t.border },
        style,
      ]}
    >
      {icon ? <SekundoIcon name={icon} size={12} color={t.fg} /> : null}
      <Text style={[styles.badgeText, { color: t.fg }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

export interface SekundoTabOption<T extends string = string> {
  id: T;
  label: string;
  icon?: SekundoIconName;
  count?: number;
}

export function SekundoSegmentedTabs<T extends string = string>({
  options,
  value,
  onChange,
  style,
}: {
  options: SekundoTabOption<T>[];
  value: T;
  onChange: (next: T) => void;
  style?: ViewStyle;
}) {
  const { theme } = useSekundoTheme();
  const c = theme.colors;
  return (
    <View
      style={[styles.tabsWrap, { backgroundColor: c.surfaceMuted, borderColor: c.border }, style]}
    >
      {options.map((opt) => {
        const active = opt.id === value;
        return (
          <Pressable
            key={opt.id}
            onPress={() => onChange(opt.id)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            style={[
              styles.tabItem,
              active && { backgroundColor: c.surface, borderColor: c.border },
            ]}
          >
            {opt.icon ? (
              <SekundoIcon name={opt.icon} size={14} color={active ? c.accent : c.inkMuted} />
            ) : null}
            <Text
              style={[
                styles.tabLabel,
                { color: active ? c.inkPrimary : c.inkSecondary },
                active && { fontWeight: '700' },
              ]}
              numberOfLines={1}
            >
              {opt.label}
            </Text>
            {opt.count !== undefined ? (
              <View
                style={[
                  styles.tabCount,
                  { backgroundColor: active ? c.accentSoft : c.surface, borderColor: c.border },
                ]}
              >
                <Text style={[styles.tabCountText, { color: active ? c.accent : c.inkMuted }]}>
                  {opt.count}
                </Text>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

export interface SekundoStatItem {
  label: string;
  value: string | number;
  tone?: SekundoTone;
  icon?: SekundoIconName;
}

export function SekundoStatStrip({ items, style }: { items: SekundoStatItem[]; style?: ViewStyle }) {
  const { theme } = useSekundoTheme();
  const c = theme.colors;
  return (
    <View style={[styles.statStrip, { backgroundColor: c.surface, borderColor: c.border }, style]}>
      {items.map((item, idx) => {
        const t = getToneColors(theme, item.tone || 'neutral');
        return (
          <View
            key={`${item.label}-${idx}`}
            style={[
              styles.statCell,
              idx > 0 && { borderLeftWidth: 1, borderLeftColor: c.border },
            ]}
          >
            <View style={styles.statTopRow}>
              {item.icon ? <SekundoIcon name={item.icon} size={13} color={t.fg} /> : null}
              <Text style={[styles.statLabel, { color: c.inkMuted }]} numberOfLines={1}>
                {item.label}
              </Text>
            </View>
            <Text
              style={[
                styles.statValue,
                { color: item.tone && item.tone !== 'neutral' ? t.fg : c.inkPrimary },
              ]}
              numberOfLines={1}
            >
              {String(item.value)}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

export interface SekundoEmptyStateProps {
  icon: SekundoIconName;
  title: string;
  description: string;
  primaryAction?: { label: string; icon?: SekundoIconName; onPress: () => void };
  secondaryAction?: { label: string; icon?: SekundoIconName; onPress: () => void };
  style?: ViewStyle;
}

export function SekundoEmptyState({
  icon,
  title,
  description,
  primaryAction,
  secondaryAction,
  style,
}: SekundoEmptyStateProps) {
  const { theme } = useSekundoTheme();
  const c = theme.colors;
  return (
    <View style={[styles.emptyCard, { backgroundColor: c.surface, borderColor: c.border }, style]}>
      <View style={[styles.emptyIconCircle, { backgroundColor: c.accentSoft }]}>
        <SekundoIcon name={icon} size={24} color={c.accent} />
      </View>
      <Text style={[styles.emptyTitle, { color: c.inkPrimary }]}>{title}</Text>
      <Text style={[styles.emptyDesc, { color: c.inkSecondary }]}>{description}</Text>
      {(primaryAction || secondaryAction) && (
        <View style={styles.emptyActions}>
          {primaryAction && (
            <SekundoButton
              variant="primary"
              label={primaryAction.label}
              icon={primaryAction.icon}
              onPress={primaryAction.onPress}
            />
          )}
          {secondaryAction && (
            <SekundoButton
              variant="secondary"
              label={secondaryAction.label}
              icon={secondaryAction.icon}
              onPress={secondaryAction.onPress}
            />
          )}
        </View>
      )}
    </View>
  );
}

export interface SekundoFieldProps extends TextInputProps {
  label: string;
  hint?: string;
  error?: string | null;
  containerStyle?: ViewStyle;
}

export function SekundoField({
  label,
  hint,
  error,
  containerStyle,
  style,
  ...inputProps
}: SekundoFieldProps) {
  const { theme } = useSekundoTheme();
  const c = theme.colors;
  return (
    <View style={[styles.fieldWrap, containerStyle]}>
      <Text style={[styles.fieldLabel, { color: c.inkPrimary }]}>{label}</Text>
      <TextInput
        placeholderTextColor={c.inkMuted}
        {...inputProps}
        style={[
          styles.fieldInput,
          {
            backgroundColor: c.inputBg,
            borderColor: error ? c.danger : c.inputBorder,
            color: c.inkPrimary,
          },
          style,
        ]}
      />
      {error ? (
        <Text style={[styles.fieldError, { color: c.danger }]}>{error}</Text>
      ) : hint ? (
        <Text style={[styles.fieldHint, { color: c.inkMuted }]}>{hint}</Text>
      ) : null}
    </View>
  );
}

export function SekundoCard({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: ViewStyle;
}) {
  const { theme } = useSekundoTheme();
  const c = theme.colors;
  return (
    <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }, style]}>
      {children}
    </View>
  );
}

export function SekundoSectionHeader({
  title,
  meta,
  right,
  style,
}: {
  title: string;
  meta?: string;
  right?: React.ReactNode;
  style?: ViewStyle;
}) {
  const { theme } = useSekundoTheme();
  const c = theme.colors;
  return (
    <View style={[styles.secHeader, style]}>
      <View style={{ flex: 1, minWidth: 160 }}>
        <Text style={[styles.secTitle, { color: c.inkPrimary }]}>{title}</Text>
        {meta ? <Text style={[styles.secMeta, { color: c.inkMuted }]}>{meta}</Text> : null}
      </View>
      {right ? <View style={styles.secRight}>{right}</View> : null}
    </View>
  );
}

export function SekundoInspectorDrawer({
  visible,
  title,
  subtitle,
  onClose,
  children,
}: {
  visible: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const { theme } = useSekundoTheme();
  const c = theme.colors;
  if (!visible) return null;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={[styles.drawerOverlay, { backgroundColor: c.overlay }]}>
        <Pressable style={styles.drawerBackdrop} onPress={onClose} />
        <View
          style={[
            styles.drawerPanel,
            { backgroundColor: c.surface, borderLeftColor: c.border },
          ]}
        >
          <View style={[styles.drawerHeader, { borderBottomColor: c.border }]}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[styles.drawerTitle, { color: c.inkPrimary }]} numberOfLines={1}>
                {title}
              </Text>
              {subtitle ? (
                <Text style={[styles.drawerSubtitle, { color: c.inkMuted }]} numberOfLines={1}>
                  {subtitle}
                </Text>
              ) : null}
            </View>
            <SekundoButton
              variant="ghost"
              size="sm"
              icon="close"
              label="Fechar"
              accessibilityLabel="Fechar painel"
              onPress={onClose}
            />
          </View>
          <ScrollView contentContainerStyle={styles.drawerBody}>{children}</ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  buttonText: {
    fontWeight: '700',
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
    alignSelf: 'flex-start',
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  tabsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 10,
    padding: 3,
    gap: 3,
  },
  tabItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: 'transparent',
    minHeight: 34,
  },
  tabLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  tabCount: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  tabCountText: {
    fontSize: 10,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  statStrip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    borderWidth: 1,
    borderRadius: 12,
    overflow: 'hidden',
  },
  statCell: {
    flex: 1,
    minWidth: 130,
    paddingHorizontal: 14,
    paddingVertical: 11,
    gap: 4,
  },
  statTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  statLabel: {
    fontSize: 11,
    fontWeight: '600',
  },
  statValue: {
    fontSize: 18,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.3,
  },
  emptyCard: {
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 36,
    paddingHorizontal: 24,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    maxWidth: 520,
    width: '100%',
    alignSelf: 'center',
  },
  emptyIconCircle: {
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '800',
    textAlign: 'center',
  },
  emptyDesc: {
    fontSize: 13,
    lineHeight: 20,
    textAlign: 'center',
    maxWidth: 420,
  },
  emptyActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 8,
    justifyContent: 'center',
  },
  fieldWrap: {
    gap: 6,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
  },
  fieldInput: {
    minHeight: 40,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 13,
  },
  fieldHint: {
    fontSize: 11,
    lineHeight: 16,
  },
  fieldError: {
    fontSize: 11,
    fontWeight: '600',
  },
  card: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 16,
  },
  secHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    flexWrap: 'wrap',
  },
  secTitle: {
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  secMeta: {
    fontSize: 12,
    marginTop: 2,
  },
  secRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  drawerOverlay: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  drawerBackdrop: {
    flex: 1,
  },
  drawerPanel: {
    width: '100%',
    maxWidth: 420,
    borderLeftWidth: 1,
    height: '100%',
  },
  drawerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  drawerTitle: {
    fontSize: 15,
    fontWeight: '800',
  },
  drawerSubtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  drawerBody: {
    padding: 16,
    gap: 14,
  },
});
