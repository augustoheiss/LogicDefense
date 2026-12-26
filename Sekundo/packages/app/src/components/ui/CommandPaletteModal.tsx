/**
 * Sekundo v3 — Global Command Palette (`Ctrl+K` / `⌘K`)
 *
 * Mounted once at RootLayout (`_layout.tsx`) so EVERY screen in Sekundo gains
 * instant Office/Linear/Figma-grade navigation, theme switching, and Agent-Native actions.
 */

import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Modal,
  View,
  Text,
  TextInput,
  Pressable,
  ScrollView,
  StyleSheet,
  Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSekundoTheme } from '../../theme/ThemeContext';
import { SekundoIcon, type SekundoIconName } from './SekundoIcons';

interface CommandItem {
  id: string;
  label: string;
  subtitle: string;
  group: 'Workspace' | 'Agent-Native & Rede' | 'Aparência';
  icon: SekundoIconName;
  keywords: string;
  run: () => void;
}

export function CommandPaletteModal() {
  const router = useRouter();
  const { theme, mode, setMode, commandPaletteOpen, setCommandPaletteOpen } = useSekundoTheme();
  const [query, setQuery] = useState('');
  const [selectedIdx, setSelectedIdx] = useState(0);
  const inputRef = useRef<TextInput>(null);

  const close = () => {
    setCommandPaletteOpen(false);
    setQuery('');
    setSelectedIdx(0);
  };

  const nav = (path: string) => {
    close();
    router.push(path as any);
  };

  const commands = useMemo<CommandItem[]>(
    () => [
      {
        id: 'home',
        label: 'Painel Inicial',
        subtitle: 'Visão geral do workspace e eventos locais',
        group: 'Workspace',
        icon: 'home',
        keywords: 'inicio dashboard painel home',
        run: () => nav('/'),
      },
      {
        id: 'hoje',
        label: 'Cockpit Hoje & Rituais',
        subtitle: 'Operações do dia e rituais governados (sekundo.app.yaml)',
        group: 'Workspace',
        icon: 'sparkles',
        keywords: 'hoje cockpit rituais yaml hitl',
        run: () => nav('/hoje'),
      },
      {
        id: 'coin',
        label: 'Finanças · Coin-Engine',
        subtitle: 'Planilha local-first, DRE, gráficos e API financeira',
        group: 'Workspace',
        icon: 'wallet',
        keywords: 'financas dinheiro moeda planilha dre coin',
        run: () => nav('/coin'),
      },
      {
        id: 'territory-checklist',
        label: 'Territórios · Prancheta',
        subtitle: 'Controle tático de quadras, endereços e recência',
        group: 'Workspace',
        icon: 'checklist',
        keywords: 'territorios prancheta quadras enderecos',
        run: () => nav('/territory-checklist'),
      },
      {
        id: 'territory-map',
        label: 'Mapa GIS / CAD 2D',
        subtitle: 'Polígonos, simbologia, camadas e rotas de caminhada',
        group: 'Workspace',
        icon: 'map',
        keywords: 'mapa cad gis leaflet rotas poligonos',
        run: () => nav('/territory-map'),
      },
      {
        id: 'schedule-hub',
        label: 'Programação & Escalas',
        subtitle: 'Matriz de 26 privilégios, rotação justa, WhatsApp e ICS',
        group: 'Workspace',
        icon: 'calendar',
        keywords: 'agenda escala privilegios whatsapp ics reuniao',
        run: () => nav('/schedule-hub'),
      },
      {
        id: 'studio',
        label: 'Estúdio Documental (SDOC ⇄ PDF)',
        subtitle: 'Editor bidirecional YAML, canvas em mm e PDF vetorial',
        group: 'Workspace',
        icon: 'studio',
        keywords: 'estudio pdf sdoc yaml formularios acroform',
        run: () => nav('/studio'),
      },
      {
        id: 'csv-import',
        label: 'Importar & Exportar Omni-CSV / GIS',
        subtitle: 'CSV, XLSX, KML, GeoJSON e backup integral',
        group: 'Workspace',
        icon: 'upload',
        keywords: 'importar exportar csv xlsx kml geojson backup',
        run: () => nav('/csv-import'),
      },
      {
        id: 'create-event',
        label: 'Novo Evento Multi-Engine',
        subtitle: 'Criar container usando qualquer uma das 10 Leis Universais',
        group: 'Workspace',
        icon: 'plus',
        keywords: 'novo criar evento engine wbs ics torneio',
        run: () => nav('/create-event'),
      },
      {
        id: 'agent-hub',
        label: 'Agent Hub · Passaporte did:key, A2A v1.0 & MCP',
        subtitle: 'Cartão Pessoal Ed25519, ponte OpenRide, MCP e propostas HITL',
        group: 'Agent-Native & Rede',
        icon: 'bot',
        keywords: 'agente agent a2a mcp openride passaporte did key api turso byok',
        run: () => nav('/agent-hub'),
      },
      {
        id: 'coin-api',
        label: 'Console API & OpenAPI Financeira',
        subtitle: 'Testar endpoints OpenAPI 3.1, chaves e sync em tempo real',
        group: 'Agent-Native & Rede',
        icon: 'terminal',
        keywords: 'api console openapi testar chave spreadsheet',
        run: () => nav('/coin/api-test'),
      },
      {
        id: 'share',
        label: 'Google Drive (Compartilhar Privado)',
        subtitle: 'Planilhas privadas por e-mail Google com sincronia bidirecional',
        group: 'Agent-Native & Rede',
        icon: 'share',
        keywords: 'compartilhar google drive planilhas sheets privado sincronizar',
        run: () => nav('/share'),
      },
      {
        id: 'guia',
        label: 'Central de Guias & Vídeos Passo a Passo',
        subtitle: 'Google Drive Privado, Importar/Exportar Multi-Formato e Agentes IA (MCP/A2A)',
        group: 'Workspace',
        icon: 'info',
        keywords: 'guia ajuda tutorial video youtube drive importar exportar agente mcp a2a',
        run: () => nav('/guia'),
      },
      {
        id: 'p2p',
        label: 'Sincronização P2P (WebRTC)',
        subtitle: 'Pareamento direto entre dispositivos sem banco central',
        group: 'Agent-Native & Rede',
        icon: 'link',
        keywords: 'p2p webrtc sync sala',
        run: () => nav('/p2p-sync'),
      },
      {
        id: 'theme-light',
        label: 'Tema: Claro Editorial (Office / Google)',
        subtitle: mode === 'light' ? 'Ativo agora' : 'Alto conforto para escritório, planilhas e leitura',
        group: 'Aparência',
        icon: 'sun',
        keywords: 'tema claro light branco office google',
        run: () => {
          setMode('light');
          close();
        },
      },
      {
        id: 'theme-dark',
        label: 'Tema: Escuro Studio (Adobe / Figma)',
        subtitle: mode === 'dark' ? 'Ativo agora' : 'Baixo brilho para CAD, Estúdio e uso noturno',
        group: 'Aparência',
        icon: 'moon',
        keywords: 'tema escuro dark adobe figma studio',
        run: () => {
          setMode('dark');
          close();
        },
      },
      {
        id: 'theme-field',
        label: 'Tema: Alto Contraste Campo (Sol Forte)',
        subtitle: mode === 'field' ? 'Ativo agora' : 'Máxima legibilidade em trabalho externo sob luz solar',
        group: 'Aparência',
        icon: 'contrast',
        keywords: 'tema campo sol alto contraste daylight sunlight',
        run: () => {
          setMode('field');
          close();
        },
      },
    ],
    [mode, setMode]
  );

  const filtered = useMemo(() => {
    const q = query
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim();
    if (!q) return commands;
    return commands.filter((c) => {
      const hay = `${c.label} ${c.subtitle} ${c.keywords} ${c.group}`
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
      return q.split(/\s+/).every((tok) => hay.includes(tok));
    });
  }, [commands, query]);

  useEffect(() => {
    setSelectedIdx(0);
  }, [query]);

  useEffect(() => {
    if (commandPaletteOpen) {
      setTimeout(() => inputRef.current?.focus(), 60);
    }
  }, [commandPaletteOpen]);

  useEffect(() => {
    if (!commandPaletteOpen || Platform.OS !== 'web') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIdx((i) => (filtered.length > 0 ? (i + 1) % filtered.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIdx((i) => (filtered.length > 0 ? (i - 1 + filtered.length) % filtered.length : 0));
      } else if (e.key === 'Enter' && filtered[selectedIdx]) {
        e.preventDefault();
        filtered[selectedIdx].run();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [commandPaletteOpen, filtered, selectedIdx]);

  if (!commandPaletteOpen) return null;

  const { colors } = theme;

  return (
    <Modal visible={commandPaletteOpen} transparent animationType="fade" onRequestClose={close}>
      <Pressable
        style={[styles.backdrop, { backgroundColor: colors.overlay }]}
        onPress={close}
      >
        <Pressable
          style={[
            styles.dialog,
            {
              backgroundColor: colors.surface,
              borderColor: colors.borderStrong,
            },
          ]}
          onPress={(e) => e.stopPropagation()}
        >
          <View style={[styles.searchRow, { borderBottomColor: colors.border }]}>
            <SekundoIcon name="search" size={18} color={colors.inkMuted} />
            <TextInput
              ref={inputRef}
              value={query}
              onChangeText={setQuery}
              placeholder="Ir para módulo, abrir Agent Hub, trocar tema..."
              placeholderTextColor={colors.inkMuted}
              style={[styles.searchInput, { color: colors.inkPrimary }]}
              autoCapitalize="none"
              autoCorrect={false}
            />
            <Pressable
              onPress={close}
              accessibilityLabel="Fechar paleta de comandos"
              style={[styles.escBadge, { backgroundColor: colors.kbdBg, borderColor: colors.kbdBorder }]}
            >
              <Text style={[styles.escText, { color: colors.inkMuted }]}>Esc</Text>
            </Pressable>
          </View>

          <ScrollView style={styles.list} keyboardShouldPersistTaps="handled">
            {filtered.length === 0 ? (
              <View style={styles.emptyBox}>
                <Text style={[styles.emptyText, { color: colors.inkMuted }]}>
                  Nenhum comando encontrado para "{query}".
                </Text>
              </View>
            ) : (
              filtered.map((item, idx) => {
                const isActive = idx === selectedIdx;
                return (
                  <Pressable
                    key={item.id}
                    onPress={item.run}
                    onHoverIn={() => setSelectedIdx(idx)}
                    style={[
                      styles.itemRow,
                      {
                        backgroundColor: isActive ? colors.accentSoft : 'transparent',
                        borderColor: isActive ? colors.accent : 'transparent',
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.itemIconBox,
                        {
                          backgroundColor: isActive ? colors.accent : colors.surfaceMuted,
                        },
                      ]}
                    >
                      <SekundoIcon
                        name={item.icon}
                        size={16}
                        color={isActive ? colors.accentInk : colors.inkSecondary}
                      />
                    </View>
                    <View style={styles.itemBody}>
                      <Text style={[styles.itemLabel, { color: colors.inkPrimary }]} numberOfLines={1}>
                        {item.label}
                      </Text>
                      <Text style={[styles.itemSubtitle, { color: colors.inkMuted }]} numberOfLines={1}>
                        {item.subtitle}
                      </Text>
                    </View>
                    <Text style={[styles.groupTag, { color: colors.inkMuted }]}>{item.group}</Text>
                  </Pressable>
                );
              })
            )}
          </ScrollView>

          <View style={[styles.footer, { borderTopColor: colors.border, backgroundColor: colors.surfaceMuted }]}>
            <Text style={[styles.footerHint, { color: colors.inkMuted }]}>
              Use ↑↓ para navegar, Enter para abrir e Ctrl+K / ⌘K a qualquer momento.
            </Text>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-start',
    alignItems: 'center',
    paddingTop: Platform.OS === 'web' ? 72 : 48,
    paddingHorizontal: 16,
  },
  dialog: {
    width: '100%',
    maxWidth: 620,
    maxHeight: '78%',
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 28,
    shadowOffset: { width: 0, height: 14 },
    elevation: 16,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    gap: 10,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 4,
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : {}),
  },
  escBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
  },
  escText: {
    fontSize: 11,
    fontWeight: '600',
  },
  list: {
    padding: 8,
  },
  emptyBox: {
    padding: 28,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 14,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 4,
    gap: 12,
  },
  itemIconBox: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemBody: {
    flex: 1,
    minWidth: 0,
  },
  itemLabel: {
    fontSize: 14,
    fontWeight: '600',
  },
  itemSubtitle: {
    fontSize: 12,
    marginTop: 1,
  },
  groupTag: {
    fontSize: 11,
    fontWeight: '500',
  },
  footer: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderTopWidth: 1,
  },
  footerHint: {
    fontSize: 11,
  },
});
