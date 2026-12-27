import React from 'react';
import {
  StyleSheet,
  Text,
  View,
  Pressable,
  TextInput,
  ActivityIndicator,
} from 'react-native';
import type {
  S89Assignment,
  AssignmentBoardItem,
  BoardTemplateId,
  BoardColumnsOption,
  PageFormatId,
  FieldMappingCandidate,
  TemplateRecognitionResult,
  TerritoryRecencyItem,
  TerritoryPdfRenderMode,
  PageOrientation,
} from '@sekundo/core';
import { BOARD_TEMPLATE_LIST, BOARD_PAGE_FORMAT_OPTIONS } from '@sekundo/core';
import { SearchableVerticalFilter } from '../ui/SearchableVerticalFilter';
import { useThemedStyles } from '../../theme/useThemedStyles';
import { useSekundoTheme } from '../../theme/ThemeContext';

export interface AssignmentBoardSectionProps {
  boardTitle: string;
  boardSubtitle: string;
  boardPeriod: string;
  boardFooter: string;
  template: BoardTemplateId;
  pageFormat: PageFormatId;
  customWidthMm?: string;
  customHeightMm?: string;
  accentColor?: string;
  fontScale?: number;
  orientation: PageOrientation;
  columns: BoardColumnsOption;
  selectedSessionKey: string;
  sessionOptions: Array<{ id: string; label: string }>;
  items: AssignmentBoardItem[];
  loading: boolean;
  onChangeHeader: (patch: {
    title?: string;
    subtitle?: string;
    period?: string;
    footer?: string;
  }) => void;
  onChangeTemplate: (tpl: BoardTemplateId) => void;
  onChangePageFormat: (fmt: PageFormatId) => void;
  onChangeCustomDimensions?: (patch: { widthMm?: string; heightMm?: string }) => void;
  onChangeAccentColor?: (color: string) => void;
  onChangeFontScale?: (scale: number) => void;
  onChangeOrientation: (ori: PageOrientation) => void;
  onChangeColumns: (cols: BoardColumnsOption) => void;
  onSelectSessionKey: (key: string) => void;
  onUpdateItem: (id: string, patch: Partial<AssignmentBoardItem>) => void;
  onAddItem: () => void;
  onRemoveItem: (id: string) => void;
  onResetFromSchedule: () => void;
  onImportExistingBoard: () => void;
  onGenerateBoardPdf: (editableAcroForm: boolean) => void;
  onAuditViaBackendApi?: () => void;
  onOpenInStudio: () => void;
  onDownloadBoardYaml: () => void;
}

export function AssignmentBoardSection({
  boardTitle,
  boardSubtitle,
  boardPeriod,
  boardFooter,
  template,
  pageFormat,
  customWidthMm = '210',
  customHeightMm = '297',
  accentColor = '',
  fontScale = 1,
  orientation,
  columns,
  selectedSessionKey,
  sessionOptions,
  items,
  loading,
  onChangeHeader,
  onChangeTemplate,
  onChangePageFormat,
  onChangeCustomDimensions,
  onChangeAccentColor,
  onChangeFontScale,
  onChangeOrientation,
  onChangeColumns,
  onSelectSessionKey,
  onUpdateItem,
  onAddItem,
  onRemoveItem,
  onResetFromSchedule,
  onImportExistingBoard,
  onGenerateBoardPdf,
  onAuditViaBackendApi,
  onOpenInStudio,
  onDownloadBoardYaml,
}: AssignmentBoardSectionProps) {
  const styles = useThemedStyles(rawStyles);
  const { theme } = useSekundoTheme();
  const c = theme.colors;
  const activeFmtLabel =
    BOARD_PAGE_FORMAT_OPTIONS.find((f) => f.id === pageFormat)?.name || String(pageFormat).toUpperCase();

  return (
    <View style={styles.section} testID="assignment-board-section">
      <View style={styles.boardHeaderRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.sectionTitle}>
            QUADRO DE ANÚNCIOS & DESIGNAÇÕES — FOLHA ÚNICA {activeFmtLabel} ({items.length} ITENS)
          </Text>
          <Text style={[styles.helperSub, { color: c.inkSecondary }]}>
            6 templates editoriais + folhas A3, A4, A5, Carta, Ofício e Tabloid. Todo PDF sai como Smart PDF (`.sdoc.yaml` embutido): edite aqui, no Estúdio mm, via API ou MCP sem recriar do zero.
          </Text>
        </View>
        <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
          <Pressable
            testID="board-import-existing-btn"
            onPress={onImportExistingBoard}
            style={[styles.subtleChip, { backgroundColor: c.accentSoft, borderColor: c.accent }]}
          >
            <Text style={[styles.subtleChipText, { color: c.accent }]}>📂 Re-editar PDF / YAML</Text>
          </Pressable>
          <Pressable
            testID="board-reset-schedule-btn"
            onPress={onResetFromSchedule}
            style={[styles.subtleChip, { backgroundColor: c.surfaceMuted, borderColor: c.border }]}
          >
            <Text style={[styles.subtleChipText, { color: c.inkPrimary }]}>↻ Recarregar Escala</Text>
          </Pressable>
        </View>
      </View>

      {/* Visual Template Gallery (6 Editorial Notice Board Themes) */}
      <View style={[styles.configCard, { backgroundColor: c.surface, borderColor: c.border }]}>
        <Text style={[styles.fieldMiniLabel, { color: c.inkMuted }]}>
          ESTILO VISUAL DO QUADRO DE ANÚNCIOS (6 TEMPLATES PROFISSIONAIS)
        </Text>
        <View style={styles.templateGalleryGrid}>
          {BOARD_TEMPLATE_LIST.map((tpl) => {
            const active = template === tpl.id;
            return (
              <Pressable
                key={tpl.id}
                testID={`board-tpl-${tpl.id}`}
                onPress={() => onChangeTemplate(tpl.id)}
                style={[
                  styles.tplMiniCard,
                  {
                    backgroundColor: active ? c.accentSoft : c.surfaceMuted,
                    borderColor: active ? c.accent : c.border,
                    borderWidth: active ? 2 : 1,
                  },
                ]}
              >
                {/* Miniature sheet composition swatch */}
                <View
                  style={[
                    styles.tplMiniSheet,
                    {
                      backgroundColor: tpl.swatches.bg,
                      borderColor: tpl.outerFrame ? tpl.outerFrame.color : '#CBD5E1',
                      borderWidth: tpl.outerFrame ? 1.5 : 1,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.tplMiniHdr,
                      {
                        backgroundColor: tpl.headerStyle === 'swiss_rule' ? '#FFFFFF' : tpl.swatches.header,
                        borderBottomColor: tpl.swatches.accent,
                        borderBottomWidth: 2,
                        borderTopColor: tpl.headerStyle === 'swiss_rule' ? tpl.swatches.accent : 'transparent',
                        borderTopWidth: tpl.headerStyle === 'swiss_rule' ? 3 : 0,
                      },
                    ]}
                  />
                  <View style={[styles.tplMiniGrp, { backgroundColor: tpl.swatches.group, borderLeftColor: tpl.swatches.accent }]} />
                  <View style={styles.tplMiniLine} />
                  <View style={styles.tplMiniLine} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[styles.tplMiniName, { color: c.inkPrimary }]} numberOfLines={1}>
                    {tpl.name}
                  </Text>
                  <Text style={[styles.tplMiniTag, { color: c.inkSecondary }]} numberOfLines={2}>
                    {tpl.tagline}
                  </Text>
                  <Text style={[styles.tplMiniFmt, { color: c.accent }]}>
                    Ideal: {tpl.idealFormats.map((f) => f.toUpperCase()).join(' · ')}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Scope, Paper Format (A3/A4/A5/...), Orientation & Columns Controls */}
      <View style={[styles.configCard, { backgroundColor: c.surface, borderColor: c.border }]}>
        {sessionOptions.length > 1 && (
          <View style={{ marginBottom: 4 }}>
            <SearchableVerticalFilter
              label="Escopo das Designações no Quadro"
              testID="board-session-scope-filter"
              placeholder="🔍 Filtrar semana ou exibir todas em 1 folha..."
              selectedId={selectedSessionKey}
              clearValueId="ALL"
              onSelect={(id) => onSelectSessionKey(id || 'ALL')}
              options={sessionOptions.map((opt, idx) => ({
                id: opt.id,
                label: opt.label,
                pinned: idx === 0,
                keywords: [opt.label, opt.id],
              }))}
            />
          </View>
        )}

        <View style={styles.controlGroup}>
          <Text style={[styles.fieldMiniLabel, { color: c.inkMuted }]}>
            TAMANHO DA FOLHA FÍSICA (A3 MURAL, A4 PADRÃO, A5 BOLSO, CARTA, OFÍCIO, TABLOID)
          </Text>
          <View style={styles.pillRow}>
            {BOARD_PAGE_FORMAT_OPTIONS.map((fmt) => {
              const active = pageFormat === fmt.id;
              return (
                <Pressable
                  key={fmt.id}
                  testID={`board-format-${fmt.id}`}
                  onPress={() => onChangePageFormat(fmt.id)}
                  style={[
                    styles.togglePill,
                    {
                      backgroundColor: active ? c.accent : c.surfaceMuted,
                      borderColor: active ? c.accent : c.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.togglePillText,
                      { color: active ? c.accentInk : c.inkSecondary },
                    ]}
                  >
                    {fmt.name} · {fmt.badge}
                  </Text>
                </Pressable>
              );
            })}
            <Pressable
              testID="board-format-custom"
              onPress={() => onChangePageFormat('custom')}
              style={[
                styles.togglePill,
                {
                  backgroundColor: pageFormat === 'custom' ? c.accent : c.surfaceMuted,
                  borderColor: pageFormat === 'custom' ? c.accent : c.border,
                },
              ]}
            >
              <Text
                style={[
                  styles.togglePillText,
                  { color: pageFormat === 'custom' ? c.accentInk : c.inkSecondary },
                ]}
              >
                Personalizado (mm)
              </Text>
            </Pressable>
          </View>
          {pageFormat === 'custom' && onChangeCustomDimensions && (
            <View style={[styles.headerGrid, { marginTop: 8 }]}>
              <View style={styles.headerInputCol}>
                <Text style={[styles.fieldMiniLabel, { color: c.inkMuted }]}>LARGURA (MM, 50–600)</Text>
                <TextInput
                  testID="board-input-width-mm"
                  value={customWidthMm}
                  onChangeText={(widthMm) => onChangeCustomDimensions({ widthMm })}
                  keyboardType="numeric"
                  style={[styles.boardInput, { backgroundColor: c.inputBg, borderColor: c.inputBorder, color: c.inkPrimary }]}
                  placeholder="210"
                  placeholderTextColor={c.inkMuted}
                />
              </View>
              <View style={styles.headerInputCol}>
                <Text style={[styles.fieldMiniLabel, { color: c.inkMuted }]}>ALTURA (MM, 50–900)</Text>
                <TextInput
                  testID="board-input-height-mm"
                  value={customHeightMm}
                  onChangeText={(heightMm) => onChangeCustomDimensions({ heightMm })}
                  keyboardType="numeric"
                  style={[styles.boardInput, { backgroundColor: c.inputBg, borderColor: c.inputBorder, color: c.inkPrimary }]}
                  placeholder="297"
                  placeholderTextColor={c.inkMuted}
                />
              </View>
            </View>
          )}
        </View>

        {/* Accent Color & Font Scale (Full Parity with Backend API & MCP) */}
        <View style={styles.controlsRow}>
          {onChangeFontScale && (
            <View style={styles.controlGroup}>
              <Text style={[styles.fieldMiniLabel, { color: c.inkMuted }]}>ESCALA TIPOGRÁFICA (FONTSCALE)</Text>
              <View style={styles.pillRow}>
                {[0.85, 0.95, 1, 1.1, 1.25].map((sc) => {
                  const active = Math.abs((fontScale || 1) - sc) < 0.01;
                  return (
                    <Pressable
                      key={String(sc)}
                      testID={`board-fontscale-${sc}`}
                      onPress={() => onChangeFontScale(sc)}
                      style={[
                        styles.togglePill,
                        {
                          backgroundColor: active ? c.accent : c.surfaceMuted,
                          borderColor: active ? c.accent : c.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.togglePillText,
                          { color: active ? c.accentInk : c.inkSecondary },
                        ]}
                      >
                        {Math.round(sc * 100)}%
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          )}

          {onChangeAccentColor && (
            <View style={styles.controlGroup}>
              <Text style={[styles.fieldMiniLabel, { color: c.inkMuted }]}>COR DE DESTAQUE (ACCENT OVERRIDE)</Text>
              <View style={[styles.pillRow, { alignItems: 'center' }]}>
                {[
                  ['', 'Padrão'],
                  ['#1D4ED8', 'Azul'],
                  ['#DC2626', 'Vermelho'],
                  ['#B45309', 'Ouro'],
                  ['#047857', 'Sálvia'],
                  ['#0F172A', 'Preto'],
                ].map(([hex, label]) => {
                  const active = (accentColor || '').toLowerCase() === hex.toLowerCase();
                  return (
                    <Pressable
                      key={label}
                      testID={`board-accent-${label.toLowerCase()}`}
                      onPress={() => onChangeAccentColor(hex)}
                      style={[
                        styles.togglePill,
                        {
                          backgroundColor: active ? (hex || c.accent) : c.surfaceMuted,
                          borderColor: active ? (hex || c.accent) : c.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.togglePillText,
                          { color: active ? '#FFFFFF' : c.inkSecondary },
                        ]}
                      >
                        {label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          )}
        </View>

        <View style={styles.controlsRow}>
          <View style={styles.controlGroup}>
            <Text style={[styles.fieldMiniLabel, { color: c.inkMuted }]}>ORIENTAÇÃO ({activeFmtLabel})</Text>
            <View style={styles.pillRow}>
              {(
                [
                  ['portrait', 'Retrato (Vertical)'],
                  ['landscape', 'Paisagem (Horizontal)'],
                ] as const
              ).map(([val, lbl]) => {
                const active = orientation === val;
                return (
                  <Pressable
                    key={val}
                    testID={`board-orientation-${val}`}
                    onPress={() => onChangeOrientation(val)}
                    style={[
                      styles.togglePill,
                      {
                        backgroundColor: active ? c.accent : c.surfaceMuted,
                        borderColor: active ? c.accent : c.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.togglePillText,
                        { color: active ? c.accentInk : c.inkSecondary },
                      ]}
                    >
                      {lbl}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={styles.controlGroup}>
            <Text style={[styles.fieldMiniLabel, { color: c.inkMuted }]}>COLUNAS NA FOLHA</Text>
            <View style={styles.pillRow}>
              {(
                [
                  ['auto', 'Auto'],
                  [1, '1 Col'],
                  [2, '2 Col'],
                  [3, '3 Col (A3)'],
                ] as const
              ).map(([val, lbl]) => {
                const active = columns === val;
                return (
                  <Pressable
                    key={String(val)}
                    testID={`board-cols-${String(val)}`}
                    onPress={() => onChangeColumns(val)}
                    style={[
                      styles.togglePill,
                      {
                        backgroundColor: active ? c.accent : c.surfaceMuted,
                        borderColor: active ? c.accent : c.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.togglePillText,
                        { color: active ? c.accentInk : c.inkSecondary },
                      ]}
                    >
                      {lbl}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>

        {/* Editable Header Fields */}
        <View style={styles.headerGrid}>
          <View style={styles.headerInputCol}>
            <Text style={[styles.fieldMiniLabel, { color: c.inkMuted }]}>TÍTULO DO QUADRO</Text>
            <TextInput
              testID="board-input-title"
              value={boardTitle}
              onChangeText={(title) => onChangeHeader({ title })}
              style={[
                styles.boardInput,
                { backgroundColor: c.inputBg, borderColor: c.inputBorder, color: c.inkPrimary },
              ]}
              placeholder="QUADRO DE DESIGNAÇÕES"
              placeholderTextColor={c.inkMuted}
            />
          </View>
          <View style={styles.headerInputCol}>
            <Text style={[styles.fieldMiniLabel, { color: c.inkMuted }]}>PERÍODO / DATA</Text>
            <TextInput
              testID="board-input-period"
              value={boardPeriod}
              onChangeText={(period) => onChangeHeader({ period })}
              style={[
                styles.boardInput,
                { backgroundColor: c.inputBg, borderColor: c.inputBorder, color: c.inkPrimary },
              ]}
              placeholder="Ex.: Outubro - Dezembro 2026"
              placeholderTextColor={c.inkMuted}
            />
          </View>
          <View style={styles.headerInputCol}>
            <Text style={[styles.fieldMiniLabel, { color: c.inkMuted }]}>UNIDADE / SUBTÍTULO</Text>
            <TextInput
              testID="board-input-subtitle"
              value={boardSubtitle}
              onChangeText={(subtitle) => onChangeHeader({ subtitle })}
              style={[
                styles.boardInput,
                { backgroundColor: c.inputBg, borderColor: c.inputBorder, color: c.inkPrimary },
              ]}
              placeholder="Unidade Operacional — Folha Única"
              placeholderTextColor={c.inkMuted}
            />
          </View>
          <View style={styles.headerInputCol}>
            <Text style={[styles.fieldMiniLabel, { color: c.inkMuted }]}>RODAPÉ / AVISO</Text>
            <TextInput
              testID="board-input-footer"
              value={boardFooter}
              onChangeText={(footer) => onChangeHeader({ footer })}
              style={[
                styles.boardInput,
                { backgroundColor: c.inputBg, borderColor: c.inputBorder, color: c.inkPrimary },
              ]}
              placeholder="Observação do quadro..."
              placeholderTextColor={c.inkMuted}
            />
          </View>
        </View>
      </View>

      {/* Primary Action Strip — 1-Page Print PDF, Editable AcroForm PDF, Studio YAML/mm & MCP YAML */}
      <View style={styles.boardActionsGrid}>
        {loading ? (
          <ActivityIndicator size="large" color={c.accent} />
        ) : (
          <>
            <Pressable
              testID="board-download-flat-pdf-btn"
              onPress={() => onGenerateBoardPdf(false)}
              style={[styles.primaryCtaBtn, { backgroundColor: c.accent }]}
            >
              <Text style={[styles.primaryCtaText, { color: c.accentInk }]}>
                🖨️ Baixar Smart PDF ({activeFmtLabel} · Folha Única)
              </Text>
            </Pressable>

            <Pressable
              testID="board-download-editable-pdf-btn"
              onPress={() => onGenerateBoardPdf(true)}
              style={[styles.secondaryCtaBtn, { backgroundColor: c.emerald }]}
            >
              <Text style={[styles.primaryCtaText, { color: '#FFFFFF' }]}>
                📝 PDF Editável (AcroForm)
              </Text>
            </Pressable>

            <Pressable
              testID="board-open-studio-btn"
              onPress={onOpenInStudio}
              style={[
                styles.outlineCtaBtn,
                { backgroundColor: c.surface, borderColor: c.accent },
              ]}
            >
              <Text style={[styles.outlineCtaText, { color: c.accent }]}>
                🖋️ Editar no Estúdio (YAML ⇄ mm)
              </Text>
            </Pressable>

            <Pressable
              testID="board-download-yaml-btn"
              onPress={onDownloadBoardYaml}
              style={[
                styles.outlineCtaBtn,
                { backgroundColor: c.surface, borderColor: c.borderStrong },
              ]}
            >
              <Text style={[styles.outlineCtaText, { color: c.inkPrimary }]}>
                💾 Baixar .sdoc.yaml (MCP)
              </Text>
            </Pressable>

            {onAuditViaBackendApi && (
              <Pressable
                testID="board-backend-api-audit-btn"
                onPress={onAuditViaBackendApi}
                style={[
                  styles.outlineCtaBtn,
                  { backgroundColor: c.surface, borderColor: c.violet },
                ]}
              >
                <Text style={[styles.outlineCtaText, { color: c.violet }]}>
                  🧪 Render & Auditoria Visual (API PyMuPDF)
                </Text>
              </Pressable>
            )}
          </>
        )}
      </View>

      {/* Inline Editable Assignments List */}
      <View style={styles.listHeaderRow}>
        <Text style={styles.sectionTitle}>
          EDIÇÃO RÁPIDA DAS DESIGNAÇÕES ({items.length})
        </Text>
        <Pressable
          testID="board-add-item-btn"
          onPress={onAddItem}
          style={[styles.addSlotBtn, { backgroundColor: c.accentSoft, borderColor: c.accent }]}
        >
          <Text style={[styles.addSlotBtnText, { color: c.accent }]}>+ Adicionar Linha</Text>
        </Pressable>
      </View>

      {items.length === 0 ? (
        <View style={styles.emptyBox}>
          <Text style={styles.emptyText}>
            Nenhuma designação no quadro. Clique em "+ Adicionar Linha" ou importe uma escala.
          </Text>
        </View>
      ) : (
        <View style={styles.editableList}>
          {items.map((item, idx) => (
            <View
              key={item.id}
              testID={`board-item-row-${idx}`}
              style={[
                styles.boardEditRow,
                { backgroundColor: c.surface, borderColor: c.border },
              ]}
            >
              <View style={[styles.rowIdxBadge, { backgroundColor: c.accentSoft }]}>
                <Text style={[styles.rowIdxText, { color: c.accent }]}>#{idx + 1}</Text>
              </View>
              <View style={styles.rowInputsWrap}>
                <TextInput
                  testID={`board-item-part-${idx}`}
                  value={item.partTitle}
                  onChangeText={(partTitle) => onUpdateItem(item.id, { partTitle })}
                  placeholder="Parte / Atividade"
                  placeholderTextColor={c.inkMuted}
                  style={[
                    styles.inlineInput,
                    styles.inlineInputWide,
                    { backgroundColor: c.inputBg, borderColor: c.border, color: c.inkPrimary },
                  ]}
                />
                <TextInput
                  testID={`board-item-assignee-${idx}`}
                  value={item.assignee}
                  onChangeText={(assignee) => onUpdateItem(item.id, { assignee })}
                  placeholder="Responsável"
                  placeholderTextColor={c.inkMuted}
                  style={[
                    styles.inlineInput,
                    { backgroundColor: c.inputBg, borderColor: c.border, color: c.inkPrimary, fontWeight: '700' },
                  ]}
                />
                <TextInput
                  testID={`board-item-assistant-${idx}`}
                  value={item.assistant || ''}
                  onChangeText={(assistant) => onUpdateItem(item.id, { assistant: assistant || undefined })}
                  placeholder="Apoio / Par (opcional)"
                  placeholderTextColor={c.inkMuted}
                  style={[
                    styles.inlineInput,
                    { backgroundColor: c.inputBg, borderColor: c.border, color: c.inkSecondary },
                  ]}
                />
                <TextInput
                  testID={`board-item-date-${idx}`}
                  value={item.date || ''}
                  onChangeText={(date) => onUpdateItem(item.id, { date })}
                  placeholder="Data"
                  placeholderTextColor={c.inkMuted}
                  style={[
                    styles.inlineInput,
                    styles.inlineInputSm,
                    { backgroundColor: c.inputBg, borderColor: c.border, color: c.inkSecondary },
                  ]}
                />
                <TextInput
                  testID={`board-item-room-${idx}`}
                  value={item.room || ''}
                  onChangeText={(room) => onUpdateItem(item.id, { room })}
                  placeholder="Sala / Ambiente"
                  placeholderTextColor={c.inkMuted}
                  style={[
                    styles.inlineInput,
                    styles.inlineInputSm,
                    { backgroundColor: c.inputBg, borderColor: c.border, color: c.inkSecondary },
                  ]}
                />
              </View>
              <Pressable
                testID={`board-item-remove-${idx}`}
                accessibilityLabel={`Remover designação ${idx + 1}`}
                onPress={() => onRemoveItem(item.id)}
                style={[styles.removeRowBtn, { backgroundColor: c.dangerSoft }]}
              >
                <Text style={{ color: c.danger, fontSize: 12, fontWeight: '800' }}>✕</Text>
              </Pressable>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

export interface CustomPdfSectionProps {
  uploadedFileName: string | null;
  recognitionResult: TemplateRecognitionResult | null;
  fieldMappings: FieldMappingCandidate[];
  mailMergeAllRecords: boolean;
  onSetMailMergeAllRecords: (val: boolean) => void;
  onPickCustomPDF: () => void;
  onGenerateCustomPDF: () => void;
}

export function CustomPdfSection({
  uploadedFileName,
  recognitionResult,
  fieldMappings,
  mailMergeAllRecords,
  onSetMailMergeAllRecords,
  onPickCustomPDF,
  onGenerateCustomPDF,
}: CustomPdfSectionProps) {
  const styles = useThemedStyles(rawStyles);
  const { theme } = useSekundoTheme();
  const c = theme.colors;
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>ARQUIVO PDF DO USUÁRIO</Text>

      <Pressable onPress={onPickCustomPDF} style={styles.uploadDropZone}>
        <Text style={styles.uploadIcon}>📄</Text>
        <Text style={styles.uploadTitle}>
          {uploadedFileName
            ? `Arquivo: ${uploadedFileName}`
            : 'Clique para selecionar qualquer arquivo PDF'}
        </Text>
        <Text style={styles.uploadDesc}>
          Detecção semântica em português, inglês e espanhol com cálculo SHA-256 e inferência instantânea.
        </Text>
      </Pressable>

      {recognitionResult ? (
        <View style={styles.recognitionCard}>
          <View style={styles.recognitionHeader}>
            <View>
              <Text style={styles.recognitionTitle}>🎯 Diagnóstico do Template PDF</Text>
              <Text style={styles.recognitionSub}>
                Hash: {recognitionResult.templateHash.slice(0, 16)}... •{' '}
                {recognitionResult.totalFieldsDetected} campos detectados
              </Text>
            </View>
            <View style={styles.confidenceBadge}>
              <Text style={styles.confidenceBadgeText}>
                {Math.round(recognitionResult.overallConfidence * 100)}% Confiança
              </Text>
            </View>
          </View>

          <View style={styles.mappingList}>
            <Text style={styles.mappingListHeader}>
              CAMPOS DETECTADOS & MAPEAMENTO SEMÂNTICO:
            </Text>
            {fieldMappings.map((m, idx) => (
              <View key={idx} style={styles.mappingRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.fieldIdText}>{m.pdfFieldName}</Text>
                  <Text style={styles.mappedAttrText}>
                    Mapeado para:{' '}
                    <Text style={{ color: c.accent, fontWeight: '700' }}>
                      {m.matchedAttribute}
                    </Text>
                  </Text>
                </View>

                <View style={styles.mappingRight}>
                  <View
                    style={[
                      styles.confidencePill,
                      m.confidence >= 0.8 ? styles.pillHigh : styles.pillMedium,
                    ]}
                  >
                    <Text style={styles.confidencePillText}>
                      {Math.round(m.confidence * 100)}%
                    </Text>
                  </View>
                  {m.samplePreview ? (
                    <Text style={styles.samplePreviewText} numberOfLines={1}>
                      "{m.samplePreview}"
                    </Text>
                  ) : null}
                </View>
              </View>
            ))}
          </View>

          <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
            <Pressable
              onPress={() => onSetMailMergeAllRecords(false)}
              style={[
                styles.mergeBtn,
                !mailMergeAllRecords && styles.mergeBtnSampleActive,
              ]}
            >
              <Text
                style={{
                  color: !mailMergeAllRecords ? c.amber : c.inkMuted,
                  fontSize: 12,
                  fontWeight: '700',
                }}
              >
                📄 1º Registro (Amostra)
              </Text>
            </Pressable>
            <Pressable
              onPress={() => onSetMailMergeAllRecords(true)}
              style={[
                styles.mergeBtn,
                mailMergeAllRecords && styles.mergeBtnAllActive,
              ]}
            >
              <Text
                style={{
                  color: mailMergeAllRecords ? c.emerald : c.inkMuted,
                  fontSize: 12,
                  fontWeight: '700',
                }}
              >
                📑 Mala Direta (Todos os Registros)
              </Text>
            </Pressable>
          </View>

          <Pressable
            onPress={onGenerateCustomPDF}
            style={[styles.fillCustomBtn, { backgroundColor: c.emerald }]}
          >
            <Text style={[styles.fillCustomBtnText, { color: '#FFFFFF' }]}>
              ⚡ Preencher PDF com Dados do Sekundo (1-Click)
            </Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

export interface TerritoryS13SectionProps {
  s13ServiceYear: 'all' | '2027' | '2026';
  onSetS13ServiceYear: (yr: 'all' | '2027' | '2026') => void;
  territoryPdfMode?: TerritoryPdfRenderMode;
  onSetTerritoryPdfMode?: (mode: TerritoryPdfRenderMode) => void;
  boardTemplate?: BoardTemplateId;
  onSetBoardTemplate?: (tpl: BoardTemplateId) => void;
  territoryRecencySummary: TerritoryRecencyItem[];
  loading: boolean;
  onGenerateS13AndCards: () => void;
}

export function TerritoryS13Section({
  s13ServiceYear,
  onSetS13ServiceYear,
  territoryPdfMode = 'multi_cycle_with_cards',
  onSetTerritoryPdfMode,
  boardTemplate = 'editorial_slate',
  onSetBoardTemplate,
  territoryRecencySummary,
  loading,
  onGenerateS13AndCards,
}: TerritoryS13SectionProps) {
  const styles = useThemedStyles(rawStyles);
  const { theme } = useSekundoTheme();
  const c = theme.colors;
  const modeOptions: Array<{ id: TerritoryPdfRenderMode; label: string; desc: string }> = [
    {
      id: 'multi_cycle_with_cards',
      label: 'Registro 4 Colunas + Cartões',
      desc: 'Tabela histórica + cartões táticos de quadras',
    },
    {
      id: 'multi_cycle',
      label: 'Somente Registro 4 Colunas',
      desc: 'Folha histórica multi-ciclo (compacta)',
    },
    {
      id: 'quadra_cards',
      label: 'Somente Cartões de Quadra',
      desc: 'Checklists de ruas para trabalho de campo (paridade MCP)',
    },
    {
      id: 'priority_board',
      label: 'Quadro de Prioridade (Recência)',
      desc: 'Mural 1 folha ordenado por territórios mais atrasados (paridade MCP)',
    },
  ];
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>
        TERRITÓRIOS PDF — REGISTRO MULTI-CICLO, CARTÕES DE QUADRA & QUADRO DE PRIORIDADE
      </Text>
      {onSetTerritoryPdfMode && (
        <View style={[styles.configCard, { backgroundColor: c.surface, borderColor: c.border, marginBottom: 14 }]}>
          <Text style={[styles.fieldMiniLabel, { color: c.inkMuted }]}>
            MODO DE DOCUMENTO DE TERRITÓRIOS (PARIDADE TOTAL COM MCP)
          </Text>
          <View style={styles.pillRow}>
            {modeOptions.map((opt) => {
              const active = territoryPdfMode === opt.id;
              return (
                <Pressable
                  key={opt.id}
                  testID={`territory-pdf-mode-${opt.id}`}
                  onPress={() => onSetTerritoryPdfMode(opt.id)}
                  style={[
                    styles.togglePill,
                    {
                      backgroundColor: active ? c.accent : c.surfaceMuted,
                      borderColor: active ? c.accent : c.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.togglePillText,
                      { color: active ? c.accentInk : c.inkSecondary },
                    ]}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {territoryPdfMode === 'priority_board' && onSetBoardTemplate && (
            <View style={{ marginTop: 8 }}>
              <Text style={[styles.fieldMiniLabel, { color: c.inkMuted }]}>
                TEMA EDITORIAL DO QUADRO DE PRIORIDADE
              </Text>
              <View style={styles.pillRow}>
                {BOARD_TEMPLATE_LIST.map((tpl) => {
                  const active = boardTemplate === tpl.id;
                  return (
                    <Pressable
                      key={tpl.id}
                      onPress={() => onSetBoardTemplate(tpl.id)}
                      style={[
                        styles.togglePill,
                        {
                          backgroundColor: active ? c.accent : c.surfaceMuted,
                          borderColor: active ? c.accent : c.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.togglePillText,
                          { color: active ? c.accentInk : c.inkSecondary },
                        ]}
                      >
                        {tpl.name}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          )}
        </View>
      )}
      <View style={{ marginBottom: 14 }}>
        <SearchableVerticalFilter
          label="Ciclo Operacional"
          testID="pdf-forms-cycle-year-filter"
          placeholder="🔍 Buscar ciclo operacional..."
          selectedId={s13ServiceYear}
          clearValueId="all"
          onSelect={(id) => onSetS13ServiceYear((id || 'all') as '2027' | '2026' | 'all')}
          options={[
            { id: 'all', label: '📑 Ciclos 2027 + 2026', pinned: true, keywords: ['todos', '2027', '2026'] },
            { id: '2027', label: '📅 Ciclo Operacional 2027', keywords: ['2027'] },
            { id: '2026', label: '📅 Ciclo Operacional 2026', keywords: ['2026'] },
          ]}
        />
      </View>
      {territoryRecencySummary.length === 0 ? (
        <View style={styles.emptyBox}>
          <Text style={styles.emptyText}>Nenhum território encontrado na árvore ativa.</Text>
        </View>
      ) : (
        territoryRecencySummary.map((t, idx) => (
          <View key={idx} style={styles.assignmentPreviewRow}>
            <View style={styles.badgeQuadrant}>
              <Text style={styles.badgeQuadrantText}>{t.territoryNumber}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.assigneeName}>
                {t.label} — {t.workedUnits}/{t.totalUnits} ({t.percent}%)
              </Text>
              <Text style={styles.assigneeMeta}>
                Designado: {t.assignedAt || '—'} • Concluído: {t.completedAt || 'Em andamento'}
              </Text>
            </View>
          </View>
        ))
      )}
      <View style={styles.actionContainer}>
        {loading ? (
          <ActivityIndicator size="large" color={c.accent} />
        ) : (
          <Pressable
            testID="territory-pdf-generate-btn"
            onPress={onGenerateS13AndCards}
            style={[styles.generateButton, { backgroundColor: c.accent }]}
          >
            <Text style={[styles.generateButtonText, { color: c.accentInk }]}>
              ⚡ Gerar e Baixar PDF ({modeOptions.find((m) => m.id === territoryPdfMode)?.label || 'Territórios'})
            </Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

export interface S89AssignmentsSectionProps {
  extractedAssignments: S89Assignment[];
  loading: boolean;
  onGenerateS89: () => void;
}

export function S89AssignmentsSection({
  extractedAssignments,
  loading,
  onGenerateS89,
}: S89AssignmentsSectionProps) {
  const styles = useThemedStyles(rawStyles);
  const { theme } = useSekundoTheme();
  const c = theme.colors;
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>
        FICHAS INDIVIDUAIS 4-UP ({extractedAssignments.length} DETECTADAS)
      </Text>
      {extractedAssignments.length === 0 ? (
        <View style={styles.emptyBox}>
          <Text style={styles.emptyText}>
            Nenhuma designação com nome preenchido encontrada na árvore.
          </Text>
        </View>
      ) : (
        extractedAssignments.slice(0, 12).map((a, idx) => (
          <View key={idx} style={styles.assignmentPreviewRow}>
            <View style={styles.badgeQuadrant}>
              <Text style={styles.badgeQuadrantText}>Via {idx + 1}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.assigneeName}>
                {a.studentName}
                {a.assistantName ? ` / ${a.assistantName}` : ''}
              </Text>
              <Text style={styles.assigneeMeta}>
                {a.partTitle} • {a.date} • {a.roomOrHall}
              </Text>
            </View>
          </View>
        ))
      )}

      <View style={styles.actionContainer}>
        {loading ? (
          <ActivityIndicator size="large" color={c.accent} />
        ) : (
          <Pressable
            onPress={onGenerateS89}
            style={[styles.generateButton, { backgroundColor: c.accent }]}
          >
            <Text style={[styles.generateButtonText, { color: c.accentInk }]}>
              ⚡ Compilar e Baixar PDF 4-Up (Cartões Individuais)
            </Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const rawStyles = StyleSheet.create({
  section: { marginBottom: 24 },
  sectionTitle: { fontSize: 12, fontWeight: '700', color: '#6B7A90', letterSpacing: 1, marginBottom: 10 },
  boardHeaderRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, marginBottom: 12, flexWrap: 'wrap' },
  helperSub: { fontSize: 12, lineHeight: 18 },
  subtleChip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, borderWidth: 1 },
  subtleChipText: { fontSize: 12, fontWeight: '700' },
  configCard: { borderRadius: 12, borderWidth: 1, padding: 14, gap: 12, marginBottom: 14 },
  templateGalleryGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tplMiniCard: { flexDirection: 'row', alignItems: 'center', gap: 10, width: '31.8%', minWidth: 230, flexGrow: 1, padding: 10, borderRadius: 10 },
  tplMiniSheet: { width: 38, height: 50, borderRadius: 4, overflow: 'hidden', padding: 3, gap: 3 },
  tplMiniHdr: { height: 11, borderRadius: 1 },
  tplMiniGrp: { height: 6, borderLeftWidth: 3, borderRadius: 1 },
  tplMiniLine: { height: 3, backgroundColor: '#CBD5E1', borderRadius: 1, opacity: 0.7 },
  tplMiniName: { fontSize: 12.5, fontWeight: '800' },
  tplMiniTag: { fontSize: 10.5, lineHeight: 14, marginTop: 1 },
  tplMiniFmt: { fontSize: 9.5, fontWeight: '700', marginTop: 3 },
  controlsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  controlGroup: { gap: 6 },
  fieldMiniLabel: { fontSize: 10, fontWeight: '700', letterSpacing: 0.7 },
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  togglePill: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, borderWidth: 1 },
  togglePillText: { fontSize: 11.5, fontWeight: '700' },
  headerGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  headerInputCol: { flex: 1, minWidth: 210, gap: 4 },
  boardInput: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, fontSize: 13 },
  boardActionsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 20 },
  primaryCtaBtn: { flex: 1, minWidth: 220, paddingVertical: 13, paddingHorizontal: 16, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  secondaryCtaBtn: { flex: 1, minWidth: 190, paddingVertical: 13, paddingHorizontal: 16, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  primaryCtaText: { fontSize: 13.5, fontWeight: '800', textAlign: 'center' },
  outlineCtaBtn: { flex: 1, minWidth: 185, paddingVertical: 11, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  outlineCtaText: { fontSize: 12.5, fontWeight: '700', textAlign: 'center' },
  listHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, gap: 10 },
  addSlotBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, borderWidth: 1 },
  addSlotBtnText: { fontSize: 12, fontWeight: '700' },
  editableList: { gap: 8 },
  boardEditRow: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderRadius: 10, borderWidth: 1 },
  rowIdxBadge: { paddingHorizontal: 7, paddingVertical: 4, borderRadius: 6, minWidth: 34, alignItems: 'center' },
  rowIdxText: { fontSize: 11, fontWeight: '800' },
  rowInputsWrap: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  inlineInput: { flex: 1, minWidth: 135, borderWidth: 1, borderRadius: 7, paddingHorizontal: 8, paddingVertical: 6, fontSize: 12 },
  inlineInputWide: { minWidth: 190, flex: 1.5 },
  inlineInputSm: { minWidth: 105, flex: 0.7 },
  removeRowBtn: { width: 28, height: 28, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  uploadDropZone: { backgroundColor: '#121722', borderWidth: 2, borderColor: 'rgba(59, 130, 246, 0.4)', borderStyle: 'dashed', borderRadius: 12, padding: 24, alignItems: 'center', justifyContent: 'center', gap: 8 },
  uploadIcon: { fontSize: 32 },
  uploadTitle: { color: '#F0F4F8', fontSize: 15, fontWeight: '700' },
  uploadDesc: { color: '#8A99AD', fontSize: 12, textAlign: 'center' },
  recognitionCard: { marginTop: 16, backgroundColor: '#161D2B', borderRadius: 12, borderWidth: 1, borderColor: '#242F45', padding: 18, gap: 14 },
  recognitionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: 'rgba(255, 255, 255, 0.06)', paddingBottom: 12 },
  recognitionTitle: { color: '#F0F4F8', fontSize: 16, fontWeight: '800' },
  recognitionSub: { color: '#8A99AD', fontSize: 11, marginTop: 2 },
  confidenceBadge: { backgroundColor: 'rgba(16, 185, 129, 0.15)', borderWidth: 1, borderColor: '#10B981', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 6 },
  confidenceBadgeText: { color: '#34D399', fontSize: 12, fontWeight: '800' },
  mappingList: { gap: 8 },
  mappingListHeader: { color: '#6B7A90', fontSize: 11, fontWeight: '700', letterSpacing: 0.8 },
  mappingRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: '#121722', padding: 10, borderRadius: 8, borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.05)' },
  fieldIdText: { color: '#F0F4F8', fontSize: 13, fontWeight: '700' },
  mappedAttrText: { color: '#8A99AD', fontSize: 11, marginTop: 2 },
  mappingRight: { alignItems: 'flex-end', gap: 4 },
  confidencePill: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
  pillHigh: { backgroundColor: 'rgba(16, 185, 129, 0.2)' },
  pillMedium: { backgroundColor: 'rgba(245, 158, 11, 0.2)' },
  confidencePillText: { color: '#F0F4F8', fontSize: 10, fontWeight: '700' },
  samplePreviewText: { color: '#6B7A90', fontSize: 11, fontStyle: 'italic', maxWidth: 160 },
  mergeBtn: { flex: 1, padding: 10, borderRadius: 8, borderWidth: 1, borderColor: '#242F45', backgroundColor: '#121722', alignItems: 'center' },
  mergeBtnSampleActive: { borderColor: '#FFB800', backgroundColor: 'rgba(255, 184, 0, 0.14)' },
  mergeBtnAllActive: { borderColor: '#10B981', backgroundColor: 'rgba(16, 185, 129, 0.14)' },
  fillCustomBtn: { backgroundColor: '#10B981', paddingVertical: 12, paddingHorizontal: 20, borderRadius: 8, alignItems: 'center', marginTop: 6 },
  fillCustomBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  emptyBox: { padding: 20, backgroundColor: '#121722', borderRadius: 8, borderWidth: 1, borderColor: '#1E2638', alignItems: 'center' },
  emptyText: { color: '#6B7A90', fontSize: 13, textAlign: 'center' },
  assignmentPreviewRow: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#121722', padding: 12, borderRadius: 8, borderWidth: 1, borderColor: '#1E2638', marginBottom: 8 },
  badgeQuadrant: { backgroundColor: 'rgba(255, 184, 0, 0.15)', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 4 },
  badgeQuadrantText: { color: '#FFB800', fontSize: 11, fontWeight: '700' },
  assigneeName: { color: '#F0F4F8', fontSize: 14, fontWeight: '600' },
  assigneeMeta: { color: '#8A99AD', fontSize: 12, marginTop: 2 },
  actionContainer: { marginTop: 12, alignItems: 'center' },
  generateButton: { backgroundColor: '#2563EB', paddingVertical: 14, paddingHorizontal: 28, borderRadius: 10, alignItems: 'center', width: '100%' },
  generateButtonText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700', textAlign: 'center' },
});
