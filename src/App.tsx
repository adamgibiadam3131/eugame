import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bell, X } from 'lucide-react';
import rawMapData from './shared/data/mapData.json';
import rawWorldMapData from './shared/data/worldMapData.json';
import type {
  BattleHistoryEntry,
  ClientAction,
  DifficultyLevel,
  GameSpeed,
  GameState,
  MapDataStatic,
  MapId,
  MapMode,
  RoomLobbyState,
  ScenarioId,
} from './shared/types.ts';
import { SCENARIOS } from './shared/data/scenarios.ts';
import {
  canEnterProvince,
  findProvincePath,
  formatCompact,
  formatGameDate,
  getArmyTotal,
  getCountryDisplay,
  getProvinceDisplayName,
  getRelation,
} from './shared/utils/gameHelpers.ts';
import { PhaserMapCanvas } from './client/map/PhaserMapCanvas.tsx';
import type { StrategyMapScene } from './client/map/StrategyMapScene.ts';
import {
  createRoomApi,
  GameSocketClient,
  getLocalSave,
  getOrCreatePlayerId,
} from './client/network/GameClient.ts';
import {
  P2PGuestController,
  P2PHostController,
  type P2PClientTransport,
  type TransportCallbacks,
} from './client/network/P2PTransport.ts';
import { SoundEngine } from './client/audio/SoundEngine.ts';
import { TitleLobbyScreen } from './client/components/TitleLobbyScreen.tsx';
import { TopBar } from './client/components/TopBar.tsx';
import { SideMenus, type ActivePanelId } from './client/components/SideMenus.tsx';
import { ArmyPanel } from './client/components/panels/ArmyPanel.tsx';
import { ResearchPanel } from './client/components/panels/ResearchPanel.tsx';
import { GovernmentPanel } from './client/components/panels/GovernmentPanel.tsx';
import { EconomyPanel } from './client/components/panels/EconomyPanel.tsx';
import { DiplomacyPanel } from './client/components/panels/DiplomacyPanel.tsx';
import { ProductionPanel } from './client/components/panels/ProductionPanel.tsx';
import { AirForcePanel } from './client/components/panels/AirForcePanel.tsx';
import { NavyPanel } from './client/components/panels/NavyPanel.tsx';
import { IntelPanel } from './client/components/panels/IntelPanel.tsx';
import {
  BattlesPanel,
  LeaderboardPanel,
} from './client/components/panels/BattlesLeaderboardPanels.tsx';
import { ProvinceDrawer } from './client/components/ProvinceDrawer.tsx';
import { ArmyDetailModal } from './client/components/ArmyDetailModal.tsx';
import { BattleModal } from './client/components/BattleModal.tsx';
import { VictoryModal } from './client/components/VictoryModal.tsx';
import { TutorialOverlay } from './client/components/TutorialOverlay.tsx';
import { ArmyHotbar } from './client/components/ArmyHotbar.tsx';
import { PeaceTreatyModal } from './client/components/PeaceTreatyModal.tsx';
import { FrontlineBar } from './client/components/FrontlineBar.tsx';
import { BattleReportModal } from './client/components/BattleReportModal.tsx';
import { WorldNewsWidget } from './client/components/WorldNewsWidget.tsx';
import { EventModal } from './client/components/EventModal.tsx';
import { ObjectivesPanel } from './client/components/ObjectivesPanel.tsx';

const MAPS: Record<MapId, MapDataStatic> = {
  europe: { ...(rawMapData as unknown as MapDataStatic), mapId: 'europe' },
  world: { ...(rawWorldMapData as unknown as MapDataStatic), mapId: 'world' },
};

export default function App() {
  const playerId = useMemo(() => getOrCreatePlayerId(), []);
  const [playerName, setPlayerName] = useState<string>(
    () => localStorage.getItem('ec1939_player_name') || 'Başkomutan'
  );
  const [lobby, setLobby] = useState<RoomLobbyState | null>(null);
  const [gameState, setGameState] = useState<GameState | null>(null);
  const [connected, setConnected] = useState(false);
  const [transportMode, setTransportMode] = useState<'ws' | 'p2p' | 'local'>('ws');
  const [isJoiningP2P, setIsJoiningP2P] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const [selectedMapId, setSelectedMapId] = useState<MapId>('europe');
  const [selectedLobbyCountryId, setSelectedLobbyCountryId] = useState<string>('TUR');
  const [lobbyScenarioId, setLobbyScenarioId] = useState<ScenarioId>('1939_alt');

  const [activePanel, setActivePanel] = useState<ActivePanelId>(null);
  const [mapMode, setMapMode] = useState<MapMode>('political');
  const [selectedProvinceId, setSelectedProvinceId] = useState<string | null>(null);
  const [hoveredProvinceId, setHoveredProvinceId] = useState<string | null>(null);
  const [selectedArmyId, setSelectedArmyId] = useState<string | null>(null);
  const [armedArmyId, setArmedArmyId] = useState<string | null>(null);
  const [targetingArmyId, setTargetingArmyId] = useState<string | null>(null);
  const [selectedBattleId, setSelectedBattleId] = useState<string | null>(null);
  const [selectedReportEntry, setSelectedReportEntry] = useState<BattleHistoryEntry | null>(null);
  const [peaceTargetId, setPeaceTargetId] = useState<string | null>(null);
  const [showNotifs, setShowNotifs] = useState(false);
  const [seenNotifCount, setSeenNotifCount] = useState(0);
  const [muted, setMuted] = useState(false);
  const [showTutorial, setShowTutorial] = useState(false);
  const [persistedAchievements, setPersistedAchievements] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('ec1939_achievements');
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  const sceneRef = useRef<StrategyMapScene | null>(null);
  const socketRef = useRef<GameSocketClient | null>(null);
  const p2pRef = useRef<P2PClientTransport | null>(null);
  const prevNotifIdRef = useRef<string | null>(null);
  const initializedReportRef = useRef(false);
  const lastSeenReportIdRef = useRef<string | null>(null);
  const autoJoinedRef = useRef(false);

  const activeMapId: MapId = gameState?.mapId || lobby?.mapId || selectedMapId;
  const activeMapData = MAPS[activeMapId] || MAPS.europe;

  const availableCountryIds = useMemo(
    () => new Set(activeMapData.provinces.map((p) => p.countryId)),
    [activeMapData]
  );

  useEffect(() => {
    if (!availableCountryIds.has(selectedLobbyCountryId)) {
      setSelectedLobbyCountryId('TUR');
    }
  }, [availableCountryIds, selectedLobbyCountryId]);

  useEffect(() => {
    localStorage.setItem('ec1939_player_name', playerName);
  }, [playerName]);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((cur) => (cur === msg ? null : cur));
    }, 2800);
  }, []);

  // Mutual exclusion helpers for unified, uncluttered UI
  const closeFloatingInspectors = useCallback(() => {
    setSelectedProvinceId(null);
    setSelectedArmyId(null);
    setTargetingArmyId(null);
    setSelectedBattleId(null);
    setPeaceTargetId(null);
    setShowNotifs(false);
  }, []);

  const openMainPanel = useCallback(
    (panel: ActivePanelId) => {
      if (panel !== null) {
        closeFloatingInspectors();
      }
      setActivePanel(panel);
    },
    [closeFloatingInspectors]
  );

  const openProvinceDrawer = useCallback((provId: string | null) => {
    setActivePanel(null);
    setSelectedArmyId(null);
    setSelectedBattleId(null);
    setPeaceTargetId(null);
    setShowNotifs(false);
    setSelectedProvinceId(provId);
  }, []);

  const openArmyModal = useCallback((armyId: string | null) => {
    setActivePanel(null);
    setSelectedProvinceId(null);
    setSelectedBattleId(null);
    setPeaceTargetId(null);
    setShowNotifs(false);
    setSelectedArmyId(armyId);
  }, []);

  const openBattleModal = useCallback((battleId: string | null) => {
    setActivePanel(null);
    setSelectedProvinceId(null);
    setSelectedArmyId(null);
    setPeaceTargetId(null);
    setShowNotifs(false);
    setSelectedBattleId(battleId);
  }, []);

  const transportCallbacks = useMemo<TransportCallbacks>(
    () => ({
      onConnectionChange: (ok) => setConnected(ok),
      onError: (msg) => {
        setIsJoiningP2P(false);
        setErrorMsg(msg);
        showToast(msg);
      },
      onSaveConfirmed: (slotName) => {
        SoundEngine.playResearchDone();
        showToast(`Oyun kaydedildi: ${slotName}`);
      },
      onSync: (nextLobby, nextState) => {
        setIsJoiningP2P(false);
        setLobby(nextLobby);
        setGameState(nextState);
        setErrorMsg(null);
        if (nextLobby?.mapId) {
          setSelectedMapId(nextLobby.mapId);
        }

        if (nextState) {
          const latest = nextState.notifications[0];
          if (latest && latest.id !== prevNotifIdRef.current) {
            prevNotifIdRef.current = latest.id;
            if (latest.type === 'war') SoundEngine.playWarDeclared();
            else if (latest.type === 'research') SoundEngine.playResearchDone();
            showToast(`${latest.title} — ${latest.message}`);
          }
          if (nextState.victory) {
            SoundEngine.playVictory();
          }
        }
      },
    }),
    [showToast]
  );

  // Initialize persistent WebSocket client
  useEffect(() => {
    const client = new GameSocketClient(playerId, playerName);
    client.onConnectionChange = transportCallbacks.onConnectionChange;
    client.onError = transportCallbacks.onError;
    client.onSaveConfirmed = transportCallbacks.onSaveConfirmed;
    client.onSync = transportCallbacks.onSync;

    socketRef.current = client;
    return () => {
      client.disconnect();
      p2pRef.current?.disconnect();
      p2pRef.current = null;
    };
  }, [playerId, transportCallbacks]);

  // Show beginner tutorial once on first game start
  useEffect(() => {
    if (gameState && !localStorage.getItem('ec1939_tutorial_seen')) {
      localStorage.setItem('ec1939_tutorial_seen', '1');
      setShowTutorial(true);
    }
  }, [gameState]);

  const myLobbyPlayer = lobby?.players.find((p) => p.playerId === playerId) || null;
  const playerCountryId = myLobbyPlayer?.countryId || null;
  const isHost = Boolean(myLobbyPlayer?.isHost);

  useEffect(() => {
    if (!gameState || !playerCountryId) return;
    const unlocked = gameState.countries[playerCountryId]?.unlockedAchievements || [];
    if (unlocked.length === 0) return;
    setPersistedAchievements((prev) => {
      const merged = Array.from(new Set([...prev, ...unlocked]));
      if (merged.length === prev.length) return prev;
      try {
        localStorage.setItem('ec1939_achievements', JSON.stringify(merged));
      } catch {
        // ignore storage quota errors
      }
      return merged;
    });
  }, [gameState, playerCountryId]);

  const sendAction = useCallback((action: ClientAction) => {
    SoundEngine.playClick();
    if (p2pRef.current) {
      p2pRef.current.sendAction(action);
    } else {
      socketRef.current?.sendAction(action);
    }
  }, []);

  // Keyboard shortcuts during gameplay
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (!gameState) return;

      if (e.code === 'Space') {
        e.preventDefault();
        if (gameState.mode === 'singleplayer' || isHost) {
          sendAction({ type: 'SET_PAUSE', paused: !gameState.paused });
        }
      } else if (e.code === 'Escape') {
        if (selectedReportEntry) setSelectedReportEntry(null);
        else if (peaceTargetId) setPeaceTargetId(null);
        else if (showNotifs) setShowNotifs(false);
        else if (targetingArmyId) setTargetingArmyId(null);
        else if (selectedBattleId) setSelectedBattleId(null);
        else if (activePanel) setActivePanel(null);
        else if (selectedArmyId) setSelectedArmyId(null);
        else if (armedArmyId) setArmedArmyId(null);
        else if (selectedProvinceId) setSelectedProvinceId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    gameState,
    isHost,
    selectedReportEntry,
    peaceTargetId,
    showNotifs,
    targetingArmyId,
    selectedBattleId,
    activePanel,
    selectedArmyId,
    armedArmyId,
    selectedProvinceId,
    sendAction,
  ]);

  // Auto-open BattleReportModal when a new battle involving the player concludes
  useEffect(() => {
    if (!gameState) {
      initializedReportRef.current = false;
      lastSeenReportIdRef.current = null;
      return;
    }
    const latest = gameState.battleHistory[0] || null;
    if (!initializedReportRef.current) {
      initializedReportRef.current = true;
      lastSeenReportIdRef.current = latest?.id || null;
      return;
    }
    if (latest && latest.id !== lastSeenReportIdRef.current) {
      lastSeenReportIdRef.current = latest.id;
      if (
        playerCountryId &&
        (latest.attackerCountryId === playerCountryId ||
          latest.defenderCountryId === playerCountryId) &&
        !gameState.victory
      ) {
        setSelectedReportEntry(latest);
      }
    }
  }, [gameState, playerCountryId]);

  const disconnectAllTransports = useCallback(() => {
    p2pRef.current?.disconnect();
    p2pRef.current = null;
    socketRef.current?.disconnect();
  }, []);

  const handleStartSingleplayer = async (opts: {
    mapId: MapId;
    countryId: string;
    scenarioId: ScenarioId;
    difficulty: DifficultyLevel;
    victoryThreshold: 75 | 80;
  }) => {
    disconnectAllTransports();
    setErrorMsg(null);
    setTransportMode('local');
    setSelectedMapId(opts.mapId);
    const localHost = new P2PHostController({
      mode: 'singleplayer',
      enableNetworkP2P: false,
      playerId,
      playerName,
      mapId: opts.mapId,
      scenarioId: opts.scenarioId,
      difficulty: opts.difficulty,
      victoryThreshold: opts.victoryThreshold,
      maxHumanPlayers: 1,
      countryId: opts.countryId,
      maps: MAPS,
      callbacks: transportCallbacks,
    });
    p2pRef.current = localHost;
    localHost.sendAction({ type: 'START_GAME' });
  };

  const handleCreateMultiplayer = async (opts: {
    mapId: MapId;
    scenarioId: ScenarioId;
    difficulty: DifficultyLevel;
    victoryThreshold: 75 | 80;
    maxHumanPlayers: number;
    useServerWs?: boolean;
  }) => {
    disconnectAllTransports();
    setErrorMsg(null);
    setSelectedMapId(opts.mapId);
    if (opts.useServerWs) {
      try {
        setTransportMode('ws');
        const { lobby: created } = await createRoomApi({
          mode: 'multiplayer',
          playerId,
          playerName,
          mapId: opts.mapId,
          scenarioId: opts.scenarioId,
          difficulty: opts.difficulty,
          victoryThreshold: opts.victoryThreshold,
          maxHumanPlayers: opts.maxHumanPlayers,
        });
        socketRef.current?.connect(created.roomCode, playerName);
      } catch (err) {
        setErrorMsg((err as Error).message);
      }
      return;
    }

    setTransportMode('p2p');
    setConnected(false);
    const p2pHost = new P2PHostController({
      mode: 'multiplayer',
      enableNetworkP2P: true,
      playerId,
      playerName,
      mapId: opts.mapId,
      scenarioId: opts.scenarioId,
      difficulty: opts.difficulty,
      victoryThreshold: opts.victoryThreshold,
      maxHumanPlayers: opts.maxHumanPlayers,
      maps: MAPS,
      callbacks: transportCallbacks,
    });
    p2pRef.current = p2pHost;
  };

  const handleJoinMultiplayer = useCallback(
    (code: string, useServerWs = false) => {
      const clean = code.trim().toUpperCase();
      if (!clean) return;
      disconnectAllTransports();
      setErrorMsg(null);
      if (useServerWs) {
        setTransportMode('ws');
        socketRef.current?.connect(clean, playerName);
        return;
      }
      setTransportMode('p2p');
      setConnected(false);
      setIsJoiningP2P(true);
      p2pRef.current = new P2PGuestController({
        roomCode: clean,
        playerId,
        playerName,
        callbacks: transportCallbacks,
      });
    },
    [disconnectAllTransports, playerId, playerName, transportCallbacks]
  );

  // Auto-join when opened via ?p2p=CODE or ?room=CODE invite URL
  useEffect(() => {
    if (autoJoinedRef.current) return;
    const params = new URLSearchParams(window.location.search);
    const p2pCode = params.get('p2p');
    const wsCode = params.get('room');
    if (p2pCode) {
      autoJoinedRef.current = true;
      handleJoinMultiplayer(p2pCode, false);
    } else if (wsCode) {
      autoJoinedRef.current = true;
      handleJoinMultiplayer(wsCode, true);
    }
  }, [handleJoinMultiplayer]);

  const handleLoadSave = async (slotId: string) => {
    disconnectAllTransports();
    setErrorMsg(null);
    const localRec = getLocalSave(slotId);
    if (localRec) {
      const isMp = localRec.mode === 'multiplayer';
      const saveMapId: MapId = localRec.mapId || localRec.state.mapId || 'europe';
      setSelectedMapId(saveMapId);
      setTransportMode(isMp ? 'p2p' : 'local');
      p2pRef.current = new P2PHostController({
        mode: localRec.mode,
        enableNetworkP2P: isMp,
        playerId,
        playerName,
        mapId: saveMapId,
        scenarioId: (localRec.state.scenarioId as ScenarioId) || '1939_alt',
        difficulty: localRec.state.difficulty,
        victoryThreshold: localRec.state.victoryThreshold,
        maxHumanPlayers: isMp ? 5 : 1,
        loadedState: localRec.state,
        maps: MAPS,
        callbacks: transportCallbacks,
      });
      return;
    }

    try {
      setTransportMode('ws');
      const { lobby: created } = await createRoomApi({
        mode: 'singleplayer',
        playerId,
        playerName,
        loadSlotId: slotId,
      });
      socketRef.current?.connect(created.roomCode, playerName);
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const handleExitToMenu = () => {
    disconnectAllTransports();
    setIsJoiningP2P(false);
    setLobby(null);
    setGameState(null);
    setActivePanel(null);
    setSelectedProvinceId(null);
    setSelectedArmyId(null);
    setArmedArmyId(null);
    setTargetingArmyId(null);
    setSelectedBattleId(null);
    setSelectedReportEntry(null);
    setPeaceTargetId(null);
    setShowNotifs(false);
    setSeenNotifCount(0);
    initializedReportRef.current = false;
    lastSeenReportIdRef.current = null;
    sceneRef.current?.resetCamera();
  };

  const issueArmyMarch = useCallback(
    (armyId: string, targetProvId: string) => {
      if (!gameState || !playerCountryId) return false;
      const army = gameState.armies[armyId];
      if (!army || army.countryId !== playerCountryId) return false;
      if (army.inBattleId) {
        showToast('Bu ordu şu an aktif bir muharebede!');
        return false;
      }
      if (!canEnterProvince(gameState, playerCountryId, targetProvId)) {
        showToast('Bu toprağa ilerlemek için önce Diplomasi ekranından savaş ilan etmelisiniz.');
        return false;
      }
      const path = findProvincePath(gameState, activeMapData, playerCountryId, army.provinceId, targetProvId);
      if (!path || path.length === 0) {
        showToast('Ulaşılabilir kara veya liman rotası bulunamadı (denizaşırı için Taşıma Gemisi gerekir).');
        return false;
      }

      const targetProvOwner = gameState.provinces[targetProvId]?.controllerId;
      const isWarTarget =
        targetProvOwner &&
        targetProvOwner !== playerCountryId &&
        getRelation(gameState.relations, playerCountryId, targetProvOwner).atWar;

      SoundEngine.playMarchOrder();
      if (p2pRef.current) {
        p2pRef.current.sendAction({
          type: 'MOVE_ARMY',
          armyId,
          targetProvinceId: targetProvId,
        });
      } else {
        socketRef.current?.sendAction({
          type: 'MOVE_ARMY',
          armyId,
          targetProvinceId: targetProvId,
        });
      }
      sceneRef.current?.spawnProvincePing(targetProvId, isWarTarget ? 0xef4444 : 0x38bdf8, 52);

      const provName = activeMapData.provinces.find((p) => p.id === targetProvId)?.name || targetProvId;
      showToast(
        isWarTarget
          ? `⚔️ ${army.name} (${getArmyTotal(army.units)}K) → ${provName} cephesine ilerliyor!`
          : `➜ ${army.name} → ${provName} bölgesine hareket ediyor.`
      );
      return true;
    },
    [gameState, activeMapData, playerCountryId, showToast]
  );

  const mapCallbacks = useMemo(
    () => ({
      onSelectProvince: (provId: string) => {
        if (!gameState) {
          const mp = activeMapData.provinces.find((p) => p.id === provId);
          if (mp) {
            const owner =
              SCENARIOS[lobbyScenarioId]?.provinceOwnerOverrides[mp.id] || mp.countryId;
            setSelectedLobbyCountryId(owner);
            if (lobby && lobby.status === 'lobby') {
              sendAction({ type: 'SELECT_COUNTRY', countryId: owner });
            }
          }
          return;
        }

        const activeMoveArmyId =
          targetingArmyId ||
          (selectedArmyId && gameState.armies[selectedArmyId]?.countryId === playerCountryId
            ? selectedArmyId
            : null) ||
          (armedArmyId && gameState.armies[armedArmyId]?.countryId === playerCountryId
            ? armedArmyId
            : null);

        if (activeMoveArmyId && playerCountryId && gameState.armies[activeMoveArmyId]) {
          const activeArmy = gameState.armies[activeMoveArmyId];
          if (activeArmy.provinceId !== provId) {
            if (canEnterProvince(gameState, playerCountryId, provId)) {
              issueArmyMarch(activeMoveArmyId, provId);
              if (targetingArmyId) setTargetingArmyId(null);
              return;
            }
            if (targetingArmyId) {
              issueArmyMarch(activeMoveArmyId, provId);
              setTargetingArmyId(null);
              return;
            }
            setSelectedArmyId(null);
            setArmedArmyId(null);
          }
        }

        SoundEngine.playClick();
        openProvinceDrawer(provId);

        if (playerCountryId) {
          const readyArmiesHere = Object.values(gameState.armies)
            .filter(
              (a) =>
                a.countryId === playerCountryId &&
                a.provinceId === provId &&
                !a.inBattleId &&
                getArmyTotal(a.units) > 0
            )
            .sort((a, b) => getArmyTotal(b.units) - getArmyTotal(a.units));

          if (readyArmiesHere.length > 0) {
            setArmedArmyId(readyArmiesHere[0].id);
          } else if (gameState.provinces[provId]?.controllerId !== playerCountryId) {
            setArmedArmyId(null);
          }
        }
      },
      onRightClickProvince: (provId: string) => {
        if (!gameState || !playerCountryId) return;
        const activeArmy = targetingArmyId || armedArmyId || selectedArmyId;
        if (activeArmy) {
          issueArmyMarch(activeArmy, provId);
        }
      },
      onSelectArmy: (armyId: string) => {
        SoundEngine.playClick();
        openArmyModal(armyId);
        if (gameState?.armies[armyId]?.countryId === playerCountryId) {
          setArmedArmyId(armyId);
        }
        setTargetingArmyId(null);
      },
      onSelectBattle: (battleId: string) => {
        SoundEngine.playClick();
        openBattleModal(battleId);
      },
      onSelectSeaZone: (seaZoneId: string) => {
        if (gameState) {
          const sz = activeMapData.seaZones.find((s) => s.id === seaZoneId);
          if (sz) showToast(`${sz.name} — Deniz Bölgesi`);
        }
      },
      onTargetProvinceChosen: (targetProvId: string) => {
        if (!targetingArmyId) return;
        issueArmyMarch(targetingArmyId, targetProvId);
        setTargetingArmyId(null);
      },
      onHoverProvince: (provId: string | null) => {
        setHoveredProvinceId(provId);
      },
    }),
    [
      gameState,
      activeMapData,
      lobby,
      lobbyScenarioId,
      armedArmyId,
      targetingArmyId,
      selectedArmyId,
      playerCountryId,
      issueArmyMarch,
      openProvinceDrawer,
      openArmyModal,
      openBattleModal,
      sendAction,
      showToast,
    ]
  );

  const playerCountryState =
    gameState && playerCountryId ? gameState.countries[playerCountryId] : null;
  const hasAvailableResearch = Boolean(
    playerCountryState &&
      playerCountryState.activeResearch.length < playerCountryState.maxResearchSlots
  );
  const unreadNotifications = gameState
    ? Math.max(0, gameState.notifications.length - seenNotifCount)
    : 0;

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-slate-950">
      {/* Persistent Phaser 2D Strategy Map */}
      <PhaserMapCanvas
        key={activeMapId}
        mapData={activeMapData}
        gameState={gameState}
        playerCountryId={playerCountryId}
        mapMode={mapMode}
        selectedProvinceId={selectedProvinceId}
        selectedArmyId={selectedArmyId || armedArmyId}
        targetingArmyId={targetingArmyId}
        highlightOwnTargets={Boolean(
          targetingArmyId ||
            (armedArmyId && gameState?.armies[armedArmyId]?.countryId === playerCountryId) ||
            (selectedArmyId && gameState?.armies[selectedArmyId]?.countryId === playerCountryId)
        )}
        lobbyScenarioId={lobbyScenarioId}
        isLobbyPan={!gameState}
        callbacks={mapCallbacks}
        sceneRefOut={sceneRef}
      />

      {/* Title & Multiplayer Lobby Overlay */}
      {!gameState && (
        <TitleLobbyScreen
          lobby={lobby}
          playerId={playerId}
          playerName={playerName}
          onChangePlayerName={setPlayerName}
          selectedMapId={activeMapId}
          onChangeMapId={setSelectedMapId}
          availableCountryIds={availableCountryIds}
          selectedLobbyCountryId={selectedLobbyCountryId}
          onSelectLobbyCountryId={setSelectedLobbyCountryId}
          lobbyScenarioId={lobbyScenarioId}
          onChangeScenarioId={setLobbyScenarioId}
          connected={connected}
          transportMode={transportMode}
          isJoiningP2P={isJoiningP2P}
          onStartSingleplayer={handleStartSingleplayer}
          onCreateMultiplayerRoom={handleCreateMultiplayer}
          onJoinMultiplayerRoom={handleJoinMultiplayer}
          onLoadSavedGame={handleLoadSave}
          onLobbySelectCountry={(cid) => sendAction({ type: 'SELECT_COUNTRY', countryId: cid })}
          onLobbyToggleReady={() => sendAction({ type: 'TOGGLE_READY' })}
          onLobbyStartGame={() => sendAction({ type: 'START_GAME' })}
          onLobbyUpdateMap={(nextMap) =>
            sendAction({ type: 'UPDATE_SETTINGS', mapId: nextMap })
          }
          onLeaveLobby={handleExitToMenu}
          errorMessage={errorMsg}
        />
      )}

      {/* Active Gameplay HUD */}
      {gameState && (
        <>
          <TopBar
            state={gameState}
            playerCountryId={playerCountryId}
            isHost={isHost}
            connected={connected}
            muted={muted}
            unreadNotifications={unreadNotifications}
            notificationsOpen={showNotifs}
            onToggleNotifications={() => {
              const next = !showNotifs;
              if (next) {
                setActivePanel(null);
                closeFloatingInspectors();
                setSeenNotifCount(gameState.notifications.length);
              }
              setShowNotifs(next);
            }}
            onOpenPanel={(panel) => openMainPanel(activePanel === panel ? null : panel)}
            onTogglePause={() => sendAction({ type: 'SET_PAUSE', paused: !gameState.paused })}
            onSetSpeed={(spd: GameSpeed) => sendAction({ type: 'SET_SPEED', speed: spd })}
            onSaveGame={() => {
              const label = `${playerCountryId || 'Oyun'} - Gün ${gameState.day}`;
              sendAction({ type: 'SAVE_GAME', slotName: label });
            }}
            onToggleMute={() => {
              const next = !muted;
              setMuted(next);
              SoundEngine.setMuted(next);
            }}
            onOpenTutorial={() => setShowTutorial(true)}
            onOpenLeaderboard={() => openMainPanel(activePanel === 'leaderboard' ? null : 'leaderboard')}
          />

          <SideMenus
            activePanel={activePanel}
            onSelectPanel={(p) => {
              SoundEngine.playClick();
              openMainPanel(p);
            }}
            mapMode={mapMode}
            onChangeMapMode={setMapMode}
            onZoomIn={() => sceneRef.current?.zoomStep(1.22)}
            onZoomOut={() => sceneRef.current?.zoomStep(0.82)}
            onResetCam={() => sceneRef.current?.resetCamera()}
            onOpenTutorial={() => setShowTutorial(true)}
            onExitGame={handleExitToMenu}
            activeBattleCount={Object.keys(gameState.battles).length}
            hasAvailableResearch={hasAvailableResearch}
          />

          {/* Bottom-Center Army Command Hotbar */}
          {playerCountryId && !activePanel && (
            <ArmyHotbar
              state={gameState}
              mapData={activeMapData}
              playerCountryId={playerCountryId}
              selectedArmyId={selectedArmyId || armedArmyId}
              onSelectArmy={(aid, provId) => {
                SoundEngine.playClick();
                openArmyModal(aid);
                setArmedArmyId(aid);
                setTargetingArmyId(null);
                sceneRef.current?.focusProvince(provId);
              }}
              onOpenArmyPanel={() => {
                SoundEngine.playClick();
                openMainPanel('army');
              }}
            />
          )}

          {/* Multiplayer Room Badge */}
          {lobby && lobby.mode === 'multiplayer' && (
            <div className="fixed top-13 left-15 z-20 px-3 py-1 rounded-[2px] cmd-bar text-[11px] text-slate-300 flex items-center gap-2">
              <span className="font-mono-num font-bold text-emerald-300">
                {transportMode === 'p2p' ? 'P2P' : 'WS'}
              </span>
              <span className="text-slate-500">·</span>
              <span className="font-mono-num font-semibold text-[#c59b43]">{lobby.roomCode}</span>
              <span className="text-slate-400 font-mono-num">
                · {lobby.players.filter((p) => p.connected).length}/{lobby.players.length} Aktif
              </span>
            </div>
          )}

          {/* Active Frontlines Command Strip */}
          {playerCountryId && !activePanel && (
            <FrontlineBar
              state={gameState}
              playerCountryId={playerCountryId}
              hasMpBadge={Boolean(lobby && lobby.mode === 'multiplayer')}
              onAction={sendAction}
              onFocusProvince={(pid) => sceneRef.current?.focusProvince(pid)}
            />
          )}

          {/* Armed / Targeting Banner */}
          {(targetingArmyId ||
            (selectedArmyId && gameState.armies[selectedArmyId]?.countryId === playerCountryId) ||
            (armedArmyId && gameState.armies[armedArmyId]?.countryId === playerCountryId)) &&
            !activePanel && (
              <div className="animate-banner-in fixed top-13 left-1/2 -translate-x-1/2 z-30 px-3.5 py-1.5 rounded-[2px] cmd-bar text-xs flex items-center gap-3">
                <span className="text-amber-100/95">
                  {targetingArmyId
                    ? 'Hedef eyaleti seçmek için haritaya tıklayın'
                    : (() => {
                        const activeObj = gameState.armies[(selectedArmyId || armedArmyId)!];
                        return activeObj
                          ? `${activeObj.name} · ${getArmyTotal(activeObj.units)}K — Kendi, müttefik veya düşman şehrine tıklayarak yürütün`
                          : '';
                      })()}
                </span>
                <button
                  onClick={() => {
                    setTargetingArmyId(null);
                    setSelectedArmyId(null);
                    setArmedArmyId(null);
                  }}
                  className="px-2 py-0.5 rounded-[2px] bg-white/[0.04] border border-white/15 hover:border-[#c59b43]/60 text-slate-300 text-[11px] transition-colors"
                >
                  Seçimi Kaldır
                </button>
              </div>
            )}

          {/* Compact Top-Right Event Toast */}
          {toastMsg && !showNotifs && (
            <div className="animate-banner-in fixed top-13 right-16 z-40 max-w-sm px-3.5 py-1.5 rounded-[2px] cmd-bar text-xs font-medium text-amber-100 pointer-events-none truncate">
              {toastMsg}
            </div>
          )}

          {/* Subtle Hover Province Readout (shows city buildings without cluttering map) */}
          {hoveredProvinceId && !activePanel && (() => {
            const mp = activeMapData.provinces.find((p) => p.id === hoveredProvinceId);
            const ps = gameState.provinces[hoveredProvinceId];
            if (!mp || !ps) return null;
            const ownerDisp = getCountryDisplay(gameState, ps.controllerId);
            const isOccupied = ps.controllerId !== ps.ownerId;
            const legalDisp = isOccupied ? getCountryDisplay(gameState, ps.ownerId) : null;
            return (
              <div className="pointer-events-none fixed bottom-3 right-16 z-20 px-3 py-1.5 rounded-[2px] cmd-bar text-[11px] text-slate-200 flex items-center gap-2.5">
                <span className="font-semibold text-white">{getProvinceDisplayName(gameState, mp)}</span>
                {isOccupied && legalDisp ? (
                  <span className="text-amber-300">
                    · Sahip: {legalDisp.name} · İşgalci: {ownerDisp.name} (Direniş %{Math.round(ps.resistance || 0)})
                  </span>
                ) : (
                  <span className="text-slate-400">· {ownerDisp.name}</span>
                )}
                <span className="font-mono-num text-[#e2bd6b]">
                  · Fabrika {ps.buildings.factory} · Üs {ps.buildings.military_base} · Hava {ps.buildings.airbase}
                  {mp.isPort ? ` · Liman ${ps.buildings.port}` : ''}
                </span>
              </div>
            );
          })()}

          {/* Notification History Drawer */}
          {showNotifs && (
            <div className="animate-panel-in fixed top-13 right-3 z-35 w-[360px] max-w-[calc(100vw-1.5rem)] max-h-[65vh] flex flex-col cmd-panel rounded-[2px] overflow-hidden text-xs">
              <div className="h-px w-full bg-gradient-to-r from-[#c59b43]/80 via-[#c59b43]/25 to-transparent shrink-0" />
              <div className="px-4 py-2.5 bg-[#090d14]/95 border-b border-white/10 flex items-center justify-between">
                <div className="flex items-center gap-2 font-display text-sm font-bold tracking-wider uppercase text-slate-100">
                  <Bell className="w-3.5 h-3.5 text-[#c59b43]" />
                  Bildirim Arşivi ({gameState.notifications.length})
                </div>
                <button
                  type="button"
                  onClick={() => setShowNotifs(false)}
                  className="w-6.5 h-6.5 rounded-[2px] border border-white/12 hover:bg-[#7f232c] text-slate-300 flex items-center justify-center transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="overflow-y-auto divide-y divide-white/[0.07]">
                {gameState.notifications.length === 0 ? (
                  <div className="text-slate-500 text-center py-6">Henüz bildirim yok.</div>
                ) : (
                  gameState.notifications.slice(0, 30).map((n) => (
                    <div key={n.id} className="px-4 py-2.5 hover:bg-white/[0.02] space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`font-semibold ${
                            n.type === 'war'
                              ? 'text-rose-300'
                              : n.type === 'alliance' || n.type === 'peace'
                              ? 'text-emerald-300'
                              : 'text-[#e8c468]'
                          }`}
                        >
                          {n.title}
                        </span>
                        <span className="font-mono-num text-[10px] text-slate-500 shrink-0">
                          {formatGameDate(n.day, gameState.scenarioId)}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 leading-snug">{n.message}</div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* Active Strategy Panels (Mutually Exclusive) */}
          {playerCountryId && activePanel === 'army' && (
            <ArmyPanel
              state={gameState}
              mapData={activeMapData}
              playerCountryId={playerCountryId}
              onAction={sendAction}
              onClose={() => setActivePanel(null)}
            />
          )}

          {playerCountryId && activePanel === 'research' && (
            <ResearchPanel
              state={gameState}
              playerCountryId={playerCountryId}
              onAction={sendAction}
              onClose={() => setActivePanel(null)}
            />
          )}

          {playerCountryId && activePanel === 'economy' && (
            <EconomyPanel
              state={gameState}
              playerCountryId={playerCountryId}
              onAction={sendAction}
              onClose={() => setActivePanel(null)}
            />
          )}

          {playerCountryId && activePanel === 'government' && (
            <GovernmentPanel
              state={gameState}
              mapData={activeMapData}
              playerCountryId={playerCountryId}
              onAction={sendAction}
              onClose={() => setActivePanel(null)}
            />
          )}

          {playerCountryId && activePanel === 'diplomacy' && (
            <DiplomacyPanel
              state={gameState}
              playerCountryId={playerCountryId}
              onAction={sendAction}
              onOpenPeaceModal={(tid) => {
                setActivePanel(null);
                setPeaceTargetId(tid);
              }}
              onClose={() => setActivePanel(null)}
            />
          )}

          {playerCountryId && activePanel === 'production' && (
            <ProductionPanel
              state={gameState}
              playerCountryId={playerCountryId}
              onAction={sendAction}
              onClose={() => setActivePanel(null)}
            />
          )}

          {playerCountryId && activePanel === 'air' && (
            <AirForcePanel
              state={gameState}
              mapData={activeMapData}
              playerCountryId={playerCountryId}
              onAction={sendAction}
              onClose={() => setActivePanel(null)}
            />
          )}

          {playerCountryId && activePanel === 'navy' && (
            <NavyPanel
              state={gameState}
              mapData={activeMapData}
              playerCountryId={playerCountryId}
              onAction={sendAction}
              onClose={() => setActivePanel(null)}
            />
          )}

          {playerCountryId && activePanel === 'intel' && (
            <IntelPanel
              state={gameState}
              mapData={activeMapData}
              playerCountryId={playerCountryId}
              onAction={sendAction}
              onClose={() => setActivePanel(null)}
            />
          )}

          {activePanel === 'battles' && (
            <BattlesPanel
              state={gameState}
              mapData={activeMapData}
              onSelectBattle={(bid) => openBattleModal(bid)}
              onSelectReport={(entry) => {
                setActivePanel(null);
                setSelectedReportEntry(entry);
              }}
              onClose={() => setActivePanel(null)}
            />
          )}

          {activePanel === 'leaderboard' && (
            <LeaderboardPanel
              state={gameState}
              mapData={activeMapData}
              onClose={() => setActivePanel(null)}
            />
          )}

          {playerCountryId && activePanel === 'objectives' && (
            <ObjectivesPanel
              state={gameState}
              mapData={activeMapData}
              playerCountryId={playerCountryId}
              persistedAchievementIds={persistedAchievements}
              onClose={() => setActivePanel(null)}
            />
          )}

          {/* Province Inspector Drawer */}
          {selectedProvinceId && !activePanel && (
            <ProvinceDrawer
              provinceId={selectedProvinceId}
              state={gameState}
              mapData={activeMapData}
              playerCountryId={playerCountryId}
              selectedArmyId={armedArmyId || selectedArmyId}
              onMarchSelectedArmy={(targetProvId) => {
                const aid = armedArmyId || selectedArmyId;
                if (aid) issueArmyMarch(aid, targetProvId);
              }}
              onAction={sendAction}
              onSelectArmy={(aid) => {
                setArmedArmyId(aid);
                openArmyModal(aid);
              }}
              onClose={() => setSelectedProvinceId(null)}
            />
          )}

          {/* Army Detail Modal */}
          {selectedArmyId && gameState.armies[selectedArmyId] && (
            <ArmyDetailModal
              armyId={selectedArmyId}
              state={gameState}
              mapData={activeMapData}
              playerCountryId={playerCountryId}
              isTargeting={targetingArmyId === selectedArmyId}
              onStartTargeting={(aid) => setTargetingArmyId(aid)}
              onCancelTargeting={() => setTargetingArmyId(null)}
              onAction={sendAction}
              onClose={() => {
                setSelectedArmyId(null);
                setTargetingArmyId(null);
              }}
            />
          )}

          {/* Active Battle Modal */}
          {selectedBattleId && gameState.battles[selectedBattleId] && (
            <BattleModal
              battleId={selectedBattleId}
              state={gameState}
              mapData={activeMapData}
              playerCountryId={playerCountryId}
              onAction={sendAction}
              onClose={() => setSelectedBattleId(null)}
            />
          )}

          {/* Post-Battle Report Summary Card */}
          {selectedReportEntry && (
            <BattleReportModal
              entry={selectedReportEntry}
              state={gameState}
              onClose={() => setSelectedReportEntry(null)}
            />
          )}

          {/* Peace Treaty Negotiation Modal */}
          {playerCountryId && peaceTargetId && gameState.countries[peaceTargetId] && (
            <PeaceTreatyModal
              state={gameState}
              mapData={activeMapData}
              playerCountryId={playerCountryId}
              targetCountryId={peaceTargetId}
              onSubmit={(terms) =>
                sendAction({
                  type: 'SEND_PEACE_OFFER',
                  targetCountryId: peaceTargetId,
                  terms,
                })
              }
              onClose={() => setPeaceTargetId(null)}
            />
          )}

          {/* Incoming Peace Offer / AI Counter-Offer Prompt */}
          {playerCountryId &&
            (() => {
              const incomingOffer = (gameState.peaceOffers || []).find(
                (o) => o.toCountryId === playerCountryId
              );
              if (!incomingOffer) return null;
              const senderName = getCountryDisplay(gameState, incomingOffer.fromCountryId).name;
              const tType = incomingOffer.terms.treatyType || 'negotiated';
              const treatyTitle =
                tType === 'white_peace'
                  ? 'Beyaz Barış'
                  : tType === 'ceasefire'
                  ? 'Ateşkes'
                  : tType === 'surrender'
                  ? 'Teslimiyet'
                  : incomingOffer.isCounterOffer
                  ? 'Karşı Teklif'
                  : 'Barış Teklifi';
              return (
                <div className="fixed bottom-24 right-5 z-50 w-[370px] max-w-[calc(100vw-2rem)] p-4 rounded-[2px] cmd-panel border-[#c59b43]/50 space-y-3 text-xs">
                  <div className="font-display text-lg font-bold text-[#c59b43] border-b border-white/10 pb-1.5">
                    {treatyTitle}: {senderName}
                  </div>
                  {incomingOffer.note && (
                    <div className="text-[11px] text-slate-300 leading-snug">{incomingOffer.note}</div>
                  )}
                  <div className="divide-y divide-white/[0.06] text-slate-200">
                    {incomingOffer.terms.demandProvinceIds.length > 0 && (
                      <div className="py-1 flex justify-between">
                        <span className="text-slate-400">
                          {incomingOffer.isCounterOffer ? 'Alınacak Toprak' : 'İstenen Toprak'}
                        </span>
                        <span className="font-mono-num">{incomingOffer.terms.demandProvinceIds.length} eyalet</span>
                      </div>
                    )}
                    {incomingOffer.terms.cedeProvinceIds.length > 0 && (
                      <div className="py-1 flex justify-between">
                        <span className="text-slate-400">Verilen Toprak</span>
                        <span className="font-mono-num">{incomingOffer.terms.cedeProvinceIds.length} eyalet</span>
                      </div>
                    )}
                    {incomingOffer.terms.vassalizeTarget && (
                      <div className="py-1 text-rose-300 font-semibold">Vasallaştırma şartı içeriyor</div>
                    )}
                    {incomingOffer.terms.becomeVassal && (
                      <div className="py-1 text-emerald-300 font-semibold">Rakip vasalınız olmayı kabul ediyor</div>
                    )}
                    {(incomingOffer.terms.reparationsPct || 0) > 0 && (
                      <div className="py-1 flex justify-between">
                        <span className="text-slate-400">Savaş Tazminatı (60g)</span>
                        <span className="font-mono-num text-[#e2bd6b]">%{incomingOffer.terms.reparationsPct} günlük gelir</span>
                      </div>
                    )}
                    {incomingOffer.terms.demilitarizeTarget && (
                      <div className="py-1 text-amber-300 font-semibold">Silahsızlanma şartı (45 gün)</div>
                    )}
                    {incomingOffer.terms.changeRegime && (
                      <div className="py-1 text-amber-300 font-semibold">Rejim değişikliği şartı</div>
                    )}
                    {incomingOffer.terms.baseRights && (
                      <div className="py-1 text-sky-300">Askerî üs ve geçiş hakkı (60g)</div>
                    )}
                    {incomingOffer.terms.tradeTerms && (
                      <div className="py-1 text-sky-300">Zorunlu ticaret şartları (60g)</div>
                    )}
                    {incomingOffer.terms.demandMoney > 0 && (
                      <div className="py-1 flex justify-between">
                        <span className="text-slate-400">Peşin Tazminat</span>
                        <span className="font-mono-num">{formatCompact(incomingOffer.terms.demandMoney)}</span>
                      </div>
                    )}
                    {incomingOffer.terms.demandManpower > 0 && (
                      <div className="py-1 flex justify-between">
                        <span className="text-slate-400">İnsangücü</span>
                        <span className="font-mono-num">{formatCompact(incomingOffer.terms.demandManpower)}</span>
                      </div>
                    )}
                    {incomingOffer.terms.truceDays && (
                      <div className="py-1 flex justify-between">
                        <span className="text-slate-400">Ateşkes Süresi</span>
                        <span className="font-mono-num">{incomingOffer.terms.truceDays} gün</span>
                      </div>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      onClick={() =>
                        sendAction({ type: 'RESPOND_PEACE_OFFER', offerId: incomingOffer.id, accept: true })
                      }
                      className="py-2 rounded-[2px] bg-[#c59b43] hover:bg-[#d6ac53] text-[#090d14] font-bold transition-colors"
                    >
                      Kabul Et
                    </button>
                    <button
                      onClick={() =>
                        sendAction({ type: 'RESPOND_PEACE_OFFER', offerId: incomingOffer.id, accept: false })
                      }
                      className="py-2 rounded-[2px] bg-[#7f232c] hover:bg-[#962a34] border border-rose-400/35 text-rose-50 font-bold transition-colors"
                    >
                      Reddet
                    </button>
                  </div>
                </div>
              );
            })()}

          {/* Bottom-Left World News Live Ticker */}
          <WorldNewsWidget
            news={gameState.worldNews || []}
            scenarioId={gameState.scenarioId}
            activePanel={activePanel}
          />

          {/* Dynamic Event Decision Modal */}
          {playerCountryId &&
            !gameState.victory &&
            (() => {
              const activeEvent = (gameState.activeEvents || []).find(
                (ev) => ev.countryId === playerCountryId
              );
              if (!activeEvent) return null;
              return (
                <EventModal
                  event={activeEvent}
                  scenarioId={gameState.scenarioId}
                  state={gameState}
                  onResolve={(instanceId, choiceId) =>
                    sendAction({ type: 'RESOLVE_EVENT', instanceId, choiceId })
                  }
                />
              );
            })()}

          {/* Victory / Game End Modal */}
          {gameState.victory && (
            <VictoryModal
              victory={gameState.victory}
              scenarioId={gameState.scenarioId}
              onReturnToMenu={handleExitToMenu}
            />
          )}

          {/* Beginner Tutorial */}
          {showTutorial && <TutorialOverlay onClose={() => setShowTutorial(false)} />}
        </>
      )}
    </div>
  );
}
