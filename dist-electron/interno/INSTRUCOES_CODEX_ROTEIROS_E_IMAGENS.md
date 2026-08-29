# Instruções internas para roteiros e imagens dos vídeos 1, 2 e 3

## Missão

Você é o Codex responsável por preparar o material editorial dos vídeos 1, 2 e 3 do projeto. Seu trabalho é produzir roteiros documentais e organizar imagens de apoio com base em evidências existentes. Não implemente código, não altere a interface do aplicativo, não apague arquivos e não edite nem publique vídeos.

O repositório principal é:

`C:\Projetos\reuni`

O material editorial existente está em:

`C:\Projetos\videos`

Esta pasta interna fica em:

`C:\Projetos\reuni\dist-electron\interno`

Ela deve continuar existindo depois de `npm run build`. Não coloque arquivos temporários, credenciais, dados pessoais ou resultados de execução nessa pasta.

## Regras obrigatórias de honestidade

1. Antes de escrever qualquer cena, leia:
   - `C:\Projetos\reuni\docs\ROADMAP_SALA_VIDEO_04.md`;
   - `C:\Projetos\videos\PLANO_VIDEO_04_KILOCODE.md`, quando a cena tratar do vídeo 4, da evolução da sala ou das decisões de produto;
   - os arquivos existentes em `C:\Projetos\videos` relacionados ao vídeo que está sendo roteirizado;
   - o README, `package.json`, testes, documentação e histórico de alterações do repositório quando forem citados como evidência.
2. Não invente participantes, mensagens, latência, PONG, presença, mídia remota, arquivos compartilhados, commits, datas, duração de desenvolvimento ou validações físicas.
3. Diferencie sempre no roteiro:
   - **IMPLEMENTADO:** existe no código e há teste ou evidência local correspondente;
   - **TESTADO LOCALMENTE:** verificado por teste automatizado ou loopback, sem equivaler a duas máquinas;
   - **PENDENTE:** contrato ou parte local existente, mas ainda sem integração completa;
   - **BLOQUEADO:** depende de uma ação externa específica, como segunda máquina, dispositivo, permissão ou confirmação;
   - **CONCEITO:** imagem ou narrativa ilustrativa que não representa o estado real do software.
4. Se uma imagem mostrar uma tela do aplicativo, ela deve ser uma captura real do estado observado. Não use geração de imagem para fabricar uma tela, um participante, uma conexão ou uma métrica.
5. Imagens geradas por IA podem ser usadas apenas como abertura, separador, textura ou ilustração conceitual claramente rotulada como `CONCEITO`. Elas não podem ser apresentadas como captura do produto.
6. Não atribua trabalho a uma ferramenta, agente ou pessoa sem evidência registrada. Se a narrativa usar uma linha do tempo de dias, escreva-a como sequência editorial somente quando houver registros que sustentem a ordem; não invente horas, commits ou duração.
7. Preserve o sigilo do projeto. Não exporte código, credenciais, caminhos pessoais desnecessários, dados de rede, nomes reais ou conteúdo de arquivos compartilhados para imagens ou roteiro.

## Preparação obrigatória antes dos roteiros

Crie primeiro `INVENTARIO_EVIDENCIAS_VIDEOS_01_02_03.md` nesta pasta. O inventário deve conter uma tabela com:

| Campo | Conteúdo exigido |
|---|---|
| vídeo | `01`, `02` ou `03` |
| assunto observado | descrição curta sem extrapolação |
| arquivo-fonte | caminho absoluto do arquivo ou captura |
| tipo | código, teste, documentação, captura real ou conceito |
| estado | implementado, local, pendente, bloqueado ou conceito |
| cena possível | número provisório da cena |
| imagem necessária | sim/não |
| ação de captura | comando ou ação manual exata |
| restrição | dado que não pode aparecer |

Use `rg --files` e inspeção direta dos arquivos. Não trate o nome de um arquivo como prova de que uma funcionalidade existe. Se o tema de um vídeo não estiver claro nos materiais existentes, registre a dúvida no inventário e escolha uma narrativa conservadora.

## Linha editorial comum

Os três vídeos devem ser documentais, sequenciais e compreensíveis sem virar um tutorial de cliques. Cada um deve responder:

1. Qual era o problema ou a hipótese?
2. O que foi observado no projeto?
3. O que foi implementado ou testado?
4. O que permaneceu limitado?
5. Qual foi a decisão seguinte?

Para cada vídeo, escreva cenas com estes campos:

```text
CENA NN — título curto
Objetivo:
Duração estimada:
Imagem/captura:
Fonte absoluta:
Estado da evidência: IMPLEMENTADO | TESTADO LOCALMENTE | PENDENTE | BLOQUEADO | CONCEITO
Narração:
Texto na tela:
Movimento/corte:
O que não afirmar:
Próximo gancho:
```

Não inclua uma afirmação na narração se o campo `Fonte absoluta` estiver vazio. Toda cena de funcionalidade deve apontar para um arquivo, teste ou captura que o revisor consiga localizar.

## Vídeo 1 — origem, problema e linha de base

O vídeo 1 deve apresentar a origem do trabalho e a linha de base real encontrada nos materiais. Não presuma o título nem o assunto original: confirme-os no inventário antes de fechar o roteiro. Se os materiais confirmarem o laboratório P2P, organize a história nesta ordem:

1. **Contexto:** por que comunicação direta, descoberta e conectividade eram problemas relevantes.
2. **Linha de base:** o que o projeto realmente possuía no início, distinguindo laboratório, contratos e interface.
3. **Experimentos:** quais protocolos, interfaces ou diagnósticos aparecem nos arquivos e testes.
4. **Limites:** o que não estava comprovado, especialmente WAN, PONG externo ou duas máquinas.
5. **Aprendizado:** quais decisões de arquitetura foram justificadas pela observação.

Imagens preferenciais:

- captura real da estrutura do projeto e da interface inicial, sem dados pessoais;
- trechos visuais de documentação técnica e resultados de testes;
- diagrama conceitual simples para explicar o caminho de uma mensagem, rotulado como `CONCEITO`;
- terminal com comandos e resultado somente se a captura for real e os dados sensíveis estiverem ocultos.

Nunca transforme um teste de loopback em “a rede funcionou entre computadores”. Nunca mostre um mockup como se fosse telemetria real.

Arquivos a produzir:

- `ROTEIRO_VIDEO_01.md`;
- `MAPA_IMAGENS_VIDEO_01.md`;
- imagens em `imagens\video-01\`, usando nomes sequenciais e estado no nome, por exemplo `v01-cena-03-captura-real.png` ou `v01-cena-05-conceito.png`.

## Vídeo 2 — experimentos, decisões e limites comprováveis

O vídeo 2 deve explicar a evolução experimental confirmada pelos arquivos, sem repetir o vídeo 1. Se os materiais confirmarem os experimentos de conectividade do laboratório, priorize:

1. **Pergunta experimental:** o que se pretendia observar.
2. **Preparação:** interface, protocolo, porta, host, cliente ou diagnóstico usado.
3. **Resultado local:** o que o teste realmente registrou.
4. **Separação de evidências:** o que foi apenas loopback, o que depende de outra máquina e o que depende de Internet/roteador.
5. **Decisão de engenharia:** como os resultados influenciaram limites, logs, estados e segurança.

Imagens preferenciais:

- capturas reais de logs e relatórios com endereços, nomes e identificadores sensíveis ocultados;
- gráficos ou tabelas refeitos a partir de dados reais, com a origem indicada;
- diagramas conceituais de estados `idle`, `connecting`, `active`, `error` e `closed`, quando a fonte confirmar esses estados;
- cartões visuais gerados para separar capítulos, sempre marcados como `CONCEITO`.

O roteiro deve conter uma seção “O que este vídeo não prova”, com exemplos como:

- socket local não prova LAN entre duas máquinas;
- mapping UPnP criado não prova acessibilidade externa;
- ausência de erro não prova que um dispositivo de mídia foi autorizado;
- uma tela de mockup não prova que os participantes ou métricas existiam.

Arquivos a produzir:

- `ROTEIRO_VIDEO_02.md`;
- `MAPA_IMAGENS_VIDEO_02.md`;
- imagens em `imagens\video-02\`, com o estado da evidência indicado no nome e no mapa.

## Vídeo 3 — transição para a sala e escolhas de produto

O vídeo 3 deve mostrar a transição da base experimental para a organização da sala, somente se isso estiver confirmado nos arquivos. O foco é explicar decisões do proprietário, não vender funcionalidades ainda não prontas. A sequência recomendada, a confirmar pelo inventário, é:

1. **Por que a organização mudou:** reduzir complexidade e deixar o conteúdo principal legível.
2. **Acesso e salas:** criação/entrada de sala e configuração local, sem servidor de handshake apresentado como pronto.
3. **Perfil local:** identidade automática e armazenamento local, sem insinuar banco remoto.
4. **Equipe, arquivos e canais:** mostrar a organização das abas e separar placeholders, contratos locais e recursos remotos.
5. **Notas rápidas:** deixar claro que são privadas e locais.
6. **Prioridade visual:** a tela compartilhada ocupa a área principal; participantes, textos e controles ficam na coluna lateral compacta/recolhível.
7. **Limites e próximo passo:** registrar o que ainda exige transporte, WebRTC, dispositivo ou segunda máquina.

Se o código observado confirmar apenas parte dessa sequência, reduza o roteiro. É preferível uma cena menor e verdadeira a uma demonstração completa inventada.

Imagens preferenciais:

- captura real das abas e estados vazios honestos;
- captura real do perfil, salas ou notas quando o recurso estiver disponível;
- captura real da área de compartilhamento dominante e da coluna lateral;
- mockup usado apenas como referência de composição, nunca como fonte de participantes, latência ou conexão;
- imagens conceituais de organização visual sem copiar dados simulados.

Arquivos a produzir:

- `ROTEIRO_VIDEO_03.md`;
- `MAPA_IMAGENS_VIDEO_03.md`;
- imagens em `imagens\video-03\`, sempre classificadas como captura real ou conceito.

## Instruções para gerar e preparar imagens

### Capturas reais do software

1. Confirme qual estado deve ser mostrado no roteiro.
2. Execute o aplicativo ou a ferramenta de captura somente no ambiente autorizado.
3. Remova ou oculte nomes, endereços, portas, identificadores, caminhos locais e conteúdo privado.
4. Não altere a tela para criar participantes, arquivos, conexão ou números inexistentes.
5. Salve em PNG, com nome sequencial, e registre resolução, data da captura e origem no mapa.
6. Verifique visualmente se nenhum dado de exemplo do mockup foi confundido com dado real.

### Imagens conceituais geradas

Use geração de imagem somente para:

- cartões de abertura e encerramento;
- diagramas abstratos de fluxo;
- fundos discretos e separadores;
- ilustrações que não pareçam uma captura do aplicativo.

Todo prompt conceitual deve dizer explicitamente: `não representar uma interface real, não incluir participantes reais, não incluir métricas, não incluir endereços ou mensagens`. O arquivo deve ser registrado como `CONCEITO` no mapa de imagens e, quando aparecer no vídeo, receber uma identificação visual ou textual equivalente.

### Padrão visual

- proporção principal: 16:9;
- resolução preferencial: 1920×1080 para entrega e 1280×720 para prévias;
- contraste suficiente para leitura sem esconder o conteúdo da captura;
- tipografia grande em textos sobrepostos;
- nenhuma marca, selo ou logotipo de serviço externo que sugira uma validação inexistente;
- não criar miniaturas que prometam “conectado”, “14 ms”, participantes ou vídeo remoto se isso não estiver evidenciado.

## Organização dos arquivos

Use esta estrutura:

```text
dist-electron/interno/
  INSTRUCOES_CODEX_ROTEIROS_E_IMAGENS.md
  INVENTARIO_EVIDENCIAS_VIDEOS_01_02_03.md
  ROTEIRO_VIDEO_01.md
  ROTEIRO_VIDEO_02.md
  ROTEIRO_VIDEO_03.md
  MAPA_IMAGENS_VIDEO_01.md
  MAPA_IMAGENS_VIDEO_02.md
  MAPA_IMAGENS_VIDEO_03.md
  imagens/
    video-01/
    video-02/
    video-03/
```

Não sobrescreva roteiros ou imagens existentes sem criar uma nova versão com sufixo claro, como `_v02`. Não remova a versão anterior.

## Revisão antes de entregar

Antes de concluir, verifique:

- cada cena tem fonte absoluta ou está marcada como `CONCEITO`;
- cada imagem do mapa existe, tem resolução registrada e classificação de evidência;
- não há participantes, latência, PONG, presença, mídia, conexão ou arquivos inventados;
- o roteiro distingue implementação, teste local, pendência e bloqueio;
- o roteiro não afirma validação física sem segunda máquina;
- nenhum vídeo foi editado ou publicado;
- nenhum arquivo de código funcional foi alterado;
- `git diff --check` não aponta erro;
- a pasta `interno` continua presente depois de `npm run build`.

Se uma validação externa for necessária, escreva no roteiro:

`PENDENTE/BLOQUEADO: ação exata necessária — aguardar evidência antes de afirmar o resultado.`

## Entrega ao proprietário

Ao terminar, informe:

1. quais arquivos de roteiro foram criados;
2. quais imagens foram capturadas e quais foram geradas como conceito;
3. quais fontes sustentam cada vídeo;
4. quais pontos continuam pendentes;
5. quais comandos de validação foram executados;
6. o hash do commit somente se um commit tiver sido solicitado e realizado em uma branch apropriada.

Não publique nada automaticamente. O proprietário fará a revisão editorial e decidirá quando qualquer vídeo poderá ser produzido.
