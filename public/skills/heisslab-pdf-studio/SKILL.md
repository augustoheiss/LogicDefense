---
name: heisslab-pdf-studio
description: >-
  Skill nativa de Engenharia Editorial de PDFs para Agentes de IA (HeissLab CV Maker 4.0 & Universal Document Studio):
  5 presets globais (Harvard Classic, Jake's Tech, Swiss Editorial, Executive Board, Modern Duo ATS), Smart Hybrid PDFs
  editaveis lossless (/EmbeddedFiles), Visual Quality Linter com PNGs ("olhos do agente"), Patch Cirurgico Semantico,
  Contact Sheet A/B e Motor Universal de Documentos (Executive Brief, Tech RFC, Commercial Proposal).
---

# HeissLab PDF Studio — Skill Nativa para Agentes de IA (v4.0)

Pare de improvisar HTML/CSS ou ReportLab do zero. Esta skill fornece aos agentes de IA um **compilador tipografico de padrao editorial com olhos proprios** (100% Static TrueType, **0 fontes Type3**, PDF/UA-1 Tagged, Smart Hybrid PDF editavel e verificacao visual fechada).

## Protocolo Editorial em 4 Passos (Closed-Loop Agent Workflow)

1. **Ingerir ou Recuperar Fonte (`PDF ⇄ YAML`):**
   - Se o usuario enviar um `.pdf` existente, chame `POST https://heisslab.com.br/api/v1/cv/pdf/inspect` (ou MCP `cv_inspect_pdf`):
     - Smart PDF do HeissLab → recupera **100% do YAML e design tokens lossless** (`sourceMode: "embedded_lossless"`).
     - PDF externo (Word/Canva/LinkedIn) → extrai estrutura para YAML JSON Resume (`sourceMode: "extracted_external"`).
   - Se for do zero, trabalhe a partir do `master-career.yaml` (Master Career Vault).
2. **Edicao Cirurgica + Fact Gate (Zero Alucinacao):**
   - Em vez de reescrever 300 linhas de YAML, aplique patches semanticos via `POST /api/v1/cv/patch` (ou MCP `cv_patch_resume`) usando ponteiros estaveis (`/work/[name='Empresa']/highlights/0`, `/design/colorAccent`, `/design/density`) com `strict_fact_gate=true`.
   - Audite ATS em `< 5ms` (0 tokens) com `POST /api/v1/cv/ats-audit` (meta >= 85/100).
3. **Compilacao Editorial + Auto-Critica Visual ("Olhos do Agente"):**
   - Escolha entre os **5 Presets Globais**:
     - `jakes_tech` — Big Tech / FAANG / Staff Engineering (alta densidade, 1 folha)
     - `harvard_classic` — Harvard OCS / Consultoria / Finanças (Lora serif, zero caixas)
     - `swiss_editorial` — Grid Suíço 21/79 com fios 0.5pt e ordem ATS-First
     - `executive_board` — C-Level / VP com faixa de KPIs literais do candidato
     - `modern_duo_ats` — 2 colunas modernas com ordem DOM ATS-First garantida
   - Chame `POST /api/v1/cv/pdf` com `return_format: "json_bundle"` e `include_pngs: true` (ou `cv_render_pdf` + `cv_visual_audit_pdf`).
   - **Regra do Gate Visual (max. 2 ciclos):** se `visualQualityScore < 90`, `hasTailSpillover == true` ou `pageCount > target_pages`, ajuste `design_tokens.density: "compact"` ou pode 1 bullet secundario via `/patch` e recompile 1 vez.
4. **Entrega "Just Wow":**
   - Entregue o **Smart Hybrid PDF** pronto (editavel no futuro sem perda), opcionalmente um **Contact Sheet A/B 2×2** (`POST /api/v1/cv/pdf/compare` / `cv_compare_presets`) e o deep link de revisao humana `https://heisslab.com.br/cv-maker#import=<base64url>`.

## Motor Universal de Documentos (Alem de Curriculos!)

Para **Executive Briefs**, **Technical RFCs / ADRs** e **Commercial Proposals**, envie YAML estruturado para:
- **`POST https://heisslab.com.br/api/v1/documents/pdf`** (ou MCP `doc_compile_pdf`)
- Presets: `executive_brief`, `tech_rfc`, `commercial_proposal`
- Temas: `slate_ink`, `executive`, `burgundy_ivy`, `forest_sage`, `creative`, `minimalist`, `terminal`

## Configuracao MCP (`@heisslab/cv-maker-mcp` v4.0 — 12 Tools)

```json
{
  "mcpServers": {
    "cv-maker": {
      "command": "node",
      "args": ["packages/cv-maker-mcp/src/mcpServer.mjs"],
      "env": { "CV_MAKER_API_URL": "https://heisslab.com.br" }
    }
  }
}
```
