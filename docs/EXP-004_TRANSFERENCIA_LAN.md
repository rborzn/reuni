# EXP-004 — Transferência de arquivo na LAN

Este experimento valida o fluxo M3 entre duas instâncias reais do aplicativo. Preencha o registro somente com observações feitas durante a execução; não use valores simulados.

## Preparação

1. Use dois computadores na mesma LAN, identificados como **A (remetente)** e **B (destinatário)**.
2. Em ambos, abra a sala com o mesmo `roomId` e registre horário local, nome exibido e `participantId` observado.
3. Em ambos, inicie **Presença LAN** e registre o estado, o IPv4 LAN observado e a porta de arquivos anunciada. Sem segundo computador, marque o experimento como **PENDENTE** e não preencha resultados.

## Fluxo

1. No computador A, selecione explicitamente uma pasta de teste sem dados sensíveis e liste seu conteúdo.
2. Escolha um arquivo regular já listado e selecione B como destino. Não informe endereço ou porta manualmente.
3. Registre em A os estados observados: `sending`, progresso, `completed`, `cancelled` ou `failed`, com horário e erro quando houver.
4. Em B, registre `receiving`, `persisting`, `completed`, `cancelled` ou `failed`, o caminho temporário exibido e o tamanho recebido.
5. Repita com um arquivo de teste maior para observar progresso. Para validar cancelamento, acione **Cancelar** durante `sending` e registre o estado terminal nos dois computadores.
6. Em B, confira o conteúdo e acione **Consumir e limpar**. Registre se o arquivo desapareceu da área temporária e se o registro foi removido da lista.

## Registro real

- **Data/hora:** ____________________
- **Computador A / B:** ____________________ / ____________________
- **roomId observado:** ____________________
- **Participantes e IPv4 observados:** ____________________
- **Portas anunciadas:** A __________ · B __________
- **Arquivo de teste e tamanho:** ____________________
- **Estados em A:** ____________________
- **Estados em B:** ____________________
- **Cancelamento remoto observado:** ____________________
- **Consumo/limpeza observado em B:** ____________________
- **Firewall/roteador:** ____________________
- **Evidências salvas (logs/capturas):** ____________________

## Resultado

**PENDENTE — aguardando execução entre duas máquinas.** Substitua este estado somente por um resultado real acompanhado do registro acima. Loopback, porta anunciada ou listener ativo não comprovam conectividade física.
