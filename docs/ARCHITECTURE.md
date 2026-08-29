# Arquitetura e próximos marcos — Comunicator P2P

## Estado desta base

O executável atual é a base mínima verificável do Comunicator P2P: ele oferece um shell visual de sala, descoberta explícita de presença LAN IPv4 e um laboratório desktop que lista interfaces, abre um listener escolhido pelo usuário e mede PING/PONG direto por UDP ou TCP. Também contém o experimento opcional de IPv4 WAN via UPnP IGD. A sala ainda não transporta mensagens ou mídia.

O shell apresenta sala, área dominante de compartilhamento e lateral compacta. A presença M2 é funcional somente como anúncio/observação na LAN; mensagem, áudio, vídeo e compartilhamento real permanecem planejados. Estados vazios e controles indisponíveis não são tratados como comunicação implementada.

## Limites técnicos confirmados

```text
React/Vite (renderer)
        │ API tipada via contextBridge + IPC
Electron main
   ├── network: interfaces, presença LAN UDP, Host UDP/TCP, Cliente PING/PONG, métricas e logs
   └── connectivity: gateway, descoberta UPnP, mapping e Host WAN
        │
Sistema operacional / roteador local / segundo computador
```

- O renderer não tem `nodeIntegration`; rede, clipboard e arquivos ficam no processo principal.
- O listener só começa após ação explícita e escuta apenas no endereço escolhido.
- O protocolo de diagnóstico aceita somente PING válido e responde PONG correlacionado.
- UPnP é controle local do roteador e não é servidor de sinalização, relay ou prova de acessibilidade externa.
- Presença LAN usa UDP broadcast IPv4 na porta `45822`, exige ação explícita, filtra por `roomId` e remove registros após TTL de 9 segundos. Ela não autentica nem abre um canal de mensagens.
- A definição operacional de “direto” é: os endpoints informados trocaram PING/PONG sem servidor criado pelo projeto. A topologia completa do provedor não é inferida.

## Referências de produto

- Arena A orienta o modelo enxuto de sala, presença e sinais direcionados.
- Arena B orienta workspace, participantes, voz e estados de compartilhamento.
- Base44/NexusConnect orienta a linguagem visual e a hierarquia de uma sala contínua.
- O código e os testes do laboratório continuam sendo a fonte de verdade para conectividade e limites.

## Decisão de layout para compartilhamento de tela

Quando esse recurso for implementado, o conteúdo compartilhado será o workspace principal e ocupará a maior área disponível. Participantes, textos e controles ficarão em uma coluna lateral direita compacta, com recolhimento quando houver pouco espaço. Em janela estreita, a tela compartilhada conserva prioridade de leitura; detalhes secundários podem virar painel recolhível.

Essa decisão é visual e de interação. Ela não afirma que `getDisplayMedia`, transporte de mídia ou sinalização já existam no projeto.

## Sequência incremental para o Kilo Code

1. **M0 — preservar o laboratório:** manter os testes atuais, reproduzir `npm test` e `npm run build`, e registrar qualquer mudança antes de editar.
2. **M1 — shell de sala (concluído):** estados vazios e navegação visual isolados do laboratório, sem fingir participantes ou conexão. Aceite: o laboratório continua acessível, a tela de compartilhamento ocupa a maior área e a lateral pode ser recolhida.
3. **M2 — identidade e presença local (implementação concluída; validação física pendente):** contrato versionado, anúncio UDP broadcast IPv4, saída explícita e expiração por TTL. Aceite de código: parser, broadcast e expiração testados; aceite de produto: dois clientes LAN exibem presença observada em teste físico.
4. **M3 — primeira mensagem LAN:** estender o caminho mínimo somente depois de definir enquadramento, limite e correlação da mensagem. Aceite: duas máquinas reais trocam uma mensagem e geram evidência local.
5. **M4 — mídia modular:** preparar áudio e compartilhamento de tela isolados do diagnóstico. Aceite visual: desktop e janela estreita; aceite funcional: apenas APIs e caminhos realmente testados.
6. **M5 — conectividade externa:** avaliar signaling, STUN/TURN, relay, IPv6 e alternativas somente com evidência e decisão registrada. UPnP não deve ser promovido a solução geral.

Em cada marco: analisar → escolher a menor alteração → implementar → testar → documentar. Não refatorar o repositório inteiro em uma rodada e não substituir dados reais por placeholders.

## Próxima sessão curta recomendada

Executar M2 em duas máquinas na mesma LAN, usando o mesmo `roomId`, e registrar em `docs/EXPERIMENTS.md` anúncios recebidos, endereços observados, saída e expiração. Só depois desse teste físico definir M3: enquadramento, limite e confirmação da primeira mensagem LAN.
