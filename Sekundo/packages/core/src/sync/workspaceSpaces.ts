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
