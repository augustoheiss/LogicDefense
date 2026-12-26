/**
 * Sekundo v3 — Disciplined Action Bar & Overflow Menu (`SekundoActionBar.tsx`)
 *
 * Eliminates the legacy "rainbow 18-button toolbar" syndrome:
 * - At most 1 Primary CTA
 * - Up to 2 clean Secondary buttons
 * - All extra/export/advanced actions neatly grouped inside a theme-native Overflow Menu popover
 */

import React, { useState } from 'react';
import { View, Text, Pressable, Modal, ScrollView, StyleSheet, type ViewStyle } from 'react-native';
import { useSekundoTheme } from '../../../theme/ThemeContext';
import { SekundoIcon, type SekundoIconName } from '../SekundoIcons';
import { SekundoButton } from './SekundoPrimitives';

export interface SekundoMenuAction {
  id: string;
  label: string;
  description?: string;
  icon?: SekundoIconName;
  danger?: boolean;
  disabled?: boolean;
  section?: string;
  onPress: () => void;
}

export function SekundoOverflowMenu({
  actions,
  triggerLabel,
  triggerIcon = 'moreHorizontal',
  menuTitle = 'Ações',
}: {
  actions: SekundoMenuAction[];
  triggerLabel?: string;
  triggerIcon?: SekundoIconName;
  menuTitle?: string;
}) {
  const [open, setOpen] = useState(false);
  const { theme } = useSekundoTheme();
  const c = theme.colors;

  if (actions.length === 0) return null;

  return (
    <>
      <SekundoButton
        variant="secondary"
        size="sm"
        icon={triggerIcon}
        label={triggerLabel}
        accessibilityLabel={triggerLabel || menuTitle}
        onPress={() => setOpen(true)}
      />

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={[styles.overlay, { backgroundColor: c.overlay }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setOpen(false)} />
          <View style={[styles.sheet, { backgroundColor: c.surface, borderColor: c.border }]}>
            <View style={[styles.sheetHeader, { borderBottomColor: c.border }]}>
              <Text style={[styles.sheetTitle, { color: c.inkPrimary }]}>{menuTitle}</Text>
              <Pressable
                onPress={() => setOpen(false)}
                accessibilityRole="button"
                accessibilityLabel="Fechar menu"
                style={styles.closeBtn}
              >
                <SekundoIcon name="close" size={16} color={c.inkMuted} />
              </Pressable>
            </View>
            <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={styles.sheetList}>
              {actions.map((act, idx) => {
                const prevSection = idx > 0 ? actions[idx - 1].section : undefined;
                const showSection = act.section && act.section !== prevSection;
                return (
                  <React.Fragment key={act.id}>
                    {showSection ? (
                      <Text
                        style={[
                          styles.sectionHeading,
                          { color: c.inkMuted, borderTopColor: idx > 0 ? c.border : 'transparent' },
                        ]}
                      >
                        {act.section}
                      </Text>
                    ) : null}
                    <Pressable
                      disabled={act.disabled}
                      onPress={() => {
                        setOpen(false);
                        act.onPress();
                      }}
                      style={[
                        styles.menuRow,
                        { opacity: act.disabled ? 0.45 : 1 },
                      ]}
                    >
                      {act.icon ? (
                        <View
                          style={[
                            styles.menuIconWrap,
                            {
                              backgroundColor: act.danger ? c.dangerSoft : c.surfaceMuted,
                            },
                          ]}
                        >
                          <SekundoIcon
                            name={act.icon}
                            size={15}
                            color={act.danger ? c.danger : c.inkPrimary}
                          />
                        </View>
                      ) : null}
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text
                          style={[
                            styles.menuLabel,
                            { color: act.danger ? c.danger : c.inkPrimary },
                          ]}
                        >
                          {act.label}
                        </Text>
                        {act.description ? (
                          <Text style={[styles.menuDesc, { color: c.inkMuted }]} numberOfLines={1}>
                            {act.description}
                          </Text>
                        ) : null}
                      </View>
                    </Pressable>
                  </React.Fragment>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </>
  );
}

export function SekundoActionBar({
  left,
  primary,
  secondary = [],
  overflow = [],
  overflowLabel,
  overflowTitle,
  style,
}: {
  left?: React.ReactNode;
  primary?: { label: string; icon?: SekundoIconName; onPress: () => void; disabled?: boolean };
  secondary?: { label: string; icon?: SekundoIconName; onPress: () => void; disabled?: boolean }[];
  overflow?: SekundoMenuAction[];
  overflowLabel?: string;
  overflowTitle?: string;
  style?: ViewStyle;
}) {
  const { theme } = useSekundoTheme();
  const c = theme.colors;
  return (
    <View
      style={[
        styles.actionBar,
        { backgroundColor: c.surface, borderColor: c.border },
        style,
      ]}
    >
      <View style={styles.leftSlot}>{left}</View>
      <View style={styles.rightSlot}>
        {secondary.slice(0, 2).map((btn) => (
          <SekundoButton
            key={btn.label}
            variant="secondary"
            size="sm"
            label={btn.label}
            icon={btn.icon}
            disabled={btn.disabled}
            onPress={btn.onPress}
          />
        ))}
        {overflow.length > 0 && (
          <SekundoOverflowMenu
            actions={overflow}
            triggerLabel={overflowLabel}
            menuTitle={overflowTitle || 'Mais ações'}
          />
        )}
        {primary && (
          <SekundoButton
            variant="primary"
            size="sm"
            label={primary.label}
            icon={primary.icon}
            disabled={primary.disabled}
            onPress={primary.onPress}
          />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  actionBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 10,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  leftSlot: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    flex: 1,
    minWidth: 180,
  },
  rightSlot: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  overlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  sheet: {
    width: '100%',
    maxWidth: 380,
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden',
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  sheetTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  closeBtn: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetList: {
    padding: 8,
    gap: 2,
  },
  sectionHeading: {
    fontSize: 11,
    fontWeight: '700',
    paddingHorizontal: 10,
    paddingTop: 10,
    paddingBottom: 4,
    borderTopWidth: 1,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderRadius: 8,
    minHeight: 42,
  },
  menuIconWrap: {
    width: 30,
    height: 30,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  menuDesc: {
    fontSize: 11,
    marginTop: 1,
  },
});
