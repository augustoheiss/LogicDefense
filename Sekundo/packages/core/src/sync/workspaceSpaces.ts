/**
 * Sekundo — Compartmentalized Workspace Spaces & Private-Only Google Drive Security Guards (Phase D1)
 *
 * Enforces two non-negotiable security & privacy invariants at the core layer:
 * 1. Physical Space Compartmentalization (`assertSpaceShareAllowed`):
 *    - Personal financial ledgers (`personal_finance`) are NEVER shareable in collective workspaces.
 *    - Collective unit operations (`unit_operations`: Schedules + Territories) NEVER leak
 *      admin-only `privilege_matrix` or financial tables to readers.
 * 2. Strict Private-Only Google Drive Access (`assertPrivateDrivePermissionOnly`):
 *    - Public permissions (`type: 'anyone'` or `'domain'`) are hard-blocked and throw immediately.
 *    - Only explicit user emails (`type: 'user'`) with `'reader'` or `'writer'` roles are permitted.
 */

export type SekundoSpaceId =
  | 'personal_finance'
  | 'unit_finance'
  | 'unit_operations'
  | 'admin_governance';

export type SekundoSpaceModule =
  | 'personal_finance'
  | 'unit_finance'
  | 'schedules'
  | 'territories'
  | 'territory_cycles'
  | 'privilege_matrix';

export type PrivateDriveRole = 'reader' | 'writer';

export interface PrivateDrivePermissionRequest {
  type: 'user' | 'anyone' | 'domain' | 'group' | string;
  emailAddress?: string;
  role: PrivateDriveRole | string;
}

export interface SekundoSpaceDefinition {
  id: SekundoSpaceId;
  title: string;
  shortLabel: string;
  description: string;
  shareable: boolean;
  privacyBoundary: 'personal_only' | 'restricted_admins' | 'restricted_unit';
  allowedModules: readonly SekundoSpaceModule[];
  defaultModules: readonly SekundoSpaceModule[];
  defaultPrivacySafeMode: boolean;
  driveAccessPolicy: 'private_email_only';
  defaultSpreadsheetPrefix: string;
}

export const SEKUNDO_WORKSPACE_SPACES: Record<SekundoSpaceId, SekundoSpaceDefinition> = {
  personal_finance: {
    id: 'personal_finance',
    title: 'Minhas Finanças Pessoais',
    shortLabel: 'Pessoal',
    description: 'Planilhas financeiras particulares. Bloqueadas fisicamente para compartilhamento coletivo.',
    shareable: false,
    privacyBoundary: 'personal_only',
    allowedModules: ['personal_finance'],
    defaultModules: ['personal_finance'],
    defaultPrivacySafeMode: true,
    driveAccessPolicy: 'private_email_only',
    defaultSpreadsheetPrefix: 'Sekundo_Pessoal_Privado',
  },
  unit_operations: {
    id: 'unit_operations',
    title: 'Pacote da Unidade (Escalas + Territórios)',
    shortLabel: 'Unidade',
    description:
      'Escalas, Territórios e Ciclos compartilhados de forma privada por e-mail. Admins editam; leitores consultam. Nunca inclui finanças nem matriz de privilégios.',
    shareable: true,
    privacyBoundary: 'restricted_unit',
    allowedModules: ['schedules', 'territories', 'territory_cycles'],
    defaultModules: ['schedules', 'territories', 'territory_cycles'],
    defaultPrivacySafeMode: true,
    driveAccessPolicy: 'private_email_only',
    defaultSpreadsheetPrefix: 'Sekundo_Pacote_Unidade',
  },
  admin_governance: {
    id: 'admin_governance',
    title: 'Gestão Interna (Matriz de Privilégios — Só Admins)',
    shortLabel: 'Admins',
    description:
      'Planilha separada exclusivamente para Administradores editarem a Matriz de Privilégios e regras operacionais. Leitores comuns não têm acesso.',
    shareable: true,
    privacyBoundary: 'restricted_admins',
    allowedModules: ['privilege_matrix', 'schedules', 'territories', 'territory_cycles'],
    defaultModules: ['privilege_matrix'],
    defaultPrivacySafeMode: true,
    driveAccessPolicy: 'private_email_only',
    defaultSpreadsheetPrefix: 'Sekundo_Gestao_Admins',
  },
  unit_finance: {
    id: 'unit_finance',
    title: 'Financeiro da Unidade (Separado)',
    shortLabel: 'Tesouraria',
    description:
      'Espaço financeiro coletivo isolado em planilha própria, restrito a tesoureiros (Editores) e auditores (Leitores). Nunca se mistura com contas pessoais.',
    shareable: true,
    privacyBoundary: 'restricted_admins',
    allowedModules: ['unit_finance'],
    defaultModules: ['unit_finance'],
    defaultPrivacySafeMode: true,
    driveAccessPolicy: 'private_email_only',
    defaultSpreadsheetPrefix: 'Sekundo_Financeiro_Unidade',
  },
};

export const SHAREABLE_WORKSPACE_SPACES: readonly SekundoSpaceDefinition[] = [
  SEKUNDO_WORKSPACE_SPACES.unit_operations,
  SEKUNDO_WORKSPACE_SPACES.admin_governance,
  SEKUNDO_WORKSPACE_SPACES.unit_finance,
];

const SIMPLE_EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

/**
 * Hard security guard preventing personal finances, admin privilege matrices,
 * or disallowed modules from leaking into the wrong shared workspace space.
 */
export function assertSpaceShareAllowed(
  spaceId: SekundoSpaceId,
  requestedModules: readonly SekundoSpaceModule[]
): void {
  const def = SEKUNDO_WORKSPACE_SPACES[spaceId];
  if (!def) {
    throw new Error(`Space Guard: espaço desconhecido "${String(spaceId)}".`);
  }
  if (!def.shareable) {
    throw new Error(
      `Space Guard: o espaço "${def.title}" é estritamente pessoal e não pode ser compartilhado.`
    );
  }
  if (!Array.isArray(requestedModules) || requestedModules.length === 0) {
    throw new Error('Space Guard: selecione pelo menos 1 módulo permitido para compartilhar.');
  }
  for (const mod of requestedModules) {
    if (mod === 'personal_finance') {
      throw new Error(
        'Space Guard: dados financeiros pessoais são fisicamente bloqueados em qualquer compartilhamento coletivo.'
      );
    }
    if (!def.allowedModules.includes(mod)) {
      throw new Error(
        `Space Guard: o módulo "${mod}" não é permitido no espaço "${def.title}" (compartimento isolado).`
      );
    }
  }
}

/**
 * Hard security guard enforcing strictly private, email-gated Google Drive sharing.
 * Public permissions (`type: 'anyone'` or `'domain'`) are unconditionally rejected
 * so shared spreadsheets can NEVER be indexed or discovered publicly.
 */
export function assertPrivateDrivePermissionOnly(
  permission: PrivateDrivePermissionRequest
): { type: 'user'; emailAddress: string; role: PrivateDriveRole } {
  if (!permission || permission.type !== 'user') {
    throw new Error(
      'Private Drive Guard: compartilhamento público ("anyone"/"domain") é proibido. Autorize exclusivamente e-mails Google específicos (type: "user").'
    );
  }
  const email = String(permission.emailAddress || '').trim().toLowerCase();
  if (!SIMPLE_EMAIL_RE.test(email)) {
    throw new Error(`Private Drive Guard: informe um endereço de e-mail Google válido ("${email}").`);
  }
  if (permission.role !== 'reader' && permission.role !== 'writer') {
    throw new Error(
      `Private Drive Guard: papel inválido "${String(permission.role)}". Use "reader" (Leitor) ou "writer" (Admin/Editor).`
    );
  }
  return {
    type: 'user',
    emailAddress: email,
    role: permission.role,
  };
}

// ---------------------------------------------------------------------------
// Folder Sandbox `Sekundo/` — Compartmentalized Hierarchy & Anti-Leak Guards
// ---------------------------------------------------------------------------

export const SEKUNDO_FOLDER_ROOT_NAME = 'Sekundo';

export type SekundoFolderCompartmentId =
  | 'root_private'
  | 'private_host'
  | 'admin_governance'
  | 'unit_finance'
  | 'unit_operations'
  | 'public_readonly';

export type SekundoFolderIsolationPolicy =
  | 'strict_no_share'
  | 'admins_only'
  | 'finance_restricted'
  | 'team_mixed_rbac'
  | 'readonly_audience';

export interface SekundoFolderCompartmentDef {
  id: SekundoFolderCompartmentId;
  folderName: string;
  label: string;
  shortLabel: string;
  description: string;
  isolation: SekundoFolderIsolationPolicy;
  shareable: boolean;
  /** Whether writers (`role: 'writer'`) are allowed inside this compartment */
  allowsEditors: boolean;
  defaultSpaceId: SekundoSpaceId;
  driveProperties: Record<string, string>;
}

export const SEKUNDO_FOLDER_COMPARTMENTS: Record<
  SekundoFolderCompartmentId,
  SekundoFolderCompartmentDef
> = {
  root_private: {
    id: 'root_private',
    folderName: SEKUNDO_FOLDER_ROOT_NAME,
    label: 'Sekundo/ (Raiz Privada do Host)',
    shortLabel: 'Raiz Privada',
    description:
      'Pasta-mãe privada no Meu Drive do Anfitrião. NUNCA deve ser compartilhada para impedir vazamento por herança nas subpastas internas.',
    isolation: 'strict_no_share',
    shareable: false,
    allowsEditors: false,
    defaultSpaceId: 'personal_finance',
    driveProperties: {
      sekundo_app: 'sekundo',
      sekundo_root: 'true',
      sekundo_compartment: 'root_private',
      sekundo_isolation: 'strict_no_share',
    },
  },
  private_host: {
    id: 'private_host',
    folderName: '00_Privado_Host',
    label: '00 · Privado do Anfitrião (Isolado)',
    shortLabel: 'Privado',
    description:
      'Compartimento 100% isolado mesmo dentro de Sekundo/. Finanças pessoais, rascunhos e backups privados. Bloqueado fisicamente contra compartilhamento.',
    isolation: 'strict_no_share',
    shareable: false,
    allowsEditors: false,
    defaultSpaceId: 'personal_finance',
    driveProperties: {
      sekundo_app: 'sekundo',
      sekundo_compartment: 'private_host',
      sekundo_isolation: 'strict_no_share',
    },
  },
  admin_governance: {
    id: 'admin_governance',
    folderName: '01_Admins_Governanca',
    label: '01 · Somente Admins (Governança)',
    shortLabel: 'Só Admins',
    description:
      'Restrito ao Anfitrião e Co-Admins (Matriz de Privilégios, Cadastros e Auditoria). Leitores da equipe não enxergam esta subpasta.',
    isolation: 'admins_only',
    shareable: true,
    allowsEditors: true,
    defaultSpaceId: 'admin_governance',
    driveProperties: {
      sekundo_app: 'sekundo',
      sekundo_compartment: 'admin_governance',
      sekundo_isolation: 'admins_only',
    },
  },
  unit_finance: {
    id: 'unit_finance',
    folderName: '02_Financeiro_Unidade',
    label: '02 · Financeiro da Unidade (Tesouraria)',
    shortLabel: 'Financeiro',
    description:
      'Isolado inclusive dos admins operacionais. Apenas tesoureiros (Editores) e auditores (Leitores) autorizados por e-mail.',
    isolation: 'finance_restricted',
    shareable: true,
    allowsEditors: true,
    defaultSpaceId: 'unit_finance',
    driveProperties: {
      sekundo_app: 'sekundo',
      sekundo_compartment: 'unit_finance',
      sekundo_isolation: 'finance_restricted',
    },
  },
  unit_operations: {
    id: 'unit_operations',
    folderName: '03_Equipe_Operacoes',
    label: '03 · Equipe & Operações (Leitores + Editores)',
    shortLabel: 'Equipe',
    description:
      'Compartimento operacional da unidade (Escalas, Territórios, Torneios, ICS, Run-of-Show). Alguns e-mails só consultam (Leitor) e outros editam (Editor).',
    isolation: 'team_mixed_rbac',
    shareable: true,
    allowsEditors: true,
    defaultSpaceId: 'unit_operations',
    driveProperties: {
      sekundo_app: 'sekundo',
      sekundo_compartment: 'unit_operations',
      sekundo_isolation: 'team_mixed_rbac',
    },
  },
  public_readonly: {
    id: 'public_readonly',
    folderName: '04_Consulta_Publica',
    label: '04 · Consulta Geral (Somente Leitura)',
    shortLabel: 'Consulta Geral',
    description:
      'Subpasta somente leitura para todos os participantes convidados por e-mail. Bloqueia papel de Editor para proteger contra alterações acidentais.',
    isolation: 'readonly_audience',
    shareable: true,
    allowsEditors: false,
    defaultSpaceId: 'unit_operations',
    driveProperties: {
      sekundo_app: 'sekundo',
      sekundo_compartment: 'public_readonly',
      sekundo_isolation: 'readonly_audience',
    },
  },
};

export const SEKUNDO_SUBFOLDER_COMPARTMENTS: readonly SekundoFolderCompartmentDef[] = [
  SEKUNDO_FOLDER_COMPARTMENTS.private_host,
  SEKUNDO_FOLDER_COMPARTMENTS.admin_governance,
  SEKUNDO_FOLDER_COMPARTMENTS.unit_finance,
  SEKUNDO_FOLDER_COMPARTMENTS.unit_operations,
  SEKUNDO_FOLDER_COMPARTMENTS.public_readonly,
];

export function resolveCompartmentIdFromFolderMeta(input: {
  folderName?: string;
  properties?: Record<string, string | undefined> | null;
}): SekundoFolderCompartmentId | null {
  const propVal = String(input.properties?.sekundo_compartment || '').trim() as SekundoFolderCompartmentId;
  if (propVal && Object.prototype.hasOwnProperty.call(SEKUNDO_FOLDER_COMPARTMENTS, propVal)) {
    return propVal;
  }
  if (String(input.properties?.sekundo_root || '').trim() === 'true') {
    return 'root_private';
  }
  const normName = String(input.folderName || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
  if (!normName) return null;
  if (normName === 'sekundo') return 'root_private';
  if (normName.includes('00_privado') || normName.includes('privado_host')) return 'private_host';
  if (normName.includes('01_admin') || normName.includes('governanca')) return 'admin_governance';
  if (normName.includes('02_financ') || normName.includes('tesouraria')) return 'unit_finance';
  if (normName.includes('03_equipe') || normName.includes('operacoes')) return 'unit_operations';
  if (normName.includes('04_consulta') || normName.includes('publica')) return 'public_readonly';
  return null;
}

/**
 * Hard security guard preventing sharing of the root `Sekundo/` folder (inheritance leak)
 * or `00_Privado_Host/`, and blocking `writer` grants on `04_Consulta_Publica/`.
 */
export function assertFolderCompartmentShareAllowed(
  compartmentId: SekundoFolderCompartmentId,
  role: PrivateDriveRole
): void {
  const def = SEKUNDO_FOLDER_COMPARTMENTS[compartmentId];
  if (!def) {
    throw new Error(`Folder Guard: compartimento desconhecido "${String(compartmentId)}".`);
  }
  if (!def.shareable || def.isolation === 'strict_no_share') {
    throw new Error(
      `Folder Guard (Anti-Herança): "${def.folderName}" é estritamente privado e NUNCA pode ser compartilhado. Compartilhe apenas as subpastas 01 a 04.`
    );
  }
  if (role === 'writer' && !def.allowsEditors) {
    throw new Error(
      `Folder Guard: o compartimento "${def.folderName}" permite somente papel "reader" (Leitor). Para conceder edição, use "03_Equipe_Operacoes" ou "01_Admins_Governanca".`
    );
  }
}

export interface FolderPermissionAuditEntry {
  id: string;
  type: string;
  role: string;
  emailAddress?: string;
}

export interface FolderInheritanceAuditResult {
  compartmentId: SekundoFolderCompartmentId;
  folderName: string;
  /** Optional resource ID (folderId or fileId) for 1-click revocation in UI */
  targetResourceId?: string;
  /** 'folder' (default) or 'file' when auditing an individual spreadsheet inside a restricted compartment */
  resourceKind?: 'folder' | 'file';
  safe: boolean;
  hasInheritanceLeak: boolean;
  hasPublicLinkLeak: boolean;
  hasUnexpectedWriterLeak: boolean;
  offendingPermissionIds: string[];
  offendingEmails: string[];
  messagePtBr: string;
}

/**
 * Audits Google Drive permissions on an individual FILE inside a `Sekundo/` compartment (MED-03):
 * - Files inside `00_Privado_Host` (`private_host`) or `root_private` must have ZERO non-owner permissions.
 * - Files inside ANY compartment must have ZERO `anyone` / `domain` public permissions.
 * - Files inside `04_Consulta_Publica` (`public_readonly`) must have ZERO `writer` permissions.
 */
export function auditCompartmentFilePermissions(
  compartmentId: SekundoFolderCompartmentId,
  fileName: string,
  fileId: string,
  permissions: readonly FolderPermissionAuditEntry[]
): FolderInheritanceAuditResult {
  const base = auditFolderPermissionsForInheritanceLeak(compartmentId, permissions);
  const cleanName = String(fileName || 'Planilha').trim();
  let messagePtBr = `Arquivo "${cleanName}" íntegro e isolado em ${base.folderName}/.`;
  if (base.hasInheritanceLeak) {
    messagePtBr = `PERIGO DE VAZAMENTO EM ARQUIVO PRIVADO: a planilha "${cleanName}" (dentro de ${base.folderName}/) está compartilhada diretamente com ${base.offendingEmails.join(', ')}. Revogue imediatamente!`;
  } else if (base.hasPublicLinkLeak) {
    messagePtBr = `LINK PÚBLICO EM PLANILHA: "${cleanName}" (dentro de ${base.folderName}/) possui permissão pública ("anyone/domain"). Revogue o link público e autorize apenas e-mails individuais.`;
  } else if (base.hasUnexpectedWriterLeak) {
    messagePtBr = `PAPEL INDEVIDO EM PLANILHA: "${cleanName}" (dentro de ${base.folderName}/) concede permissão de Editor numa pasta somente leitura.`;
  }
  return {
    ...base,
    folderName: `${base.folderName}/${cleanName}`,
    targetResourceId: fileId,
    resourceKind: 'file',
    messagePtBr,
  };
}

/**
 * Audits Google Drive permissions on any `Sekundo/` folder compartment to detect:
 * 1. ANY non-owner sharing on `root_private` (`Sekundo/`) or `private_host` (`00_Privado_Host/`)
 *    which would leak private subfolders by Google Drive permission inheritance.
 * 2. ANY accidental `anyone` / `domain` public permission on any compartment.
 * 3. ANY unexpected `writer` permission on `public_readonly` (`04_Consulta_Publica/`).
 */
export function auditFolderPermissionsForInheritanceLeak(
  compartmentId: SekundoFolderCompartmentId,
  permissions: readonly FolderPermissionAuditEntry[]
): FolderInheritanceAuditResult {
  const def = SEKUNDO_FOLDER_COMPARTMENTS[compartmentId];
  const list = Array.isArray(permissions) ? permissions : [];
  const publicPerms = list.filter((p) => p.type === 'anyone' || p.type === 'domain');
  const nonOwnerPerms = list.filter((p) => String(p.role || '').toLowerCase() !== 'owner');
  const unexpectedWriters =
    compartmentId === 'public_readonly'
      ? nonOwnerPerms.filter((p) => {
          const r = String(p.role || '').toLowerCase();
          return r === 'writer' || r === 'organizer' || r === 'fileorganizer';
        })
      : [];

  const isStrictPrivate = def.isolation === 'strict_no_share';
  const hasInheritanceLeak = isStrictPrivate && nonOwnerPerms.length > 0;
  const hasPublicLinkLeak = publicPerms.length > 0;
  const hasUnexpectedWriterLeak = unexpectedWriters.length > 0;

  const offendingMap = new Map<string, FolderPermissionAuditEntry>();
  if (hasInheritanceLeak) {
    for (const p of nonOwnerPerms) offendingMap.set(p.id, p);
  }
  for (const p of publicPerms) offendingMap.set(p.id, p);
  for (const p of unexpectedWriters) offendingMap.set(p.id, p);

  const offending = Array.from(offendingMap.values());
  const offendingPermissionIds = offending.map((p) => p.id).filter(Boolean);
  const offendingEmails = offending
    .map((p) => (p.emailAddress ? p.emailAddress.toLowerCase() : p.type))
    .filter(Boolean);

  let messagePtBr = `Compartimento "${def.folderName}" íntegro e isolado.`;
  if (hasInheritanceLeak) {
    messagePtBr =
      compartmentId === 'root_private'
        ? `PERIGO DE VAZAMENTO POR HERANÇA: a pasta raiz "${def.folderName}/" tem ${nonOwnerPerms.length} permissão(ões) externa(s) (${offendingEmails.join(', ')}), expondo automaticamente 00_Privado_Host e 01_Admins_Governanca! Remova os acessos da raiz e compartilhe apenas as subpastas 01..04.`
        : `PERIGO DE VAZAMENTO: o compartimento privado "${def.folderName}/" está compartilhado com ${offendingEmails.join(', ')}. Revogue imediatamente para restaurar o isolamento total.`;
  } else if (hasPublicLinkLeak) {
    messagePtBr = `LINK PÚBLICO DETECTADO em "${def.folderName}/": permissões "anyone/domain" violam o isolamento privado do Sekundo. Revogue o link público e convide apenas por e-mail.`;
  } else if (hasUnexpectedWriterLeak) {
    messagePtBr = `PAPEL INDEVIDO em "${def.folderName}/": ${unexpectedWriters.length} conta(s) com permissão de Editor numa pasta somente leitura.`;
  }

  return {
    compartmentId,
    folderName: def.folderName,
    safe: !hasInheritanceLeak && !hasPublicLinkLeak && !hasUnexpectedWriterLeak,
    hasInheritanceLeak,
    hasPublicLinkLeak,
    hasUnexpectedWriterLeak,
    offendingPermissionIds,
    offendingEmails,
    messagePtBr,
  };
}

/**
 * Strips single-quoted Drive query string literals in strict O(n) linear time
 * (avoiding polynomial regex backtracking) so boolean operator inspection
 * inspects query structure only and cannot be tricked by embedded quotes or bypassed by `OR`/`NOT`.
 */
function stripSingleQuotedLiterals(query: string): string {
  let out = '';
  let i = 0;
  const len = query.length;
  while (i < len) {
    if (query[i] !== "'") {
      out += query[i];
      i += 1;
      continue;
    }
    let j = i + 1;
    let closed = false;
    while (j < len) {
      if (query[j] === '\\') {
        j += 2;
        continue;
      }
      if (query[j] === "'") {
        closed = true;
        j += 1;
        break;
      }
      j += 1;
    }
    if (closed) {
      out += "''";
      i = j;
    } else {
      out += query.slice(i);
      break;
    }
  }
  return out;
}

/**
 * Runtime Zero-Scan Security Guard (Hardened against Boolean Disjunction Bypass — CWE-943):
 * Ensures Sekundo NEVER executes an open/unbounded scan across the user's personal Google Drive.
 * Every `files.list` query MUST:
 *   1. Contain zero control characters (`\r`, `\n`, `\0`), zero parentheses, and zero `OR` / `NOT` operators
 *      (strictly conjunctive `AND`-only queries so an attacker cannot append `or trashed=false`).
 *   2. Require `trashed=false` (or `trashed = false`).
 *   3. Be strictly confined to either:
 *      - Direct children of an explicitly authorized folder (`'<folderId>' in parents`), OR
 *      - Explicit Sekundo metadata tags (`sekundo_root`, `sekundo_compartment`, `sekundo_app`).
 */
export function assertConfinedDriveQuery(query: string): string {
  const q = String(query || '').trim();
  if (!q || /[\r\n\0]/.test(q)) {
    throw new Error(
      'Zero-Scan Security Guard: consulta Drive inválida ou com caracteres de controle bloqueada.'
    );
  }
  const structural = stripSingleQuotedLiterals(q);
  // Block any boolean disjunction (`or`), negation (`not`), or grouping parentheses that could widen scope
  if (/\b(?:or|not)\b/i.test(structural) || /[()]/.test(structural)) {
    throw new Error(
      'Zero-Scan Security Guard: operadores booleanos OR/NOT ou parênteses são proibidos em consultas Drive para impedir vazamento fora da pasta Sekundo/.'
    );
  }
  if (!/\btrashed\s*=\s*false\b/i.test(structural)) {
    throw new Error(
      'Zero-Scan Security Guard: toda consulta Drive deve exigir trashed=false.'
    );
  }
  const hasParentConfinement = /'[A-Za-z0-9_-]{8,100}'\s+in\s+parents\b/i.test(q);
  const hasSekundoTagConfinement =
    /properties\s+has\s+\{\s*key='(?:sekundo_root|sekundo_compartment|sekundo_app)'\s+and\s+value='(?:true|sekundo|root_private|private_host|admin_governance|unit_finance|unit_operations|public_readonly)'\s*\}/i.test(
      q
    );
  if (!hasParentConfinement && !hasSekundoTagConfinement) {
    throw new Error(
      'Zero-Scan Security Guard: consulta Drive bloqueada porque não está confinada a uma pasta Sekundo/ nem a metadados sekundo_*.'
    );
  }
  return q;
}

const FORBIDDEN_DRIVE_ROOT_NAMES = new Set([
  'my drive',
  'meu drive',
  'mi unidad',
  'mon drive',
  'root',
  'drive',
  'shared drives',
  'drives compartilhados',
  'shared with me',
  'compartilhados comigo',
]);

/**
 * Prevents users from accidentally pinning their entire Google Drive root ("Meu Drive" / "My Drive")
 * as the Sekundo sandbox folder.
 */
export function isForbiddenDriveRootFolderName(folderName?: string | null): boolean {
  const norm = String(folderName || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
  if (!norm) return true;
  return FORBIDDEN_DRIVE_ROOT_NAMES.has(norm);
}

export interface SekundoTreeContainmentResult {
  allowed: boolean;
  reason:
    | 'inside_authorized_sandbox'
    | 'sekundo_tagged_file'
    | 'outside_sekundo_tree'
    | 'private_host_share_blocked';
  messagePtBr: string;
}

/**
 * Verifies whether a Drive spreadsheet belongs to the confined `Sekundo/` folder tree
 * (or carries official Sekundo metadata tags) and enforces that `00_Privado_Host` files
 * can never be bound to shareable spaces.
 */
export function assertFileBelongsToSekundoTree(input: {
  fileId: string;
  parents?: readonly string[];
  properties?: Record<string, string | undefined> | null;
  authorizedFolderIds?: readonly string[];
  compartmentId?: SekundoFolderCompartmentId | null;
  targetSpaceId?: SekundoSpaceId;
}): SekundoTreeContainmentResult {
  const resolvedComp =
    input.compartmentId ??
    resolveCompartmentIdFromFolderMeta({ properties: input.properties });

  if (
    (resolvedComp === 'private_host' || resolvedComp === 'root_private') &&
    input.targetSpaceId &&
    input.targetSpaceId !== 'personal_finance'
  ) {
    return {
      allowed: false,
      reason: 'private_host_share_blocked',
      messagePtBr:
        'Bloqueio de Compartimento Privado: arquivos dentro de Sekundo/00_Privado_Host nunca podem ser vinculados a espaços compartilháveis (Unidade/Admins/Tesouraria).',
    };
  }

  const allowedSet = new Set(
    (input.authorizedFolderIds || []).map((id) => String(id || '').trim()).filter(Boolean)
  );
  const parents = Array.isArray(input.parents) ? input.parents.map((p) => String(p || '').trim()) : [];
  if (allowedSet.size > 0 && parents.some((p) => allowedSet.has(p))) {
    return {
      allowed: true,
      reason: 'inside_authorized_sandbox',
      messagePtBr: 'Arquivo confirmado dentro da árvore autorizada Sekundo/.',
    };
  }

  const props = input.properties || {};
  if (props.sekundo_app === 'sekundo' || Boolean(props.sekundo_space) || Boolean(props.sekundo_compartment)) {
    return {
      allowed: true,
      reason: 'sekundo_tagged_file',
      messagePtBr: 'Planilha oficial identificada pelos metadados sekundo_*.',
    };
  }

  return {
    allowed: false,
    reason: 'outside_sekundo_tree',
    messagePtBr:
      'Bloqueio de Árvore Sekundo/: este arquivo não está em nenhuma pasta autorizada de Sekundo/ e não possui metadados sekundo_*. Mova a planilha para dentro de Sekundo/03_Equipe_Operacoes/ (ou outro compartimento) antes de vinculá-la.',
  };
}
