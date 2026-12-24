/**
 * Especificação OpenAPI 3.1.0 completa do motor CV Maker 3.0 & Heiss-Lab Agent-Native Engine.
 * Sincronizada 1:1 com backend/routers/cv_router.py e vercel.json (/api/v1/cv/*).
 */
export function getOpenApiSpecJson(): string {
  return JSON.stringify(
    {
      openapi: '3.1.0',
      info: {
        title: 'CV Maker 3.0 & Heiss-Lab Agent-Native API',
        version: '3.2.0',
        description:
          'API pública stateless para compilação One-Shot YAML → PDF Vetorial (Tagged PDF/UA-1), Auditoria ATS (<5ms, 0 tokens), Alfaiataria ATS e Síntese Multi-Agente. Projetada para consumo direto por agentes de IA (MCP, CLI, Claude, Cursor, Antigravity, ChatGPT, n8n).',
      },
      servers: [
        { url: 'https://heisslab.com.br', description: 'Gateway Canônico Heiss-Lab (Vercel Proxy → CV Engine)' },
        { url: 'https://heiss-cv-engine.onrender.com', description: 'Worker Direto CV Maker (Render)' },
      ],
      components: {
        securitySchemes: {
          BearerAuth: {
            type: 'http',
            scheme: 'bearer',
            description: 'Chave Pro (am_pro_...) ou Chave de Sessão Efêmera (am_sheet_live_...). Opcional em rotas determinísticas (rate-limit ampliado com chave).',
          },
          GeminiBYOK: {
            type: 'apiKey',
            in: 'header',
            name: 'X-Gemini-API-Key',
            description: 'Chave própria Google Gemini (AIzaSy...) para rotas de IA em modo BYOK gratuito.',
          },
        },
      },
      paths: {
        '/.well-known/agent.json': {
          get: {
            summary: 'A2A Agent Card oficial de descoberta (capacidades, endpoints v3 e MCP)',
            responses: { '200': { description: 'Manifesto JSON A2A do CV Maker 3.0' } },
          },
        },
        '/api/v1/cv/pdf': {
          post: {
            summary: 'One-Shot YAML → PDF Vetorial A4/Letter (Tagged PDF/UA-1 para ATS)',
            description:
              'Endpoint canônico para agentes e terceiros: envie APENAS o YAML (JSON Resume v1.0.0) + layout + tema + formato e receba diretamente o binário application/pdf vetorial com headers de diagnóstico (X-CV-ATS-Score, X-CV-Render-Engine, X-CV-Fonts-Loaded, X-CV-Page-Count, X-CV-Fit-Scale, X-CV-Render-Ms).',
            requestBody: {
              required: true,
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    required: ['yaml'],
                    properties: {
                      yaml: { type: 'string', minLength: 20, maxLength: 512000, description: 'Conteúdo YAML canônico do currículo (JSON Resume v1.0.0)' },
                      layout: { type: 'string', enum: ['modular', 'linear', 'sidebar', 'compact_split', 'editorial_accent', 'corporate_timeline', 'warm_magazine', 'hero_matrix', 'dynamic_math', 'canvas_livre'], default: 'linear' },
                      theme: { type: 'string', enum: ['executive', 'creative', 'minimalist', 'white', 'terminal'], default: 'executive' },
                      view_mode: { type: 'string', enum: ['cv', 'cover_letter', 'both'], default: 'cv' },
                      page_format: { type: 'string', enum: ['a4', 'a3', 'a5', 'letter', 'legal', 'tabloid'], default: 'a4' },
                      auto_fit_single_page: { type: 'boolean', default: true, description: 'Executa bissecção espacial de 10 passos para encaixar em 1 página' },
                      background_pattern: { type: 'string', default: 'none' },
                      job_description: { type: 'string', description: 'Opcional: calcula e retorna X-CV-ATS-Score no header da resposta' },
                      filename: { type: 'string', default: 'curriculo.pdf' },
                    },
                  },
                },
              },
            },
            responses: {
              '200': {
                description: 'Binário PDF vetorial Tagged retornado diretamente como application/pdf',
                content: { 'application/pdf': { schema: { type: 'string', format: 'binary' } } },
              },
              '429': { description: 'Rate limit excedido (Retry-After informado no header)' },
            },
          },
        },
        '/api/v1/cv/ats-audit': {
          post: {
            summary: 'Auditoria ATS Determinística (< 5ms, 0 tokens LLM)',
            description:
              'Avalia um currículo YAML contra uma Job Description aplicando a Fórmula Google/IBM X-Y-Z, matching de palavras-chave com fronteira léxica estrita, parseabilidade estrutural e densidade de leitura.',
            requestBody: {
              required: true,
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    required: ['yaml'],
                    properties: {
                      yaml: { type: 'string', description: 'YAML do currículo' },
                      job_description: { type: 'string', description: 'Texto da vaga alvo para cálculo de aderência' },
                    },
                  },
                },
              },
            },
            responses: { '200': { description: 'Relatório JSON AtsAuditReport (score 0–100, grade, matched/missing keywords e auditoria X-Y-Z por bullet)' } },
          },
        },
        '/api/v1/cv/export-pdf-headless': {
          post: {
            summary: 'Compilação Direta HTML Snapshot → PDF Vetorial (Playwright Endurecido)',
            description:
              'Compila um snapshot HTML completo e autocontido em PDF vetorial Tagged. Executa com JavaScript desativado, guarda SSRF por IP global e rate-limit.',
            requestBody: {
              required: true,
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    required: ['html'],
                    properties: {
                      html: { type: 'string', minLength: 20, maxLength: 2000000 },
                      filename: { type: 'string', default: 'curriculo_exportado.pdf' },
                      format: { type: 'string', enum: ['a4', 'a3', 'a5', 'letter', 'legal', 'tabloid'], default: 'a4' },
                      width: { type: 'string', description: 'Largura customizada (ex: 210mm)' },
                      height: { type: 'string', description: 'Altura customizada (ex: 297mm)' },
                    },
                  },
                },
              },
            },
            responses: {
              '200': {
                description: 'Binário PDF retornado como application/pdf',
                content: { 'application/pdf': { schema: { type: 'string', format: 'binary' } } },
              },
            },
          },
        },
        '/api/v1/cv/compile': {
          post: {
            summary: 'Empacota os 5 arquétipos + 6ª Versão Master em JSON ou Pacote ZIP (.yaml)',
            requestBody: {
              required: true,
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      official_master: { type: 'string' },
                      professional: { type: 'string' },
                      architect: { type: 'string' },
                      historian: { type: 'string' },
                      didactic: { type: 'string' },
                      alien: { type: 'string' },
                      default_theme: { type: 'string', enum: ['executive', 'creative', 'minimalist', 'white', 'terminal'], default: 'executive' },
                      default_layout: { type: 'string', enum: ['modular', 'linear', 'sidebar', 'compact_split', 'editorial_accent', 'corporate_timeline', 'warm_magazine', 'hero_matrix', 'dynamic_math', 'canvas_livre'], default: 'dynamic_math' },
                      format: { type: 'string', enum: ['json', 'zip'], default: 'json' },
                      filename: { type: 'string', default: 'curriculos_6_versoes' },
                    },
                  },
                },
              },
            },
            responses: { '200': { description: 'JSON estruturado ou Pacote .ZIP de YAMLs' } },
          },
        },
        '/api/v1/cv/render': {
          post: {
            summary: 'Valida, empacota ou renderiza 1 YAML (format: yaml, json, zip ou pdf)',
            requestBody: {
              required: true,
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      yaml_content: { type: 'string', description: 'YAML do currículo (alias: raw_text)' },
                      theme: { type: 'string', enum: ['executive', 'creative', 'minimalist', 'white', 'terminal'], default: 'executive' },
                      layout: { type: 'string', enum: ['modular', 'linear', 'sidebar', 'compact_split', 'editorial_accent', 'corporate_timeline', 'warm_magazine', 'hero_matrix', 'dynamic_math', 'canvas_livre'], default: 'dynamic_math' },
                      view_mode: { type: 'string', enum: ['cv', 'cover_letter', 'both'], default: 'cv' },
                      format: { type: 'string', enum: ['yaml', 'json', 'zip', 'pdf'], default: 'yaml' },
                    },
                  },
                },
              },
            },
            responses: { '200': { description: 'YAML, JSON, ZIP ou PDF (quando format=pdf)' } },
          },
        },
        '/api/v1/cv/generate': {
          post: {
            summary: 'Geração paralela dos 5 arquétipos YAML + Síntese Master com IA (Pro ou BYOK)',
            security: [{ BearerAuth: [] }, { GeminiBYOK: [] }],
            requestBody: {
              required: true,
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    required: ['raw_text'],
                    properties: {
                      raw_text: { type: 'string', description: 'Histórico profissional bruto do candidato' },
                      job_description: { type: 'string', description: 'Descrição opcional da vaga alvo' },
                    },
                  },
                },
              },
            },
            responses: { '200': { description: 'JSON com os 5 arquétipos + official_master (ou pacote ZIP com ?format=zip)' } },
          },
        },
        '/api/v1/cv/synthesize': {
          post: {
            summary: 'Nível 2 — Síntese Master Oficial via Licença Pro ou BYOK',
            security: [{ BearerAuth: [] }, { GeminiBYOK: [] }],
            requestBody: {
              required: true,
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      professional: { type: 'string' },
                      architect: { type: 'string' },
                      historian: { type: 'string' },
                      didactic: { type: 'string' },
                      alien: { type: 'string' },
                      job_description: { type: 'string' },
                      lang: { type: 'string', enum: ['auto', 'pt', 'en', 'es'], default: 'auto' },
                    },
                  },
                },
              },
            },
            responses: { '200': { description: 'YAML da 6ª Versão Oficial Master gerado' } },
          },
        },
        '/api/v1/cv/tailor': {
          post: {
            summary: 'Alfaiataria ATS milimétrica contra Job Description (Pro ou BYOK)',
            security: [{ BearerAuth: [] }, { GeminiBYOK: [] }],
            requestBody: {
              required: true,
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    required: ['base_yaml', 'job_description'],
                    properties: {
                      base_yaml: { type: 'string' },
                      job_description: { type: 'string' },
                      persona: { type: 'string', default: 'professional' },
                    },
                  },
                },
              },
            },
            responses: { '200': { description: 'YAML adaptado retornado' } },
          },
        },
        '/api/v1/cv/generate-cover-letter': {
          post: {
            summary: 'Geração dedicada de Carta de Apresentação com IA (Pro ou BYOK)',
            security: [{ BearerAuth: [] }, { GeminiBYOK: [] }],
            requestBody: {
              required: true,
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    required: ['cv_data'],
                    properties: {
                      cv_data: { type: 'object' },
                      job_description: { type: 'string' },
                      target_company: { type: 'string' },
                      recipient_name: { type: 'string' },
                      tone: { type: 'string', enum: ['professional', 'enthusiastic', 'direct'], default: 'professional' },
                      language: { type: 'string', default: 'pt' },
                    },
                  },
                },
              },
            },
            responses: { '200': { description: 'Objeto estruturado CoverLetter' } },
          },
        },
        '/api/v1/cv/layouts': { get: { summary: 'Catálogo dos 10 layouts declarativos A4', responses: { '200': { description: 'JSON de layouts' } } } },
        '/api/v1/cv/themes': { get: { summary: 'Catálogo dos 5 temas visuais e texturas', responses: { '200': { description: 'JSON de temas' } } } },
        '/api/v1/cv/prompts': { get: { summary: 'System Prompts das 5 personas + Síntese Master', responses: { '200': { description: 'JSON de prompts' } } } },
        '/api/v1/api-keys/generate': {
          post: {
            summary: 'Auto-provisionamento de Chave Efêmera (1, 7 ou 30 dias)',
            requestBody: {
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      ttlDays: { type: 'integer', enum: [1, 7, 30], default: 1 },
                      tableId: { type: 'string', description: 'Identificador opcional da sessão do agente' },
                    },
                  },
                },
              },
            },
            responses: { '200': { description: 'Chave criada com hint e expiração' } },
          },
        },
        '/api/v1/api-keys/validate': {
          post: {
            summary: 'Valida se uma chave efêmera de agente está ativa',
            requestBody: {
              required: true,
              content: {
                'application/json': {
                  schema: { type: 'object', required: ['apiKey'], properties: { apiKey: { type: 'string' } } },
                },
              },
            },
            responses: { '200': { description: 'Status de validade, tableId e expiração' } },
          },
        },
        '/api/v1/api-keys/revoke': {
          post: {
            summary: 'Revoga imediatamente uma chave efêmera (Kill-Switch)',
            requestBody: {
              required: true,
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      tableId: { type: 'string' },
                      apiKey: { type: 'string' },
                    },
                  },
                },
              },
            },
            responses: { '200': { description: 'Chave revogada com sucesso' } },
          },
        },
      },
    },
    null,
    2
  )
}
