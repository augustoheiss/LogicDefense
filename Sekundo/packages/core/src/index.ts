/**
 * Sekundo — Core Package Public API
 *
 * Barrel export for all core modules.
 * Import from '@sekundo/core' to access any functionality.
 */

// Skeleton
export * as pathKey from './skeleton/pathKey';
export * as skeletonTree from './skeleton/skeletonTree';
export type {
  PathKey,
  ParsedKey,
  NodeType,
  SkeletonNode,
  FlatSkeletonEntry,
  FlatRegistry,
} from './skeleton/types';
export { applyNodeUpdates, buildWorkedMeta, createSerialQueue } from './skeleton/registryOps';
export type { NodePatch } from './skeleton/registryOps';

// Events
export * as eventContainer from './events/eventContainer';
export * as rollover from './events/rollover';
export type {
  Frequency,
  EventConfig,
  EventDriveSyncLink,
  EventState,
  EventLifecycle,
  RolloverSnapshot,
} from './events/types';
export { getActiveEngines } from './events/types';
export { createEvent, createEventState } from './events/eventContainer';

// Engines (Universal Laws)
export * from './engines';

// CSV
export type {
  CSVRow,
  RowValidationResult,
  CSVValidationResult,
  DiffAction,
  DiffEntry,
  CSVDiffResult,
} from './csv/types';

export { parseCSV } from './csv/parser';
export { serializeCSV } from './csv/serializer';
export { validateCSV, buildDiff } from './csv/validator';
export { upsertRegistry, rowToFlatEntry } from './csv/upsert';
export type {
  UpsertOptions,
  UpsertResult,
  UpsertDetailEntry,
} from './csv/upsert';

// Canonical Engine CSV Templates
export {
  ENGINE_TEMPLATES,
  getEngineTemplate,
  listEngineTemplates,
  exportTemplateCSV,
} from './csv/engineTemplates';
export type { EngineCSVTemplate } from './csv/engineTemplates';

// Engine Auto-Detection
export {
  detectEnginesFromCSV,
  detectEnginesFromGrid,
  classifySpreadsheetTab,
} from './csv/engineDetection';
export type {
  DetectedEngineMatch,
  EngineDetectionReport,
  TabEngineClassification,
} from './csv/engineDetection';

// Granular CSV Export (By Parts / Slices)
export {
  filterGranularEntries,
  exportGranularCSV,
} from './csv/granularExport';
export type {
  GranularScope,
  GranularExportOptions,
} from './csv/granularExport';

// Granular CSV Import (LEGO & Quarantine Staging)
export {
  parseCSVWithQuarantine,
  importGranularCSV,
} from './csv/granularImport';
export type {
  QuarantinedRow,
  GranularImportMode,
  GranularImportOptions,
  GranularImportResult,
} from './csv/granularImport';

// PDF
export type {
  PrintMode,
  PDFFormField,
  CoordinateMapping,
  TemplateCoordinateMap,
  PDFMapStorage,
} from './pdf/types';

export {
  inspectPDFForm,
  inspectPDFSecurityAndXfa,
  parseAcroBoolean,
  fillAcroForm,
  fillS89Assignments4Up,
  stampCoordinateMapOnPDF,
  fillAcroFormMailMerge,
} from './pdf/acroFormFiller';
export type { S89Assignment, FormFillResult } from './pdf/acroFormFiller';

export {
  normalizeWinAnsiTypography,
  needsUnicode,
  sanitizeForWinAnsiWithWarnings,
} from './pdf/unicodeFont';
export type { WinAnsiSanitizeResult } from './pdf/unicodeFont';

export {
  generateTerritoryS13AndCardsPDF,
  chunkCyclesBy4,
  formatDeduplicatedQuadraTitle,
} from './pdf/s13Generator';
export type {
  TerritoryPDFResult,
  TerritoryPdfRenderMode,
} from './pdf/s13Generator';

export * as templateMatcher from './pdf/templateMatcher';
export {
  computeTemplateFingerprint,
  computeTemplateFingerprintSha256,
  normalizeFieldName,
  levenshteinDistance,
  stringSimilarity,
  classifyFieldSemantics,
  semanticKeyToAttribute,
  autoRecognizePDFFields,
} from './pdf/templateMatcher';
export type {
  FieldMappingCandidate,
  TemplateRecognitionResult,
} from './pdf/templateMatcher';

// Roster Optimization & Bitmask Scheduling
export * as bitmaskSchedule from './roster/bitmaskSchedule';
export * from './roster/bitmaskSchedule';
export * as swapLedger from './roster/swapLedger';
export * from './roster/swapLedger';
export type {
  ShiftType,
} from './roster/bitmaskSchedule';
export type {
  SkillLevel,
  VolunteerProfile,
  ShiftSlotDescriptor,
  SwapState,
  SwapTransaction,
  RankedStandbyCandidate,
  SwapDryRunResult,
} from './roster/swapLedger';

// Crypto
export {
  encrypt,
  decrypt,
  compress,
  decompress,
  encryptForURL,
  decryptFromURL,
  toBase64URL,
  fromBase64URL,
  PBKDF2_ITERATIONS_V1,
  PBKDF2_ITERATIONS_V2,
} from './crypto/symmetric';

export {
  generateToken,
  decodeToken,
  buildShareURL,
  extractTokenFromURL,
  extractRoomFromURL,
  buildHorizonPayload,
  sanitizePrivilegeRosterForTransport,
  sanitizePrivilegeRosterForTransportAsync,
} from './crypto/tokenGenerator';

export type {
  HorizonPayload,
  GenerateTokenOptions,
} from './crypto/tokenGenerator';

// Roster-Backed Zero-Trust Admission Gate & RBAC (`👑 Selo Admin`)
export {
  COLLAB_GOVERNANCE_POLICY,
  PBKDF2_PIN_PREFIX,
  PBKDF2_PIN_ITERATIONS,
  isPbkdf2PinVerifier,
  computePinVerifierHash,
  computePinVerifierHashAsync,
  verifyPinVerifierAsync,
  getActivePrivilegeKeys,
  hasActivePrivileges,
  hasAdminSealPrivilege,
  buildPermissionsForRole,
  canPerformSpreadsheetAction,
  verifyParticipantAdmission,
  verifyParticipantAdmissionAsync,
  revalidateSavedSessionPrincipal,
  revalidateSavedSessionPrincipalAsync,
  lockSessionWithPin,
  unlockSessionWithPin,
  unlockSessionWithPinAsync,
} from './auth/privilegeAccessGuard';
export type {
  SpreadsheetAccessRole,
  SpreadsheetPermissionAction,
  AdmissionRejectionReason,
  CollaborativeGovernancePolicy,
  SpreadsheetPermissionsSummary,
  AuthenticatedSessionPrincipal,
  AdmissionVerificationInput,
  AdmissionVerificationResult,
} from './auth/privilegeAccessGuard';

// Tamper-Evident Append-Only Activity & Governance Audit Log
export {
  ACTIVITY_ACTION_LABELS,
  AUDIT_SHA256_PREFIX,
  computeAuditHash,
  computeAuditHashSha256,
  serializeJcsCanonicalEntry,
  createActivityLogEntry,
  createActivityLogEntryAsync,
  signActivityLogEntry,
  verifyActivityLogEntrySignature,
  appendActivityLogEntry,
  appendActivityLogEntryAsync,
  compareActivityLogEntries,
  mergeActivityLogs,
  mergeActivityLogsAsync,
  verifyActivityLogChain,
  verifyActivityLogChainAsync,
  exportActivityLogToCsv,
} from './audit/activityLogEngine';
export type {
  ActivityActionType,
  ActivityLogEntry,
  CreateActivityLogInput,
} from './audit/activityLogEngine';

// Zero-Knowledge Multi-Peer Collaborative Room Protocol (`1:N`)
export {
  COLLAB_PACKET_PREFIX,
  encodeEncryptedCollabPacket,
  decodeEncryptedCollabPacket,
  isPacketAuthorAuthorizedAdmin,
  signCollabPacket,
  applyIncomingCollabPacket,
  applyIncomingCollabPacketAsync,
} from './sync/collabRoomProtocol';
export type {
  CollabPacketKind,
  CollabPeerPresence,
  CollabPacketPayloadV2,
  CollabRoomStateReconcileResult,
} from './sync/collabRoomProtocol';

// Chat
export type {
  PeerConnectionState,
  PeerInfo,
  ChatMessage,
  SignalPayload,
  SignalingToken,
} from './chat/types';

// Geo Spatial
export * as geoJsonAdapter from './geo/geoJsonAdapter';
export {
  ensureLatLngRing,
  latLngRingToGeoJsonCoords,
  calculatePolygonCentroid,
  geoJsonToSkeletonNodes,
  skeletonNodesToGeoJson,
} from './geo/geoJsonAdapter';
export type {
  GeoJSONGeometry,
  GeoJSONFeature,
  GeoJSONFeatureCollection,
} from './geo/geoJsonAdapter';

export * as quadraPolygonEngine from './geo/quadraPolygonEngine';
export {
  calculateQuadraColor,
  computeConvexHull,
  expandPolygon,
  parseAddressLine,
  extractQuadrasFromRegistry,
  formatQuadraPerimeterDescription,
  computeMergedTerritoryPolygon,
  DEFAULT_AUTO_BUFFER_METERS,
} from './geo/quadraPolygonEngine';
export type {
  QuadraAddressUnit,
  StreetAddressGroup,
  QuadraSummary,
  BoundarySource,
} from './geo/quadraPolygonEngine';
export {
  resolveTerritoryNumber,
  parseLatLng,
  bufferPolygonMeters,
  polygonAreaM2,
} from './geo/geoUtils';
export { pointInPolygon, isSelfIntersecting, roundRing, validateBoundary } from './geo/polygonOps';
export type { BoundaryValidation } from './geo/polygonOps';
export {
  resolveBestAddressQuery,
  buildGoogleMapsDirectionsUrl,
  buildGoogleMapsSearchUrl,
} from './geo/googleMapsLinks';
export type {
  GoogleMapsTargetInput,
  GoogleMapsWaypointItem,
  ResolvedGoogleMapsQuery,
} from './geo/googleMapsLinks';
export {
  ROUTING_POLICY_CONFIG,
  anonymizeCoordForOsrm,
  roundOriginForPrivacy,
  anonymizeOriginForOsrm,
  computeHaversineMeters,
  computeBearingDegrees,
  bearingToCardinalPt,
  formatRouteDistance,
  formatRouteDuration,
  computeOfflineRoute,
  calculateMapRoute,
  calculateMultiStopMapRoute,
  buildWalkingSequenceRoute,
} from './geo/routingEngine';
export type {
  RouteStepSummary,
  MapRouteResult,
  RouteCalculationResult,
  WalkingSequenceRoute,
  RouteWaypointInput,
  WalkingSequenceUnitInput,
  WalkingSequenceStop,
} from './geo/routingEngine';
export {
  EXTERNAL_18COL_HEADERS,
  parseXlsxBytesToGrid,
  buildXlsxBytesFromGrid,
  parseCsvTextToGrid,
  isTerritorySpreadsheetCsvText,
  importTerritorySpreadsheetGrid,
  exportTerritorySpreadsheetGrid,
  parseKmlToCleanTerritoryNodes,
  exportCleanTerritoryNodesToKml,
  parseGeoJsonToCleanTerritoryNodes,
  exportCleanTerritoryNodesToGeoJson,
  exportTerritoryExternalGisZip,
  extractZipEntries,
  importTerritoryGeoJsonToCleanNodes,
  exportCleanTerritoryNodesToGeoJsonText,
  detectTerritoryFileFormat,
  importTerritoryMultiFormat,
  importTerritoryMultiFormatAsync,
  exportTerritoryMultiFormat,
  importTerritoryUniversalFile,
  exportTerritoryUniversalFile,
  buildCleanRoomTerritoryImportSample,
} from './geo/territoryMultiFormatIo';
export type {
  TerritoryMultiIoFormat,
  TerritorySpreadsheetSchemaType,
  TerritoryMultiImportOptions,
  TerritoryMultiImportResult,
  TerritoryMultiExportOptions,
  TerritoryMultiExportPayload,
} from './geo/territoryMultiFormatIo';

// Subtree Delegation (CBAC)
export * as tokenManager from './delegation/tokenManager';
export type {
  DelegationPermissions,
  SSDTokenPayload,
} from './delegation/tokenManager';

// Sovereign Local-First Operation Ledger, HLC & Encrypted Delta Envelope
export * as hlc from './sync/hlc';
export {
  createHLC,
  tickHLC,
  receiveHLC,
  packHLC,
  unpackHLC,
  compareHLC,
  MAX_HLC_FUTURE_DRIFT_MS,
} from './sync/hlc';
export type { HLC } from './sync/hlc';

export * as operationLedger from './sync/operationLedger';
export {
  createLedgerOperation,
  compareLedgerOperations,
  applyOperationToRegistry,
  reconcileLedgers,
  previewReconcileLedgers,
  synthesizeOpsFromRegistry,
  exportLedgerDelta,
  createP2PSyncMessage,
  diffSkeletonToLedgerOperations,
} from './sync/operationLedger';
export type {
  LedgerOperation,
  ReconcileResult,
  ReconcilePreview,
  P2PSyncMessage,
} from './sync/operationLedger';

export * as deltaEnvelope from './sync/envelope';
export {
  encodeDeltaEnvelope,
  decodeDeltaEnvelope,
  isEncryptedDeltaEnvelope,
  ENCRYPTED_DELTA_PREFIX,
} from './sync/envelope';
export type { DeltaEnvelopeV2 } from './sync/envelope';

export {
  DOC_DELTA_PREFIX,
  createSetFieldValueOp,
  createPatchSdocOp,
  reconcileDocFieldOps,
  applyPatchSdocOps,
  encodeDocSyncEnvelope,
  decodeDocSyncEnvelope,
} from './sync/docOps';
export type {
  DocFieldOperation,
  DocSdocOperation,
  DocSyncOperation,
  DocFieldConflict,
} from './sync/docOps';

// Participant Directory & Fuzzy Person Resolution
export {
  normalizePersonKey,
  findParticipantProfile,
  enrichRegistryWithDirectory,
  listOperationalGroups,
  normalizeWhatsAppPhone,
  formatWhatsAppPhoneDisplay,
  resolveParticipantPhone,
  updateParticipantPhoneInDirectory,
} from './roster/participantDirectory';
export type { ParticipantProfile } from './roster/participantDirectory';

// Agnostic Schedule Ingestion, WhatsApp Export & Commitment Agonist Helpers
export {
  parseLocalizedDateToISO,
  splitPairedAssignees,
  parseProgramScheduleText,
  parseWeekendScheduleText,
  generateWeeklySessionsTemplate,
} from './schedule/scheduleParser';
export type {
  ScheduleParseOptions,
  GenerateWeeklySessionsOptions,
} from './schedule/scheduleParser';

export {
  DEFAULT_WHATSAPP_ASSISTANT_CONFIG,
  inferSessionTrack,
  filterScheduleRegistryByTrack,
  extractStructuredSessions,
  formatWeeklyScheduleWhatsApp,
  formatGroupFilterWhatsApp,
  formatIndividualCommitmentWhatsApp,
  formatSherlockAssignmentWhatsApp,
  buildWeeklyWhatsAppDispatchQueue,
  formatSherlockBatchJson,
  formatLivePocketScheduleWhatsApp,
  formatTerritoryAssignmentWhatsApp,
  formatPartnerSyncWhatsAppMessage,
  buildWhatsAppUrl,
  generateCommitmentICS,
} from './schedule/whatsappFormatter';
export type {
  SessionTrack,
  WhatsAppExportMode,
  WhatsAppAssistantConfig,
  WeeklyDispatchAssignmentDetail,
  WeeklyWhatsAppDispatchItem,
  StructuredSessionSection,
  StructuredProgramSession,
} from './schedule/whatsappFormatter';

export {
  PROGRAMACAO_UNIT_NAME,
  PROGRAMACAO_PARTICIPANT_DIRECTORY,
  RAW_PROGRAMACAO_2026_10_AND_11_TEXT,
  S13_TERRITORIOS_SEED_RECORDS,
  TERRITORY_CYCLE_LEDGER_SEED_RECORDS,
  sanitizeLegacySensitiveText,
  normalizePdfTemplateId,
  buildProgramacaoReuniaoRegistry,
  buildS13RegistryFromRecords,
  buildTerritoryCycleRegistryFromRecords,
  buildTerritoriosS13HistoricalRegistry,
  buildTerritoryMultiCycleHistoricalRegistry,
  isSampleTerritorySeedNode,
  isSampleTerritorySeedRegistry,
  stripSampleTerritorySeedNodes,
  parseSekundoScheduleBundle,
} from './schedule/programacaoReuniaoSeed';
export type {
  S13TerritorySeedRecord,
  TerritoryCycleSeedRecord,
  SekundoScheduleBundle,
} from './schedule/programacaoReuniaoSeed';

// Data YAML (Phase F1: Lossless Tree & Flat YAML <-> FlatRegistry)
export {
  buildYamlTreeFromRegistry,
  registryToYaml,
  yamlToRegistry,
} from './yaml/dataYaml';
export type {
  DataYamlExportOptions,
  YamlTreeNode,
} from './yaml/dataYaml';

// Document Engine SDOC (Phase F2: YAML <-> DisplayList <-> PDF)
export type {
  Mm,
  PageFormatId,
  PageOrientation,
  SdocPageConfig,
  SdocPageGeometry,
  InlineTextSpan,
  SdocPrimitive,
  SdocLayer,
  SdocRepeatGrid,
  SdocRepeatConfig,
  SdocUnderlayConfig,
  SdocField,
  SdocDocument,
  ResolvedOp,
  DisplayPage,
  DisplayList,
  WriterInput,
  OutputWriter,
} from './doc/types';

export {
  PT_PER_MM,
  PX_PER_MM,
  mmToPt,
  ptToMm,
  mmToPx,
  pxToMm,
  toPdf,
  fromPdf,
  PAGE_FORMATS,
  detectPageFormatFromMm,
  resolvePageDimensions,
} from './doc/units';
export type { PageFormatDimensions } from './doc/units';

export {
  resolveSafePath,
  renderTemplateString,
} from './doc/template';

export {
  parseFormRecordYaml,
  stringifyFormRecordYaml,
  formRecordToContexts,
  extractInitialFormRecord,
} from './doc/formRecord';
export type {
  FormFieldValue,
  FormRecordEntry,
  FormRecordDocument,
} from './doc/formRecord';

export {
  runDocumentPreflight,
} from './doc/preflight';
export type {
  PreflightSeverity,
  PreflightIssueCode,
  PreflightIssue,
  PreflightReport,
} from './doc/preflight';

export {
  buildS13PageContexts,
  evaluateRegistrySelector,
} from './doc/selector';
export type {
  S13VisualRowContext,
  S13PageContext,
} from './doc/selector';

export {
  parseSdocYaml,
  stringifySdocYaml,
  SdocCstMutator,
  ProvenanceBus,
  sdocProvenanceBus,
  autoGenerateSdocFromRegistry,
} from './doc/schema';
export type {
  SdocValidationIssue,
  SdocParseResult,
  SdocTransactionOrigin,
  SdocTransaction,
} from './doc/schema';

export {
  MAX_SDOC_PAGES,
  MAX_SDOC_PRIMITIVES,
  SdocLimitError,
  measureTextWidthMm,
  breakTextIntoLines,
  solveLayout,
} from './doc/layoutSolver';

export {
  UnderlayError,
  toWinAnsiSafe,
  parseHexColorToRgb,
  renderDisplayListToPdf,
} from './doc/painters/pdfPainter';
export type { PdfPainterOptions } from './doc/painters/pdfPainter';

export {
  S89_4UP_SDOC_YAML,
  S13S_MULTICYCLE_SDOC_YAML,
  FICHAS_4UP_SDOC_YAML,
  TERRITORIOS_MULTICYCLE_SDOC_YAML,
  BUILTIN_SDOC_TEMPLATES,
  compileSdocToPdf,
} from './doc/templates/builtinTemplates';

export {
  SEKUNDO_SDOC_ATTACHMENT,
  SEKUNDO_MANIFEST_ATTACHMENT,
  MAX_EMBEDDED_SDOC_BYTES,
  attachSdocBundleToPdfDoc,
  embedSdocBundleInPdf,
  extractSdocBundleFromPdf,
} from './doc/smartPdf';
export type {
  SmartPdfEmbedPayload,
  SmartPdfExtractedBundle,
} from './doc/smartPdf';

export {
  BOARD_TEMPLATES,
  BOARD_TEMPLATE_LIST,
  BOARD_PAGE_FORMAT_OPTIONS,
  resolveBoardTemplateId,
  extractAssignmentBoardItemsFromRegistry,
  buildAssignmentBoardSdocYaml,
  inspectAssignmentBoardSdocYaml,
  inspectAssignmentBoardPdf,
  patchAssignmentBoardState,
  generateAssignmentBoardPdf,
  renderSdocWithEditableAcroForm,
} from './doc/templates/assignmentBoardTemplate';
export type {
  BoardTemplateId,
  BoardColumnsOption,
  BoardTemplateSpec,
  AssignmentBoardItem,
  AssignmentBoardConfig,
  ResolvedAssignmentBoardConfig,
  AssignmentBoardPdfResult,
  InspectedBoardState,
  BoardPatchInput,
} from './doc/templates/assignmentBoardTemplate';

// PDF Ingestion Stages (Phase F4: Pure Functions)
export {
  extractAcroFormStage,
  extractTextStage,
  extractVectorStage,
  detectGridStage,
  synthesizeIngestedSdoc,
} from './doc/ingest/stages';
export type {
  RawPdfTextItem,
  RawPdfVectorOp,
  IngestReport,
} from './doc/ingest/stages';

// Unified Output Writers & App Composer (Phase F5)
export {
  renderWhatsAppTemplate,
  pdfOutputWriter,
  whatsappOutputWriter,
  csvOutputWriter,
  yamlOutputWriter,
  OUTPUT_WRITERS,
  writeUnifiedOutput,
} from './outputs/registry';

export {
  DEFAULT_SEKUNDO_APP_YAML,
  parseAppManifestYaml,
  stringifyAppManifestYaml,
  computeHojeCockpitSummary,
} from './composer/appManifest';
export type {
  ComposerOutputSpec,
  ComposerPrancheta,
  ComposerRitual,
  HojeWidgetId,
  SekundoAppManifest,
  HojeCockpitSummary,
  ComputeHojeCockpitOptions,
} from './composer/appManifest';

// Dynamic Map Symbology Engine
export {
  DEFAULT_MAP_SYMBOLOGY_CONFIG,
  SYMBOLOGY_DIMENSION_OPTIONS,
  SYMBOLOGY_PALETTE,
  SYMBOLOGY_SHAPES,
  SYMBOLOGY_SHAPE_META,
  hashCategoryKey,
  extractSymbologyCategory,
  resolvePinSymbology,
  buildSymbologyLegend,
} from './territory/mapSymbologyEngine';
export type {
  SymbologyDimension,
  SymbologyShape,
  SymbologyVisualChannel,
  MapSymbologyConfig,
  SymbologyLegendItem,
  ResolvedPinSymbology,
} from './territory/mapSymbologyEngine';

// Clean-Room Privilege Matrix & Fair-Rotation Auto-Assignment Engine
export {
  CAPABILITY_COLUMNS,
  ALL_CAPABILITY_KEYS,
  ROLE_TIER_LABELS,
  PROFILE_CATEGORY_LABELS,
  STATUS_FLAG_LABELS,
  DEFAULT_PRIVILEGE_MATRIX_PARTICIPANTS,
  createEmptyCapabilitiesMap,
  buildPresetCapabilities,
  deriveSummaryTagsFromCapabilities,
  resolveCapabilityKeyOrCustom,
  getEffectiveCapabilityColumns,
  discoverDynamicCapabilityColumns,
  discoverDynamicPrivilegeCatalog,
  ensureParticipantPrivilegeMatrix,
  filterParticipantsByMatrixCriteria,
  inferSlotRequiredCapability,
  autoAssignScheduleRegistry,
} from './roster/privilegeRotationEngine';
export type {
  CapabilityDomainId,
  CapabilityKey,
  CapabilityColumnMeta,
  PrivilegeMatrixFilterCriteria,
  InferredSlotRequirement,
  AutoAssignOptions,
  AutoAssignSummary,
} from './roster/privilegeRotationEngine';
export type {
  ParticipantCategory,
  ParticipantRoleTier,
  ParticipantStatusFlag,
} from './roster/participantDirectory';

// Unified Master CSV ("CSV Geral" / Multi-Planilha Omni-Bundle CSV)
export {
  OMNI_CSV_HEADERS,
  OMNI_SHEET_TITLES,
  DEFAULT_COIN_LEDGER_ROWS,
  neutralizeCsvFormula,
  resolveSheetNameToRecordKind,
  getSheetsForEngineId,
  isOmniCsvText,
  parseRawOmniCsvTable,
  parseRawOmniCsvTableAsync,
  parseParticipantPrivilegesFromCsvRow,
  exportOmniCsvBundle,
  exportSingleEngineSampleCsv,
  importOmniCsvBundle,
  importOmniCsvBundleAsync,
  groupCoinLedgerRowsByTable,
  buildCombinedMultiEngineSkeleton,
  selectEnginePartitionNodes,
  deriveActiveEnginesFromOmniBundle,
  exportScheduleHubToCsv,
  importScheduleHubFromCsv,
  generateOmniMasterSampleCsv,
} from './csv/omniCsvBundle';
export type {
  OmniRecordKind,
  OmniCsvHeader,
  OmniEventBundleItem,
  OmniStudioDocItem,
  OmniHojeRitualItem,
  OmniCoinLedgerRowItem,
  OmniCoinTablePartition,
  SekundoOmniStateBundle,
  ExportOmniCsvOptions,
} from './csv/omniCsvBundle';

// In-App Territory CRUD, Partition Reconciliation & Zero-Bureaucracy Location Sharing Engine
export {
  resolveTerritoryNameFromNodes,
  extractTerritorySummaries,
  renameOrRenumberTerritory,
  createTerritoryOrQuadra,
  createAddressInTerritory,
  updateSingleNodeInCleanRegistry,
  deleteTerritoryOrQuadra,
  transferAddressesBetweenTerritories,
  mergeTerritoryPartitionIntoRawRegistry,
  sanitizeAddressLine2ForLgpd,
  sanitizeTerritoryNodeForPrivacy,
  buildTerritoryModelCsvText,
  formatShareAddressLocationText,
  formatShareTerritoryOrQuadraLocationsText,
} from './territory/territoryCrudEngine';
export type {
  TerritoryIdentitySummary,
  RenameOrRenumberTerritoryPatch,
  CreateTerritoryOrQuadraInput,
  CreateAddressInTerritoryInput,
  TransferTerritoryAddressesInput,
  TransferTerritoryAddressesResult,
  ShareFormattedPayload,
} from './territory/territoryCrudEngine';

// Scoped Zero-Leakage Projection, Ed25519 Signed Packets & Capability URLs v3
export {
  extractNodeWeekIsoDate,
  extractAvailableWeekDates,
  resolveTerritoryKeysForNumbers,
  projectScope,
  assertScopedProjectionInvariants,
} from './share/scopeProjection';
export type {
  ShareAccessMode,
  ShareScopeKind,
  ShareScope,
  ScopedProjectionNode,
  ScopedProjection,
  ScopeSourceState,
} from './share/scopeProjection';

export {
  generateSignSeed,
  derivePublicKeyFromSeed,
  canonicalizePacketForSigning,
  signPacket,
  verifyPacket,
} from './share/signedPacket';

export {
  CAPABILITY_BLOB_PREFIX,
  generateBlobId,
  generateReadKey,
  deriveBlobWriteToken,
  deriveBlobWriteTokenHash,
  encryptBlobWithReadKey,
  decryptBlobWithReadKey,
  createCapabilityLink,
  parseCapabilityUrl,
} from './share/capabilityLink';
export type {
  CapabilityBlobEnvelopeV3,
  CreateCapabilityLinkInput,
  CapabilityLinkArtifacts,
  ParsedCapabilityUrl,
} from './share/capabilityLink';

// Unified Spreadsheet Import Pipeline Contract, Smart Decoding & Actionable Diagnostics
export {
  IMPORT_STAGE_ORDER,
  IMPORT_STAGE_LABELS_PT,
  ImportCancelledError,
  isImportCancelledError,
  throwIfImportAborted,
  yieldToUiFrame,
  yieldToEventLoop,
  formatByteSize,
  detectSpreadsheetBinarySignature,
  decodeSpreadsheetBytesSmart,
  decodeBase64ToUint8Array,
  mapImportErrorToDiagnostics,
  sanitizeDiagnosticSnippet,
  buildDiagnosticReportText,
} from './csv/importPipeline';
export type {
  ImportStage,
  ImportDiagnosticCode,
  ImportDiagnosticIssue,
  ImportProgressInfo,
  ImportPipelineState,
  AsyncImportControllerOptions,
  BinarySpreadsheetSignature,
  SmartDecodedSpreadsheetResult,
  DiagnosticMappingContext,
} from './csv/importPipeline';

// Sovereign Personal Passport (did:key Ed25519) & OpenRide-Compatible A2A v1.0 AgentCard
export {
  DID_KEY_RE,
  OPENRIDE_DISPATCH_EXT_URI,
  SEKUNDO_WORKSPACE_EXT_URI,
  encodeBase58Btc,
  decodeBase58Btc,
  canonicalizeJcs,
  assertNoPiiInAgentCardMetadata,
  deriveDidKeyFromPublicKey,
  extractPublicKeyFromDidKey,
  createPersonalPassport,
  signAgentCardPayload,
  verifyAgentCardSelfSignature,
  buildSignedSekundoAgentCard,
  exportEncryptedPassportBackup,
  importEncryptedPassportBackup,
} from './identity/personalPassport';
export type {
  SekundoServiceRole,
  Ed25519PublicKeyJwk,
  SovereignPersonalPassport,
  SovereignPassportSecretBundle,
  DetachedFlattenedJwsSignature,
  SekundoA2AAgentCard,
} from './identity/personalPassport';

// Headless Vertical Searchable Filter Engine (Combobox Vertical)
export {
  normalizeFilterSearchText,
  tokenizeFilterQuery,
  filterAndRankVerticalOptions,
  computeNextHighlightedIndex,
} from './filters/verticalFilterEngine';
export type {
  VerticalFilterOption,
  VerticalFilterConfig,
  VerticalFilterResult,
} from './filters/verticalFilterEngine';

// Territory Storage Compaction (M7), Dispatch Hub Extraction & GIS Quality Preflight (M8)
export {
  compactTerritoryRegistryForStorage,
  extractDispatchHubAndOrder,
  runTerritoryQualityPreflight,
} from './geo/territoryQualityPreflight';
export type {
  DispatchHubExtraction,
  PreflightMissingGpsItem,
  PreflightOutlierItem,
  PreflightDuplicateCoordItem,
  PreflightOverdueItem,
  PreflightHubSummary,
  TerritoryQualityPreflightReport,
} from './geo/territoryQualityPreflight';

// Compartmentalized Workspace Spaces, Private Google Drive Guards & Bidirectional Sheets Codec (Phase D1)
export {
  SEKUNDO_WORKSPACE_SPACES,
  SHAREABLE_WORKSPACE_SPACES,
  assertSpaceShareAllowed,
  assertPrivateDrivePermissionOnly,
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
} from './sync/workspaceSpaces';
export type {
  SekundoSpaceId,
  SekundoSpaceModule,
  PrivateDriveRole,
  PrivateDrivePermissionRequest,
  SekundoSpaceDefinition,
  SekundoFolderCompartmentId,
  SekundoFolderIsolationPolicy,
  SekundoFolderCompartmentDef,
  FolderPermissionAuditEntry,
  FolderInheritanceAuditResult,
  SekundoTreeContainmentResult,
} from './sync/workspaceSpaces';

export {
  DRIVE_DIAG_MAX_VISIBLE_TABS,
  DRIVE_DIAG_MAX_ROWS_PER_TAB,
  DRIVE_DIAG_MAX_ESTIMATED_BYTES,
  SUPPORTED_DRIVE_MIME_TYPES,
  computeDriveHostDigest,
  detectShiftedHeaderRow,
  autoShiftSpreadsheetTabsHeaders,
  diagnoseDriveFolderFile,
} from './sync/driveFolderDiagnostics';
export type {
  DriveDiagnosticCode,
  DriveDiagnosticSeverity,
  DriveDiagnosticIssue,
  ShiftedHeaderDetection,
  DiagnoseDriveFolderFileInput,
  DriveSpreadsheetDiagnosis,
} from './sync/driveFolderDiagnostics';

export {
  SEKUNDO_SHEETS_SCHEMA_VERSION,
  SHEET_TAB_NAMES,
  encodeWorkspaceSpaceToSheets,
  decodeSheetsToWorkspaceState,
} from './sync/sheetTableCodec';
export type {
  WorkspaceSheetTab,
  EncodedWorkspaceSpreadsheet,
  EncodeWorkspaceSpaceInput,
  DecodeSheetsOptions,
  DecodedWorkspaceSpreadsheet,
  DecodedFinanceLedgerRow,
  DecodedExtraEngineTab,
} from './sync/sheetTableCodec';

export {
  mergeFlatEntriesThreeWay,
  mergeParticipantsThreeWay,
} from './sync/sheetMergeEngine';
export type {
  MergeConflictPolicy,
  MergeConflictRecord,
  SheetMergeStats,
  MergeEntriesResult,
} from './sync/sheetMergeEngine';



