/**
 * @heisslab/sekundo-mcp — Offline Privilege Matrix & FIFO Rotation Engine (`privilegeRotationMcp.mjs`)
 *
 * 100% zero-dependency pure Node.js ESM, 100% offline (0 network calls), 100% Clean-Room.
 * Powers MCP tools #19 (`sekundo_privilege_import_csv`) and #20 (`sekundo_schedule_auto_assign`).
 */

function normalizeKey(str) {
  return String(str ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function normalizeWhatsAppPhoneOffline(rawPhone, defaultCountryCode = '55') {
  if (!rawPhone || typeof rawPhone !== 'string') return '';
  const trimmed = rawPhone.trim();
  if (!trimmed || trimmed.includes('@')) return '';
  let digits = trimmed.replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.length < 8 || digits.length > 15) return '';
  const cc = String(defaultCountryCode || '55').replace(/\D/g, '') || '55';
  if ((digits.length === 10 || digits.length === 11) && !digits.startsWith(cc)) {
    return `${cc}${digits}`;
  }
  return digits;
}

export function formatWhatsAppPhoneDisplayOffline(rawPhone, defaultCountryCode = '55') {
  const e164 = normalizeWhatsAppPhoneOffline(rawPhone, defaultCountryCode);
  if (!e164) return '';
  if (e164.startsWith('55') && e164.length === 13) {
    return `+55 (${e164.slice(2, 4)}) ${e164.slice(4, 9)}-${e164.slice(9)}`;
  }
  if (e164.startsWith('55') && e164.length === 12) {
    return `+55 (${e164.slice(2, 4)}) ${e164.slice(4, 8)}-${e164.slice(8)}`;
  }
  return `+${e164}`;
}

function parseBoolCell(raw) {
  const v = normalizeKey(raw);
  return v === '1' || v === 'true' || v === 'sim' || v === 'yes' || v === 's' || v === 'x' || v === 'ok' || v === '✓' || v === '✔';
}

/**
 * RFC-4180 compliant CSV parser with automatic `,` vs `;` delimiter detection and BOM stripping.
 */
export function parseCsvMatrix(csvText) {
  const clean = String(csvText || '').replace(/^\uFEFF/, '');
  if (!clean.trim()) return { delimiter: ',', headers: [], rows: [] };

  const firstLine = clean.split(/\r?\n/)[0] || '';
  const semiCount = (firstLine.match(/;/g) || []).length;
  const commaCount = (firstLine.match(/,/g) || []).length;
  const delimiter = semiCount > commaCount ? ';' : ',';

  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r') {
      continue;
    } else if (ch === '\n') {
      row.push(cell.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some((c) => c !== '')) rows.push(row);

  const headers = rows[0] || [];
  return { delimiter, headers, rows: rows.slice(1) };
}

/**
 * Maps common capability column titles (PT/ES/EN/generic) to canonical Sekundo capability keys,
 * preserving every custom column key verbatim as well.
 */
function inferCanonicalCapabilityKey(headerText, colIndex, occurrenceIndex) {
  const norm = normalizeKey(headerText);
  if (!norm) return `col_${colIndex}`;
  if (norm.includes('presid') && occurrenceIndex === 1) return 'cap_presidencia_sessao';
  if (norm.includes('presid') && occurrenceIndex >= 2) return 'cap_presidencia_fim_semana';
  if (norm.includes('oracao') || norm.includes('oracion') || norm.includes('abertura')) return 'cap_abertura_encerramento';
  if (norm.includes('leitura') || norm.includes('lectura') || norm.includes('reading')) return 'cap_leitura_tecnica';
  if (norm.includes('estudo') || norm.includes('estudio') || norm.includes('revisao')) {
    return norm.includes('leitor') || norm.includes('lector')
      ? 'cap_estudo_dirigido_leitor'
      : 'cap_estudo_dirigido_condutor';
  }
  if (norm.includes('ajudante') || norm.includes('ayudante') || norm.includes('apoio') || norm.includes('assistant')) {
    return 'cap_pratica_ajudante';
  }
  if (norm.includes('discurso') || norm.includes('caso pratico') || norm.includes('exposicao') || norm.includes('talk')) {
    return 'cap_pratica_4_discurso';
  }
  if (norm.includes('simulacao') || norm.includes('conversa') || norm.includes('pratica 1')) return 'cap_pratica_1_titular';
  if (norm.includes('acompanhamento') || norm.includes('interes') || norm.includes('pratica 2')) return 'cap_pratica_2_titular';
  if (norm.includes('dinamica') || norm.includes('discipulo') || norm.includes('pratica 3')) return 'cap_pratica_3_titular';
  if (norm.includes('audio') || norm.includes('som')) return 'cap_apoio_audio';
  if (norm.includes('video') || norm.includes('midia')) return 'cap_apoio_video';
  if (norm.includes('microfone')) return 'cap_apoio_microfone';
  if (norm.includes('indicador') || norm.includes('recepcao')) return 'cap_apoio_indicador';
  const slug = norm.replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  return occurrenceIndex > 1 ? `cap_${slug}__col${colIndex}` : `cap_${slug}`;
}

/**
 * Imports a Privilege Matrix CSV with index-aware duplicate header disambiguation
 * and strict explicit capability preservation (zero fabricated defaults for 0-privilege rows).
 */
export function importPrivilegeMatrixCsv(csvText, options = {}) {
  const { headers, rows, delimiter } = parseCsvMatrix(csvText);
  if (headers.length === 0) {
    throw new Error('Privilege CSV is empty or missing header row.');
  }

  // Detect identity & contact columns (name, group, category/tier, whatsapp/phone, email)
  let nameColIdx = headers.findIndex((h) => /^(nome|name|participante|participant|usuario|operador)$/i.test(normalizeKey(h)));
  if (nameColIdx < 0) nameColIdx = 0;
  const groupColIdx = headers.findIndex((h) => /^(grupo|group|grouptag|equipe|turma|unidade)$/i.test(normalizeKey(h)));
  const categoryColIdx = headers.findIndex((h) => /^(perfil|categoria|category|grade|genero)$/i.test(normalizeKey(h)));
  const tierColIdx = headers.findIndex((h) => /^(escalao|tier|cargo|nivel|role|roletier)$/i.test(normalizeKey(h)));
  const idColIdx = headers.findIndex((h) => /^(id|codigo|code)$/i.test(normalizeKey(h)));
  const phoneColIdx = headers.findIndex((h) => /^(whatsapp|whats|wpp|telefone|tel|celular|cel|fone|phone|contato|contact_or_location)$/i.test(normalizeKey(h)));
  const emailColIdx = headers.findIndex((h) => /^(email|e-mail)$/i.test(normalizeKey(h)));

  const metaIndices = new Set(
    [nameColIdx, groupColIdx, categoryColIdx, tierColIdx, idColIdx, phoneColIdx, emailColIdx].filter((i) => i >= 0)
  );

  // Disambiguate duplicate capability headers by column index
  const seenCounts = new Map();
  const columns = [];
  const duplicateHeaders = [];

  for (let i = 0; i < headers.length; i++) {
    if (metaIndices.has(i)) continue;
    const rawHeader = headers[i] || `Coluna_${i + 1}`;
    const norm = normalizeKey(rawHeader);
    const occ = (seenCounts.get(norm) || 0) + 1;
    seenCounts.set(norm, occ);
    const uniqueHeader = occ > 1 ? `${rawHeader}__col${i}` : rawHeader;
    const canonicalKey = inferCanonicalCapabilityKey(rawHeader, i, occ);
    if (occ > 1) {
      duplicateHeaders.push({
        originalHeader: rawHeader,
        disambiguatedHeader: uniqueHeader,
        columnIndex: i,
        canonicalKey,
      });
    }
    columns.push({
      columnIndex: i,
      rawHeader,
      uniqueHeader,
      canonicalKey,
      occurrence: occ,
    });
  }

  const participants = [];
  for (let r = 0; r < rows.length; r++) {
    const cells = rows[r];
    const name = String(cells[nameColIdx] || '').trim();
    if (!name) continue;

    const capabilities = {};
    const rawFlags = {};
    let activePrivilegeCount = 0;

    for (const col of columns) {
      const enabled = parseBoolCell(cells[col.columnIndex]);
      rawFlags[col.uniqueHeader] = enabled;
      if (enabled) {
        capabilities[col.canonicalKey] = true;
        capabilities[col.uniqueHeader] = true;
        activePrivilegeCount++;
      } else {
        if (capabilities[col.canonicalKey] !== true) capabilities[col.canonicalKey] = false;
        capabilities[col.uniqueHeader] = false;
      }
    }

    const rawCat = categoryColIdx >= 0 ? normalizeKey(cells[categoryColIdx]) : '';
    const profileCategory =
      rawCat.includes('b') || rawCat.includes('fem')
        ? 'perfil_b'
        : rawCat.includes('a') || rawCat.includes('masc')
          ? 'perfil_a'
          : capabilities.cap_presidencia_sessao || capabilities.cap_leitura_tecnica
            ? 'perfil_a'
            : 'perfil_b';

    const rawTier = tierColIdx >= 0 ? normalizeKey(cells[tierColIdx]) : '';
    const roleTier =
      rawTier.includes('senior') || rawTier.includes('coord') || capabilities.cap_presidencia_sessao
        ? 'coordenador_senior'
        : rawTier.includes('tecn') || rawTier.includes('assist') || capabilities.cap_apoio_audio
          ? 'nivel_tecnico'
          : 'operador_base';

    const rawPhoneCell = phoneColIdx >= 0 ? String(cells[phoneColIdx] || '').trim() : '';
    const phone = normalizeWhatsAppPhoneOffline(rawPhoneCell) || undefined;
    const email = emailColIdx >= 0 && cells[emailColIdx] ? String(cells[emailColIdx]).trim() : undefined;

    participants.push({
      id: idColIdx >= 0 && cells[idColIdx] ? String(cells[idColIdx]).trim() : `p-${String(participants.length + 1).padStart(3, '0')}`,
      name,
      groupTag: groupColIdx >= 0 && cells[groupColIdx] ? String(cells[groupColIdx]).trim() : 'Grupo 1',
      ...(phone ? { phone, phoneDisplay: formatWhatsAppPhoneDisplayOffline(phone) } : {}),
      ...(email ? { email } : {}),
      profileCategory,
      roleTier,
      active: true,
      activePrivilegeCount,
      capabilities,
      rawFlags,
      lastAssignedIsoDate: '0000-00-00',
      assignmentCount: 0,
    });
  }

  const tierSummary = {
    coordenador_senior: participants.filter((p) => p.roleTier === 'coordenador_senior').length,
    nivel_tecnico: participants.filter((p) => p.roleTier === 'nivel_tecnico').length,
    operador_base: participants.filter((p) => p.roleTier === 'operador_base').length,
    zeroPrivilegeCount: participants.filter((p) => p.activePrivilegeCount === 0).length,
  };

  return {
    delimiter,
    participantCount: participants.length,
    capabilityColumnCount: columns.length,
    duplicateHeaders,
    columns,
    tierSummary,
    participants,
    preserveExplicitCapabilities: options.preserveExplicitCapabilities !== false,
  };
}

/**
 * Context-aware slot capability inference (matching Wave 1 M1 fix: 4 min scoped to Block 1 + PT/ES/EN).
 */
export function inferOfflineSlotRequirement(slot) {
  if (slot.requiredCapability) {
    return {
      primaryCapability: slot.requiredCapability,
      requiresPartner: Boolean(slot.requiresPartner),
      partnerCapability: slot.partnerCapability || 'cap_pratica_ajudante',
      scarcityPriority: Number(slot.scarcityPriority ?? 4),
    };
  }
  const norm = normalizeKey(slot.partTitle || slot.label || '');
  const sectionIndex = Number(slot.sectionIndex ?? 0);
  const slotIndex = Number(slot.slotIndex ?? 0);

  if (norm.includes('estudo') || norm.includes('estudio') || norm.includes('revisao') || norm.includes('30 min') || norm.includes('30m')) {
    return { primaryCapability: 'cap_estudo_dirigido_condutor', requiresPartner: true, partnerCapability: 'cap_estudo_dirigido_leitor', scarcityPriority: 2 };
  }
  const hasReadingWord = norm.includes('leitura') || norm.includes('lectura') || norm.includes('reading');
  const isBlock1FourMin = sectionIndex === 0 && (slotIndex >= 2 || /\b4\s*min\b|\(4m\)/.test(norm));
  if ((hasReadingWord && sectionIndex !== 1) || isBlock1FourMin) {
    return { primaryCapability: 'cap_leitura_tecnica', requiresPartner: false, partnerCapability: 'cap_pratica_ajudante', scarcityPriority: 6 };
  }
  if (norm.includes('discurso') || norm.includes('caso pratico') || norm.includes('exposicao') || /\btalk\b/.test(norm)) {
    return { primaryCapability: 'cap_pratica_4_discurso', requiresPartner: false, partnerCapability: 'cap_pratica_ajudante', scarcityPriority: 5 };
  }
  if (sectionIndex === 1 || norm.includes('simulacao') || norm.includes('pratica') || norm.includes('dinamica') || norm.includes('conversa')) {
    const cap = slotIndex === 0 ? 'cap_pratica_1_titular' : slotIndex === 1 ? 'cap_pratica_2_titular' : 'cap_pratica_3_titular';
    return { primaryCapability: cap, requiresPartner: true, partnerCapability: 'cap_pratica_ajudante', scarcityPriority: 5 };
  }
  return {
    primaryCapability: sectionIndex === 0 ? 'cap_presidencia_sessao' : 'cap_modulo_operacional_1',
    requiresPartner: false,
    partnerCapability: 'cap_pratica_ajudante',
    scarcityPriority: 3,
  };
}

function hasCapability(participant, capKey) {
  if (!capKey) return true;
  if (participant.capabilities && participant.capabilities[capKey] === true) return true;
  if (participant.rawFlags && participant.rawFlags[capKey] === true) return true;
  return false;
}

/**
 * Deterministic FIFO + Most-Constrained-First scheduler with 0 same-day collisions
 * and strict explicit capability compliance.
 */
export function autoAssignScheduleOffline(input = {}) {
  const rules = {
    strictExplicitCapabilities: input.rules?.strictExplicitCapabilities !== false,
    noSameDayCollision: input.rules?.noSameDayCollision !== false,
    strictSameCategoryPairing: input.rules?.strictSameCategoryPairing !== false,
    fifoRotation: input.rules?.fifoRotation !== false,
  };

  const pool = (Array.isArray(input.participants) ? input.participants : []).map((p, idx) => ({
    ...p,
    id: String(p.id || `p-${idx + 1}`),
    name: String(p.name || `Participante ${idx + 1}`).trim(),
    profileCategory: p.profileCategory || 'perfil_a',
    groupTag: p.groupTag || 'Grupo 1',
    capabilities: { ...(p.capabilities || {}) },
    rawFlags: { ...(p.rawFlags || {}) },
    lastAssignedIsoDate: String(p.lastAssignedIsoDate || '0000-00-00'),
    assignmentCount: Number(p.assignmentCount || 0),
  }));

  // Seed historical assignment counts / recency if supplied
  if (Array.isArray(input.history)) {
    const byName = new Map(pool.map((p) => [normalizeKey(p.name), p]));
    for (const h of input.history) {
      const target = byName.get(normalizeKey(h.assignee || h.name));
      if (!target) continue;
      target.assignmentCount++;
      const iso = String(h.isoDate || h.date || '');
      if (iso > target.lastAssignedIsoDate) target.lastAssignedIsoDate = iso;
    }
  }

  const pickBest = (capKey, usedToday, opts = {}) => {
    const candidates = pool.filter((p) => {
      if (p.active === false) return false;
      if (rules.noSameDayCollision && usedToday.has(p.id)) return false;
      if (opts.excludeId && p.id === opts.excludeId) return false;
      if (opts.requiredCategory && p.profileCategory !== opts.requiredCategory) return false;
      if (rules.strictExplicitCapabilities && !hasCapability(p, capKey)) return false;
      return true;
    });

    candidates.sort((a, b) => {
      if (rules.fifoRotation && a.lastAssignedIsoDate !== b.lastAssignedIsoDate) {
        return a.lastAssignedIsoDate.localeCompare(b.lastAssignedIsoDate);
      }
      if (a.assignmentCount !== b.assignmentCount) return a.assignmentCount - b.assignmentCount;
      return a.name.localeCompare(b.name);
    });
    return candidates[0] || null;
  };

  const weeks = Array.isArray(input.weeks) ? input.weeks : [];
  const assignedWeeks = [];
  const boardAssignments = [];
  const unassignedSlots = [];
  let assignedSlots = 0;
  let sameDayCollisions = 0;
  let privilegeViolations = 0;
  const distinctUsed = new Set();

  for (let wIdx = 0; wIdx < weeks.length; wIdx++) {
    const wk = weeks[wIdx];
    const isoDate = String(wk.isoDate || wk.date || `2027-02-${String(wIdx * 7 + 1).padStart(2, '0')}`);
    const displayDate = String(wk.date || isoDate);
    const sessionLabel = String(wk.label || wk.sessionLabel || `Sessão ${wIdx + 1} (${displayDate})`);
    const usedToday = new Set();

    const slots = (Array.isArray(wk.slots) ? wk.slots : []).map((s, sIdx) => ({
      ...s,
      _origIdx: sIdx,
      _req: inferOfflineSlotRequirement(s),
    }));

    // Solve Most-Constrained-First
    const ordered = [...slots].sort((a, b) => a._req.scarcityPriority - b._req.scarcityPriority || a._origIdx - b._origIdx);
    const resultsByIdx = new Map();

    for (const slot of ordered) {
      const req = slot._req;
      let primary = null;
      if (slot.lockedAssignee) {
        primary = pool.find((p) => normalizeKey(p.name) === normalizeKey(slot.lockedAssignee)) || {
          id: `locked-${slot._origIdx}`,
          name: String(slot.lockedAssignee),
          profileCategory: 'perfil_a',
          capabilities: {},
          rawFlags: {},
          lastAssignedIsoDate: isoDate,
          assignmentCount: 0,
        };
        if (usedToday.has(primary.id)) sameDayCollisions++;
      } else if (req.requiresPartner && rules.strictSameCategoryPairing) {
        // Lookahead: prefer a primary whose profileCategory still has at least one unused eligible partner
        const hasPartnerFor = (cand) =>
          Boolean(
            pickBest(req.partnerCapability, usedToday, {
              excludeId: cand.id,
              requiredCategory: cand.profileCategory,
            })
          );
        const primaryCandidates = pool
          .filter((p) => {
            if (p.active === false) return false;
            if (rules.noSameDayCollision && usedToday.has(p.id)) return false;
            if (rules.strictExplicitCapabilities && !hasCapability(p, req.primaryCapability)) return false;
            return true;
          })
          .sort((a, b) => {
            const aPair = hasPartnerFor(a) ? 0 : 1;
            const bPair = hasPartnerFor(b) ? 0 : 1;
            if (aPair !== bPair) return aPair - bPair;
            if (rules.fifoRotation && a.lastAssignedIsoDate !== b.lastAssignedIsoDate) {
              return a.lastAssignedIsoDate.localeCompare(b.lastAssignedIsoDate);
            }
            if (a.assignmentCount !== b.assignmentCount) return a.assignmentCount - b.assignmentCount;
            return a.name.localeCompare(b.name);
          });
        primary = primaryCandidates[0] || null;
      } else {
        primary = pickBest(req.primaryCapability, usedToday);
      }

      if (primary) {
        usedToday.add(primary.id);
        distinctUsed.add(primary.id);
        primary.assignmentCount++;
        if (isoDate > primary.lastAssignedIsoDate) primary.lastAssignedIsoDate = isoDate;
        if (rules.strictExplicitCapabilities && !slot.lockedAssignee && !hasCapability(primary, req.primaryCapability)) {
          privilegeViolations++;
        }
      } else {
        unassignedSlots.push({ sessionLabel, partTitle: slot.partTitle || slot.label, requiredCapability: req.primaryCapability });
      }

      let partner = null;
      if (req.requiresPartner) {
        partner = pickBest(req.partnerCapability, usedToday, {
          excludeId: primary?.id,
          requiredCategory: rules.strictSameCategoryPairing && primary ? primary.profileCategory : undefined,
        });
        if (partner) {
          usedToday.add(partner.id);
          distinctUsed.add(partner.id);
          partner.assignmentCount++;
          if (isoDate > partner.lastAssignedIsoDate) partner.lastAssignedIsoDate = isoDate;
        } else {
          unassignedSlots.push({
            sessionLabel,
            partTitle: `${slot.partTitle || slot.label} (Apoio)`,
            requiredCapability: req.partnerCapability,
          });
        }
      }

      if (primary) assignedSlots++;
      resultsByIdx.set(slot._origIdx, {
        id: slot.id || `w${wIdx + 1}_s${slot._origIdx + 1}`,
        sessionLabel,
        sectionLabel: slot.sectionLabel || undefined,
        partTitle: String(slot.partTitle || slot.label || `Parte ${slot._origIdx + 1}`),
        requiredCapability: req.primaryCapability,
        assignee: primary ? primary.name : 'A designar',
        assistant: partner ? partner.name : undefined,
        date: displayDate,
        room: String(slot.room || wk.room || 'Auditório Principal'),
      });
    }

    const weekSlots = slots.map((_, i) => resultsByIdx.get(i));
    assignedWeeks.push({
      sessionLabel,
      date: displayDate,
      isoDate,
      slots: weekSlots,
    });
    for (const s of weekSlots) boardAssignments.push(s);
  }

  return {
    assignedWeeks,
    boardAssignments,
    audit: {
      weeksProcessed: weeks.length,
      assignedSlots,
      unassignedSlotCount: unassignedSlots.length,
      unassignedSlots,
      sameDayCollisions,
      privilegeViolations,
      distinctParticipantsUsed: distinctUsed.size,
      totalPoolSize: pool.length,
    },
    updatedParticipants: pool,
  };
}


/**
 * Generates an assistant-ready WhatsApp dispatch queue 100% offline from a list of assignments
 * + participant directory (with WhatsApp numbers), consolidating multiple roles per recipient
 * and producing direct `https://wa.me/<e164>?text=...` URLs.
 * Defaults to a neutral Sekundo assistant greeting; callers can pass custom `assistantName`,
 * `ownerName`, `introTemplate`, and `closingNote` for personal WhatsApp bots.
 */
export function prepareWhatsAppDispatchOffline(input = {}) {
  const assistantName = String(input.assistantName || 'Sekundo').trim() || 'Sekundo';
  const ownerName = String(input.ownerName || '').trim();
  const defaultCountryCode = String(input.defaultCountryCode || '55').replace(/\D/g, '') || '55';
  const isDefaultSekundo = assistantName.toLowerCase() === 'sekundo';

  const defaultIntro = isDefaultSekundo
    ? ownerName
      ? 'Olá, *{{recipient}}*! 👋 Eu sou o assistente do *Sekundo* (em nome de *{{ownerName}}*). Você tem designação nesta semana! Seguem as informações:'
      : 'Olá, *{{recipient}}*! 👋 Eu sou o assistente do *Sekundo*. Você tem designação nesta semana! Seguem as informações:'
    : ownerName
      ? 'Olá, *{{recipient}}*! 👋 Eu sou o *{{assistantName}}*, assistente de IA de *{{ownerName}}*. Você tem designação nesta semana! Seguem as informações:'
      : 'Olá, *{{recipient}}*! 👋 Eu sou o *{{assistantName}}*, assistente do *Sekundo*. Você tem designação nesta semana! Seguem as informações:';

  const defaultClosing = ownerName
    ? 'Qualquer dúvida ou imprevisto, pode responder por aqui mesmo que eu aviso *{{ownerName}}*! ✨'
    : 'Qualquer dúvida ou imprevisto, pode responder por aqui mesmo! ✨';

  const introTemplate = String(input.introTemplate || '').trim() || defaultIntro;
  const closingNote =
    input.closingNote !== undefined && String(input.closingNote).trim() !== ''
      ? String(input.closingNote)
      : defaultClosing;
  const unitName = String(input.unitName || '').trim();
  const sessionLabel = String(input.sessionLabel || input.periodLabel || 'Esta semana').trim();

  const participants = Array.isArray(input.participants) ? input.participants : [];
  const byNormName = new Map();
  for (const p of participants) {
    if (!p || !p.name) continue;
    byNormName.set(normalizeKey(p.name), p);
  }
  const resolveParticipant = (rawName) => {
    const key = normalizeKey(rawName);
    if (!key) return null;
    if (byNormName.has(key)) return byNormName.get(key);
    for (const [k, p] of byNormName.entries()) {
      if (k.includes(key) || key.includes(k)) return p;
    }
    return null;
  };

  const assignments = Array.isArray(input.assignments) ? input.assignments : [];
  const grouped = new Map();

  const addRole = (rawName, detail) => {
    const clean = String(rawName || '').trim();
    if (!clean || /^a\s*(designar|definir)$/i.test(clean) || clean === '-' || clean === '—') return;
    const prof = resolveParticipant(clean);
    const groupKey = prof?.id || normalizeKey(clean);
    let bucket = grouped.get(groupKey);
    if (!bucket) {
      bucket = {
        recipient: prof?.name || clean,
        participantId: prof?.id || null,
        groupTag: prof?.groupTag || null,
        phoneRaw: prof?.phone || '',
        assignments: [],
      };
      grouped.set(groupKey, bucket);
    }
    bucket.assignments.push(detail);
  };

  for (const item of assignments) {
    if (!item || typeof item !== 'object') continue;
    const partTitle = String(item.partTitle || item.label || 'Designação').trim();
    const dateLabel = String(item.date || sessionLabel).trim();
    const room = String(item.room || 'Auditório Principal').trim();
    const assignee = String(item.assignee || item.studentName || '').trim();
    const assistant = String(item.assistant || item.assistantName || '').trim();
    if (assignee) {
      addRole(assignee, {
        partTitle,
        role: 'Titular',
        partner: assistant || null,
        dateLabel,
        room,
      });
    }
    if (assistant) {
      addRole(assistant, {
        partTitle,
        role: 'Par / Ajudante',
        partner: assignee || null,
        dateLabel,
        room,
      });
    }
  }

  const renderTpl = (tpl, vars) =>
    tpl.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_m, k) => vars[k] ?? '');

  const dispatches = [];
  for (const bucket of grouped.values()) {
    const phoneE164 = normalizeWhatsAppPhoneOffline(bucket.phoneRaw, defaultCountryCode);
    const phoneDisplay = formatWhatsAppPhoneDisplayOffline(bucket.phoneRaw, defaultCountryCode);
    const dateLabel = bucket.assignments[0]?.dateLabel || sessionLabel;
    const vars = {
      recipient: bucket.recipient,
      assistantName,
      ownerName,
      date: dateLabel,
    };
    const lines = [
      renderTpl(introTemplate, vars),
      '',
      `📅 *Semana:* ${dateLabel}`,
    ];
    if (unitName) lines.push(`🏛️ *Unidade:* ${unitName}`);
    lines.push('━━━━━━━━━━━━━━━━━━━━━━━━');
    bucket.assignments.forEach((a, idx) => {
      const prefix = bucket.assignments.length > 1 ? `${idx + 1}. ` : '';
      lines.push(`📌 ${prefix}*${a.partTitle}*`);
      lines.push(`   🎯 *Função:* ${a.role}`);
      if (a.partner) lines.push(`   🤝 *Parceiro(a):* ${a.partner}`);
      if (a.room) lines.push(`   📍 *Local:* ${a.room}`);
      if (idx < bucket.assignments.length - 1) lines.push('');
    });
    lines.push('━━━━━━━━━━━━━━━━━━━━━━━━');
    if (closingNote) lines.push(renderTpl(closingNote, vars));

    const message = lines.join('\n');
    const encoded = encodeURIComponent(message.normalize('NFC'));
    const whatsappUrl = phoneE164
      ? `https://api.whatsapp.com/send?phone=${phoneE164}&text=${encoded}`
      : `https://api.whatsapp.com/send?text=${encoded}`;

    dispatches.push({
      recipient: bucket.recipient,
      participantId: bucket.participantId,
      groupTag: bucket.groupTag,
      phoneE164: phoneE164 || null,
      phoneInternational: phoneE164 ? `+${phoneE164}` : null,
      phoneDisplay: phoneDisplay || null,
      hasValidPhone: phoneE164.length >= 10,
      whatsappUrl,
      assignments: bucket.assignments,
      message,
    });
  }

  return {
    schema: 'sekundo-whatsapp-dispatch-v1',
    assistantName,
    ownerName,
    sessionLabel,
    totalRecipients: dispatches.length,
    readyWithPhoneCount: dispatches.filter((d) => d.hasValidPhone).length,
    missingPhoneRecipients: dispatches.filter((d) => !d.hasValidPhone).map((d) => d.recipient),
    dispatches,
  };
}
