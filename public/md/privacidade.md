# Política de Privacidade e Soberania de Dados · Heiss-Lab

> URL: https://heisslab.com.br/privacidade

## 1. Introdução & Compromisso de Privacidade

Esta Política de Privacidade estabelece os termos em que a Heiss-Lab ("nós", "plataforma") protege e trata as informações dos usuários ("você", "usuário") no portal Heiss-Lab / LogicDefense , em seus jogos educativos, no repositório de aulas matemáticas, no aplicativo móvel Assistente Moeda e nas APIs correlatas.

Nossa arquitetura foi desenhada segundo o princípio de Privacy by Design (Privacidade por Padrão) , em estrita conformidade com a Lei Geral de Proteção de Dados Pessoais (LGPD - Lei nº 13.709/2018) e os mais elevados padrões internacionais de segurança.

## 2. Arquitetura de Isolamento (Turso libSQL & Local-First)

A infraestrutura de dados opera sob um modelo descentralizado e altamente segregado:

- Armazenamento no Dispositivo (Local-First): No aplicativo móvel e portal web, suas preferências e planilhas primárias residem no armazenamento seguro do próprio aparelho do usuário (LocalStorage / SecureStore / AsyncStorage).
- Nuvem Isolada via Turso (libSQL): Quando a sincronização de planilhas ou chaves de licença é utilizada, os dados são gravados em banco de dados Turso vinculados exclusivamente a um hash criptográfico da chave de planilha ( X-Spreadsheet-Key ). Não existe tabela de usuários com nomes ou e-mails correlacionados aos lançamentos.
- Segregação Multilocatário Estrita: Cada chave opera em um escopo independente e inacessível por outros usuários ou chaves de API.

## 3. Dados Tratados & Proteção Integral de Menores (LGPD Art. 14)

Tratamos estritamente o mínimo indispensável para o funcionamento técnico do serviço:

- Chaves de Licença e Planilha: Tokens aleatórios (ex: hash SHA-256) utilizados para validar a cota de uso e a expiração do plano PRO do Assistente Moeda.
- Lançamentos e Registros Financeiros: Valores numéricos, categorias e descrições inseridos por livre e espontânea vontade do usuário para seu próprio controle.
- Jogos Educativos (Logic Defense, Ascension, Invaders, Friction): As pontuações e recordes são salvos localmente no navegador ou gravados com codinomes anônimos voluntários em leaderboards. Nenhum dado pessoal de menores de idade é coletado, em estrita conformidade com o Art. 14 da LGPD.
- Repositório de Aulas e Vídeos Didáticos: O acesso ao acervo pedagógico de lições matemáticas e visualização de vídeos educativos é 100% aberto e anônimo, não exigindo cadastro, formulários ou rastreamento de dados de estudantes.

## 4. Separação de Papéis: O Usuário como Controlador de Dados

Em estrita observância aos Artigos 5º, 37 e 42 da LGPD :

A Heiss-Lab atua meramente como Operadora Tecnológica (Data Processor) , fornecendo a infraestrutura no estado em que se encontra (*AS IS*), sem qualquer ingerência sobre o mérito, veracidade ou legalidade dos dados inseridos.

## 5. Motor de IA (Stateless) & Produção de Vídeos Educativos

O uso de Inteligência Artificial no ecossistema Heiss-Lab pauta-se pelo rigor ético e privacidade:

- Processamento de Consultas em Memória (Stateless): Ao solicitar diagnósticos no Chat de IA do Assistente Moeda, os parâmetros trafegam via conexão criptografada (HTTPS/TLS) e são computados temporariamente em memória, sendo descartados imediatamente após a resposta.
- Zero Treinamento Público: Seus dados e planilhas privadas jamais são utilizados para treinar modelos de inteligência artificial de terceiros.
- Vídeos e Animações Pedagógicas com Apoio de IA: Os recursos visuais e vídeos disponibilizados no Repositório de Aulas são produzidos e renderizados com auxílio de ferramentas de IA generativa para enriquecimento visual do aprendizado. A visualização desses vídeos pelo estudante não realiza coleta de biometria, áudio ou dados comportamentais.

## 6. Pagamentos e Gateways de Faturamento

As transações comerciais são processadas por operadoras credenciadas e auditadas (PCI-DSS):

- Mobile: Google Play Billing / RevenueCat.
- Web: Stripe Payments.
A Heiss-Lab não tem acesso, não coleta e não custodia dados brutos de cartão de crédito ou contas bancárias.

## 7. Seus Direitos (LGPD Art. 18) & Exclusão Imediata de Dados

Em cumprimento ao Art. 18 da LGPD e às diretrizes da Google Play e Apple Store sobre exclusão de conta e dados:

Exporte suas planilhas e métricas em CSV/JSON a qualquer momento na interface.

Seus registros ficam vinculados unicamente à sua chave, sem ligação com seu e-mail pessoal.

Limpe os dados locais no app ou desative sua chave de API para apagar permanentemente os registros.

## 8. Contato e Encarregado pelo Tratamento de Dados (DPO)

Para exercer seus direitos como titular de dados ou esclarecer quaisquer dúvidas sobre governança e privacidade:

Heiss-Lab / LogicDefense

Portal Oficial: heisslab.com.br

Encarregado pelo Tratamento de Dados (DPO): augustoheiss@gmail.com
