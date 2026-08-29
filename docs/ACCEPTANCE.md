# Critérios de aceite — Comunicator P2P

## Base mínima verificável atual

| Área | Aceite objetivo | Evidência atual |
|---|---|---|
| Build | `npm run build` termina sem erro TypeScript/Vite/Electron | Validado nesta rodada |
| Protocolo | JSON PING válido é aceito e conteúdo arbitrário é rejeitado | `tests/protocol.test.ts` |
| Interfaces | Loopback, IPv4 privado, link-local, unique-local e IPv6 global são classificados | `tests/interfaces.test.ts` |
| LAN local | UDP e TCP completam PING/PONG em loopback com RTT e 0% de perda | `tests/connectivity.test.ts` |
| UPnP | SSDP/SOAP são lidos e o ciclo mapping/listener tem ordem segura | `tests/upnp-parsing.test.ts`, `tests/wan-lifecycle.test.ts` |
| Relatórios | Resultado e logs são exportados localmente, sem envio a serviço externo | `src/App.tsx`, `electron/main/index.ts` |
| Segurança operacional | Host inicia fechado e é parado explicitamente ou no encerramento normal | `electron/network/host.ts`, `electron/main/index.ts` |
| M1 visual | Sala navegável, área compartilhada dominante, lateral recolhível e estados honestos sem participantes fictícios | `src/App.tsx`, `src/styles.css`; inspeção desktop 1280px e estreita 390px |
| M2 contrato | Presença versionada, filtro por sala, saída explícita e expiração após TTL | `electron/network/protocol.ts`, `electron/network/presence.ts`, `tests/protocol.test.ts`, `tests/presence.test.ts` |
| M2 UI/LAN | Usuário inicia/paralisa presença LAN; participantes exibidos vêm somente de anúncios UDP IPv4 observados | `src/App.tsx`, `electron/main/index.ts`, `electron/network/presence.ts`; teste físico ainda pendente |

O estado automatizado desta rodada foi **43 testes passando em 7 arquivos** e build concluído. O teste UDP de loopback cobre recebimento do anúncio; isso ainda não substitui a comunicação entre duas máquinas.

## Aceites físicos ainda necessários

- EXP-001 deve ser executado em duas máquinas na mesma LAN para UDP e TCP; registrar PONG, RTT, perda, firewall observado e relatórios em `docs/EXPERIMENTS.md`.
- EXP-002 só pode ser marcado como sucesso se houver IPv6 global real nas duas pontas e PONG; `fe80:` e `fc00::/7` não substituem esse requisito.
- EXP-003 deve separar mapping criado de conectividade confirmada; o segundo cliente precisa estar em outra rede e o log do Host precisa observar uma origem externa.
- Falha sem PONG deve permanecer como falha observada, sem atribuir causa específica sem evidência.
- Presença só pode ser marcada como validada após duas máquinas reais na mesma LAN exibirem o mesmo participante/sala e uma delas desaparecer após saída ou expiração.

## Aceites para a evolução da sala

Antes de adicionar comunicação de sala, cada marco deve cumprir:

1. O laboratório existente continua iniciando, testando e exportando relatórios.
2. Estados vazios não exibem participantes, mensagens ou conectividade inventados.
3. O caminho de conexão mostrado ao usuário informa o que foi observado e o que ainda não foi testado.
4. Uma mensagem só é considerada entregue quando houver confirmação do endpoint definido no contrato.
5. Em compartilhamento de tela, a área compartilhada é maior que a coluna lateral em desktop; em janela estreita, continua legível e a lateral pode recolher.
6. Áudio, vídeo e tela têm estados explícitos de permissão negada, indisponível, conectando, ativo e encerrado.
7. Testes que exigem duas máquinas ou APIs de mídia são marcados como físicos/integração; não são simulados como prova de P2P.

## Checklist de entrega para o Kilo Code

- [x] inspecionar arquivos e alterações existentes;
- [x] escolher um único marco pequeno;
- [x] implementar sem apagar o laboratório;
- [x] rodar `npm test` e `npm run build`;
- [x] atualizar arquitetura, aceite ou experimento afetado;
- [x] anotar limitações e teste físico pendente;
- [x] implementar M2 sem adicionar mensagens ou mídia;
- [x] não publicar, fazer push ou gerar afirmação de suporte não validado.
