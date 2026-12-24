import React, { useState } from 'react'
import { getOpenApiSpecJson } from '../data/openApiSpec'

interface OpenApiTabProps {
  currentKeyDisplay: string
}

export const OpenApiTab: React.FC<OpenApiTabProps> = ({ currentKeyDisplay }) => {
  const [copiedOpenApi, setCopiedOpenApi] = useState<boolean>(false)

  const openApiSpecJson = getOpenApiSpecJson()

  const handleCopyOpenApi = () => {
    navigator.clipboard.writeText(openApiSpecJson)
    setCopiedOpenApi(true)
    setTimeout(() => setCopiedOpenApi(false), 2000)
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', fontSize: '0.82rem', color: '#cbd5e1' }}>
      <div
        style={{
          background: 'rgba(16, 185, 129, 0.08)',
          padding: '0.85rem 1rem',
          borderRadius: '6px',
          border: '1px solid rgba(16, 185, 129, 0.25)',
        }}
      >
        <strong style={{ color: '#34d399', fontSize: '0.9rem' }}>
          🚀 Arquitetura 100% Agent-Native v4 (Smart Hybrid PDF, 0 Type3 &amp; Olhos Visuais):
        </strong>
        <p style={{ margin: '0.35rem 0 0 0', color: '#94a3b8', lineHeight: 1.5 }}>
          Qualquer pessoa ou agente (Claude Code, Antigravity, Cursor, ChatGPT, n8n) pode usar a API pública sob{' '}
          <code>https://heisslab.com.br</code> <strong>sem criar conta no Google Cloud nem cartão de crédito</strong>:
          compilação editorial em <strong>5 presets globais</strong> (+ 10 clássicos, 8 temas, <strong>0 fontes Type3</strong>),
          Smart Hybrid PDF editável lossless (<code>/EmbeddedFiles</code>), PyMuPDF Visual Quality Linter com PNGs e Motor
          Universal de Documentos. Descoberta em <code>/skills/heisslab-pdf-studio/SKILL.md</code>,{' '}
          <code>/.well-known/agent.json</code> e <code>/api/v1/openapi.json</code> + MCP <code>@heisslab/cv-maker-mcp</code> (12 tools):
        </p>
        <ul style={{ margin: '0.4rem 0 0 1.2rem', padding: 0, lineHeight: 1.6 }}>
          <li>
            <strong>POST /api/v1/cv/pdf</strong>: 👑 <strong>One-Shot YAML → Smart Hybrid PDF (0 Type3, PDF/UA-1)</strong> — escolha entre 15 layouts (<code>jakes_tech</code>, <code>harvard_classic</code>, <code>swiss_editorial</code>, <code>executive_board</code>, <code>modern_duo_ats</code>...) e receba PDF ou <code>json_bundle</code> com PNGs + telemetria visual.
          </li>
          <li>
            <strong>POST /api/v1/cv/pdf/inspect</strong> &amp; <strong>/inspect-upload</strong>: 🔁 Extrai YAML + design tokens lossless de Smart PDFs ou importa PDFs externos (Word/Canva/LinkedIn).
          </li>
          <li>
            <strong>POST /api/v1/cv/pdf/audit-visual</strong>: 👁️ PyMuPDF Visual Quality Linter (&quot;olhos do agente&quot;) — páginas, preenchimento %, menor fonte pt, margem mm, <code>Type3</code>, ordem ATS e PNGs.
          </li>
          <li>
            <strong>POST /api/v1/cv/patch</strong>: ✂️ Edição cirúrgica semântica (<code>/work/[name=&apos;Empresa&apos;]/highlights/0</code>, <code>/design/colorAccent</code>) em YAML ou Smart PDF com Fact Gate anti-alucinação.
          </li>
          <li>
            <strong>POST /api/v1/cv/pdf/compare</strong>: 🖼️ Contact Sheet A/B 2×2 PNG comparando até 4 presets globais com ranking Visual &amp; ATS.
          </li>
          <li>
            <strong>POST /api/v1/documents/pdf</strong>: 📑 Motor Universal de Documentos (<code>executive_brief</code>, <code>tech_rfc</code>, <code>commercial_proposal</code>) em Smart PDF vetorial.
          </li>
          <li>
            <strong>POST /api/v1/cv/ats-audit</strong>: 🎯 Auditoria ATS determinística (&lt; 5ms, 0 tokens, fórmula Google X-Y-Z).
          </li>
          <li>
            <strong>POST /api/v1/cv/compile</strong>, <strong>/render</strong>, <strong>/synthesize</strong>, <strong>/tailor</strong> &amp; <strong>/export-pdf-headless</strong>: Empacotamento ZIP, síntese multi-agente (Pro/BYOK) e exportação HTML endurecida.
          </li>
          <li>
            <strong>GET /api/v1/cv/layouts</strong>, <strong>/themes</strong>, <strong>/prompts</strong> &amp; <strong>/api/v1/documents/presets</strong>: Catálogos abertos (15 layouts, 8 temas, System Prompts e 3 presets universais).
          </li>
        </ul>
      </div>

      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
          <strong style={{ color: '#38bdf8' }}>📄 Especificação OpenAPI 3.1.0 (Para Custom GPTs / Agentes):</strong>
          <button
            type="button"
            className="cv-btn-secondary"
            style={{ fontSize: '0.75rem', padding: '0.3rem 0.6rem' }}
            onClick={handleCopyOpenApi}
          >
            {copiedOpenApi ? '✓ OpenAPI Copiada!' : '📋 Copiar OpenAPI JSON'}
          </button>
        </div>
        <pre
          style={{
            background: '#020617',
            padding: '0.75rem',
            borderRadius: '4px',
            border: '1px solid #1e293b',
            color: '#7dd3fc',
            fontSize: '0.73rem',
            maxHeight: '180px',
            overflowY: 'auto',
            fontFamily: 'monospace',
          }}
        >
          {openApiSpecJson}
        </pre>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
        <strong style={{ color: '#cbd5e1', fontSize: '0.85rem' }}>💻 Exemplos de Requisição:</strong>

        <div>
          <span style={{ fontSize: '0.78rem', color: '#94a3b8' }}>
            <strong>A. One-Shot YAML → PDF Vetorial em 1 Chamada (cURL — Recomendado para Agentes):</strong>
          </span>
          <pre
            style={{
              background: '#020617',
              padding: '0.6rem',
              borderRadius: '4px',
              border: '1px solid #1e293b',
              color: '#34d399',
              fontSize: '0.74rem',
              overflowX: 'auto',
              margin: '0.25rem 0 0 0',
            }}
          >
{`curl -X POST "https://heisslab.com.br/api/v1/cv/pdf" \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer ${currentKeyDisplay}" \\
  -d '{
    "yaml": "basics:\\n  name: Alexandre Silva\\n  label: Staff Software Architect\\nwork:\\n  - name: Tech Corp\\n    position: Staff Engineer\\n    startDate: 2022-01",
    "layout": "jakes_tech",
    "theme": "slate_ink",
    "page_format": "a4",
    "auto_fit_single_page": true,
    "embed_source": true,
    "filename": "curriculo_vaga.pdf"
  }' \\
  --output "curriculo_vaga.pdf"`}
          </pre>
        </div>

        <div>
          <span style={{ fontSize: '0.78rem', color: '#94a3b8' }}>
            <strong>B. Auditoria ATS Determinística em &lt; 5ms (Python — 0 Tokens):</strong>
          </span>
          <pre
            style={{
              background: '#020617',
              padding: '0.6rem',
              borderRadius: '4px',
              border: '1px solid #1e293b',
              color: '#a78bfa',
              fontSize: '0.74rem',
              overflowX: 'auto',
              margin: '0.25rem 0 0 0',
            }}
          >
{`import requests

res = requests.post(
    "https://heisslab.com.br/api/v1/cv/ats-audit",
    json={
        "yaml": open("cv.yaml", encoding="utf-8").read(),
        "job_description": "Staff Engineer com Kubernetes, Python, FastAPI e AWS."
    }
)
print(res.json()["overallScore"], res.json()["keywordAnalysis"]["missingKeywords"])`}
          </pre>
        </div>

        <div>
          <span style={{ fontSize: '0.78rem', color: '#94a3b8' }}>
            <strong>C. Exportar PDF Vetorial via HTML Snapshot (Avançado / Playwright Headless):</strong>
          </span>
          <pre
            style={{
              background: '#020617',
              padding: '0.6rem',
              borderRadius: '4px',
              border: '1px solid #1e293b',
              color: '#38bdf8',
              fontSize: '0.74rem',
              overflowX: 'auto',
              margin: '0.25rem 0 0 0',
            }}
          >
{`curl -X POST "https://heisslab.com.br/api/v1/cv/export-pdf-headless" \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer ${currentKeyDisplay}" \\
  -d '{
    "html": "<!DOCTYPE html><html><body><h1>Currículo do Agente</h1></body></html>",
    "filename": "curriculo_master.pdf",
    "format": "a4"
  }' \\
  --output "curriculo_master.pdf"`}
          </pre>
        </div>
      </div>
    </div>
  )
}
