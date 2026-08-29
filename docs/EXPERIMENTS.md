# Experimentos — P2P Connectivity Lab

Use uma cópia deste formulário para cada execução física. Não registre “sucesso” antes de observar um PONG no cliente. Horários e endereços podem ser obtidos pelo log e pelo relatório exportado; nenhum desses arquivos é enviado para a Internet pelo aplicativo.

## EXP-000 — Presença LAN

### Hipótese

Duas instâncias com o mesmo identificador de sala, na mesma LAN IPv4, conseguem observar anúncios de presença UDP sem um servidor externo criado pelo projeto.

### Procedimento

1. Abra a aba **Sala** em duas máquinas na mesma LAN.
2. Use o mesmo `roomId` e nomes diferentes; clique em **Anunciar presença LAN** nas duas.
3. Registre o participante local e o participante remoto exibidos, além dos endereços observados.
4. Pare a presença em uma máquina e confirme que ela desaparece na outra.
5. Como verificação do TTL, encerre a instância sem usar o botão de parada e confirme a remoção após aproximadamente 9 segundos sem heartbeat.

### Resultado real

Concluído em 2026-08-28, com duas máquinas na mesma LAN IPv4. A máquina local exibiu 2 participantes enquanto o anúncio remoto estava ativo e observou o endereço remoto `192.168.2.155`. O anúncio remoto foi parado às 21:51:41.866 (horário local), com o aplicativo remoto permanecendo aberto; a máquina remota exibiu 0 participantes após a ação. Na verificação local seguinte, a lista exibiu 1 participante, somente o local, e informou que nenhum outro cliente era observado. A remoção ocorreu após a interrupção explícita do anúncio remoto.

### Observações

A máquina local usou o endereço IPv4 LAN `192.168.2.124`; a máquina remota foi observada como `192.168.2.155`. A porta de descoberta é UDP `45822`; o listener foi aberto por ação explícita. O teste confirma descoberta e remoção observadas na LAN IPv4 privada, mas não prova travessia de NAT, mensagens, áudio ou mídia. O desaparecimento foi observado depois de “Parar presença LAN” às 21:51:41.866, sem atribuir causa adicional a firewall ou topologia.

## EXP-001 — LAN IPv4 Direct

### Hipótese

Duas máquinas na mesma rede local conseguem trocar PING/PONG diretamente por IPv4 privado, sem infraestrutura intermediária criada pelo projeto, desde que o caminho e as políticas locais permitam o protocolo e a porta escolhidos.

### Preparação

- Duas máquinas conectadas à mesma LAN.
- P2P Connectivity Lab aberto nas duas máquinas.
- Porta sugerida: `45821`.
- Registrar protocolo escolhido: UDP / TCP.
- Verificar se o sistema operacional exibiu algum pedido próprio de permissão de rede.

### Procedimento

1. Na máquina A, selecione um endereço classificado como **IPv4 LAN**.
2. Selecione UDP ou TCP, informe a porta e clique em **Iniciar host**.
3. Copie o endereço IPv4 LAN exibido.
4. Na máquina B, selecione o mesmo protocolo, informe o endereço da máquina A e a mesma porta.
5. Execute primeiro **1 ping** e depois **10 pacotes**.
6. Exporte o resultado e salve o log em ambas as máquinas.
7. Repita com o outro protocolo.
8. Pare o host.

### Resultado esperado

O cliente recebe PONG com o mesmo identificador do PING, registra RTT e perda de 0% em condições normais. O host registra endereço e porta remotos. “Direto” significa somente que os endpoints informados trocaram pacotes sem servidor deste projeto.

### Resultado real

_Preencher após o teste físico._

### Observações

_Preencher: data, máquinas, interfaces, protocolo, porta, relatórios gerados e qualquer diálogo de firewall observado._

---

## EXP-002 — IPv6 Global Direct

### Hipótese

Duas máquinas com IPv6 global, preferencialmente em conexões diferentes, podem trocar PING/PONG diretamente pelo endereço IPv6 global do host, sem servidor externo criado pelo projeto, caso as políticas de entrada do host, roteador e provedor permitam.

### Preparação

- Confirmar que as duas máquinas exibem **IPv6 global**. Link-local (`fe80::/10`) e Unique Local (`fc00::/7`) não satisfazem este requisito.
- Colocar as máquinas em conexões distintas para o teste WAN (por exemplo, banda larga e hotspot móvel com IPv6).
- Porta sugerida: `45821`.
- Registrar protocolo escolhido: UDP / TCP.
- Não alterar automaticamente firewall, roteador, UPnP ou regras administrativas.

### Procedimento

1. Na máquina A, selecione exatamente o endereço classificado como **IPv6 global**.
2. Selecione UDP ou TCP, informe a porta e inicie o host.
3. Copie o IPv6 global e a porta.
4. Na máquina B, confirme que há conectividade IPv6 global e informe o endereço copiado no campo Destino. Colchetes são opcionais quando o endereço está sozinho.
5. Selecione o mesmo protocolo e porta.
6. Execute primeiro **1 ping** e depois **10 pacotes**.
7. Exporte o resultado e salve o log em ambas as máquinas.
8. Repita com o outro protocolo e pare o host.

### Resultado esperado

Em caso de caminho permitido, PING/PONG é confirmado e o RTT é registrado. Uma falha confirma apenas ausência de PONG nas condições e tempo limite do teste; não identifica automaticamente a causa.

### Resultado real

_Preencher após o teste físico._

### Observações

_Preencher: provedores/conexões, prefixos IPv6 (anonimizados se necessário), protocolo, porta, relatórios e fatos observados. Possíveis causas de falha incluem firewall local ou do roteador, filtragem do provedor, endereço incorreto ou porta inacessível._

---

## EXP-003 — IPv4 WAN Direct via UPnP

### Hipótese

Se o roteador possuir IPv4 WAN diretamente acessível e aceitar UPnP IGD, o aplicativo poderá criar automaticamente um port mapping e permitir que outro computador em uma rede diferente se comunique diretamente com o Host, sem servidor intermediário.

### Condições

- Computador A atrás de roteador compatível com UPnP IGD.
- Porta interna disponível e listener autorizado pela política local.
- Notebook B em uma conexão realmente diferente da LAN do Host.
- Ausência de bloqueio upstream que impeça conexão direta.
- A criação do mapping não será tratada como confirmação de conectividade externa.

### Preparação

1. Abra a área **Host WAN — EXP-003** no Computador A.
2. Selecione a interface associada ao gateway padrão.
3. Clique em **Diagnosticar UPnP**. Essa ação não deve criar mapping.
4. Registre interface, IPv4 LAN, gateway, quantidade de IGDs, IPv4 WAN reportado e classificação.
5. Se a classificação for CGNAT, privado ou não público, registre o indício sem afirmar uma causa definitiva.

### Procedimento UDP

1. No Computador A, selecione UDP e porta interna `45821`.
2. Clique em **Criar Host WAN**.
3. Confirme separadamente: **Host escutando**, **Mapping criado** e **Conectividade WAN ainda não testada**.
4. Anote IPv4 WAN e porta externa; ela pode ser diferente de `45821` se o roteador informar conflito.
5. No Notebook B, conecte-se a outra rede, preferencialmente hotspot 4G/5G. Desconecte-o da LAN original.
6. No Cliente, selecione UDP, informe o IPv4 WAN sem a porta no campo Destino e informe a porta externa no campo Porta.
7. Marque a declaração de teste EXP-003 em outra rede e envie 1 ping.
8. Se receber PONG, execute 10 pacotes.
9. Exporte o relatório do Host EXP-003, o relatório do Cliente e salve os logs nas duas máquinas.
10. No Computador A, clique em **Parar Host WAN** e confirme no log a remoção do mapping.

### Procedimento TCP

1. Somente depois de parar e remover o mapping UDP, selecione TCP no Computador A.
2. Crie novamente o Host WAN e anote a porta externa TCP.
3. No Notebook B, selecione TCP e use o mesmo IPv4 WAN com a porta externa mostrada para TCP.
4. Execute 1 ping e depois 10 pacotes.
5. Exporte relatórios/logs e pare o Host WAN, confirmando `DeletePortMapping`.

### Resultado esperado

Se o caminho permitir entrada, o Notebook B recebe PONG e mede RTT. O Host registra uma origem IPv4 pública, envia PONG e passa a mostrar conectividade WAN confirmada. Se apenas o mapping for criado, o resultado permanece **aguardando teste externo**.

### Resultado real

Aguardando teste físico.

### Observações

Em caso de falha, preservar os eventos desde a seleção da interface até a remoção: gateway, descoberta IGD, endereço WAN, classificação, solicitação `AddPortMapping`, resposta do roteador, estados do listener/mapping, tentativa do Cliente e `DeletePortMapping`. Não desativar firewall, não habilitar UPnP automaticamente e não acessar o painel administrativo pelo aplicativo. Em encerramento abrupto, um mapping pode permanecer até o lease expirar ou o roteador removê-lo.
