/**
 * Sekundo — Folder Sandbox `Sekundo/` Hierarchy, Anti-Inheritance Leak,
 * Anti-Drive-Phishing Quarantine & Spreadsheet Diagnostics Test Suite (Clean-Room)
 */

import { describe, it, expect } from 'vitest';
import {
  SEKUNDO_FOLDER_ROOT_NAME,
  SEKUNDO_FOLDER_COMPARTMENTS,
  SEKUNDO_SUBFOLDER_COMPARTMENTS,
  resolveCompartmentIdFromFolderMeta,
  assertFolderCompartmentShareAllowed,
  auditFolderPermissionsForInheritanceLeak,
  auditCompartmentFilePermissions,
  assertConfinedDriveQuery,
  isForbiddenDriveRootFolderName,
  assertFileBelongsToSekundoTree,
  detectShiftedHeaderRow,
  autoShiftSpreadsheetTabsHeaders,
  diagnoseDriveFolderFile,
  decodeSheetsToWorkspaceState,
  SHEET_TAB_NAMES,
} from '../index';

describe('Folder Sandbox Sekundo/ — Hierarchy & Anti-Inheritance Security Guards', () => {
  it('defines the 5 canonical isolated compartments under private root Sekundo/', () => {
    expect(SEKUNDO_FOLDER_ROOT_NAME).toBe('Sekundo');
    expect(SEKUNDO_SUBFOLDER_COMPARTMENTS.map((c) => c.folderName)).toEqual([
      '00_Privado_Host',
      '01_Admins_Governanca',
      '02_Financeiro_Unidade',
      '03_Equipe_Operacoes',
      '04_Consulta_Publica',
    ]);
    expect(SEKUNDO_FOLDER_COMPARTMENTS.root_private.shareable).toBe(false);
    expect(SEKUNDO_FOLDER_COMPARTMENTS.private_host.shareable).toBe(false);
    expect(SEKUNDO_FOLDER_COMPARTMENTS.public_readonly.allowsEditors).toBe(false);
    expect(SEKUNDO_FOLDER_COMPARTMENTS.unit_operations.allowsEditors).toBe(true);

    expect(
      resolveCompartmentIdFromFolderMeta({
        folderName: 'Qualquer Nome',
        properties: { sekundo_compartment: 'unit_finance' },
      })
    ).toBe('unit_finance');
    expect(
      resolveCompartmentIdFromFolderMeta({
        folderName: '03_Equipe_Operacoes',
      })
    ).toBe('unit_operations');
  });

  it('SEC-01: hard-blocks sharing Sekundo/ root or 00_Privado_Host and blocks writer grants on 04_Consulta_Publica', () => {
    expect(() => assertFolderCompartmentShareAllowed('root_private', 'reader')).toThrow(/Anti-Herança/i);
    expect(() => assertFolderCompartmentShareAllowed('private_host', 'reader')).toThrow(/Anti-Herança/i);
    expect(() => assertFolderCompartmentShareAllowed('public_readonly', 'writer')).toThrow(/reader/i);

    expect(() => assertFolderCompartmentShareAllowed('public_readonly', 'reader')).not.toThrow();
    expect(() => assertFolderCompartmentShareAllowed('unit_operations', 'writer')).not.toThrow();
    expect(() => assertFolderCompartmentShareAllowed('admin_governance', 'writer')).not.toThrow();
  });

  it('SEC-01: audits Google Drive permissions and catches root inheritance leaks, private folder leaks, public links, and unexpected writers', () => {
    const ownerPerm = { id: 'p-owner', type: 'user', role: 'owner', emailAddress: 'host@example.org' };
    const guestReader = { id: 'p-guest', type: 'user', role: 'reader', emailAddress: 'membro01@example.org' };
    const publicAnyone = { id: 'p-pub', type: 'anyone', role: 'reader' };
    const strayWriter = { id: 'p-wr', type: 'user', role: 'writer', emailAddress: 'editor01@example.org' };

    // Clean root folder -> SAFE
    const cleanRoot = auditFolderPermissionsForInheritanceLeak('root_private', [ownerPerm]);
    expect(cleanRoot.safe).toBe(true);
    expect(cleanRoot.hasInheritanceLeak).toBe(false);

    // Shared root folder -> CRITICAL INHERITANCE LEAK!
    const leakedRoot = auditFolderPermissionsForInheritanceLeak('root_private', [ownerPerm, guestReader]);
    expect(leakedRoot.safe).toBe(false);
    expect(leakedRoot.hasInheritanceLeak).toBe(true);
    expect(leakedRoot.offendingPermissionIds).toContain('p-guest');

    // Shared 00_Privado_Host -> LEAK!
    const leakedPrivate = auditFolderPermissionsForInheritanceLeak('private_host', [ownerPerm, guestReader]);
    expect(leakedPrivate.safe).toBe(false);
    expect(leakedPrivate.hasInheritanceLeak).toBe(true);

    // Accidental public anyone link in 03_Equipe_Operacoes -> LEAK!
    const leakedPublic = auditFolderPermissionsForInheritanceLeak('unit_operations', [ownerPerm, guestReader, publicAnyone]);
    expect(leakedPublic.safe).toBe(false);
    expect(leakedPublic.hasPublicLinkLeak).toBe(true);
    expect(leakedPublic.offendingPermissionIds).toEqual(['p-pub']);

    // Unexpected writer in 04_Consulta_Publica -> LEAK!
    const badWriter = auditFolderPermissionsForInheritanceLeak('public_readonly', [ownerPerm, guestReader, strayWriter]);
    expect(badWriter.safe).toBe(false);
    expect(badWriter.hasUnexpectedWriterLeak).toBe(true);
    expect(badWriter.offendingPermissionIds).toEqual(['p-wr']);
  });

  it('SEC-03 (Zero-Scan Guard): blocks unbounded Drive queries and allows only parent-folder or sekundo_* confined queries', () => {
    // Open scan across the user's entire personal Drive -> HARD BLOCKED!
    expect(() =>
      assertConfinedDriveQuery("mimeType='application/vnd.google-apps.spreadsheet' and trashed=false")
    ).toThrow(/Zero-Scan Security Guard/i);
    expect(() => assertConfinedDriveQuery('sharedWithMe=true and trashed=false')).toThrow(
      /Zero-Scan Security Guard/i
    );

    // Confined to a specific authorized folder -> ALLOWED
    expect(() =>
      assertConfinedDriveQuery(
        "'1AbCdEfGhIjKlMnOpQrSt' in parents and mimeType='application/vnd.google-apps.spreadsheet' and trashed=false"
      )
    ).not.toThrow();

    // Confined strictly to official Sekundo folder metadata -> ALLOWED
    expect(() =>
      assertConfinedDriveQuery(
        "mimeType='application/vnd.google-apps.folder' and trashed=false and properties has { key='sekundo_root' and value='true' }"
      )
    ).not.toThrow();
  });
});

describe('Folder Sandbox Diagnostics — Anti-Phishing Quarantine & Complete Spreadsheet Error Detection', () => {
  it('SEC-02 (Anti-Drive-Phishing): quarantines third-party shared spreadsheets until ownerEmail is explicitly trusted', () => {
    const tabsByName = {
      Programacao: [
        ['Chave', 'Tipo', 'Sessao_Data', 'Titulo_Parte', 'Titular'],
        ['01-01', 'slot', '28/12/2026', 'Abertura', 'Participante 01'],
      ],
    };

    const quarantined = diagnoseDriveFolderFile({
      fileId: 'file-phish-01',
      name: 'Sekundo_Pacote_Externo',
      compartmentId: 'unit_operations',
      ownedByMe: false,
      ownerEmail: 'desconhecido@example.org',
      trustedHostEmails: ['host-confiavel@example.org'],
      tabsByName,
    });
    expect(quarantined.status).toBe('quarantined');
    expect(quarantined.canRender).toBe(false);
    expect(quarantined.issues[0].code).toBe('QUARANTINE_UNTRUSTED_HOST');

    // Once trusted -> renders cleanly
    const approved = diagnoseDriveFolderFile({
      fileId: 'file-phish-01',
      name: 'Sekundo_Pacote_Externo',
      compartmentId: 'unit_operations',
      ownedByMe: false,
      ownerEmail: 'desconhecido@example.org',
      trustedHostEmails: ['host-confiavel@example.org', 'desconhecido@example.org'],
      tabsByName,
    });
    expect(approved.status).toBe('ok');
    expect(approved.canRender).toBe(true);
    expect(approved.detectedEngines).toContain('roster_assignments');
  });

  it('COMP-01: detects unsupported MIME types, drive.file scope locks, empty sheets, and security limits clearly', () => {
    const unsupported = diagnoseDriveFolderFile({
      fileId: 'file-img-01',
      name: 'Foto_Mural.jpg',
      mimeType: 'image/jpeg',
      ownedByMe: true,
    });
    expect(unsupported.status).toBe('error');
    expect(unsupported.canRender).toBe(false);
    expect(unsupported.issues[0].code).toBe('ERR_UNSUPPORTED_FILE_TYPE');

    const scopeLocked = diagnoseDriveFolderFile({
      fileId: 'file-locked-01',
      name: 'Nova_Planilha_Manual',
      ownedByMe: true,
      accessDeniedUnderDriveFileScope: true,
    });
    expect(scopeLocked.status).toBe('error');
    expect(scopeLocked.needsPickerAuthorization).toBe(true);
    expect(scopeLocked.issues[0].code).toBe('ERR_DRIVE_FILE_SCOPE_NEEDED');

    const empty = diagnoseDriveFolderFile({
      fileId: 'file-empty-01',
      name: 'Planilha_Vazia',
      ownedByMe: true,
      tabsByName: { Página1: [['', ''], ['', '']] },
    });
    expect(empty.status).toBe('error');
    expect(empty.issues[0].code).toBe('ERR_EMPTY_SPREADSHEET');

    const tooManyTabs = diagnoseDriveFolderFile({
      fileId: 'file-huge-01',
      name: 'Planilha_20_Abas',
      ownedByMe: true,
      totalVisibleTabCount: 20,
      tabsByName: { Aba1: [['Data', 'Valor'], ['2026-12-27', '10']] },
    });
    expect(tooManyTabs.status).toBe('error');
    expect(tooManyTabs.issues[0].code).toBe('ERR_SECURITY_LIMIT_EXCEEDED');
  });

  it('COMP-02: detects shifted headers on Row 3 and recovers cleanly via autoShiftSpreadsheetTabsHeaders()', () => {
    const shiftedTabs: Record<string, string[][]> = {
      Página1: [
        ['PLANILHA OFICIAL DA UNIDADE — 4º TRIMESTRE'],
        ['Atualizada em Dezembro'],
        ['Sessao_Data', 'Titulo_Parte', 'Titular', 'Ajudante', 'Sala'],
        ['28/12/2026', 'Discurso Principal', 'Participante 01', 'Participante 02', 'Auditório'],
      ],
    };

    const shiftInfo = detectShiftedHeaderRow('Página1', shiftedTabs['Página1']);
    expect(shiftInfo).not.toBeNull();
    expect(shiftInfo?.sheetRowNumber).toBe(3);

    const beforeShift = diagnoseDriveFolderFile({
      fileId: 'file-shifted-01',
      name: 'Escala_Com_Titulo_Topo',
      ownedByMe: true,
      tabsByName: shiftedTabs,
    });
    expect(beforeShift.status).toBe('error');
    expect(beforeShift.canAutoShiftHeaders).toBe(true);
    expect(beforeShift.issues[0].code).toBe('ERR_HEADER_NOT_ON_ROW_1');
    expect(beforeShift.issues[0].rowNumber).toBe(3);

    const { shiftedTabs: fixedTabs } = autoShiftSpreadsheetTabsHeaders(shiftedTabs);
    const afterShift = diagnoseDriveFolderFile({
      fileId: 'file-shifted-01',
      name: 'Escala_Com_Titulo_Topo',
      ownedByMe: true,
      tabsByName: fixedTabs,
    });
    expect(afterShift.status).toBe('ok');
    expect(afterShift.canRender).toBe(true);
    expect(afterShift.detectedEngines).toContain('roster_assignments');
  });

  it('COMP-03: reports ERR_UNKNOWN_ENGINE_SCHEMA with raw headers and recovers when user selects manual forcedEngineId', () => {
    const customTabs: Record<string, string[][]> = {
      MinhaAba: [
        ['Col_Alfa', 'Col_Beta', 'Col_Gama'],
        ['Item X', 'Detalhe Y', 'Ok'],
      ],
    };

    const unknownDiag = diagnoseDriveFolderFile({
      fileId: 'file-custom-01',
      name: 'Planilha_Custom_Sem_Padrao',
      ownedByMe: true,
      tabsByName: customTabs,
    });
    expect(unknownDiag.status).toBe('error');
    expect(unknownDiag.needsManualEngineSelection).toBe(true);
    expect(unknownDiag.issues[0].code).toBe('ERR_UNKNOWN_ENGINE_SCHEMA');
    expect(unknownDiag.rawHeadersByTab['MinhaAba']).toEqual(['Col_Alfa', 'Col_Beta', 'Col_Gama']);

    // Manual override unlocks rendering cleanly
    const forcedDecoded = decodeSheetsToWorkspaceState(customTabs, {
      forcedEngineId: 'generic_wbs',
    });
    expect(forcedDecoded.detectedEngines).toContain('generic_wbs');
    expect(forcedDecoded.extraEngineTabs?.[0].rowCount).toBe(1);
    expect(forcedDecoded.extraEngineTabs?.[0].entries.length).toBeGreaterThanOrEqual(2);

    const forcedDiag = diagnoseDriveFolderFile({
      fileId: 'file-custom-01',
      name: 'Planilha_Custom_Sem_Padrao',
      ownedByMe: true,
      tabsByName: customTabs,
      decoded: forcedDecoded,
      forcedEngineId: 'generic_wbs',
    });
    expect(forcedDiag.status).toBe('ok');
    expect(forcedDiag.canRender).toBe(true);
  });

  it('COMP-04: reports non-blocking row/column warnings (bad date, non-numeric money, bad GPS, corrupted _Sekundo_Meta, empty secondary tab) while still rendering valid data', () => {
    const tabsByName: Record<string, string[][]> = {
      [SHEET_TAB_NAMES.META]: [
        ['Key', 'Value'],
        ['broken_key', 'manual_edit'],
      ],
      Financeiro_Unidade: [
        ['ID', 'Data', 'Descricao', 'Categoria', 'Tipo_Lancamento', 'Valor_BRL'],
        ['f1', '31/02/2026', 'Lançamento Data Quebrada', 'Operacional', 'expense', 'abc'],
        ['f2', '27/12/2026', 'Receita Válida', 'Contribuições', 'income', '350,00'],
      ],
      Territorios: [
        ['Chave', 'Tipo', 'Territorio', 'Logradouro', 'Latitude', 'Longitude'],
        ['01-01', 'territory', 'T01', 'Rua Exemplo 100', '120.5', '-46.63'],
      ],
      Aba_Vazia_Extra: [['', '']],
    };

    const diag = diagnoseDriveFolderFile({
      fileId: 'file-warn-01',
      name: 'Pacote_Com_Avisos',
      ownedByMe: true,
      tabsByName,
    });

    expect(diag.status).toBe('warning');
    expect(diag.canRender).toBe(true);
    const codes = diag.issues.map((i) => i.code);
    expect(codes).toContain('ERR_CORRUPTED_SEKUNDO_META');
    expect(codes).toContain('WARN_EMPTY_TABS_SKIPPED');
    expect(codes).toContain('WARN_PARTIAL_ROWS_INVALID');

    const badDateIssue = diag.issues.find(
      (i) => i.code === 'WARN_PARTIAL_ROWS_INVALID' && i.rawValue === '31/02/2026'
    );
    expect(badDateIssue?.tabName).toBe('Financeiro_Unidade');
    expect(badDateIssue?.rowNumber).toBe(2);

    const badLatIssue = diag.issues.find(
      (i) => i.code === 'WARN_PARTIAL_ROWS_INVALID' && i.rawValue === '120.5'
    );
    expect(badLatIssue?.tabName).toBe('Territorios');
    expect(badLatIssue?.rowNumber).toBe(2);
  });

  it('SEC-02b (HIGH-02 Fail-Closed): quarantines external files when ownedByMe=false even if ownerEmail is hidden/omitted', () => {
    const tabsByName = {
      Programacao: [
        ['Chave', 'Tipo', 'Sessao_Data', 'Titulo_Parte', 'Titular'],
        ['01-01', 'slot', '28/12/2026', 'Abertura', 'Participante 01'],
      ],
    };

    const hiddenOwner = diagnoseDriveFolderFile({
      fileId: 'file-shared-drive-hidden-owner',
      name: 'Planilha_Drive_Compartilhado',
      compartmentId: 'unit_operations',
      ownedByMe: false,
      ownerEmail: undefined,
      trustedHostEmails: ['host-confiavel@example.org'],
      tabsByName,
    });
    expect(hiddenOwner.status).toBe('quarantined');
    expect(hiddenOwner.canRender).toBe(false);
    expect(hiddenOwner.issues[0].code).toBe('QUARANTINE_UNTRUSTED_HOST');
  });

  it('SEC-04 (MED-03 Per-File Audit): flags direct sharing leaks on individual files inside restricted compartments', () => {
    const ownerPerm = { id: 'p-own', type: 'user', role: 'owner', emailAddress: 'host@example.org' };
    const guestPerm = { id: 'p-ext', type: 'user', role: 'reader', emailAddress: 'externo@example.org' };
    const publicPerm = { id: 'p-pub', type: 'anyone', role: 'reader' };
    const writerPerm = { id: 'p-wr', type: 'user', role: 'writer', emailAddress: 'editor@example.org' };

    const leakedPrivateFile = auditCompartmentFilePermissions(
      'private_host',
      'Financas_Privadas',
      'file-priv-01',
      [ownerPerm, guestPerm]
    );
    expect(leakedPrivateFile.safe).toBe(false);
    expect(leakedPrivateFile.hasInheritanceLeak).toBe(true);
    expect(leakedPrivateFile.resourceKind).toBe('file');
    expect(leakedPrivateFile.targetResourceId).toBe('file-priv-01');
    expect(leakedPrivateFile.offendingPermissionIds).toEqual(['p-ext']);

    const publicAdminFile = auditCompartmentFilePermissions(
      'admin_governance',
      'Matriz_Privilegios',
      'file-adm-01',
      [ownerPerm, publicPerm]
    );
    expect(publicAdminFile.safe).toBe(false);
    expect(publicAdminFile.hasPublicLinkLeak).toBe(true);
    expect(publicAdminFile.targetResourceId).toBe('file-adm-01');

    const writerOnReadonlyFile = auditCompartmentFilePermissions(
      'public_readonly',
      'Quadro_Geral',
      'file-pub-01',
      [ownerPerm, guestPerm, writerPerm]
    );
    expect(writerOnReadonlyFile.safe).toBe(false);
    expect(writerOnReadonlyFile.hasUnexpectedWriterLeak).toBe(true);
    expect(writerOnReadonlyFile.offendingPermissionIds).toEqual(['p-wr']);
  });

  it('SEC-HIGH-02: blocks boolean OR/NOT/parenthesis/newline Drive query injection bypasses', () => {
    // Disjunction bypass attempting to dump the entire Drive while keeping a valid parent prefix
    expect(() =>
      assertConfinedDriveQuery("'1AbCdEfGhIjKlMnOpQrSt' in parents or trashed=false")
    ).toThrow(/OR\/NOT/i);
    expect(() =>
      assertConfinedDriveQuery("('1AbCdEfGhIjKlMnOpQrSt' in parents) and trashed=false")
    ).toThrow(/OR\/NOT/i);
    expect(() =>
      assertConfinedDriveQuery("not '1AbCdEfGhIjKlMnOpQrSt' in parents and trashed=false")
    ).toThrow(/OR\/NOT/i);
    // Missing trashed=false
    expect(() =>
      assertConfinedDriveQuery("'1AbCdEfGhIjKlMnOpQrSt' in parents")
    ).toThrow(/trashed=false/i);
    // Control character injection
    expect(() =>
      assertConfinedDriveQuery("'1AbCdEfGhIjKlMnOpQrSt' in parents and trashed=false\nor 1=1")
    ).toThrow(/controle/i);
  });

  it('SEC-HIGH-01: blocks pinning My Drive / Meu Drive root and enforces Sekundo/ tree containment', () => {
    expect(isForbiddenDriveRootFolderName('Meu Drive')).toBe(true);
    expect(isForbiddenDriveRootFolderName('My Drive')).toBe(true);
    expect(isForbiddenDriveRootFolderName('Shared drives')).toBe(true);
    expect(isForbiddenDriveRootFolderName('   ')).toBe(true);
    expect(isForbiddenDriveRootFolderName('Sekundo')).toBe(false);
    expect(isForbiddenDriveRootFolderName('Sekundo_Unidade_01')).toBe(false);

    // Arbitrary personal Drive spreadsheet outside Sekundo/ tree -> blocked
    const outside = assertFileBelongsToSekundoTree({
      fileId: 'personal-tax-2026',
      parents: ['some-personal-folder-id'],
      properties: {},
      authorizedFolderIds: ['sekundo-root-id', 'sekundo-ops-id'],
    });
    expect(outside.allowed).toBe(false);
    expect(outside.reason).toBe('outside_sekundo_tree');

    // File inside 00_Privado_Host targeting shareable space -> hard blocked
    const privLeak = assertFileBelongsToSekundoTree({
      fileId: 'priv-sheet-01',
      parents: ['sekundo-priv-id'],
      compartmentId: 'private_host',
      targetSpaceId: 'unit_operations',
      authorizedFolderIds: ['sekundo-priv-id'],
    });
    expect(privLeak.allowed).toBe(false);
    expect(privLeak.reason).toBe('private_host_share_blocked');

    // Valid operational spreadsheet inside Sekundo/03_Equipe_Operacoes -> allowed
    const inside = assertFileBelongsToSekundoTree({
      fileId: 'ops-sheet-01',
      parents: ['sekundo-ops-id'],
      compartmentId: 'unit_operations',
      targetSpaceId: 'unit_operations',
      authorizedFolderIds: ['sekundo-root-id', 'sekundo-ops-id'],
    });
    expect(inside.allowed).toBe(true);
    expect(inside.reason).toBe('inside_authorized_sandbox');
  });
});
