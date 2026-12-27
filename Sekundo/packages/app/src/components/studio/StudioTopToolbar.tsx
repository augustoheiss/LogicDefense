import React, { useRef } from 'react';
import { View, Text, StyleSheet, Platform } from 'react-native';
import { PresenceBadges } from '../sync/PresenceBadges';
import { useSekundoTheme } from '../../theme/ThemeContext';
import {
  SekundoButton,
  SekundoOverflowMenu,
} from '../ui/kit';

export interface StudioTopToolbarProps {
  onBack: () => void;
  onSelectPreset: (
    preset: 'quadro-designacoes' | 'fichas-4up' | 'territorios-multiciclo' | 'auto' | string
  ) => void;
  onPickPdf: (mode: 'overlay' | 'rebuild') => void;
  onWebFileSelected: (bytes: Uint8Array, fileName: string, mode: 'overlay' | 'rebuild') => void;
  onDemoIngest: (mode: 'overlay' | 'rebuild') => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  snapMm: number;
  onCycleSnap: () => void;
  showGrid: boolean;
  onToggleGrid: () => void;
  showRulers: boolean;
  onToggleRulers: () => void;
  onExport: (kind: 'pdf' | 'whatsapp' | 'csv' | 'yaml' | 'sdoc' | 'form-yaml') => void;
  onExportEditablePdf: () => void;
  hlcOpsCount: number;
  onExportHlcDelta: () => string;
  onImportHlcDelta: (envelopeStr: string) => void;
  bannerText: string | null;
  isErrorBanner?: boolean;
}

export function StudioTopToolbar({
  onSelectPreset,
  onPickPdf,
  onWebFileSelected,
  onDemoIngest,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  snapMm,
  onCycleSnap,
  showGrid,
  onToggleGrid,
  showRulers,
  onToggleRulers,
  onExport,
  onExportEditablePdf,
  hlcOpsCount,
  onExportHlcDelta,
  onImportHlcDelta,
  bannerText,
  isErrorBanner,
}: StudioTopToolbarProps) {
  const { theme } = useSekundoTheme();
  const c = theme.colors;
  const webUploadModeRef = useRef<'overlay' | 'rebuild'>('overlay');

  const triggerWebFileInput = (mode: 'overlay' | 'rebuild') => {
    webUploadModeRef.current = mode;
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const el = document.getElementById('pdf-input') as HTMLInputElement | null;
      if (el) {
        el.value = '';
        el.click();
        return;
      }
    }
    onPickPdf(mode);
  };

  const handleWebInputChange = async (e: any) => {
    const file = e?.target?.files?.[0];
    if (!file) return;
    const buf = await file.arrayBuffer();
    onWebFileSelected(
      new Uint8Array(buf),
      file.name || 'documento.pdf',
      webUploadModeRef.current
    );
  };

  return (
    <View
      style={[
        styles.topBar,
        { backgroundColor: c.surface, borderBottomColor: c.border },
      ]}
    >
      {Platform.OS === 'web' &&
        React.createElement('input', {
          id: 'pdf-input',
          'data-testid': 'pdf-file-input',
          type: 'file',
          accept: 'application/pdf,.pdf',
          style: { display: 'none' },
          onChange: handleWebInputChange,
        })}

      <View style={styles.singleRow}>
        {/* Left: Templates & PDF Ingestion */}
        <View style={styles.toolGroup}>
          <SekundoOverflowMenu
            triggerLabel="Modelo & PDF"
            triggerIcon="folder"
            menuTitle="Modelos & Ingestão PDF"
            actions={[
              {
                id: 'preset-quadro',
                label: 'Quadro Editorial Executivo (A4)',
                icon: 'calendar',
                section: 'Quadros de Anúncios (6 Estilos)',
                onPress: () => onSelectPreset('board:editorial_slate:a4'),
              },
              {
                id: 'preset-swiss-a3',
                label: 'Quadro Suíço Internacional (A3 Mural)',
                icon: 'calendar',
                section: 'Quadros de Anúncios (6 Estilos)',
                onPress: () => onSelectPreset('board:swiss_grid:a3'),
              },
              {
                id: 'preset-imperial-a4',
                label: 'Quadro Cerimonial Marinho & Ouro (A4)',
                icon: 'calendar',
                section: 'Quadros de Anúncios (6 Estilos)',
                onPress: () => onSelectPreset('board:imperial_gold:a4'),
              },
              {
                id: 'preset-botanical-a4',
                label: 'Quadro Botânico Sálvia & Linho (A4)',
                icon: 'calendar',
                section: 'Quadros de Anúncios (6 Estilos)',
                onPress: () => onSelectPreset('board:botanical_sage:a4'),
              },
              {
                id: 'preset-blueprint-a3',
                label: 'Quadro Blueprint Técnico CAD (A3 Paisagem)',
                icon: 'calendar',
                section: 'Quadros de Anúncios (6 Estilos)',
                onPress: () => onSelectPreset('board:blueprint_cad:a3:landscape'),
              },
              {
                id: 'preset-mural-a5',
                label: 'Quadro Alto Contraste (A5 Bolso / Mural)',
                icon: 'calendar',
                section: 'Quadros de Anúncios (6 Estilos)',
                onPress: () => onSelectPreset('board:high_contrast_mural:a5'),
              },
              {
                id: 'preset-letter',
                label: 'Trocar Folha Atual para Carta (Letter)',
                icon: 'fileText',
                section: 'Formatos Físicos (A3/A4/A5/Carta/Ofício/Tabloid)',
                onPress: () => onSelectPreset('board-format:letter'),
              },
              {
                id: 'preset-legal',
                label: 'Trocar Folha Atual para Ofício (Legal)',
                icon: 'fileText',
                section: 'Formatos Físicos (A3/A4/A5/Carta/Ofício/Tabloid)',
                onPress: () => onSelectPreset('board-format:legal'),
              },
              {
                id: 'preset-tabloid',
                label: 'Trocar Folha Atual para Tabloid (Poster)',
                icon: 'fileText',
                section: 'Formatos Físicos (A3/A4/A5/Carta/Ofício/Tabloid)',
                onPress: () => onSelectPreset('board-format:tabloid'),
              },
              {
                id: 'preset-executive',
                label: 'Trocar Folha Atual para Executive (Compacto)',
                icon: 'fileText',
                section: 'Formatos Físicos (A3/A4/A5/Carta/Ofício/Tabloid)',
                onPress: () => onSelectPreset('board-format:executive'),
              },
              {
                id: 'preset-a3-portrait',
                label: 'Trocar Folha Atual para A3 Retrato',
                icon: 'fileText',
                section: 'Formatos Físicos (A3/A4/A5/Carta/Ofício/Tabloid)',
                onPress: () => onSelectPreset('board-format:a3:portrait'),
              },
              {
                id: 'preset-a4-landscape',
                label: 'Trocar Folha Atual para A4 Paisagem',
                icon: 'fileText',
                section: 'Formatos Físicos (A3/A4/A5/Carta/Ofício/Tabloid)',
                onPress: () => onSelectPreset('board-format:a4:landscape'),
              },
              {
                id: 'preset-4up',
                label: 'Fichas de Designação 4-Up (A4)',
                icon: 'fileText',
                section: 'Modelos Nativos',
                onPress: () => onSelectPreset('fichas-4up'),
              },
              {
                id: 'preset-territorios',
                label: 'Registro de Territórios (Multi-Ciclo)',
                icon: 'map',
                section: 'Modelos Nativos',
                onPress: () => onSelectPreset('territorios-multiciclo'),
              },
              {
                id: 'preset-auto',
                label: 'Auto-Template (Inferência de Dados)',
                icon: 'sparkles',
                section: 'Modelos Nativos',
                onPress: () => onSelectPreset('auto'),
              },
              {
                id: 'ingest-overlay',
                label: 'Subir PDF como Fundo (Overlay)',
                icon: 'upload',
                section: 'Importar PDF Externo',
                onPress: () => triggerWebFileInput('overlay'),
              },
              {
                id: 'ingest-rebuild',
                label: 'Subir PDF e Reconstruir Vetor (Rebuild)',
                icon: 'layers',
                section: 'Importar PDF Externo',
                onPress: () => triggerWebFileInput('rebuild'),
              },
              {
                id: 'ingest-demo',
                label: 'Carregar Demo PDF → YAML',
                icon: 'code',
                section: 'Importar PDF Externo',
                onPress: () => onDemoIngest('rebuild'),
              },
            ]}
          />

          <View style={[styles.divider, { backgroundColor: c.border }]} />

          {/* Precision Canvas Controls */}
          <SekundoButton
            testID="studio-undo-btn"
            size="sm"
            variant="ghost"
            icon="undo"
            label="Desfazer"
            disabled={!canUndo}
            onPress={onUndo}
            accessibilityLabel="Desfazer"
          />
          <SekundoButton
            testID="studio-redo-btn"
            size="sm"
            variant="ghost"
            icon="redo"
            label="Refazer"
            disabled={!canRedo}
            onPress={onRedo}
            accessibilityLabel="Refazer"
          />
          <SekundoButton
            testID="studio-snap-btn"
            size="sm"
            variant={snapMm > 0 ? 'secondary' : 'ghost'}
            icon="sliders"
            label={`Snap ${snapMm > 0 ? `${snapMm}mm` : 'Livre'}`}
            onPress={onCycleSnap}
          />
          <SekundoButton
            size="sm"
            variant={showGrid ? 'secondary' : 'ghost'}
            icon="grid"
            label="Grade"
            onPress={onToggleGrid}
          />
          <SekundoButton
            size="sm"
            variant={showRulers ? 'secondary' : 'ghost'}
            icon="ruler"
            label="Réguas"
            onPress={onToggleRulers}
          />
        </View>

        {/* Right: Presence + Export Overflow + Primary CTA */}
        <View style={styles.toolGroup}>
          <PresenceBadges
            nodeId="node-studio"
            opsCount={hlcOpsCount}
            onExportDelta={onExportHlcDelta}
            onImportDelta={onImportHlcDelta}
          />

          <SekundoOverflowMenu
            triggerLabel="Exportar"
            triggerIcon="download"
            menuTitle="Formatos de Saída"
            actions={[
              {
                id: 'export-editable',
                label: 'PDF Editável (AcroForm)',
                icon: 'edit',
                section: 'PDF & Documentos',
                onPress: onExportEditablePdf,
              },
              {
                id: 'export-sdoc',
                label: 'Documento-Fonte (.sdoc.yaml)',
                icon: 'code',
                section: 'Código & Dados',
                onPress: () => onExport('sdoc'),
              },
              {
                id: 'export-csv',
                label: 'Planilha de Dados (.csv)',
                icon: 'fileText',
                section: 'Código & Dados',
                onPress: () => onExport('csv'),
              },
              {
                id: 'export-yaml',
                label: 'Dados Estruturados (.data.yaml)',
                icon: 'layers',
                section: 'Código & Dados',
                onPress: () => onExport('yaml'),
              },
              {
                id: 'export-whatsapp',
                label: 'Resumo para WhatsApp',
                icon: 'message',
                section: 'Compartilhamento',
                onPress: () => onExport('whatsapp'),
              },
            ]}
          />

          <SekundoButton
            testID="export-pdf-btn"
            size="sm"
            variant="primary"
            icon="printer"
            label="Baixar PDF"
            onPress={() => onExport('pdf')}
          />
        </View>
      </View>

      {bannerText ? (
        <View
          style={[
            styles.statusBanner,
            {
              backgroundColor: isErrorBanner ? c.dangerSoft : c.accentSoft,
              borderColor: isErrorBanner ? c.danger : c.border,
            },
          ]}
          testID="studio-status-banner"
        >
          <Text
            style={[
              styles.statusBannerText,
              { color: isErrorBanner ? c.danger : c.accent },
            ]}
          >
            {bannerText}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  topBar: {
    width: '100%',
    maxWidth: '100%',
    borderBottomWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 8,
    gap: 8,
  },
  singleRow: {
    width: '100%',
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  toolGroup: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    maxWidth: '100%',
  },
  divider: {
    width: 1,
    height: 18,
    marginHorizontal: 2,
  },
  statusBanner: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  statusBannerText: {
    fontSize: 12,
    fontWeight: '600',
  },
});
