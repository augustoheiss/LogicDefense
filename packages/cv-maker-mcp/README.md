# `@heisslab/cv-maker-mcp` — Servidor MCP, CLI & Career OS Agent-Native

Conecta qualquer agente de IA (**Antigravity, Claude Code/Desktop, Cursor, Windsurf, ChatGPT, n8n**) ao motor **CV Maker 3.0** sem copiar/colar no navegador.

## 1. Conectar via MCP (1 Bloco JSON)

```json
{
  "mcpServers": {
    "cv-maker": {
      "command": "node",
      "args": ["packages/cv-maker-mcp/src/mcpServer.mjs"],
      "env": {
        "CV_MAKER_API_URL": "https://heisslab.com.br"
      }
    }
  }
}
```

### Tools Expostas (7 Tools — 0 Tokens LLM)
1. `cv_validate_yaml` — Valida JSON Resume YAML.
2. `cv_ats_audit` — Auditoria ATS determinística (< 5 ms, fórmula Google/IBM X-Y-Z, fronteira léxica estrita).
3. `cv_apply_job_overlay` — Mescla `master-career.yaml` + `overlay.yaml` com **Anti-Hallucination Fact Gate** (bloqueia empresas, datas e métricas inventadas).
4. `cv_render_pdf` — Compila YAML diretamente em PDF vetorial Tagged (`PDF/UA-1`) via `POST /api/v1/cv/pdf`.
5. `cv_prepare_application_pack` — Gera pasta completa da vaga (`CV.pdf`, `CoverLetter.txt`, `email_draft.eml`, `screening_answers.json`, `audit_report.json`, `handoff_url.txt`, `hitl_browser_plan.json`).
6. `cv_create_editor_link` — Gera Deep Link `https://heisslab.com.br/cv-maker#import=...` para retoque visual no Canvas 2D.
7. `cv_track_application` — Career CRM local-first (`applications-crm.jsonl`) com métricas de conversão por layout.

## 2. Uso via CLI (`cv-maker`)

```bash
# Auditoria ATS instantânea (< 1ms) com exit code != 0 se score < 75
node packages/cv-maker-mcp/src/cli.mjs ats master.yaml --jd vaga.txt --min-score 75 --json

# Aplicar Overlay com Anti-Hallucination Fact Gate
node packages/cv-maker-mcp/src/cli.mjs overlay --master master.yaml --overlay vaga.overlay.yaml --out tailored.yaml

# Compilar YAML -> PDF Vetorial Tagged em 1 comando
node packages/cv-maker-mcp/src/cli.mjs render tailored.yaml --layout linear --theme executive --format a4 --out CV_Vaga.pdf

# Gerar pacote completo de candidatura (HITL)
node packages/cv-maker-mcp/src/cli.mjs pack --master master.yaml --overlay vaga.overlay.yaml --company "Acme" --role "Staff Engineer" --jd vaga.txt
```
