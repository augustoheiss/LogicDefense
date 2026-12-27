/**
 * Page: p2p-sync
 *
 * Ephemeral WebRTC synchronization panel.
 * Establishes client-to-client P2P data channels to stream historical event archives
 * and open transient chat rooms with zero database presence.
 */

import React, { useState } from 'react';
import { StyleSheet, Text, View, Pressable, TextInput, ActivityIndicator, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { usePeerChat } from '../hooks/usePeerChat';
import { useLocalEvent } from '../hooks/useLocalEvent';
import { useSkeleton } from '../hooks/useSkeleton';
import { ChatRoom } from '../components/chat/ChatRoom';
import * as Clipboard from 'expo-clipboard';
import { useThemedStyles } from '../theme/useThemedStyles';
import { useSekundoTheme } from '../theme/ThemeContext';
import {
  SekundoAppShell,
  SekundoBadge,
  SekundoButton,
  SekundoCard,
  SekundoDataRow,
  SekundoEmptyState,
  SekundoSectionHeader,
} from '../components/ui/kit';

export default function P2PSyncPage() {
  const router = useRouter();
  const styles = useThemedStyles(rawStyles);
  const { theme } = useSekundoTheme();
  const c = theme.colors;
  const { id, role } = useLocalSearchParams();
  const eventId = typeof id === 'string' ? id : '';
  const initialRole: 'admin' | 'viewer' = role === 'viewer' ? 'viewer' : 'admin';

  const { events, updateEventState } = useLocalEvent();
  const event = events.find((e) => e.config.id === eventId);
  const { flatRegistry } = useSkeleton(eventId);

  const [activeRole, setActiveRole] = useState<'admin' | 'viewer'>(initialRole);
  const isWebAdmin = activeRole === 'admin';
  const [currentUser, setCurrentUser] = useState(initialRole === 'admin' ? 'Admin' : 'Convidado');
  const [joinRoomId, setJoinRoomId] = useState('');
  const [copied, setCopied] = useState(false);

  const handleSelectRole = (nextRole: 'admin' | 'viewer') => {
    setActiveRole(nextRole);
    setCurrentUser((prev) =>
      prev === 'Admin' || prev === 'Convidado'
        ? nextRole === 'admin'
          ? 'Admin'
          : 'Convidado'
        : prev
    );
  };

  const handleHistorySync = async (historyData: any[]) => {
    if (!event || !Array.isArray(historyData)) return;

    // MED-02 Fix: Validate incoming P2P archive shape and block prototype pollution keys
    const forbiddenKeys = new Set(['__proto__', 'constructor', 'prototype']);
    const sanitizeValues = (raw: unknown): Record<string, any> => {
      const clean: Record<string, any> = {};
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return clean;
      for (const [k, v] of Object.entries(raw as Record<string, any>)) {
        if (forbiddenKeys.has(k)) continue;
        clean[k] = v;
      }
      return clean;
    };

    // Auto-Merge incoming archive history (bounded to 500 snapshots)
    const mergedArchive = [...event.archive];
    for (const incomingSnapshot of historyData.slice(0, 500)) {
      if (
        !incomingSnapshot ||
        typeof incomingSnapshot !== 'object' ||
        typeof incomingSnapshot.date !== 'string' ||
        !incomingSnapshot.date.trim()
      ) {
        continue;
      }
      const safeValues = sanitizeValues(incomingSnapshot.values);
      const existingIdx = mergedArchive.findIndex((item) => item.date === incomingSnapshot.date);
      if (existingIdx !== -1) {
        mergedArchive[existingIdx] = {
          ...mergedArchive[existingIdx],
          values: {
            ...sanitizeValues(mergedArchive[existingIdx].values),
            ...safeValues,
          },
        };
      } else {
        mergedArchive.push({
          date: incomingSnapshot.date.slice(0, 32),
          values: safeValues,
        });
      }
    }

    const updatedState = { ...event, archive: mergedArchive };
    await updateEventState(eventId, updatedState);
    alert('Sincronização descentralizada concluída! Histórico mesclado com sucesso.');
  };

  const {
    connectionState,
    messages,
    roomId,
    error,
    setError,
    startAdminHandshake,
    joinViewerHandshake,
    sendMessage,
    streamHistory,
    closeConnection,
  } = usePeerChat({
    eventId,
    role: isWebAdmin ? 'admin' : 'viewer',
    onHistorySync: handleHistorySync,
  });

  const handleStartHost = () => {
    startAdminHandshake();
  };

  const handleJoin = () => {
    if (!joinRoomId.trim()) return;
    joinViewerHandshake(joinRoomId.trim());
  };

  const handleCopyLink = async () => {
    if (!roomId) return;
    await Clipboard.setStringAsync(roomId);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (!event) {
    return (
      <SekundoAppShell
        activeRoute="p2p-sync"
        title="Sincronização P2P (WebRTC)"
        subtitle="Túnel direto cliente-a-cliente sem banco de dados intermediário"
      >
        <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }}>
          <View style={{ width: '100%', maxWidth: 820, alignSelf: 'center', gap: 16 }}>
            {/* Direct Guest Join Card — works even on a fresh device with 0 local events */}
            <SekundoCard style={{ gap: 12 }}>
              <SekundoSectionHeader
                title="Entrar em sala existente como Convidado (Guest)"
                meta="Receba dados e converse diretamente com o Host via WebRTC sem precisar criar um evento antes"
              />
              {error ? (
                <View style={styles.errorBanner}>
                  <Text style={styles.errorBannerText}>{error}</Text>
                  <SekundoButton
                    size="sm"
                    variant="danger"
                    label="Fechar"
                    onPress={() => {
                      setError(null);
                      closeConnection();
                    }}
                  />
                </View>
              ) : null}
              {connectionState === 'disconnected' ? (
                <View style={{ gap: 10 }}>
                  <TextInput
                    testID="p2p-guest-room-input"
                    style={[
                      styles.input,
                      { backgroundColor: c.inputBg, borderColor: c.inputBorder, color: c.inkPrimary },
                    ]}
                    value={joinRoomId}
                    onChangeText={setJoinRoomId}
                    placeholder="Cole o código da sala (Room ID) fornecido pelo Host"
                    placeholderTextColor={c.inkMuted}
                    autoCapitalize="none"
                    autoCorrect={false}
                    maxLength={64}
                  />
                  <SekundoButton
                    testID="p2p-join-guest-btn"
                    size="md"
                    variant="primary"
                    icon="link"
                    label="Entrar na Sala como Convidado"
                    disabled={!joinRoomId.trim()}
                    onPress={() => {
                      handleSelectRole('viewer');
                      handleJoin();
                    }}
                  />
                </View>
              ) : connectionState === 'connecting' ? (
                <View style={{ alignItems: 'center', gap: 10, paddingVertical: 14 }}>
                  <ActivityIndicator size="small" color={c.accent} />
                  <Text style={{ color: c.inkSecondary, fontSize: 13 }}>
                    Conectando à sala {joinRoomId}...
                  </Text>
                  <SekundoButton size="sm" variant="ghost" label="Cancelar" onPress={closeConnection} />
                </View>
              ) : (
                <View style={{ gap: 10 }}>
                  <SekundoBadge label="Conectado como Convidado (WebRTC)" tone="emerald" icon="check" />
                  <View style={styles.chatWrapper}>
                    <ChatRoom
                      messages={messages}
                      onSendMessage={(text) => sendMessage(text, currentUser)}
                      currentUser={currentUser}
                    />
                  </View>
                </View>
              )}
            </SekundoCard>

            {events.length > 0 ? (
              <SekundoCard style={{ gap: 12 }}>
                <SekundoSectionHeader
                  title="Ou selecione um evento local para iniciar como Host"
                  meta={
                    eventId
                      ? `O evento "${eventId}" não foi encontrado neste dispositivo.`
                      : 'Escolha um workspace local para abrir uma ponte efêmera Zero-Knowledge como Host'
                  }
                />
                <View style={{ gap: 8 }}>
                  {events.map((ev) => (
                    <SekundoDataRow
                      key={ev.config.id}
                      icon="radio"
                      title={ev.config.name}
                      subtitle={`Frequência: ${ev.config.frequency} · ID ${ev.config.id}`}
                      primaryAction={{
                        label: 'Criar Sala Host',
                        icon: 'radio',
                        variant: 'primary',
                        onPress: () =>
                          router.replace(`/p2p-sync?id=${encodeURIComponent(ev.config.id)}&role=admin`),
                      }}
                      overflowActions={[
                        {
                          id: 'join-guest',
                          label: 'Entrar como Convidado (Guest)',
                          icon: 'link',
                          onPress: () =>
                            router.replace(`/p2p-sync?id=${encodeURIComponent(ev.config.id)}&role=viewer`),
                        },
                      ]}
                    />
                  ))}
                </View>
              </SekundoCard>
            ) : (
              <SekundoEmptyState
                icon="radio"
                title="Quer iniciar uma sala como Host?"
                description="Crie ou importe um evento local primeiro para transmitir histórico como Host via WebRTC."
                primaryAction={{
                  label: 'Criar Novo Evento',
                  icon: 'plus',
                  onPress: () => router.replace('/create-event'),
                }}
              />
            )}
          </View>
        </ScrollView>
      </SekundoAppShell>
    );
  }

  return (
    <SekundoAppShell
      activeRoute="p2p-sync"
      title="Sincronização P2P (WebRTC)"
      subtitle={`${event.config.name} · Perfil: ${isWebAdmin ? 'Host (Admin)' : 'Convidado'}`}
      eventId={eventId}
      headerRight={
        <SekundoBadge
          label={
            connectionState === 'connected'
              ? 'P2P Conectado'
              : connectionState === 'connecting'
              ? 'Handshake...'
              : 'Pronto'
          }
          tone={
            connectionState === 'connected'
              ? 'emerald'
              : connectionState === 'connecting'
              ? 'amber'
              : 'neutral'
          }
          icon="radio"
        />
      }
    >
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40, flexGrow: 1 }}>
        <View style={{ width: '100%', maxWidth: 760, alignSelf: 'center', gap: 16, flex: 1 }}>
          {error ? (
            <View style={styles.errorBanner}>
              <Text style={styles.errorBannerText}>{error}</Text>
              <SekundoButton
                size="sm"
                variant="danger"
                label="Fechar"
                onPress={() => {
                  setError(null);
                  closeConnection();
                }}
              />
            </View>
          ) : null}

          {connectionState === 'disconnected' ? (
            <SekundoCard style={{ gap: 14 }}>
              <SekundoSectionHeader
                title="Estabelecer conexão P2P descentralizada"
                meta="Transmissão direta via WebRTC DataChannel sem armazenar dados em nuvem"
              />
              {/* Interactive Host vs Guest (Convidado) Mode Switcher */}
              <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                <SekundoButton
                  testID="p2p-mode-host-btn"
                  size="sm"
                  variant={isWebAdmin ? 'primary' : 'secondary'}
                  icon="radio"
                  label="Criar Sala (Host)"
                  onPress={() => handleSelectRole('admin')}
                />
                <SekundoButton
                  testID="p2p-mode-guest-btn"
                  size="sm"
                  variant={!isWebAdmin ? 'primary' : 'secondary'}
                  icon="link"
                  label="Entrar como Convidado"
                  onPress={() => handleSelectRole('viewer')}
                />
              </View>
              {isWebAdmin ? (
                <View style={{ gap: 12 }}>
                  <Text style={{ color: c.inkSecondary, fontSize: 13.5, lineHeight: 20 }}>
                    Iniciar como Host cria uma sala efêmera de sinalização (ID criptográfico de alta entropia). Compartilhe o código da sala com o convidado para abrir o túnel P2P direto no navegador.
                  </Text>
                  <SekundoButton
                    testID="p2p-start-host-btn"
                    size="md"
                    variant="primary"
                    icon="radio"
                    label="Iniciar Sala Host (WebRTC)"
                    onPress={handleStartHost}
                  />
                </View>
              ) : (
                <View style={{ gap: 12 }}>
                  <Text style={{ color: c.inkSecondary, fontSize: 13.5, lineHeight: 20 }}>
                    Cole o código da sala (Room ID) fornecido pelo Host para entrar como Convidado e sincronizar o histórico diretamente via WebRTC.
                  </Text>
                  <TextInput
                    testID="p2p-guest-room-input"
                    style={[
                      styles.input,
                      { backgroundColor: c.inputBg, borderColor: c.inputBorder, color: c.inkPrimary },
                    ]}
                    value={joinRoomId}
                    onChangeText={setJoinRoomId}
                    placeholder="Código da Sala (Room ID do Host)"
                    placeholderTextColor={c.inkMuted}
                    autoCapitalize="none"
                    autoCorrect={false}
                    maxLength={64}
                  />
                  <SekundoButton
                    testID="p2p-join-guest-btn"
                    size="md"
                    variant="primary"
                    icon="link"
                    label="Entrar na Sala como Convidado"
                    disabled={!joinRoomId.trim()}
                    onPress={handleJoin}
                  />
                </View>
              )}
            </SekundoCard>
          ) : null}

          {connectionState === 'connecting' ? (
            <SekundoCard style={{ alignItems: 'center', gap: 14, paddingVertical: 28 }}>
              <ActivityIndicator size="large" color={c.accent} />
              <Text style={[styles.connectingTitle, { marginBottom: 0 }]}>
                Estabelecendo Handshake WebRTC P2P
              </Text>
              {roomId ? (
                <View style={styles.roomIdCard}>
                  <Text style={styles.roomIdLabel}>Código da Sala (Room ID)</Text>
                  <View style={[styles.roomIdRow, { gap: 10 }]}>
                    <Text style={styles.roomIdVal}>{roomId}</Text>
                    <SekundoButton
                      size="sm"
                      variant="secondary"
                      icon={copied ? 'check' : 'copy'}
                      label={copied ? 'Copiado' : 'Copiar'}
                      onPress={handleCopyLink}
                    />
                  </View>
                </View>
              ) : null}
              <Text style={styles.connectingSub}>Aguardando conexão do peer remoto...</Text>
              <SekundoButton size="sm" variant="ghost" label="Cancelar Conexão" onPress={closeConnection} />
            </SekundoCard>
          ) : null}

          {connectionState === 'connected' ? (
            <SekundoCard style={{ flex: 1, minHeight: 420, gap: 12 }}>
              <View style={styles.controlBar}>
                <SekundoBadge label="Ponte P2P Conectada" tone="emerald" icon="check" />
                {isWebAdmin ? (
                  <SekundoButton
                    size="sm"
                    variant="primary"
                    icon="sync"
                    label="Transmitir Histórico"
                    onPress={() => streamHistory(event.archive)}
                  />
                ) : (
                  <Text style={{ color: c.inkSecondary, fontSize: 12 }}>
                    Aguardando transmissão do host...
                  </Text>
                )}
              </View>
              <View style={styles.chatWrapper}>
                <ChatRoom
                  messages={messages}
                  onSendMessage={(text) => sendMessage(text, currentUser)}
                  currentUser={currentUser}
                />
              </View>
            </SekundoCard>
          ) : null}
        </View>
      </ScrollView>
    </SekundoAppShell>
  );
}

const rawStyles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#12151C',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  loadingContainer: {
    flex: 1,
    backgroundColor: '#12151C',
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    width: '100%',
    maxWidth: 600,
    height: '100%',
    maxHeight: 700,
    backgroundColor: 'rgba(255, 255, 255, 0.02)',
    borderRadius: 16,
    padding: 24,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
    display: 'flex',
    flexDirection: 'column',
  },
  header: {
    marginBottom: 16,
  },
  backBtn: {
    marginBottom: 12,
    alignSelf: 'flex-start',
  },
  backBtnText: {
    color: '#8A94A6',
    fontSize: 14,
    fontWeight: '500',
  },
  title: {
    color: '#FFFFFF',
    fontSize: 24,
    fontWeight: '700',
  },
  subtitle: {
    color: '#8B5CF6',
    fontSize: 13,
    fontWeight: '600',
    marginTop: 4,
  },
  errorBanner: {
    backgroundColor: 'rgba(239, 68, 68, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.4)',
    borderRadius: 8,
    padding: 12,
    marginBottom: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  errorBannerText: {
    color: '#FCA5A5',
    fontSize: 13,
    flex: 1,
    marginRight: 8,
  },
  errorDismissBtn: {
    backgroundColor: 'rgba(239, 68, 68, 0.3)',
    borderRadius: 4,
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  errorDismissText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '600',
  },
  setupDeck: {
    flex: 1,
    justifyContent: 'center',
  },
  sectionLabel: {
    color: '#6F7E94',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
    marginBottom: 12,
  },
  setupCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.02)',
    borderRadius: 12,
    padding: 20,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.04)',
  },
  cardHelp: {
    color: '#A9B4C5',
    fontSize: 13,
    lineHeight: 20,
    marginBottom: 20,
  },
  primaryBtn: {
    backgroundColor: '#8B5CF6',
    borderRadius: 8,
    padding: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 15,
  },
  input: {
    backgroundColor: 'rgba(255, 255, 255, 0.02)',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
    color: '#FFFFFF',
    padding: 12,
    fontSize: 15,
    marginBottom: 16,
    textAlign: 'center',
    fontFamily: 'monospace',
  },
  btnDisabled: {
    opacity: 0.5,
  },
  connectingDeck: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  connectingTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 16,
  },
  roomIdCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
    padding: 12,
    width: '100%',
    maxWidth: 260,
    marginBottom: 16,
    alignItems: 'center',
  },
  roomIdLabel: {
    color: '#6F7E94',
    fontSize: 9,
    fontWeight: '700',
    marginBottom: 4,
    textTransform: 'uppercase',
  },
  roomIdRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  roomIdVal: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: 'bold',
    fontFamily: 'monospace',
    letterSpacing: 1,
  },
  copyBtn: {
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    borderRadius: 4,
    paddingVertical: 4,
    paddingHorizontal: 8,
    marginLeft: 12,
  },
  copyBtnText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '600',
  },
  connectingSub: {
    color: '#6F7E94',
    fontSize: 12,
    marginBottom: 16,
  },
  cancelBtn: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
  },
  cancelBtnText: {
    color: '#8A94A6',
    fontSize: 12,
    fontWeight: '500',
  },
  connectedWorkspace: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
  },
  controlBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.02)',
    borderRadius: 8,
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.05)',
    marginBottom: 16,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#10B981', // Green
    marginRight: 8,
  },
  statusText: {
    color: '#10B981',
    fontSize: 11,
    fontWeight: '700',
  },
  syncHistoryBtn: {
    backgroundColor: '#FFB800',
    borderRadius: 6,
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
  syncHistoryBtnText: {
    color: '#12151C',
    fontSize: 12,
    fontWeight: '600',
  },
  viewerSyncText: {
    color: '#8A94A6',
    fontSize: 11,
  },
  chatWrapper: {
    flex: 1,
  },
});
