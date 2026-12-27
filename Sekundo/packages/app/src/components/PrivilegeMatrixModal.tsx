import React, { useState, useMemo } from 'react';
import {
  Modal,
  View,
  Text,
  Pressable,
  TextInput,
  ScrollView,
  StyleSheet,
  Platform,
  Linking,
} from 'react-native';
import {
  type ParticipantProfile,
  type ParticipantCategory,
  type ParticipantRoleTier,
  type ParticipantStatusFlag,
  type CapabilityDomainId,
  type CapabilityKey,
  ROLE_TIER_LABELS,
  STATUS_FLAG_LABELS,
  ensureParticipantPrivilegeMatrix,
  deriveSummaryTagsFromCapabilities,
  filterParticipantsByMatrixCriteria,
  buildPresetCapabilities,
  getEffectiveCapabilityColumns,
  normalizeWhatsAppPhone,
  formatWhatsAppPhoneDisplay,
  buildWhatsAppUrl,
} from '@sekundo/core';
import { useThemedStyles } from '../theme/useThemedStyles';
import { useSekundoTheme } from '../theme/ThemeContext';
import { SekundoButton } from './ui/kit';

export interface PrivilegeMatrixModalProps {
  visible: boolean;
  onClose: () => void;
  participants: ParticipantProfile[];
  onChangeParticipants: (updated: ParticipantProfile[]) => void;
  onAutoAssignCurrentWeek?: (strictSameCategoryPairing: boolean) => void;
  onAutoAssignAllWeeks?: (strictSameCategoryPairing: boolean) => void;
  lastAutoAssignSummaryText?: string | null;
  readOnly?: boolean;
}

export function PrivilegeMatrixModal({
  visible,
  onClose,
  participants,
  onChangeParticipants,
  onAutoAssignCurrentWeek,
  onAutoAssignAllWeeks,
  lastAutoAssignSummaryText,
  readOnly = false,
}: PrivilegeMatrixModalProps) {
  const styles = useThemedStyles(rawStyles);
  const { theme } = useSekundoTheme();
  const [selectedCategory, setSelectedCategory] = useState<ParticipantCategory | 'ALL'>('ALL');
  const [selectedRoleTier, setSelectedRoleTier] = useState<ParticipantRoleTier | 'ALL'>('ALL');
  const [selectedStatusFlag, setSelectedStatusFlag] = useState<ParticipantStatusFlag | 'ALL'>('ALL');
  const [selectedGroup, setSelectedGroup] = useState<string>('ALL');
  const [selectedDomain, setSelectedDomain] = useState<CapabilityDomainId | 'ALL'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [strictSameCategoryPairing, setStrictSameCategoryPairing] = useState(true);

  // Click-to-reveal panels (Icon-Only principle)
  const [showAddUserBar, setShowAddUserBar] = useState(false);
  const [showAddPrivilegeBar, setShowAddPrivilegeBar] = useState(false);
  const [showFilterBar, setShowFilterBar] = useState(false);

  const [newUserName, setNewUserName] = useState('');
  const [newUserPhone, setNewUserPhone] = useState('');
  const [newUserGroup, setNewUserGroup] = useState('Grupo 1');
  const [newUserCategory, setNewUserCategory] = useState<ParticipantCategory>('perfil_a');
  const [newUserTier, setNewUserTier] = useState<ParticipantRoleTier>('operador_base');
  const [newUserPin, setNewUserPin] = useState('');
  const [newUserAdminSeal, setNewUserAdminSeal] = useState(false);
  const [newPrivilegeName, setNewPrivilegeName] = useState('');
  const [extraCustomKeys, setExtraCustomKeys] = useState<string[]>([]);

  const normalizedParticipants = useMemo(
    () => participants.map((p, idx) => ensureParticipantPrivilegeMatrix(p, idx)),
    [participants]
  );

  const adminSealCount = useMemo(
    () => normalizedParticipants.filter((p) => Boolean(p.hasAdminSeal)).length,
    [normalizedParticipants]
  );

  const whatsappCount = useMemo(
    () => normalizedParticipants.filter((p) => normalizeWhatsAppPhone(p.phone).length >= 10).length,
    [normalizedParticipants]
  );

  const allEffectiveColumns = useMemo(
    () => getEffectiveCapabilityColumns(normalizedParticipants, extraCustomKeys),
    [normalizedParticipants, extraCustomKeys]
  );

  const customColumnsCount = useMemo(
    () => allEffectiveColumns.filter((c) => c.domainId === 'custom_csv').length,
    [allEffectiveColumns]
  );

  const domainTabs = useMemo(() => {
    const base: Array<{ id: CapabilityDomainId | 'ALL'; icon: string; label: string; color: string }> = [
      { id: 'ALL', icon: '🌐', label: `Todos (${allEffectiveColumns.length})`, color: '#6366F1' },
      { id: 'coordenacao_abertura', icon: '🎙️', label: '1. Coord.', color: '#2563EB' },
      { id: 'bloco_analitico', icon: '📊', label: '2. Bloco 1', color: '#0D9488' },
      { id: 'bloco_praticas_duplas', icon: '🤝', label: '3. Bloco 2', color: '#D97706' },
      { id: 'bloco_operacional_sintese', icon: '⚙️', label: '4. Bloco 3', color: '#BE123C' },
      { id: 'logistica_plenaria_campo', icon: '🔊', label: '5. Logística', color: '#16A34A' },
    ];
    if (customColumnsCount > 0) {
      base.push({
        id: 'custom_csv',
        icon: '✨',
        label: `6. Planilha (${customColumnsCount})`,
        color: '#EC4899',
      });
    }
    return base;
  }, [allEffectiveColumns.length, customColumnsCount]);

  const filteredParticipants = useMemo(() => {
    return filterParticipantsByMatrixCriteria(normalizedParticipants, {
      categories: selectedCategory === 'ALL' ? undefined : [selectedCategory],
      roleTiers: selectedRoleTier === 'ALL' ? undefined : [selectedRoleTier],
      statusFlags: selectedStatusFlag === 'ALL' ? undefined : [selectedStatusFlag],
      groupTag: selectedGroup,
      searchQuery,
    });
  }, [
    normalizedParticipants,
    selectedCategory,
    selectedRoleTier,
    selectedStatusFlag,
    selectedGroup,
    searchQuery,
  ]);

  const visibleColumns = useMemo(() => {
    if (selectedDomain === 'ALL') return allEffectiveColumns;
    const domainFiltered = allEffectiveColumns.filter((c) => c.domainId === selectedDomain);
    // Always keep custom CSV columns visible alongside any selected domain so imported privileges are never hidden
    const customCols = allEffectiveColumns.filter((c) => c.domainId === 'custom_csv');
    if (selectedDomain !== 'custom_csv' && customCols.length > 0) {
      return [...domainFiltered, ...customCols];
    }
    return domainFiltered;
  }, [allEffectiveColumns, selectedDomain]);

  const handleToggleCapability = (participantId: string, capKey: CapabilityKey) => {
    if (readOnly) return;
    const updated = normalizedParticipants.map((p) => {
      if (p.id !== participantId) return p;
      const nextCaps: Record<string, boolean> = {
        ...(p.capabilities || {}),
        [capKey]: !p.capabilities?.[capKey],
      };
      const nextTags = deriveSummaryTagsFromCapabilities(nextCaps, p.roleTier);
      return {
        ...p,
        capabilities: nextCaps,
        capabilityTags: nextTags,
        preserveExplicitCapabilities: true,
      };
    });
    onChangeParticipants(updated);
  };

  const handleToggleAdminSeal = (participantId: string) => {
    if (readOnly) return;
    const updated = normalizedParticipants.map((p) => {
      if (p.id !== participantId) return p;
      return {
        ...p,
        hasAdminSeal: !p.hasAdminSeal,
        preserveExplicitCapabilities: true,
      };
    });
    onChangeParticipants(updated);
  };

  const handleChangePin = (participantId: string, pinText: string) => {
    if (readOnly) return;
    const cleaned = pinText.replace(/[^0-9a-zA-Z]/g, '').slice(0, 8);
    const updated = normalizedParticipants.map((p) => {
      if (p.id !== participantId) return p;
      return {
        ...p,
        accessPin: cleaned,
        preserveExplicitCapabilities: true,
      };
    });
    onChangeParticipants(updated);
  };

  const handleChangePhone = (participantId: string, rawText: string) => {
    if (readOnly) return;
    const cleaned = rawText.replace(/[^0-9+\-() ]/g, '').slice(0, 22);
    const updated = normalizedParticipants.map((p) => {
      if (p.id !== participantId) return p;
      return {
        ...p,
        phone: cleaned || undefined,
        preserveExplicitCapabilities: true,
      };
    });
    onChangeParticipants(updated);
  };

  const handleBlurNormalizePhone = (participantId: string) => {
    if (readOnly) return;
    const updated = normalizedParticipants.map((p) => {
      if (p.id !== participantId) return p;
      const norm = normalizeWhatsAppPhone(p.phone);
      return {
        ...p,
        phone: norm || (p.phone?.trim() ? p.phone.trim() : undefined),
        preserveExplicitCapabilities: true,
      };
    });
    onChangeParticipants(updated);
  };

  const handleOpenQuickWhatsApp = (p: ParticipantProfile) => {
    const e164 = normalizeWhatsAppPhone(p.phone);
    if (!e164) return;
    const url = buildWhatsAppUrl(`Olá, ${p.name}! 👋`, e164);
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.open(url, '_blank', 'noopener,noreferrer');
    } else {
      Linking.openURL(url);
    }
  };

  const handleToggleRoleTier = (participantId: string) => {
    if (readOnly) return;
    const order: ParticipantRoleTier[] = [
      'operador_base',
      'assistente_tecnico',
      'coordenador_senior',
    ];
    const updated = normalizedParticipants.map((p, idx) => {
      if (p.id !== participantId) return p;
      const currentIdx = order.indexOf(p.roleTier || 'operador_base');
      const nextTier = order[(currentIdx + 1) % order.length];
      const nextCaps = p.preserveExplicitCapabilities
        ? { ...(p.capabilities || {}) }
        : buildPresetCapabilities(p.profileCategory || 'perfil_a', nextTier, idx);
      return {
        ...p,
        roleTier: nextTier,
        capabilities: nextCaps,
        capabilityTags: deriveSummaryTagsFromCapabilities(nextCaps, nextTier),
      };
    });
    onChangeParticipants(updated);
  };

  const handleCreateUser = () => {
    if (readOnly) return;
    const cleanName = newUserName.trim() || `Participante ${normalizedParticipants.length + 1}`;
    const newId = `p-${Date.now().toString().slice(-4)}`;
    const caps = buildPresetCapabilities(
      newUserCategory,
      newUserTier,
      normalizedParticipants.length
    );
    // Ensure custom keys exist as false by default on new user
    for (const col of allEffectiveColumns) {
      if (!(col.key in caps)) {
        (caps as Record<string, boolean>)[col.key] = false;
      }
    }
    const defaultPin =
      newUserPin.trim() || String(1001 + (normalizedParticipants.length % 8999));
    const normalizedNewPhone = normalizeWhatsAppPhone(newUserPhone);
    const created: ParticipantProfile = {
      id: newId,
      name: cleanName,
      groupTag: newUserGroup,
      ...(normalizedNewPhone || newUserPhone.trim()
        ? { phone: normalizedNewPhone || newUserPhone.trim() }
        : {}),
      profileCategory: newUserCategory,
      roleTier: newUserTier,
      statusFlags: ['integral_regular', 'recem_designado'],
      capabilities: caps,
      capabilityTags: deriveSummaryTagsFromCapabilities(caps, newUserTier),
      assignmentCount: 0,
      lastAssignedIsoDate: '',
      active: true,
      hasAdminSeal: newUserAdminSeal,
      accessPin: defaultPin,
      preserveExplicitCapabilities: true,
    };
    onChangeParticipants([...normalizedParticipants, created]);
    setNewUserName('');
    setNewUserPhone('');
    setNewUserPin('');
    setNewUserAdminSeal(false);
    setShowAddUserBar(false);
  };

  const handleCreateCustomPrivilege = () => {
    if (readOnly) return;
    const cleanKey = newPrivilegeName.trim();
    if (!cleanKey) return;
    setExtraCustomKeys((prev) => (prev.includes(cleanKey) ? prev : [...prev, cleanKey]));
    const updated = normalizedParticipants.map((p) => ({
      ...p,
      capabilities: {
        ...(p.capabilities || {}),
        [cleanKey]: Boolean(p.capabilities?.[cleanKey]),
      },
      preserveExplicitCapabilities: true,
    }));
    onChangeParticipants(updated);
    setNewPrivilegeName('');
    setShowAddPrivilegeBar(false);
  };

  const handleResetRotationLedger = () => {
    if (readOnly) return;
    const reset = normalizedParticipants.map((p) => ({
      ...p,
      assignmentCount: 0,
      lastAssignedIsoDate: '',
      lastPartnerId: undefined,
    }));
    onChangeParticipants(reset);
  };

  const webTitle = (title: string) => (Platform.OS === 'web' ? ({ title } as any) : {});

  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.cadModalContainer}>
          {/* Top Compact Icon-Only CAD Ribbon */}
          <View style={styles.topRibbon}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 }}>
              <Text style={styles.modalTitle}>🛡️ PRIVILÉGIOS</Text>
              <View style={styles.countPill}>
                <Text style={styles.countPillText}>
                  {filteredParticipants.length}/{normalizedParticipants.length} 👤 • 📱{' '}
                  {whatsappCount} WPP • 👑 {adminSealCount} Admin • {allEffectiveColumns.length} col
                </Text>
              </View>
              {readOnly && (
                <View style={[styles.countPill, { borderColor: '#38BDF8', backgroundColor: '#0C4A6E' }]}>
                  <Text style={[styles.countPillText, { color: '#BAE6FD' }]}>
                    👁️ SOMENTE CONSULTA
                  </Text>
                </View>
              )}
            </View>

            <View style={styles.topActionsRow}>
              <SekundoButton
                testID="priv-modal-btn-search"
                size="sm"
                variant={showFilterBar ? 'primary' : 'secondary'}
                icon="search"
                label="Filtrar"
                accessibilityLabel="Filtrar Usuários"
                onPress={() => setShowFilterBar((prev) => !prev)}
              />

              {!readOnly && (
                <>
                  <SekundoButton
                    testID="priv-modal-btn-add-user"
                    size="sm"
                    variant={showAddUserBar ? 'primary' : 'secondary'}
                    icon="plus"
                    label="Novo"
                    accessibilityLabel="Novo Usuário"
                    onPress={() => {
                      setShowAddUserBar((prev) => !prev);
                      setShowAddPrivilegeBar(false);
                    }}
                  />

                  <SekundoButton
                    testID="priv-modal-btn-add-priv"
                    size="sm"
                    variant={showAddPrivilegeBar ? 'primary' : 'secondary'}
                    icon="sliders"
                    label="Coluna"
                    accessibilityLabel="Novo Privilégio Customizado"
                    onPress={() => {
                      setShowAddPrivilegeBar((prev) => !prev);
                      setShowAddUserBar(false);
                    }}
                  />

                  <SekundoButton
                    testID="priv-modal-btn-pairing"
                    size="sm"
                    variant={strictSameCategoryPairing ? 'primary' : 'secondary'}
                    icon="link"
                    label={strictSameCategoryPairing ? 'Duplas' : 'Livre'}
                    accessibilityLabel={
                      strictSameCategoryPairing ? 'Duplas: Mesma Grade' : 'Duplas: Misto Livre'
                    }
                    onPress={() => setStrictSameCategoryPairing((prev) => !prev)}
                  />

                  {onAutoAssignCurrentWeek && (
                    <SekundoButton
                      testID="priv-modal-btn-auto-week"
                      size="sm"
                      variant="success"
                      icon="sparkles"
                      label="Semana"
                      accessibilityLabel="Auto-Designar Semana"
                      onPress={() => onAutoAssignCurrentWeek(strictSameCategoryPairing)}
                    />
                  )}

                  {onAutoAssignAllWeeks && (
                    <SekundoButton
                      testID="priv-modal-btn-auto-all"
                      size="sm"
                      variant="primary"
                      icon="calendar"
                      label="Todas"
                      accessibilityLabel="Auto-Designar Todas as Semanas"
                      onPress={() => onAutoAssignAllWeeks(strictSameCategoryPairing)}
                    />
                  )}

                  <SekundoButton
                    testID="priv-modal-btn-reset"
                    size="sm"
                    variant="secondary"
                    icon="undo"
                    label="Zerar"
                    accessibilityLabel="Zerar Rotação"
                    onPress={handleResetRotationLedger}
                  />
                </>
              )}

              <SekundoButton
                testID="priv-modal-btn-close"
                size="sm"
                variant="danger"
                icon="close"
                label="Fechar"
                accessibilityLabel="Fechar"
                onPress={onClose}
              />
            </View>
          </View>

          {lastAutoAssignSummaryText ? (
            <View style={styles.summaryBanner}>
              <Text style={styles.summaryBannerText}>{lastAutoAssignSummaryText}</Text>
            </View>
          ) : null}

          {/* Click-to-Reveal: Add New User Strip */}
          {showAddUserBar && !readOnly && (
            <View style={styles.addUserStrip}>
              <TextInput
                style={styles.addUserInput}
                placeholder="Nome completo do participante..."
                placeholderTextColor="#64748B"
                value={newUserName}
                onChangeText={setNewUserName}
              />
              <TextInput
                testID="priv-new-user-phone"
                style={[styles.addUserInput, { minWidth: 145, maxWidth: 185 }]}
                placeholder="📱 WhatsApp (ex: 41999998888)"
                placeholderTextColor="#64748B"
                value={newUserPhone}
                onChangeText={setNewUserPhone}
                keyboardType="phone-pad"
              />
              <TextInput
                style={[styles.addUserInput, { minWidth: 80, maxWidth: 100 }]}
                placeholder="🔑 PIN (ex: 1025)"
                placeholderTextColor="#64748B"
                value={newUserPin}
                onChangeText={setNewUserPin}
                maxLength={8}
              />
              {(['Grupo 1', 'Grupo 2', 'Grupo 3'] as const).map((g) => (
                <Pressable
                  key={g}
                  style={[styles.filterChip, newUserGroup === g && styles.filterChipActive]}
                  onPress={() => setNewUserGroup(g)}
                >
                  <Text style={styles.filterChipText}>{g}</Text>
                </Pressable>
              ))}
              {(['perfil_a', 'perfil_b'] as const).map((cat) => (
                <Pressable
                  key={cat}
                  style={[styles.filterChip, newUserCategory === cat && styles.filterChipActive]}
                  onPress={() => setNewUserCategory(cat)}
                >
                  <Text style={styles.filterChipText}>
                    {cat === 'perfil_a' ? 'A' : 'B'}
                  </Text>
                </Pressable>
              ))}
              <Pressable
                style={[
                  styles.filterChip,
                  newUserAdminSeal && { backgroundColor: '#78350F', borderColor: '#F59E0B' },
                ]}
                onPress={() => setNewUserAdminSeal((prev) => !prev)}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    newUserAdminSeal && { color: '#FDE68A', fontWeight: '800' },
                  ]}
                >
                  {newUserAdminSeal ? '👑 Selo Admin' : '👁️ Consulta'}
                </Text>
              </Pressable>
              <SekundoButton
                size="sm"
                variant="success"
                icon="check"
                label="Salvar"
                onPress={handleCreateUser}
              />
            </View>
          )}

          {/* Click-to-Reveal: Add New Custom Privilege Strip */}
          {showAddPrivilegeBar && (
            <View style={styles.addUserStrip}>
              <TextInput
                style={styles.addUserInput}
                placeholder="Nome de qualquer privilégio (ex: Som_HD, Indicador_B)..."
                placeholderTextColor="#64748B"
                value={newPrivilegeName}
                onChangeText={setNewPrivilegeName}
              />
              <Pressable
                style={[styles.cadBtn, styles.cadBtnEmerald]}
                onPress={handleCreateCustomPrivilege}
              >
                <Text style={[styles.cadBtnText, { color: '#ECFDF5' }]}>🏷️ Criar</Text>
              </Pressable>
            </View>
          )}

          {/* Click-to-Reveal: Multi-Facet Filter Bar */}
          {showFilterBar && (
            <View style={styles.filterRibbon}>
              <TextInput
                style={styles.searchInput}
                placeholder="🔍 Nome/Grupo..."
                placeholderTextColor="#64748B"
                value={searchQuery}
                onChangeText={setSearchQuery}
              />

              {(['ALL', 'perfil_a', 'perfil_b'] as const).map((cat) => (
                <Pressable
                  key={cat}
                  style={[styles.filterChip, selectedCategory === cat && styles.filterChipActive]}
                  onPress={() => setSelectedCategory(cat)}
                >
                  <Text style={styles.filterChipText}>
                    {cat === 'ALL' ? 'Grades' : cat === 'perfil_a' ? 'Grade A' : 'Grade B'}
                  </Text>
                </Pressable>
              ))}

              {(
                ['ALL', 'coordenador_senior', 'assistente_tecnico', 'operador_base'] as const
              ).map((tier) => (
                <Pressable
                  key={tier}
                  style={[styles.filterChip, selectedRoleTier === tier && styles.filterChipActive]}
                  onPress={() => setSelectedRoleTier(tier)}
                >
                  <Text style={styles.filterChipText}>
                    {tier === 'ALL' ? 'Escalões' : ROLE_TIER_LABELS[tier]}
                  </Text>
                </Pressable>
              ))}

              {(['ALL', 'Grupo 1', 'Grupo 2', 'Grupo 3'] as const).map((grp) => (
                <Pressable
                  key={grp}
                  style={[styles.filterChip, selectedGroup === grp && styles.filterChipActive]}
                  onPress={() => setSelectedGroup(grp)}
                >
                  <Text style={styles.filterChipText}>
                    {grp === 'ALL' ? 'Grupos' : grp}
                  </Text>
                </Pressable>
              ))}

              {(
                [
                  'ALL',
                  'integral_regular',
                  'integral_continuo',
                  'capacitador',
                  'em_qualificacao',
                  'recem_designado',
                ] as const
              ).map((st) => (
                <Pressable
                  key={st}
                  style={[styles.filterChip, selectedStatusFlag === st && styles.filterChipActive]}
                  onPress={() => setSelectedStatusFlag(st)}
                >
                  <Text style={styles.filterChipText}>
                    {st === 'ALL' ? 'Status' : STATUS_FLAG_LABELS[st]}
                  </Text>
                </Pressable>
              ))}
            </View>
          )}

          {/* Compact Domain Selector Tabs */}
          <View style={styles.domainRibbon}>
            {domainTabs.map((tab) => {
              const active = selectedDomain === tab.id;
              return (
                <Pressable
                  key={tab.id}
                  style={[
                    styles.domainTab,
                    active && { backgroundColor: tab.color, borderColor: '#F8FAFC' },
                  ]}
                  onPress={() => setSelectedDomain(tab.id)}
                >
                  <Text style={[styles.domainTabText, active && { color: '#FFFFFF' }]}>
                    {tab.icon} {tab.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* Matrix Grid Area */}
          <ScrollView horizontal style={{ flex: 1 }} contentContainerStyle={{ minWidth: '100%' }}>
            <View style={{ flex: 1 }}>
              {/* Sticky Column Headers */}
              <View style={styles.matrixHeaderRow}>
                <View style={styles.participantNameCol}>
                  <Text style={styles.matrixHeaderCellText}>USUÁRIO / GRUPO</Text>
                </View>
                <View style={styles.whatsappCol}>
                  <Text style={[styles.matrixHeaderCellText, { color: '#34D399' }]}>
                    📱 WHATSAPP
                  </Text>
                </View>
                <View style={styles.adminSealCol}>
                  <Text style={[styles.matrixHeaderCellText, { color: '#FDE68A' }]}>
                    👑 SELO ADMIN
                  </Text>
                </View>
                <View style={styles.pinCol}>
                  <Text style={[styles.matrixHeaderCellText, { color: '#93C5FD' }]}>🔑 PIN</Text>
                </View>
                <View style={styles.tierCol}>
                  <Text style={styles.matrixHeaderCellText}>ESCALÃO</Text>
                </View>
                <View style={styles.rotationCol}>
                  <Text style={styles.matrixHeaderCellText}>ROT.</Text>
                </View>
                {visibleColumns.map((col) => (
                  <View
                    key={col.key}
                    style={[styles.capColHeader, { borderTopColor: col.accentColor }]}
                  >
                    <Text style={styles.capColHeaderText} numberOfLines={2}>
                      {col.shortLabel}
                    </Text>
                  </View>
                ))}
              </View>

              {/* Participant Rows */}
              <ScrollView style={{ flex: 1 }}>
                {filteredParticipants.map((p, rowIdx) => (
                  <View
                    key={p.id}
                    style={[
                      styles.matrixRow,
                      rowIdx % 2 === 1 && { backgroundColor: theme.colors.surfaceMuted },
                    ]}
                  >
                    <View style={styles.participantNameCol}>
                      <Text style={styles.participantNameText} numberOfLines={1}>
                        {p.name}
                      </Text>
                      <Text style={styles.participantMetaText}>
                        {p.groupTag} • {p.profileCategory === 'perfil_b' ? 'Grade B' : 'Grade A'}
                      </Text>
                    </View>

                    <View style={styles.whatsappCol}>
                      {readOnly ? (
                        <Text style={styles.whatsappReadText} numberOfLines={1}>
                          {formatWhatsAppPhoneDisplay(p.phone) || '—'}
                        </Text>
                      ) : (
                        <View style={styles.whatsappInputRow}>
                          <TextInput
                            testID={`priv-phone-${p.id}`}
                            style={styles.whatsappInput}
                            value={p.phone || ''}
                            onChangeText={(txt) => handleChangePhone(p.id, txt)}
                            onBlur={() => handleBlurNormalizePhone(p.id)}
                            placeholder="55 41 99999-8888"
                            placeholderTextColor="#475569"
                            keyboardType="phone-pad"
                          />
                          {normalizeWhatsAppPhone(p.phone).length >= 10 && (
                            <Pressable
                              accessibilityLabel={`Abrir WhatsApp de ${p.name}`}
                              onPress={() => handleOpenQuickWhatsApp(p)}
                              style={styles.whatsappPingBtn}
                            >
                              <Text style={{ fontSize: 11 }}>📲</Text>
                            </Pressable>
                          )}
                        </View>
                      )}
                    </View>

                    <Pressable
                      testID={`priv-admin-seal-${p.id}`}
                      style={styles.adminSealCol}
                      onPress={() => handleToggleAdminSeal(p.id)}
                    >
                      <View
                        style={[
                          styles.adminSealPill,
                          p.hasAdminSeal
                            ? styles.adminSealPillActive
                            : styles.adminSealPillViewer,
                        ]}
                      >
                        <Text
                          style={[
                            styles.adminSealPillText,
                            p.hasAdminSeal
                              ? { color: '#FDE68A' }
                              : { color: '#94A3B8' },
                          ]}
                          numberOfLines={1}
                        >
                          {p.hasAdminSeal ? '👑 ADMIN' : '👁️ Consulta'}
                        </Text>
                      </View>
                    </Pressable>

                    <View style={styles.pinCol}>
                      {readOnly ? (
                        <Text style={styles.pinMaskedText}>🔒 ••••</Text>
                      ) : (
                        <TextInput
                          testID={`priv-pin-${p.id}`}
                          style={styles.pinInput}
                          value={p.accessPin || ''}
                          onChangeText={(txt) => handleChangePin(p.id, txt)}
                          placeholder="PIN"
                          placeholderTextColor="#475569"
                          maxLength={8}
                        />
                      )}
                    </View>

                    <Pressable
                      style={styles.tierCol}
                      onPress={() => handleToggleRoleTier(p.id)}
                    >
                      <Text style={styles.tierBadgeText} numberOfLines={1}>
                        {ROLE_TIER_LABELS[p.roleTier || 'operador_base']} {readOnly ? '' : '↻'}
                      </Text>
                    </Pressable>

                    <View style={styles.rotationCol}>
                      <Text style={styles.rotationText}>
                        {p.assignmentCount ?? 0}x
                      </Text>
                      <Text style={styles.rotationDateText} numberOfLines={1}>
                        {p.lastAssignedIsoDate ? p.lastAssignedIsoDate.slice(5) : 'Livre'}
                      </Text>
                    </View>

                    {visibleColumns.map((col) => {
                      const enabled = Boolean(p.capabilities?.[col.key]);
                      return (
                        <Pressable
                          key={col.key}
                          testID={`priv-cell-${p.id}-${col.key}`}
                          style={[
                            styles.capCell,
                            enabled && {
                              backgroundColor: `${col.accentColor}33`,
                              borderColor: col.accentColor,
                            },
                          ]}
                          onPress={() => handleToggleCapability(p.id, col.key)}
                        >
                          <Text
                            style={[
                              styles.capCellCheck,
                              enabled ? { color: '#38BDF8' } : { color: '#334155' },
                            ]}
                          >
                            {enabled ? '☑' : '☐'}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                ))}
              </ScrollView>
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const rawStyles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.88)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 6,
  },
  cadModalContainer: {
    width: '100%',
    maxWidth: 1260,
    height: '94%',
    backgroundColor: '#090D16',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#1E293B',
    overflow: 'hidden',
  },
  topRibbon: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 7,
    backgroundColor: '#0F172A',
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
    gap: 6,
  },
  modalTitle: {
    color: '#F8FAFC',
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  countPill: {
    backgroundColor: '#1E293B',
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderWidth: 1,
    borderColor: '#334155',
  },
  countPillText: {
    color: '#94A3B8',
    fontSize: 10,
    fontWeight: '700',
  },
  topActionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
  },
  iconActionBtn: {
    width: 34,
    height: 34,
    borderRadius: 7,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconActionGlyph: {
    fontSize: 15,
    color: '#F8FAFC',
  },
  cadBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
  },
  cadBtnActive: {
    backgroundColor: '#1D4ED8',
    borderColor: '#60A5FA',
  },
  cadBtnEmerald: {
    backgroundColor: '#059669',
    borderColor: '#34D399',
  },
  cadBtnGold: {
    backgroundColor: '#F59E0B',
    borderColor: '#FDE68A',
  },
  cadBtnDanger: {
    backgroundColor: '#450A0A',
    borderColor: '#EF4444',
  },
  cadBtnText: {
    color: '#E2E8F0',
    fontSize: 11,
    fontWeight: '700',
  },
  summaryBanner: {
    backgroundColor: '#064E3B',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderBottomWidth: 1,
    borderBottomColor: '#10B981',
  },
  summaryBannerText: {
    color: '#A7F3D0',
    fontSize: 11,
    fontWeight: '700',
  },
  addUserStrip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    backgroundColor: '#111827',
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
  },
  addUserInput: {
    minWidth: 180,
    flex: 1,
    backgroundColor: '#090D16',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    color: '#F8FAFC',
    fontSize: 12,
  },
  filterRibbon: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: '#0B1120',
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
  },
  searchInput: {
    width: 130,
    backgroundColor: '#090D16',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    color: '#F8FAFC',
    fontSize: 11,
  },
  filterChip: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 5,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
  },
  filterChipActive: {
    backgroundColor: '#2563EB',
    borderColor: '#93C5FD',
  },
  filterChipText: {
    color: '#E2E8F0',
    fontSize: 10,
    fontWeight: '600',
  },
  domainRibbon: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    backgroundColor: '#090D16',
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
  },
  domainTab: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 5,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
  },
  domainTabText: {
    color: '#CBD5E1',
    fontSize: 10.5,
    fontWeight: '700',
  },
  matrixHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1E293B',
    borderBottomWidth: 1,
    borderBottomColor: '#334155',
  },
  matrixHeaderCellText: {
    color: '#94A3B8',
    fontSize: 10,
    fontWeight: '800',
  },
  participantNameCol: {
    width: 165,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRightWidth: 1,
    borderRightColor: '#1E293B',
  },
  whatsappCol: {
    width: 158,
    paddingHorizontal: 5,
    paddingVertical: 4,
    justifyContent: 'center',
    borderRightWidth: 1,
    borderRightColor: '#1E293B',
  },
  whatsappInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  whatsappInput: {
    flex: 1,
    backgroundColor: '#0B1120',
    borderWidth: 1,
    borderColor: '#1E3A2F',
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 3,
    color: '#6EE7B7',
    fontSize: 10.5,
    fontWeight: '700',
  },
  whatsappPingBtn: {
    width: 24,
    height: 24,
    borderRadius: 5,
    backgroundColor: '#065F46',
    alignItems: 'center',
    justifyContent: 'center',
  },
  whatsappReadText: {
    color: '#6EE7B7',
    fontSize: 10,
    fontWeight: '700',
  },
  adminSealCol: {
    width: 102,
    paddingHorizontal: 6,
    paddingVertical: 4,
    alignItems: 'center',
    justifyContent: 'center',
    borderRightWidth: 1,
    borderRightColor: '#1E293B',
  },
  adminSealPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
    width: '100%',
    alignItems: 'center',
  },
  adminSealPillActive: {
    backgroundColor: '#78350F',
    borderColor: '#F59E0B',
  },
  adminSealPillViewer: {
    backgroundColor: '#1E293B',
    borderColor: '#334155',
  },
  adminSealPillText: {
    fontSize: 9.5,
    fontWeight: '800',
  },
  pinCol: {
    width: 72,
    paddingHorizontal: 4,
    paddingVertical: 4,
    alignItems: 'center',
    justifyContent: 'center',
    borderRightWidth: 1,
    borderRightColor: '#1E293B',
  },
  pinInput: {
    width: '100%',
    backgroundColor: '#0B1120',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 4,
    paddingHorizontal: 5,
    paddingVertical: 2,
    color: '#93C5FD',
    fontSize: 10.5,
    fontWeight: '800',
    textAlign: 'center',
  },
  pinMaskedText: {
    color: '#64748B',
    fontSize: 9.5,
    fontWeight: '700',
  },
  tierCol: {
    width: 125,
    paddingHorizontal: 6,
    paddingVertical: 6,
    borderRightWidth: 1,
    borderRightColor: '#1E293B',
  },
  rotationCol: {
    width: 58,
    paddingHorizontal: 4,
    paddingVertical: 6,
    alignItems: 'center',
    borderRightWidth: 1,
    borderRightColor: '#1E293B',
  },
  capColHeader: {
    width: 86,
    height: 38,
    paddingHorizontal: 4,
    justifyContent: 'center',
    alignItems: 'center',
    borderRightWidth: 1,
    borderRightColor: '#334155',
    borderTopWidth: 3,
  },
  capColHeaderText: {
    color: '#F8FAFC',
    fontSize: 9.5,
    fontWeight: '700',
    textAlign: 'center',
  },
  matrixRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
  },
  participantNameText: {
    color: '#F8FAFC',
    fontSize: 11.5,
    fontWeight: '700',
  },
  participantMetaText: {
    color: '#64748B',
    fontSize: 9.5,
  },
  tierBadgeText: {
    color: '#38BDF8',
    fontSize: 10,
    fontWeight: '600',
  },
  rotationText: {
    color: '#FBBF24',
    fontSize: 10.5,
    fontWeight: '800',
  },
  rotationDateText: {
    color: '#64748B',
    fontSize: 9,
  },
  capCell: {
    width: 86,
    height: 36,
    justifyContent: 'center',
    alignItems: 'center',
    borderRightWidth: 1,
    borderRightColor: '#1E293B',
  },
  capCellCheck: {
    fontSize: 14,
    fontWeight: '800',
  },
});
