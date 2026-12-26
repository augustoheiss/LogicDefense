/**
 * TerritoryPreflightDrawer — Sekundo v3.2 GIS & Operational Data-Quality Preflight Inspector (M8)
 *
 * Displays all 6 deterministic diagnostics (missing GPS, coordinate outliers, duplicate coords,
 * missing street lines, overdue open cycles >60d/>90d + operator concentration, hidden/quarantined)
 * plus Dispatch Hub grouping (`dispatch_hub` / `route_order`), fully theme-aware (Claro/Escuro/Campo).
 */

import React, { useMemo } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import {
  runTerritoryQualityPreflight,
  type FlatSkeletonEntry,
} from '@sekundo/core';
import { useSekundoTheme } from '../../theme/ThemeContext';
import { SekundoInspectorDrawer, SekundoBadge, SekundoButton } from '../ui/kit';

export interface TerritoryPreflightDrawerProps {
  visible: boolean;
  onClose: () => void;
  nodes: FlatSkeletonEntry[];
  onSelectTerritory?: (territoryNumber: string) => void;
  onFocusOutlier?: (lat: number, lng: number, territoryNumber: string) => void;
}

export function TerritoryPreflightDrawer({
  visible,
  onClose,
  nodes,
  onSelectTerritory,
  onFocusOutlier,
}: TerritoryPreflightDrawerProps) {
  const { theme } = useSekundoTheme();
  const c = theme.colors;

  const report = useMemo(() => runTerritoryQualityPreflight(nodes), [nodes]);

  if (!visible) return null;

  return (
    <SekundoInspectorDrawer
      visible={visible}
      title="Auditoria GIS & Preflight"
      subtitle={`${report.totalTerritories} setores · ${report.totalAddresses} registros · ${report.totalIssues} alerta(s)`}
      onClose={onClose}
    >
      <View style={styles.body}>
        {/* Summary KPI Chips */}
        <View style={styles.badgeWrap}>
          <SekundoBadge
            label={`Sem GPS: ${report.missingGps.length}`}
            tone={report.missingGps.length > 0 ? 'amber' : 'emerald'}
          />
          <SekundoBadge
            label={`Outliers: ${report.coordinateOutliers.length}`}
            tone={report.coordinateOutliers.length > 0 ? 'danger' : 'emerald'}
          />
          <SekundoBadge
            label={`Duplicatas: ${report.duplicateCoordinates.length}`}
            tone={report.duplicateCoordinates.length > 0 ? 'amber' : 'emerald'}
          />
          <SekundoBadge
            label={`Sem rua: ${report.missingStreetLine.length}`}
            tone={report.missingStreetLine.length > 0 ? 'amber' : 'emerald'}
          />
          <SekundoBadge
            label={`Atraso >60d: ${report.overdueOpenTerritories.length}`}
            tone={report.overdueOpenTerritories.length > 0 ? 'danger' : 'emerald'}
          />
          <SekundoBadge
            label={`Ocultos: ${report.hiddenOnMapCount}`}
            tone="neutral"
          />
        </View>

        {/* Coordinate Outliers */}
        {report.coordinateOutliers.length > 0 && (
          <View style={[styles.card, { backgroundColor: c.surfaceMuted, borderColor: c.danger }]}>
            <Text style={[styles.cardTitle, { color: c.danger }]}>
              Pontos GPS fora da área ({report.coordinateOutliers.length})
            </Text>
            <Text style={[styles.cardDesc, { color: c.inkMuted }]}>
              Coordenadas distantes do centro do setor podem distorcer polígonos no mapa.
            </Text>
            {report.coordinateOutliers.slice(0, 12).map((item) => (
              <View key={item.key} style={[styles.row, { borderTopColor: c.border }]}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.rowPrimary, { color: c.inkPrimary }]} numberOfLines={1}>
                    {item.territoryNumber} · {item.label}
                  </Text>
                  <Text style={[styles.rowMeta, { color: c.inkMuted }]}>
                    {item.distanceKm} km do centro (limite {item.thresholdKm} km)
                  </Text>
                </View>
                {onFocusOutlier ? (
                  <SekundoButton
                    size="sm"
                    variant="secondary"
                    icon="compass"
                    label="Focar"
                    onPress={() => {
                      onFocusOutlier(item.lat, item.lng, item.territoryNumber);
                      onClose();
                    }}
                  />
                ) : null}
              </View>
            ))}
          </View>
        )}

        {/* Overdue Open Territories */}
        {report.overdueOpenTerritories.length > 0 && (
          <View style={[styles.card, { backgroundColor: c.surfaceMuted, borderColor: c.amber }]}>
            <Text style={[styles.cardTitle, { color: c.amber }]}>
              Setores em aberto há mais de 60 dias ({report.overdueOpenTerritories.length})
            </Text>
            {report.overloadedOperators.length > 0 && (
              <Text style={[styles.cardDesc, { color: c.inkSecondary }]}>
                Concentração acima de 3 setores abertos:{' '}
                {report.overloadedOperators
                  .map((o) => `${o.operator} (${o.openCount})`)
                  .join(', ')}
              </Text>
            )}
            {report.overdueOpenTerritories.slice(0, 12).map((ov) => (
              <View key={ov.territoryNumber} style={[styles.row, { borderTopColor: c.border }]}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.rowPrimary, { color: c.inkPrimary }]} numberOfLines={1}>
                    {ov.territoryNumber} · {ov.assignedTo}
                  </Text>
                  <Text style={[styles.rowMeta, { color: c.inkMuted }]}>
                    Desde {ov.assignedAt} ({ov.daysOpen} dias)
                  </Text>
                </View>
                {onSelectTerritory ? (
                  <SekundoButton
                    size="sm"
                    variant="ghost"
                    icon="filter"
                    label="Abrir"
                    onPress={() => {
                      onSelectTerritory(ov.territoryNumber);
                      onClose();
                    }}
                  />
                ) : null}
              </View>
            ))}
          </View>
        )}

        {/* Missing GPS Summary */}
        {report.missingGps.length > 0 && (
          <View style={[styles.card, { backgroundColor: c.surfaceMuted, borderColor: c.border }]}>
            <Text style={[styles.cardTitle, { color: c.inkPrimary }]}>
              Registros sem coordenadas GPS ({report.missingGps.length})
            </Text>
            {report.missingGps.slice(0, 10).map((m) => (
              <Pressable
                key={m.key}
                onPress={() => {
                  onSelectTerritory?.(m.territoryNumber);
                  onClose();
                }}
                style={[styles.row, { borderTopColor: c.border }]}
              >
                <Text style={[styles.rowPrimary, { color: c.inkPrimary, flex: 1 }]} numberOfLines={1}>
                  {m.territoryNumber} · {m.label}
                </Text>
                <Text style={[styles.rowMeta, { color: c.accent }]}>Filtrar</Text>
              </Pressable>
            ))}
          </View>
        )}

        {/* Dispatch Hubs Grouping */}
        {report.dispatchHubs.length > 0 && (
          <View style={[styles.card, { backgroundColor: c.surfaceMuted, borderColor: c.border }]}>
            <Text style={[styles.cardTitle, { color: c.inkPrimary }]}>
              Pontos de Saída ({report.dispatchHubs.length})
            </Text>
            <Text style={[styles.cardDesc, { color: c.inkMuted }]}>
              Agrupamento automático via campo estruturado ou sufixo de localidade.
            </Text>
            {report.dispatchHubs.map((hub) => (
              <View key={hub.hubName} style={[styles.row, { borderTopColor: c.border }]}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.rowPrimary, { color: c.inkPrimary }]}>{hub.hubName}</Text>
                  <Text style={[styles.rowMeta, { color: c.inkMuted }]} numberOfLines={1}>
                    {hub.territoriesCount} setor(es): {hub.territoryNumbers.slice(0, 5).join(', ')}
                    {hub.territoryNumbers.length > 5 ? '…' : ''}
                  </Text>
                </View>
              </View>
            ))}
          </View>
        )}

        {report.totalIssues === 0 && (
          <View style={[styles.card, { backgroundColor: c.emeraldSoft, borderColor: c.emerald }]}>
            <Text style={[styles.cardTitle, { color: c.emerald }]}>
              Base GIS aprovada sem pendências críticas
            </Text>
            <Text style={[styles.cardDesc, { color: c.inkSecondary }]}>
              Todos os registros possuem coordenadas válidas, logradouro preenchido e nenhuma anomalia detectada.
            </Text>
          </View>
        )}
      </View>
    </SekundoInspectorDrawer>
  );
}

const styles = StyleSheet.create({
  body: {
    gap: 12,
    paddingBottom: 20,
  },
  badgeWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  card: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    gap: 6,
  },
  cardTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  cardDesc: {
    fontSize: 12,
    lineHeight: 17,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingTop: 8,
    marginTop: 4,
    borderTopWidth: 1,
  },
  rowPrimary: {
    fontSize: 12,
    fontWeight: '600',
  },
  rowMeta: {
    fontSize: 11,
    marginTop: 1,
  },
});
