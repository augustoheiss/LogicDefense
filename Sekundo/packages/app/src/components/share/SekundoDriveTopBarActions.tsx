/**
 * SekundoDriveTopBarActions — Compact Top-Bar `Drive` + `Sincronizar` Controls
 *
 * Security & Clarity Rules:
 * - Always renders the 1-word `Drive` button (navigates to `/share`).
 * - Renders `Sincronizar` right next to `Drive` ONLY when the currently open Event/Base
 *   is explicitly linked to a private Google Drive spreadsheet (`event.config.driveSync`).
 * - When viewing a Local-Only PC base, `Sincronizar` is intentionally hidden so local PC
 *   spreadsheets are NEVER accidentally pushed to Google Drive.
 */

import React, { useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import type { EventState } from '@sekundo/core';
import {
  isDriveLinkedEvent,
  syncDriveLinkedEvent,
  type DriveEventSyncExecutionResult,
} from '../../sync/driveWorkspaceStore';
import { SekundoButton } from '../ui/kit';

export interface SekundoDriveTopBarActionsProps {
  activeEvent?: EventState | null;
  onOpenDrive?: () => void;
  onSynced?: (result: DriveEventSyncExecutionResult) => void | Promise<void>;
  onStatusMessage?: (msg: string) => void;
}

export function SekundoDriveTopBarActions({
  activeEvent,
  onOpenDrive,
  onSynced,
  onStatusMessage,
}: SekundoDriveTopBarActionsProps) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  const driveLinked = isDriveLinkedEvent(activeEvent);
  const isReader = activeEvent?.config.driveSync?.role === 'reader';

  const handleOpenDrive = () => {
    if (onOpenDrive) {
      onOpenDrive();
      return;
    }
    const id = activeEvent?.config.id;
    router.push(`/share${id ? `?id=${encodeURIComponent(id)}` : ''}` as any);
  };

  const handleQuickSync = async () => {
    if (!activeEvent || !driveLinked || busy) return;
    try {
      setBusy(true);
      onStatusMessage?.(
        isReader
          ? `Puxando atualizações de "${activeEvent.config.name}"...`
          : `Sincronizando "${activeEvent.config.name}" com Google Drive...`
      );
      const res = await syncDriveLinkedEvent({
        event: activeEvent,
        mode: isReader ? 'pull' : 'push',
      });
      await onSynced?.(res);
      onStatusMessage?.(`✓ ${res.message}`);
    } catch (err: any) {
      onStatusMessage?.(`Erro ao sincronizar: ${err?.message || 'falha na conexão Google Drive.'}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <SekundoButton
        testID="topbar-btn-drive"
        size="sm"
        variant="secondary"
        icon="share"
        label="Drive"
        onPress={handleOpenDrive}
      />
      {driveLinked && (
        <SekundoButton
          testID="topbar-btn-drive-sync"
          size="sm"
          variant="primary"
          icon={isReader ? 'download' : 'sync'}
          label={busy ? 'Sincronizando…' : isReader ? 'Puxar' : 'Sincronizar'}
          disabled={busy}
          onPress={handleQuickSync}
        />
      )}
    </View>
  );
}
