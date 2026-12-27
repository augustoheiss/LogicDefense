export interface DiaryEntry {
  slug: string
  edition: string
  date: string
  title: string
  subtitle: string
  axes: string[]
  disclosure: string
  readingMinutes: number
  body: string
}

export const DIARY_ENTRIES: DiaryEntry[] = [
  {
    slug: 'sekundo-arquitetura-agent-native-a2a',
    edition: '#005',
    date: '2026-12-26',
    title: 'Sekundo Sovereign v3: a nova arquitetura Agent-Native, protocolo A2A v1.0 e Google Drive Privado',
    subtitle:
      'Como reconstruímos o Sekundo como um sistema operacional Local-First pronto para conversar com o seu próprio Agente de IA — com 23 ferramentas MCP determinísticas, identidade criptográfica did:key, aprovação humana (HITL) e compartilhamento privado direto no Google Drive.',
    axes: ['Arquitetura Agent-Native', 'Protocolo A2A & MCP', 'Local-First & Privacidade'],
    disclosure:
      'Arquitetura, requisitos reais de campo e revisão final por Augusto Heiss. Diagramas Clean-Room, implementação assistida e roteiros dos tutoriais produzidos em parceria com IA.',
    readingMinutes: 12,
    body: `> "A máquina entrega volume. O limite devolve o tempo." — Diário de bordo #003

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
Cada base de trabalho do Sekundo (seja uma escala de equipe, um inventário, um conjunto de mapas ou um controle pessoal) vive isolada localmente com a etiqueta **\`Local · Só PC\`**. Nada é compartilhado automaticamente com a nuvem ou com outras pessoas pelo simples fato de existir no seu navegador.

Quando você decide colaborar em uma base específica, ela ganha um vínculo explícito com o **Google Drive Privado** — mantendo suas planilhas pessoais fisicamente separadas das bases da equipe.

![Cockpit Sovereign v3 — Visão unificada das engines e isolamento claro entre bases locais e compartilhadas](/images/sekundo-a2a/captura-home-sovereign.png)

### 2. Camada de Motores Determinísticos (Zero Alucinação)
O núcleo \`@sekundo/core\` reúne motores especializados que funcionam tanto na interface visual quanto via linha de comando ou agente:

- **Hub de Escalas & Programação:** algoritmo de rotação justa com trava de conflitos (mesma pessoa não é escalada em duas funções simultâneas), histórico de recência e previsão de próximos ciclos.
- **Territórios, Checklists & Mapa CAD 2D:** motor geoespacial completo com polígonos desenháveis, numeração automática de quadras, controle de lotes, filtro de recência e auditoria **Preflight GIS** antes de exportar.
- **Estúdio Documental SDOC (YAML → PDF A4):** compilador de documentos vetoriais em milímetros exatos (\`pdf-lib\`), 100% offline no navegador, capaz de imprimir quadros de escalas, fichas de campo e relatórios limpos sem depender de servidores externos.
- **Central Omni-CSV & Multi-Formato:** ponte de entrada e saída para \`.CSV\`, \`.XLSX\` (18 colunas), \`.KML\`, \`.GeoJSON\`, \`.ZIP GIS\`, \`.ICS\` e Backup Universal Omni-CSV.

![Estúdio Documental SDOC — Templates YAML compilados em PDF vetorial A4 direto no navegador](/images/sekundo-a2a/captura-estudio-pdf.png)

### 3. Camada Agent-Native: A2A v1.0, Passaporte \`did:key\` e MCP (25 Tools)
Para que qualquer agente moderno opere o Sekundo com precisão cirúrgica — sem depender de cliques na tela — implementamos três padrões abertos em conjunto:

- **Descoberta A2A v1.0 (\`Agent Card\`):** o Sekundo publica seu cartão oficial em [\`/.well-known/agent-card.json\`](https://sekundo.heisslab.com.br/.well-known/agent-card.json), declarando habilidades, entradas, saídas e políticas de aprovação para que outros agentes (OpenRide, orquestradores corporativos ou agentes pessoais) saibam exatamente o que ele faz.
- **Identidade Criptográfica Soberana (\`did:key\` Ed25519):** no **Agent Hub** (\`/agent-hub\`), cada usuário gera seu próprio Passaporte Criptográfico local em Ed25519. Não há cadastro em servidor central nem senha vazável — a assinatura digital prova quem autorizou uma tarefa.
- **Servidor \`@heisslab/sekundo-mcp\` (25 Tools Determinísticas):** conectável em 1 minuto no Claude Desktop, Cursor, Antigravity ou qualquer cliente MCP padrão. Em vez de o LLM "chutar" uma escala, ele chama a tool determinística \`propose_fair_schedule\`, recebe a matriz matematicamente balanceada, gera o Smart Hybrid PDF (6 templates editoriais) e apresenta o rascunho pronto para a sua aprovação.

![Agent Hub do Sekundo v3 — Passaporte Criptográfico did:key (Ed25519), A2A v1.0 e ponte MCP](/images/sekundo-a2a/captura-agent-hub-a2a.png)

Assista ao passo a passo completo em vídeo mostrando como conectar o seu próprio Agente de IA ao Sekundo v3 com segurança HITL:

[Vídeo: Sekundo v3 — Como Conectar Seu Próprio Agente de IA (MCP 23 Tools, A2A v1.0 e did:key)](https://youtu.be/qH_DgKcE_JI)

## III. Pasta Sandbox \`Sekundo/\` no Google Drive: 5 Compartimentos Isolados, Zero-Link & Diagnóstico Inteligente

Durante os testes reais de uso coletivo, ficou clara uma verdade simples de UX: soluções criptográficas complexas de troca de chaves funcionam bem para engenheiros, mas afastam pessoas comuns que só precisam abrir a escala ou atualizar um território sem dor de cabeça.

Por isso, evoluímos o compartilhamento para a **Pasta Sandbox \`Sekundo/\` no Google Drive Privado por e-mail**, desenhada sobre cinco garantias de segurança:

1. **Confinamento Estrito à Pasta \`Sekundo/\` (Zero Varredura do Drive Pessoal):** o Sekundo lê exclusivamente a pasta configurada e os compartimentos autorizados — com trava em runtime (\`Zero-Scan Guard\`) que impede qualquer varredura aberta nos arquivos privados do usuário.
2. **Hierarquia de 5 Compartimentos + Auditoria Anti-Herança:** em 1 clique, o Host cria a raiz privada \`Sekundo/\` (nunca compartilhada) e 5 subpastas isoladas (\`00_Privado_Host\`, \`01_Admins_Governanca\`, \`02_Financeiro_Unidade\`, \`03_Equipe_Operacoes\` e \`04_Consulta_Publica\`). O app audita permissões automaticamente e dispara alerta crítico caso detecte compartilhamento acidental na raiz ou link público (\`anyone\`/\`domain\`).
3. **Zero Copiar/Colar Link + Quarentena Anti-Phishing:** o Host compartilha apenas a subpasta certa por e-mail (\`Leitor\` ou \`Editor\`). Quando o convidado entra com o mesmo e-mail Google (com sessão persistente cifrada via AES-256-GCM no dispositivo), confirma o Anfitrião 1 única vez (salvo como digest anônimo, zero e-mail em texto claro no \`localStorage\`) e o papel é imposto pelo servidor do Google Drive.
4. **Auto-Detecção das 10 Engines & Diagnóstico de Erros:** qualquer planilha jogada dentro de um compartimento é classificada automaticamente; se houver título mesclado na Linha 1, data inválida ou colunas desconhecidas, o app mostra exatamente aba, linha, motivo e botões de reparo (**Auto-ajustar Cabeçalhos** e **Escolher Engine Manualmente**).
5. **Sincronia Bidirecional com Merge Seguro em 3 Vias:** você pode editar na planilha do Google Sheets ou direto nas Engines do Sekundo (usando o botão **\`Sincronizar\`** no topo), mesclando alterações concorrentes sem sobrescrever o trabalho de outro administrador.

![Fluxo de governança e segurança do Sekundo v3 — Compartimentos isolados, papéis definidos pelo Host, Merge 3-Vias e aprovação HITL](/images/sekundo-a2a/fluxo-drive-hitl-seguranca.png)

Veja no vídeo atualizado abaixo o tutorial passo a passo da Pasta Sandbox \`Sekundo/\` (**novidade:** no site oficial \`sekundo.heisslab.com.br\`, o Login Google e o Google Picker já vêm prontos em produção — você não precisa configurar Google Cloud e pode pular direto para a criação dos 5 compartimentos):

[Vídeo: Sekundo v3.3 — Pasta Sandbox no Google Drive: 5 Compartimentos Isolados, Zero-Link e Diagnóstico](https://youtu.be/67gnzpLOmzM)

## IV. Zero Aprisionamento: Importação e Exportação Multi-Formato

Um sistema só é realmente soberano quando você consegue **trazer seus dados antigos em minutos** e **levar tudo embora quando quiser** em formatos abertos.

Na Central Omni-CSV & GIS (\`/csv-import\`), o Sekundo detecta automaticamente colunas, cabeçalhos e formatos vindos do Excel, Google Planilhas, Google Earth, MyMaps ou sistemas legados — e permite exportar em 1 clique para:

- **Excel \`.XLSX\`** estruturado (18 colunas prontas para auditoria ou impressão).
- **Pacote \`.ZIP GIS\`, \`.KML\` numerado e \`.GeoJSON\`** com verificação automática de geometria (Preflight GIS) e proteção LGPD.
- **Backup Universal \`Omni-CSV\`** para arquivamento portátil e restauração instantânea em outro computador.
- **Calendário \`.ICS\`** e **Quadro PDF A4 vetorial** gerado offline no Estúdio SDOC.

Assista ao tutorial prático de migração, importação e exportação multi-formato:

[Vídeo: Sekundo v3 — Importar e Exportar Planilhas de Outros Apps (CSV, XLSX, KML, GeoJSON, PDF)](https://youtu.be/DXz5Uq4u1bE)

## V. Central de Guias Interativos dentro do próprio App (\`/guia\`)

Documentação espalhada em PDFs soltos envelhece rápido. Por isso, embutimos os três roteiros completos diretamente dentro do Sekundo na nova **Central de Guias Interativos** ([sekundo.heisslab.com.br/guia](https://sekundo.heisslab.com.br/guia)):

- **Checklists persistentes** para acompanhar cada etapa da configuração sem perder o ponto onde parou.
- **Botões de 1 clique para copiar** URLs de API, escopo \`drive.file\` e o bloco \`mcp_config.json\` pronto para o seu agente.
- **Todos os vídeos tutoriais embutidos** ao lado do passo a passo escrito.

## VI. Por que tudo isso importa no fim do dia

Tecnologia boa não é a que exige mais horas da sua atenção — é a que devolve horas de vida para o que realmente importa, sem pedir sua privacidade em troca.

Quando juntamos **motores determinísticos locais**, **protocolos abertos para agentes (MCP + A2A v1.0)**, **colaboração simples no Google Drive privado** e **aprovação humana obrigatória (HITL)**, tiramos o trabalho braçal repetitivo das costas das pessoas e colocamos a inteligência artificial no lugar exato onde ela deve ficar: **uma ferramenta poderosa, auditável e sob comando humano**.

---

### Links rápidos para começar hoje
- **Abrir o Sekundo v3 (gratuito, no navegador):** [sekundo.heisslab.com.br](https://sekundo.heisslab.com.br)
- **Central de Guias Passo a Passo (com vídeos e checklists):** [sekundo.heisslab.com.br/guia](https://sekundo.heisslab.com.br/guia)
- **Agent Hub (\`did:key\` & MCP 25 Tools):** [sekundo.heisslab.com.br/agent-hub](https://sekundo.heisslab.com.br/agent-hub)
- **Cartão A2A v1.0 oficial:** [\`/.well-known/agent-card.json\`](https://sekundo.heisslab.com.br/.well-known/agent-card.json)
`,
  },
  {
    slug: 'eu-sou-um-viciado',
    edition: '#004',
    date: '2026-12-08',
    title: 'Eu sou um viciado — e o seu polegar provavelmente também está no piloto automático',
    subtitle:
      'Um ensaio sincero (e um pouco cômico) sobre brainrot, Wanting vs. Liking, cassinos de bolso e como recuperar o freio do próprio cérebro.',
    axes: ['Atenção & Brainrot', 'Neurociência', 'IA & Limites'],
    disclosure:
      'Tese e vivência humanas (Augusto Heiss). Pesquisa bibliográfica de neurociência e revisão editorial assistidas por IA.',
    readingMinutes: 10,
    body: `> "Quando eu morrer, não quero que 'Friends' seja a primeira coisa mencionada. Quero que [ajudar as pessoas] seja a primeira coisa mencionada." — Matthew Perry, em divulgação de *Amigos, Amores e Aquela Coisa Terrível* (2022)

> "Enquanto a Inglaterra se esforça para curar a podridão da batata, ninguém se esforçará para curar a podridão cerebral (*brain-rot*), que prevalece de forma muito mais ampla e fatal?" — Henry David Thoreau, *Walden* (1854 — sim, 170 anos antes do TikTok existir)

## I. A confissão de alguém que faz parte da massa

Matthew Perry escreveu um best-seller mundial chamado *Amigos, Amores e Aquela Coisa Terrível*. Ele era famoso, milionário, tinha o rosto estampado nas salas de estar do planeta inteiro — e, ainda assim, passou décadas lutando contra um inimigo que não respeita fama, inteligência nem conta bancária.

Eu não sou famoso. Não tenho série reprisando na TV nem tapete vermelho. Eu faço parte da massa — exatamente como você, que provavelmente está lendo este texto com mais sete abas abertas e um celular vibrando ao lado do teclado implorando por atenção.

E é justamente como alguém comum, falando de igual para igual, que eu preciso começar pela frase mais difícil — e também a mais libertadora — de todas:

**Eu sou um viciado.**

Não estou dizendo isso para fazer drama nem para pedir aplauso. Estou dizendo porque, assim como milhões de pessoas da minha geração — e praticamente uma geração inteira de crianças hoje com um smartphone colado na mão desde cedo, muitas vezes sem limite algum —, eu tive contato muito precoce e sem freio com o mundo virtual.

No meu caso, começou com jogos eletrônicos online. Horas e horas seguidas na frente da tela. Daquelas maratonas em que o mundo físico vira um detalhe irrelevante. Depois vieram as redes sociais, os feeds infinitos e tudo o que a internet entrega sem pedir licença.

E antes que você pense *"ah, mas comigo é diferente, eu paro quando eu quiser"*, deixe-me fazer duas perguntas bem honestas — daquelas que doem só um pouquinho porque acertam no alvo:

1. **Quando você começa um jogo novo ou abre uma rede social hoje, você sabe dizer com sinceridade por que fez isso?** É porque você realmente *gosta* e está se divertindo — ou é porque está cansado, entediado, estressado, com raiva ou fugindo de alguma coisa, e o seu cérebro simplesmente entrou no piloto automático?
2. **Você já se pegou digitando algo na barra de pesquisa que você nem queria ver**, fechando a aba segundos depois e pensando *"mas por que diabos eu abri isso de novo?"*

Se você sorriu amarelo (ou engoliu seco) nessas duas perguntas, bem-vindo ao clube. Você não está ficando louco, nem é simplesmente "fraco". Você acabou de conhecer um mecanismo real da neurociência chamado **Wanting**.

E agora vale a pena abrir o capô do cérebro para ver o que está acontecendo lá dentro.

## II. O grande mal-entendido: dopamina não é prazer (e os ratos provaram isso)

Durante anos, a internet vendeu uma história simplista: *"dopamina é a molécula do prazer"*. Se fosse verdade, bastaria olhar para a sua cara depois de duas horas rolando Reels ou Shorts às 23h40 de uma terça-feira. Convenhamos: ninguém sai daquilo radiante, pleno e com cara de quem acabou de voltar de férias na praia. A gente sai com o olho seco, a coluna em formato de camarão e um vazio esquisito na cabeça.

Então por que diabos a gente volta lá no dia seguinte?

Dois neurocientistas chamados **Terry Robinson e Kent Berridge** resolveram esse mistério — e a descoberta deles explica metade da nossa vida moderna. Eles provaram que o cérebro não tem *um* sistema de recompensa, mas **dois sistemas completamente separados**:

- ***Liking* (Gostar)**: é o prazer real de saborear algo bom. Um café quente num dia frio, uma risada sincera com amigos, uma música que arrepia, um doce gostoso. Esse sistema é movido por pequenas regiões de opioides e endocanabinoides naturais do cérebro — e **quase não depende de dopamina**.
- ***Wanting* (Querer / Saliência de Incentivo)**: é o puxão magnético, a coceira mental, a urgência quase física de ir atrás de algo. Esse sim é o território da **dopamina**.

### A prova dos ratos lambendo os beiços

Kent Berridge percebeu uma coisa genial: ratos (assim como bebês humanos) não sabem mentir com o rosto. Quando você dá água com açúcar para um rato, ele relaxa e lambe os beiços ritmicamente — expressão universal de **gostar** (*Liking*). Quando você dá algo amargo, ele abre a boca e sacode as patas de nojo.

Aí os pesquisadores fizeram o teste radical: retiraram quase toda a dopamina do cérebro desses ratos. Todo mundo apostava que os ratos iam parar de gostar de açúcar.

O resultado derrubou a teoria antiga: quando os cientistas colocavam uma gotinha de açúcar na boca dos ratos sem dopamina, **eles continuavam lambendo os beiços com exatamente o mesmo prazer de antes!** O *Liking* estava intacto.

O único detalhe? Se o pote de açúcar estivesse a dois passos de distância, o rato simplesmente não se mexia para ir buscar. O *Wanting* tinha sido zerado.

Agora inverta a equação — e olhe para a tela do seu celular: no vício (seja em jogos, redes sociais ou qualquer compulsão digital), **o *Liking* despenca, mas o *Wanting* fica hiper-sensibilizado**.

É o divórcio mais caro da neurobiologia:

- A sua parte consciente olha para o feed e diz: *"Eu nem gosto disso, isso está me drenando."* (*Liking* no chão.)
- O seu circuito dopaminérgico sensibilizado olha para o ícone colorido e grita: *"CLICA AGORA! SÓ UMA OLHADINHA!"* (*Wanting* no volume máximo.)

Você não volta porque ama. Você volta porque foi treinado para **querer sem gostar**.

## III. Os macacos do suco, os pombos de Skinner e o cassino no seu bolso

Se a história dos ratos já deixa o pessoal do Vale do Silício desconfortável, espere até conhecer os macacos de **Wolfram Schultz** (publicados na revista *Science* em 1997).

Schultz colocou sensores para ouvir neurônios de dopamina enquanto macacos recebiam gotas de suco de fruta:

1. **No começo**, o suco chegava de surpresa → **pico de dopamina** (*"Opa, coisa boa inesperada!"*).
2. **Depois**, os cientistas passaram a acender uma luzinha alguns segundos antes do suco chegar. Assim que o macaco aprendeu a regra, aconteceu a mágica assustadora: a dopamina **parou de disparar no suco** e **mudou de endereço para a luzinha**. Quando o suco chegava na boca, os neurônios ficavam entediados. A graça tinha virado a *antecipação*.
3. **E o golpe final**: quando a luzinha acendia e o suco **não** vinha, a dopamina **despencava abaixo do nível normal**. Uma micro-frustração química.

Isso se chama **Erro de Previsão de Recompensa**. A dopamina não celebra o que você *tem*; ela dispara na promessa incerta do que *talvez* venha no próximo segundo.

Agora junte isso com o psicólogo **B. F. Skinner** (décadas antes de existir internet): se você ensinar um pombo que cada bicada num botão libera um grão de milho, ele bica quando está com fome e vai viver a vida dele. Mas se você programar o botão para liberar milho **aleatoriamente** — às vezes na 1ª bicada, às vezes na 7ª, às vezes nada, às vezes dois grãos —, o pombo entra em transe e **bica o botão freneticamente até quase cair de cansaço**.

Em psicologia, isso se chama **Reforço Intermitente de Razão Variável**. Na língua do povo, chama-se **caça-níqueis**.

E não sou eu inventando teoria da conspiração, não. Veja o que disseram os próprios engenheiros que inventaram os gestos que usamos cem vezes por dia:

- **Aza Raskin**, que inventou a **rolagem infinita** (*infinite scroll*) em 2006, veio a público pedir desculpas e admitiu que aquele foi *"um dos primeiros produtos desenhados não apenas para ajudar o usuário, mas para mantê-lo deliberadamente online pelo maior tempo possível"*.
- **Loren Brichter**, que inventou em 2009 o gesto de **puxar a tela para baixo para atualizar** (*pull-to-refresh*), ouviu de um entrevistador que o movimento era idêntico a puxar a alavanca de uma máquina caça-níqueis em Las Vegas. A resposta dele? ***"Eu concordo 100%."***

Pense na ironia: a gente olha para quem passa horas num cassino puxando alavanca e acha um absurdo — enquanto puxa o polegar para baixo na fila da padaria, no elevador, no banheiro e no semáforo, torcendo para o próximo vídeo de 15 segundos dar um prêmio melhor que o anterior.

Quando o vídeo é sem graça (a luz acendeu e não veio o suco), a dopamina cai um pouquinho. O desconforto bate. E o cérebro sussurra: *"Rola só mais um para compensar..."*

## IV. Do volante ao piloto automático (e o tal do *Brainrot*)

No começo, você estava no volante.

Os neurocientistas **Barry Everitt e Trevor Robbins** mapearam o caminho físico pelo qual um passatempo inocente vira um reflexo automático. No cérebro, existe uma migração:

- **Fase 1 (Ação com objetivo)**: controlada pelo **estriado ventral** e pelo **córtex pré-frontal** (a parte adulta do cérebro que planeja, pondera e puxa o freio). Aqui você escolhe: *"Vou jogar 30 minutos porque hoje quero me divertir."*
- **Fase 2 (Hábito automático)**: com centenas ou milhares de repetições — principalmente quando isso começa cedo, na infância ou adolescência, enquanto o córtex pré-frontal ainda está em construção —, o controle migra para o **estriado dorsal (putâmen)**. Ali não mora a escolha; mora o circuito rígido **Estímulo → Resposta**.

O psicólogo alemão **Matthias Brand** descreveu essa virada no famoso **modelo I-PACE**:

- No começo, o motor é a **gratificação** (*"eu faço isso porque é bom"*).
- Com o tempo, o motor vira **compensação** (*"eu faço isso porque estou cansado, com tédio, frustrado, ansioso ou triste, e preciso calar esse incômodo por 5 minutos"*).

É exatamente por isso que, quando o cérebro está esgotado, você nem percebe a decisão acontecer. Você pega o celular para ver as horas — e, 25 minutos depois, acorda assistindo a um vídeo de um sujeito restaurando uma panela enferrujada na Mongólia, sem fazer a menor ideia de que horas são.

### Mas afinal, o *Brainrot* existe de verdade?

Em dezembro de 2024, a Universidade de Oxford elegeu **"brain rot"** (literalmente *podridão cerebral*) como a Palavra do Ano. A piada boa da história é que a gente acha que a expressão nasceu no TikTok, mas ela foi cunhada em **1854** por **Henry David Thoreau**, em *Walden*, criticando a tendência humana de rebaixar o pensamento para conteúdos cada vez mais rasos e mastigados.

A ciência de 2024 e 2025 resolveu testar se esse "apodrecimento" era só reclamação de gente nostálgica ou se dava para medir no laboratório. O resultado das meta-análises e estudos de eletroencefalograma (EEG) sobre consumo pesado de vídeos curtos foi bem claro:

- Seu cérebro não está literalmente apodrecendo (ele é plástico e capaz de se recuperar — já chegaremos nessa ótima notícia).
- Mas o consumo compulsivo de feeds rápidos mostra impacto negativo mensurável justamente nas duas ferramentas mais caras da sua mente: **controle inibitório** (o freio) e **atenção sustentada** (a capacidade de ler um livro, estudar ou terminar uma conversa sem olhar para a tela).

## V. Trabalhar no computador ≠ fritar o cérebro no feed (e o perigo dos 2 segundos)

Aqui existe uma confusão que atrapalha muita gente — inclusive quem, como eu, trabalha com tecnologia e passa o dia inteiro na frente de uma tela:

**Usar o computador por 8 horas para trabalhar, programar, criar ou estudar não é a mesma coisa que ficar 1 ou 2 horas rolando o feed de uma rede social.**

As próprias pesquisas recentes confirmam isso: o prejuízo cognitivo correlaciona-se muito menos com "total de horas na frente de um monitor" e muito mais com **o padrão compulsivo de estímulo fragmentado e recompensa aleatória**.

Quando você escreve um texto, resolve um problema de trabalho, estuda ou cria um projeto no computador, seu córtex pré-frontal está **acordado, construindo e no comando**.

Quando você mergulha no feed infinito de uma rede social, o cérebro entra no estado **"passivo/ativo"** mais perigoso que existe:

- **Passivo no freio**: o senso crítico, o planejamento e o autocontrole ficam anestesiados e cansados de tanto estímulo rápido;
- **Ativo (hiperativo!) no impulso**: o sistema de busca (*Wanting*) está acelerado, faminto por um estímulo ainda mais forte.

E é exatamente nessa hora que o feed vira **combustível para recaídas muito mais graves**. Na neurociência, isso tem nome: *cross-cueing* (gatilho cruzado). Você entrou para ver uma notícia ou dar uma risada. O algoritmo joga uma imagem provocativa, uma briga, uma propaganda de aposta ou um gatilho emocional no meio do caminho. Com o seu freio pré-frontal já no chão, coisas muito mais destrutivas — pornografia, apostas online, compras impulsivas, pesquisas que machucam a sua saúde mental e o seu corpo — estão a **menos de 2 segundos ou um clique de distância**.

É assim que um "só vou dar uma olhadinha de 5 minutos" vira uma bola de neve que derruba o seu sono, o seu humor e a sua paz.

## VI. O mito do "é só escolher parar" (e a lição de Matthew Perry)

Em 2013, Matthew Perry participou de um debate famoso na BBC contra um comentarista que insistia que o vício era "fantasia" — que bastava ter força de vontade e *escolher* parar.

Perry respondeu com a autoridade de quem conhecia o abismo por dentro: disse que o vício funciona como uma alergia do corpo combinada com uma obsessão da mente — quando o gatilho dispara, você não consegue simplesmente "escolher" como quem decide entre sorvete de creme ou chocolate. E ainda recomendou ao debatedor que lesse outros livros além dos próprios.

A ciência concorda com Perry. E há uma razão prática muito importante para a gente parar de tratar vício digital e comportamental como "bobeira":

**Enquanto você acha que é "só bobeira" ou "falta de vergonha na cara", você tenta resolver um problema de arquitetura cerebral e ambiental na base do grito consigo mesmo.** Quando falha (e o estriado dorsal cansado quase sempre vence o grito), você se afunda em culpa e vergonha — e adivinha qual é o anestésico que o seu cérebro viciado conhece para fugir da vergonha? **Voltar para a tela.** É o ciclo perfeito da armadilha.

Assim como um alcoólatra em recuperação reconhece *"eu sou um alcoólatra — a diferença é que hoje eu me trato"*, admitir o problema não é assinar um atestado de derrota. É **acender a luz da sala** para finalmente enxergar onde está a saída.

E a história de Matthew Perry também nos deixa um segundo lembrete, sóbrio e indispensável: **recuperação não se faz brincando com limites nem isolado do mundo.** Exige humildade, acompanhamento sério quando necessário e respeito absoluto pela própria fragilidade.

## VII. Guia prático para não deixar o seu cérebro morrer (sem papo furado de "detox mágico")

Antes de qualquer dica, um aviso honesto: esqueça o papo de coach de internet sobre *"fazer detox de dopamina por 24 horas para zerar seus neurônios"*. Você não "esvazia" dopamina — sem ela você não conseguiria nem levantar da cadeira para escovar os dentes.

O que realmente funciona, segundo a neurociência e a psicologia comportamental (como a Terapia de Aceitação e Compromisso — ACT — e os protocolos de prevenção de recaída), é **neuroplasticidade + engenharia de ambiente**. Seu cérebro aprendeu a trilha do piloto automático; ele também consegue fortalecer novas trilhas quando você para de alimentar o algoritmo todo santo dia.

Aqui vão cinco atitudes reais que qualquer pessoa pode começar hoje:

### 1. Pare de lutar na mão limpa contra engenheiros bilionários (crie atrito)

Se o veneno está a 1 clique, um dia de cansaço vence você. Coloque barreiras físicas e técnicas antes da tentação chegar:

- **Tire aplicativos de feed do celular** (se precisar usar algo profissional, use no computador, com horário e objetivo definidos).
- **Use filtros de DNS** (como *Cloudflare for Families* ou *NextDNS*) no roteador, no computador e no celular para cortar a rota de 2 segundos para conteúdos destrutivos.
- **Tira-teima do YouTube**: se você usa YouTube para estudar, use extensões que escondem o feed inicial e os *Shorts* — transforme-o numa biblioteca, não num cassino.

### 2. Proteja o seu sono como se fosse o freio do seu carro (porque é)

O córtex pré-frontal — a peça que diz *"não"* ao impulso — é a primeira área do cérebro a desligar quando você dorme mal. Celular carregando **fora do quarto** e um despertador barato de cabeceira valem mais do que dez vídeos motivacionais sobre disciplina.

### 3. Explore usos dignos para a tecnologia que você já tem na mão

Não se trata de virar eremita numa caverna nem de jogar o computador pela janela. A tecnologia atual é extraordinária quando **você** está no comando:

- Troque o feed passivo por leitura longa, podcasts inteiros, audiolivros, cursos, escrita, programação, música, idiomas, projetos criativos ou inteligência artificial usada para aprender de verdade — não para desligar o cérebro.
- Pergunta de bolso: *"Estou usando esta ferramenta para construir algo ou esta ferramenta está me usando para vender a minha atenção?"*

### 4. Surfe a onda dos 10 minutos (*Urge Surfing*)

Quando vier aquele puxão automático do *Wanting* (vontade súbita de abrir o feed ou pesquisar besteira), o cérebro mente dizendo que o incômodo vai durar para sempre se você não clicar. **É mentira fisiológica.** Todo impulso funciona como uma onda: sobe, dói por alguns minutos e desce sozinho se não for alimentado.

- Nomeie com bom humor: *"Olha o meu estriado dorsal querendo clicar no piloto automático de novo."*
- **Levante da cadeira**, tome um copo de água, respire devagar e combine consigo mesmo: *"Não decido nada pelos próximos 10 minutos."* Na imensa maioria das vezes, a onda passa — e você continua livre.

### 5. Se escorregar, não transforme um tropeço em naufrágio (e peça ajuda)

Na psicologia, existe o *Efeito da Violação da Abstinência*: a pessoa tropeça uma vez, pensa *"já estraguei tudo mesmo, sou um caso perdido"* e afunda o resto da semana. Não caia nessa. Um deslize é **dado técnico, não sentença de morte**: pergunte *"eu estava cansado? sem dormir? sozinho? sem bloqueio?"*, ajuste a barreira e siga em frente hoje mesmo. E se perceber que a compulsão está te derrubando sozinho, **procure ajuda profissional** (psicólogo, médico) e pessoas reais de confiança. Usar uma muleta enquanto a perna cicatriza é sinal de inteligência, não de vergonha.

## VIII. Achando a raiz do problema

Eu escrevi tudo isso não de cima de um pedestal, mas do meio da estrada — de alguém que ainda vigia os próprios limites todos os dias.

Porque, se existe uma verdade que a ciência e a vida ensinam juntas, é esta:

**Todas as coisas prejudiciais graves começaram com algo simples que não foi cuidado.**

Quase ninguém acorda numa segunda-feira decidindo destruir a própria atenção, o próprio sono, a própria saúde ou os próprios valores. Tudo começa pequeno: uma tela sem limite, um cansaço anestesiado no feed, uma curiosidade a um clique de distância, um hábito repetido no escuro até virar reflexo do corpo.

E a única forma real de se recuperar de qualquer vício não é apenas cortar a folha do problema por dois dias na base da culpa — é **achar a raiz**: entender o que o seu cérebro está tentando fugir ou compensar, respeitar seus limites como ser humano (não como máquina nem como objeto de algoritmo), ajustar o ambiente e voltar a habitar a vida real.

Por isso eu comecei dizendo *"eu sou um viciado"*. Porque, olhando para a minha própria história com honestidade — e usando a ciência como lanterna —, hoje eu transformo o que me feriu em ferramenta para recuperar a minha saúde e, quem sabe, ajudar você a recuperar a sua também.

Feche as abas que não te servem. Respire fundo. Beba água. Olhe para o mundo fora do retângulo brilhante.

O seu cérebro merece continuar vivo.

---

### Referências para quem quiser ir além (como sugeriu Matthew Perry)

- **Robinson, T. E., & Berridge, K. C.** — Teoria da Sensibilização de Incentivo (*Liking* vs. *Wanting*).
- **Schultz, W., Dayan, P., & Montague, P. R.** (1997, *Science*) — Dopamina e Erro de Previsão de Recompensa.
- **Everitt, B. J., & Robbins, T. W.** — Sistemas neurais de reforço: da ação orientada a objetivo ao hábito compulsivo no estriado dorsal.
- **Brand, M., et al.** (2019) — Modelo I-PACE (*Interaction of Person–Affect–Cognition–Execution*) para comportamentos aditivos.
- **Organização Mundial da Saúde (OMS)** — Classificação CID-11 (*Gaming Disorder* e *Compulsive Sexual Behavior Disorder*).
- **Thoreau, H. D.** (1854) — *Walden* & **Oxford University Press** (2024) — *Word of the Year: "brain rot"*.
- **Perry, M.** (2022) — *Amigos, Amores e Aquela Coisa Terrível* (*Friends, Lovers, and the Big Terrible Thing*).
`,
  },
  {
    slug: 'automatizar-o-tempo-de-verdade',
    edition: '#003',
    date: '2026-11-28',
    title: 'Automatizar o tempo de verdade',
    subtitle: 'Dois bois no arado, escala de trabalho e os limites do que entregamos.',
    axes: ['Tempo & Trabalho', 'IA & Limites', 'Fé & Ética'],
    disclosure:
      'Tese e vivência humanas (Augusto Heiss). Revisão gramatical e checagem dos versículos assistidas por IA.',
    readingMinutes: 5,
    body: `## I. Os dois bois no arado

Estamos tentando ganhar tempo automatizando tudo, com a desculpa de que assim sobraria mais espaço para o que realmente importa. Mas será que estamos ganhando tempo mesmo? Ou o trabalho apenas acelerou tanto que passamos a viver correndo para dar conta do próprio ritmo?

É verdade que ninguém gosta de entregar currículo de porta em porta — é desgastante. Poder enviar tudo de forma digital, sem sair de casa, é muito melhor. Algumas automações realmente poupam horas preciosas. O ponto é que o volume de entrega cresce tanto que você escala o trabalho que antes fazia no braço. E, junto com a escala, vem a conta: agora você precisa de ainda mais tempo de qualidade para revisar o que a automação produziu, filtrar cada vaga, organizar cada resposta e se preparar para cada entrevista.

Claro que o resultado aumenta. Um homem sozinho na lavoura não produz tanto quanto outro que tem dois bois puxando o arado. Ele economizou esforço em cada metro de terra, mas também multiplicou a colheita — e uma colheita maior exige mais trabalho para cuidar.

Acontece a mesma coisa com as nossas automações. Ganhamos mais resultado, e isso tem valor. Só que passamos a gastar mais tempo cuidando do que a máquina entregou. Há um pouco de hipocrisia em dizer que agora temos mais tempo de qualidade quando, na prática, trabalhamos ainda mais sobre coisas com as quais nem precisávamos nos preocupar quando fazíamos tudo manualmente. A fartura gerada pela automação não nos descansou; ela nos ocupou ainda mais.

## II. O que a escala não entrega

Não precisamos voltar atrás no tempo e fazer tudo no braço. Não é esse o objetivo aqui. O ponto é reconhecer que precisamos de qualidades que nenhum ganho de escala e nenhuma riqueza conseguem entregar.

Está escrito: "Felizes os que têm consciência de sua necessidade espiritual, porque a eles pertence o Reino dos céus." (Mateus 5:3)

Algumas palavras que usamos no dia a dia — amor, sabedoria, inteligência, conhecimento — são, na raiz, palavras espirituais. Por isso, exigem uma fonte espiritual. Não estou falando de religião nem de organizações criadas por homens. Falo da família que Deus instituiu, do propósito dele para as famílias e da carta que ele deixou para a humanidade: a Bíblia.

Fomos criados à imagem dele. Por isso somos as únicas criaturas na Terra que carregam essas qualidades ao longo da própria jornada. As ferramentas que construímos — dos bois no arado às automações digitais — nos ajudam a produzir mais em quase todos os sentidos. Ainda assim, não temos o poder de transferir essas qualidades para o que saiu das nossas mãos. Por mais que a máquina produza, continuamos dependendo da nossa fonte espiritual — daquele a quem devemos a própria existência.

## III. Limite na entrega

Em qualquer trabalho sério, saber impor limites é parte de ser bem-sucedido. Quem não define onde parar acaba engolido pelo próprio projeto.

Na vida, funciona da mesma maneira. Precisamos colocar limites na entrega e no volume de resultados que perseguimos. Sem esse freio, viramos reféns de um ciclo infinito de mais trabalho e mais cobrança — uma vida inquieta, seca, em que se produz muito e não se vive nada.

A Bíblia usa uma comparação dura, quase desconfortável, para quem atravessa muitos anos e acumula resultados sem nunca desfrutar de fato das coisas boas da vida: diz que uma criança que nasce morta está em melhor situação do que essa pessoa (Eclesiastes 6:3). É forte ler isso. Mas obriga a parar. De que adianta multiplicar a colheita se não sobra paz nem presença para aproveitar a própria vida?

## IV. Tempo de verdade

Automatizar o tempo de verdade não é fazer a ferramenta correr mais rápido para enfiar ainda mais tarefas no mesmo dia. É aceitar que o ganho de eficiência só liberta quando vem acompanhado de um limite consciente.

A máquina entrega volume. O limite devolve o tempo. E é só nesse espaço protegido — fora da correria por mais resultado — que conseguimos cultivar o que realmente sustenta uma família e um ser humano inteiro.
`,
  },
  {
    slug: 'placa-de-igreja-nao-salva-ninguem',
    edition: '#002',
    date: '2026-11-16',
    title: 'Placa de igreja não salva ninguém',
    subtitle: 'Um contrato por tempo determinado.',
    axes: ['Fé & Ética', 'Nomes & Placas', 'IA & Limites'],
    disclosure:
      'Tese e vivência humanas (Augusto Heiss). Revisão gramatical e checagem dos versículos assistidas por IA.',
    readingMinutes: 6,
    body: `## I. O contrato

O que você acharia de um homem de uma empresa prestando serviço por um tempo dentro de uma fábrica que não é a dele, se ele começasse a criticar os funcionários dessa fábrica e a subestimar a capacidade deles?

Ele sempre divide as coisas. O que ele e os funcionários da empresa dele fizeram, de um lado. O que os funcionários da fábrica fizeram, do outro. E faz essa divisão usando o nome oficial de cada companhia.

O que eu penso desse homem? O contrato apenas o coloca lá dentro por um tempo — não o coloca acima de ninguém. O nome da empresa não é a capacidade de ninguém. O serviço de um e de outro pode até ser diferente. Medir as pessoas pelo nome oficial, como se o nome fosse o valor delas, é preconceito. Mesmo quando, em alguma coisa, parece que há razão.

Hoje gostam de chamar ferramenta e documento de "inteligentes". Alguém pode olhar para esse papel e dizer: "Olha que contrato inteligente." O contrato não é inteligente. Inteligência, consciência, sabedoria e conhecimento não se definem por um contrato. Quem pode receber essas qualidades é um ser humano. O papel só acompanha a inteligência de quem o usa.

## II. A placa

O que está no meu coração neste diário é a mesma coisa, com outro nome.

Placa de igreja não salva ninguém.

Quem faz distinção de grupo pelo nome, por mais que pareça ter razão, está agindo com preconceito. Eu acredito que nós, humanos, precisamos nos organizar de várias maneiras. Organizar não é o problema. O problema é achar que, por participar de uma religião, estamos automaticamente protegidos, e que alguém, por pertencer a outra religião, não está. Esse pensamento é de quem forma seita, põe regra de homem no lugar da Palavra de Deus e divide as pessoas.

Está escrito que é em vão adorar a Deus quando se ensinam regras de homens como doutrinas (Mateus 15:9). Nem todo o que diz "Senhor, Senhor" entra no Reino dos céus, mas apenas aquele que faz a vontade do Pai (Mateus 7:21).

## III. A família

Quem usou a religião pela primeira vez? Satanás, o Diabo, ao enganar Eva e mentir. Ele disse que eles não morreriam e que seriam como Deus (Gênesis 3:4, 5). Uma mentira no lugar do que Deus tinha dito. Eu chamo isso de religião. Não foi Deus quem fez isso.

Será que precisamos continuar dividindo as coisas pelo nome? Não estou falando de unir as religiões. Deus não quer salvar nenhuma religião. Ele deu o seu Filho unigênito, para que todo aquele que nele exercer fé não seja destruído, mas tenha vida eterna (João 3:16).

O que Deus formou foi uma família. Quem encontrava a verdade encontrava essa família. E foi primeiro em Antioquia que os discípulos, por direção divina, foram chamados de cristãos (Atos 11:26). O nome não nasceu como seita. O nome dizia de quem eles eram seguidores. O que pode dividir é o homem pegar esse nome e usar como placa.

Viver de acordo com os ensinamentos de Jesus é o que ajuda cada membro no seu próprio lugar dentro da família, e é o que protege. Não é o nome.

Jesus prometeu essa família a quem deixasse as coisas por causa dele e das boas novas. Não é um prêmio de quem tem a placa.

> "Eu lhes garanto: Ninguém deixou casa, irmãos, irmãs, mãe, pai, filhos ou campos, por minha causa e por causa das boas novas, que não receba cem vezes mais agora, neste tempo, casas, irmãos, irmãs, mães, filhos e campos, com perseguições, e, no futuro sistema de coisas, a vida eterna." (Marcos 10:29, 30)

## IV. Quem procura

Persistam em pedir, e lhes será dado. Persistam em buscar, e acharão. Persistam em bater, e lhes será aberto (Mateus 7:7).

Não devemos ser enganados procurando o que não tem valor. Mais nomenclaturas, mais CNPJs, mais religiões. Isso só causa mais divisão.

É como aquele homem de quem Isaías fala: ele corta a madeira para se aquecer e preparar a comida, e com a mesma madeira faz um deus e o adora, dizendo: "Salva-me, pois tu és o meu deus" (Isaías 44:14-17). É isso que nós fazemos com todos esses nomes, com a IA e com esses CNPJs. Nós trabalhamos com essas coisas, mas acabamos confiando nelas para nos salvar — causando divisões, preconceitos e pensamentos de homens.

O resultado de uma máquina também não é inteligente sozinho. Não tem consciência, sabedoria nem conhecimento próprios. É só um resultado, produzido com muito trabalho — neste caso, força bruta automatizada. Essas qualidades ganham significado na jornada. Depois que esse resultado já foi produzido, ele serve de testemunho para os outros e de benefício para quem o recebe com inteligência. O resultado pode ser bom. Na mão de quem não age com inteligência, ele não torna essa pessoa inteligente. Aí ele não beneficia. Fica o testemunho.

Quem continua medindo as pessoas pela placa e pelo nome, achando que o nome salva ou que deixa alguém sem proteção, esse é quem faz parte de uma seita. Seita é regra de homem. Pelos frutos se reconhece, não pela placa (Mateus 7:20).
`,
  },
  {
    slug: 'a-etiqueta-no-martelo',
    edition: '#001',
    date: '2026-11-15',
    title: 'A Etiqueta no Martelo: Será que ter controle é a solução?',
    subtitle:
      'Notas sobre IA, limites humanos e a única coisa que realmente está nas nossas mãos.',
    axes: ['IA & Limites', 'Fé & Ética', 'Atenção'],
    disclosure:
      'Tese e vivência humanas (Augusto Heiss). Revisão gramatical e checagem histórica assistidas por IA.',
    readingMinutes: 6,
    body: `Assisti a alguns filmes e vi comentários de CEOs e especialistas sobre a IA e o avanço que eles tratam como inevitável. Olhando de perto, esses CEOs são pessoas comuns. No fundo, a cobrança é a mesma da política: que um homem mortal resolva os nossos problemas. Eu não acho isso justo. Para chegar a essa autoridade, eles precisam demonstrar muitas qualidades na prática. Um cargo político é a administração de uma cidade ou de um país. Se não conseguimos administrar a própria família, nem viver em paz com ela, não seremos tampouco eficientes nesse trabalho.

Nesse último mês, tenho pensado bastante na expressão "à imagem de Deus", e em que Deus sempre existiu, antes do tempo. A eternidade não tem fim. Nós fomos criados à imagem daquele que existiu antes do tempo. E não: eu não acredito que o homem pode produzir algo como isso, dar "consciência, inteligência, conhecimento, sabedoria" a uma máquina. A máquina só imita essas qualidades e prevê o próximo resultado. Ainda assim, não podemos aplicar o significado dessas palavras à própria máquina. Tenho trabalhado com isso com grande interesse. E, neste diário de bordo, trago algo que gosto de carregar em meu coração.

## I. O limite do controle

Será que ter controle é a solução?

Nós já perdemos o controle para a máquina. Mas o controle era nosso? Está escrito que não cabe ao homem nem mesmo dirigir o seu próprio passo (Jeremias 10:23). Então, qual deveria ser a nossa preocupação?

Deus sempre proveu o necessário para os seus servos. Ele nos deu até o seu Filho, Jesus Cristo, que agora é Rei do seu Reino, o Reino que pedimos na oração do Pai-Nosso. Mas nós, humanos, ainda nos preocupamos em ter o controle. Será que isso pode ajudar em alguma coisa?

De que, de fato, nós temos controle?

**Da nossa integridade.**

> "Tenho visto que toda perfeição tem um limite. Mas o teu mandamento não tem limites." (Salmo 119:96)

E por que lembrar desse limite importa? Porque, muitas vezes, a nossa decisão deve ser impor um limite. Precisamos de certa autoridade. A única coisa que não tem limites, de acordo com a Bíblia, é o mandamento de Deus.

Jó perguntou: "Devemos aceitar apenas o que é bom da parte do verdadeiro Deus e não aceitar também o que é mau?" (Jó 2:10). Muita gente lê isso e passa a achar que tudo aquilo que é bom carrega também algo de mau dentro de si. Mas o que é o mal?

Um diretor de escola, numa reunião com os funcionários, disse uma vez algo que faz pensar: o mal, na verdade, não existe; o que existe é a ausência do que é bom. É como o frio e o calor. O frio nada mais é do que a ausência do calor. O trabalho de um ar-condicionado é retirar o calor do ambiente, e não produzir o frio, pois o frio não existe como coisa criada. O que existe é o calor. O bom é o que existe.

Está escrito que Deus é luz, e não há nenhuma escuridão nele (1 João 1:5). Às vezes confundimos o mal com alguma limitação da nossa perfeição, pois toda perfeição tem um limite. Mas limite não é maldade. Maldade seria achar que não temos limite.

Nós fomos criados à imagem de Deus, que existiu antes do tempo. A máquina, não. Se a gente não consegue entender nem as coisas eternas que existem, como vamos ensinar a ela o que veio antes da eternidade?

## II. O martelo com etiqueta

A máquina prevê o próximo passo com base em informações humanas. Qual é a probabilidade de isso dar certo. Qual letra vem depois. Qual é a maneira mais eficiente, madura e normal que a previsão calculou. E, como se baseia em informações humanas, ela também erra bastante. No entanto, se você escrever "sábio" num martelo, ele ainda não é sábio. É só uma ferramenta.

Sim. O meu martelo sábio revisou este texto. Este diário de bordo também é um martelo com uma etiqueta escrita. A etiqueta não faz o texto sábio.

## III. Governantes mortais

A pergunta do controle não se resolve num CEO, nem num governante. A profecia de Daniel indica quando começariam os últimos dias, e quando o Rei começaria a governar no céu. Nós já vivemos nesse tempo há 112 anos, desde 1914. As coisas na Terra não melhorariam, porque foi lançado para baixo o grande dragão, a serpente original, Satanás, o Diabo. Não devemos esperar nada de um homem mortal, que é como todos nós. De um governante humano. De um CEO.

A terra foi dada aos filhos dos homens, para que os homens a habitassem. Há máquinas, inventadas por homens, e há homens que querem o controle de tudo. Acham que o controle é sempre a solução. Esquecem que Deus sempre provê a saída para os que lhe pertencem. Ele não está parado. Ele não muda. A nossa vida muda por qualquer motivo neste planeta. Devemos confiar naquele cuja vida não muda por motivo nenhum.

## IV. O que não cabe no cálculo

A sua vida, caro leitor, tem um peso enorme.

Levinas dizia que o rosto do próximo pede responsabilidade antes de qualquer razão ou cálculo. Não lembro a frase de cor. O miolo é esse. Simone Weil escreveu que a atenção treinada num problema de geometria, mesmo quando a conta sai errada, é a mesma atenção que permite olhar para alguém e perguntar: o que você está passando? Não é interessante? A razão ajuda. Ainda assim, ela não é a coisa principal que você, ou qualquer pessoa, carrega.

Então não precisamos fazer nada?

Precisamos, sim: conhecer a Deus e àquele a quem ele enviou, Jesus Cristo. Isso não é difícil, mas exige tempo. Exige sacrifício, da mesma forma que qualquer outro trabalho. Só que é recompensador, pois Deus é recompensador dos que o buscam seriamente.
`,
  },
]

export function findDiaryEntry(slug: string | undefined): DiaryEntry | undefined {
  if (!slug) return undefined
  return DIARY_ENTRIES.find((entry) => entry.slug === slug)
}
