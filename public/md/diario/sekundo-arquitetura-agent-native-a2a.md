# Sekundo Sovereign v3: a nova arquitetura Agent-Native, protocolo A2A v1.0 e Google Drive Privado

> #005 · 2026-12-26 · URL: https://heisslab.com.br/diario/sekundo-arquitetura-agent-native-a2a
>
> Como reconstruímos o Sekundo como um sistema operacional Local-First pronto para conversar com o seu próprio Agente de IA — com 23 ferramentas MCP determinísticas, identidade criptográfica did:key, aprovação humana (HITL) e compartilhamento privado direto no Google Drive.

> "A máquina entrega volume. O limite devolve o tempo." — Diário de bordo #003

## I. O problema do software tradicional na era dos Agentes de IA

A maioria dos aplicativos de gestão de escalas, projetos, mapas e finanças nasceu sob dois vícios antigos: **aprisionamento em nuvem proprietária** (*Vendor Lock-In*) e **interfaces feitas apenas para cliques humanos repetitivos**.

Quando você tenta usar um Agente de IA moderno (Claude Desktop, Cursor, Antigravity ou um agente próprio) sobre um aplicativo tradicional, três coisas dão errado ao mesmo tempo:

1. **O agente precisa "clicar na tela"** ou adivinhar seletores frágeis de HTML — gastando milhares de tokens e quebrando na primeira mudança visual.
2. **O modelo tenta fazer matemática e regras de escala "de cabeça"** — gerando alucinações em conflitos de datas, rotação justa, geometria de mapas ou margens de PDF.
3. **Seus dados sensíveis sobem para bancos de terceiros** — misturando vida pessoal, finanças e organização comunitária no mesmo servidor de quem vende a assinatura.

No **Sekundo Sovereign v3**, invertemos completamente essa pirâmide. Em vez de empilhar uma IA por cima de formulários lentos, projetamos o aplicativo desde a fundação como um **Workspace Soberano Local-First & Agent-Native**:

- **Seus dados moram primeiro no seu dispositivo** (SQLite/IndexedDB local, 100% funcional offline).
- **As regras matemáticas são determinísticas** — escalas, recência de territórios, geoprocessamento CAD 2D e PDF vetorial A4 rodam em código auditável no seu navegador ou via CLI, em milissegundos e **com custo zero de tokens**.
- **Os agentes conversam por protocolos abertos** — **MCP (Model Context Protocol)** para executar 23 ferramentas estruturadas e **A2A v1.0 (Agent-to-Agent)** para descoberta e delegação interoperável entre agentes.
- **O humano nunca perde o volante (HITL)** — nenhuma alteração crítica é gravada ou enviada para a equipe sem revisão e aprovação explícita.

![Arquitetura Sekundo Sovereign v3: 4 camadas integrando Local-First, Google Drive Privado, 23 Tools MCP e Protocolo A2A v1.0](/images/sekundo-a2a/arquitetura-agent-native-a2a.png)

## II. As 4 camadas da arquitetura Agent-Native do Sekundo v3

A arquitetura atual separa claramente **dados**, **motores determinísticos**, **colaboração privada** e **protocolos de agentes**:

### 1. Camada Local-First & Isolamento de Bases
Cada base de trabalho do Sekundo (seja uma escala de equipe, um inventário, um conjunto de mapas ou um controle pessoal) vive isolada localmente com a etiqueta **`Local · Só PC`**. Nada é compartilhado automaticamente com a nuvem ou com outras pessoas pelo simples fato de existir no seu navegador.

Quando você decide colaborar em uma base específica, ela ganha um vínculo explícito com o **Google Drive Privado** — mantendo suas planilhas pessoais fisicamente separadas das bases da equipe.

![Cockpit Sovereign v3 — Visão unificada das engines e isolamento claro entre bases locais e compartilhadas](/images/sekundo-a2a/captura-home-sovereign.png)

### 2. Camada de Motores Determinísticos (Zero Alucinação)
O núcleo `@sekundo/core` reúne motores especializados que funcionam tanto na interface visual quanto via linha de comando ou agente:

- **Hub de Escalas & Programação:** algoritmo de rotação justa com trava de conflitos (mesma pessoa não é escalada em duas funções simultâneas), histórico de recência e previsão de próximos ciclos.
- **Territórios, Checklists & Mapa CAD 2D:** motor geoespacial completo com polígonos desenháveis, numeração automática de quadras, controle de lotes, filtro de recência e auditoria **Preflight GIS** antes de exportar.
- **Estúdio Documental SDOC (YAML → PDF A4):** compilador de documentos vetoriais em milímetros exatos (`pdf-lib`), 100% offline no navegador, capaz de imprimir quadros de escalas, fichas de campo e relatórios limpos sem depender de servidores externos.
- **Central Omni-CSV & Multi-Formato:** ponte de entrada e saída para `.CSV`, `.XLSX` (18 colunas), `.KML`, `.GeoJSON`, `.ZIP GIS`, `.ICS` e Backup Universal Omni-CSV.

![Estúdio Documental SDOC — Templates YAML compilados em PDF vetorial A4 direto no navegador](/images/sekundo-a2a/captura-estudio-pdf.png)

### 3. Camada Agent-Native: A2A v1.0, Passaporte `did:key` e MCP (25 Tools)
Para que qualquer agente moderno opere o Sekundo com precisão cirúrgica — sem depender de cliques na tela — implementamos três padrões abertos em conjunto:

- **Descoberta A2A v1.0 (`Agent Card`):** o Sekundo publica seu cartão oficial em [`/.well-known/agent-card.json`](https://sekundo.heisslab.com.br/.well-known/agent-card.json), declarando habilidades, entradas, saídas e políticas de aprovação para que outros agentes (OpenRide, orquestradores corporativos ou agentes pessoais) saibam exatamente o que ele faz.
- **Identidade Criptográfica Soberana (`did:key` Ed25519):** no **Agent Hub** (`/agent-hub`), cada usuário gera seu próprio Passaporte Criptográfico local em Ed25519. Não há cadastro em servidor central nem senha vazável — a assinatura digital prova quem autorizou uma tarefa.
- **Servidor `@heisslab/sekundo-mcp` (25 Tools Determinísticas):** conectável em 1 minuto no Claude Desktop, Cursor, Antigravity ou qualquer cliente MCP padrão. Em vez de o LLM "chutar" uma escala, ele chama a tool determinística `propose_fair_schedule`, recebe a matriz matematicamente balanceada, gera o Smart Hybrid PDF (6 templates editoriais) e apresenta o rascunho pronto para a sua aprovação.

![Agent Hub do Sekundo v3 — Passaporte Criptográfico did:key (Ed25519), A2A v1.0 e ponte MCP](/images/sekundo-a2a/captura-agent-hub-a2a.png)

Assista ao passo a passo completo em vídeo mostrando como conectar o seu próprio Agente de IA ao Sekundo v3 com segurança HITL:

[Vídeo: Sekundo v3 — Como Conectar Seu Próprio Agente de IA (MCP 23 Tools, A2A v1.0 e did:key)](https://youtu.be/qH_DgKcE_JI)

## III. Pasta Sandbox `Sekundo/` no Google Drive: 5 Compartimentos Isolados, Zero-Link & Diagnóstico Inteligente

Durante os testes reais de uso coletivo, ficou clara uma verdade simples de UX: soluções criptográficas complexas de troca de chaves funcionam bem para engenheiros, mas afastam pessoas comuns que só precisam abrir a escala ou atualizar um território sem dor de cabeça.

Por isso, evoluímos o compartilhamento para a **Pasta Sandbox `Sekundo/` no Google Drive Privado por e-mail**, desenhada sobre cinco garantias de segurança:

1. **Confinamento Estrito à Pasta `Sekundo/` (Zero Varredura do Drive Pessoal):** o Sekundo lê exclusivamente a pasta configurada e os compartimentos autorizados — com trava em runtime (`Zero-Scan Guard`) que impede qualquer varredura aberta nos arquivos privados do usuário.
2. **Hierarquia de 5 Compartimentos + Auditoria Anti-Herança:** em 1 clique, o Host cria a raiz privada `Sekundo/` (nunca compartilhada) e 5 subpastas isoladas (`00_Privado_Host`, `01_Admins_Governanca`, `02_Financeiro_Unidade`, `03_Equipe_Operacoes` e `04_Consulta_Publica`). O app audita permissões automaticamente e dispara alerta crítico caso detecte compartilhamento acidental na raiz ou link público (`anyone`/`domain`).
3. **Zero Copiar/Colar Link + Quarentena Anti-Phishing:** o Host compartilha apenas a subpasta certa por e-mail (`Leitor` ou `Editor`). Quando o convidado entra com o mesmo e-mail Google (com sessão persistente cifrada via AES-256-GCM no dispositivo), confirma o Anfitrião 1 única vez (salvo como digest anônimo, zero e-mail em texto claro no `localStorage`) e o papel é imposto pelo servidor do Google Drive.
4. **Auto-Detecção das 10 Engines & Diagnóstico de Erros:** qualquer planilha jogada dentro de um compartimento é classificada automaticamente; se houver título mesclado na Linha 1, data inválida ou colunas desconhecidas, o app mostra exatamente aba, linha, motivo e botões de reparo (**Auto-ajustar Cabeçalhos** e **Escolher Engine Manualmente**).
5. **Sincronia Bidirecional com Merge Seguro em 3 Vias:** você pode editar na planilha do Google Sheets ou direto nas Engines do Sekundo (usando o botão **`Sincronizar`** no topo), mesclando alterações concorrentes sem sobrescrever o trabalho de outro administrador.

![Fluxo de governança e segurança do Sekundo v3 — Compartimentos isolados, papéis definidos pelo Host, Merge 3-Vias e aprovação HITL](/images/sekundo-a2a/fluxo-drive-hitl-seguranca.png)

Veja no vídeo atualizado abaixo o tutorial passo a passo da Pasta Sandbox `Sekundo/` (**novidade:** no site oficial `sekundo.heisslab.com.br`, o Login Google e o Google Picker já vêm prontos em produção — você não precisa configurar Google Cloud e pode pular direto para a criação dos 5 compartimentos):

[Vídeo: Sekundo v3.3 — Pasta Sandbox no Google Drive: 5 Compartimentos Isolados, Zero-Link e Diagnóstico](https://youtu.be/67gnzpLOmzM)

## IV. Zero Aprisionamento: Importação e Exportação Multi-Formato

Um sistema só é realmente soberano quando você consegue **trazer seus dados antigos em minutos** e **levar tudo embora quando quiser** em formatos abertos.

Na Central Omni-CSV & GIS (`/csv-import`), o Sekundo detecta automaticamente colunas, cabeçalhos e formatos vindos do Excel, Google Planilhas, Google Earth, MyMaps ou sistemas legados — e permite exportar em 1 clique para:

- **Excel `.XLSX`** estruturado (18 colunas prontas para auditoria ou impressão).
- **Pacote `.ZIP GIS`, `.KML` numerado e `.GeoJSON`** com verificação automática de geometria (Preflight GIS) e proteção LGPD.
- **Backup Universal `Omni-CSV`** para arquivamento portátil e restauração instantânea em outro computador.
- **Calendário `.ICS`** e **Quadro PDF A4 vetorial** gerado offline no Estúdio SDOC.

Assista ao tutorial prático de migração, importação e exportação multi-formato:

[Vídeo: Sekundo v3 — Importar e Exportar Planilhas de Outros Apps (CSV, XLSX, KML, GeoJSON, PDF)](https://youtu.be/DXz5Uq4u1bE)

## V. Central de Guias Interativos dentro do próprio App (`/guia`)

Documentação espalhada em PDFs soltos envelhece rápido. Por isso, embutimos os três roteiros completos diretamente dentro do Sekundo na nova **Central de Guias Interativos** ([sekundo.heisslab.com.br/guia](https://sekundo.heisslab.com.br/guia)):

- **Checklists persistentes** para acompanhar cada etapa da configuração sem perder o ponto onde parou.
- **Botões de 1 clique para copiar** URLs de API, escopo `drive.file` e o bloco `mcp_config.json` pronto para o seu agente.
- **Todos os vídeos tutoriais embutidos** ao lado do passo a passo escrito.

## VI. Por que tudo isso importa no fim do dia

Tecnologia boa não é a que exige mais horas da sua atenção — é a que devolve horas de vida para o que realmente importa, sem pedir sua privacidade em troca.

Quando juntamos **motores determinísticos locais**, **protocolos abertos para agentes (MCP + A2A v1.0)**, **colaboração simples no Google Drive privado** e **aprovação humana obrigatória (HITL)**, tiramos o trabalho braçal repetitivo das costas das pessoas e colocamos a inteligência artificial no lugar exato onde ela deve ficar: **uma ferramenta poderosa, auditável e sob comando humano**.

---

### Links rápidos para começar hoje
- **Abrir o Sekundo v3 (gratuito, no navegador):** [sekundo.heisslab.com.br](https://sekundo.heisslab.com.br)
- **Central de Guias Passo a Passo (com vídeos e checklists):** [sekundo.heisslab.com.br/guia](https://sekundo.heisslab.com.br/guia)
- **Agent Hub (`did:key` & MCP 25 Tools):** [sekundo.heisslab.com.br/agent-hub](https://sekundo.heisslab.com.br/agent-hub)
- **Cartão A2A v1.0 oficial:** [`/.well-known/agent-card.json`](https://sekundo.heisslab.com.br/.well-known/agent-card.json)
