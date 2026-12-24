# `@heisslab/cv-maker-mcp` (v4.0.0)

Servidor **MCP (Model Context Protocol)** oficial (12 tools) + **CLI** do **HeissLab CV Maker 4.0 & Universal PDF Studio**.

## Novidades v4.0 ("Just Wow" para Agentes de IA)
- **5 Presets Editoriais Globais (0 fontes `Type3`, 100% Static TrueType):** `harvard_classic`, `jakes_tech`, `swiss_editorial`, `executive_board`, `modern_duo_ats` (+ 10 layouts clássicos e 8 temas).
- **Smart Hybrid PDF (`PDF ⇄ YAML` Lossless):** todo PDF embute `heisslab-source.yaml` e `heisslab-design.json` em `/EmbeddedFiles` — reabra e edite qualquer PDF sem perda (ou importe PDFs externos Word/Canva).
- **Visual Quality Linter ("Olhos do Agente"):** `cv_visual_audit_pdf` mede páginas, preenchimento %, menor fonte, margens físicas, `Type3`, ordem ATS e salva PNGs por página.
- **Edição Cirúrgica Semântica:** `cv_patch_resume` altera 1 bullet/cor/margem via ponteiro (`/work/[name='Empresa']/highlights/0`, `/design/colorAccent`) com Fact Gate.
- **Contact Sheet A/B 2×2:** `cv_compare_presets` compara até 4 presets em 1 imagem PNG + ranking Visual/ATS.
- **Motor Universal de Documentos:** `doc_compile_pdf` compila **Executive Briefs**, **Technical RFCs / ADRs** e **Commercial Proposals** via `POST /api/v1/documents/pdf`.

## Instalação MCP (Antigravity / Claude Code / Claude Desktop / Cursor)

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

## 12 Tools MCP Expostas
1. `cv_validate_yaml`
2. `cv_ats_audit`
3. `cv_apply_job_overlay`
4. `cv_render_pdf`
5. `cv_inspect_pdf`
6. `cv_visual_audit_pdf`
7. `cv_patch_resume`
8. `cv_compare_presets`
9. `doc_compile_pdf`
10. `cv_prepare_application_pack`
11. `cv_create_editor_link`
12. `cv_track_application`

## Skill Portável (1 URL para qualquer Agente)
- `https://heisslab.com.br/skills/heisslab-pdf-studio/SKILL.md`
- A2A Agent Card: `https://heisslab.com.br/.well-known/agent.json`
