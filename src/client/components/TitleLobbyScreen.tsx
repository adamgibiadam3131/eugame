import React, { useEffect, useState } from 'react';
import {
  Play,
  Users,
  Search,
  Copy,
  Check,
  Trash2,
  ArrowLeft,
  Wifi,
  WifiOff,
  Compass,
} from 'lucide-react';
import type {
  DifficultyLevel,
  MapId,
  RegionGroup,
  RoomLobbyState,
  ScenarioId,
} from '../../shared/types.ts';
import { COUNTRIES, COUNTRY_LIST } from '../../shared/data/countries.ts';
import { SCENARIOS } from '../../shared/data/scenarios.ts';
import { getCountryDisplay } from '../../shared/utils/gameHelpers.ts';
import { CountryFlag } from './CountryFlag.tsx';
import { deleteSaveApi, listSavesApi, type SaveMetaItem } from '../network/GameClient.ts';

interface TitleLobbyScreenProps {
  lobby: RoomLobbyState | null;
  playerId: string;
  playerName: string;
  onChangePlayerName: (name: string) => void;
  selectedMapId: MapId;
  onChangeMapId: (mapId: MapId) => void;
  availableCountryIds: Set<string>;
  selectedLobbyCountryId: string;
  onSelectLobbyCountryId: (cid: string) => void;
  lobbyScenarioId: ScenarioId;
  onChangeScenarioId: (sid: ScenarioId) => void;
  connected?: boolean;
  transportMode?: 'ws' | 'p2p' | 'local';
  isJoiningP2P?: boolean;
  onStartSingleplayer: (opts: {
    mapId: MapId;
    countryId: string;
    scenarioId: ScenarioId;
    difficulty: DifficultyLevel;
    victoryThreshold: 75 | 80;
  }) => void;
  onCreateMultiplayerRoom: (opts: {
    mapId: MapId;
    scenarioId: ScenarioId;
    difficulty: DifficultyLevel;
    victoryThreshold: 75 | 80;
    maxHumanPlayers: number;
    useServerWs?: boolean;
  }) => void;
  onJoinMultiplayerRoom: (code: string, useServerWs?: boolean) => void;
  onLoadSavedGame: (slotId: string) => void;
  onLobbySelectCountry: (countryId: string) => void;
  onLobbyToggleReady: () => void;
  onLobbyStartGame: () => void;
  onLobbyUpdateMap?: (mapId: MapId) => void;
  onLeaveLobby: () => void;
  errorMessage: string | null;
}

const EUROPE_REGIONS: ('Tümü' | RegionGroup)[] = [
  'Tümü',
  'Avrupa',
  'Türkiye ve Kafkasya',
  'Orta Doğu',
  'Arap Yarımadası',
  'Kuzey Afrika',
];

const WORLD_REGIONS: ('Tümü' | RegionGroup)[] = [
  ...EUROPE_REGIONS,
  'Kuzey Amerika',
  'Güney Amerika',
  'Asya ve Pasifik',
  'Afrika',
];

export const TitleLobbyScreen: React.FC<TitleLobbyScreenProps> = ({
  lobby,
  playerId,
  playerName,
  onChangePlayerName,
  selectedMapId,
  onChangeMapId,
  availableCountryIds,
  selectedLobbyCountryId,
  onSelectLobbyCountryId,
  lobbyScenarioId,
  onChangeScenarioId,
  connected = false,
  transportMode = 'p2p',
  isJoiningP2P = false,
  onStartSingleplayer,
  onCreateMultiplayerRoom,
  onJoinMultiplayerRoom,
  onLoadSavedGame,
  onLobbySelectCountry,
  onLobbyToggleReady,
  onLobbyStartGame,
  onLobbyUpdateMap,
  onLeaveLobby,
  errorMessage,
}) => {
  const [tab, setTab] = useState<'single' | 'multi' | 'saves'>('single');
  const [search, setSearch] = useState('');
  const [regionFilter, setRegionFilter] = useState<'Tümü' | RegionGroup>('Tümü');
  const [difficulty, setDifficulty] = useState<DifficultyLevel>('normal');
  const [victoryThreshold, setVictoryThreshold] = useState<75 | 80>(75);
  const [maxHumanPlayers, setMaxHumanPlayers] = useState<number>(5);
  const [joinCode, setJoinCode] = useState('');
  const [useServerWs, setUseServerWs] = useState(false);
  const [saves, setSaves] = useState<SaveMetaItem[]>([]);
  const [copiedCode, setCopiedCode] = useState(false);

  const effectiveMapId: MapId = lobby?.mapId || selectedMapId;
  const activeRegions = effectiveMapId === 'world' ? WORLD_REGIONS : EUROPE_REGIONS;

  useEffect(() => {
    if (!activeRegions.includes(regionFilter)) {
      setRegionFilter('Tümü');
    }
  }, [effectiveMapId, regionFilter, activeRegions]);

  useEffect(() => {
    if (tab === 'saves') {
      listSavesApi().then(setSaves);
    }
  }, [tab]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const p2pCode = params.get('p2p');
    const wsCode = params.get('room');
    if (p2pCode) {
      setTab('multi');
      setUseServerWs(false);
      setJoinCode(p2pCode.toUpperCase());
    } else if (wsCode) {
      setTab('multi');
      setUseServerWs(true);
      setJoinCode(wsCode.toUpperCase());
    }
  }, []);

  const effectiveScenarioId: ScenarioId = lobby?.scenarioId || lobbyScenarioId;
  const activeScenario = SCENARIOS[effectiveScenarioId] || SCENARIOS['1939_alt'];

  const filteredCountries = COUNTRY_LIST.filter((c) => {
    if (!availableCountryIds.has(c.id)) return false;
    const disp = getCountryDisplay(null, c.id, effectiveScenarioId);
    const matchRegion = regionFilter === 'Tümü' || c.region === regionFilter;
    const matchSearch =
      !search.trim() ||
      disp.name.toLowerCase().includes(search.toLowerCase()) ||
      disp.leader.toLowerCase().includes(search.toLowerCase());
    return matchRegion && matchSearch;
  });

  const activeCountry =
    (availableCountryIds.has(selectedLobbyCountryId) ? COUNTRIES[selectedLobbyCountryId] : null) ||
    COUNTRIES.TUR;
  const activeCountryDisp = getCountryDisplay(null, activeCountry.id, effectiveScenarioId);
  const meInLobby = lobby?.players.find((p) => p.playerId === playerId);

  const handleCopyInvite = () => {
    if (!lobby) return;
    const queryKey = transportMode === 'ws' ? 'room' : 'p2p';
    const url = `${window.location.origin}${window.location.pathname}?${queryKey}=${lobby.roomCode}`;
    navigator.clipboard?.writeText(url);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2200);
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-between p-4 sm:p-6 lg:p-10 pointer-events-none">
      {/* Asymmetric theater scrim leaving animated strategy map visible on the right */}
      <div className="absolute inset-0 bg-gradient-to-r from-[#060911]/95 via-[#080d18]/75 to-[#080d18]/18 pointer-events-none" />

      <div className="relative z-10 w-full max-w-[850px] max-h-[92vh] flex flex-col cmd-panel rounded-[2px] overflow-hidden pointer-events-auto">
        <div className="h-[1px] w-full bg-gradient-to-r from-[#c59b43]/85 via-[#c59b43]/30 to-transparent" />

        {/* Command Header */}
        <div className="px-6 py-3.5 border-b border-white/10 flex flex-wrap items-center justify-between gap-4 bg-[#090d14]/95">
          <div className="flex items-center gap-3.5">
            <Compass className="w-6 h-6 text-[#c59b43] shrink-0" />
            <div>
              <div className="text-[10px] font-mono-num uppercase tracking-[0.2em] text-[#c59b43]">
                {activeScenario.startDate.toUpperCase()} · GENELKURMAY HAREKÂT MASASI
              </div>
              <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-wider text-slate-50 leading-none mt-0.5">
                {effectiveMapId === 'world' ? 'WORLD CONQUEST' : 'EUROPEAN CONQUEST'}{' '}
                {effectiveScenarioId === 'modern_2025' ? '2025' : '1939'}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[11px] uppercase tracking-wider text-slate-400 hidden sm:inline">
              Komutan:
            </span>
            <input
              type="text"
              value={playerName}
              onChange={(e) => onChangePlayerName(e.target.value)}
              placeholder="Komutan Adı"
              maxLength={20}
              className="w-40 px-3 py-1.5 rounded-[2px] bg-[#0d1420] border border-white/15 text-xs font-medium text-slate-100 focus:outline-none focus:border-[#c59b43]"
            />
          </div>
        </div>

        {errorMessage && (
          <div className="mx-6 mt-3 px-4 py-2 rounded-[2px] bg-[#3b151a]/90 border border-rose-400/40 text-xs text-rose-200">
            {errorMessage}
          </div>
        )}

        {isJoiningP2P && !lobby && (
          <div className="mx-6 mt-3 px-4 py-2 rounded-[2px] bg-[#16273c]/90 border border-sky-400/40 text-xs text-sky-200 flex items-center justify-between">
            <span>P2P Online odaya bağlanılıyor... Kurucu bağlantısı doğrulanıyor.</span>
            <button
              onClick={onLeaveLobby}
              className="px-2.5 py-1 rounded-[2px] border border-white/15 text-slate-200 text-[11px] font-semibold"
            >
              İptal
            </button>
          </div>
        )}

        {/* Active Multiplayer Lobby */}
        {lobby ? (
          <div className="p-6 flex flex-col gap-4 overflow-y-auto">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b border-white/10">
              <div className="flex items-center gap-3">
                <button
                  onClick={onLeaveLobby}
                  className="px-3 py-1.5 rounded-[2px] border border-white/15 hover:border-white/30 text-slate-200 text-xs font-medium flex items-center gap-1.5 transition-colors"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Ayrıl
                </button>
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-slate-400 flex items-center gap-2">
                    <span>{transportMode === 'ws' ? 'Yerel Sunucu' : 'P2P Çevrimiçi Oda'}</span>
                    <span>·</span>
                    <span>{effectiveMapId === 'world' ? 'Dünya Haritası' : 'Avrupa Haritası'}</span>
                    <span>·</span>
                    <span
                      className={`inline-flex items-center gap-1 font-semibold ${
                        connected ? 'text-emerald-400' : 'text-amber-300'
                      }`}
                    >
                      {connected ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
                      {connected ? 'Bağlı' : 'Sinyal Kuruluyor'}
                    </span>
                  </div>
                  <div className="font-mono-num text-2xl font-bold text-[#c59b43] tracking-[0.2em]">
                    {lobby.roomCode}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {meInLobby?.isHost && onLobbyUpdateMap && (
                  <div className="flex rounded-[2px] overflow-hidden border border-white/15 bg-[#0c1320]">
                    <button
                      onClick={() => onLobbyUpdateMap('europe')}
                      className={`px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                        effectiveMapId === 'europe'
                          ? 'bg-[#2a2112] text-[#f0d18a]'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Avrupa
                    </button>
                    <button
                      onClick={() => onLobbyUpdateMap('world')}
                      className={`px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                        effectiveMapId === 'world'
                          ? 'bg-[#2a2112] text-[#f0d18a]'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Dünya
                    </button>
                  </div>
                )}
                <button
                  onClick={handleCopyInvite}
                  className="px-4 py-2 rounded-[2px] border border-[#c59b43]/55 text-[#f0d18a] hover:bg-[#2a2112] text-xs font-semibold flex items-center gap-2 transition-colors"
                >
                  {copiedCode ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-[#c59b43]" />
                  )}
                  {copiedCode ? 'Bağlantı Kopyalandı' : 'Davet Bağlantısı'}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 md:divide-x divide-white/10 gap-5 md:gap-0">
              {/* Players Ledger */}
              <div className="md:pr-5 flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-center justify-between text-xs text-slate-400 pb-2 border-b border-white/10">
                    <span className="font-semibold text-slate-200 flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-[#c59b43]" />
                      Komutanlar ({lobby.players.length}/{lobby.maxHumanPlayers})
                    </span>
                    <span className="font-mono-num">Zafer: %{lobby.victoryThreshold}</span>
                  </div>

                  <div className="divide-y divide-white/[0.07] max-h-56 overflow-y-auto">
                    {lobby.players.map((p) => (
                      <div key={p.playerId} className="py-2 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          {p.countryId ? (
                            <CountryFlag countryId={p.countryId} className="w-7 h-4" />
                          ) : (
                            <div className="w-7 h-4 rounded-[2px] bg-white/[0.06] border border-white/12" />
                          )}
                          <div className="truncate">
                            <div className="text-xs font-semibold text-slate-100 truncate">
                              {p.name} {p.isHost && '· Kurucu'}
                            </div>
                            <div className="text-[11px] text-slate-400">
                              {p.countryId ? COUNTRIES[p.countryId]?.name : 'Devlet seçilmedi'}
                            </div>
                          </div>
                        </div>
                        <span
                          className={`text-[11px] font-semibold ${
                            p.ready ? 'text-emerald-400' : 'text-amber-300'
                          }`}
                        >
                          {p.ready ? 'Hazır' : 'Bekliyor'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex gap-2 pt-2 border-t border-white/10">
                  <button
                    onClick={onLobbyToggleReady}
                    className={`flex-1 py-2 rounded-[2px] text-xs font-semibold border transition-colors ${
                      meInLobby?.ready
                        ? 'bg-emerald-950/60 border-emerald-400/50 text-emerald-200'
                        : 'border-white/15 text-slate-200 hover:border-white/30'
                    }`}
                  >
                    {meInLobby?.ready ? 'Hazırım' : 'Hazır Ol'}
                  </button>

                  {meInLobby?.isHost && (
                    <button
                      onClick={onLobbyStartGame}
                      className="flex-1 py-2 rounded-[2px] bg-[#c59b43] hover:bg-[#d6ac53] text-[#080c13] text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      Harekâtı Başlat
                    </button>
                  )}
                </div>
              </div>

              {/* Country Pick for MP */}
              <div className="md:pl-5 flex flex-col gap-2.5">
                <div className="text-xs font-semibold text-slate-200">
                  Devlet Seçimi ({filteredCountries.length})
                </div>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Ülke ara..."
                    className="w-full pl-8 pr-3 py-1.5 rounded-[2px] bg-[#0d1420] border border-white/15 text-xs text-slate-100 focus:outline-none focus:border-[#c59b43]"
                  />
                </div>
                <div className="divide-y divide-white/[0.06] max-h-56 overflow-y-auto border-y border-white/10">
                  {filteredCountries.map((c) => {
                    const cDisp = getCountryDisplay(null, c.id, effectiveScenarioId);
                    const takenBy = lobby.players.find(
                      (p) => p.countryId === c.id && p.playerId !== playerId
                    );
                    const isMine = meInLobby?.countryId === c.id;
                    return (
                      <button
                        key={c.id}
                        disabled={Boolean(takenBy)}
                        onClick={() => onLobbySelectCountry(c.id)}
                        className={`w-full flex items-center justify-between px-2 py-2 text-left text-xs transition-colors ${
                          isMine
                            ? 'bg-[#2a2112]/90 text-white'
                            : takenBy
                            ? 'text-slate-600 cursor-not-allowed'
                            : 'text-slate-200 hover:bg-white/[0.04]'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <CountryFlag
                            countryId={c.id}
                            scenarioId={effectiveScenarioId}
                            className="w-6 h-4"
                          />
                          <span className="font-medium">{cDisp.name}</span>
                        </div>
                        <span className="text-[10px] text-slate-400">
                          {takenBy ? takenBy.name : c.region}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        ) : (
          /* Mode Tabs */
          <div className="flex flex-col flex-1 min-h-0">
            <div className="px-6 flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#0b1019]">
              <div className="flex items-center gap-6">
                <button
                  onClick={() => setTab('single')}
                  className={`py-2.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap ${
                    tab === 'single'
                      ? 'border-[#c59b43] text-[#f0d18a]'
                      : 'border-transparent text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Tek Oyunculu Sefer
                </button>
                <button
                  onClick={() => setTab('multi')}
                  className={`py-2.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap ${
                    tab === 'multi'
                      ? 'border-[#c59b43] text-[#f0d18a]'
                      : 'border-transparent text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Çevrimiçi Çok Oyunculu (P2P)
                </button>
                <button
                  onClick={() => setTab('saves')}
                  className={`py-2.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap ${
                    tab === 'saves'
                      ? 'border-[#c59b43] text-[#f0d18a]'
                      : 'border-transparent text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Kayıtlı Harekatlar
                </button>
              </div>

              {tab !== 'saves' && (
                <div className="flex rounded-[2px] overflow-hidden border border-white/15 bg-[#0d1420] my-1.5">
                  <button
                    onClick={() => onChangeMapId('europe')}
                    className={`px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      selectedMapId === 'europe'
                        ? 'bg-[#2a2112] text-[#f0d18a]'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Avrupa (67)
                  </button>
                  <button
                    onClick={() => onChangeMapId('world')}
                    className={`px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      selectedMapId === 'world'
                        ? 'bg-[#2a2112] text-[#f0d18a]'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Dünya (101)
                  </button>
                </div>
              )}
            </div>

            {tab === 'single' && (
              <div className="p-6 grid grid-cols-1 md:grid-cols-12 md:divide-x divide-white/10 gap-5 md:gap-0 overflow-y-auto">
                {/* Country Selection Ledger */}
                <div className="md:col-span-7 md:pr-5 flex flex-col gap-2.5">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Ülke veya devlet başkanı ara (ör. Türkiye, Özbekistan, Kazakistan)..."
                      className="w-full pl-9 pr-3 py-2 rounded-[2px] bg-[#0d1420] border border-white/15 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#c59b43]"
                    />
                  </div>

                  <div className="flex flex-wrap gap-x-3 gap-y-1 border-b border-white/10 pb-2 text-[11px]">
                    {activeRegions.map((reg) => (
                      <button
                        key={reg}
                        onClick={() => setRegionFilter(reg)}
                        className={`font-medium transition-colors ${
                          regionFilter === reg
                            ? 'text-[#c59b43] underline underline-offset-4'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {reg}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 gap-1.5 max-h-64 overflow-y-auto pr-1">
                    {filteredCountries.map((c) => {
                      const active = c.id === activeCountry.id;
                      const cDisp = getCountryDisplay(null, c.id, effectiveScenarioId);
                      return (
                        <button
                          key={c.id}
                          onClick={() => onSelectLobbyCountryId(c.id)}
                          className={`flex items-center gap-2.5 px-2.5 py-2 rounded-[2px] border text-left transition-colors ${
                            active
                              ? 'bg-[#2a2112]/90 border-[#c59b43] text-white'
                              : 'bg-white/[0.02] border-white/10 text-slate-200 hover:border-white/25'
                          }`}
                        >
                          <CountryFlag
                            countryId={c.id}
                            scenarioId={effectiveScenarioId}
                            className="w-7 h-4.5"
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-semibold truncate">{cDisp.name}</div>
                            <div className="text-[10px] text-slate-400 truncate">{cDisp.leader}</div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Nation Dossier & Config */}
                <div className="md:col-span-5 md:pl-5 flex flex-col justify-between gap-4">
                  <div className="space-y-3">
                    <div className="flex items-center gap-3 pb-3 border-b border-white/10">
                      <CountryFlag
                        countryId={activeCountry.id}
                        scenarioId={effectiveScenarioId}
                        className="w-12 h-8"
                      />
                      <div className="min-w-0">
                        <div className="font-display text-2xl font-bold text-white leading-none truncate">
                          {activeCountryDisp.name}
                        </div>
                        <div className="text-xs text-slate-400 mt-1 truncate">
                          {activeCountryDisp.leader} · {activeCountry.region}
                        </div>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[10px] uppercase tracking-wider font-semibold text-slate-400 mb-1">
                        Senaryo Seçimi
                      </label>
                      <select
                        value={lobbyScenarioId}
                        onChange={(e) => onChangeScenarioId(e.target.value as ScenarioId)}
                        className="w-full px-3 py-2 rounded-[2px] bg-[#0d1420] border border-white/15 text-xs text-slate-100 focus:outline-none focus:border-[#c59b43]"
                      >
                        <option value="modern_2025">{SCENARIOS.modern_2025.name}</option>
                        <option value="1939_alt">{SCENARIOS['1939_alt'].name}</option>
                        <option value="1939_hist">{SCENARIOS['1939_hist'].name}</option>
                      </select>
                      <p className="text-[11px] text-slate-400 mt-1.5 leading-snug">
                        {SCENARIOS[lobbyScenarioId].description}
                      </p>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] uppercase tracking-wider font-semibold text-slate-400 mb-1">
                          Zorluk
                        </label>
                        <select
                          value={difficulty}
                          onChange={(e) => setDifficulty(e.target.value as DifficultyLevel)}
                          className="w-full px-2.5 py-2 rounded-[2px] bg-[#0d1420] border border-white/15 text-xs text-slate-100 focus:outline-none focus:border-[#c59b43]"
                        >
                          <option value="easy">Kolay</option>
                          <option value="normal">Normal</option>
                          <option value="hard">Zor</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] uppercase tracking-wider font-semibold text-slate-400 mb-1">
                          Zafer Sınırı
                        </label>
                        <select
                          value={victoryThreshold}
                          onChange={(e) => setVictoryThreshold(Number(e.target.value) as 75 | 80)}
                          className="w-full px-2.5 py-2 rounded-[2px] bg-[#0d1420] border border-white/15 text-xs text-slate-100 focus:outline-none focus:border-[#c59b43]"
                        >
                          <option value={75}>%75 Kara</option>
                          <option value={80}>%80 Kara</option>
                        </select>
                      </div>
                    </div>
                  </div>

                  <button
                    onClick={() =>
                      onStartSingleplayer({
                        mapId: selectedMapId,
                        countryId: activeCountry.id,
                        scenarioId: lobbyScenarioId,
                        difficulty,
                        victoryThreshold,
                      })
                    }
                    className="w-full py-2.5 rounded-[2px] bg-[#c59b43] hover:bg-[#d6ac53] text-[#080c13] font-bold text-sm tracking-wide flex items-center justify-center gap-2 transition-colors"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    SEFERBERLİĞİ BAŞLAT
                  </button>
                </div>
              </div>
            )}

            {tab === 'multi' && (
              <div className="p-6 space-y-4 overflow-y-auto">
                <div className="grid grid-cols-1 md:grid-cols-2 md:divide-x divide-white/10 gap-5 md:gap-0">
                  <div className="md:pr-5 flex flex-col justify-between gap-4">
                    <div className="space-y-3">
                      <h2 className="font-display text-xl font-bold text-white border-b border-white/10 pb-1.5">
                        Yeni P2P Oda Kur
                      </h2>
                      <p className="text-xs text-slate-400 leading-relaxed">
                        {selectedMapId === 'world' ? 'Dünya' : 'Avrupa'} haritası için paylaşılabilir
                        davet bağlantısı oluşturun.
                      </p>

                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[10px] uppercase tracking-wider text-slate-400 mb-1">
                            Oyuncu Sayısı
                          </label>
                          <select
                            value={maxHumanPlayers}
                            onChange={(e) => setMaxHumanPlayers(Number(e.target.value))}
                            className="w-full px-2.5 py-2 rounded-[2px] bg-[#0d1420] border border-white/15 text-xs text-slate-100"
                          >
                            <option value={5}>5 Oyuncu</option>
                            <option value={2}>2 Oyuncu</option>
                            <option value={8}>8 Oyuncu</option>
                            <option value={12}>12 Oyuncu</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] uppercase tracking-wider text-slate-400 mb-1">
                            Zafer Sınırı
                          </label>
                          <select
                            value={victoryThreshold}
                            onChange={(e) =>
                              setVictoryThreshold(Number(e.target.value) as 75 | 80)
                            }
                            className="w-full px-2.5 py-2 rounded-[2px] bg-[#0d1420] border border-white/15 text-xs text-slate-100"
                          >
                            <option value={75}>%75 Kontrol</option>
                            <option value={80}>%80 Kontrol</option>
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <select
                          value={lobbyScenarioId}
                          onChange={(e) => onChangeScenarioId(e.target.value as ScenarioId)}
                          className="px-2.5 py-2 rounded-[2px] bg-[#0d1420] border border-white/15 text-xs text-slate-100"
                        >
                          <option value="modern_2025">2025 Güncel Dünya</option>
                          <option value="1939_alt">1939 Alternatif</option>
                          <option value="1939_hist">1939 Tarihsel</option>
                        </select>
                        <select
                          value={difficulty}
                          onChange={(e) => setDifficulty(e.target.value as DifficultyLevel)}
                          className="px-2.5 py-2 rounded-[2px] bg-[#0d1420] border border-white/15 text-xs text-slate-100"
                        >
                          <option value="easy">Kolay AI</option>
                          <option value="normal">Normal AI</option>
                          <option value="hard">Zor AI</option>
                        </select>
                      </div>
                    </div>

                    <button
                      onClick={() =>
                        onCreateMultiplayerRoom({
                          mapId: selectedMapId,
                          scenarioId: lobbyScenarioId,
                          difficulty,
                          victoryThreshold,
                          maxHumanPlayers,
                          useServerWs,
                        })
                      }
                      className="w-full py-2.5 rounded-[2px] bg-[#c59b43] hover:bg-[#d6ac53] text-[#080c13] font-bold text-sm transition-colors"
                    >
                      Oda Oluştur ve Link Al
                    </button>
                  </div>

                  <div className="md:pl-5 flex flex-col justify-between gap-4">
                    <div className="space-y-3">
                      <h2 className="font-display text-xl font-bold text-white border-b border-white/10 pb-1.5">
                        Oda Koduyla Katıl
                      </h2>
                      <p className="text-xs text-slate-400 leading-relaxed">
                        Arkadaşınızın paylaştığı 6 haneli P2P oda kodunu girin veya ?p2p= davet
                        linkini açın.
                      </p>
                      <input
                        type="text"
                        value={joinCode}
                        onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                        placeholder="ÖR: A7K9M2"
                        maxLength={10}
                        className="w-full px-4 py-3 rounded-[2px] bg-[#0d1420] border border-white/15 font-mono-num text-lg tracking-[0.25em] text-center text-[#c59b43] uppercase focus:outline-none focus:border-[#c59b43]"
                      />
                    </div>
                    <button
                      disabled={!joinCode.trim()}
                      onClick={() => onJoinMultiplayerRoom(joinCode, useServerWs)}
                      className="w-full py-2.5 rounded-[2px] border border-[#c59b43]/55 hover:bg-[#2a2112] disabled:opacity-35 text-[#f0d18a] font-bold text-sm transition-colors"
                    >
                      Odaya Bağlan
                    </button>
                  </div>
                </div>

                <label className="flex items-center gap-2 text-[11px] text-slate-400 cursor-pointer pt-2 border-t border-white/10">
                  <input
                    type="checkbox"
                    checked={useServerWs}
                    onChange={(e) => setUseServerWs(e.target.checked)}
                    className="rounded-[2px] border-white/20 bg-[#0d1420]"
                  />
                  <span>
                    WebRTC yerine yerel sunucu WebSocket modu kullan (yalnızca aynı yerel sunucuda)
                  </span>
                </label>
              </div>
            )}

            {tab === 'saves' && (
              <div className="p-6 max-h-80 overflow-y-auto divide-y divide-white/[0.07]">
                {saves.length === 0 ? (
                  <div className="text-center py-10 text-xs text-slate-400">
                    Henüz kaydedilmiş bir harekât bulunmuyor.
                  </div>
                ) : (
                  saves.map((s) => (
                    <div key={s.slotId} className="py-3 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        {s.humanCountryIds[0] && (
                          <CountryFlag countryId={s.humanCountryIds[0]} className="w-8 h-5" />
                        )}
                        <div>
                          <div className="text-sm font-semibold text-slate-100">{s.slotName}</div>
                          <div className="text-[11px] text-slate-400 font-mono-num">
                            {s.mapId === 'world' ? 'Dünya' : 'Avrupa'} · Gün {s.day} ·{' '}
                            {s.mode === 'multiplayer' ? 'Çok Oyunculu' : 'Tek Oyunculu'} ·{' '}
                            {new Date(s.savedAt).toLocaleString('tr-TR')}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => onLoadSavedGame(s.slotId)}
                          className="px-3 py-1.5 rounded-[2px] bg-[#c59b43] hover:bg-[#d6ac53] text-[#080c13] text-xs font-bold transition-colors"
                        >
                          Yükle
                        </button>
                        <button
                          onClick={async () => {
                            await deleteSaveApi(s.slotId);
                            setSaves((prev) => prev.filter((x) => x.slotId !== s.slotId));
                          }}
                          className="p-1.5 rounded-[2px] border border-white/15 hover:bg-[#7f232c] text-slate-400 hover:text-rose-100 transition-colors"
                          title="Kaydı Sil"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        )}

        {/* Footer Controls */}
        <div className="px-6 py-2.5 bg-[#080c13] border-t border-white/10 text-[11px] text-slate-400 flex flex-wrap items-center justify-between gap-2">
          <span>WASD / Sürükle: Haritada Gezin · Tekerlek: Yakınlaştır · Sağ Tık: Hızlı Hareket</span>
          <span className="font-mono-num text-slate-300">1 Saniye = 1 Gün (1x)</span>
        </div>
      </div>
    </div>
  );
};
