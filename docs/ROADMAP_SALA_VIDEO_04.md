# Roadmap da sala — vídeo 4 e implementação Kilo Code

## Fonte de verdade

O repositório principal é `C:\Projetos\reuni`. O mockup `C:\Users\ADX\Desktop\mockup (1).html` define a organização visual, mas não define dados reais: participantes, latência, estados conectados e arquivos do mockup são apenas exemplos.

O material editorial permanece em `C:\Projetos\videos`. Não editar nem publicar vídeos durante a implementação. O roteiro deve explicar que a arquitetura e a priorização da tela compartilhada são decisões do proprietário do projeto para tornar o sistema simples, leve e utilizável.

## Decisões aprovadas

- Primeira aba: **Acesso e salas**. Ela concentra criação/entrada de sala, configuração do túnel e, futuramente, acesso ao servidor de handshake.
- Perfil automático no primeiro uso, salvo localmente. Quando o servidor de handshake existir, poderá carregar o perfil sem substituir a cópia local.
- Múltiplas salas em configuração local; criar e excluir salas localmente. Nenhum banco de dados nesta fase.
- Canais com cópia local por participante e sincronização incremental. O criador é o único autorizado a excluir o canal; os participantes podem acrescentar eventos.
- Conteúdo do canal: texto, foto, arquivo, áudio e link, com limites de tamanho, cache e retenção para evitar crescimento ilimitado.
- Notas rápidas privadas e somente locais ao perfil da máquina.
- Diretórios compartilhados escolhidos explicitamente pelo usuário, com listagem e transferência controladas; nunca expor o sistema de arquivos inteiro.
- Primeira versão de mídia somente na LAN, usando WebRTC e sinalização local. O servidor de handshake e conectividade entre redes ficam para etapa posterior.
- Full HD limitado a 15 fps e 720p limitado a 30 fps nesta fase. Permissões, encerramento, erro e indisponibilidade devem ser estados visíveis.
- A tela compartilhada é a prioridade máxima: ocupa a maior área útil. Participantes, textos, conexão e controles ficam numa coluna direita compacta e recolhível; em tela estreita, a leitura da apresentação vence os detalhes secundários.

## Fila de implementação

- [x] **M0 — Reconhecimento e contrato:** reler o código, o mockup, `PLANO_VIDEO_04_KILOCODE.md` e este roadmap; confirmar comandos de teste/build; registrar riscos sem apagar o laboratório P2P existente. Concluído em 2026-08-29 — ver "Registro de M0" ao final.
- [x] **M1 — Shell visual:** adaptar a organização do mockup ao React/Electron existente, com a aba **Acesso e salas**, abas Perfil, Equipe, Arquivos, Canais e Notas Rápidas, estados vazios honestos e layout desktop/responsivo. Nenhum participante ou dado simulado deve ser apresentado como real. Concluído em 2026-08-29 — ver "Registro de M1" ao final.
- [x] **M2 — Perfil, salas e notas locais:** criar identidade automática, edição do perfil, armazenamento local, criação/entrada/exclusão de salas e notas privadas. Definir migração/versionamento e testes de isolamento local. Concluído em 2026-08-29 — ver "Registro de M2" ao final.
  - **Progresso (2026-08-29):** M2 dividido em subentregas verificáveis. **Subentrega 1 concluída** — camada pura de armazenamento local versionado + testes unitários. **Subentrega 2 concluída** — integração visual nas abas Perfil, Acesso e salas e Notas Rápidas. Ambas validadas por `npm test` (58 testes) e `npm run build`. M2 marcado `[x]`. Validação física de presença em duas máquinas reais segue **PENDENTE** (ver registro).
- [ ] **M3 — Arquivos compartilhados:** permitir selecionar diretório autorizado, listar conteúdo permitido e transferir arquivos entre participantes da sala. Aplicar limites de tamanho, nomes seguros, cancelamento, progresso e limpeza de temporários.
  - **Progresso (2026-08-29):** M3 dividido em subentregas. **Subentrega 1 (local) concluída** — contrato/seleção de diretório autorizado, listagem controlada, limites/isolamento de raiz e revogação, com UI honesta na aba Arquivos e testes unitários. M3 segue `[ ]` pois a **transferência remota entre participantes ainda não existe** (depende de transporte adequado — M4/M5). Ver "Registro de M3" ao final.
- [ ] **M4 — Canais e sincronização:** implementar eventos append-only por canal, cópia local por participante, criação/exclusão autorizada, atualização após retorno e deduplicação/idempotência. Começar com LAN e manter o servidor de handshake como adaptador futuro.
  - **Progresso (2026-08-29):** subentrega local concluída — contrato e armazenamento isolado de canais/eventos, com limites, retenção, tombstone de exclusão e merge idempotente. M4 segue `[ ]` até a integração visual e o transporte LAN.
- [ ] **M5 — Sinalização LAN:** criar o contrato mínimo para oferta/resposta ICE/SDP dentro da sala LAN, com timeouts, reconexão, encerramento e estados explícitos. Não afirmar conectividade P2P antes de observar o caminho funcional.
  - **Progresso (2026-08-29):** contrato puro local concluído — estados de sessão, oferta/resposta SDP, candidatos ICE, timeout, reconexão, encerramento e erro. M5 segue `[ ]` até a integração com o transporte LAN real.
- [ ] **M6 — Áudio e vídeo:** integrar webcam, microfone e vídeo remoto com consentimento, mute, câmera desligada, reconexão e encerramento. Validar 15 fps em Full HD e 30 fps em 720p quando o dispositivo permitir; registrar limitações reais.
  - **Progresso (2026-08-29):** contratos locais de captura concluídos — presets Full HD/15 fps e 720p/30 fps, pedidos separados para câmera/microfone/tela e estados de permissão/conexão/ativo/encerrado/erro. M6 segue `[ ]` até a integração visual e WebRTC.
- [ ] **M7 — Compartilhamento de tela e apresentação:** integrar `getDisplayMedia`, seleção de tela/janela, encerramento da faixa, publicação WebRTC e layout dominante. A área compartilhada deve superar visualmente a coluna direita em desktop e continuar legível em janela estreita.
  - **Progresso (2026-08-29):** captura local de tela integrada ao palco dominante, com encerramento pela faixa e estado honesto de preview local. Publicação WebRTC e participação remota seguem pendentes.
- [ ] **M8 — Verificação e material do vídeo:** manter testes automatizados, executar build, registrar testes físicos separados dos testes locais e capturar imagens da evolução sem editar/publicar vídeos. Atualizar arquitetura, aceite, experimentos e este roadmap.

## Regra de avanço

Cada execução do Kilo Code deve trabalhar no primeiro marco pendente, registrar arquivos alterados, testes e próximo passo. Validações que exigem outra máquina não devem travar marcos independentes: registrar como pendentes, continuar o desenvolvimento seguro e retornar à validação quando houver evidência disponível. Não inventar resultados, não usar Gemini Code Assist e não publicar vídeos.

## Critérios transversais de aceite

1. `npm test` e `npm run build` continuam passando a cada marco relevante.
2. Nenhum estado vazio exibe participantes, mensagens, mídia ou conectividade inventados.
3. Dados locais têm versão, limites e isolamento por perfil/sala.
4. Transferências e sincronização são canceláveis, limitadas e idempotentes.
5. Áudio, vídeo e tela têm estados de permissão, conectando, ativo, encerrado e erro.
6. A tela compartilhada domina a apresentação; a coluna direita é secundária e recolhível.
7. O roteiro do vídeo registra que a organização e a prioridade da tela foram escolhas deliberadas do proprietário do projeto.

---

## Registro de M0 — Reconhecimento e contrato

**Data:** 2026-08-29 · **Executado por:** Kilo Code · **Workspace:** `C:\Projetos\reuni` (único repositório editado; `C:\Projetos\videos` e `C:\Users\ADX\Desktop\mockup (1).html` usados somente como referência, não editados).

### Arquivos consultados

- `docs/ROADMAP_SALA_VIDEO_04.md` — fonte de verdade do processo de marcos.
- `C:\Projetos\videos\PLANO_VIDEO_04_KILOCODE.md` — plano de implementação (referência).
- `C:\Users\ADX\Desktop\mockup (1).html` — organização visual (referência; contém dados de exemplo proibidos como reais).
- `package.json`, `tsconfig.json`, `tsconfig.electron.json`, `vite.config.mts`, `README.md`.
- `src/main.tsx`, `src/App.tsx`, `src/styles.css`, `src/types/network.ts`, `src/types/global.d.ts`, `src/vite-env.d.ts`.
- `electron/main/index.ts`, `electron/preload/index.ts`, `electron/network/{client,host,interfaces,logger,presence,protocol}.ts`, `electron/connectivity/{gateway,wan-host}.ts`, `electron/connectivity/port-mapping/{ipv4,types,upnp}.ts`.
- `tests/{interfaces,presence,protocol,connectivity,upnp-parsing,wan-ipv4,wan-lifecycle}.test.ts`.

### Comandos e resultados (evidência)

- `git status --short` → único não rastreado: `docs/ROADMAP_SALA_VIDEO_04.md`. Código do projeto está commitado (commits `828434c`, `360c55a`, `bf2cb54`).
- `npm test` → **43 testes passando em 7 arquivos** (vitest v4.1.11). Sem falhas.
- `npm run build` → **sucesso**: `clean` + `tsc -p tsconfig.electron.json` + `tsc --noEmit` + `vite build`; 16 módulos, `dist/` gerado (index.html 0.67 kB, css 16 kB, js 215.96 kB). Sem erros de tipo.

### Inventário real do código

- **Laboratório P2P preservado e intacto** (decisão "não apagar" cumprida): `electron/network/*` (interfaces, PING/PONG, presença LAN, protocolo, logger), `electron/connectivity/*` (UPnP/port-mapping, gateway, wan-host), `electron/main`, `electron/preload`. A UI consome tudo via `window.p2p` (contrato em `src/types/network.ts` → `P2PApi`).
- **`src/App.tsx`** já renderiza duas visões no topo: `room` (Sala) e `lab` (Laboratório de conectividade). A visão `RoomShell` já existe e implementa: palco de compartilhamento dominante + coluna direita recolhível com (a) entrada de presença LAN (M2), (b) lista de participantes a partir de presença **real**, (c) placeholder de Mensagens (M3), (d) Controles desabilitados (M4). Não há participantes/métricas inventados na UI atual — está em conformidade com o critério transversal 2.
- **`src/styles.css`** já aplica layout aprovado da decisão 10: `.room-layout { grid-template-columns: minmax(0,1fr) 286px }`, `.sidebar-collapsed` (coluna vira 48px), e responsividade em `@media (max-width: 900px)` e `(max-width: 680px)` onde a apresentação vence a coluna lateral.
- **Testes** cobrem classificação de interfaces, presença LAN (TTL 9s, sala correta, remoção por offline), protocolo, PING/PONG UDP/TCP, parsing UPnP e ciclo de vida WAN.

### Comparação com decisões aprovadas

| Decisão | Estado real | Observação |
|---|---|---|
| 1. Primeira aba "Acesso e salas" (criação/entrada, túnel, handshake) | **Não implementada** | Topo atual é Sala/Laboratório; a sala mistura entrada de presença e exibição. Gap para M1. |
| 2. Perfil automático no primeiro uso, salvo localmente | **Não implementada** | `displayName` fixo em "Este computador"; sem persistência. Gap M2. |
| 3. Múltiplas salas locais, criar/excluir | **Não implementada** | `roomId` único "sala-local". Gap M2. |
| 4–7. Canais, conteúdo, notas rápidas | **Não implementadas** | Apenas placeholders "M3/M4 futuro". Gaps M2–M4. |
| 8. Mídia só na LAN | **Não implementada** | Controles de áudio/tela desabilitados. Gap M5–M7. |
| 9. Limites de fps (Full HD 15 / 720p 30) | **Não aplicável ainda** | Sem mídia. |
| 10. Tela compartilhada domina; coluna direita secundária/recolhível/responsiva | **Implementada** | Conforme `styles.css` (layout + media queries). |

### Riscos e lacunas

- **R1 — Checklist do roadmap dessincronizado do código (alto):** M0–M8 estão todos `[ ]`, mas o código **já contém** uma visão de Sala com presença LAN (M2), lista de participantes e estados vazios coerentes. O checklist de marcos não reflete o estado real e precisa de reconciliação antes de M1; caso contrário, marcos podem ser reimplementados ou pulados por engano.
- **R2 — Caminho obsoleto no PLANO (médio):** `PLANO_VIDEO_04_KILOCODE.md` cita `C:\Projetos\ComunicatorP2P` como workspace; o repositório real é `C:\Projetos\reuni`. Risco de confusão de diretório em ciclos futuros.
- **R3 — README supromete recursos (médio):** `README.md` diz "chat, reuniões de áudio e vídeo e compartilhamento de tela", mas nada disso existe. Deve ser corrigido para não violar o critério "não apresentar como real". `package.json` chama o app de "p2p-connectivity-lab" enquanto o README chama de "reuni" — inconsistência de nomenclatura.
- **R4 — Mockup com dados de exemplo (atenção M1):** `mockup (1).html` exibe participantes simulados (Ana Souza, etc.), "14 ms", "Conectado de forma estável" e "H.264 WebRTC Stream". São exemplos proibidos como reais (roadmap §5 e critério 2). M1 deve copiar só a organização visual, nunca os valores.
- **R5 — Presença sem validação física (bloqueio abaixo):** o recurso de presença LAN já existe no código, mas não foi validado em duas máquinas reais.

### Validação física dependente de outra máquina

- **PENDENTE — M2 (presença LAN física):** aceite físico exige duas máquinas reais na mesma LAN (descobrir peers distintos, atualizar presença, remover após TTL/expiração, sem duplicar). **Ação exata:** quando houver uma segunda máquina, executar o app em ambas na mesma LAN, iniciar "Anunciar presença LAN" dos dois lados e registrar descoberta, RTT quando mensurável, remoção após encerramento e teste negativo (desconectar → remoção após ~9s). Não marcar M2 concluído sem essa evidência. Esta dependência **não bloqueia** o desenvolvimento independente de M1 (shell visual) nem M0.

### Limitações

- M0 é reconhecimento: **nenhuma funcionalidade de mídia, canais, arquivos ou perfil foi implementada neste ciclo**, conforme restrição. O laboratório P2P foi preservado sem alteração.
- Não foi executado o app Electron (modo desktop) por não haver máquina segunda nem necessidade de M0; validação foi por `npm test` + `npm run build` + leitura de código.
- Não foram publicados nem editados vídeos (conforme instrução).

### Próximo marco permitido

- **M1 — Shell visual** (após reconciliar R1/R2 e respeitar R4). Continua proibido afirmar conectividade, participantes ou mídia como reais. M2 físico permanece PENDENTE até segunda máquina.

---

## Registro de M1 — Shell visual

**Data:** 2026-08-29 · **Executado por:** Kilo Code · **Workspace:** `C:\Projetos\reuni`.

### Arquivos alterados

- `src/roomNavigation.ts` — **novo**: contrato de navegação tipado (`RoomTabId`, `RoomTab`, `ROOM_TABS`, `FIRST_TAB_ID`). Primeira aba = `acesso` ("Acesso e salas"); demais abas Perfil, Equipe, Arquivos, Canais, Notas Rápidas (todas `implemented: false` com aviso "não implementado neste marco") e Laboratório (`implemented: true`).
- `src/App.tsx` — navegação por abas no topo (`role="tablist"`), substituindo o switch Sala/Laboratório; estado `view` → `activeTab: RoomTabId`; `EmptySection` para seções não implementadas; eyebrow da sala atualizado para "ACESSO E SALAS · M1". Preservados: `RoomShell` (presença LAN real, formulário e lista), visão Laboratório completa e todos os componentes P2P.
- `src/styles.css` — substitui `.view-switch` por `.tab-bar`/`.room-tab` (responsivo) e adiciona `.empty-section`/`.empty-section-inner`/`.empty-section-kicker`. Mantida a área principal ampla + painel lateral recolhível já existente (`.room-layout`), sem tocar no laboratório.
- `tests/navigation.test.ts` — **novo**: protege ordem das abas, primeira aba "Acesso e salas" e o aviso honesto das seções não implementadas. Não altera nem enfraquece os testes P2P.
- `docs/ROADMAP_SALA_VIDEO_04.md` — M1 marcado `[x]` + este registro.

### Comandos e resultados (evidência)

- `npm test` → **46 testes passando em 8 arquivos** (vitest v4.1.11). Os 43 testes P2P anteriores continuam passando; acrescentados 3 testes de navegação.
- `npm run build` → **sucesso**: `clean` + `tsc -p tsconfig.electron.json` + `tsc --noEmit` + `vite build`; 17 módulos, `dist/` gerado (css 16.77 kB, js 217.23 kB). Sem erros de tipo.

### O que foi entregue vs restrições

- ✅ Navegação clara com primeira aba "Acesso e salas" + Perfil, Equipe, Arquivos, Canais, Notas Rápidas (todas as abas aprovadas presentes).
- ✅ Visão Laboratório e presença LAN real preservadas e funcionais na aba "Acesso e salas" (formulário de sala/nome + lista de participantes reais).
- ✅ Área principal ampla + painel secundário compacto/recolhível/responsivo (herdado e mantido); prioridade visual da tela compartilhada preparada no shell (`share-stage` dominante).
- ✅ Seções novas usam apenas estados vazios honestos rotulados "não implementado neste marco"; nenhum participante/arquivo/mensagem/conexão/latência/mídia inventado.
- ✅ Nada de WebRTC, webcam, áudio, canais, arquivos, perfil persistente ou salas implementado neste M1.
- ✅ Mockup usado só como referência de organização; nenhum dado simulado copiado (R4 de M0 respeitado).

### Riscos

- **R1 (herdado, alto):** checklist do roadmap ainda dessincronizado — o código já tinha visão de Sala com presença M2 antes de M1; M1 apenas formalizou a navegação. Reforça a necessidade de reconciliar o checklist antes de M2.
- **R3 (herdado, médio):** `README.md` continua prometendo chat/áudio/vídeo/tela inexistentes; não alterado neste ciclo (fora do escopo de M1 de UI).
- **R6 (novo, baixo):** a navegação por abas é puramente cliente (`activeTab` em estado React). Sem persistência de aba ativa entre recarregamentos — aceitável para M1; se desejar, M2 pode lembrar a última aba/perfil.
- **R7 (novo, baixo):** o teste de navegação valida o contrato em `roomNavigation.ts`, não o render do React (não há harness de UI/jsdom instalado). A renderização real dependerá de validação manual no Electron ou de um teste de componente futuro.

### Limitações

- M1 é só o shell visual: Perfil, Equipe, Arquivos, Canais e Notas Rápidas são placeholders honestos, sem dados nem lógica.
- Não foi executado o app Electron em modo desktop neste ciclo; validação por `npm test` + `npm run build` + leitura de código. Conforme instrução, nenhum vídeo foi editado ou publicado.

### Validações físicas pendentes

- **PENDENTE — M2 (presença LAN em duas máquinas reais):** mesmo critério de M0. **Ação exata:** com segunda máquina, abrir o app dos dois lados na mesma LAN, "Anunciar presença LAN" em ambos, registrar descoberta de peers, remoção após encerramento (~9s TTL) e teste negativo (desconectar → remoção). Sem essa evidência, M2 não deve ser marcado. Não bloqueia M1 (já concluído) nem o início de M2 de código local.

### Próximo marco permitido

- **M2 — Perfil, salas e notas locais** (identidade automática, edição de perfil, armazenamento local, criar/entrar/excluir salas, notas privadas, migração/versionamento e testes de isolamento local). Pode começar o código local; a validação física de presença em duas máquinas segue PENDENTE.

---

## Registro de M2 — Perfil, salas e notas locais (CONCLUÍDO)

**Data:** 2026-08-29 · **Executado por:** Kilo Code · **Workspace:** `C:\Projetos\reuni`. **M2 marcado `[x]`** (subentregas 1 e 2 concluídas e validadas). Validação física de presença em duas máquinas reais segue **PENDENTE** (não bloqueia o marco de código).

### Motivo da divisão

A tentativa anterior de M2 atingiu o limite de saída antes de produzir entrega aplicável; nenhum M2 foi concluído nela. Decisão autorizada: dividir M2 em subentregas verificáveis e entregar uma por vez para evitar novo limite.

### Subentrega 1 — camada pura de armazenamento local (CONCLUÍDA)

- **Arquivos alterados:**
  - `src/storage/localStore.ts` — **novo**: camada pura e testável, sem React/Electron. `KeyValueStore` (injável), `LocalConfigStore` (perfil, salas, notas), `SCHEMA_VERSION`, `LIMITS`, normalizadores, `createLocalStorageBackedStore()` (localStorage com fallback em memória), migração/`migrate()` com fallback para JSON inválido e descarte de entidades malformadas (ex.: sala sem `ownerId`), autorização de exclusão só pelo criador (`ownerId`), isolamento de notas por `profileId`.
  - `tests/localConfig.test.ts` — **novo**: 12 testes unitários (perfil estável, migração/fallback, limites de salas/notas, truncagem, autorização de exclusão de sala, isolamento de notas entre perfis).
- **Não integrado à UI nesta subentrega** (App.tsx e styles.css permanecem no estado M1, sem toque). Não implementa M3/M4/M5/M6/M7. Nenhum vídeo editado/publicado.
- **Comandos e resultados (evidência):**
  - `npm test` → **58 testes passando em 9 arquivos** (vitest v4.1.11). Os 46 testes anteriores (P2P + navegação) permanecem íntegros; acrescentados 12 da camada de armazenamento.
  - `npm run build` → **sucesso** (clean + tsc electron + tsc --noEmit + vite build; 17 módulos; `dist/` gerado). Sem erros de tipo.

### Subentrega 2 — integração visual (CONCLUÍDA nesta tentativa)

- **Arquivos alterados:**
  - `src/App.tsx`: `LocalConfigStore` via `useMemo`; estado `profile/rooms/selectedRoomId/notes`; `roomId`/`displayName` derivados da config local; efeito de montagem cria perfil automático e uma sala `sala-local` padrão; handlers `handleRenameProfile/handleCreateRoom/handleSelectRoom/handleDeleteRoom/handleAddNote/handleUpdateNote/handleDeleteNote` + `labelFor`; `RoomShell` recebe `rooms/selectedRoomId/profileId` e renderiza lista/criação/seleção/exclusão de salas com autorização e edição de nome; novos componentes `ProfileSection` e `NotesSection`; render estendido para as abas Perfil e Notas Rápidas. Preservados Laboratório, presença LAN real e navegação M1.
  - `src/roomNavigation.ts`: `perfil` e `notas` marcados `implemented: true`; `equipe/arquivos/canais` seguem `false` (estado vazio honesto).
  - `src/styles.css`: estilos `.rooms-list/.room-row/.room-create`, `.profile-id`, `.notes-list/.note-item`.
  - `tests/navigation.test.ts`: ajustado para `perfil`/`notas` implementados (total de testes mantido, sem enfraquecer).
- **Fora do escopo:** M3 (arquivos), M4 (canais), M5 (sinalização), M6 (áudio/vídeo), M7 (tela) — nada de WebRTC, webcam, áudio ou compartilhamento. Nenhum dado de participante/conexão/mensagem/mídia inventado.
- **Comandos e resultados (evidência):**
  - `npm test` → **58 testes passando em 9 arquivos** (46 P2P/navegação + 12 storage). Todos verdes.
  - `npm run build` → **sucesso** (18 módulos; `dist/` gerado). Sem erros de tipo.

### Riscos

- **R8 (novo, baixo):** a camada de armazenamento usa `localStorage` (via `createLocalStorageBackedStore`). Em ambientes sem `localStorage` (ou modo estrito de privacidade) há fallback em memória, mas isso **não persiste** entre recarregamentos — só afeta inspeção web; no executável Electron persiste normalmente.
- **R9 (novo, baixo):** `ensureProfile` sempre retorna o perfil único existente; "outro perfil" na mesma máquina não é criado por `ensureProfile`. O isolamento por perfil é garantido por `profileId` nas notas e `ownerId` nas salas, validado por teste direto.
- **R1/R3 (herdados):** checklist do roadmap ainda dessincronizado do código; `README.md` ainda promete recursos inexistentes. Fora do escopo desta subentrega.

### Limitações

- Subentrega 1 é só a camada de dados; UI de Perfil/Acesso e salas/Notas Rápidas ainda não foi ligada (seções continuam como estado vazio honesto ou M1).
- Sem validação em duas máquinas nesta subentrega (é validação de lógica local, não física).

### Validação física LAN PENDENTE

- **PENDENTE — presença LAN em duas máquinas reais:** **Ação exata:** abrir o app dos dois lados na mesma LAN, "Anunciar presença LAN" em ambos, registrar descoberta de peers, remoção após encerramento (~9s TTL) e teste negativo (desconectar → remoção). Sem essa evidência física, não se deve afirmar presença multi-máquina validada. Não bloqueia M3.

### Próximo marco permitido

- **M3 — Arquivos compartilhados:** selecionar diretório autorizado, listar conteúdo permitido e transferir arquivos entre participantes da sala, com limites de tamanho, nomes seguros, cancelamento, progresso e limpeza de temporários. **Em andamento (subentrega 1 local concluída; transferência pendente).**

---

## Registro de M3 — Arquivos compartilhados (subentrega 1 local CONCLUÍDA; marco [ ])

**Data:** 2026-08-29 · **Executado por:** Kilo Code · **Workspace:** `C:\Projetos\reuni`. **M3 permanece `[ ]`**: a subentrega 1 cobre seleção/autorização/listagem/limites/revogação locais; a **transferência de arquivos entre participantes da sala não foi implementada** (exige transporte P2P adequado — M4/M5). Sem ela, M3 não está completo.

### Arquivos alterados

- `src/types/network.ts` — contrato `P2PApi` estendido com `selectSharedDirectory(): Promise<string | null>` e `listSharedDirectory(rootPath): Promise<RawFileEntry[]>`; tipo `RawFileEntry`.
- `electron/preload/index.ts` — expõe `selectSharedDirectory` e `listSharedDirectory` via IPC.
- `electron/main/index.ts` — handlers `shared:select-directory` (dialog aberto apenas a diretórios) e `shared:list-directory` (caminhada limitada por profundidade/quantidade, sem seguir symlinks, caminhos relativos posix).
- `src/storage/localStore.ts` — `LocalConfig` ganha `authorizedDirectory`; `LocalConfigStore` ganha `getAuthorizedDirectory/authorizeDirectory/revokeDirectory`; `migrate()` preserva o campo.
- `src/storage/sharedFiles.ts` — **novo**: camada pura/testável — `scanSharedEntries`, `isWithinRoot`, `isSafeName`, `SHARED_LIMITS` (500 entradas, 50 MB total, 10 MB/arquivo, profundidade 4), rejeições (absolute/traversal/malformed-name/symlink/depth-exceeded/too-large/total-too-large).
- `src/App.tsx` — estado `authorizedDir/sharedEntries/sharedRejections/sharedError/scanning`; handlers `handleSelectDirectory/handleRevokeDirectory/handleListDirectory`; aba Arquivos renderiza `SharedFilesSection` (vazio → seleção → listagem → erro → revogação). Preservados perfil/salas/notas, Laboratório e presença LAN.
- `src/roomNavigation.ts` — `arquivos` marcado `implemented: true`.
- `src/styles.css` — estilos `.files-*`.
- `tests/sharedFiles.test.ts` — **novo**: 8 testes (nomes, isolamento de raiz, traversal, profundidade, tamanho individual, quantidade, total, symlink, nome malformado).
- `tests/navigation.test.ts` — ajustado (`arquivos` implementado; total mantido).

### Comandos e resultados (evidência)

- `npm test` → **66 testes passando em 10 arquivos** (vitest v4.1.11). Os 58 anteriores (P2P/navegação/storage) permanecem íntegros; +8 da camada de arquivos.
- `npm run build` → **sucesso** (clean + tsc electron + tsc --noEmit + vite build; 19 módulos; `dist/` gerado). Sem erros de tipo.

### Riscos

- **R10 (novo, baixo):** a listagem real depende do Electron (`dialog`/`fs`); na inspeção web (`window.p2p` indefinido) o seletor não abre e a UI mostra aviso honesto. Não há fallback que exponha o FS.
- **R11 (novo, baixo):** `listSharedDirectory` no main caminha o diretório com limites, mas a validação final de limites/traversal também ocorre no renderer (`scanSharedEntries`) — defesa em profundidade; symlinks não são seguidos.
- **R1/R3 (herdados):** checklist do roadmap ainda dessincronizado do código; `README.md` ainda promete recursos inexistentes.

### Limitações

- Apenas **seleção, listagem e revogação local** do diretório autorizado. **Nenhuma transferência** de arquivo entre participantes neste marco (proibido por M3 e ausente de transporte).
- Nenhum dado de participante/conexão/arquivo remoto/progresso/latência inventado. Fora de escopo: M4 (canais), M5 (sinalização), M6 (áudio/vídeo), M7 (tela). Nenhum vídeo editado/publicado.

### Registro de M3 — Subentrega 2 local de controle de transferência (CONCLUÍDA; marco [ ])

**Data:** 2026-08-29 · **Executado por:** Codex · **Workspace:** `C:\Projetos\reuni`.

- `src/storage/sharedTransfer.ts` contém a camada pura de controle/preparação: validação de caminho/nome/tamanho, estados `queued`/`transferring`/`completed`/`cancelled`/`failed`, progresso monotônico, cancelamento por `AbortSignal` e limpeza temporária confinada à raiz.
- `tests/sharedTransfer.test.ts` cobre limites, traversal, progresso, sucesso/falha, cancelamento e limpeza idempotente. A expectativa de nome inválido foi corrigida para um caminho com barra invertida; `cleanupTemp` agora aceita candidato opcional e o teste exercita candidato fora da raiz.
- Evidência: `npm test -- --run` passou com **78 testes em 11 arquivos**; `npm run build` passou com `tsc` e `vite build`; sem erros de compilação.
- Limitação: esta subentrega não faz rede, WebRTC nem transferência remota. O adaptador continua abstrato até existir transporte de sala em M4/M5. Portanto M3 permanece `[ ]`.
- Risco: não declarar envio/recebimento entre participantes antes de implementar e testar o canal real; nenhum dado remoto foi inventado.

### Próximo passo permitido

- **M3 — transferência remota:** permanece bloqueada até existir transporte adequado. O próximo marco de implementação permitido é **M4 — Canais e sincronização**, começando pela camada local append-only e idempotente; depois a integração LAN poderá fornecer o transporte para concluir M3.

### Registro de M3 — Subentrega 3: envelopes de transferência (CONCLUÍDA; marco [ ])

**Data:** 2026-08-29 · **Executado por:** Codex · **Workspace:** `C:\Projetos\reuni`.

- `src/storage/sharedTransfer.ts` agora define `TransferManifest` e `TransferChunk`, com blocos de até 64 KiB, índice, offset, tamanho e cópia defensiva do payload. O contrato valida cada bloco contra o manifesto, sem abrir rede ou declarar transferência remota.
- `tests/sharedTransfer.test.ts` adiciona cobertura para divisão determinística, rejeição de índice/tamanho inválido e isolamento contra mutação do payload.
- Evidência: antes da alteração, `npm test -- --run` passou com **107 testes em 14 arquivos**; após a alteração, `npm test -- --run` passou com **110 testes em 14 arquivos** e `npm run build` passou com `tsc` + `vite build` em **21 módulos**.
- Limitação: o envelope ainda precisa ser transportado por um canal LAN/WebRTC autenticado e reconstituído no destinatário. M3 permanece `[ ]` até existir transferência remota observável.
- Risco: não tratar a criação do manifesto ou dos blocos como envio real; nenhum participante, conexão ou arquivo remoto foi inventado.

### Próximo passo permitido

- **M4 — Canais e sincronização:** pode continuar pela camada local já iniciada para preparar o transporte incremental; a transferência remota de M3 só será encerrada após o canal real existir e ser testado.

### Registro de M3 — Subentrega 4: reconstituição local (CONCLUÍDA; marco [ ])

**Data:** 2026-08-29 · **Executado por:** Codex · **Workspace:** `C:\Projetos\reuni`.

- `src/storage/sharedTransfer.ts` agora inclui `TransferAssembler`, que aceita blocos fora de ordem, contabiliza bytes recebidos, aceita repetição idêntica de forma idempotente e rejeita manifesto incompatível ou duplicação conflitante.
- `tests/sharedTransfer.test.ts` cobre reconstituição completa e rejeição de conflitos sem abrir rede ou criar dados remotos.
- Evidência: antes da alteração, `npm test -- --run` passou com **110 testes em 14 arquivos**; após a alteração, `npm test -- --run` passou com **112 testes em 14 arquivos** e `npm run build` passou com `tsc` + `vite build` em **21 módulos**.
- Limitação: a montagem ainda é apenas local; falta um transporte LAN/WebRTC real e um destino persistente para concluir a transferência entre participantes. M3 permanece `[ ]`.
- Risco: nunca interpretar uma montagem local como prova de envio ou recebimento entre máquinas.

### Próximo passo permitido

- **M4 — Canais e sincronização:** preparar o adaptador local de eventos para receber envelopes do futuro transporte, mantendo M3 remoto pendente até haver canal funcional e evidência real.

### Observação de fila — M3 sem nova fatia local autorizada

**Data:** 2026-08-29 · **Status:** **BLOQUEADO/PENDENTE** · **Workspace:** `C:\Projetos\reuni`.

- O primeiro marco `[ ]` continua sendo M3, mas as fatias locais seguras previstas — seleção/listagem controlada, controle de job, manifesto/blocos e reconstituição idempotente — já estão implementadas e testadas.
- Não houve nova alteração de código nesta execução para evitar repetir trabalho ou simular transferência. Evidência atual: `npm test -- --run` permanece com **112 testes em 14 arquivos** e `npm run build` foi executado com sucesso em **21 módulos**.
- **BLOQUEADO:** falta um transporte real LAN/WebRTC e um participante destinatário para observar envio, recebimento, cancelamento, progresso e limpeza entre máquinas. **Ação exata:** implementar o canal de transporte da sala, executar a transferência em duas instâncias/máquinas e registrar os eventos observados; sem isso, M3 não pode ser marcado `[x]`.
- **Próximo passo permitido:** continuar pelo adaptador independente de sincronização de M4, sem declarar M3 concluído e sem inventar conectividade. O retorno à conclusão de M3 ocorrerá quando o transporte tiver evidência real.

## Registro de M4 — Subentrega local de canais e sincronização (CONCLUÍDA; marco [ ])

**Data:** 2026-08-29 · **Executado por:** Codex · **Workspace:** `C:\Projetos\reuni`.

- `src/storage/channelStore.ts` implementa `LocalChannel`, eventos append-only para texto/foto/arquivo/áudio/link, limites de nome e payload, retenção por canal, tombstone de exclusão, autorização exclusiva do criador e merge incremental deduplicado por `event.id`.
- `ChannelStore` reutiliza o `KeyValueStore` existente e grava por `profileId` + `roomId`, mantendo cópias locais isoladas. Eventos de canais excluídos não são aceitos; entradas inválidas ou de canais inexistentes são descartadas no merge.
- `tests/channelStore.test.ts` adiciona 13 testes para criação, limites, autorização, conteúdo, idempotência, merge, tombstone, isolamento e retenção.
- Evidência: `npm test -- --run` passou com **91 testes em 12 arquivos**; `npm run build` passou com `tsc` e `vite build`.
- Limitação nesta subentrega: o transporte entre participantes ainda não existia; a UI de Canais foi integrada na subentrega seguinte. Não declarar sincronização LAN ou distribuição global. M4 permanece `[ ]`.
- Risco: a retenção mantém somente os eventos mais recentes por canal; a futura sincronização deve carregar cursor/versão para não reintroduzir eventos descartados.

### Próximo passo permitido

- Integrar a camada local à aba **Canais** com criação, exclusão autorizada, composição e leitura por sala. Depois disso, implementar o contrato de sinalização LAN (M5); somente então conectar transferência remota de arquivos e sincronização entre participantes.

## Registro de M4 — Integração visual da aba Canais (CONCLUÍDA; marco [ ])

**Data:** 2026-08-29 · **Executado por:** Codex · **Workspace:** `C:\Projetos\reuni`.

- `src/App.tsx` passou a carregar canais e eventos da cópia local por perfil/sala, permitindo criar canais, selecionar canal, adicionar texto ou referências de foto/arquivo/áudio/link e excluir somente pelo criador local.
- `src/roomNavigation.ts` marca Canais como implementado; `src/styles.css` adiciona layout de lista/detalhe responsivo e estados honestos de transporte não conectado.
- Evidência: `npm test -- --run` passou com **91 testes em 12 arquivos**; `npm run build` passou com **20 módulos** e `vite build` concluído.
- Limitação: a aba ainda não recebe eventos remotos, não anuncia canais na LAN e não transfere anexos; referências de mídia são apenas metadados locais. M4 permanece `[ ]` até existir sincronização pelo transporte.
- Risco: sem um cursor/ack de transporte, a atualização entre participantes não deve ser apresentada como funcional; M3 remoto também continua dependente de M5.

### Próximo passo permitido

- **M5 — Sinalização LAN:** definir oferta/resposta ICE/SDP e estados de conexão usando o laboratório LAN existente, sem declarar WebRTC funcional antes de evidência. Depois integrar esse transporte aos eventos M4 e à transferência M3.

## Registro de M5 — Contrato puro de sinalização LAN (CONCLUÍDO; marco [ ])

**Data:** 2026-08-29 · **Executado por:** Codex · **Workspace:** `C:\Projetos\reuni`.

- `src/media/lanSignaling.ts` implementa a máquina de estados local para sessões LAN: `idle`, `offering`, `answering`, `connected`, `reconnecting`, `timed-out`, `closed` e `error`.
- O contrato valida identidade, SDP com limite de tamanho, oferta/resposta, candidatos ICE com deduplicação e limite, timeout configurável, reconexão explícita e encerramento idempotente.
- `tests/lanSignaling.test.ts` adiciona 9 testes cobrindo o fluxo offer/answer, respostas, limites, ICE, timeout, reconexão e estados de erro/encerramento.
- Evidência: `npm test -- --run` passou com **100 testes em 13 arquivos**; `npm run build` passou com `tsc` e `vite build`.
- Limitação: este contrato não abre sockets, não cria `RTCPeerConnection` e não comprova conectividade física. M5 permanece `[ ]` até a integração com presença/sinalização LAN real e evidência em duas máquinas.
- Risco: SDP/ICE devem ser transportados apenas por um canal autenticado/validado da sala; não usar strings de teste como conectividade real.

### Próximo passo permitido

- Integrar o contrato a um transporte LAN explícito, mantendo estados de permissão/erro/timeout. Depois conectar a sessão WebRTC às faixas de áudio, webcam e tela; nenhuma conectividade deve ser declarada sem teste real.

## Registro de M6 — Contrato de captura e limites de mídia (CONCLUÍDO; marco [ ])

**Data:** 2026-08-29 · **Executado por:** Codex · **Workspace:** `C:\Projetos\reuni`.

- `src/media/capture.ts` define os presets `1920x1080` a 15 fps e `1280x720` a 30 fps, além de separar `getUserMedia` para câmera/microfone e `getDisplayMedia` para tela.
- A máquina de estados explicita solicitação de permissão, permissão recusada, conexão, ativo, encerrado e erro; pedidos de captura usam o dispositivo fornecido pelo ambiente e não inventam disponibilidade.
- `tests/capture.test.ts` adiciona 7 testes para presets, constraints, transições de estado e roteamento dos adaptadores de dispositivo.
- Evidência: `npm test -- --run` passou com **107 testes em 14 arquivos**; `npm run build` passou com `tsc` e `vite build`.
- Limitação: esta subentrega ainda não publica tracks, não cria `RTCPeerConnection` e não comprova câmera/microfone/tela em dispositivo físico. M6 permanece `[ ]`.
- Risco: `getDisplayMedia` e `getUserMedia` dependem de permissão do usuário e contexto Electron/HTTPS; os limites são máximos solicitados, não garantia de capacidade do dispositivo.

### Próximo passo permitido

- Integrar captura à sessão WebRTC LAN e à UI de estados, iniciando por uma ação explícita do usuário. Registrar sucesso, recusa, encerramento e erro sem fabricar participantes ou mídia remota.

## Registro de M6/M7 — Captura local integrada à sala (CONCLUÍDA; marcos [ ])

**Data:** 2026-08-29 · **Executado por:** Codex · **Workspace:** `C:\Projetos\reuni`.

- `src/App.tsx` passou a oferecer ações explícitas para captura de webcam, microfone e tela. O preview de vídeo ocupa o palco principal; a coluna lateral mantém qualidade, estado e encerramento.
- A faixa de tela é observada para refletir encerramento pelo sistema. Recusa de permissão, ausência de API e erros do dispositivo aparecem como erro, sem inventar mídia.
- `src/styles.css` mantém o palco dominante e adiciona preview responsivo; `src/media/capture.ts` concentra constraints e estados.
- Evidência: `npm test -- --run` passou com **107 testes em 14 arquivos**; `npm run build` passou com **21 módulos** e `vite build` concluído.
- Limitação: a captura é local; não há `RTCPeerConnection`, publicação de tracks, áudio/vídeo remoto nem teste físico de webcam/microfone/tela nesta execução. M6 e M7 permanecem `[ ]`.
- Risco: permissões e capacidades dependem do Electron/dispositivo; Full HD/15 fps e 720p/30 fps são limites máximos solicitados, não garantia do hardware.

### Próximo passo permitido

- Integrar `LanSignalSession` a um adaptador WebRTC real, adicionar publicação/recepção de tracks e só então validar em duas máquinas LAN. Manter o preview local funcionando durante a integração.

### Registro de M4 — Envelope incremental por sala (CONCLUÍDO; marco [ ])

**Data:** 2026-08-29 · **Executado por:** Codex · **Workspace:** `C:\Projetos\reuni`.

- `src/storage/channelStore.ts` agora define `ChannelSyncEnvelope`, `createChannelSyncEnvelope` e `applyChannelSyncEnvelope`. O envelope envia somente canais da sala, filtra eventos já conhecidos e aplica tombstones/novos eventos por merge idempotente.
- O adaptador rejeita sala incompatível, versão desconhecida, canal de outra sala e evento fora dos canais anunciados. Ele permanece neutro: não abre socket, não anuncia presença e não afirma sincronização LAN.
- `tests/channelStore.test.ts` adiciona cobertura para filtragem incremental, tombstone idempotente e rejeição de envelope inconsistente.
- Evidência: antes da alteração, `npm test -- --run` passou com **112 testes em 14 arquivos**; após a alteração, `npm test -- --run` passou com **115 testes em 14 arquivos** e `npm run build` passou com `tsc` + `vite build` em **21 módulos**.
- Limitação: o envelope ainda precisa de transporte real e validação de participante; M4 permanece `[ ]` até observar sincronização entre cópias em instâncias distintas.
- Risco: não exibir os eventos do envelope como distribuídos antes de existir transporte funcional; M3 remoto também continua pendente.

### Próximo passo permitido

- **M5 — Sinalização LAN:** integrar os envelopes a um transporte LAN explícito, preservando limites e estados de timeout/erro. A presença, sincronização e transferência remota só serão declaradas após evidência real.

### Registro de M4 — Persistência de envelope validado (CONCLUÍDO; marco [ ])

**Data:** 2026-08-29 · **Executado por:** Codex · **Workspace:** `C:\Projetos\reuni`.

- `ChannelStore.sync` aplica `applyChannelSyncEnvelope` antes de persistir a cópia local. Assim, envelope de sala/versão/canais inválidos não alcança o armazenamento; a cópia continua isolada por perfil e sala.
- `tests/channelStore.test.ts` cobre a persistência do envelope validado em uma cópia destinatária local, sem transformar o teste em prova de rede.
- Evidência: antes da alteração, `npm test -- --run` passou com **115 testes em 14 arquivos**; após a alteração, `npm test -- --run` passou com **116 testes em 14 arquivos** e `npm run build` passou com `tsc` + `vite build` em **21 módulos**.
- Limitação: a integração ainda recebe dados somente por chamada local; não há socket, presença, autenticação de participante ou sincronização observada entre máquinas. M4 permanece `[ ]`.
- Risco: não chamar `sync` com dados vindos de fonte não validada; o transporte futuro deve preservar o envelope e os limites atuais.

### Próximo passo permitido

- **M5 — Sinalização LAN:** integrar o canal de transporte explícito aos envelopes, mantendo estados de timeout/erro e validação da sala antes de persistir.

### Registro de M5 — Mensagens de sinalização LAN (CONCLUÍDO; marco [ ])

**Data:** 2026-08-29 · **Executado por:** Codex · **Workspace:** `C:\Projetos\reuni`.

- `electron/network/protocol.ts` agora define `LanSignalMessage` versionada para oferta, resposta e ICE, sempre com sala, sessão, remetente e destinatário explícitos. O parser aplica limites de SDP/candidato e rejeita identidade igual, payload malformado e índices ICE inválidos.
- `tests/protocol.test.ts` cobre round-trip de oferta, ICE e rejeições de limite/identidade.
- Evidência: antes da alteração, `npm test -- --run` passou com **116 testes em 14 arquivos**; após a alteração, `npm test -- --run` passou com **118 testes em 14 arquivos** e `npm run build` passou com `tsc` + `vite build` em **21 módulos**.
- Limitação: são mensagens e validações de protocolo; ainda não há socket de sinalização, roteamento por presença, autenticação de participante ou conectividade física. M5 permanece `[ ]`.
- Risco: não usar o parser como prova de entrega LAN; o transporte deve verificar sala, destinatário e origem antes de encaminhar.

### Próximo passo permitido

- Integrar `LanSignalMessage` ao transporte LAN explícito, emitindo estados de timeout/erro e ligando depois os envelopes de M4/M3; declarar conectividade somente após observação real em duas instâncias.

### Registro de M5 — Transporte UDP unicast local (CONCLUÍDO; marco [ ])

**Data:** 2026-08-29 · **Executado por:** Codex · **Workspace:** `C:\Projetos\reuni`.

- `electron/network/signalTransport.ts` adiciona `LanSignalTransport`: bind UDP explícito, porta efêmera ou configurada, envio unicast para endereço/porta informados, filtragem por sala e destinatário, rejeição de remetente incompatível e encerramento idempotente.
- `tests/signalTransport.test.ts` executa duas instâncias UDP em `127.0.0.1`, verifica entrega de oferta ao destinatário e verifica descarte de sala/destinatário incompatíveis.
- Evidência: antes da alteração, `npm test -- --run` passou com **118 testes em 14 arquivos**; após a correção da expectativa síncrona e da sala de teste, `npm test -- --run` passou com **120 testes em 15 arquivos** e `npm run build` passou com `tsc` + `vite build` em **21 módulos**. `git diff --check` não apontou erros.
- Limitação: loopback automatizado não é validação física de LAN; ainda falta integrar o transporte ao estado de presença, ao `LanSignalSession` e aos envelopes de M4/M3.
- Risco: não apresentar o teste `127.0.0.1` como descoberta ou conectividade entre máquinas; a integração deve validar origem, destinatário, sala e estados de erro/timeout.

### Próximo passo permitido

- Integrar `LanSignalTransport` à sessão de sinalização e ao ciclo de vida de presença, começando pelo fluxo local e mantendo a validação em duas máquinas como **PENDENTE** até haver evidência real.

### Registro de M5 — Ponte sessão ↔ transporte (CONCLUÍDA; marco [ ])

**Data:** 2026-08-29 · **Executado por:** Codex · **Workspace:** `C:\Projetos\reuni`.

- `electron/network/signalSessionBridge.ts` converte a descrição/candidato local em `LanSignalMessage` e aplica mensagens recebidas à `LanSignalSession` somente quando sala, sessão e identidades coincidirem. Oferta, resposta e ICE usam os estados e limites já existentes.
- `tests/signalSessionBridge.test.ts` cobre oferta → resposta → conectado, candidato remoto, rejeição de sessão incompatível e ausência de descrição local.
- Evidência: antes da alteração, `npm test -- --run` passou com **120 testes em 15 arquivos**; após a alteração, `npm test -- --run` passou com **124 testes em 16 arquivos** e `npm run build` passou com `tsc` + `vite build` em **21 módulos**.
- Limitação: a ponte e o transporte UDP local ainda não estão ligados à UI/presença nem comprovam LAN entre máquinas; não há publicação WebRTC ou mídia remota.
- Risco: mensagens recebidas precisam continuar passando pelo parser e pelo filtro de sessão antes de mudar estado; não tratar loopback como conectividade física.

### Próximo passo permitido

- Integrar a ponte ao ciclo de vida do transporte e presença LAN, expondo estados de erro/timeout de forma honesta; depois conectar os envelopes de M4/M3.

### Registro de M5 — Porta de sinalização no anúncio de presença (CONCLUÍDA; marco [ ])

**Data:** 2026-08-29 · **Executado por:** Codex · **Workspace:** `C:\Projetos\reuni`.

- `PresenceMessage`/`PresenceOptions` agora aceitam `signalPort` opcional, validado entre 1 e 65535; `PresenceRegistry` preserva essa porta no participante descoberto. O anúncio continua compatível quando a porta não é informada.
- `electron/main/index.ts` repassa a porta anunciada ao `PresenceManager`, preparando o uso da porta efetiva do `LanSignalTransport`.
- `tests/presence.test.ts` e `tests/protocol.test.ts` cobrem preservação e rejeição de porta inválida.
- Evidência: antes da alteração, `npm test -- --run` passou com **124 testes em 16 arquivos**; após a alteração, `npm test -- --run` passou com **125 testes em 16 arquivos** e `npm run build` passou com `tsc` + `vite build` em **21 módulos**.
- Limitação: esta fatia só anuncia metadado de endpoint; a UI ainda não inicia o transporte junto da presença e não houve teste em duas máquinas. Não declarar descoberta ou sinalização física por causa desse campo.
- Risco: não enviar para `signalPort` até confirmar que há transporte escutando nessa porta; manter o caminho de presença separado e o filtro de sala/destinatário.

### Próximo passo permitido

- Integrar o ciclo de vida do `LanSignalTransport` ao início/parada da presença, usando a porta efetivamente escutada e propagando erros/timeout; depois conectar a ponte de sessão.

### Registro de M5 — Ciclo de vida presença ↔ transporte (CONCLUÍDO; marco [ ])

**Data:** 2026-08-29 08:06 (BRT) · **Executado por:** Codex · **Workspace:** `C:\Projetos\reuni`.

- `electron/network/presence.ts` agora inicia `LanSignalTransport` quando `signalPort` é configurada, impede colisão com a porta de presença, encaminha mensagens filtradas ao callback `onSignalMessage` e expõe `sendSignal` para o próximo adaptador de sessão. `stop()` encerra o transporte junto com o socket de presença.
- `tests/presence.test.ts` adiciona o ciclo local de bind, recebimento de uma oferta de sinalização e encerramento do transporte. O teste usa somente `127.0.0.1` e não representa duas máquinas.
- Evidência antes da alteração: `npm test -- --run` passou com **125 testes em 16 arquivos**. Evidência depois: `npm test -- --run` passou com **126 testes em 16 arquivos**; `npm run build` passou com `tsc` + `vite build` em **21 módulos**; `git diff --check` não apontou erros de whitespace (apenas avisos normais de conversão LF/CRLF do checkout).
- Limitação: o transporte continua sem sessão WebRTC/ICE funcional na UI e sem validação física entre computadores; o teste local não comprova descoberta, conectividade LAN ou mídia remota. M5 permanece `[ ]`.
- Risco: `sendSignal` só deve ser chamado com a sessão, sala, identidade e porta do participante validadas; o callback não deve tratar recebimento loopback como conexão estabelecida.

### Próximo passo permitido

- Conectar `onSignalMessage`/`sendSignal` à ponte `LanSignalSession`, mantendo estados de erro/timeout explícitos; depois integrar os envelopes de M4 e a transferência de M3. A validação em duas máquinas continua **PENDENTE** e não deve ser inventada.

### Registro de M3 — Transporte TCP enquadrado (CONCLUÍDO; marco [ ])

**Data:** 2026-08-29 08:17 (BRT) · **Executado por:** Codex · **Workspace:** `C:\Projetos\reuni`.

- `electron/network/fileTransferTransport.ts` adiciona `LanFileTransferTransport` para frames TCP de manifesto, bloco e cancelamento. O transporte valida sala, remetente, destinatário, nomes, tamanho máximo, chunk, base64, framing e porta; `sendTransfer` mantém uma conexão por transferência, aceita `AbortSignal` e reporta progresso.
- `tests/fileTransferTransport.test.ts` cobre round-trip de frame, rejeição de identidade/limite, envio de manifesto + bloco e filtragem de sala. O teste usa somente `127.0.0.1`.
- Evidência antes da alteração: `npm test -- --run` passou com **126 testes em 16 arquivos**. Evidência depois: `npm test -- --run` passou com **129 testes em 17 arquivos**; `npm run build` passou com `tsc` + `vite build` em **21 módulos**; `git diff --check` não apontou erros de whitespace (somente avisos normais LF/CRLF).
- Limitação: o transporte ainda não está ligado à seleção/persistência de arquivos na UI nem ao `TransferAssembler` no destinatário; loopback não comprova LAN entre máquinas, autenticação, cancelamento físico ou limpeza de temporários. M3 permanece `[ ]`.
- Risco: frames recebidos devem ser entregues ao `TransferAssembler` somente após validação de manifesto, origem, sala, destinatário e autorização; não exibir envio/recebimento remoto como concluído com base neste teste local.

### Próximo passo permitido

- Integrar o transporte TCP à camada de arquivos e ao `TransferAssembler`, mantendo jobs canceláveis, limpeza confinada à raiz temporária e estados explícitos. Depois executar transferência real em duas máquinas para registrar envio, recebimento, progresso, cancelamento e limpeza; até lá M3 permanece **PENDENTE**.

### Registro de M3 — Receptor TCP ligado ao assembler (CONCLUÍDO; marco [ ])

**Data:** 2026-08-29 08:30 (BRT) · **Executado por:** Codex · **Workspace:** `C:\Projetos\reuni`.

- `electron/network/fileTransferReceiver.ts` adiciona `FileTransferReceiver`, que valida novamente os frames recebidos, vincula manifesto e blocos ao `TransferAssembler`, mantém progresso monotônico, aceita duplicação idêntica, rejeita conflitos, limita transferências simultâneas e trata cancelamento por remetente autorizado.
- `tests/fileTransferReceiver.test.ts` cobre reconstituição idempotente, progresso fora de ordem, callback de conclusão, cancelamento, conflito, manifesto ausente e integração `LanFileTransferTransport` → receptor → assembler em loopback.
- `src/storage/sharedTransfer.ts` expõe uma fotografia somente leitura do assembler para consulta sem inserir blocos fictícios.
- Evidência antes da alteração: `npm test -- --run` passou com **129 testes em 17 arquivos**. Evidência depois: `npm test -- --run` passou com **132 testes em 18 arquivos**; `npm run build` passou com `tsc` + `vite build` em **21 módulos**; `git diff --check` não apontou erros de whitespace (somente avisos normais LF/CRLF).
- Limitação: o receptor ainda não grava o payload em diretório temporário nem está exposto à UI/IPC; os testes usam somente `127.0.0.1` e não comprovam transferência entre máquinas, autorização real ou limpeza física.
- Risco: a aplicação deve autorizar o remetente e o caminho de destino antes de persistir `CompletedTransfer.payload`; manter limite de transferências e descartar o estado com `forget` após limpeza confirmada.

### Próximo passo permitido

- Integrar `FileTransferReceiver` ao destino temporário controlado e à camada IPC/UI de Arquivos, com gravação atômica, cancelamento e limpeza confinada à raiz. Depois executar envio/recebimento/cancelamento em duas máquinas; até essa evidência M3 permanece **PENDENTE**.

### Registro de M3 — Persistência temporária atômica (CONCLUÍDO; marco [ ])

**Data:** 2026-08-29 08:38 (BRT) · **Executado por:** Codex · **Workspace:** `C:\Projetos\reuni`.

- `electron/network/fileTransferPersistence.ts` adiciona persistência do `CompletedTransfer` em raiz temporária absoluta, validando manifesto/payload, usando arquivo `.part` com criação exclusiva e rename atômico, evitando sobrescrita incompatível e permitindo repetição idempotente do mesmo arquivo.
- `src/storage/sharedTransfer.ts` sanitiza o identificador do job usado no nome temporário e reconhece raízes terminadas em `\\`, mantendo o caminho confinado.
- `tests/fileTransferPersistence.test.ts` cobre gravação, leitura, idempotência, raiz relativa, payload incompatível, conflito e sanitização de caminho.
- Evidência antes da alteração: `npm test -- --run` passou com **132 testes em 18 arquivos**. Evidência depois: `npm test -- --run` passou com **135 testes em 19 arquivos**; `npm run build` passou com `tsc` + `vite build` em **21 módulos**; `git diff --check` não apontou erros de whitespace (somente avisos normais LF/CRLF).
- Limitação: a persistência ainda não está conectada ao callback do receptor na aplicação nem exposta por IPC/UI; os testes são locais e não comprovam transferência entre máquinas, autorização de sala ou limpeza após uso real.
- Risco: somente persistir depois de autorizar o remetente e o destino; chamar a limpeza após a confirmação de consumo e manter arquivos `.part` confinados à raiz temporária.

### Próximo passo permitido

- Integrar o receptor/persistência ao processo Electron e à aba Arquivos por IPC, sem permitir caminho de destino arbitrário. Depois executar o fluxo em duas máquinas e registrar envio, recebimento, progresso, cancelamento e limpeza; até lá M3 permanece **PENDENTE**.

### Registro complementar — Instruções internas de roteiros e imagens (CONCLUÍDO; M3 permanece [ ])

**Data:** 2026-08-29 08:42 (BRT) · **Executado por:** Codex · **Workspace:** `C:\Projetos\reuni`.

- Criada a pasta versionável `dist-electron/interno/` com `INSTRUCOES_CODEX_ROTEIROS_E_IMAGENS.md`, contendo o processo para inventariar evidências, escrever os roteiros dos vídeos 1, 2 e 3, classificar estados (implementado, teste local, pendente, bloqueado e conceito) e preparar imagens reais ou conceituais sem fabricar dados.
- `.gitignore` agora reabre somente `dist-electron/interno/**`; `package.json` preserva essa pasta no `npm run clean`, removendo apenas `dist-electron/electron` e `dist-electron/src` antes da recompilação.
- Evidência: `npm test -- --run` passou com **135 testes em 19 arquivos**; `npm run build` passou com `tsc` + `vite build` em **21 módulos**; a instrução continuou presente após o build; `git diff --check` não apontou erros de whitespace (somente avisos normais LF/CRLF).
- Limitação: os roteiros e imagens dos vídeos 1, 2 e 3 ainda não foram produzidos nesta execução; a instrução aguarda execução do outro Codex e revisão do proprietário. Nenhum vídeo foi editado ou publicado.
- Risco: `dist-electron` continua sendo saída de compilação; somente a exceção `interno` deve ser versionada. Não colocar binários, credenciais, dados pessoais ou temporários nessa pasta.

### Próximo passo permitido

- O outro Codex pode ler `dist-electron/interno/INSTRUCOES_CODEX_ROTEIROS_E_IMAGENS.md` e criar inventário, roteiros e mapas de imagens em uma branch própria, sem alterar o código. A fila técnica permanece em M3: integrar persistência ao IPC/UI e depois validar a transferência em duas máquinas.

### Registro de M3 — Sessão de recebimento e persistência (CONCLUÍDO; marco [ ])

**Data:** 2026-08-29 08:53 (BRT) · **Executado por:** Codex · **Workspace:** `C:\Projetos\reuni`.

- Criado `electron/network/fileTransferSession.ts`, uma camada de sessão que conecta `FileTransferReceiver` a `persistCompletedTransfer`. Ela mantém estados explícitos de recebimento, persistência, conclusão, cancelamento e erro, expõe progresso e aguarda a persistência concluída sem aceitar caminho de destino vindo da UI.
- Criado `tests/fileTransferSession.test.ts`, cobrindo persistência do payload em raiz temporária absoluta e rejeição de raiz relativa.
- Evidência: teste focado passou com **2 testes**; suíte completa `npm test -- --run` passou com **137 testes em 20 arquivos**; `npm run build` passou com `tsc` + `vite build` em **21 módulos**; `git diff --check` não apontou erros de whitespace (somente avisos normais LF/CRLF).
- Limitação: a sessão ainda precisa ser instanciada e alimentada pelo transporte TCP no ciclo de vida do Electron, além de ser exposta por IPC/UI. Os testes continuam locais e não comprovam transferência entre máquinas.
- Risco: persistir somente frames aceitos pelo receptor e manter a raiz temporária definida pelo processo principal; não transformar frames ou caminhos fornecidos pela interface em autorização de escrita.

### Próximo passo permitido

- Integrar `FileTransferSession` ao processo Electron e à aba Arquivos por IPC, mantendo o destino temporário controlado e exibindo estados honestos. Depois executar envio, recebimento, cancelamento e limpeza em duas máquinas; até essa evidência, M3 permanece **PENDENTE**.

### Registro de M3 — Estado de recebimentos exposto por IPC/UI (CONCLUÍDO; marco [ ])

**Data:** 2026-08-29 09:03 (BRT) · **Executado por:** Codex · **Workspace:** `C:\Projetos\reuni`.

- `electron/main/index.ts` agora cria uma `FileTransferSession` após iniciar a presença da sala, usando uma raiz temporária definida pelo processo principal, e expõe consultas/remoção de registros por `shared:list-transfers` e `shared:forget-transfer`.
- `electron/preload/index.ts` e `src/types/network.ts` adicionam a API tipada de fotografias de transferência; eventos `file-transfer` propagam progresso e estados sem aceitar caminho de destino do renderer.
- `src/App.tsx` passou a consultar os recebimentos na aba Arquivos, atualizar a lista, exibir estado/progresso/caminho persistido e remover o registro apenas após estado terminal. A interface informa que o transporte remoto ainda não foi validado.
- Evidência: `npm test -- --run` passou com **137 testes em 20 arquivos**; `npm run build` passou com `tsc` + `vite build` em **21 módulos**; `git diff --check` não apontou erros de whitespace (somente avisos normais LF/CRLF).
- Limitação: a sessão ainda não é alimentada por um socket TCP iniciado/anunciado no ciclo de presença; portanto não há envio/recebimento remoto nem validação entre máquinas nesta fatia.
- Risco: manter `shared:forget-transfer` como descarte de estado, não como limpeza automática de arquivo persistido, até existir confirmação explícita de consumo e política de retenção.

### Próximo passo permitido

- Integrar `LanFileTransferTransport` ao ciclo de presença/sessão com porta e autorização de participante, mantendo a raiz temporária controlada. Depois validar envio, recebimento, progresso, cancelamento e limpeza em duas máquinas; até essa evidência, M3 permanece **PENDENTE**.

### Registro de M3 — Listener TCP anunciado na presença (CONCLUÍDO; marco [ ])

**Data:** 2026-08-29 09:11 (BRT) · **Executado por:** Codex · **Workspace:** `C:\Projetos\reuni`.

- `FileTransferSession` agora pode iniciar/parar um `LanFileTransferTransport` controlado, encaminhando frames recebidos ao receptor e expondo a porta efetiva escutada.
- `PresenceMessage` e `PresenceParticipant` passam a aceitar `fileTransferPort`; `PresenceManager.setFileTransferPort` reanuncia a presença somente depois de o listener TCP estar ativo. O processo principal cria/encerra esse listener junto da presença e registra erros de transporte.
- A aba Arquivos continua mostrando somente snapshots por IPC/UI e sem aceitar caminho de destino do renderer. Nenhum participante, recebimento ou conectividade é marcado como real sem frames observados.
- `tests/fileTransferSession.test.ts`, `tests/protocol.test.ts` e `tests/presence.test.ts` cobrem listener efêmero, porta anunciada e rejeição de porta inválida.
- Evidência: `npm test -- --run` passou com **139 testes em 20 arquivos**; `npm run build` passou com `tsc` + `vite build` em **21 módulos**; `git diff --check` não apontou erros de whitespace (somente avisos normais LF/CRLF).
- Limitação: ainda não existe ação de envio na UI nem autorização/seleção de participante para iniciar um envio; o listener usa loopback nos testes e não comprova LAN entre máquinas.
- Risco: a porta anunciada só deve ser usada após validação de sala, identidade, endereço e autorização do participante; não tratar a porta como prova de conexão ou de transferência.

### Próximo passo permitido

- Adicionar o contrato de envio controlado para um participante descoberto, usando arquivo já listado e limites atuais, e exercitar o fluxo local ponta a ponta. Depois validar em duas máquinas, incluindo cancelamento e limpeza; até essa evidência, M3 permanece **PENDENTE**.

### Registro de M3 — Envio controlado de arquivo listado (CONCLUÍDO; marco [ ])

**Data:** 2026-08-29 09:21 (BRT) · **Executado por:** Codex · **Workspace:** `C:\Projetos\reuni`.

- `FileTransferSession.sendFile` agora lê somente um arquivo regular já validado dentro da raiz compartilhada, cria manifesto/blocos limitados e envia ao endpoint anunciado do participante via `LanFileTransferTransport`. Caminhos absolutos, diretórios, links simbólicos, nomes inválidos, tamanhos acima do limite e destinos iguais são rejeitados.
- O processo principal mantém a raiz escolhida pelo seletor, exige que o arquivo tenha sido listado nesta sessão, resolve o participante pela presença real e usa somente o `fileTransferPort` anunciado; revogar o diretório invalida a raiz e a lista de arquivos.
- A aba Arquivos ganhou seleção de participante descoberto e ação explícita de envio por arquivo. O estado do envio permanece visível, mas não é apresentado como prova de LAN sem validação externa.
- `tests/fileTransferSession.test.ts` cobre envio ponta a ponta em loopback entre sessões, incluindo persistência no receptor; protocolo e presença cobrem a porta anunciada.
- Evidência: `npm test -- --run` passou com **140 testes em 20 arquivos**; `npm run build` passou com `tsc` + `vite build` em **21 módulos**; `git diff --check` não apontou erros de whitespace (somente avisos normais LF/CRLF).
- Limitação: o teste ponta a ponta usa `127.0.0.1`; não comprova duas máquinas, autorização física de participante, firewall, cancelamento físico ou limpeza após consumo.
- Risco: o endpoint deve continuar vindo exclusivamente da presença da mesma sala; não aceitar endereço/porta fornecidos pela UI e não remover arquivo persistido automaticamente ao descartar o registro.

### Próximo passo permitido

- Validar o fluxo em duas máquinas na mesma LAN, registrando descoberta, envio, recebimento, progresso, cancelamento e limpeza. Se essa validação ficar indisponível, o desenvolvimento independente pode seguir para hardening/documentação de M3, mas o marco permanece **PENDENTE** até evidência real.

### Registro de M3 — Envio assíncrono e cancelável (CONCLUÍDO; marco [ ])

**Data:** 2026-08-29 09:29 (BRT) · **Executado por:** Codex · **Workspace:** `C:\Projetos\reuni`.

- `FileTransferSession` agora separa preparação e execução do envio: `startSendFile` retorna o job em estado `sending`, emite progresso, `waitForSend` aguarda o estado terminal e `cancelSend` usa `AbortController` para interromper a operação. `stopTransport` também cancela envios ativos.
- A API IPC/preload adiciona `shared:cancel-transfer`; a aba Arquivos exibe o botão **Cancelar** durante o envio e mantém estados terminais para consulta/revisão.
- O teste ponta a ponta foi ajustado para validar o fluxo assíncrono: job `sending` → `completed` e persistência no receptor.
- Evidência: `npm test -- --run` passou com **140 testes em 20 arquivos**; `npm run build` passou com `tsc` + `vite build` em **21 módulos**; `git diff --check` não apontou erros de whitespace (somente avisos normais LF/CRLF).
- Limitação: a interrupção foi validada no contrato local; não houve cancelamento entre duas máquinas, nem confirmação de limpeza de arquivos após consumo.
- Risco: cancelar deve remover o job da lista somente após o socket encerrar; a limpeza do arquivo persistido continua separada e explícita para evitar perda de dados.

### Próximo passo permitido

- Adicionar política explícita de limpeza/consumo para temporários concluídos e validar o fluxo completo em duas máquinas na mesma LAN. M3 permanece **PENDENTE** até a evidência física; não avançar para M4 enquanto esse marco estiver pendente.

### Registro de M3 — Consumo explícito e limpeza controlada (CONCLUÍDO; marco [ ])

**Data:** 2026-08-29 09:39 (BRT) · **Executado por:** Codex · **Workspace:** `C:\Projetos\reuni`.

- `FileTransferSession.consume` agora permite consumir somente um recebimento `completed` com arquivo persistido sob a raiz temporária controlada; verifica confinamento, arquivo regular e remove o arquivo e eventual fragmento `.part` antes de esquecer o registro.
- A API IPC/preload e a aba Arquivos expõem a ação explícita **Consumir e limpar**. O renderer não fornece caminho: envia apenas o `jobId` validado pelo processo principal.
- `tests/fileTransferSession.test.ts` cobre a limpeza do arquivo persistido no recebimento unitário e no fluxo ponta a ponta local.
- Evidência: `npm test -- --run tests/fileTransferSession.test.ts` passou com **4 testes**; suíte completa passou com **140 testes em 20 arquivos**; `npm run build` passou com `tsc` + `vite build` em **21 módulos**; `git diff --check` não apontou erros de whitespace (somente avisos normais LF/CRLF).
- Limitação: limpeza, envio e recebimento continuam validados somente em loopback/local; não houve evidência em duas máquinas, nem validação física de LAN, firewall ou cancelamento remoto.
- Risco: consumo é deliberado e destrutivo para o arquivo temporário recebido; o registro só desaparece após a remoção bem-sucedida, preservando o arquivo em caso de falha.

### Próximo passo permitido

- Validar em duas máquinas na mesma LAN o fluxo completo de descoberta, envio, recebimento, progresso, cancelamento e consumo/limpeza. Até essa evidência física, M3 permanece **PENDENTE** e M4 não deve iniciar.

### Registro de M3 — Hardening do contrato de consumo (CONCLUÍDO; marco [ ])

**Data:** 2026-08-29 09:47 (BRT) · **Executado por:** Codex · **Workspace:** `C:\Projetos\reuni`.

- `tests/fileTransferSession.test.ts` agora confirma que o consumo remove também um fragmento `.part` remanescente e que um snapshot de envio do remetente não pode ser consumido nem apagar o arquivo de origem.
- A regra permanece deliberada: somente o recebimento persistido, concluído e localizado sob a raiz temporária controlada pode ser limpo pela ação explícita da aba Arquivos.
- Evidência: teste focado passou com **4 testes**; suíte completa passou com **140 testes em 20 arquivos**; `npm run build` passou com `tsc` + `vite build` em **21 módulos**; `git diff --check` não apontou erros de whitespace (somente avisos normais LF/CRLF).
- Limitação: os testes continuam locais/loopback e não demonstram presença, firewall, progresso, cancelamento ou limpeza entre duas máquinas.
- Risco: não usar `Remover registro` como sinônimo de consumo; o arquivo só deve ser apagado pela ação **Consumir e limpar** após recebimento concluído.

### Próximo passo permitido

- Validar o fluxo completo em duas máquinas na mesma LAN, registrando descoberta, envio, recebimento, progresso, cancelamento e consumo/limpeza. Até a evidência física, M3 permanece **PENDENTE** e M4 não deve iniciar.

### Registro de M3 — Runbook para validação física EXP-004 (CONCLUÍDO; marco [ ])

**Data:** 2026-08-29 09:54 (BRT) · **Executado por:** Codex · **Workspace:** `C:\Projetos\reuni`.

- Criado `docs/EXP-004_TRANSFERENCIA_LAN.md` com preparação para dois computadores, uso do mesmo `roomId`, seleção explícita de pasta/arquivo, registro de presença e porta anunciada, envio, progresso, cancelamento, recebimento, consumo e limpeza.
- O runbook exige preencher somente dados observados e mantém **PENDENTE** quando não houver uma segunda máquina; loopback, listener ativo e porta anunciada não são tratados como prova de conectividade.
- Evidência: arquivo presente no checkout; `git diff --check` sem erros de whitespace (avisos normais LF/CRLF). A suíte e o build permanecem verdes após a última alteração de testes: **140 testes em 20 arquivos** e **21 módulos**.
- Limitação: o experimento ainda não foi executado; não há resultado real de LAN, firewall, cancelamento remoto ou limpeza entre máquinas.
- Risco: registros sem IPv4, participante, horários e estados observados não podem ser usados como evidência do M3.

### Próximo passo permitido

- Executar o EXP-004 entre duas máquinas na mesma LAN e preencher o registro real. Até essa evidência física, M3 permanece **PENDENTE** e M4 não deve iniciar.
