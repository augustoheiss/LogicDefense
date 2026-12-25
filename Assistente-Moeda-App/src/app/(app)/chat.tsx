/**
 * AI Chat Screen (Disabled — Agent-Native & BYOK Only)
 * Built-in server AI chat has been removed. All spreadsheet analytics,
 * metrics, projections, and Agent-Native (API/MCP) tools remain 100% free.
 */

import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { colors } from '@/theme/colors';
import { spacing, radius } from '@/theme/spacing';

export default function ChatDisabledScreen() {
  const router = useRouter();
  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.card}>
        <Text style={styles.title}>⚡ Modo Agent-Native &amp; BYOK</Text>
        <Text style={styles.desc}>
          O chat de IA embutido foi desativado. Para usar IA com sua planilha, conecte seu próprio agente via API/MCP usando sua Chave de Planilha em Ajustes, ou envie sua própria chave Gemini no header X-Gemini-API-Key via API.
        </Text>
        <Pressable style={styles.btn} onPress={() => router.replace('/(app)/(tabs)/settings' as any)}>
          <Text style={styles.btnText}>Ir para Ajustes &amp; API</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background.primary, alignItems: 'center', justifyContent: 'center', padding: spacing.lg },
  card: { maxWidth: 460, width: '100%', backgroundColor: colors.background.secondary, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border.default, padding: spacing.lg, gap: spacing.md },
  title: { fontSize: 18, fontWeight: '700', color: colors.text.primary },
  desc: { fontSize: 14, lineHeight: 20, color: colors.text.secondary },
  btn: { backgroundColor: colors.accent.purple, borderRadius: radius.md, paddingVertical: 12, alignItems: 'center' },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
});
