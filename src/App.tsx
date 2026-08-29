import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  HostState,
  FileTransferSnapshot,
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
import { FIRST_TAB_ID, ROOM_TABS, type RoomTab, type RoomTabId } from './roomNavigation';
import {
  createLocalStorageBackedStore,
  LocalConfigStore,
  type AuthorizedDirectory,
  type LocalProfile,
  type LocalRoom,
  type QuickNote,
} from './storage/localStore';
import {
  scanSharedEntries,
  type EntryRejection,
  type SharedEntry,
} from './storage/sharedFiles';
import {
  ChannelStore,
  listActiveChannels,
  listChannelEvents,
  type ChannelEvent,
  type ChannelEventKind,
  type LocalChannel,
} from './storage/channelStore';
import {
  requestCapture,
  transitionCapture,
  type CaptureKind,
  type CaptureQuality,
  type CaptureStatus,
} from './media/capture';

const DEFAULT_PORT = 45821;

function App() {
  const [activeTab, setActiveTab] = useState<RoomTabId>(FIRST_TAB_ID);
  const [roomSidebarOpen, setRoomSidebarOpen] = useState(true);
  const [presence, setPresence] = useState<PresenceState>({ active: false, participants: [] });
  const [profile, setProfile] = useState<LocalProfile | null>(null);
  const [rooms, setRooms] = useState<LocalRoom[]>([]);
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [notes, setNotes] = useState<QuickNote[]>([]);
  const [authorizedDir, setAuthorizedDir] = useState<AuthorizedDirectory | null>(null);
  const [sharedEntries, setSharedEntries] = useState<SharedEntry[]>([]);
  const [sharedRejections, setSharedRejections] = useState<EntryRejection[]>([]);
  const [fileTransfers, setFileTransfers] = useState<FileTransferSnapshot[]>([]);
  const [sharedError, setSharedError] = useState('');
  const [scanning, setScanning] = useState(false);
  const localStore = useMemo(() => createLocalStorageBackedStore(), []);
  const configStore = useMemo(() => new LocalConfigStore(localStore), [localStore]);
  const channelStore = useMemo(() => profile ? new ChannelStore(localStore, profile.id) : null, [localStore, profile?.id]);
  const roomId = selectedRoomId ?? rooms[0]?.id ?? 'sala-local';
  const displayName = profile?.displayName ?? 'Este computador';
  const [channels, setChannels] = useState<LocalChannel[]>([]);
  const [selectedChannelId, setSelectedChannelId] = useState<string | null>(null);
  const [channelEvents, setChannelEvents] = useState<ChannelEvent[]>([]);
  const [captureStatus, setCaptureStatus] = useState<CaptureStatus>({ state: 'idle' });
  const [captureKind, setCaptureKind] = useState<CaptureKind | null>(null);
  const [captureQuality, setCaptureQuality] = useState<CaptureQuality>('720p');
  const [captureStream, setCaptureStream] = useState<MediaStream | null>(null);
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
        const preferred = found.find((item) => item.kind === 'ipv4-private') ?? found.find((item) => item.kind === 'ipv6-global') ?? found[0];
        if (preferred) {
          setHostAddress(preferred.address);
          if (!destination) setDestination(preferred.address);
        }
      })
      .catch((reason: unknown) => setError(messageOf(reason)));
    void window.p2p.getFileTransferSnapshots().then(setFileTransfers).catch((reason: unknown) => setNotice(`Recebimentos locais indisponíveis agora: ${messageOf(reason)}`));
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
      if (event.type === 'file-transfer') {
        setFileTransfers((current) => [...current.filter((item) => item.jobId !== event.payload.jobId), event.payload]);
      }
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

  useEffect(() => {
    const created = configStore.ensureProfile();
    if (configStore.listRooms().length === 0) configStore.createRoom('sala-local', created.id);
    refreshLocal();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function refreshLocal(): void {
    const config = configStore.load();
    setProfile(config.profile);
    setRooms(config.rooms);
    setSelectedRoomId(config.selectedRoomId);
    setNotes(config.notes);
    setAuthorizedDir(config.authorizedDirectory);
  }

  function refreshChannels(nextRoomId = roomId): void {
    if (!channelStore) {
      setChannels([]); setSelectedChannelId(null); setChannelEvents([]);
      return;
    }
    const active = listActiveChannels(channelStore.load(nextRoomId), nextRoomId);
    setChannels(active);
    setSelectedChannelId((current) => active.some((channel) => channel.id === current) ? current : active[0]?.id ?? null);
  }

  useEffect(() => { refreshChannels(); }, [channelStore, roomId]);

  useEffect(() => {
    if (!channelStore || !selectedChannelId) { setChannelEvents([]); return; }
    setChannelEvents(listChannelEvents(channelStore.load(roomId), selectedChannelId));
  }, [channelStore, roomId, selectedChannelId]);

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

  function handleRenameProfile(name: string): void {
    const result = configStore.updateProfileName(name);
    if (!result.ok) { setError(labelFor(result.reason)); return; }
    refreshLocal();
  }

  function handleCreateRoom(name: string): void {
    if (!profile) return;
    const result = configStore.createRoom(name, profile.id);
    if (!result.ok) { setError(labelFor(result.reason)); return; }
    refreshLocal();
  }

  function handleSelectRoom(id: string): void {
    const result = configStore.selectRoom(id);
    if (!result.ok) { setError(labelFor(result.reason)); return; }
    refreshLocal();
  }

  function handleDeleteRoom(id: string): void {
    if (!profile) return;
    const result = configStore.deleteRoom(id, profile.id);
    if (!result.ok) { setError(labelFor(result.reason)); return; }
    refreshLocal();
  }

  function handleAddNote(text: string): void {
    const result = configStore.addNote(text);
    if (!result.ok) { setError(labelFor(result.reason)); return; }
    refreshLocal();
  }

  function handleUpdateNote(id: string, text: string): void {
    const result = configStore.updateNote(id, text);
    if (!result.ok) { setError(labelFor(result.reason)); return; }
    refreshLocal();
  }

  function handleDeleteNote(id: string): void {
    const result = configStore.deleteNote(id);
    if (!result.ok) { setError(labelFor(result.reason)); return; }
    refreshLocal();
  }

  function handleCreateChannel(name: string): void {
    if (!channelStore || !profile) return;
    const result = channelStore.create(roomId, name, profile.id);
    if (!result.ok) { setError(labelFor(result.reason)); return; }
    refreshChannels();
    setSelectedChannelId(result.value.id);
  }

  function handleDeleteChannel(id: string): void {
    if (!channelStore || !profile) return;
    const result = channelStore.delete(roomId, id, profile.id);
    if (!result.ok) { setError(labelFor(result.reason)); return; }
    refreshChannels();
  }

  function handleAddChannelEvent(kind: ChannelEventKind, body: string): void {
    if (!channelStore || !selectedChannelId || !profile) return;
    const result = channelStore.append(roomId, selectedChannelId, { authorId: profile.id, kind, body });
    if (!result.ok) { setError(labelFor(result.reason)); return; }
    setChannelEvents(listChannelEvents(channelStore.load(roomId), selectedChannelId));
    setNotice('Evento salvo na cópia local do canal. Sincronização LAN ainda não está conectada.');
  }

  function stopCapture(): void {
    captureStream?.getTracks().forEach((track) => track.stop());
    setCaptureStream(null);
    setCaptureStatus((status) => transitionCapture(status, { type: 'ended' }));
    setCaptureKind(null);
  }

  async function startCapture(kind: CaptureKind, quality: CaptureQuality): Promise<void> {
    if (typeof navigator.mediaDevices === 'undefined') {
      setCaptureStatus({ state: 'error', error: 'captura de mídia não disponível neste ambiente' });
      return;
    }
    stopCapture();
    let status = transitionCapture({ state: 'idle' }, { type: 'request-permission' });
    setCaptureKind(kind); setCaptureQuality(quality); setCaptureStatus(status); setError('');
    try {
      const stream = await requestCapture(kind, quality, navigator.mediaDevices);
      status = transitionCapture(status, { type: 'permission-granted' });
      status = transitionCapture(status, { type: 'connected' });
      setCaptureStream(stream); setCaptureStatus(status);
      stream.getTracks().forEach((track) => track.addEventListener('ended', () => {
        setCaptureStream(null); setCaptureKind(null); setCaptureStatus({ state: 'ended' });
      }, { once: true }));
    } catch (reason: unknown) {
      setCaptureStream(null); setCaptureStatus(transitionCapture(status, { type: 'failed', message: messageOf(reason) }));
    }
  }

  function labelFor(reason: string): string {
    switch (reason) {
      case 'nome-vazio': return 'O nome não pode ficar vazio.';
      case 'limite-salas': return 'Número máximo de salas locais atingido.';
      case 'limite-notas': return 'Número máximo de notas atingido.';
      case 'nao-autorizado': return 'Apenas o criador local pode excluir esta sala.';
      case 'sala-inexistente': return 'Sala não encontrada.';
      case 'nota-inexistente': return 'Nota não encontrada.';
      case 'perfil-ausente': return 'Perfil local não encontrado.';
      case 'limite-canais': return 'Número máximo de canais atingido nesta sala.';
      case 'canal-inexistente': return 'Canal não encontrado ou já excluído.';
      case 'autor-ausente': return 'Autor local não encontrado.';
      case 'conteudo-vazio': return 'O conteúdo do evento não pode ficar vazio.';
      case 'conteudo-muito-grande': return 'O conteúdo ultrapassa o limite local de 64 KiB.';
      default: return 'Operação local inválida.';
    }
  }

  async function handleSelectDirectory(): Promise<void> {
    if (typeof window.p2p === 'undefined') return;
    setError(''); setSharedError('');
    try {
      const selected = await window.p2p.selectSharedDirectory();
      if (!selected) return;
      configStore.authorizeDirectory(selected);
      setSharedEntries([]); setSharedRejections([]);
      refreshLocal();
    } catch (reason) { setError(messageOf(reason)); }
  }

  async function handleRevokeDirectory(): Promise<void> {
    if (typeof window.p2p !== 'undefined') await window.p2p.revokeSharedDirectory();
    configStore.revokeDirectory();
    setSharedEntries([]); setSharedRejections([]); setSharedError('');
    refreshLocal();
  }

  async function handleSendFile(relativePath: string, toParticipantId: string): Promise<void> {
    if (typeof window.p2p === 'undefined') return;
    setSharedError(''); setNotice('');
    try {
      const snapshot = await window.p2p.sendSharedFile(relativePath, toParticipantId);
      setFileTransfers((current) => [...current.filter((item) => item.jobId !== snapshot.jobId), snapshot]);
      setNotice(`Transferência preparada para ${toParticipantId}; acompanhe o progresso em Recebimentos locais.`);
    } catch (reason) { setSharedError(messageOf(reason)); }
  }

  async function handleCancelTransfer(jobId: string): Promise<void> {
    if (typeof window.p2p === 'undefined') return;
    try { await window.p2p.cancelFileTransfer(jobId); }
    catch (reason) { setSharedError(messageOf(reason)); }
  }

  async function handleListDirectory(): Promise<void> {
    if (!authorizedDir || typeof window.p2p === 'undefined') return;
    setSharedError(''); setScanning(true);
    try {
      const raw = await window.p2p.listSharedDirectory(authorizedDir.path);
      const result = scanSharedEntries(raw);
      setSharedEntries(result.entries);
      setSharedRejections(result.rejections);
    } catch (reason) {
      setSharedError(messageOf(reason));
      setSharedEntries([]); setSharedRejections([]);
    } finally {
      setScanning(false);
    }
  }

  async function handleRefreshTransfers(): Promise<void> {
    if (typeof window.p2p === 'undefined') return;
    try { setFileTransfers(await window.p2p.getFileTransferSnapshots()); }
    catch (reason) { setSharedError(messageOf(reason)); }
  }

  async function handleForgetTransfer(jobId: string): Promise<void> {
    if (typeof window.p2p === 'undefined') return;
    try {
      if (await window.p2p.forgetFileTransfer(jobId)) setFileTransfers((current) => current.filter((item) => item.jobId !== jobId));
    } catch (reason) { setSharedError(messageOf(reason)); }
  }

  async function handleConsumeTransfer(jobId: string): Promise<void> {
    if (typeof window.p2p === 'undefined') return;
    try {
      if (await window.p2p.consumeFileTransfer(jobId)) {
        setFileTransfers((current) => current.filter((item) => item.jobId !== jobId));
        setNotice('Recebimento consumido e arquivo temporário limpo.');
      }
    } catch (reason) { setSharedError(messageOf(reason)); }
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
        <div className="tab-bar" role="tablist" aria-label="Navegação principal">
          {ROOM_TABS.map((tab) => (
            <button key={tab.id} role="tab" aria-selected={activeTab === tab.id} className={`room-tab ${activeTab === tab.id ? 'selected' : ''}`} onClick={() => setActiveTab(tab.id)}>{tab.label}</button>
          ))}
        </div>
      </nav>

      {activeTab === 'acesso' ? <RoomShell
        sidebarOpen={roomSidebarOpen}
        onToggleSidebar={() => setRoomSidebarOpen((open) => !open)}
        presence={presence}
        roomId={roomId}
        displayName={displayName}
        rooms={rooms}
        selectedRoomId={selectedRoomId}
        profileId={profile?.id ?? null}
        onSelectRoom={handleSelectRoom}
        onCreateRoom={handleCreateRoom}
        onDeleteRoom={handleDeleteRoom}
        onRenameProfile={handleRenameProfile}
        onStartPresence={() => void startPresence()}
        onStopPresence={() => void stopPresence()}
        captureStream={captureStream}
        captureKind={captureKind}
        captureStatus={captureStatus}
        captureQuality={captureQuality}
        onQuality={setCaptureQuality}
        onStartCapture={(kind) => void startCapture(kind, captureQuality)}
        onStopCapture={stopCapture}
        available={typeof window.p2p !== 'undefined'}
      /> : activeTab === 'laboratorio' ? <>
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
      </> : activeTab === 'perfil' ? <ProfileSection
        profileId={profile?.id ?? null}
        displayName={displayName}
        onRenameProfile={handleRenameProfile}
      /> : activeTab === 'notas' ? <NotesSection
        notes={notes}
        onCreateNote={handleAddNote}
        onUpdateNote={handleUpdateNote}
        onDeleteNote={handleDeleteNote}
      /> : activeTab === 'arquivos' ? <SharedFilesSection
        authorizedDir={authorizedDir}
        onSelect={handleSelectDirectory}
        onRevoke={handleRevokeDirectory}
        onList={handleListDirectory}
        entries={sharedEntries}
        rejections={sharedRejections}
        scanning={scanning}
        error={sharedError}
        transfers={fileTransfers}
        transferTargets={presence.participants.filter((participant) => !participant.isLocal && participant.roomId === roomId)}
        onSendFile={(relativePath, toParticipantId) => void handleSendFile(relativePath, toParticipantId)}
        onCancelTransfer={(jobId) => void handleCancelTransfer(jobId)}
        onRefreshTransfers={() => void handleRefreshTransfers()}
        onForgetTransfer={(jobId) => void handleForgetTransfer(jobId)}
        onConsumeTransfer={(jobId) => void handleConsumeTransfer(jobId)}
        available={typeof window.p2p !== 'undefined'}
      /> : activeTab === 'canais' ? <ChannelsSection
        roomName={rooms.find((room) => room.id === roomId)?.name ?? roomId}
        channels={channels}
        selectedChannelId={selectedChannelId}
        events={channelEvents}
        onSelectChannel={setSelectedChannelId}
        onCreateChannel={handleCreateChannel}
        onDeleteChannel={handleDeleteChannel}
        onAddEvent={handleAddChannelEvent}
      /> : <EmptySection tab={ROOM_TABS.find((tab) => tab.id === activeTab)!} />}
    </main>
  );
}

function RoomShell({
  sidebarOpen, onToggleSidebar, presence, roomId, displayName,
  rooms, selectedRoomId, profileId,
  onSelectRoom, onCreateRoom, onDeleteRoom, onRenameProfile,
  onStartPresence, onStopPresence, captureStream, captureKind, captureStatus, captureQuality, onQuality, onStartCapture, onStopCapture, available,
}: {
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  presence: PresenceState;
  roomId: string;
  displayName: string;
  rooms: LocalRoom[];
  selectedRoomId: string | null;
  profileId: string | null;
  onSelectRoom: (id: string) => void;
  onCreateRoom: (name: string) => void;
  onDeleteRoom: (id: string) => void;
  onRenameProfile: (name: string) => void;
  onStartPresence: () => void;
  onStopPresence: () => void;
  captureStream: MediaStream | null;
  captureKind: CaptureKind | null;
  captureStatus: CaptureStatus;
  captureQuality: CaptureQuality;
  onQuality: (quality: CaptureQuality) => void;
  onStartCapture: (kind: CaptureKind) => void;
  onStopCapture: () => void;
  available: boolean;
}) {
  const remoteParticipants = presence.participants.filter((participant) => !participant.isLocal);
  const [newRoomName, setNewRoomName] = useState('');
  const [nameDraft, setNameDraft] = useState(displayName);
  useEffect(() => { setNameDraft(displayName); }, [displayName]);
  return <section className={`room-shell ${sidebarOpen ? '' : 'sidebar-collapsed'}`} aria-labelledby="room-title">
    <header className="room-header">
      <div>
        <span className="eyebrow">ACESSO E SALAS · M1</span>
        <h1 id="room-title">Sala principal</h1>
        <p>A tela compartilhada mantém prioridade; a presença pode ser observada na LAN local. Perfil, equipe, arquivos, canais e notas chegam nos próximos marcos.</p>
      </div>
      <div className="room-header-actions">
        <span className="room-status"><span className={`status-dot ${presence.active ? 'green' : ''}`} />{presence.active ? `Presença LAN · ${presence.participants.length} participante${presence.participants.length === 1 ? '' : 's'}` : 'Presença LAN parada'}</span>
        <button className="ghost" onClick={onToggleSidebar}>{sidebarOpen ? 'Recolher painel' : 'Mostrar painel'}</button>
      </div>
    </header>

    <div className="room-layout">
      <section className="share-stage" aria-labelledby="share-title">
        <div className="stage-grid" aria-hidden="true" />
        {captureStream && captureKind !== 'microphone' ? <div className="media-preview-stage"><MediaPreview stream={captureStream} label={captureKind === 'screen' ? 'Tela compartilhada localmente' : 'Webcam local'} /></div> : <div className="share-stage-content">
          <div className="share-icon">⌗</div>
          <span className="stage-kicker">ÁREA PRINCIPAL</span>
          <h2 id="share-title">{captureKind === 'microphone' ? 'Microfone local ativo' : 'Nenhuma tela compartilhada'}</h2>
          <p>{captureKind === 'microphone' ? 'O áudio foi capturado localmente. Publicação para outros participantes depende do WebRTC LAN.' : 'A tela compartilhada ocupará este espaço. A captura local pode ser iniciada no painel lateral.'}</p>
          <span className="state-chip">Estado: {captureStatus.state}</span>
        </div>}
        <div className="stage-footer"><span>{captureKind === 'screen' ? 'Tela compartilhada · preview local' : 'Compartilhamento de tela'}</span><span className="future-label">WebRTC remoto · futuro</span></div>
      </section>

      <aside className="room-sidebar" aria-label="Painel da sala">
        <section className="room-card presence-setup">
          <div className="room-card-heading"><h2>Acesso e salas</h2><span className="future-label">M2</span></div>
          <div className="rooms-block">
            <div className="room-card-subheading"><span>Salas locais</span><span className="count">{rooms.length}</span></div>
            {rooms.length === 0 ? (
              <p className="room-empty compact"><span className="empty-avatar">+</span><strong>Nenhuma sala</strong><p>Crie uma sala local para começar.</p></p>
            ) : (
              <ul className="rooms-list">
                {rooms.map((room) => (
                  <li key={room.id} className={`room-row ${selectedRoomId === room.id ? 'selected' : ''}`}>
                    <button className="room-row-select" disabled={presence.active || !available} onClick={() => onSelectRoom(room.id)}>
                      <span className="room-row-name">{room.name}</span>
                      {room.ownerId === profileId && <span className="room-row-owner">criador</span>}
                      {selectedRoomId === room.id && <span className="room-row-badge">selecionada</span>}
                    </button>
                    {room.ownerId === profileId && (
                      <button className="room-row-delete ghost" disabled={presence.active || !available} onClick={() => onDeleteRoom(room.id)} title="Excluir sala (apenas criador local)">Excluir</button>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <form className="room-create" onSubmit={(event) => { event.preventDefault(); onCreateRoom(newRoomName); setNewRoomName(''); }}>
              <input value={newRoomName} maxLength={64} placeholder="Nome da nova sala" onChange={(event) => setNewRoomName(event.target.value)} />
              <button type="submit" className="ghost" disabled={!newRoomName.trim() || !available}>Criar sala</button>
            </form>
          </div>
          <label>Nome exibido
            <input value={nameDraft} maxLength={64} disabled={presence.active || !available} onChange={(event) => setNameDraft(event.target.value)} />
          </label>
          <button className="ghost" disabled={presence.active || !available || !nameDraft.trim() || nameDraft === displayName} onClick={() => onRenameProfile(nameDraft)}>Salvar nome</button>
          <button className={presence.active ? 'danger primary-action' : 'primary primary-action'} disabled={!available} onClick={presence.active ? onStopPresence : onStartPresence}>
            {presence.active ? 'Parar presença LAN' : 'Anunciar presença LAN'}
          </button>
          {profileId && <small className="room-note">Perfil local: {profileId}</small>}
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
          <div className="room-card-heading"><h2>Controles</h2><span className="future-label">captura local</span></div>
          <label className="media-quality">Qualidade de vídeo
            <select value={captureQuality} disabled={captureStatus.state === 'permission' || captureStatus.state === 'connecting'} onChange={(event) => onQuality(event.target.value as CaptureQuality)}><option value="720p">720p · até 30 fps</option><option value="full-hd">Full HD · até 15 fps</option></select>
          </label>
          {captureStatus.state === 'active'
            ? <button className="room-control danger-text" onClick={onStopCapture}>■ <span>Encerrar {captureKind === 'screen' ? 'tela' : captureKind === 'camera' ? 'webcam' : 'áudio'}</span><small>Local</small></button>
            : <>
              <button className="room-control" onClick={() => onStartCapture('screen')}>▣ <span>Compartilhar tela</span><small>Preview local</small></button>
              <button className="room-control" onClick={() => onStartCapture('camera')}>◉ <span>Webcam</span><small>Preview local</small></button>
              <button className="room-control" onClick={() => onStartCapture('microphone')}>◌ <span>Microfone</span><small>Captura local</small></button>
            </>}
          {captureStatus.state === 'error' && <small className="room-error">{captureStatus.error}</small>}
          <small className="room-note">Mídia remota e WebRTC ainda não estão conectados.</small>
        </section>
        <div className="room-contract"><strong>Estados observáveis</strong><span>parado · ativo · expirado · erro</span><p>Presença usa UDP de descoberta na LAN; mensagens e mídia ainda não estão conectadas.</p></div>
      </aside>
    </div>
  </section>;
}

function MediaPreview({ stream, label }: { stream: MediaStream; label: string }) {
  const ref = useRef<HTMLVideoElement | null>(null);
  useEffect(() => {
    if (!ref.current) return;
    ref.current.srcObject = stream;
    return () => { if (ref.current) ref.current.srcObject = null; };
  }, [ref, stream]);
  return <div className="media-preview-wrap"><video ref={(node) => { ref.current = node; }} autoPlay muted playsInline aria-label={label} /><span className="media-preview-label">{label}</span></div>;
}

function ChannelsSection({
  roomName, channels, selectedChannelId, events, onSelectChannel, onCreateChannel, onDeleteChannel, onAddEvent,
}: {
  roomName: string;
  channels: LocalChannel[];
  selectedChannelId: string | null;
  events: ChannelEvent[];
  onSelectChannel: (id: string) => void;
  onCreateChannel: (name: string) => void;
  onDeleteChannel: (id: string) => void;
  onAddEvent: (kind: ChannelEventKind, body: string) => void;
}) {
  const [channelDraft, setChannelDraft] = useState('');
  const [eventDraft, setEventDraft] = useState('');
  const [eventKind, setEventKind] = useState<ChannelEventKind>('text');
  const selected = channels.find((channel) => channel.id === selectedChannelId);
  return <section className="empty-section channels-section" aria-labelledby="channels-title">
    <div className="empty-section-inner channels-inner">
      <span className="empty-section-kicker">Canais · cópia local</span>
      <h1 id="channels-title">Canais da sala {roomName}</h1>
      <p>Eventos são guardados localmente por sala e podem ser mesclados de forma idempotente quando o transporte LAN existir. Nenhum evento é enviado nesta etapa.</p>
      <form className="channel-create" onSubmit={(event) => { event.preventDefault(); if (channelDraft.trim()) { onCreateChannel(channelDraft); setChannelDraft(''); } }}>
        <input value={channelDraft} maxLength={64} placeholder="Nome do novo canal" onChange={(event) => setChannelDraft(event.target.value)} />
        <button type="submit" className="primary" disabled={!channelDraft.trim()}>Criar canal</button>
      </form>
      {channels.length === 0 ? (
        <div className="room-empty compact"><span className="message-icon">···</span><strong>Nenhum canal local</strong><p>Crie o primeiro canal desta sala. A sincronização entre participantes será conectada depois.</p></div>
      ) : <div className="channels-layout">
        <aside className="channels-list" aria-label="Canais da sala">
          {channels.map((channel) => <div className={`channel-row ${channel.id === selectedChannelId ? 'selected' : ''}`} key={channel.id}>
            <button className="channel-select" onClick={() => onSelectChannel(channel.id)}><strong>{channel.name}</strong><small>cópia local</small></button>
            <button className="ghost channel-delete" onClick={() => onDeleteChannel(channel.id)} title="Excluir canal (apenas criador local)">Excluir</button>
          </div>)}
        </aside>
        <section className="channel-detail" aria-label="Conteúdo do canal">
          <div className="channel-detail-heading"><div><span className="empty-section-kicker">Canal selecionado</span><h2>{selected?.name ?? '—'}</h2></div><span className="state-chip">somente local</span></div>
          {!selected ? <p className="room-empty compact">Selecione um canal para visualizar seus eventos.</p> : <>
            <ul className="channel-events">
              {events.length === 0 ? <li className="room-empty compact">Nenhum evento neste canal.</li> : events.map((event) => <li key={event.id}><span className="event-kind">{event.kind}</span><p>{event.body}</p><small>{new Date(event.createdAt).toLocaleString('pt-BR')}</small></li>)}
            </ul>
            <form className="channel-event-create" onSubmit={(event) => { event.preventDefault(); if (eventDraft.trim()) { onAddEvent(eventKind, eventDraft); setEventDraft(''); } }}>
              <div className="event-input-row"><select value={eventKind} onChange={(event) => setEventKind(event.target.value as ChannelEventKind)} aria-label="Tipo de evento"><option value="text">Texto</option><option value="photo">Foto (referência)</option><option value="file">Arquivo (referência)</option><option value="audio">Áudio (referência)</option><option value="link">Link</option></select><input value={eventDraft} maxLength={65536} placeholder="Adicionar texto ou referência" onChange={(event) => setEventDraft(event.target.value)} /></div>
              <button type="submit" className="primary" disabled={!eventDraft.trim()}>Adicionar ao canal local</button>
            </form>
          </>}
        </section>
      </div>}
      <span className="state-chip">Transporte: não conectado · distribuição global: futura</span>
    </div>
  </section>;
}

function EmptySection({ tab }: { tab: RoomTab }) {
  return <section className="empty-section" aria-labelledby="empty-title">
    <div className="empty-section-inner">
      <span className="empty-section-kicker">{tab.label}</span>
      <h1 id="empty-title">Seção não implementada neste marco</h1>
      <p>Esta área faz parte do shell visual M1. Nenhum participante, arquivo, mensagem, conexão, latência ou mídia é exibido aqui.</p>
      <span className="state-chip">{tab.emptyNote}</span>
    </div>
  </section>;
}

function ProfileSection({ profileId, displayName, onRenameProfile }: { profileId: string | null; displayName: string; onRenameProfile: (name: string) => void }) {
  const [draft, setDraft] = useState(displayName);
  useEffect(() => { setDraft(displayName); }, [displayName]);
  return <section className="empty-section profile-section" aria-labelledby="profile-title">
    <div className="empty-section-inner profile-inner">
      <span className="empty-section-kicker">Perfil local</span>
      <h1 id="profile-title">Identidade desta máquina</h1>
      <p>Perfil automático, salvo apenas neste computador. O servidor de handshake é possibilidade futura e não é usado aqui.</p>
      <div className="profile-id"><span>Identificador local estável</span><code>{profileId ?? '—'}</code></div>
      <label>Nome exibido
        <input value={draft} maxLength={64} onChange={(event) => setDraft(event.target.value)} />
      </label>
      <button className="primary" disabled={!draft.trim() || draft === displayName} onClick={() => onRenameProfile(draft)}>Salvar nome</button>
    </div>
  </section>;
}

function NotesSection({
  notes, onCreateNote, onUpdateNote, onDeleteNote,
}: {
  notes: QuickNote[];
  onCreateNote: (text: string) => void;
  onUpdateNote: (id: string, text: string) => void;
  onDeleteNote: (id: string) => void;
}) {
  const [draft, setDraft] = useState('');
  return <section className="empty-section notes-section" aria-labelledby="notes-title">
    <div className="empty-section-inner notes-inner">
      <span className="empty-section-kicker">Notas Rápidas</span>
      <h1 id="notes-title">Anotações privadas</h1>
      <p>Notas salvas somente neste computador, vinculadas ao perfil local. Elas não são enviadas a participantes, canais ou qualquer transporte.</p>
      <form className="note-create" onSubmit={(event) => { event.preventDefault(); if (draft.trim()) { onCreateNote(draft); setDraft(''); } }}>
        <textarea value={draft} maxLength={5000} placeholder="Escreva uma nota privada (máx. 5000 caracteres)" onChange={(event) => setDraft(event.target.value)} />
        <button type="submit" className="primary" disabled={!draft.trim()}>Adicionar nota</button>
      </form>
      {notes.length === 0 ? (
        <div className="room-empty compact"><span className="message-icon">···</span><strong>Sem notas</strong><p>Nenhuma nota privada salva ainda.</p></div>
      ) : (
        <ul className="notes-list">
          {notes.map((note) => (
            <li key={note.id} className="note-item">
              <textarea className="note-editor" maxLength={5000} defaultValue={note.text} onBlur={(event) => { if (event.target.value !== note.text) onUpdateNote(note.id, event.target.value); }} />
              <div className="note-actions">
                <small>{new Date(note.updatedAt).toLocaleString('pt-BR')}</small>
                <button className="ghost" onClick={() => onDeleteNote(note.id)}>Excluir</button>
              </div>
            </li>
          ))}
        </ul>
      )}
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

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / Math.pow(1024, exponent);
  return `${value >= 10 || exponent === 0 ? Math.round(value) : value.toFixed(1)} ${units[exponent]}`;
}

function SharedFilesSection({
  authorizedDir, onSelect, onRevoke, onList, entries, rejections, scanning, error, transfers, transferTargets, onSendFile, onCancelTransfer, onRefreshTransfers, onForgetTransfer, onConsumeTransfer, available,
}: {
  authorizedDir: AuthorizedDirectory | null;
  onSelect: () => void;
  onRevoke: () => void;
  onList: () => void;
  entries: SharedEntry[];
  rejections: EntryRejection[];
  scanning: boolean;
  error: string;
  transfers: FileTransferSnapshot[];
  transferTargets: PresenceState['participants'];
  onSendFile: (relativePath: string, toParticipantId: string) => void;
  onCancelTransfer: (jobId: string) => void;
  onRefreshTransfers: () => void;
  onForgetTransfer: (jobId: string) => void;
  onConsumeTransfer: (jobId: string) => void;
  available: boolean;
}) {
  const [transferTargetId, setTransferTargetId] = useState('');
  const fileEntries = entries.filter((entry) => !entry.isDirectory);
  return <section className="empty-section files-section" aria-labelledby="files-title">
    <div className="empty-section-inner files-inner">
      <span className="empty-section-kicker">Arquivos compartilhados</span>
      <h1 id="files-title">Diretório autorizado</h1>
      <p>Você escolhe explicitamente um diretório. A listagem mostra apenas o conteúdo controlado dentro dele; o sistema de arquivos inteiro não é exposto. Recebimentos usam uma área temporária controlada do aplicativo.</p>
      {!authorizedDir ? (
        <div className="room-empty compact"><span className="empty-avatar">+</span><strong>Nenhum diretório autorizado</strong><p>Selecione uma pasta para permitir a listagem local.</p></div>
      ) : (
        <>
          <div className="files-authorized">
            <code>{authorizedDir.path}</code>
            <div className="files-actions">
              <button className="ghost" onClick={onList} disabled={scanning || !available}>Listar conteúdo</button>
              <button className="ghost" onClick={onRevoke}>Revogar autorização</button>
            </div>
          </div>
          {scanning && <p className="room-note">Listando…</p>}
          {error && <small className="room-error">{error}</small>}
          {entries.length === 0 && rejections.length === 0 && !scanning && !error && <p className="room-note">Diretório vazio ou ainda não listado.</p>}
          {entries.length > 0 && (
            <ul className="files-list">
              {entries.map((entry) => (
                <li key={entry.relativePath} className={entry.isDirectory ? 'is-dir' : ''}>
                  <span className="files-name">{entry.relativePath}</span>
                  <small>{entry.isDirectory ? 'pasta' : formatBytes(entry.size)}</small>
                  {!entry.isDirectory && transferTargets.length > 0 && <button className="ghost" disabled={!transferTargetId || !available} onClick={() => onSendFile(entry.relativePath, transferTargetId)}>Enviar</button>}
                </li>
              ))}
            </ul>
          )}
          {fileEntries.length > 0 && transferTargets.length > 0 && <label className="files-target">Participante destino
            <select value={transferTargetId} onChange={(event) => setTransferTargetId(event.target.value)}>
              <option value="">Selecione um participante</option>
              {transferTargets.map((participant) => <option key={participant.participantId} value={participant.participantId}>{participant.displayName}</option>)}
            </select>
          </label>}
          {rejections.length > 0 && (
            <div className="files-rejections">
              <strong>{rejections.length} item(ns) não incluído(s) por limite ou segurança</strong>
              <ul>
                {rejections.map((rejection) => (
                  <li key={rejection.relativePath}>{rejection.relativePath || '(raiz)'} — {rejection.reason}</li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
      <div className="files-transfers">
        <div className="section-heading"><div><span className="step">M3</span><h2>Transferências locais</h2></div><button className="ghost" onClick={onRefreshTransfers} disabled={!available}>Atualizar</button></div>
        {transfers.length === 0 ? <p className="room-note">Nenhuma transferência registrada nesta sessão. O transporte remoto ainda não foi validado.</p> : (
          <ul className="files-list">
            {transfers.map((transfer) => <li key={transfer.jobId}>
              <span className="files-name">{transfer.jobId}</span>
              <small>{transfer.status} · {Math.round(transfer.progress * 100)}%{transfer.path ? ` · ${transfer.path}` : ''}</small>
              {transfer.status === 'sending' ? <button className="ghost" onClick={() => onCancelTransfer(transfer.jobId)}>Cancelar</button> : transfer.status === 'completed' && transfer.path ? <button className="ghost" onClick={() => onConsumeTransfer(transfer.jobId)}>Consumir e limpar</button> : transfer.status !== 'receiving' && <button className="ghost" onClick={() => onForgetTransfer(transfer.jobId)}>Remover registro</button>}
            </li>)}
          </ul>
        )}
      </div>
      {!available && <small className="room-note">Seleção de diretório disponível no executável Electron; esta inspeção web não abre o seletor.</small>}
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
