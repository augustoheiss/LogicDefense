/**
 * Sekundo — QA R2, SIT, UAT & Drive Tree Blindagem Security Regression Suite
 *
 * Validates:
 * 1. Mobile Multi-Spreadsheet Drive Loading (two or more spreadsheets loaded simultaneously
 *    without replacing each other across `/drive`, `/share`, `/hoje`, `/`, `/schedule-hub`,
 *    `/territory-map`, and `/territory-checklist`).
 * 2. SEC-CRIT-01: Server-enforced `drive.file` ONLY OAuth scope (`drive.readonly` permanently
 *    retired and `include_granted_scopes: false`), guaranteeing zero access to other Drive
 *    folders even under full frontend compromise.
 * 3. SEC-HIGH-01: Fail-closed anti-phishing quarantine by default, tree ancestry containment,
 *    `00_Privado_Host` isolation, and My Drive root-pinning rejection.
 * 4. SEC-HIGH-02: Zero-Scan query guard blocking boolean `OR`/`NOT`/parenthesis/newline bypasses.
 * 5. SEC-HIGH-03: Cryptographic erasure on logout (vault key + envelope + all Drive caches wiped)
 *    and reader-mode privacy (never persists `participants` on reader pulls).
 * 6. SEC-MED-02: Removal of `innerHTML` sink in `CosmicBackground.tsx` and host allowlist in
 *    `extractDriveFileIdFromInput`.
 */

import { describe, it, expect } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  decodeSheetsToWorkspaceState,
  diagnoseDriveFolderFile,
  computeHojeCockpitSummary,
  parseAppManifestYaml,
  DEFAULT_SEKUNDO_APP_YAML,
  assertFileBelongsToSekundoTree,
  assertConfinedDriveQuery,
  isForbiddenDriveRootFolderName,
  auditFolderPermissionsForInheritanceLeak,
  auditCompartmentFilePermissions,
  computeDriveHostDigest,
} from '../index';

const repoRoot = path.resolve(__dirname, '../../../..');

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(repoRoot, relPath), 'utf8');
}

describe('SEC-CRIT-01 & SEC-HIGH — Blindagem Total da Árvore Sekundo no Google Drive', () => {
  it('SEC-CRIT-01: locks OAuth strictly to drive.file with include_granted_scopes: false and disables drive.readonly', () => {
    const authSrc = readRepoFile('packages/app/src/sync/googleDriveAuth.ts');
    const panelSrc = readRepoFile('packages/app/src/components/share/DriveFolderHealthPanel.tsx');
    const guiaSrc = readRepoFile('packages/app/src/app/guia.tsx');

    // Never request drive.readonly in OAuth scope string
    expect(authSrc).not.toContain('https://www.googleapis.com/auth/drive.readonly');
    expect(guiaSrc).not.toContain('https://www.googleapis.com/auth/drive.readonly');
    // Never request broad full drive scope
    expect(authSrc).not.toContain("https://www.googleapis.com/auth/drive'");
    expect(authSrc).not.toContain('https://www.googleapis.com/auth/drive"');
    expect(authSrc).not.toContain('https://www.googleapis.com/auth/drive ');
    // Explicitly prevents Google from silently re-attaching old broad scopes
    expect(authSrc).toContain('include_granted_scopes: false');
    // Discovery mode permanently locked to CASA-free drive.file
    expect(authSrc).toContain("return 'folder_sandbox_casa_free'");
    // UI no longer exposes the dangerous drive.readonly toggle button
    expect(panelSrc).not.toContain('drive-mode-zero-click');
    expect(panelSrc).toContain('Blindagem Total da Árvore Sekundo');
  });

  it('SEC-HIGH-01: enforces fail-closed quarantine by default, blocks My Drive pinning, and isolates 00_Privado_Host', () => {
    const adapterSrc = readRepoFile('packages/app/src/sync/googleDriveSheetsAdapter.ts');
    const driveScreenSrc = readRepoFile('packages/app/src/app/drive.tsx');
    const panelSrc = readRepoFile('packages/app/src/components/share/DriveFolderHealthPanel.tsx');
    const sharePanelSrc = readRepoFile('packages/app/src/components/share/GoogleDrivePrivateSharePanel.tsx');
    const storeSrc = readRepoFile('packages/app/src/sync/driveWorkspaceStore.ts');

    // pullSpaceFromDrive defaults to enforceHostQuarantine = true (fail-closed)
    expect(adapterSrc).toContain('const shouldEnforceQuarantine = options?.enforceHostQuarantine !== false;');
    // Never persists snapshots for 00_Privado_Host / personal_finance
    expect(adapterSrc).toContain('if (!options?.skipSaveBaseSnapshot && !isStrictPrivateHost)');
    // Reader pulls never store participants in localStorage snapshot or workspace store
    expect(adapterSrc).toContain('participants: meta.canEdit ? decoded.participants : []');
    expect(storeSrc).toContain("pulled.effectiveRole === 'admin' ? pulled.decoded.participants : []");
    // Picker, Share Pull, Sync Pull, and Folder Panel all enforce quarantine with trustedHostDigests
    expect(driveScreenSrc).toContain('enforceHostQuarantine: true');
    expect(driveScreenSrc).toContain('assertFileBelongsToSekundoTree');
    expect(panelSrc).toContain('isForbiddenDriveRootFolderName');
    expect(panelSrc).toContain('enforceHostQuarantine: true');
    expect(sharePanelSrc).toContain('enforceHostQuarantine: true');
    expect(storeSrc).toContain('enforceHostQuarantine: true');
    // Private host compartment blocked in upsertDriveLinkedEventFromDecoded & saveDriveSpaceBinding
    expect(storeSrc).toContain("binding.compartmentId === 'private_host'");
    expect(adapterSrc).toContain("binding.compartmentId === 'private_host'");
  });

  it('SEC-HIGH-03: enforces cryptographic erasure on logout (key + envelope) and complete Drive cache wipe', () => {
    const authSrc = readRepoFile('packages/app/src/sync/googleDriveAuth.ts');
    const storeSrc = readRepoFile('packages/app/src/sync/driveWorkspaceStore.ts');

    // Origin-bound AES-GCM AAD
    expect(authSrc).toContain('additionalData: getVaultOriginAad()');
    // Cryptographic erasure deletes BOTH envelopes AND CryptoKey store on logout
    expect(authSrc).toContain('[AUTH_VAULT_STORE_ENVELOPES, AUTH_VAULT_STORE_KEYS]');
    expect(authSrc).toContain('tx.objectStore(AUTH_VAULT_STORE_KEYS).delete(AUTH_VAULT_KEY_ID)');
    // Full Drive localStorage purge includes v2 multi-file bindings, pinned root, host digests, cap blobs, and drive_* stores
    for (const key of [
      'sekundo:drive_file_bindings_v2',
      'sekundo:drive_pinned_root_v1:',
      'sekundo:drive_host_digests_v2:',
      'sekundo:drive_manual_engines_v1:',
      'sekundo:cap_blob:',
      'sekundo:last_active_event_id_v1',
      'sekundo_roster_swaps_drive_',
      'sekundo:activity_log_v1:drive_',
    ]) {
      expect(authSrc).toContain(key);
    }
    // IndexedDB / AsyncStorage teardown cleans drive_* sub-stores while keeping local PC bases untouched
    expect(storeSrc).toContain('sekundo_roster_swaps_${id}');
    expect(storeSrc).toContain('sekundo:activity_log_v1:${id}');
    expect(storeSrc).toContain('sekundo:ledger_v1:${id}');
  });

  it('SEC-MED-02: removes innerHTML sink from CosmicBackground and validates URL hosts in extractDriveFileIdFromInput', () => {
    const cosmicSrc = readRepoFile('packages/app/src/components/ui/CosmicBackground.tsx');
    const adapterSrc = readRepoFile('packages/app/src/sync/googleDriveSheetsAdapter.ts');
    const guiaSrc = readRepoFile('packages/app/src/app/guia.tsx');

    expect(cosmicSrc).not.toContain('.innerHTML');
    expect(cosmicSrc).toContain('style.textContent');
    expect(adapterSrc).toContain('allowedHosts.has(host)');
    expect(guiaSrc).toContain('/^https:\\/\\//i.test(step.action.externalUrl)');
  });
});

describe('QA R2 / SIT / UAT — Multi-Spreadsheet Simultaneous Loading Across Mobile & Desktop', () => {
  it('QA R2 Contract: supports multiple simultaneous Drive spreadsheets in storage, /drive, /share, /hoje, Home, Escalas, and Mapa', () => {
    const adapterSrc = readRepoFile('packages/app/src/sync/googleDriveSheetsAdapter.ts');
    const storeSrc = readRepoFile('packages/app/src/sync/driveWorkspaceStore.ts');
    const driveSrc = readRepoFile('packages/app/src/app/drive.tsx');
    const panelSrc = readRepoFile('packages/app/src/components/share/DriveFolderHealthPanel.tsx');
    const sharePanelSrc = readRepoFile('packages/app/src/components/share/GoogleDrivePrivateSharePanel.tsx');
    const hojeSrc = readRepoFile('packages/app/src/app/hoje.tsx');
    const homeSrc = readRepoFile('packages/app/src/app/index.tsx');
    const schedSrc = readRepoFile('packages/app/src/app/schedule-hub.tsx');
    const mapSrc = readRepoFile('packages/app/src/app/territory-map.tsx');
    const checkSrc = readRepoFile('packages/app/src/app/territory-checklist.tsx');

    // Multi-file binding registry keyed by fileId (never overwrites sibling spreadsheets in same space)
    expect(adapterSrc).toContain("const DRIVE_FILE_BINDINGS_STORAGE_KEY = 'sekundo:drive_file_bindings_v2'");
    expect(adapterSrc).toContain('export function loadAllDriveFileBindings');
    expect(adapterSrc).toContain('export function loadDriveFileBindingById');
    expect(adapterSrc).toContain('export function removeDriveFileBinding');

    // Hydrates ALL connected Drive fileIds & resolves by target engine
    expect(storeSrc).toContain('const allBindings = loadAllDriveFileBindings()');
    expect(storeSrc).toContain('export function resolvePreferredEventForEngine');
    expect(storeSrc).toContain('export function getActiveDriveOperationalEvents');

    // /drive keeps an array of simultaneously loaded sheets + Combined "Todas Juntas" mode
    expect(driveSrc).toContain('const [loadedSheets, setLoadedSheets] = useState<LoadedDriveSheetEntry[]>([])');
    expect(driveSrc).toContain('drive-loaded-sheets-tray');
    expect(driveSrc).toContain('drive-view-all-sheets-pill');
    expect(driveSrc).toContain('scheduleTargetEventId');
    expect(driveSrc).toContain('territoryTargetEventId');

    // Folder panel shows loaded badges + 1-tap "Carregar Todas"
    expect(panelSrc).toContain('drive-load-all-ready-btn');
    expect(panelSrc).toContain('✅ Carregada');

    // /share shows multiple connected spreadsheets per space + "Adicionar outra planilha"
    expect(sharePanelSrc).toContain('Planilhas conectadas simultaneamente neste espaço');
    expect(sharePanelSrc).toContain('Adicionar outra planilha');

    // /hoje aggregates multiple Drive operational spreadsheets together
    expect(hojeSrc).toContain('driveMultiSchedule');
    expect(hojeSrc).toContain('driveMultiTerritory');
    expect(hojeSrc).toContain('getActiveDriveOperationalEvents');

    // Home, Escalas, Mapa, Checklist resolve per-engine Drive bases cleanly
    expect(homeSrc).toContain("resolvePreferredEventForEngine(undefined, events, 'territory_logistics')");
    expect(homeSrc).toContain("resolvePreferredEventForEngine(undefined, events, 'roster_assignments')");
    expect(schedSrc).toContain("resolvePreferredEventForEngine(rawEventId, events, 'roster_assignments')");
    expect(mapSrc).toContain("resolvePreferredEventForEngine(rawEventId, events, 'territory_logistics')");
    expect(checkSrc).toContain("resolvePreferredEventForEngine(rawEventId, events, 'territory_logistics')");
  });

  it('UAT End-to-End Simulation: mobile user loads Sheet A (Escalas) AND Sheet B (Territórios) simultaneously while blocking third-party phishing & private leaks', () => {
    const hostEmail = 'anfitriao.unidade@example.org';
    const hostDigest = computeDriveHostDigest(hostEmail);
    const authorizedSandboxIds = ['folder-sekundo-root', 'folder-03-equipe', 'folder-04-consulta'];

    // Sheet A: Schedules spreadsheet inside Sekundo/03_Equipe_Operacoes
    const sheetATabs: Record<string, string[][]> = {
      Programacao: [
        ['Chave', 'Tipo', 'Sessao_Data', 'Titulo_Parte', 'Titular', 'Ajudante', 'Sala'],
        ['01', 'header', '02/01/2027', 'Semana 02/01/2027', '', '', ''],
        ['01-01', 'slot', '02/01/2027', '1. Abertura Operacional', 'Participante 01', 'Participante 02', 'Auditório'],
        ['01-02', 'slot', '02/01/2027', '2. Leitura e Logística', 'Participante 03', '', 'Auditório'],
      ],
    };

    // Sheet B: Separate Territories spreadsheet in the SAME Sekundo/03_Equipe_Operacoes folder
    const sheetBTabs: Record<string, string[][]> = {
      Territorios: [
        ['Chave', 'Tipo', 'Territorio', 'Localidade', 'Logradouro', 'Cidade', 'UF', 'Latitude', 'Longitude', 'Trabalhado'],
        ['01', 'header', 'T01', 'Centro Norte', '', 'Cidade Demo', 'SP', '', '', '0'],
        ['01-01', 'territory', 'T01', 'Centro Norte', 'Rua Alfa, 100', 'Cidade Demo', 'SP', '-23.5505', '-46.6333', '0'],
        ['01-02', 'territory', 'T01', 'Centro Norte', 'Rua Beta, 200', 'Cidade Demo', 'SP', '-23.5515', '-46.6343', '1'],
      ],
    };

    // Tree containment check passes for BOTH Sheet A and Sheet B
    expect(
      assertFileBelongsToSekundoTree({
        fileId: 'file-sheet-a-escalas',
        parents: ['folder-03-equipe'],
        compartmentId: 'unit_operations',
        targetSpaceId: 'unit_operations',
        authorizedFolderIds: authorizedSandboxIds,
      }).allowed
    ).toBe(true);

    expect(
      assertFileBelongsToSekundoTree({
        fileId: 'file-sheet-b-territorios',
        parents: ['folder-03-equipe'],
        compartmentId: 'unit_operations',
        targetSpaceId: 'unit_operations',
        authorizedFolderIds: authorizedSandboxIds,
      }).allowed
    ).toBe(true);

    // Decode & diagnose both spreadsheets
    const decodedA = decodeSheetsToWorkspaceState(sheetATabs);
    const decodedB = decodeSheetsToWorkspaceState(sheetBTabs);
    const diagA = diagnoseDriveFolderFile({
      fileId: 'file-sheet-a-escalas',
      name: 'Escalas_Unidade_2027',
      compartmentId: 'unit_operations',
      ownedByMe: false,
      ownerEmail: hostEmail,
      trustedHostDigests: [hostDigest],
      tabsByName: sheetATabs,
      decoded: decodedA,
    });
    const diagB = diagnoseDriveFolderFile({
      fileId: 'file-sheet-b-territorios',
      name: 'Territorios_Unidade_2027',
      compartmentId: 'unit_operations',
      ownedByMe: false,
      ownerEmail: hostEmail,
      trustedHostDigests: [hostDigest],
      tabsByName: sheetBTabs,
      decoded: decodedB,
    });

    expect(diagA.status).toBe('ok');
    expect(diagA.canRender).toBe(true);
    expect(diagB.status).toBe('ok');
    expect(diagB.canRender).toBe(true);

    // Combined multi-sheet view aggregates BOTH simultaneously!
    const combinedSchedules = [...decodedA.scheduleRegistry, ...decodedB.scheduleRegistry];
    const combinedTerritories = [...decodedA.territoryRegistry, ...decodedB.territoryRegistry];
    expect(combinedSchedules.length).toBe(3);
    expect(combinedTerritories.length).toBe(3);

    // Cockpit Hoje renders BOTH schedules AND territories from the two spreadsheets together!
    const manifest = parseAppManifestYaml(DEFAULT_SEKUNDO_APP_YAML);
    const hojeSummary = computeHojeCockpitSummary(manifest, [], {
      scheduleRegistry: combinedSchedules,
      territoryRegistry: combinedTerritories,
    });
    expect(hojeSummary.totals.compromissos).toBeGreaterThanOrEqual(2);
    expect(hojeSummary.totals.territorios).toBeGreaterThanOrEqual(1);

    // Adversarial Attack Simulation 1: Attacker injects a third-party Drive link (`evil@attacker.org`)
    const thirdPartyAttack = diagnoseDriveFolderFile({
      fileId: 'file-evil-phish-99',
      name: 'Folha_Pagamento_Falsa',
      compartmentId: 'unit_operations',
      ownedByMe: false,
      ownerEmail: 'evil@attacker.org',
      trustedHostDigests: [hostDigest],
      tabsByName: sheetATabs,
    });
    expect(thirdPartyAttack.status).toBe('quarantined');
    expect(thirdPartyAttack.canRender).toBe(false);

    // Adversarial Attack Simulation 2: Attacker attempts to pull a personal file outside Sekundo/ tree
    const outsideDriveFile = assertFileBelongsToSekundoTree({
      fileId: 'file-imposto-renda-pessoal',
      parents: ['folder-documentos-pessoais-fora-sekundo'],
      properties: {},
      authorizedFolderIds: authorizedSandboxIds,
    });
    expect(outsideDriveFile.allowed).toBe(false);
    expect(outsideDriveFile.reason).toBe('outside_sekundo_tree');

    // Adversarial Attack Simulation 3: Attacker attempts query injection to scan other Drive folders
    expect(() =>
      assertConfinedDriveQuery("'folder-03-equipe' in parents or mimeType != 'x' and trashed=false")
    ).toThrow(/OR\/NOT/i);

    // Adversarial Attack Simulation 4: Attacker tries to pin "Meu Drive" root or leak 00_Privado_Host
    expect(isForbiddenDriveRootFolderName('Meu Drive')).toBe(true);
    const rootLeakAudit = auditFolderPermissionsForInheritanceLeak('root_private', [
      { id: 'p1', type: 'user', role: 'owner', emailAddress: hostEmail },
      { id: 'p2', type: 'user', role: 'reader', emailAddress: 'intruso@example.org' },
    ]);
    expect(rootLeakAudit.safe).toBe(false);
    expect(rootLeakAudit.hasInheritanceLeak).toBe(true);

    const privateFileLeak = auditCompartmentFilePermissions(
      'private_host',
      'Minhas_Financas_Pessoais',
      'file-priv-99',
      [
        { id: 'p1', type: 'user', role: 'owner', emailAddress: hostEmail },
        { id: 'p2', type: 'anyone', role: 'reader' },
      ]
    );
    expect(privateFileLeak.safe).toBe(false);
    expect(privateFileLeak.hasPublicLinkLeak).toBe(true);
  });
});
