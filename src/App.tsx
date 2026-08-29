import { useEffect, useMemo, useState } from 'react';
import type {
  HostState,
  LogEntry,
  NetworkAddress,
  NetworkProtocol,
  PresenceState,
  TestMode,
  TestReport,
  TestStats,
  WanInterface,
  WanState,
} from './types/network';

const DEFAULT_PORT = 45821;
type AppView = 'room' | 'lab';

function App() {
  const [view, setView] = useState<AppView>('room');
  const [roomSidebarOpen, setRoomSidebarOpen] = useState(true);
  const [presence, setPresence] = useState<PresenceState>({ active: false, participants: [] });
  const [roomId, setRoomId] = useState('sala-local');
  const [displayName, setDisplayName] = useState('Este computador');
  const [addresses, setAddresses] = useState<NetworkAddress[]>([]);
  const [host, setHost] = useState<HostState>({ active: false });
  const [hostProtocol, setHostProtocol] = useState<NetworkProtocol>('udp');
  const [hostAddress, setHostAddress] = useState('127.0.0.1');
  const [hostPort, setHostPort] = useState(DEFAULT_PORT);
  const [clientProtocol, setClientProtocol] = useState<NetworkProtocol>('udp');
  const [destination, setDestination] = useState('');
  const [clientPort, setClientPort] = useState(DEFAULT_PORT);
  const [testMode, setTestMode] = useState<TestMode>('single');
  const [activeTestId, setActiveTestId] = useState<string>();
  const [stats, setStats] = useState<TestStats>();
  const [report, setReport] = useState<TestReport>();
  const [wanInterfaces, setWanInterfaces] = useState<WanInterface[]>([]);
  const [wanLocalIPv4, setWanLocalIPv4] = useState('');
  const [wanProtocol, setWanProtocol] = useState<NetworkProtocol>('udp');
  const [wanPort, setWanPort] = useState(DEFAULT_PORT);
  const [wan, setWan] = useState<WanState>({ status: 'idle', upnpStatus: 'not-checked', gatewaysFound: 0, mappingCreated: false, hostListening: false, externalConnectivityConfirmed: false });
  const [wanBusy, setWanBusy] = useState(false);
  const [externalWanTest, setExternalWanTest] = useState(false);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let mounted = true;
    if (typeof window.p2p === 'undefined') {
      setNotice('Modo web de inspeção: a API local só fica disponível no Electron.');
      return () => { mounted = false; };
    }
    void Promise.all([window.p2p.listInterfaces(), window.p2p.getHostState(), window.p2p.getLogs(), window.p2p.getPresenceState()])
      .then(([found, state, initialLogs, presenceState]) => {
        if (!mounted) return;
        setAddresses(found);
        setHost(state);
        setLogs(initialLogs);
        setPresence(presenceState);
        if (presenceState.roomId) setRoomId(presenceState.roomId);
        if (presenceState.localDisplayName) setDisplayName(presenceState.localDisplayName);
        const preferred = found.find((item) => item.kind === 'ipv4-private') ?? found.find((item) => item.kind === 'ipv6-global') ?? found[0];
        if (preferred) {
          setHostAddress(preferred.address);
          if (!destination) setDestination(preferred.address);
        }
      })
      .catch((reason: unknown) => setError(messageOf(reason)));
    void Promise.all([window.p2p.listWanInterfaces(), window.p2p.getWanState()])
      .then(([interfaces, wanState]) => {
        if (!mounted) return;
        setWanInterfaces(interfaces);
        setWan(wanState);
        setWanLocalIPv4(interfaces[0]?.localIPv4 ?? '');
      })
      .catch((reason: unknown) => setNotice(`Diagnóstico WAN indisponível agora: ${messageOf(reason)}`));

    const unsubscribe = window.p2p.onNetworkEvent((event) => {
      if (event.type === 'host-state') setHost(event.payload);
      if (event.type === 'presence-state') setPresence(event.payload);
      if (event.type === 'log') setLogs((current) => [...current, event.payload]);
      if (event.type === 'test-progress') setStats(event.payload);
      if (event.type === 'test-complete') {
        setReport(event.payload);
        setActiveTestId(undefined);
      }
      if (event.type === 'wan-state') setWan(event.payload);
    });
    return () => { mounted = false; unsubscribe(); };
  }, []);

  const hasGlobalIpv6 = addresses.some((item) => item.kind === 'ipv6-global');
  const hostChoices = useMemo(() => addresses.filter((item) => !['ipv4-other', 'ipv6-other'].includes(item.kind)), [addresses]);

  async function toggleHost(): Promise<void> {
    setError(''); setNotice('');
    try {
      if (host.active) {
        await window.p2p.stopHost();
        setNotice('Listener encerrado. A porta não está mais aberta pelo aplicativo.');
      } else {
        await window.p2p.startHost({ protocol: hostProtocol, address: hostAddress, port: hostPort });
      }
    } catch (reason) { setError(messageOf(reason)); }
  }

  async function startTest(): Promise<void> {
    setError(''); setNotice(''); setReport(undefined); setStats(undefined);
    try {
      const testId = await window.p2p.startTest({
        protocol: clientProtocol, destination, port: clientPort, mode: testMode,
        ...(externalWanTest ? { experiment: 'EXP-003' as const } : {}),
      });
      setActiveTestId(testId);
    } catch (reason) { setError(messageOf(reason)); }
  }

  async function stopTest(): Promise<void> {
    if (activeTestId) await window.p2p.stopTest(activeTestId);
  }

  async function copy(value: string): Promise<void> {
    await window.p2p.copyText(value);
    setNotice(`Copiado: ${value}`);
  }

  async function saveReport(): Promise<void> {
    if (!report) return;
    const result = await window.p2p.exportReport(report);
    if (!result.canceled) setNotice(`Relatório JSON e TXT salvo localmente: ${result.paths?.join(' e ')}`);
  }

  async function diagnoseWan(): Promise<void> {
    if (!wanLocalIPv4) return setError('Nenhuma interface com gateway IPv4 padrão foi encontrada.');
    setWanBusy(true); setError(''); setNotice('');
    try { setWan(await window.p2p.diagnoseWan(wanLocalIPv4)); }
    catch (reason) { setError(messageOf(reason)); }
    finally { setWanBusy(false); }
  }

  async function startPresence(): Promise<void> {
    setError(''); setNotice('');
    try {
      setPresence(await window.p2p.startPresence({ roomId, displayName }));
      setNotice('Presença LAN iniciada. Outros clientes só aparecerão após anúncio recebido.');
    } catch (reason) { setError(messageOf(reason)); }
  }

  async function stopPresence(): Promise<void> {
    setError(''); setNotice('');
    try { setPresence(await window.p2p.stopPresence()); }
    catch (reason) { setError(messageOf(reason)); }
  }

  async function toggleWanHost(): Promise<void> {
    setWanBusy(true); setError(''); setNotice('');
    try {
      if (wan.mappingCreated || wan.hostListening) {
        const state = await window.p2p.stopWanHost();
        setWan(state);
        setNotice(state.mappingRemovalConfirmed ? 'Listener parado e remoção do mapping confirmada.' : 'Host WAN parado; confira o estado da remoção no diagnóstico.');
      } else {
        setWan(await window.p2p.startWanHost({
          localIPv4: wanLocalIPv4, protocol: wanProtocol, internalPort: wanPort, requestedExternalPort: wanPort,
        }));
      }
    } catch (reason) { setError(messageOf(reason)); }
    finally { setWanBusy(false); }
  }

  async function exportWan(): Promise<void> {
    const result = await window.p2p.exportWanReport();
    if (!result.canceled) setNotice(`Relatório EXP-003 salvo localmente: ${result.paths?.join(' e ')}`);
  }

  const wanOwnsHost = wan.mappingCreated || wan.hostListening || ['starting', 'stopping'].includes(wan.status);

  return (
    <main className="app-shell">
      <nav className="app-nav" aria-label="Navegação principal">
        <div className="brand-lockup"><span className="brand-mark">CP</span><div><strong>Comunicator P2P</strong><small>Base local verificável</small></div></div>
        <div className="view-switch">
          <button className={view === 'room' ? 'selected' : ''} onClick={() => setView('room')}>Sala</button>
          <button className={view === 'lab' ? 'selected' : ''} onClick={() => setView('lab')}>Laboratório</button>
        </div>
      </nav>

      {view === 'room' ? <RoomShell
        sidebarOpen={roomSidebarOpen}
        onToggleSidebar={() => setRoomSidebarOpen((open) => !open)}
        presence={presence}
        roomId={roomId}
        displayName={displayName}
        onRoomId={setRoomId}
        onDisplayName={setDisplayName}
        onStartPresence={() => void startPresence()}
        onStopPresence={() => void stopPresence()}
        available={typeof window.p2p !== 'undefined'}
      /> : <>
      <header className="topbar">
        <div>
          <span className="eyebrow">DIAGNÓSTICO LOCAL · SEM SERVIDOR EXTERNO</span>
          <h1>P2P Connectivity Lab</h1>
          <p>Valide o caminho direto entre dois computadores por UDP ou TCP.</p>
        </div>
        <div className={`host-pill ${host.active ? 'online' : ''}`}>
          <span className="status-dot" />
          {host.active ? `Host ativo · ${host.protocol?.toUpperCase()} ${formatEndpoint(host.address, host.port)}` : 'Host desligado'}
        </div>
      </header>

      {(error || notice) && <div className={`banner ${error ? 'error' : 'notice'}`}>{error || notice}</div>}

      <section className="network-section panel">
        <div className="section-heading">
          <div><span className="step">01</span><h2>Interfaces desta máquina</h2></div>
          <button className="ghost" onClick={() => void window.p2p.listInterfaces().then(setAddresses)}>Atualizar</button>
        </div>
        <div className="address-grid">
          {addresses.map((item) => (
            <article className="address-card" key={`${item.interfaceName}-${item.address}`}>
              <div className="address-meta"><strong>{item.label}</strong><span>{item.interfaceName}</span></div>
              <code title={item.address}>{item.address}</code>
              <div className="address-bottom"><span>{item.description}</span><button onClick={() => void copy(item.address)}>Copiar</button></div>
            </article>
          ))}
          {!hasGlobalIpv6 && (
            <article className="address-card missing">
              <div className="address-meta"><strong>IPv6 global</strong><span>Não encontrado</span></div>
              <p>O teste WAN IPv6 não está disponível nesta máquina agora.</p>
            </article>
          )}
        </div>
      </section>

      <div className="workspace-grid">
        <section className="panel mode-panel">
          <div className="section-heading"><div><span className="step">02A</span><h2>Host</h2></div></div>
          <p className="helper">Abra um listener somente no endereço selecionado.</p>
          <ProtocolSwitch value={hostProtocol} onChange={setHostProtocol} disabled={host.active || wanOwnsHost} />
          <label>Endereço de escuta
            <select value={hostAddress} disabled={host.active || wanOwnsHost} onChange={(event) => setHostAddress(event.target.value)}>
              {hostChoices.map((item) => <option key={`${item.interfaceName}-${item.address}`} value={item.address}>{item.address} — {item.label} / {item.interfaceName}</option>)}
            </select>
          </label>
          <label>Porta
            <input type="number" min="1" max="65535" value={hostPort} disabled={host.active || wanOwnsHost} onChange={(event) => setHostPort(Number(event.target.value))} />
          </label>
          <button disabled={wanOwnsHost} className={host.active ? 'danger primary-action' : 'primary primary-action'} onClick={() => void toggleHost()}>
            {host.active ? 'Parar host imediatamente' : 'Iniciar host'}
          </button>
          <div className="state-box">
            <span className={`status-dot ${host.active ? 'green' : ''}`} />
            <div><strong>{host.active ? 'Aguardando pacotes' : 'Listener fechado'}</strong><small>{host.active ? `${host.family} · porta ${host.port}` : 'Nenhuma porta aberta pelo laboratório'}</small></div>
          </div>
        </section>

        <section className="panel mode-panel">
          <div className="section-heading"><div><span className="step">02B</span><h2>Cliente</h2></div></div>
          <p className="helper">Envie PING e meça o PONG do endpoint informado.</p>
          <ProtocolSwitch value={clientProtocol} onChange={setClientProtocol} disabled={Boolean(activeTestId)} />
          <label>Destino IPv4 ou IPv6
            <input value={destination} disabled={Boolean(activeTestId)} placeholder="192.168.1.20 ou 2804:..." onChange={(event) => setDestination(event.target.value)} />
          </label>
          <label>Porta
            <input type="number" min="1" max="65535" value={clientPort} disabled={Boolean(activeTestId)} onChange={(event) => setClientPort(Number(event.target.value))} />
          </label>
          <div className="mode-switch" aria-label="Quantidade de pacotes">
            {([['single', '1 ping'], ['ten', '10 pacotes'], ['continuous', 'Contínuo']] as const).map(([value, label]) => (
              <button key={value} className={testMode === value ? 'selected' : ''} disabled={Boolean(activeTestId)} onClick={() => setTestMode(value)}>{label}</button>
            ))}
          </div>
          <label className="check-label">
            <input type="checkbox" checked={externalWanTest} disabled={Boolean(activeTestId)} onChange={(event) => setExternalWanTest(event.target.checked)} />
            <span>EXP-003: este notebook está em outra rede e o destino foi publicado via UPnP</span>
          </label>
          {activeTestId
            ? <button className="danger primary-action" onClick={() => void stopTest()}>Interromper teste</button>
            : <button className="primary primary-action" onClick={() => void startTest()}>Testar conexão</button>}
          <Stats stats={stats} />
        </section>
      </div>

      <WanPanel
        interfaces={wanInterfaces}
        selectedAddress={wanLocalIPv4}
        onSelectAddress={setWanLocalIPv4}
        protocol={wanProtocol}
        onProtocol={setWanProtocol}
        port={wanPort}
        onPort={setWanPort}
        state={wan}
        busy={wanBusy}
        lanHostActive={host.active && !wanOwnsHost}
        onDiagnose={() => void diagnoseWan()}
        onToggle={() => void toggleWanHost()}
        onCopy={(value) => void copy(value)}
        onExport={() => void exportWan()}
      />

      {report && <ResultPanel report={report} onExport={() => void saveReport()} />}

      <LogPanel logs={logs} onClear={async () => { await window.p2p.clearLogs(); setLogs([]); }} onNotice={setNotice} />
      <footer>Laboratório Fase 1 · presença M2 somente na LAN · nenhum dado é enviado a serviços externos.</footer>
      </>}
    </main>
  );
}

function RoomShell({
  sidebarOpen, onToggleSidebar, presence, roomId, displayName, onRoomId, onDisplayName,
  onStartPresence, onStopPresence, available,
}: {
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  presence: PresenceState;
  roomId: string;
  displayName: string;
  onRoomId: (value: string) => void;
  onDisplayName: (value: string) => void;
  onStartPresence: () => void;
  onStopPresence: () => void;
  available: boolean;
}) {
  const remoteParticipants = presence.participants.filter((participant) => !participant.isLocal);
  return <section className={`room-shell ${sidebarOpen ? '' : 'sidebar-collapsed'}`} aria-labelledby="room-title">
    <header className="room-header">
      <div>
        <span className="eyebrow">SALA LOCAL · M2 PRESENÇA</span>
        <h1 id="room-title">Sala principal</h1>
        <p>A tela compartilhada mantém prioridade; a presença agora pode ser observada somente na LAN local.</p>
      </div>
      <div className="room-header-actions">
        <span className="room-status"><span className={`status-dot ${presence.active ? 'green' : ''}`} />{presence.active ? `Presença LAN · ${presence.participants.length} participante${presence.participants.length === 1 ? '' : 's'}` : 'Presença LAN parada'}</span>
        <button className="ghost" onClick={onToggleSidebar}>{sidebarOpen ? 'Recolher painel' : 'Mostrar painel'}</button>
      </div>
    </header>

    <div className="room-layout">
      <section className="share-stage" aria-labelledby="share-title">
        <div className="stage-grid" aria-hidden="true" />
        <div className="share-stage-content">
          <div className="share-icon">⌗</div>
          <span className="stage-kicker">ÁREA PRINCIPAL</span>
          <h2 id="share-title">Nenhuma tela compartilhada</h2>
          <p>A tela compartilhada ocupará este espaço. A captura e o transporte P2P ainda não fazem parte desta base.</p>
          <span className="state-chip">Estado: vazio</span>
        </div>
        <div className="stage-footer"><span>Compartilhamento de tela</span><span className="future-label">M4 · futuro</span></div>
      </section>

      <aside className="room-sidebar" aria-label="Painel da sala">
        <section className="room-card presence-setup">
          <div className="room-card-heading"><h2>Entrar na LAN</h2><span className="future-label">M2</span></div>
          <label>Sala
            <input value={roomId} disabled={presence.active || !available} maxLength={80} onChange={(event) => onRoomId(event.target.value)} />
          </label>
          <label>Nome exibido
            <input value={displayName} disabled={presence.active || !available} maxLength={64} onChange={(event) => onDisplayName(event.target.value)} />
          </label>
          <button className={presence.active ? 'danger primary-action' : 'primary primary-action'} disabled={!available} onClick={presence.active ? onStopPresence : onStartPresence}>
            {presence.active ? 'Parar presença LAN' : 'Anunciar presença LAN'}
          </button>
          {!available && <small className="room-note">Disponível no executável Electron; esta inspeção web não abre sockets.</small>}
          {presence.error && <small className="room-error">{presence.error}</small>}
        </section>
        <section className="room-card">
          <div className="room-card-heading"><h2>Participantes</h2><span className="count">{presence.active ? presence.participants.length : 0}</span></div>
          {!presence.active
            ? <div className="room-empty"><span className="empty-avatar">+</span><strong>Presença não iniciada</strong><p>Ative o anúncio para procurar outros clientes na mesma LAN.</p></div>
            : <div className="participant-list">
              {presence.participants.map((participant) => <div className="participant-row" key={participant.participantId}>
                <span className={`participant-avatar ${participant.isLocal ? 'local' : ''}`}>{participant.displayName.slice(0, 1).toUpperCase()}</span>
                <span><strong>{participant.displayName}</strong><small>{participant.isLocal ? 'Este computador' : `${participant.address ?? 'endereço não informado'} · observado`}</small></span>
              </div>)}
              {remoteParticipants.length === 0 && <p className="participant-hint">Nenhum outro cliente observado ainda. O anúncio expira automaticamente após 9 segundos sem heartbeat.</p>}
            </div>}
        </section>
        <section className="room-card messages-card">
          <div className="room-card-heading"><h2>Mensagens</h2><span className="future-label">M3</span></div>
          <div className="room-empty compact"><span className="message-icon">···</span><strong>Sem mensagens</strong><p>O canal de texto ainda não está conectado.</p></div>
        </section>
        <section className="room-card room-controls">
          <div className="room-card-heading"><h2>Controles</h2><span className="future-label">M4</span></div>
          <button className="room-control" disabled title="O compartilhamento ainda não está implementado">▣ <span>Compartilhar tela</span><small>Indisponível</small></button>
          <button className="room-control" disabled title="O áudio ainda não está implementado">◉ <span>Áudio</span><small>Indisponível</small></button>
        </section>
        <div className="room-contract"><strong>Estados observáveis</strong><span>parado · ativo · expirado · erro</span><p>Presença usa UDP de descoberta na LAN; mensagens e mídia ainda não estão conectadas.</p></div>
      </aside>
    </div>
  </section>;
}

function ProtocolSwitch({ value, onChange, disabled }: { value: NetworkProtocol; onChange: (value: NetworkProtocol) => void; disabled: boolean }) {
  return <div className="protocol-switch" aria-label="Protocolo">
    {(['udp', 'tcp'] as const).map((protocol) => <button key={protocol} className={value === protocol ? 'selected' : ''} disabled={disabled} onClick={() => onChange(protocol)}>{protocol.toUpperCase()}</button>)}
  </div>;
}

function Stats({ stats }: { stats?: TestStats }) {
  return <div className="stats-grid">
    <div><span>Enviados</span><strong>{stats?.packetsSent ?? 0}</strong></div>
    <div><span>Recebidos</span><strong>{stats?.packetsReceived ?? 0}</strong></div>
    <div><span>Perda</span><strong>{(stats?.packetLossPercent ?? 0).toFixed(1)}%</strong></div>
    <div><span>RTT médio</span><strong>{stats?.averageRttMs === undefined ? '—' : `${stats.averageRttMs.toFixed(1)} ms`}</strong></div>
  </div>;
}

function WanPanel({
  interfaces, selectedAddress, onSelectAddress, protocol, onProtocol, port, onPort,
  state, busy, lanHostActive, onDiagnose, onToggle, onCopy, onExport,
}: {
  interfaces: WanInterface[];
  selectedAddress: string;
  onSelectAddress: (value: string) => void;
  protocol: NetworkProtocol;
  onProtocol: (value: NetworkProtocol) => void;
  port: number;
  onPort: (value: number) => void;
  state: WanState;
  busy: boolean;
  lanHostActive: boolean;
  onDiagnose: () => void;
  onToggle: () => void;
  onCopy: (value: string) => void;
  onExport: () => void;
}) {
  const active = state.mappingCreated || state.hostListening;
  const endpoint = state.routerReportedWanIPv4 && state.externalPort ? `${state.routerReportedWanIPv4}:${state.externalPort}` : '';
  const selected = interfaces.find((item) => item.localIPv4 === selectedAddress);
  return <section className="panel wan-panel">
    <div className="section-heading">
      <div><span className="step">EXP-003</span><h2>Host WAN — IPv4 direto via UPnP</h2></div>
      <span className="local-only">DESCOBERTA E CONTROLE SOMENTE NA LAN</span>
    </div>
    <p className="helper">Solicita ao roteador um encaminhamento temporário. Mapping criado não significa porta acessível pela Internet.</p>
    <div className="wan-layout">
      <div className="wan-controls">
        <label>Interface da rota padrão
          <select value={selectedAddress} disabled={active || busy} onChange={(event) => onSelectAddress(event.target.value)}>
            {interfaces.map((item) => <option value={item.localIPv4} key={`${item.interfaceName}-${item.localIPv4}`}>{item.interfaceName} — {item.localIPv4}</option>)}
          </select>
        </label>
        <div className="gateway-preview"><span>Gateway associado</span><code>{selected?.gateway ?? 'Não encontrado'}</code></div>
        <ProtocolSwitch value={protocol} onChange={onProtocol} disabled={active || busy} />
        <label>Porta interna e primeira tentativa externa
          <input type="number" min="1" max="65535" value={port} disabled={active || busy} onChange={(event) => onPort(Number(event.target.value))} />
        </label>
        <div className="wan-buttons">
          <button className="ghost" disabled={busy || active || !selectedAddress} onClick={onDiagnose}>{busy && state.status === 'diagnosing' ? 'Procurando IGD…' : 'Diagnosticar UPnP'}</button>
          <button className={active ? 'danger' : 'primary'} disabled={busy || lanHostActive || (!active && !selectedAddress)} onClick={onToggle}>
            {active ? 'Parar Host WAN' : busy ? 'Preparando…' : 'Criar Host WAN'}
          </button>
        </div>
      </div>
      <div className="wan-diagnostic">
        <h3>Diagnóstico WAN</h3>
        <DiagnosticRow label="Interface" value={state.interfaceName ?? selected?.interfaceName ?? '—'} />
        <DiagnosticRow label="IPv4 LAN" value={(state.localIPv4 ?? selectedAddress) || '—'} />
        <DiagnosticRow label="Gateway" value={state.gateway ?? selected?.gateway ?? '—'} />
        <DiagnosticRow label="UPnP IGD" value={upnpLabel(state)} tone={state.upnpStatus === 'found' ? 'ok' : state.upnpStatus === 'error' || state.upnpStatus === 'not-found' ? 'bad' : 'neutral'} />
        <DiagnosticRow label="IPv4 WAN" value={state.routerReportedWanIPv4 ?? 'Não consultado'} />
        <DiagnosticRow label="Classificação" value={classificationLabel(state.wanAddressClassification)} tone={state.wanAddressClassification === 'public' ? 'ok' : state.wanAddressClassification ? 'warn' : 'neutral'} />
        <DiagnosticRow label="Porta interna" value={String(state.internalPort ?? port)} />
        <DiagnosticRow label="Porta externa" value={state.externalPort ? String(state.externalPort) : 'Ainda não criada'} />
        <DiagnosticRow label="Mapping" value={state.mappingCreated ? '✓ criado' : 'Não ativo'} tone={state.mappingCreated ? 'ok' : 'neutral'} />
        <DiagnosticRow label="Host" value={state.hostListening ? '✓ escutando' : 'Desligado'} tone={state.hostListening ? 'ok' : 'neutral'} />
        <DiagnosticRow label="Conectividade WAN" value={state.externalConnectivityConfirmed ? '✓ PING externo recebido' : state.mappingCreated ? '? ainda não testada' : 'Não testada'} tone={state.externalConnectivityConfirmed ? 'ok' : 'neutral'} />
        <DiagnosticRow label="Servidor externo" value="NENHUM" tone="ok" />
      </div>
    </div>
    {state.wanAddressClassification === 'cgnat' && <div className="wan-warning"><strong>Possível CGNAT detectado.</strong> O UPnP pode configurar o roteador local, mas isso provavelmente não será suficiente para receber conexões da Internet.</div>}
    {state.wanAddressClassification === 'private' && <div className="wan-warning"><strong>IPv4 WAN privado.</strong> Há indício de double NAT; o mapping local pode não alcançar a Internet.</div>}
    {state.error && <div className="wan-error">Motivo informado: {state.error}</div>}
    {state.mappingCreated && <div className={`wan-ready ${state.externalConnectivityConfirmed ? 'confirmed' : ''}`}>
      <div>
        <span>{state.externalConnectivityConfirmed ? '✓ CONECTIVIDADE WAN DIRETA CONFIRMADA' : '✓ HOST WAN PREPARADO · TESTE EXTERNO PENDENTE'}</span>
        <strong>{endpoint}</strong>
        <small>{state.protocol?.toUpperCase()} · lease {state.permanentLease ? 'permanente exigido pelo roteador' : `${state.leaseSeconds}s renovável`} · servidor intermediário: nenhum</small>
      </div>
      <button onClick={() => onCopy(endpoint)}>Copiar endereço</button>
    </div>}
    <div className="wan-footer-actions"><button className="ghost" onClick={onExport}>Exportar EXP-003</button></div>
  </section>;
}

function DiagnosticRow({ label, value, tone = 'neutral' }: { label: string; value: string; tone?: 'ok' | 'warn' | 'bad' | 'neutral' }) {
  return <div className="diagnostic-row"><span>{label}</span><strong className={tone}>{value}</strong></div>;
}

function upnpLabel(state: WanState): string {
  if (state.upnpStatus === 'searching') return 'Procurando…';
  if (state.upnpStatus === 'found') return `✓ encontrado${state.gatewaysFound > 1 ? ` (${state.gatewaysFound})` : ''}`;
  if (state.upnpStatus === 'not-found') return '✕ não encontrado';
  if (state.upnpStatus === 'error') return '✕ falhou';
  return 'Aguardando diagnóstico';
}

function classificationLabel(value?: WanState['wanAddressClassification']): string {
  if (value === 'public') return '✓ IPv4 público';
  if (value === 'cgnat') return '⚠ faixa CGNAT';
  if (value === 'private') return '⚠ privado / possível double NAT';
  if (value === 'non-public') return '⚠ IPv4 não público/especial';
  if (value === 'invalid') return '✕ resposta inválida';
  return 'Não classificado';
}

function ResultPanel({ report, onExport }: { report: TestReport; onExport: () => void }) {
  const success = report.result === 'success';
  return <section className={`result-panel ${success ? 'success' : 'failure'}`}>
    <div>
      <span className="result-kicker">RESULTADO OBSERVADO</span>
      <h2>{success ? `✓ ${report.externalConnectivityConfirmed ? 'CONEXÃO WAN DIRETA CONFIRMADA' : report.addressFamily === 'IPv6' ? 'IPv6 DIRETO' : 'CONEXÃO DIRETA'}` : report.result === 'partial' ? '△ RESPOSTA PARCIAL' : report.result === 'stopped' ? '■ TESTE INTERROMPIDO' : '✕ CONEXÃO NÃO ESTABELECIDA'}</h2>
      <p>{success ? 'PING/PONG confirmado diretamente entre os endpoints informados.' : 'Nenhum diagnóstico automático de causa foi feito.'}</p>
      {!success && <p className="causes">Possíveis causas: firewall local ou do roteador, filtragem do provedor, endereço incorreto ou porta inacessível.</p>}
    </div>
    <dl>
      <div><dt>Destino</dt><dd>{formatEndpoint(report.remote.address, report.remote.port)}</dd></div>
      <div><dt>Protocolo</dt><dd>{report.protocol.toUpperCase()}</dd></div>
      <div><dt>RTT médio</dt><dd>{report.averageRttMs === null ? 'Não medido' : `${report.averageRttMs.toFixed(1)} ms`}</dd></div>
      <div><dt>Servidor externo</dt><dd>Nenhum</dd></div>
      {report.method && <div><dt>Método de publicação</dt><dd>UPnP</dd></div>}
    </dl>
    <button className="export" onClick={onExport}>Exportar resultado</button>
  </section>;
}

function LogPanel({ logs, onClear, onNotice }: { logs: LogEntry[]; onClear: () => Promise<void>; onNotice: (message: string) => void }) {
  return <section className="panel logs-panel">
    <div className="section-heading">
      <div><span className="step">03</span><h2>Log técnico</h2><span className="count">{logs.length} eventos</span></div>
      <div className="log-actions">
        <button className="ghost" onClick={async () => { await window.p2p.copyLogs(); onNotice('Log copiado.'); }}>Copiar</button>
        <button className="ghost" onClick={async () => { const result = await window.p2p.saveLogs(); if (!result.canceled) onNotice(`Log salvo em ${result.paths?.[0]}`); }}>Salvar</button>
        <button className="ghost" onClick={() => void onClear()}>Limpar</button>
      </div>
    </div>
    <div className="log-table">
      {logs.length === 0 && <div className="empty-log">Os eventos de rede aparecerão aqui.</div>}
      {logs.map((entry) => <div className="log-row" key={entry.id}>
        <time>{new Date(entry.timestamp).toLocaleTimeString('pt-BR')}</time>
        <span className={`level ${entry.level}`}>{entry.level}</span>
        <span>{entry.protocol?.toUpperCase() ?? 'SISTEMA'}</span>
        <p>{entry.result}{entry.remoteAddress ? ` · ${formatEndpoint(entry.remoteAddress, entry.port)}` : ''}</p>
      </div>)}
    </div>
  </section>;
}

function formatEndpoint(address?: string, port?: number): string {
  if (!address) return '—';
  return `${address.includes(':') ? `[${address}]` : address}${port ? `:${port}` : ''}`;
}

function messageOf(reason: unknown): string {
  if (reason instanceof Error) return reason.message.replace(/^Error invoking remote method '[^']+': Error: /, '');
  return String(reason);
}

export default App;
