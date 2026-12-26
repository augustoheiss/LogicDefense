/**
 * Component: TerritoryAccordionHeader
 *
 * Clean, Linear/Drive-grade collapsible section header for territory checklists.
 * Replaces the old 8-colored-button clutter with:
 * - Crisp SVG chevron + Territory code badge + name + tabular-nums progress
 * - Clean inline Mapa toggle + primary Campo/Concluir action
 * - Consolidated `<SekundoOverflowMenu>` for secondary actions (Edit, Add Address, Transfer, Share, Google Maps, Batch)
 */

import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSekundoTheme } from '../../theme/ThemeContext';
import { SekundoIcon } from '../ui/SekundoIcons';
import {
  SekundoBadge,
  SekundoButton,
  SekundoOverflowMenu,
  type SekundoMenuAction,
} from '../ui/kit';

interface Props {
  territory: string;
  territoryName?: string;
  groupCount: number;
  worked: number;
  total: number;
  expanded: boolean;
  daysSinceCompleted?: number | null;
  mapOpen?: boolean;
  onToggle: () => void;
  onBatchToggle?: () => void;
  onOpenPublisher?: () => void;
  onToggleMap?: () => void;
  onOpenGoogleMaps?: () => void;
  onEditTerritory?: () => void;
  onAddAddress?: () => void;
  onTransferTerritory?: () => void;
  onShareTerritory?: () => void;
}

export function TerritoryAccordionHeader({
  territory,
  territoryName,
  groupCount,
  worked,
  total,
  expanded,
  daysSinceCompleted,
  mapOpen,
  onToggle,
  onBatchToggle,
  onOpenPublisher,
  onToggleMap,
  onOpenGoogleMaps,
  onEditTerritory,
  onAddAddress,
  onTransferTerritory,
  onShareTerritory,
}: Props) {
  const { theme } = useSekundoTheme();
  const c = theme.colors;
  const percent = total > 0 ? Math.round((worked / total) * 100) : 0;
  const done = total > 0 && worked === total;

  const menuActions: SekundoMenuAction[] = [];
  if (onEditTerritory) {
    menuActions.push({
      id: 'edit',
      label: 'Editar Nome / Número',
      icon: 'edit',
      section: 'Gestão do território',
      onPress: onEditTerritory,
    });
  }
  if (onAddAddress) {
    menuActions.push({
      id: 'add-address',
      label: 'Adicionar Endereço',
      icon: 'plus',
      section: 'Gestão do território',
      onPress: onAddAddress,
    });
  }
  if (onTransferTerritory) {
    menuActions.push({
      id: 'transfer',
      label: 'Transferir Endereços',
      icon: 'swap',
      section: 'Gestão do território',
      onPress: onTransferTerritory,
    });
  }
  if (onShareTerritory) {
    menuActions.push({
      id: 'share',
      label: 'Compartilhar Localizações',
      icon: 'share',
      section: 'Campo & Navegação',
      onPress: onShareTerritory,
    });
  }
  if (onOpenGoogleMaps) {
    menuActions.push({
      id: 'gmaps',
      label: 'Abrir no Google Maps',
      icon: 'compass',
      section: 'Campo & Navegação',
      onPress: onOpenGoogleMaps,
    });
  }
  if (onBatchToggle) {
    menuActions.push({
      id: 'batch',
      label: done ? 'Reabrir Território (Marcar Pendente)' : 'Concluir Território Inteiro',
      icon: done ? 'undo' : 'check',
      section: 'Status',
      onPress: onBatchToggle,
    });
  }

  return (
    <View
      style={[
        styles.header,
        {
          backgroundColor: expanded ? c.surfaceHover : c.surface,
          borderColor: expanded ? c.accent : c.border,
        },
      ]}
    >
      <Pressable
        testID={`checklist-accordion-${territory}`}
        onPress={onToggle}
        style={styles.mainClickArea}
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityLabel={`Território ${territory}${territoryName ? ` ${territoryName}` : ''}, ${worked} de ${total} concluídas`}
      >
        <View
          style={[
            styles.chevronWrap,
            { backgroundColor: expanded ? c.accentSoft : c.surfaceMuted },
          ]}
        >
          <SekundoIcon
            name={expanded ? 'chevronDown' : 'chevronRight'}
            size={15}
            color={expanded ? c.accent : c.inkSecondary}
          />
        </View>

        <View style={styles.body}>
          <View style={styles.topRow}>
            <SekundoBadge label={`T${territory}`} tone={done ? 'emerald' : 'accent'} />
            <Text style={[styles.title, { color: c.inkPrimary }]} numberOfLines={1}>
              {territoryName ? territoryName : `Território ${territory}`}
            </Text>
            <Text
              style={[
                styles.meta,
                { color: c.inkSecondary },
                Platform.OS === 'web' ? ({ fontVariantNumeric: 'tabular-nums' } as any) : null,
              ]}
            >
              {groupCount} {groupCount === 1 ? 'quadra' : 'quadras'} · {worked}/{total} ({percent}%)
            </Text>
            {done ? (
              <SekundoBadge
                label={
                  typeof daysSinceCompleted === 'number'
                    ? daysSinceCompleted === 0
                      ? 'Completo hoje'
                      : `Completo há ${daysSinceCompleted}d`
                    : 'Completo'
                }
                tone="emerald"
                icon="check"
              />
            ) : null}
          </View>
          <View style={[styles.track, { backgroundColor: c.surfaceMuted }]}>
            <View
              style={[
                styles.fill,
                {
                  width: `${percent}%`,
                  backgroundColor: done ? c.emerald : c.accent,
                },
              ]}
            />
          </View>
        </View>
      </Pressable>

      <View style={styles.actions}>
        {onToggleMap ? (
          <SekundoButton
            testID={`checklist-territory-map-btn-${territory}`}
            size="sm"
            variant={mapOpen ? 'primary' : 'secondary'}
            icon="map"
            label={mapOpen ? 'Ocultar Mapa' : 'Mapa'}
            onPress={onToggleMap}
            accessibilityLabel={`Ver mapa do território ${territory}`}
          />
        ) : null}
        {onOpenPublisher ? (
          <SekundoButton
            testID={`checklist-territory-campo-btn-${territory}`}
            size="sm"
            variant="secondary"
            icon="compass"
            label="Campo"
            onPress={onOpenPublisher}
            accessibilityLabel={`Modo Operador de Campo para ${territory}`}
          />
        ) : null}
        {menuActions.length > 0 ? (
          <SekundoOverflowMenu
            triggerIcon="moreHorizontal"
            menuTitle={`Território ${territory}`}
            actions={menuActions}
          />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    minHeight: 60,
    borderRadius: 12,
    borderWidth: 1,
  },
  mainClickArea: {
    flex: 1,
    minWidth: 200,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  chevronWrap: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    flex: 1,
    gap: 7,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  title: {
    fontSize: 14,
    fontWeight: '700',
    flexShrink: 1,
  },
  meta: {
    fontSize: 12,
    fontWeight: '500',
  },
  track: {
    height: 4,
    borderRadius: 999,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: 999,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
});
