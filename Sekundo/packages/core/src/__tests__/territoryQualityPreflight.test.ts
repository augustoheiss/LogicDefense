import { describe, it, expect } from 'vitest';
import {
  compactTerritoryRegistryForStorage,
  extractDispatchHubAndOrder,
  runTerritoryQualityPreflight,
} from '../geo/territoryQualityPreflight';
import { computeTerritoryRecencyList } from '../engines/territoryEngine';
import type { FlatSkeletonEntry } from '../skeleton/types';

describe('Wave 4 — Territory Storage Compaction (M7) & GIS Quality Preflight (M8)', () => {
  it('hoists duplicated leaf history to header nodes and cuts serialized storage by >= 65% with 100% recency parity (M7)', () => {
    const bloatedRegistry: FlatSkeletonEntry[] = [];
    const sampleHistory = Array.from({ length: 6 }, (_, c) => ({
      assignedTo: `Participante ${String(c + 1).padStart(2, '0')}`,
      assignedAt: `0${c + 1}/02/2026`,
      completedAt: `1${c + 1}/02/2026`,
      serviceYear: 2026,
    }));
    const samplePoly = [
      [-23.5501, -46.6331],
      [-23.5501, -46.6301],
      [-23.5531, -46.6301],
      [-23.5531, -46.6331],
    ];

    // 60 territories × 8 leaf addresses = 480 leaves + 60 headers
    for (let t = 1; t <= 60; t++) {
      const tCode = `T01.01.${String(t).padStart(2, '0')}`;
      const hdrKey = `01-01-${String(t).padStart(2, '0')}`;
      bloatedRegistry.push({
        key: hdrKey,
        type: 'header',
        label: `${tCode} — Zona Setor ${t} - Ponto: Hub Alpha (${t}°)`,
        value: '',
        meta: {
          territory_number: tCode,
          locality: `Zona Setor ${t} - Ponto: Hub Alpha (${t}°)`,
          assignmentHistory: sampleHistory,
          boundaryPolygon: samplePoly,
        },
      });
      for (let a = 1; a <= 8; a++) {
        bloatedRegistry.push({
          key: `${hdrKey}-${String(a).padStart(2, '0')}`,
          type: 'territory',
          label: `Rua Sintetica ${a}, ${100 + a}`,
          value: '',
          meta: {
            territory_number: tCode,
            line: `Rua Sintetica ${a}, ${100 + a}`,
            lat: -23.55 - t * 0.001 - a * 0.0001,
            lng: -46.63 - t * 0.001 - a * 0.0001,
            worked: 0,
            emptyNoise1: '',
            emptyNoise2: undefined,
            // Legacy bloated replication on every leaf!
            assignmentHistory: sampleHistory,
            boundaryPolygon: samplePoly,
          },
        });
      }
    }

    const beforeBytes = JSON.stringify(bloatedRegistry).length;
    const compacted = compactTerritoryRegistryForStorage(bloatedRegistry);
    const afterBytes = JSON.stringify(compacted).length;
    const savingsRatio = 1 - afterBytes / beforeBytes;

    expect(savingsRatio).toBeGreaterThanOrEqual(0.65);

    // Header nodes retain full assignmentHistory & boundaryPolygon; leaf nodes drop redundant copies
    const firstHeader = compacted.find((n) => n.key === '01-01-01');
    const firstLeaf = compacted.find((n) => n.key === '01-01-01-01');
    expect(Array.isArray(firstHeader?.meta?.assignmentHistory)).toBe(true);
    expect((firstHeader?.meta?.assignmentHistory as any[]).length).toBe(6);
    expect(firstLeaf?.meta?.assignmentHistory).toBeUndefined();
    expect(firstLeaf?.meta?.boundaryPolygon).toBeUndefined();

    // Recency summary parity before vs after compaction
    const recBefore = computeTerritoryRecencyList(bloatedRegistry, 'hierarchical');
    const recAfter = computeTerritoryRecencyList(compacted, 'hierarchical');
    expect(recAfter.length).toBe(recBefore.length);
    expect(recAfter[0].totalUnits).toBe(recBefore[0].totalUnits);
  });

  it('extracts structured dispatchHub and routeOrder from locality strings (M8)', () => {
    expect(extractDispatchHubAndOrder('Zona Norte - Ponto: Hub Central (4°)')).toEqual({
      dispatchHub: 'Hub Central',
      routeOrder: 4,
    });
    expect(extractDispatchHubAndOrder('Setor Leste - Hub: Estação Sul (12º)')).toEqual({
      dispatchHub: 'Estação Sul',
      routeOrder: 12,
    });
    expect(extractDispatchHubAndOrder('Setor Simples')).toEqual({});
  });

  it('detects all 6 GIS & operational quality diagnostics in preflight (M8)', () => {
    const registry: FlatSkeletonEntry[] = [
      {
        key: '01-01-01',
        type: 'header',
        label: 'T01.01.01 — Zona Alpha - Ponto: Hub Alpha (1°)',
        value: '',
        meta: {
          territory_number: 'T01.01.01',
          locality: 'Zona Alpha - Ponto: Hub Alpha (1°)',
          assignmentHistory: [
            { assignedTo: 'Operador A', assignedAt: '01/09/2026', serviceYear: 2027 }, // >90d critical
          ],
        },
      },
      {
        key: '01-01-01-01',
        type: 'territory',
        label: 'Rua Exemplo, 10',
        value: '',
        meta: { territory_number: 'T01.01.01', line: 'Rua Exemplo, 10', lat: -23.5501, lng: -46.6331, worked: 0 },
      },
      {
        key: '01-01-01-02',
        type: 'territory',
        label: 'Rua Exemplo, 12',
        value: '',
        meta: { territory_number: 'T01.01.01', line: 'Rua Exemplo, 12', lat: -23.5502, lng: -46.6332, worked: 0 },
      },
      {
        key: '01-01-01-03',
        type: 'territory',
        label: 'Rua Exemplo, 14',
        value: '',
        meta: { territory_number: 'T01.01.01', line: 'Rua Exemplo, 14', lat: -23.5502, lng: -46.6332, worked: 0 }, // duplicate coord
      },
      {
        key: '01-01-01-04',
        type: 'territory',
        label: 'Rua Exemplo, 16',
        value: '',
        meta: { territory_number: 'T01.01.01', line: 'Rua Exemplo, 16', lat: -23.5503, lng: -46.6333, worked: 0, hideOnMap: true },
      },
      {
        key: '01-01-01-05',
        type: 'territory',
        label: 'Rua Outlier, 999',
        value: '',
        meta: { territory_number: 'T01.01.01', line: 'Rua Outlier, 999', lat: -23.6300, lng: -46.7200, worked: 0 }, // ~12 km outlier!
      },
      {
        key: '01-01-01-06',
        type: 'territory',
        label: 'Sem GPS nem rua',
        value: '',
        meta: { territory_number: 'T01.01.01', line: '', worked: 0 }, // missing GPS + missing street
      },
      {
        key: '01-01-02',
        type: 'header',
        label: 'T01.01.02 — Quarentena',
        value: '',
        meta: { territory_number: 'T01.01.02', locality: 'Quarentena' }, // empty sector
      },
    ];

    const report = runTerritoryQualityPreflight(registry, { referenceDate: '2026-12-26' });
    expect(report.totalTerritories).toBe(2);
    expect(report.totalAddresses).toBe(6);
    expect(report.missingGps.length).toBe(1);
    expect(report.missingStreetLine.length).toBe(1);
    expect(report.duplicateCoordinates.length).toBe(1);
    expect(report.coordinateOutliers.length).toBe(1);
    expect(report.coordinateOutliers[0].distanceKm).toBeGreaterThan(5);
    expect(report.hiddenOnMapCount).toBe(1);
    expect(report.quarantinedEmptyTerritories).toEqual(['T01.01.02']);
    expect(report.overdueOpenTerritories.length).toBe(1);
    expect(report.overdueOpenTerritories[0].severity).toBe('critical_90d');
    expect(report.dispatchHubs[0]).toEqual({
      hubName: 'Hub Alpha',
      territoriesCount: 1,
      territoryNumbers: ['T01.01.01'],
    });
  });
});
