/**
 * Page: pdf-mapper (Mobile Native Fallback)
 *
 * Clean themed fallback notifying the user that interactive PDF coordinate
 * mapping is optimized for desktop web screens, with direct links to Forms & Studio.
 */

import React from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { SekundoAppShell, SekundoEmptyState } from '../components/ui/kit';

export default function MobilePDFMapper() {
  const router = useRouter();

  return (
    <SekundoAppShell
      activeRoute="pdf-mapper"
      title="Mapeador de Coordenadas PDF"
      subtitle="Marcação milimétrica disponível na versão desktop"
    >
      <View style={{ flex: 1, justifyContent: 'center', padding: 24 }}>
        <SekundoEmptyState
          icon="studio"
          title="Recurso otimizado para Desktop"
          description="O mapeamento interativo de coordenadas em milímetros requer tela desktop. No mobile você pode preencher e exportar formulários já mapeados."
          primaryAction={{
            label: 'Abrir Formulários Oficiais',
            icon: 'printer',
            onPress: () => router.push('/pdf-forms' as any),
          }}
          secondaryAction={{
            label: 'Voltar',
            icon: 'arrowLeft',
            onPress: () => router.back(),
          }}
        />
      </View>
    </SekundoAppShell>
  );
}
