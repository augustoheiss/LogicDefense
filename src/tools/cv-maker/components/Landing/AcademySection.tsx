import React, { useState, useEffect } from 'react'

interface AcademySectionProps {
  onOpenCertificate: () => void
}

interface Lesson {
  id: string
  number: number
  tag: string
  title: string
  body: React.ReactNode
}

const STORAGE_PROGRESS_KEY = 'ld_cvmaker_academy_progress'

export const AcademySection: React.FC<AcademySectionProps> = ({ onOpenCertificate }) => {
  const [completed, setCompleted] = useState<Record<string, boolean>>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_PROGRESS_KEY)
      return saved ? JSON.parse(saved) : {}
    } catch {
      return {}
    }
  })

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_PROGRESS_KEY, JSON.stringify(completed))
    } catch {
      // Falha silenciosa de quota
    }
  }, [completed])

  const toggleLesson = (id: string) => {
    setCompleted(prev => ({
      ...prev,
      [id]: !prev[id]
    }))
  }

  const lessons: Lesson[] = [
    {
      id: 'modulo_1',
      number: 1,
      tag: 'Fundamentos de Layout',
      title: '🍺 O Chopp no Bar e a Tirania do Word: O Pesadelo das Quebras Fantasmas',
      body: (
        <div>
          <p>
            Pede um chopp gelado, senta aí e vamos falar a verdade: <em>quem nunca passou raiva com o Microsoft Word tentando ajeitar um currículo?</em>
          </p>
          <p>
            Você está lá, domingo à noite, quase pronto para mandar para a vaga dos sonhos. Você dá um mísero <strong>Enter</strong> para afastar uma seção... e <strong>BUM</strong>! Uma tabela inteira é arremessada para a página 2, o rodapé desaparece e uma página em branco fantasma surge no final que você não consegue apagar nem com reza braba.
          </p>
          <div className="cv-lesson-callout">
            <strong>Por que isso acontece?</strong> Porque softwares de texto foram inventados nos anos 80 para simular máquinas de escrever contínuas. Eles não têm noção de <em>Orçamento Espacial Fixo</em>. Se o texto cresce 2 pixels, o motor empurra o resto em cascata infinita.
          </div>
          <p>
            Uma folha A4 no padrão web possui proporções milimétricas rígidas:
            <br />
            <code>Largura = 210mm (~794px a 96 DPI) | Altura = 297mm (~1123px a 96 DPI)</code>.
          </p>
          <p>
            No <strong>CV Maker 4.0</strong>, a gente trata a folha A4 exatamente como os engenheiros da NASA tratam o compartimento de carga de um foguete: <strong>cada milímetro é orçado matematicamente</strong>. Se uma coluna precisa caber em 1123 pixels, nenhum elemento pode transbordar sem que o sistema recalcule as proporções.
          </p>
        </div>
      )
    },
    {
      id: 'modulo_2',
      number: 2,
      tag: 'Deep Research 2026-08',
      title: '⚔️ A Guerra dos Três Reinos do PDF: Qual Tecnologia Escolher?',
      body: (
        <div>
          <p>
            Em agosto de 2026, quando abrimos as pesquisas profundas (<em>Deep Research - PDF Architecture</em>), nos deparamos com uma batalha histórica na computação entre três grandes facções para gerar PDFs:
          </p>
          <table className="cv-tech-table">
            <thead>
              <tr>
                <th>Facção / Tecnologia</th>
                <th>Como Opera</th>
                <th>Vantagens</th>
                <th>Desvantagens Críticas</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><strong>1. @react-pdf/renderer</strong></td>
                <td>Motor declarativo em C++ (Yoga) que desenha direto no PDF</td>
                <td>Super leve, rápido e gera PDF nativo sem precisar de navegador.</td>
                <td>CSS muito primitivo. Não suporta CSS Grid moderno, flexbox avançado quebra e você precisa reescrever toda a UI.</td>
              </tr>
              <tr>
                <td><strong>2. WeasyPrint / Paged.js</strong></td>
                <td>Padrão W3C CSS Paged Media com motor Python/cairo</td>
                <td>Excelente para livros e relatórios acadêmicos com índices formais.</td>
                <td>Lento, não suporta recursos modernos de CSS3/Grid e ícones SVG modernos costumam renderizar tortos.</td>
              </tr>
              <tr>
                <td><strong>3. Headless Chromium (Blink / Skia)</strong></td>
                <td>O próprio motor do Google Chrome em modo headless</td>
                <td><strong>Paridade visual 1:1 absoluta.</strong> O que você vê no monitor é exatamente o que sai no PDF. Suporta CSS Grid, Canvas e Web Fonts.</td>
                <td>Requer uma instância do Chromium rodando, que deve ser tratada com inteligência.</td>
              </tr>
            </tbody>
          </table>
          <div className="cv-lesson-callout">
            <strong>O Veredito da Mesa do Bar:</strong> Para currículos de alto padrão visual com colunas, cartões e gradientes, o <strong>Headless Chromium + CSS Paged Media</strong> é o campeão indiscutível. O candidato não pode correr o risco de ver um layout lindo no navegador e receber um PDF desconfigurado.
          </div>
        </div>
      )
    },
    {
      id: 'modulo_3',
      number: 3,
      tag: 'Deep Research 2026-09',
      title: '🎨 O Fantasma da Skia e a Morte dos 72 DPI: Como Salvar a Nitidez',
      body: (
        <div>
          <p>
            Agora o papo vai ficar fino, digno de mestre cervejeiro da computação gráfica. Você sabia que dentro do Google Chrome existe uma biblioteca em C++ chamada <strong>Skia</strong>? É ela quem desenha as janelas, textos e botões na sua tela.
          </p>
          <p>
            Quando o Chrome vai imprimir para PDF (<em>PrintToPDF</em>), ele tenta manter tudo como <strong>vetor puro</strong> (linhas matemáticas perfeitas que você pode dar zoom infinito sem perder qualidade). Mas existe uma armadilha fatal:
          </p>
          <div className="cv-lesson-callout">
            <strong>O Bicho-Papão dos 72 DPI:</strong> Se você colocar uma sombra CSS inocente com <code>filter: drop-shadow(...)</code> ou certos modos de transparência complexos, a Skia entra em pânico e diz: <em>"Não sei calcular essa matemática vetorial direto na impressora!"</em>. Sabe o que ela faz? Converte aquele pedaço de texto num <strong>bitmap tosco de 72 DPI</strong>! Na tela parece normal, mas no papel impresso fica tudo borrado como se tivesse saído de um fax dos anos 90.
          </div>
          <p>
            <strong>A Solução que Criamos:</strong> Implementamos regras estritas de <em>Anti-Rasterização Skia</em> no <code>cv-print.css</code>. Usamos pseudo-elementos e bordas limpas sem filtros opacos no momento da impressão, preservando a nitidez cristalina em 1200 DPI.
          </p>
          <p>
            E para garantir que o currículo caiba em <strong>exatamente 1 página A4</strong>, usamos um algoritmo de <strong>Bisseção Matemática</strong>: o motor mede a altura real dos blocos e, em 6 a 8 micro-ajustes binários, calibra os espaçamentos e fontes até atingir o equilíbrio geométrico perfeito, sem deformar as letras.
          </p>
        </div>
      )
    },
    {
      id: 'modulo_4',
      number: 4,
      tag: 'História dos Bastidores',
      title: '🕵️‍♂️ O Caso Curioso do standaloneHtmlService: O Fim do Clone Estático',
      body: (
        <div>
          <p>
            Aqui vai um segredo de bastidores hilário e verdadeiro. Se você olhou os commits do nosso projeto, já deve ter se perguntado: <em>"Por que raios os agentes de IA viviam editando aquele arquivo standaloneHtmlService.ts se a gente nem exportava mais HTML?"</em>
          </p>
          <p>
            A história é maravilhosa: lá no começo, criamos um botão para permitir que a pessoa pudesse baixar um <strong>"Pacote ZIP / HTML Offline"</strong> e abrir o currículo em qualquer computador sem internet.
          </p>
          <p>
            Para fazer isso sem precisar de um servidor, o <code>standaloneHtmlService.ts</code> foi escrito concatenando mais de <strong>880 linhas de código HTML dentro de strings</strong> (<code>const html = '&lt;html&gt;...'</code>). Ou seja: criamos um <em>dublê</em> do React em texto puro!
          </p>
          <div className="cv-lesson-callout">
            <strong>O Antipadrão da Divergência de Templates Duplos (Dual-Template Divergence):</strong>
            <br />
            Toda vez que a gente arrumava um bugzinho visual no editor React (por exemplo, tirava a margem branca indesejada ou colocava um fundo bonito na folha), o agente de IA pensava: <em>"Nossa, se o usuário clicar em Baixar ZIP, o HTML estático do ZIP vai sair com o bug antigo!"</em>. E lá ia o agente atualizar 880 linhas de template na mão para deixar os dois mundos iguais!
          </div>
          <p>
            <strong>A Libertação:</strong> Desenvolvemos o <strong>DOM Snapshot Serializer</strong>. Em vez de montar strings duplicadas, ele clona o DOM vivo do React que já está perfeito na tela do usuário, serializa o CSS real e salva o arquivo com paridade 100% garantida. O <code>standaloneHtmlService.ts</code> virou uma relíquia histórica que agora pode descansar em paz!
          </p>
        </div>
      )
    },
    {
      id: 'modulo_5',
      number: 5,
      tag: 'Orquestração de IA',
      title: '🧠 A Alquimia das Skills de IA & O Nível 2 Multi-Agent Ensemble',
      body: (
        <div>
          <p>
            Já tentou pedir para o ChatGPT ou Claude: <em>"Escreva um currículo para mim"</em>? O resultado é sempre o mesmo: um texto genérico, sem graça, cheio de frases clichês como <em>"profissional proativo orientado a resultados"</em> e, pior de tudo, com números inventados da cabeça da IA.
          </p>
          <p>
            No CV Maker 4.0, nós mudamos as regras do jogo usando a <strong>Skill Portável Agent-Native</strong> (<code>heisslab-pdf-studio/SKILL.md</code>) e o servidor MCP <code>@heisslab/cv-maker-mcp</code> (12 tools). Em vez de um prompt vago, a gente comanda uma equipe de <strong>5 personas simultâneas</strong> minerando o mesmo histórico profissional:
          </p>
          <ul>
            <li>👔 <strong>O Executivo:</strong> Só fala a língua do dinheiro, ROI, faturamento e métricas financeiras no padrão Google/IBM (X-Y-Z).</li>
            <li>💻 <strong>O Arquiteto Técnico:</strong> Focado em microsserviços, latência, throughput, esteiras CI/CD e sistemas distribuídos.</li>
            <li>📖 <strong>O Biógrafo de Carreira:</strong> Revela o contexto humano, superação de desafios, gestão de crises e liderança.</li>
            <li>🎓 <strong>O Mentor Didático:</strong> Destaca facilidade em aprender rápido, treinar times e documentar processos.</li>
            <li>👽 <strong>O Inovador Disruptivo:</strong> Enfatiza patentes, experimentação com IA generativa e tecnologias de fronteira.</li>
          </ul>
          <div className="cv-lesson-callout">
            <strong>O Golpe de Mestre: Nível 2 (Síntese Magna)</strong>
            <br />
            Uma 6ª IA lê as 5 versões mineradas em paralelo e compõe o <strong>6º Currículo Oficial Definitivo</strong>. Ela destila apenas os pontos mais impactantes de cada uma, elimina duplicidades e segue o guardrail inegociável de <strong>Zero Fabricação</strong>: nenhuma métrica é inventada.
          </div>
        </div>
      )
    },
    {
      id: 'modulo_6',
      number: 6,
      tag: 'Governança & LGPD',
      title: '⚖️ Engenharia com Dignidade: Governança por Design & LGPD',
      body: (
        <div>
          <p>
            Para fechar a nossa rodada no bar com chave de ouro: a tecnologia só tem valor real quando respeita a dignidade, a privacidade e a verdade de quem a utiliza.
          </p>
          <p>
            No desenvolvimento do CV Maker 4.0, seguimos três princípios sagrados de <strong>Governança por Design</strong>:
          </p>
          <ol>
            <li>
              <strong>100% Local-First (Privacidade Absoluta):</strong> Seu currículo, seus dados pessoais e até o nome digitado no certificado nunca são enviados para servidores ocultos. Tudo é processado e persistido no <code>localStorage</code> do seu próprio navegador.
            </li>
            <li>
              <strong>Zero Fabricação:</strong> Agentes de IA auxiliam na clareza e no impacto da redação, mas o compromisso ético com a verdade do histórico profissional pertence ao candidato.
            </li>
            <li>
              <strong>Soberania do Usuário:</strong> Você tem controle total. Pode editar cada caixa manualmente, mudar fontes, arrastar blocos, baixar o YAML limpo ou imprimir em PDF sem amarras de plataforma.
            </li>
          </ol>
          <div className="cv-lesson-callout">
            <strong>Fundamentos Concluídos!</strong> Agora que você domina a base teórica e ética, prepare o café (ou a saideira): os 4 módulos seguintes trazem a engenharia de ponta que desenvolvemos para domar o Playwright e a nuvem em 2026.
          </div>
        </div>
      )
    },
    {
      id: 'modulo_7',
      number: 7,
      tag: 'Engenharia de Concorrência',
      title: '🤹‍♂️ O Bouncer da Balada: Como Domar o Chromium Voraz em 512 MB de RAM',
      body: (
        <div>
          <p>
            Pede mais uma rodada e senta direito na cadeira, porque agora vamos falar da vida real em produção: <em>como rodar um monstro devorador de memória como o Google Chromium num container modesto de 512 MB de RAM sem tomar uma voadora do sistema operacional?</em>
          </p>
          <p>
            No ambiente de produção (como o plano gratuito do Render), o container tem um limite rígido de 512 MB. Quando o Playwright sobe uma instância do Chromium, ele consome de cara cerca de <strong>280 a 350 MB de RAM</strong>.
          </p>
          <div className="cv-lesson-callout">
            <strong>O Apocalipse do OOM (Out-Of-Memory):</strong>
            <br />
            Se dois usuários clicarem juntos em "Exportar PDF" — ou se o mesmo usuário afobado clicar 3 vezes seguidas —, o servidor tenta abrir duas instâncias do navegador. 350 MB + 350 MB = <strong>700 MB</strong>! O cgroup do Linux entra em desespero e dispara um impiedoso <code>SIGKILL (OOM Killer)</code>. O container reinicia na hora e a requisição falha com erro 502/504.
          </div>
          <p>
            <strong>A Solução de Mestre: O Padrão Semáforo (`asyncio.Semaphore(1)`)</strong>
          </p>
          <p>
            Em vez de virar um caos de concorrência, colocamos um verdadeiro <em>Bouncer (Segurança de Balada)</em> na porta do serviço de PDF:
          </p>
          <ol>
            <li>
              <strong>Fila Atômica Unificada:</strong> Usamos <code>async with sem:</code>. Apenas 1 renderização de PDF roda por vez. Qualquer clique extra entra numa fila ordenada e aguarda a sua vez sem criar processos concorrentes.
            </li>
            <li>
              <strong>Faxina Imediata com Coleta Forçada de Lixo:</strong> Assim que o PDF é gerado, o código executa <code>await page.close()</code>, <code>await context.close()</code> e imediatamente chama <code>import gc; gc.collect()</code> no bloco <code>finally</code>, forçando o Python e o Chromium a devolverem a memória física ao sistema operacional instantaneamente.
            </li>
            <li>
              <strong>Chromium em Dieta Espartana:</strong> Desabilitamos extensões inúteis, áudio, sincronização de fundo e telemetria através de flags cirúrgicas:
              <br />
              <code>--disable-extensions --mute-audio --no-zygote --disable-background-networking --disable-breakpad</code>.
            </li>
          </ol>
          <p>
            Resultado: o consumo de pico nunca ultrapassa ~300 MB. O elefante agora anda de skate com folga e segurança!
          </p>
        </div>
      )
    },
    {
      id: 'modulo_8',
      number: 8,
      tag: 'Resiliência & UX de Rede',
      title: '⏰ A Sonda de Despertar: Transformando o Cold Boot numa Experiência Mágica',
      body: (
        <div>
          <p>
            Você com certeza já viveu essa frustração na web: você clica num botão e a tela congela. Fica uma rodinha girando no vazio por 40 segundos. Você não sabe se o site travou, se sua internet caiu ou se o servidor explodiu. Você clica de novo... e recebe um erro 504 Gateway Timeout.
          </p>
          <p>
            Na arquitetura serverless moderna e em tiers gratuitos (como Render, Koyeb ou Fly.io), servidores sem acesso entram em <strong>hibernação profunda</strong> após 15 minutos de inatividade para poupar energia. Esse é o famoso <strong>Cold Boot</strong>: a máquina leva de 30 a 45 segundos para descompactar o container, inicializar o FastAPI e preparar o Playwright.
          </p>
          <div className="cv-lesson-callout">
            <strong>O Antipadrão da Espera Cega:</strong>
            <br />
            Muitas aplicações resolvem isso colocando um timeout longo (tipo 90 segundos) num único POST. Se houver qualquer oscilação de rede, o usuário fica olhando para o nada, clica repetidamente no desespero e o navegador corta a conexão.
          </div>
          <p>
            <strong>A Engenharia da Sonda Ativa (Wakeup Probe):</strong>
          </p>
          <p>
            No CV Maker 4.0, nós transformamos o Cold Boot em uma conversa transparente e em tempo real com o usuário:
          </p>
          <ul>
            <li>
              <strong>Pings Leves em Background:</strong> Antes de enviar o payload pesado de HTML, o frontend inicia uma sonda que faz requisições ultra-leves de 150ms no endpoint <code>/health</code> a cada 2 segundos.
            </li>
            <li>
              <strong>Feedback Visual Humano:</strong> A interface avisa exatamente o que está acontecendo:
              <br />
              <em>"Servidor acordando da hibernação do Render (14s decorridos, gerando o PDF assim que acordar)..."</em>
            </li>
            <li>
              <strong>Disparo Instantâneo:</strong> <strong>No milissegundo exato em que o servidor acorda e cospe <code>200 OK</code></strong>, a sonda conclui e dispara a geração do PDF de imediato!
            </li>
          </ul>
          <p>
            Você não precisa clicar de novo nem ficar adivinhando se o servidor acordou. A tecnologia trabalha para você, não o contrário.
          </p>
        </div>
      )
    },
    {
      id: 'modulo_9',
      number: 9,
      tag: 'Agent-Native & Automação',
      title: '🤖 A Rota Secreta dos Agentes: API Pública v4 (Smart Hybrid PDF, 0 Type3, Visual Linter & MCP)',
      body: (
        <div>
          <p>
            Imagine a seguinte cena: é 3 horas da manhã. O seu Agente de IA autônomo (seja ele no Claude Code, Cursor, Antigravity ou um script Python rodando no seu terminal) acabou de ler seu PDF antigo, aplicou um patch cirúrgico validado pelo Fact Gate, auditou o score ATS e compilou o Smart PDF final sem que você precise abrir o navegador.
          </p>
          <p>
            É aqui que brilha a filosofia <strong>100% Agent-Native v4</strong> do ecossistema HeissLab:
          </p>
          <div className="cv-lesson-callout">
            <strong>Endpoints Públicos v4 (Stateless, 0 Type3 &amp; Editáveis Lossless):</strong>
            <br />
            Disponibilizamos <code>POST /api/v1/cv/pdf</code> (5 presets globais + 10 clássicos com Smart Hybrid PDF em <code>/EmbeddedFiles</code>), <code>/pdf/inspect</code> (extrai YAML lossless ou importa PDFs Word/Canva), <code>/pdf/audit-visual</code> (PyMuPDF Visual Linter + PNGs), <code>/patch</code>, <code>/pdf/compare</code> (Contact Sheet 2×2) e <code>POST /api/v1/documents/pdf</code> para Briefs, RFCs e Propostas.
          </div>
          <p>
            <strong>Superpoder Oculto: Static TrueType (0 Type3) + Tagged PDF (PDF/UA-1)</strong>
          </p>
          <p>
            Sabe por que muitos currículos bonitos são rejeitados pelas plataformas de RH (como Gupy, Greenhouse e Workday)? Porque muitos geradores de PDF transformam fontes variáveis em dezenas de fontes <code>Type3</code> ou imagens achatadas. O robô leitor do RH tenta ler e encontra hieróglifos!
          </p>
          <p>
            No nosso motor v4, 31/31 fontes WOFF2 são instâncias estáticas puras (<strong>0 fontes Type3</strong>, arquivos ~55 KB), o Chromium compila com <code>tagged: true</code> em modo offline (<code>/__cv_print</code>) e o PyMuPDF devolve headers verificados (<code>X-CV-Visual-Score</code>, <code>X-CV-Type3-Fonts</code>, <code>X-CV-ATS-Score</code>, <code>X-CV-Smart-Embedded</code>).
          </p>
          <p>
            Exemplo One-Shot com uma única chamada no terminal (ou nativo via <code>@heisslab/cv-maker-mcp</code> — 12 tools):
          </p>
          <pre style={{ background: '#020617', padding: '0.65rem', borderRadius: '6px', color: '#38bdf8', fontSize: '0.78rem', overflowX: 'auto' }}>
{`curl -X POST "https://heisslab.com.br/api/v1/cv/pdf" \\
  -H "Content-Type: application/json" \\
  -d '{"yaml": "basics:\\n  name: Alexandre Silva\\n  label: Staff Architect", "layout": "jakes_tech", "theme": "slate_ink", "page_format": "a4", "embed_source": true}' \\
  --output meu_curriculo.pdf`}
          </pre>
        </div>
      )
    },
    {
      id: 'modulo_10',
      number: 10,
      tag: 'Geometria Euclidiana & CSS',
      title: '📐 O Mistério da Faixa Branca: Geometria Euclidiana e a Lei da Última Folha',
      body: (
        <div>
          <p>
            Para fechar a nossa jornada na academia com chave de ouro, vamos desvendar o mistério que quase enlouqueceu nossa equipe na semana passada: <em>o enigma da última página cortada no Dossiê Completo.</em>
          </p>
          <p>
            O usuário gerava um dossiê completo: Carta de Apresentação na Página 1, e o Currículo fluindo nas Páginas 2 e 3. Na primeira página, a textura de fundo da IA saía impecável. Mas na página 3, onde o currículo terminava no meio da folha... <strong>a textura era cortada abruptamente e dali até o fim da folha ficava um pedaço branco grotesco!</strong>
          </p>
          <div className="cv-lesson-callout">
            <strong>O Diagnóstico de Raio-X do Chromium:</strong>
            <br />
            Por padrão, em CSS de mídia impressa (<code>@media print</code>), containers com <code>height: auto</code> só esticam até a coordenada Y do último elemento filho. Se o seu texto parou em 140mm de altura, o navegador simplesmente para de pintar a textura ali! Ele não assume que a folha física A4 continua até os 297mm.
          </div>
          <p>
            <strong>A Solução Euclidiana:</strong>
          </p>
          <p>
            Resolvemos isso combinando três regras de geometria pura no <code>cv-print.css</code>:
          </p>
          <ol>
            <li>
              <strong>Ancoragem de Página Física:</strong> Definimos <code>@page &#123; size: A4 portrait; margin: 0; &#125;</code> para remover qualquer margem padrão do driver da impressora.
            </li>
            <li>
              <strong>Pseudo-elemento de Fundo Contínuo:</strong> Injetamos camadas fixas em cada folha (<code>page-break-after: always</code>) com altura mínima garantida de <code>297mm</code> (ou <code>100vh</code> de impressão), assegurando que o papel inteiro seja preenchido pela textura de alta resolução.
            </li>
            <li>
              <strong>Prevenção de Quebras Órfãs:</strong> Aplicamos <code>break-inside: avoid</code> nas caixas de experiência para que nenhum cargo seja fatiado ao meio entre duas folhas.
            </li>
          </ol>
          <p>
            Agora você tem a certeza matemática de que o seu documento sairá com acabamento editorial de gráfica profissional — da primeira à última linha da folha A4.
          </p>
          <div className="cv-lesson-callout" style={{ borderColor: '#10b981', background: 'rgba(16, 185, 129, 0.08)' }}>
            <strong>🏆 Parabéns, Engenheiro(a)!</strong> Você concluiu todos os 10 módulos da Academia de Arquitetura & Engenharia de Documentos. Agora você conhece os bastidores mais profundos de renderização vetorial, concorrência, cold boots e geometria gráfica. Clique no botão acima para resgatar o seu <strong>Certificado de Conclusão Oficial</strong>!
          </div>
        </div>
      )
    }
  ]

  const totalLessons = lessons.length
  const completedCount = lessons.filter(l => Boolean(completed[l.id])).length
  const progressPercent = Math.round((completedCount / totalLessons) * 100)
  const isAllCompleted = completedCount === totalLessons

  return (
    <div className="cv-academy-container">
      {/* Header com Progresso & Desbloqueio do Certificado */}
      <div className="cv-academy-header-card">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
              <span style={{ fontSize: '1.5rem' }}>🎓</span>
              <h2 style={{ margin: 0, fontSize: '1.4rem', fontWeight: 900, color: '#f8fafc' }}>
                Academia de Arquitetura & Engenharia de Documentos
              </h2>
            </div>
            <p style={{ margin: '0.35rem 0 0 0', fontSize: '0.88rem', color: '#94a3b8' }}>
              Aprenda como construímos este motor de alta precisão em formato de conversa de bar descontraída, com bom humor e rigor de engenharia.
            </p>
          </div>

          {isAllCompleted ? (
            <button
              type="button"
              className="cv-academy-claim-cert-btn"
              onClick={onOpenCertificate}
            >
              🎉 Emitir Meu Certificado (100%)
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenCertificate}
              style={{
                background: 'rgba(51, 65, 85, 0.5)',
                color: '#cbd5e1',
                border: '1px solid #475569',
                padding: '0.55rem 1.15rem',
                borderRadius: '8px',
                fontSize: '0.84rem',
                fontWeight: 600,
                cursor: 'pointer'
              }}
            >
              📜 Ver Certificado ({progressPercent}%)
            </button>
          )}
        </div>

        {/* Barra de Progresso */}
        <div className="cv-academy-progress-row">
          <div style={{ fontSize: '0.84rem', color: '#cbd5e1', fontWeight: 600 }}>
            Progresso da Trilha: <strong style={{ color: '#38bdf8' }}>{completedCount} de {totalLessons} módulos</strong> ({progressPercent}%)
          </div>
          <div className="cv-academy-progress-bar-bg">
            <div
              className="cv-academy-progress-bar-fill"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>
      </div>

      {/* Lista de Aulas */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
        {lessons.map(lesson => {
          const isDone = Boolean(completed[lesson.id])

          return (
            <div
              key={lesson.id}
              className={`cv-lesson-card ${isDone ? 'completed' : ''}`}
            >
              <div className="cv-lesson-top">
                <div>
                  <div className="cv-lesson-meta">
                    <span className="cv-lesson-tag">{lesson.tag}</span>
                    <span style={{ fontSize: '0.78rem', color: '#64748b', fontWeight: 700 }}>
                      MÓDULO 0{lesson.number}
                    </span>
                  </div>
                  <h3 className="cv-lesson-title">{lesson.title}</h3>
                </div>

                <label className="cv-lesson-checkbox-label">
                  <input
                    type="checkbox"
                    checked={isDone}
                    onChange={() => toggleLesson(lesson.id)}
                  />
                  <span>{isDone ? '✅ Concluído' : 'Marcar como Lido'}</span>
                </label>
              </div>

              <div className="cv-lesson-body">
                {lesson.body}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
