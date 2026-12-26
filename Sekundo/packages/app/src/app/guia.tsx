/**
 * Page: /guia — Central de Guias Interativos do Sekundo Sovereign v3
 *
 * Self-service interactive manuals embedded directly inside the Sekundo App:
 *   1. Google Drive Privado & Sincronia Bidirecional (Host RBAC + Google Picker)
 *   2. Importação & Exportação Multi-Formato (Migrando de Outros Apps)
 *   3. Automação com Seu Próprio Agente de IA (MCP 23 Tools + A2A v1.0 + did:key + HITL)
 *
 * 100% Clean-Room, offline-first checklists saved in localStorage, 1-click copy pills,
 * direct engine launch buttons, and privacy-enhanced YouTube video embeds.
 */

import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  ScrollView,
  Pressable,
  Linking,
  Platform,
  StyleSheet,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import {
  SEKUNDO_GUIDE_VIDEOS,
  buildYoutubeEmbedUrl,
  buildYoutubeWatchUrl,
  type SekundoGuideTrackId,
} from '../config/guideVideos';
import { useSekundoTheme } from '../theme/ThemeContext';
import {
  SekundoAppShell,
  SekundoBadge,
  SekundoButton,
  SekundoCard,
  SekundoSectionHeader,
  SekundoSegmentedTabs,
  SekundoStatStrip,
} from '../components/ui/kit';
import { SekundoIcon } from '../components/ui/SekundoIcons';

const GUIDE_CHECKLIST_KEY = 'sekundo:in_app_guide_progress_v1';

interface GuideStep {
  id: string;
  tag: string;
  title: string;
  body: string;
  copyItems?: Array<{ label?: string; value: string }>;
  note?: { tone: 'emerald' | 'amber' | 'danger'; text: string };
  action?: { label: string; route?: string; externalUrl?: string };
}

const DRIVE_STEPS: GuideStep[] = [
  {
    id: 'drv-1',
    tag: 'PASSO 1 · HOST (5 MIN · GRATUITO)',
    title: 'Criar projeto gratuito no Google Cloud e ativar as APIs',
    body: 'Acesse console.cloud.google.com com a conta do Administrador (Host), crie o projeto "Sekundo" e ative Google Drive API + Google Sheets API (e Google Picker API para convidados). Não exige cartão de crédito.',
    copyItems: [
      { value: 'Sekundo' },
      { value: 'Google Drive API' },
      { value: 'Google Sheets API' },
      { value: 'Google Picker API' },
    ],
    action: { label: 'Abrir Google Cloud', externalUrl: 'https://console.cloud.google.com/apis/library' },
  },
  {
    id: 'drv-2',
    tag: 'PASSO 2 · PRIVACIDADE MÁXIMA',
    title: 'Configurar Google Auth Platform (Externo) com escopo mínimo drive.file',
    body: 'Em Google Auth Platform → Público-alvo escolha Externo e adicione os e-mails autorizados em Usuários de teste. Em Acesso a dados adicione somente o escopo drive.file — assim o Sekundo nunca enxerga outras planilhas pessoais do seu Drive.',
    copyItems: [{ value: 'https://www.googleapis.com/auth/drive.file' }],
    note: {
      tone: 'emerald',
      text: 'Blindagem Google: com drive.file o próprio servidor do Google bloqueia o acesso a qualquer arquivo pessoal do seu Drive e evita auditoria paga.',
    },
  },
  {
    id: 'drv-3',
    tag: 'PASSO 3 · CLIENT ID PÚBLICO',
    title: 'Criar Cliente OAuth (Aplicativo da Web) e colar no Sekundo',
    body: 'Em Clientes → Criar cliente → Aplicativo da Web, adicione as Origens JavaScript autorizadas abaixo, copie o Client ID público (.apps.googleusercontent.com) e cole na aba Google Drive → Configurar. Nunca exponha a chave secreta.',
    copyItems: [
      { value: 'https://sekundo.heisslab.com.br' },
      { value: 'https://heisslab.com.br' },
      { value: 'https://www.heisslab.com.br' },
      { value: 'http://localhost:8081' },
    ],
    action: { label: 'Abrir Google Drive no App', route: '/share' },
  },
  {
    id: 'drv-4',
    tag: 'PASSO 4 · COMPARTIMENTOS ISOLADOS',
    title: 'Separar Unidade, Admins, Tesouraria e Planilhas Locais (Só PC)',
    body: 'Planilhas que você cria no seu PC permanecem 100% locais (selo "Local · Só PC") e nunca são compartilhadas automaticamente. No Google Drive, crie planilhas separadas para cada compartimento: Unidade (Escalas + Territórios LGPD) e Admins (Matriz de Privilégios). Finanças Pessoais são bloqueadas por arquitetura.',
    note: {
      tone: 'amber',
      text: 'No login do Google, marque a caixinha "Ver, editar, criar e excluir apenas os arquivos do Google Drive que você usa com este app".',
    },
  },
  {
    id: 'drv-5',
    tag: 'PASSO 5 · CONTROLE DO HOST (RBAC)',
    title: 'Host define quem é Leitor ou Admin por e-mail (zero link público)',
    body: 'Na seção 4 (visível apenas para o Host), digite o e-mail Google da pessoa e escolha Leitor (somente consulta) ou Admin (editor). O papel é imposto pelos servidores do Google Drive — o convidado nunca consegue escolher nem alterar seu próprio acesso.',
  },
  {
    id: 'drv-6',
    tag: 'PASSO 6 · SINCRONIA BIDIRECIONAL',
    title: 'Editar no Sekundo ou no Google Planilhas com botão Sincronizar no topo',
    body: 'Abra qualquer base marcada como "Google Drive" em Escalas, Territórios ou Mapa: o botão Sincronizar aparece direto ao lado de Drive no topo. Editou no Google Planilhas? Clique Puxar. Editou no Sekundo? Clique Sincronizar (Merge Seguro em 3 Vias sem sobrescrever outros admins). Convidados usam o botão Picker 1 vez para autorizar a planilha compartilhada.',
    action: { label: 'Abrir Escalas', route: '/schedule-hub' },
  },
];

const IMPORT_EXPORT_STEPS: GuideStep[] = [
  {
    id: 'io-1',
    tag: 'PASSO 1 · ZERO APRISIONAMENTO',
    title: 'Preparar planilhas vindas de Excel, Google Sheets, MyMaps ou outros apps',
    body: 'Você pode migrar de qualquer aplicativo exportando seus dados em .CSV, .XLSX, .KML ou .GeoJSON. O Sekundo detecta automaticamente delimitador (, ou ;), codificação UTF-8/Windows-1252 e mapeia as colunas para o motor correto.',
    action: { label: 'Abrir Central CSV & GIS', route: '/csv-import' },
  },
  {
    id: 'io-2',
    tag: 'PASSO 2 · IMPORTAÇÃO GUIADA',
    title: 'Importar na Central CSV/GIS ou direto na barra das Engines',
    body: 'Em Central CSV / GIS (ou em Programação → Mais → Importar Arquivo), selecione seu arquivo. O pipeline assíncrono valida cada linha, exibe alertas revisáveis de qualidade (coordenadas fora da área, duplicidades ou notas pessoais LGPD) e nunca trava o navegador.',
    note: {
      tone: 'emerald',
      text: 'Proteção LGPD automática: comentários pessoais em linhas de endereço são higienizados automaticamente na exportação compartilhada.',
    },
  },
  {
    id: 'io-3',
    tag: 'PASSO 3 · EXPORTAÇÃO MULTI-FORMATO (GIS + EXCEL)',
    title: 'Exportar territórios em 1 clique para outros apps e mapas',
    body: 'Na Prancheta de Territórios ou no Mapa CAD 2D, abra Importar / Exportar para gerar instantaneamente: Pacote .ZIP GIS (individual + consolidado), .KML numerado para Google Earth/MyMaps, .GeoJSON para QGIS/GIS e Planilha Excel .XLSX de 18 colunas.',
    action: { label: 'Abrir Mapa CAD 2D', route: '/territory-map' },
  },
  {
    id: 'io-4',
    tag: 'PASSO 4 · BACKUP UNIVERSAL OMNI-CSV',
    title: 'Criar backup completo multi-engine ou restaurar em outro PC/celular',
    body: 'Use "Backup Omni-CSV" no menu lateral da Home para baixar 1 único arquivo CSV estruturado com Programação, Territórios, Ciclos e Matriz de Privilégios. Para restaurar em outro dispositivo, basta importar o mesmo arquivo — 100% offline, sem nuvem obrigatória.',
  },
  {
    id: 'io-5',
    tag: 'PASSO 5 · PDF VETORIAL, WHATSAPP E CALENDÁRIO .ICS',
    title: 'Gerar Quadro PDF A4, Registro Multi-Ciclo e convites de agenda sem servidor',
    body: 'Em Escalas clique em PDF para gerar o Quadro completo em 1 folha A4 (ou abra o Estúdio PDF para customizar layouts YAML em milímetros). Use WhatsApp para mensagens prontas por semana/grupo e Calendário .ics para salvar lembretes no celular.',
    action: { label: 'Abrir Estúdio PDF', route: '/studio' },
  },
];

const MCP_CONFIG_SNIPPET = `{
  "mcpServers": {
    "sekundo": {
      "command": "npx",
      "args": ["-y", "@heisslab/sekundo-mcp"]
    }
  }
}`;

const AGENT_STEPS: GuideStep[] = [
  {
    id: 'ag-1',
    tag: 'PASSO 1 · ARQUITETURA AGENT-NATIVE',
    title: 'Entender por que o Sekundo economiza tokens e protege seus dados',
    body: 'Em vez de mandar planilhas inteiras para a IA "chutar" contas ou datas, o Sekundo expõe 23 ferramentas determinísticas (rotação justa de privilégios, detecção de conflitos, recência de territórios, compilação de PDF vetorial A4 e finanças) executadas localmente — zero PII vazada para nuvem.',
  },
  {
    id: 'ag-2',
    tag: 'PASSO 2 · PASSAPORTE DID:KEY + A2A v1.0',
    title: 'Gerar seu Passaporte Criptográfico Ed25519 no Agent Hub',
    body: 'Abra Agent Hub (A2A) para gerar sua identidade soberana did:key (compatível com o ecossistema OpenRide) e consultar o Agent Card público em /.well-known/agent-card.json para descoberta padronizada Agent-to-Agent (A2A v1.0).',
    copyItems: [
      { value: 'https://sekundo.heisslab.com.br/.well-known/agent-card.json' },
      { value: 'https://heisslab.com.br/.well-known/agent-card.json' },
    ],
    action: { label: 'Abrir Agent Hub', route: '/agent-hub' },
  },
  {
    id: 'ag-3',
    tag: 'PASSO 3 · CONECTAR MCP NO SEU AGENTE',
    title: 'Adicionar o servidor @heisslab/sekundo-mcp no Claude, Cursor ou Antigravity',
    body: 'Cole o bloco JSON abaixo na configuração MCP do seu cliente de IA preferido (Claude Desktop, Cursor, Windsurf, Antigravity ou OpenClaw). Imediatamente o seu agente ganha acesso às 23 tools, 5 resources e 4 prompts prontos do Sekundo.',
    copyItems: [
      { label: 'Configuração MCP JSON', value: MCP_CONFIG_SNIPPET },
      { label: 'Executar via NPX', value: 'npx -y @heisslab/sekundo-mcp' },
    ],
  },
  {
    id: 'ag-4',
    tag: 'PASSO 4 · EXEMPLOS DE COMANDOS PARA SEU AGENTE',
    title: 'Pedir automações reais ao seu agente em linguagem natural',
    body: 'Com o MCP conectado, peça ao seu agente para: (1) importar uma programação PDF/CSV e sugerir a rotação justa respeitando a matriz de privilégios; (2) auditar territórios vencidos e gerar o PDF de campo; (3) renderizar o Quadro de Designações A4 pronto para imprimir.',
    copyItems: [
      {
        label: 'Prompt de Escala',
        value:
          'Use as tools MCP do Sekundo para auditar conflitos da próxima semana, sugerir uma rotação justa de privilégios e gerar o Quadro PDF A4.',
      },
      {
        label: 'Prompt de Territórios',
        value:
          'Use sekundo_territory_recency_and_assign para listar os 5 setores mais antigos e montar um plano de distribuição sem expor notas pessoais.',
      },
    ],
  },
  {
    id: 'ag-5',
    tag: 'PASSO 5 · GOVERNANÇA HITL (HUMANO NO COMANDO)',
    title: 'Revisar propostas HITL e sincronizar no Google Drive com 1 clique',
    body: 'Nenhuma automação altera suas escalas ou planilhas no escuro: o agente produz propostas estruturadas (Human-in-the-Loop) no Cockpit Hoje / Agent Hub. Você revisa, aprova com 1 clique e — se quiser — clica em Sincronizar no topo para publicar na planilha privada do Google Drive.',
    action: { label: 'Abrir Cockpit Hoje (HITL)', route: '/hoje' },
    note: {
      tone: 'emerald',
      text: 'Chaves BYOK (sua chave OpenAI/Gemini/Anthropic) ficam apenas na memória RAM e nunca são gravadas no servidor.',
    },
  },
];

const FORMAT_MATRIX: Array<{ format: string; importOk: string; exportOk: string; useCase: string }> = [
  { format: '.CSV (Omni / Padrão)', importOk: 'Sim', exportOk: 'Sim', useCase: 'Backup completo multi-engine, Excel e outros apps' },
  { format: '.XLSX (Excel 18 col.)', importOk: 'Sim', exportOk: 'Sim', useCase: 'Planilhas Microsoft Excel, LibreOffice e Google Sheets' },
  { format: '.KML (Google Earth)', importOk: 'Sim', exportOk: 'Sim', useCase: 'Google MyMaps, Google Earth e polígonos de quadras' },
  { format: '.GeoJSON / .ZIP GIS', importOk: 'Sim', exportOk: 'Sim', useCase: 'QGIS, WebGIS e pacotes consolidados por setor' },
  { format: '.PDF (A4 / Fichas)', importOk: 'AcroForm', exportOk: 'Sim', useCase: 'Quadro de Designações A4, Registro Multi-Ciclo e Estúdio SDOC YAML' },
  { format: '.ICS (Calendário)', importOk: '—', exportOk: 'Sim', useCase: 'Lembretes no Google Agenda, Apple Calendar e celular' },
];

export default function SekundoInteractiveGuidesScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ tab?: string }>();
  const { theme } = useSekundoTheme();
  const c = theme.colors;

  const initialTab: SekundoGuideTrackId =
    params.tab === 'import_export' || params.tab === 'agents_a2a' ? params.tab : 'google_drive';

  const [activeTab, setActiveTab] = useState<SekundoGuideTrackId>(initialTab);
  const [checkedSteps, setCheckedSteps] = useState<Record<string, boolean>>({});
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (params.tab === 'google_drive' || params.tab === 'import_export' || params.tab === 'agents_a2a') {
      setActiveTab(params.tab);
    }
  }, [params.tab]);

  useEffect(() => {
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
      try {
        const raw = window.localStorage.getItem(GUIDE_CHECKLIST_KEY);
        if (raw) setCheckedSteps(JSON.parse(raw));
      } catch {
        // ignore
      }
    }
  }, []);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3000);
  };

  const toggleStep = (stepId: string) => {
    setCheckedSteps((prev) => {
      const next = { ...prev, [stepId]: !prev[stepId] };
      if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
        try {
          window.localStorage.setItem(GUIDE_CHECKLIST_KEY, JSON.stringify(next));
        } catch {
          // ignore
        }
      }
      return next;
    });
  };

  const handleCopy = async (key: string, text: string) => {
    await Clipboard.setStringAsync(text);
    setCopiedKey(key);
    showToast('Copiado para a área de transferência!');
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const currentSteps =
    activeTab === 'google_drive'
      ? DRIVE_STEPS
      : activeTab === 'import_export'
        ? IMPORT_EXPORT_STEPS
        : AGENT_STEPS;

  const currentVideo = SEKUNDO_GUIDE_VIDEOS[activeTab];
  const completedInTab = currentSteps.filter((s) => Boolean(checkedSteps[s.id])).length;
  const totalStepsAll = DRIVE_STEPS.length + IMPORT_EXPORT_STEPS.length + AGENT_STEPS.length;
  const completedAll = [...DRIVE_STEPS, ...IMPORT_EXPORT_STEPS, ...AGENT_STEPS].filter((s) =>
    Boolean(checkedSteps[s.id])
  ).length;

  return (
    <SekundoAppShell
      activeRoute="guia"
      title="Central de Guias & Vídeos"
      subtitle="Passo a passos interativos do Sekundo Sovereign v3 (Google Drive · Importar/Exportar · Agentes IA)"
      toastMessage={toastMsg}
      headerRight={
        <SekundoButton
          size="sm"
          variant="secondary"
          icon="share"
          label="Drive"
          onPress={() => router.push('/share' as any)}
        />
      }
    >
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.container}>
          <SekundoStatStrip
            items={[
              {
                label: 'Progresso nesta Trilha',
                value: `${completedInTab}/${currentSteps.length}`,
                icon: 'check',
                tone: completedInTab === currentSteps.length ? 'emerald' : 'accent',
              },
              {
                label: 'Progresso Geral',
                value: `${completedAll}/${totalStepsAll}`,
                icon: 'sparkles',
                tone: 'accent',
              },
              {
                label: 'Privacidade',
                value: 'Local-First',
                icon: 'lock',
                tone: 'emerald',
              },
            ]}
          />

          {/* Track Switcher */}
          <SekundoSegmentedTabs
            value={activeTab}
            onChange={(v) => setActiveTab(v as SekundoGuideTrackId)}
            options={[
              { id: 'google_drive', label: '1. Google Drive', icon: 'share' },
              { id: 'import_export', label: '2. Importar / Exportar', icon: 'upload' },
              { id: 'agents_a2a', label: '3. Agentes IA & A2A', icon: 'bot' },
            ]}
          />

          {/* Embedded YouTube Tutorial Player */}
          <SekundoCard style={styles.card}>
            <View style={styles.rowBetween}>
              <View style={{ flex: 1, minWidth: 200 }}>
                <SekundoSectionHeader
                  title={currentVideo.title}
                  meta={currentVideo.summary}
                />
              </View>
              {currentVideo.youtubeVideoId ? (
                <SekundoButton
                  size="sm"
                  variant="secondary"
                  icon="externalLink"
                  label="YouTube"
                  onPress={() => Linking.openURL(buildYoutubeWatchUrl(currentVideo.youtubeVideoId))}
                />
              ) : null}
            </View>

            {currentVideo.youtubeVideoId ? (
              Platform.OS === 'web' ? (
                <View
                  style={[
                    styles.videoFrameWrap,
                    { borderColor: c.border, backgroundColor: '#000000' },
                  ]}
                >
                  {React.createElement('iframe', {
                    src: buildYoutubeEmbedUrl(currentVideo.youtubeVideoId),
                    title: currentVideo.title,
                    allow:
                      'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share',
                    allowFullScreen: true,
                    style: {
                      width: '100%',
                      height: '100%',
                      border: 'none',
                      display: 'block',
                    },
                  })}
                </View>
              ) : (
                <SekundoButton
                  size="md"
                  variant="primary"
                  icon="play"
                  label="Assistir Vídeo Tutorial no YouTube"
                  onPress={() => Linking.openURL(buildYoutubeWatchUrl(currentVideo.youtubeVideoId))}
                />
              )
            ) : (
              <View style={[styles.videoPlaceholder, { backgroundColor: c.surfaceMuted, borderColor: c.border }]}>
                <SekundoIcon name="play" size={22} color={c.accent} />
                <Text style={{ color: c.inkSecondary, fontSize: 13 }}>
                  Vídeo tutorial oficial em preparação para publicação no YouTube.
                </Text>
              </View>
            )}
          </SekundoCard>

          {/* Interactive Step-by-Step Checklist */}
          <View style={{ gap: 12 }}>
            {currentSteps.map((step) => {
              const done = Boolean(checkedSteps[step.id]);
              return (
                <SekundoCard
                  key={step.id}
                  style={{
                    gap: 10,
                    borderColor: done ? c.emerald : c.border,
                    backgroundColor: done ? c.emeraldSoft : c.surface,
                  }}
                >
                  <View style={styles.stepTopRow}>
                    <Pressable
                      onPress={() => toggleStep(step.id)}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: done }}
                      accessibilityLabel={`Marcar ${step.title} como concluído`}
                      style={[
                        styles.checkBox,
                        {
                          borderColor: done ? c.emerald : c.borderStrong,
                          backgroundColor: done ? c.emerald : c.inputBg,
                        },
                      ]}
                    >
                      {done && <SekundoIcon name="check" size={14} color="#061311" />}
                    </Pressable>

                    <View style={{ flex: 1, gap: 6 }}>
                      <View style={styles.rowBetween}>
                        <SekundoBadge
                          label={step.tag}
                          tone={done ? 'emerald' : 'accent'}
                        />
                        {step.action && (
                          <SekundoButton
                            size="sm"
                            variant="secondary"
                            icon={step.action.externalUrl ? 'externalLink' : 'chevronRight'}
                            label={step.action.label}
                            onPress={() => {
                              if (step.action?.externalUrl) {
                                Linking.openURL(step.action.externalUrl);
                              } else if (step.action?.route) {
                                router.push(step.action.route as any);
                              }
                            }}
                          />
                        )}
                      </View>

                      <Text
                        style={[
                          styles.stepTitle,
                          {
                            color: c.inkPrimary,
                            textDecorationLine: done ? 'line-through' : 'none',
                            opacity: done ? 0.78 : 1,
                          },
                        ]}
                      >
                        {step.title}
                      </Text>

                      <Text style={[styles.stepBody, { color: c.inkSecondary }]}>
                        {step.body}
                      </Text>

                      {step.copyItems && step.copyItems.length > 0 && (
                        <View style={styles.copyList}>
                          {step.copyItems.map((item, idx) => {
                            const key = `${step.id}-${idx}`;
                            const isMultiLine = item.value.includes('\n');
                            return (
                              <View
                                key={key}
                                style={[
                                  styles.copyPill,
                                  isMultiLine && { width: '100%' },
                                  { backgroundColor: c.inputBg, borderColor: c.border },
                                ]}
                              >
                                <View style={{ flex: 1 }}>
                                  {item.label ? (
                                    <Text style={{ fontSize: 11, fontWeight: '700', color: c.inkMuted, marginBottom: 2 }}>
                                      {item.label}
                                    </Text>
                                  ) : null}
                                  <Text
                                    selectable
                                    style={[
                                      styles.copyCode,
                                      { color: c.inkPrimary },
                                    ]}
                                  >
                                    {item.value}
                                  </Text>
                                </View>
                                <SekundoButton
                                  size="sm"
                                  variant={copiedKey === key ? 'success' : 'secondary'}
                                  icon={copiedKey === key ? 'check' : 'copy'}
                                  label={copiedKey === key ? 'Copiado' : 'Copiar'}
                                  onPress={() => handleCopy(key, item.value)}
                                />
                              </View>
                            );
                          })}
                        </View>
                      )}

                      {step.note && (
                        <View
                          style={[
                            styles.noteBox,
                            {
                              backgroundColor:
                                step.note.tone === 'emerald'
                                  ? c.emeraldSoft
                                  : step.note.tone === 'amber'
                                    ? c.amberSoft
                                    : c.dangerSoft,
                              borderColor:
                                step.note.tone === 'emerald'
                                  ? c.emerald
                                  : step.note.tone === 'amber'
                                    ? c.amber
                                    : c.danger,
                            },
                          ]}
                        >
                          <Text style={{ color: c.inkPrimary, fontSize: 12.5, lineHeight: 18 }}>
                            {step.note.text}
                          </Text>
                        </View>
                      )}
                    </View>
                  </View>
                </SekundoCard>
              );
            })}
          </View>

          {/* Extra Reference Table for Import / Export Track */}
          {activeTab === 'import_export' && (
            <SekundoCard style={styles.card}>
              <SekundoSectionHeader
                title="Mapa Rápido de Formatos Suportados"
                meta="Compatibilidade direta com Excel, Google Planilhas, Google Earth, QGIS e agendas"
              />
              <View style={{ gap: 6 }}>
                {FORMAT_MATRIX.map((row) => (
                  <View
                    key={row.format}
                    style={[
                      styles.formatRow,
                      { backgroundColor: c.surfaceMuted, borderColor: c.border },
                    ]}
                  >
                    <Text style={{ width: 170, fontWeight: '700', fontSize: 12.5, color: c.inkPrimary }}>
                      {row.format}
                    </Text>
                    <View style={{ flexDirection: 'row', gap: 6 }}>
                      <SekundoBadge label={`In: ${row.importOk}`} tone="accent" />
                      <SekundoBadge label={`Out: ${row.exportOk}`} tone="emerald" />
                    </View>
                    <Text style={{ flex: 1, minWidth: 180, fontSize: 12.5, color: c.inkSecondary }}>
                      {row.useCase}
                    </Text>
                  </View>
                ))}
              </View>
            </SekundoCard>
          )}
        </View>
      </ScrollView>
    </SekundoAppShell>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    padding: 20,
    paddingBottom: 48,
  },
  container: {
    width: '100%',
    maxWidth: 960,
    alignSelf: 'center',
    gap: 16,
  },
  card: {
    gap: 12,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    flexWrap: 'wrap',
  },
  videoFrameWrap: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 1,
  },
  videoPlaceholder: {
    padding: 20,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  stepTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  checkBox: {
    width: 24,
    height: 24,
    borderRadius: 7,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  stepTitle: {
    fontSize: 15.5,
    fontWeight: '700',
  },
  stepBody: {
    fontSize: 13.5,
    lineHeight: 20,
  },
  copyList: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4,
  },
  copyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 9,
    borderWidth: 1,
    maxWidth: '100%',
  },
  copyCode: {
    fontFamily: Platform.OS === 'web' ? 'monospace' : undefined,
    fontSize: 12,
  },
  noteBox: {
    marginTop: 4,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
  },
  formatRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
  },
});
