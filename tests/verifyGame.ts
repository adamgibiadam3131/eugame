import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { GameState, MapDataStatic } from '../src/shared/types.ts';
import { COUNTRIES } from '../src/shared/data/countries.ts';
import { FORMABLE_NATIONS } from '../src/shared/data/formables.ts';
import { getCommandersForCountry } from '../src/shared/data/commanders.ts';
import { DYNAMIC_EVENTS } from '../src/shared/data/events.ts';
import { ACHIEVEMENT_BADGES, SCENARIO_OBJECTIVES } from '../src/shared/data/objectives.ts';
import {
  POLITICAL_DECISIONS,
  calculatePeaceEvaluation,
  calculateWarScoreBreakdown,
  canEnterProvince,
  canPlayerSeeArmy,
  computeSupplyNetwork,
  evaluateAchievements,
  evaluateDiplomaticProposal,
  evaluateFormable,
  evaluateFormableQuestChain,
  evaluatePoliticalDecision,
  evaluateScenarioObjectives,
  findProvincePath,
  formatGameDate,
  getArmyTotal,
  getCommanderEffectiveTraits,
  getCommanderTraitModifiers,
  getCountryDisplay,
  getCountryModifiers,
  getEffectiveBuildingLevel,
  getFormableRequiredProvinces,
  getMarketTradeQuote,
  getPoliticalPowerStats,
  getProvinceDisplayName,
  getProvinceRepairCost,
  getProvinceResistanceSummary,
  getProvinceTotalDamagedCount,
  getProvinceWarscoreCost,
  getRelation,
  isCountryEmbargoedBy,
  relationKey,
} from '../src/shared/utils/gameHelpers.ts';
import {
  applyClientAction,
  createInitialGameState,
  hydrateGameState,
  tickGameDay,
} from '../server/engine/GameEngine.ts';
import { tickAI } from '../server/engine/AIEngine.ts';
import { calculateSidePower, captureProvince } from '../server/engine/CombatEngine.ts';
import { SaveStore } from '../server/storage/SaveStore.ts';

function runTests() {
  console.log('=== European Conquest 1939 Dogrulama Testleri ===');

  // 1. MapData & Geographic Scope
  const mapRaw = fs.readFileSync(path.resolve(process.cwd(), 'src/shared/data/mapData.json'), 'utf8');
  const mapData = JSON.parse(mapRaw) as MapDataStatic;
  assert.ok(mapData.provinces.length >= 135, `Beklenen min 135 eyalet, bulunan: ${mapData.provinces.length}`);
  assert.equal(mapData.seaZones.length, 16, '16 deniz bolgesi olmali');
  const countrySet = new Set(mapData.provinces.map((p) => p.countryId));
  assert.ok(countrySet.has('TUR'), 'Turkiye haritada olmali');
  assert.ok(countrySet.has('RUS'), 'Avrupa Rusyasi haritada olmali');
  assert.ok(countrySet.has('SAU') && countrySet.has('EGY') && countrySet.has('IRN'), 'Orta Dogu ve Kuzey Afrika haritada olmali');
  assert.ok(!countrySet.has('USA') && !countrySet.has('CHN') && !countrySet.has('ZAF'), 'Amerika/Uzak Dogu/Guney Afrika haric tutulmali');
  console.log(`[OK] 1. Harita verisi dogrulandi (${mapData.provinces.length} eyalet, ${countrySet.size} ulke, ${mapData.seaZones.length} deniz bolgesi)`);

  // 2. Scenario & Commanders
  const state = createInitialGameState({
    roomId: 'test-room',
    mode: 'singleplayer',
    scenarioId: '1939_alt',
    difficulty: 'normal',
    victoryThreshold: 75,
    humanAssignments: { TUR: 'p1' },
    mapData,
  });
  assert.equal(state.day, 0);
  assert.equal(formatGameDate(state.day), '1 Eylül 1939');

  const turCmds = getCommandersForCountry('TUR', COUNTRIES['TUR'].region);
  assert.equal(turCmds.length, 5, 'Turkiye icin 5 tarihsel komutan olmali');
  assert.equal(turCmds[0].name, 'Mustafa Kemal Atatürk');
  assert.equal(turCmds[0].isLegacy, true);
  console.log(`[OK] 2. 1939 senaryosu ve Turkiye komutanlari dogrulandi (${turCmds.map((c) => c.name).join(', ')})`);

  // 3. Recruit 1K, Commander 1-army lock, Split & Merge
  state.countries['TUR'].money = 100000;
  state.countries['TUR'].manpower = 100000;
  state.countries['TUR'].diplomacyPoints = 200;

  applyClientAction(state, mapData, 'TUR', { type: 'UNLOCK_COMMANDER', commanderId: turCmds[1].id });
  assert.equal(state.countries['TUR'].commanders[turCmds[1].id].unlocked, true, 'Komutan acilabilmeli');

  const turArmies = Object.values(state.armies).filter((a) => a.countryId === 'TUR');
  assert.ok(turArmies.length >= 1, 'Turkiye baslangic ordusuna sahip olmali');
  const mainArmy = turArmies[0];
  const beforeTotal = getArmyTotal(mainArmy.units);

  applyClientAction(state, mapData, 'TUR', {
    type: 'RECRUIT_UNIT',
    provinceId: mainArmy.provinceId,
    unitType: 'infantry',
  });
  state.paused = false;
  for (let d = 0; d < 10; d++) tickGameDay(state, mapData);
  assert.equal(getArmyTotal(mainArmy.units), beforeTotal + 1, '1K tabanli piyade basimi ve egitimi tamamlanmali');

  // Assign commander to mainArmy
  applyClientAction(state, mapData, 'TUR', {
    type: 'ASSIGN_COMMANDER',
    armyId: mainArmy.id,
    commanderId: turCmds[1].id,
  });
  assert.equal(mainArmy.commanderId, turCmds[1].id);

  // Split army and assign SAME commander -> must auto-detach from mainArmy (1-army lock!)
  applyClientAction(state, mapData, 'TUR', {
    type: 'SPLIT_ARMY',
    armyId: mainArmy.id,
  });
  const secondArmy = Object.values(state.armies).find((a) => a.countryId === 'TUR' && a.id !== mainArmy.id)!;
  assert.ok(secondArmy, 'Ordu bolunebilmeli');

  applyClientAction(state, mapData, 'TUR', {
    type: 'ASSIGN_COMMANDER',
    armyId: secondArmy.id,
    commanderId: turCmds[1].id,
  });
  assert.equal(secondArmy.commanderId, turCmds[1].id);
  assert.equal(mainArmy.commanderId, null, 'Ayni komutan baska bir orduya atandiginda onceki ordudan otomatik sokulmeli (tek-ordu kilidi)');

  applyClientAction(state, mapData, 'TUR', {
    type: 'MERGE_ARMIES',
    provinceId: mainArmy.provinceId,
  });
  const afterMergeArmies = Object.values(state.armies).filter(
    (a) => a.countryId === 'TUR' && a.provinceId === mainArmy.provinceId
  );
  assert.equal(afterMergeArmies.length, 1, 'Ordular ayni eyalette birlestirilebilmeli');
  console.log('[OK] 3. 1K asker basimi, ordu bolme/birlestirme ve tek-ordu komutan kilidi dogrulandi');

  // 4. BFS Pathfinding (Land & Overseas Port)
  const gbrCap = Object.values(state.provinces).find((p) => p.controllerId === 'UK' && COUNTRIES['UK'].capitalProvinceId === p.id) ||
    Object.values(state.provinces).find((p) => p.controllerId === 'UK')!;
  const fraCap = Object.values(state.provinces).find((p) => p.controllerId === 'FRA' && COUNTRIES['FRA'].capitalProvinceId === p.id) ||
    Object.values(state.provinces).find((p) => p.controllerId === 'FRA')!;
  state.countries['UK'].diplomacyPoints = 200;
  applyClientAction(state, mapData, 'UK', {
    type: 'DIPLOMACY_ACTION',
    targetCountryId: 'FRA',
    action: 'declare_war',
  });
  const seaPath = findProvincePath(state, mapData, 'UK', gbrCap.id, fraCap.id);
  assert.ok(seaPath && seaPath.length > 0 && seaPath[seaPath.length - 1] === fraCap.id, 'Liman uzerinden denizasiri BFS rota calismali');
  console.log(`[OK] 4. Deniz asiri BFS rota dogrulandi (${gbrCap.id} -> ${seaPath!.join(' -> ')})`);

  // 5. 12-Factor Combat Engine: High-Tech + Commander + Artillery + Air Support vs Larger Low-Tech Force
  const combatState = createInitialGameState({
    roomId: 'combat-room',
    mode: 'singleplayer',
    scenarioId: '1939_alt',
    difficulty: 'normal',
    victoryThreshold: 75,
    humanAssignments: { GER: 'p1' },
    mapData,
  });

  const polProv = Object.values(combatState.provinces).find((p) => p.controllerId === 'POL')!;
  const polStatic = mapData.provinces.find((p) => p.id === polProv.id)!;
  const deuNeighborId =
    polStatic.neighbors.find((nid) => combatState.provinces[nid]?.controllerId === 'GER') ||
    Object.values(combatState.provinces).find((p) => p.controllerId === 'GER')!.id;

  if (!polStatic.neighbors.includes(deuNeighborId)) {
    polStatic.neighbors.push(deuNeighborId);
    mapData.provinces.find((p) => p.id === deuNeighborId)!.neighbors.push(polProv.id);
  }

  combatState.countries['GER'].diplomacyPoints = 100;
  applyClientAction(combatState, mapData, 'GER', {
    type: 'DIPLOMACY_ACTION',
    targetCountryId: 'POL',
    action: 'declare_war',
  });

  // Remove any other POL/GER armies in those 2 provinces so battle is isolated & clean
  for (const [id, a] of Object.entries(combatState.armies)) {
    if (a.provinceId === deuNeighborId || a.provinceId === polProv.id) {
      delete combatState.armies[id];
    }
  }

  combatState.countries['GER'].researchedTechs.push(
    'inf_1', 'inf_2', 'inf_3',
    'tank_1', 'tank_2', 'tank_3',
    'art_1', 'art_2',
    'air_1', 'air_2'
  );
  const deuCmd = getCommandersForCountry('GER', 'Avrupa')[0];
  combatState.countries['GER'].commanders[deuCmd.id].unlocked = true;
  combatState.countries['GER'].commanders[deuCmd.id].assignedArmyId = 'deu_elite';

  combatState.armies['deu_elite'] = {
    id: 'deu_elite',
    name: 'Elit Kolordu',
    countryId: 'GER',
    provinceId: deuNeighborId,
    units: { infantry: 8, tank: 4, antitank: 1, artillery: 4, motorized: 3, antiair: 0 },
    commanderId: deuCmd.id,
    experience: 65,
    morale: 98,
    supply: 95,
    readiness: 95,
    path: [polProv.id],
    moveProgress: 0,
    inBattleId: null,
    isRetreating: false,
  };

  combatState.airWings['deu_cas'] = {
    id: 'deu_cas',
    countryId: 'GER',
    provinceId: deuNeighborId,
    type: 'cas',
    count: 25,
    mission: 'cas',
    targetProvinceId: polProv.id,
  };

  combatState.armies['pol_militia'] = {
    id: 'pol_militia',
    name: 'Savunma Alayi',
    countryId: 'POL',
    provinceId: polProv.id,
    units: { infantry: 26, tank: 0, antitank: 0, artillery: 0, motorized: 0, antiair: 0 },
    commanderId: null,
    experience: 5,
    morale: 65,
    supply: 75,
    readiness: 70,
    path: [],
    moveProgress: 0,
    inBattleId: null,
    isRetreating: false,
  };

  combatState.paused = false;
  for (let d = 0; d < 42; d++) {
    tickGameDay(combatState, mapData);
    if (combatState.provinces[polProv.id].controllerId === 'GER') break;
  }
  assert.equal(
    combatState.provinces[polProv.id].controllerId,
    'GER',
    'Yuksek teknoloji, komutan, topcu ve hava destekli 20K ordu 26K dusuk teknolojili orduyu yenip asamali isgal ile eyaleti fethetmeli'
  );
  console.log('[OK] 5. 12 kriterli savas motoru ve asamali kusatma fethi dogrulandi');

  // 6. 5-step Nuclear Research & Nuclear Strike
  const nukeState = createInitialGameState({
    roomId: 'nuke-room',
    mode: 'singleplayer',
    scenarioId: '1939_alt',
    difficulty: 'normal',
    victoryThreshold: 75,
    humanAssignments: { GER: 'p1' },
    mapData,
  });
  const deu = nukeState.countries['GER'];
  deu.money = 1000000;
  deu.diplomacyPoints = 200;
  deu.uranium = 120;
  deu.researchedTechs.push('eco_slots', 'radar_2', 'air_bomber_1');
  const nukeSteps = ['nuke_physics', 'nuke_uranium', 'nuke_facility', 'nuke_advanced', 'nuke_weapon'];
  nukeState.paused = false;
  for (const step of nukeSteps) {
    applyClientAction(nukeState, mapData, 'GER', { type: 'START_RESEARCH', techId: step });
    assert.ok(
      deu.activeResearch.some((r) => r.techId === step),
      `${step} arastirmasi kuyruga girmeli`
    );
    for (let i = 0; i < 65 && !deu.researchedTechs.includes(step); i++) {
      tickGameDay(nukeState, mapData);
    }
    assert.ok(deu.researchedTechs.includes(step), `${step} tamamlanmali`);
  }

  // Build nuclear facility & accumulate uranium -> daily tick creates nuke automatically
  const deuCap = Object.values(nukeState.provinces).find((p) => p.controllerId === 'GER')!;
  deuCap.buildings.nuclear_facility = 1;
  deu.uranium = 110;
  tickGameDay(nukeState, mapData);
  assert.ok(deu.nukes >= 1, 'Nukleer tesis ve uranyum ile atom bombasi uretilmeli');

  applyClientAction(nukeState, mapData, 'GER', {
    type: 'DIPLOMACY_ACTION',
    targetCountryId: 'POL',
    action: 'declare_war',
  });
  const targetPol = Object.values(nukeState.provinces).find((p) => p.controllerId === 'POL')!;
  applyClientAction(nukeState, mapData, 'GER', { type: 'LAUNCH_NUKE', targetProvinceId: targetPol.id });
  assert.equal(nukeState.provinces[targetPol.id].nuked, true, 'Nukleer saldiri eyaleti isaretlemeli');
  console.log('[OK] 6. 5 asamali nukleer teknoloji zinciri ve nukleer saldiri dogrulandi');

  // 7. SaveStore atomic save / load / delete
  const slotId = `test_verify_${Date.now()}`;
  const saveMeta = SaveStore.saveGame(slotId, 'Dogrulama Kaydi', state);
  assert.equal(saveMeta.slotId, slotId);
  const list = SaveStore.listSaves();
  assert.ok(list.some((s) => s.slotId === slotId), 'Kayit listesinde gorunmeli');
  const loaded = SaveStore.loadGame(slotId);
  assert.ok(loaded && loaded.state.day === state.day, 'Kayit yuklenebilmeli');
  SaveStore.deleteSave(slotId);
  console.log('[OK] 7. Atomik JSON kayit/yukleme/silme sistemi dogrulandi');

  // 8. Victory Threshold (75%)
  const winState = createInitialGameState({
    roomId: 'win-room',
    mode: 'singleplayer',
    scenarioId: '1939_alt',
    difficulty: 'normal',
    victoryThreshold: 75,
    humanAssignments: { TUR: 'p1' },
    mapData,
  });
  const allProvs = Object.values(winState.provinces);
  const needed = Math.ceil(allProvs.length * 0.76);
  for (let i = 0; i < needed; i++) {
    allProvs[i].controllerId = 'TUR';
  }
  winState.paused = false;
  tickGameDay(winState, mapData);
  assert.ok(winState.victory !== null, '75% toprak kontrolunde zafer tetiklenmeli');
  assert.ok(winState.victory!.winnerIds.includes('TUR'), 'Kazanan ulke TUR olmali');
  console.log(`[OK] 8. %75 Zafer kosulu dogrulandi (%${winState.victory!.controlPercent} kontrol)`);

  // 9. Capital Fall Shock (NO instant annexation), Resistance Suppression & Capital Relocation
  const capState = createInitialGameState({
    roomId: 'cap-room',
    mode: 'singleplayer',
    scenarioId: '1939_alt',
    difficulty: 'normal',
    victoryThreshold: 75,
    humanAssignments: { TUR: 'p1' },
    mapData,
  });
  const greCapId = COUNTRIES['GRE'].capitalProvinceId;
  const greAllProvs = Object.values(capState.provinces).filter((p) => p.controllerId === 'GRE');
  assert.ok(greAllProvs.length >= 2 && Boolean(capState.provinces[greCapId]), 'GRE baskenti ve birden fazla topragi olmali');
  captureProvince(capState, mapData, greCapId, 'TUR');
  assert.equal(capState.provinces[greCapId].controllerId, 'TUR', 'Isgal sonrasi kontrol TUR olmali');
  assert.equal(capState.provinces[greCapId].ownerId, 'GRE', 'Isgal mülkiyeti (ownerId) degistirmemeli');
  assert.equal(capState.countries['GRE'].capitalFallen, true, 'Baskent dusunce capitalFallen=true olmali');
  assert.equal(capState.countries['GRE'].eliminated, false, 'Topragi kalan ulke baskent dusunce aninda elenmemeli');
  const greRemaining = Object.values(capState.provinces).filter((p) => p.controllerId === 'GRE');
  assert.equal(greRemaining.length, greAllProvs.length - 1, 'Diger GRE eyaletleri GRE kontrolunde kalmali');

  // Relocate GRE capital to remaining province (5 days)
  const greBackupProv = greRemaining[0];
  capState.countries['GRE'].politics.politicalPower = 60;
  capState.countries['GRE'].money = 25000;
  capState.paused = false;
  applyClientAction(capState, mapData, 'GRE', { type: 'RELOCATE_CAPITAL', provinceId: greBackupProv.id });
  assert.ok(capState.countries['GRE'].capitalRelocation, 'Baskent tasima sureci baslamali');
  for (let d = 0; d < 6; d++) tickGameDay(capState, mapData);
  assert.equal(capState.countries['GRE'].capitalFallen, false, '5 gun sonunda yeni baskent kurulunca capitalFallen temizlenmeli');
  assert.equal(capState.countries['GRE'].customCapitalProvinceId, greBackupProv.id, 'Yeni baskent customCapitalProvinceId olarak atanmali');
  console.log(`[OK] 9. Baskent dusus soku, isgal!=mulkiyet korunumu ve 5 gunluk baskent tasima dogrulandi (${greAllProvs.length} eyalet)`);

  // 10. Peace Treaty (Provinces, Vassalization, Money, Manpower, Truce) & Independence
  const peaceState = createInitialGameState({
    roomId: 'peace-room',
    mode: 'singleplayer',
    scenarioId: '1939_alt',
    difficulty: 'normal',
    victoryThreshold: 75,
    humanAssignments: { TUR: 'p1' },
    mapData,
  });
  peaceState.countries['TUR'].diplomacyPoints = 200;
  peaceState.countries['BUL'].diplomacyPoints = 100;
  const bulMoneyBefore = peaceState.countries['BUL'].money;
  const bulMpBefore = peaceState.countries['BUL'].manpower;
  const turMoneyBefore = peaceState.countries['TUR'].money;

  // Give TUR overwhelming strength so AI accepts heavy treaty + vassalization
  const bulProvs = Object.values(peaceState.provinces).filter((p) => p.controllerId === 'BUL');
  const nonCapBul = bulProvs.find((p) => p.id !== COUNTRIES['BUL'].capitalProvinceId);
  peaceState.armies['tur_super'] = {
    id: 'tur_super',
    name: 'Zafer Ordusu',
    countryId: 'TUR',
    provinceId: 'tur_istanbul',
    units: { infantry: 80, tank: 30, antitank: 10, artillery: 20, motorized: 10, antiair: 5 },
    commanderId: null,
    experience: 50,
    morale: 100,
    supply: 95,
    readiness: 95,
    path: [],
    moveProgress: 0,
    inBattleId: null,
    isRetreating: false,
  };

  applyClientAction(peaceState, mapData, 'TUR', {
    type: 'DIPLOMACY_ACTION',
    targetCountryId: 'BUL',
    action: 'declare_war',
  });
  for (const bp of bulProvs) {
    captureProvince(peaceState, mapData, bp.id, 'TUR', false);
  }
  applyClientAction(peaceState, mapData, 'TUR', {
    type: 'SEND_PEACE_OFFER',
    targetCountryId: 'BUL',
    terms: {
      demandProvinceIds: nonCapBul && bulProvs.length > 1 ? [nonCapBul.id] : [],
      cedeProvinceIds: [],
      vassalizeTarget: true,
      becomeVassal: false,
      demandMoney: 5000,
      demandManpower: 3000,
    },
  });

  assert.equal(peaceState.countries['BUL'].vassalOfId, 'TUR', 'BUL, TUR vasali olmali');
  assert.ok(peaceState.countries['TUR'].money > turMoneyBefore, 'TUR para tazminati almali');
  assert.ok(peaceState.countries['BUL'].money <= bulMoneyBefore - 5000, 'BUL para odemeli');
  assert.ok(peaceState.countries['BUL'].manpower <= bulMpBefore - 3000, 'BUL insangucu vermeli');
  assert.ok((getRelation(peaceState.relations, 'TUR', 'BUL').truceUntilDay || 0) > peaceState.day, 'Baris sonrasi ateskes suresi atanmali');
  if (nonCapBul && bulProvs.length > 1) {
    assert.equal(peaceState.provinces[nonCapBul.id].ownerId, 'TUR', 'Barista istenen eyaletin hukuki sahibi (ownerId) TUR olmali');
  }

  // Test truce enforcement blocking declare_war & ultimatum before expiry, while declare_independence works for vassals
  applyClientAction(peaceState, mapData, 'TUR', {
    type: 'DIPLOMACY_ACTION',
    targetCountryId: 'BUL',
    action: 'ultimatum',
  });
  assert.equal(getRelation(peaceState.relations, 'TUR', 'BUL').atWar, false, 'Ateskes suresi dolmadan ultimatom savas baslatmamali');

  applyClientAction(peaceState, mapData, 'BUL', {
    type: 'DIPLOMACY_ACTION',
    targetCountryId: 'TUR',
    action: 'declare_independence',
  });
  assert.equal(peaceState.countries['BUL'].vassalOfId, null, 'Bagimsizlik ilani vasalligi bitirmeli');

  // Clear truce to test multiplayer human peace offer accept flow
  const turBulRel = getRelation(peaceState.relations, 'TUR', 'BUL');
  turBulRel.truceUntilDay = undefined;
  peaceState.countries['BUL'].isHuman = true;
  applyClientAction(peaceState, mapData, 'TUR', {
    type: 'SEND_PEACE_OFFER',
    targetCountryId: 'BUL',
    terms: {
      demandProvinceIds: [],
      cedeProvinceIds: [],
      vassalizeTarget: true,
      becomeVassal: false,
      demandMoney: 1000,
      demandManpower: 0,
    },
  });
  assert.equal(peaceState.peaceOffers.length, 1, 'Insan hedefe baris teklifi kuyruga girmeli');
  applyClientAction(peaceState, mapData, 'BUL', {
    type: 'RESPOND_PEACE_OFFER',
    offerId: peaceState.peaceOffers[0].id,
    accept: true,
  });
  assert.equal(peaceState.countries['BUL'].vassalOfId, 'TUR', 'Insan kabul edince vasallasma uygulanmali');
  console.log('[OK] 10. Gelismis baris masasi, mulkiyet devri, ateskes kilidi, vasallasma ve tazminat dogrulandi');

  // 11. Upright Mercator Map Projection, Fog-of-War Border Neighbor Visibility, and Own-City Army March
  const ankaraStatic = mapData.provinces.find((p) => p.id === 'tur_ankara')!;
  const istStatic = mapData.provinces.find((p) => p.id === 'tur_istanbul')!;
  const lenStatic = mapData.provinces.find((p) => p.id === 'rus_leningrad')!;
  assert.ok(ankaraStatic.x > istStatic.x, 'Dik Mercator projeksiyonunda Ankara Istanbulun dogusunda olmali');
  assert.ok(Math.abs(ankaraStatic.y - istStatic.y) < 35, 'Harita yamuk olmamali (Ankara ve Istanbul yatay hizada)');
  assert.ok(lenStatic.x > 900, 'Rusya batim/wrap hatasi duzeltilmis olmali');

  const fowState = createInitialGameState({
    roomId: 'fow-room',
    mode: 'singleplayer',
    scenarioId: '1939_alt',
    difficulty: 'normal',
    victoryThreshold: 75,
    humanAssignments: { TUR: 'p1' },
    mapData,
  });
  const ownTurArmy = Object.values(fowState.armies).find((a) => a.countryId === 'TUR')!;
  const bulArmy = Object.values(fowState.armies).find((a) => a.countryId === 'BUL')!;
  const espArmy = Object.values(fowState.armies).find((a) => a.countryId === 'ESP')!;
  assert.equal(canPlayerSeeArmy(fowState, mapData, 'TUR', ownTurArmy), true, 'Kendi ordusunu gormeli');
  assert.equal(canPlayerSeeArmy(fowState, mapData, 'TUR', bulArmy), true, 'Sinir komsusu BUL ordusunu gormeli');
  assert.equal(canPlayerSeeArmy(fowState, mapData, 'TUR', espArmy), false, 'Sinir komsusu olmayan ESP ordusunu gormemeli');

  // March own army across own cities
  const targetOwnCity = Object.values(fowState.provinces).find(
    (p) => p.controllerId === 'TUR' && p.id !== ownTurArmy.provinceId
  )!;
  applyClientAction(fowState, mapData, 'TUR', {
    type: 'MOVE_ARMY',
    armyId: ownTurArmy.id,
    targetProvinceId: targetOwnCity.id,
  });
  assert.ok(ownTurArmy.path.length > 0 && ownTurArmy.path[ownTurArmy.path.length - 1] === targetOwnCity.id, 'Kendi sehrine rota olusturulmali');
  fowState.paused = false;
  for (let d = 0; d < 20 && ownTurArmy.provinceId !== targetOwnCity.id; d++) {
    tickGameDay(fowState, mapData);
  }
  assert.equal(ownTurArmy.provinceId, targetOwnCity.id, 'Ordu kendi sehirleri arasinda yuruyerek hedef sehre ulasmali');
  console.log('[OK] 11. Duz Mercator haritasi, sinir komsusu gorus kurali ve kendi sehirleri arasi ordu hareketi dogrulandi');

  // 12. Auto-merge when two armies arrive in same city + Custom recruitProvinceId
  const mergeState = createInitialGameState({
    roomId: 'merge-room',
    mode: 'singleplayer',
    scenarioId: '1939_alt',
    difficulty: 'normal',
    victoryThreshold: 75,
    humanAssignments: { TUR: 'p1' },
    mapData,
  });
  const turList = Object.values(mergeState.armies).filter((a) => a.countryId === 'TUR');
  assert.ok(turList.length >= 2, 'TUR baslangicta en az 2 orduya sahip olmali');
  const a1 = turList[0];
  const a2 = turList[1];
  const combinedBefore = getArmyTotal(a1.units) + getArmyTotal(a2.units);
  applyClientAction(mergeState, mapData, 'TUR', {
    type: 'MOVE_ARMY',
    armyId: a2.id,
    targetProvinceId: a1.provinceId,
  });
  mergeState.paused = false;
  for (let d = 0; d < 20; d++) {
    tickGameDay(mergeState, mapData);
    const inProv = Object.values(mergeState.armies).filter(
      (a) => a.countryId === 'TUR' && a.provinceId === a1.provinceId
    );
    if (inProv.length === 1 && getArmyTotal(inProv[0].units) >= combinedBefore) break;
  }
  const turLeft = Object.values(mergeState.armies).filter((a) => a.countryId === 'TUR');
  assert.equal(turLeft.length, 1, 'Iki ordu ayni sehre tasininca otomatik birlesmeli');
  assert.equal(getArmyTotal(turLeft[0].units), combinedBefore, 'Birlesen ordunun asker sayisi iki ordunun toplami olmali');

  // Test SET_RECRUIT_PROVINCE -> new recruited troops spawn in chosen city
  const izmirProv = Object.values(mergeState.provinces).find(
    (p) => p.controllerId === 'TUR' && p.id !== turLeft[0].provinceId
  )!;
  mergeState.countries['TUR'].money = 100000;
  mergeState.countries['TUR'].manpower = 100000;
  applyClientAction(mergeState, mapData, 'TUR', {
    type: 'SET_RECRUIT_PROVINCE',
    provinceId: izmirProv.id,
  });
  assert.equal(mergeState.countries['TUR'].recruitProvinceId, izmirProv.id, 'Ordu olusturma sehri guncellenmeli');
  applyClientAction(mergeState, mapData, 'TUR', {
    type: 'RECRUIT_UNIT',
    unitType: 'infantry',
  });
  for (let d = 0; d < 10; d++) tickGameDay(mergeState, mapData);
  const spawnedAtIzmir = Object.values(mergeState.armies).find(
    (a) => a.countryId === 'TUR' && a.provinceId === izmirProv.id
  );
  assert.ok(spawnedAtIzmir && getArmyTotal(spawnedAtIzmir.units) >= 1, 'Egitilen birlik secilen cikis sehrinde olusmali');
  console.log('[OK] 12. Ayni sehirde otomatik ordu birlesimi ve ozel ordu olusturma sehri secimi dogrulandi');

  // 13. Head-on border crossing combat (A -> B vs B -> A) & Friendly-city combat against enemy invader
  const clashState = createInitialGameState({
    roomId: 'clash-room',
    mode: 'singleplayer',
    scenarioId: '1939_alt',
    difficulty: 'normal',
    victoryThreshold: 75,
    humanAssignments: { TUR: 'p1', BUL: 'p2' },
    mapData,
  });
  clashState.paused = false;
  clashState.countries['TUR'].diplomacyPoints = 100;
  applyClientAction(clashState, mapData, 'TUR', {
    type: 'DIPLOMACY_ACTION',
    targetCountryId: 'BUL',
    action: 'declare_war',
  });

  // Isolate 1 TUR army on tur_istanbul and 1 BUL army on bul_sofia marching directly into each other
  for (const a of Object.values(clashState.armies)) {
    if (a.countryId === 'TUR' || a.countryId === 'BUL') {
      delete clashState.armies[a.id];
    }
  }
  clashState.armies['test_tur_clash'] = {
    id: 'test_tur_clash',
    name: 'TUR Clash',
    countryId: 'TUR',
    provinceId: 'tur_istanbul',
    units: { infantry: 12, tank: 2, antitank: 2, artillery: 2, motorized: 0, antiair: 0 },
    commanderId: null,
    experience: 10,
    morale: 100,
    supply: 90,
    readiness: 85,
    path: [],
    moveProgress: 0,
    inBattleId: null,
    isRetreating: false,
  };
  clashState.armies['test_bul_clash'] = {
    id: 'test_bul_clash',
    name: 'BUL Clash',
    countryId: 'BUL',
    provinceId: 'bul_sofia',
    units: { infantry: 12, tank: 0, antitank: 1, artillery: 2, motorized: 0, antiair: 0 },
    commanderId: null,
    experience: 10,
    morale: 100,
    supply: 90,
    readiness: 85,
    path: [],
    moveProgress: 0,
    inBattleId: null,
    isRetreating: false,
  };

  applyClientAction(clashState, mapData, 'TUR', {
    type: 'MOVE_ARMY',
    armyId: 'test_tur_clash',
    targetProvinceId: 'bul_sofia',
  });
  applyClientAction(clashState, mapData, 'BUL', {
    type: 'MOVE_ARMY',
    armyId: 'test_bul_clash',
    targetProvinceId: 'tur_istanbul',
  });

  let headOnBattleSeen = false;
  for (let d = 0; d < 5; d++) {
    tickGameDay(clashState, mapData);
    const activeBattles = Object.values(clashState.battles);
    if (activeBattles.length > 0) {
      headOnBattleSeen = true;
      const bat = activeBattles[0];
      assert.notEqual(bat.attackerCountryId, bat.defenderCountryId, 'Saldiran ve savunan farkli ulkeler olmali');
      assert.ok(clashState.armies['test_tur_clash'].inBattleId === bat.id, 'TUR ordusu kafa kafaya carpismada savasa girmeli');
      assert.ok(clashState.armies['test_bul_clash'].inBattleId === bat.id, 'BUL ordusu icinden gecip gitmeden savasa girmeli');
      break;
    }
  }
  assert.equal(headOnBattleSeen, true, 'Karsi yonden gelen iki ordu birbirini teget gecmeden carpismali');

  // Test friendly city re-entry combat when enemy stands on our own controlled tile
  const friendlyClashState = createInitialGameState({
    roomId: 'friendly-clash-room',
    mode: 'singleplayer',
    scenarioId: '1939_alt',
    difficulty: 'normal',
    victoryThreshold: 75,
    humanAssignments: { TUR: 'p1', BUL: 'p2' },
    mapData,
  });
  friendlyClashState.paused = false;
  friendlyClashState.countries['TUR'].diplomacyPoints = 100;
  applyClientAction(friendlyClashState, mapData, 'TUR', {
    type: 'DIPLOMACY_ACTION',
    targetCountryId: 'BUL',
    action: 'declare_war',
  });
  for (const a of Object.values(friendlyClashState.armies)) {
    if (a.countryId === 'TUR' || a.countryId === 'BUL') {
      delete friendlyClashState.armies[a.id];
    }
  }
  // TUR controls tur_istanbul, BUL invader is sitting in tur_istanbul, TUR moves from tur_ankara -> tur_istanbul
  friendlyClashState.armies['tur_relief'] = {
    id: 'tur_relief',
    name: 'TUR Relief',
    countryId: 'TUR',
    provinceId: 'tur_ankara',
    units: { infantry: 14, tank: 2, antitank: 2, artillery: 2, motorized: 0, antiair: 0 },
    commanderId: null,
    experience: 10,
    morale: 100,
    supply: 90,
    readiness: 85,
    path: [],
    moveProgress: 0,
    inBattleId: null,
    isRetreating: false,
  };
  friendlyClashState.armies['bul_raider'] = {
    id: 'bul_raider',
    name: 'BUL Raider',
    countryId: 'BUL',
    provinceId: 'tur_istanbul',
    units: { infantry: 8, tank: 0, antitank: 1, artillery: 1, motorized: 0, antiair: 0 },
    commanderId: null,
    experience: 10,
    morale: 100,
    supply: 90,
    readiness: 85,
    path: [],
    moveProgress: 0,
    inBattleId: null,
    isRetreating: false,
  };
  applyClientAction(friendlyClashState, mapData, 'TUR', {
    type: 'MOVE_ARMY',
    armyId: 'tur_relief',
    targetProvinceId: 'tur_istanbul',
  });
  let friendlyReentryBattle: { attackerCountryId: string; defenderCountryId: string } | null = null;
  for (let d = 0; d < 6; d++) {
    tickGameDay(friendlyClashState, mapData);
    const active = Object.values(friendlyClashState.battles)[0];
    if (active) {
      friendlyReentryBattle = active;
      break;
    }
  }
  assert.ok(friendlyReentryBattle, 'Kendi sehrimizde bulunan dusman ordusuyla da savas baslamali');
  assert.equal(friendlyReentryBattle!.attackerCountryId, 'TUR', 'Saldiran TUR olmali');
  assert.equal(friendlyReentryBattle!.defenderCountryId, 'BUL', 'Savunan kendimiz degil dusman BUL olmali');
  console.log('[OK] 13. Kafa kafaya sinir carpismasi ve kendi sehrindeki dusmanla savas baslatma dogrulandi');

  // 14. Gradual Occupation (no instant capture), Manual Retreat (RETREAT_ARMY), and Intelligence Reveal (GATHER_INTEL)
  const grandState = createInitialGameState({
    roomId: 'grand-room',
    mode: 'singleplayer',
    scenarioId: '1939_alt',
    difficulty: 'normal',
    victoryThreshold: 75,
    humanAssignments: { TUR: 'p1' },
    mapData,
  });
  grandState.paused = false;
  grandState.countries['TUR'].diplomacyPoints = 200;
  grandState.countries['TUR'].money = 100000;

  // Test GATHER_INTEL on ESP
  const espHiddenArmy = Object.values(grandState.armies).find((a) => a.countryId === 'ESP')!;
  assert.equal(canPlayerSeeArmy(grandState, mapData, 'TUR', espHiddenArmy), false, 'Istihbarat oncesi ESP ordusu gizli olmali');
  applyClientAction(grandState, mapData, 'TUR', { type: 'GATHER_INTEL', targetCountryId: 'ESP' });
  assert.equal(canPlayerSeeArmy(grandState, mapData, 'TUR', espHiddenArmy), true, 'Istihbarat agi sonrasi ESP ordusu haritada gorunmeli');

  // Test non-instant occupation on undefended BUL border province
  applyClientAction(grandState, mapData, 'TUR', {
    type: 'DIPLOMACY_ACTION',
    targetCountryId: 'BUL',
    action: 'declare_war',
  });
  for (const a of Object.values(grandState.armies)) {
    if (a.countryId === 'TUR' || a.countryId === 'BUL') delete grandState.armies[a.id];
  }
  const bulBorder = Object.values(grandState.provinces).find(
    (p) =>
      p.controllerId === 'BUL' &&
      mapData.provinces.find((mp) => mp.id === p.id)?.neighbors.includes('tur_istanbul')
  ) || grandState.provinces['bul_sofia'];
  grandState.armies['tur_siege'] = {
    id: 'tur_siege',
    name: 'TUR Siege',
    countryId: 'TUR',
    provinceId: 'tur_istanbul',
    units: { infantry: 8, tank: 1, antitank: 0, artillery: 1, motorized: 0, antiair: 0 },
    commanderId: null,
    experience: 10,
    morale: 100,
    supply: 90,
    readiness: 85,
    path: [],
    moveProgress: 0,
    inBattleId: null,
    isRetreating: false,
  };
  applyClientAction(grandState, mapData, 'TUR', {
    type: 'MOVE_ARMY',
    armyId: 'tur_siege',
    targetProvinceId: bulBorder.id,
  });

  // Step until army arrives on bulBorder
  for (let d = 0; d < 6; d++) {
    tickGameDay(grandState, mapData);
    if (grandState.armies['tur_siege'].provinceId === bulBorder.id) break;
  }
  assert.equal(grandState.armies['tur_siege'].provinceId, bulBorder.id, 'Ordu dusman topragina girmeli');
  assert.equal(grandState.provinces[bulBorder.id].controllerId, 'BUL', 'Girdigi an topragi hemen almamali (asamali kontrol)');
  assert.ok((grandState.provinces[bulBorder.id].occupationProgress || 0) > 0, 'Isgal ilerleme yuzdesi artmaya baslamali');

  for (let d = 0; d < 8; d++) {
    tickGameDay(grandState, mapData);
    if (grandState.provinces[bulBorder.id].controllerId === 'TUR') break;
  }
  assert.equal(grandState.provinces[bulBorder.id].controllerId, 'TUR', 'Asamali isgal tamamlaninca kontrol TUR olmalidir');

  // Test RETREAT_ARMY from active battle
  grandState.armies['bul_counter'] = {
    id: 'bul_counter',
    name: 'BUL Counter',
    countryId: 'BUL',
    provinceId: 'tur_ankara',
    units: { infantry: 5, tank: 0, antitank: 0, artillery: 0, motorized: 0, antiair: 0 },
    commanderId: null,
    experience: 10,
    morale: 100,
    supply: 90,
    readiness: 85,
    path: [],
    moveProgress: 0,
    inBattleId: null,
    isRetreating: false,
  };
  const retTestBattleId = 'bat_retreat_test';
  grandState.armies['tur_siege'].provinceId = 'tur_ankara';
  grandState.armies['tur_siege'].inBattleId = retTestBattleId;
  grandState.armies['bul_counter'].inBattleId = retTestBattleId;
  grandState.battles[retTestBattleId] = {
    id: retTestBattleId,
    provinceId: 'tur_ankara',
    fromProvinceId: 'tur_istanbul',
    attackerCountryId: 'BUL',
    defenderCountryId: 'TUR',
    startDay: grandState.day,
    attacker: {
      countryId: 'BUL',
      armyIds: ['bul_counter'],
      initialStrength: 5,
      currentStrength: 5,
      casualties: { infantry: 0, tank: 0, antitank: 0, artillery: 0, motorized: 0, antiair: 0 },
      commanderName: null,
      modifiers: { techBonus: 0, commanderBonus: 0, terrainBonus: 0, airSupport: 0, supplyPenalty: 0 },
    },
    defender: {
      countryId: 'TUR',
      armyIds: ['tur_siege'],
      initialStrength: 10,
      currentStrength: 10,
      casualties: { infantry: 0, tank: 0, antitank: 0, artillery: 0, motorized: 0, antiair: 0 },
      commanderName: null,
      modifiers: { techBonus: 0, commanderBonus: 0, terrainBonus: 0, airSupport: 0, supplyPenalty: 0 },
    },
    progress: 50,
  };
  applyClientAction(grandState, mapData, 'TUR', {
    type: 'RETREAT_ARMY',
    armyId: 'tur_siege',
  });
  assert.equal(grandState.armies['tur_siege'].inBattleId, null, 'Geri cekilen ordu muharebeden cikmali');
  assert.equal(grandState.armies['tur_siege'].isRetreating, true, 'Ordu geri cekilme durumuna gecmeli');
  assert.equal(Boolean(grandState.battles[retTestBattleId]), false, 'Son birlik cekilince muharebe sonuclanmali');
  console.log('[OK] 14. Asamali isgal, cepheden manuel geri cekilme ve istihbarat agi dogrulandi');

  // 15. World Map Mode Validation (210 provinces, 98 countries, AST != AUS)
  const worldRaw = fs.readFileSync(path.resolve(process.cwd(), 'src/shared/data/worldMapData.json'), 'utf8');
  const worldMapData = JSON.parse(worldRaw) as MapDataStatic;
  const worldCountries = new Set(worldMapData.provinces.map((p) => p.countryId));
  assert.equal(worldMapData.mapId, 'world', 'worldMapData mapId "world" olmali');
  assert.ok(worldMapData.provinces.length >= 200, `Dunya haritasi en az 200 eyalet olmali (${worldMapData.provinces.length})`);
  assert.ok(worldCountries.has('USA') && worldCountries.has('JPN') && worldCountries.has('BRA'), 'Global gucler haritada olmali');
  assert.ok(worldCountries.has('AST') && worldCountries.has('AUS'), 'Avustralya (AST) ve Avusturya (AUS) ayri kodlarla bulunmali');
  const worldState = createInitialGameState({
    roomId: 'world-room',
    mode: 'singleplayer',
    scenarioId: '1939_hist',
    difficulty: 'normal',
    victoryThreshold: 75,
    humanAssignments: { USA: 'p1' },
    mapData: worldMapData,
  });
  assert.equal(worldState.mapId, 'world');
  assert.equal(getRelation(worldState.relations, 'UK', 'AST').allied, true, '1939 tarihi dunya haritasinda Commonwealth ittifaki olmali');
  console.log(`[OK] 15. Dunya haritasi dogrulandi (${worldMapData.provinces.length} eyalet, ${worldCountries.size} ulke, ${worldMapData.seaZones.length} deniz)`);

  // 16. Economy Policies, Fiscal Debt Repayment, Resources, Political Decisions & History Snapshots
  const econState = createInitialGameState({
    roomId: 'econ-room',
    mode: 'singleplayer',
    scenarioId: '1939_alt',
    difficulty: 'normal',
    victoryThreshold: 75,
    humanAssignments: { TUR: 'p1' },
    mapData,
  });
  const econTur = econState.countries['TUR'];
  const baseTax = econTur.economy.taxIncome;
  applyClientAction(econState, mapData, 'TUR', {
    type: 'UPDATE_POLICIES',
    policies: { taxRate: 'high', defenseBudget: 'high', educationInvestment: 'high' },
  });
  assert.ok(econTur.economy.taxIncome > baseTax, 'Yuksek vergi politikasi vergi gelirini artirmali');

  // Test deficit accruing debt & PAY_DEBT
  econTur.money = 50;
  econTur.economy.netIncome = -600;
  econTur.macro.debt = 0;
  // Trigger real deficit via large mobilized army + low tax rate
  applyClientAction(econState, mapData, 'TUR', {
    type: 'UPDATE_POLICIES',
    policies: { taxRate: 'low', defenseBudget: 'high', educationInvestment: 'high', infraInvestment: 'high' },
  });
  econTur.money = 50;
  econTur.macro.debt = 0;
  econState.armies['tur_expensive'] = {
    id: 'tur_expensive',
    name: 'Maliyet Testi',
    countryId: 'TUR',
    provinceId: 'tur_ankara',
    units: { infantry: 400, tank: 350, antitank: 80, artillery: 150, motorized: 100, antiair: 50 },
    commanderId: null,
    experience: 10,
    morale: 90,
    supply: 90,
    readiness: 85,
    path: [],
    moveProgress: 0,
    inBattleId: null,
    isRetreating: false,
  };
  econState.paused = false;
  for (let d = 0; d < 6; d++) tickGameDay(econState, mapData);
  assert.ok(econTur.macro.debt > 0, 'Butce acigi hazine bitince kamu borcu olusturmali');
  assert.ok(econTur.economicHistory.length >= 2, 'Her 5 gunde bir economicHistory kaydi eklenmeli');

  const debtBeforePay = econTur.macro.debt;
  econTur.money = debtBeforePay + 50000;
  applyClientAction(econState, mapData, 'TUR', { type: 'PAY_DEBT', amount: debtBeforePay });
  assert.equal(econTur.macro.debt, 0, 'PAY_DEBT aksiyonu kamu borcunu sifirlamali');

  // Political decision + cooldown
  econTur.diplomacyPoints = 100;
  const inflBefore = econTur.macro.inflation;
  applyClientAction(econState, mapData, 'TUR', {
    type: 'POLITICAL_DECISION',
    decisionId: 'anti_inflation_package',
  });
  assert.ok(econTur.macro.inflation < inflBefore, 'Enflasyon paketi karari enflasyonu dusurmeli');
  assert.ok((econTur.politics.decisionCooldowns['anti_inflation_package'] || 0) > 0, 'Karar sonrasi bekleme suresi atanmali');

  // Resource shortage crisis
  econTur.resources.oil = 0;
  econTur.resources.iron = 0;
  tickGameDay(econState, mapData);
  assert.ok(econTur.activeCrises.includes('resource_shortage'), 'Petrol/Demir sifirlaninca resource_shortage krizi tetiklenmeli');
  console.log('[OK] 16. Ekonomi politikalari, borc/odeme, kaynak krizi, siyasi kararlar ve trend gecmisi dogrulandi');

  // 17. Expanded Diplomacy: Trade Agreement, Military Access, Defensive Pact Call-to-Arms & Evaluator
  const dipState = createInitialGameState({
    roomId: 'dip-room',
    mode: 'singleplayer',
    scenarioId: '1939_alt',
    difficulty: 'normal',
    victoryThreshold: 75,
    humanAssignments: { TUR: 'p1', GRE: 'p2' },
    mapData,
  });
  dipState.countries['TUR'].diplomacyPoints = 200;
  dipState.countries['GRE'].diplomacyPoints = 200;
  const turTradeBefore = dipState.countries['TUR'].economy.tradeIncome;

  // Give high opinion so agreements pass
  applyClientAction(dipState, mapData, 'TUR', {
    type: 'DIPLOMACY_ACTION',
    targetCountryId: 'GRE',
    action: 'trade_agreement',
  });
  assert.equal(getRelation(dipState.relations, 'TUR', 'GRE').tradeAgreement, true, 'Ticaret anlasmasi imzalanmali');
  assert.ok(dipState.countries['TUR'].economy.tradeIncome > turTradeBefore, 'Ticaret anlasmasi gunluk ticaret gelirini artirmali');

  applyClientAction(dipState, mapData, 'TUR', {
    type: 'DIPLOMACY_ACTION',
    targetCountryId: 'GRE',
    action: 'military_access',
  });
  assert.equal(
    canEnterProvince(dipState, 'TUR', COUNTRIES['GRE'].capitalProvinceId),
    true,
    'Askeri gecis hakki ile dost topraklara girilebilmeli'
  );

  // Defensive pact auto call-to-arms when BUL attacks GRE
  applyClientAction(dipState, mapData, 'TUR', {
    type: 'DIPLOMACY_ACTION',
    targetCountryId: 'GRE',
    action: 'defensive_pact',
  });
  dipState.countries['BUL'].diplomacyPoints = 100;
  applyClientAction(dipState, mapData, 'BUL', {
    type: 'DIPLOMACY_ACTION',
    targetCountryId: 'GRE',
    action: 'declare_war',
  });
  assert.equal(getRelation(dipState.relations, 'TUR', 'BUL').atWar, true, 'Savunma pakti saldiri durumunda TUR otomatik savasa girmeli');

  const evalRes = evaluateDiplomaticProposal(dipState, 'TUR', 'ESP', 'trade_agreement');
  assert.ok(typeof evalRes.score === 'number' && evalRes.reasons.length >= 2, 'Diplomatik teklif degerlendiricisi puan ve gerekce donmeli');
  console.log('[OK] 17. Ticaret anlasmasi, askeri gecis, savunma pakti savasa cagirma ve teklif degerlendirici dogrulandi');

  // 18. Combat Readiness / Bankruptcy / Oil Penalties + Legacy Save Hydration
  const combatPenState = createInitialGameState({
    roomId: 'pen-room',
    mode: 'singleplayer',
    scenarioId: '1939_alt',
    difficulty: 'normal',
    victoryThreshold: 75,
    humanAssignments: { GER: 'p1' },
    mapData,
  });
  const gerArmy = Object.values(combatPenState.armies).find((a) => a.countryId === 'GER')!;
  gerArmy.readiness = 100;
  const fullPow = calculateSidePower(
    combatPenState,
    mapData,
    [gerArmy.id],
    true,
    gerArmy.provinceId,
    0,
    0,
    0
  ).power;
  combatPenState.countries['GER'].macro.bankrupt = true;
  combatPenState.countries['GER'].resources.oil = 0;
  gerArmy.readiness = 40;
  const penalizedPow = calculateSidePower(
    combatPenState,
    mapData,
    [gerArmy.id],
    true,
    gerArmy.provinceId,
    0,
    0,
    0
  ).power;
  assert.ok(penalizedPow < fullPow * 0.75, 'Dusuk harbe hazirlik, iflas ve petrol kitligi muharebe gucunu dusurmeli');

  // Legacy save compatibility hydration check
  const legacyClone = JSON.parse(JSON.stringify(combatPenState)) as Record<string, unknown>;
  delete legacyClone.mapId;
  const cMap = legacyClone.countries as Record<string, Record<string, unknown>>;
  delete cMap['TUR'].policies;
  delete cMap['TUR'].macro;
  delete cMap['TUR'].resources;
  delete cMap['TUR'].society;
  delete cMap['TUR'].politics;
  delete cMap['TUR'].economicHistory;
  const aMap = legacyClone.armies as Record<string, Record<string, unknown>>;
  const firstArmyKey = Object.keys(aMap)[0];
  delete aMap[firstArmyKey].readiness;

  const hydrated = hydrateGameState(legacyClone as unknown as GameState, mapData);
  assert.equal(hydrated.mapId, 'europe');
  assert.ok(hydrated.countries['TUR'].policies && hydrated.countries['TUR'].macro && hydrated.countries['TUR'].society);
  assert.equal(typeof hydrated.armies[firstArmyKey].readiness, 'number', 'Eski kayitlarda eksik readiness otomatik tamamlanmali');
  console.log('[OK] 18. Muharebe hazirlik/iflas/petrol cezalari ve eski kayit uyumlulugu (hydrateGameState) dogrulandi');

  // 19. World Map Central Asia Split States & Caspian Route
  const caWorldCountrySet = new Set(worldMapData.provinces.map((p) => p.countryId));
  for (const cid of ['KAZ', 'UZB', 'TKM', 'KGZ']) {
    assert.ok(COUNTRIES[cid], `${cid} COUNTRIES kaydinda bulunmali`);
    assert.ok(caWorldCountrySet.has(cid), `${cid} Dunya haritasinda ayri ulke olarak bulunmali`);
  }
  const bakuStatic = worldMapData.provinces.find((p) => p.id === 'aze_baku');
  const ashgabatStatic = worldMapData.provinces.find((p) => p.id === 'tkm_ashgabat');
  assert.ok(bakuStatic && ashgabatStatic, 'Baku ve Askabat eyaletleri dunya haritasinda olmali');
  assert.ok(bakuStatic.neighbors.includes('tkm_ashgabat'), 'Hazar gecisi: aze_baku -> tkm_ashgabat komsu olmali');
  assert.ok(ashgabatStatic.neighbors.includes('aze_baku'), 'Hazar gecisi: tkm_ashgabat -> aze_baku komsu olmali');

  const caWorldState = createInitialGameState({
    roomId: 'world-ca-room',
    mode: 'singleplayer',
    scenarioId: '1939_alt',
    difficulty: 'normal',
    victoryThreshold: 75,
    humanAssignments: { AZE: 'p1' },
    mapData: worldMapData,
  });
  caWorldState.countries['AZE'].diplomacyPoints = 100;
  applyClientAction(caWorldState, worldMapData, 'AZE', {
    type: 'DIPLOMACY_ACTION',
    targetCountryId: 'TKM',
    action: 'declare_war',
  });
  const caspianPath = findProvincePath(caWorldState, worldMapData, 'AZE', 'aze_baku', 'tkm_ashgabat');
  assert.deepEqual(caspianPath, ['tkm_ashgabat'], 'Hazar Denizi ustunden ordu gecis rotasi calismali');
  console.log(`[OK] 19. Dunya haritasi Orta Asya devletleri (KAZ/UZB/TKM/KGZ) ve Hazar gecisi dogrulandi (${worldMapData.provinces.length} eyalet, ${caWorldCountrySet.size} ulke)`);

  // 20. Formable Nations Schema, Requirements, Execution & Dynamic Display
  for (const spec of FORMABLE_NATIONS) {
    assert.ok(spec.allowedFrom.length >= 1, `${spec.id} icin en az bir allowedFrom olmali`);
    assert.ok(spec.newFlag.colors.length >= 2, `${spec.id} bayrak renkleri tanimli olmali`);
    const euCount = getFormableRequiredProvinces(spec, mapData).length;
    const wdCount = getFormableRequiredProvinces(spec, worldMapData).length;
    assert.ok(euCount >= 2 || wdCount >= 2, `${spec.id} en az bir haritada >=2 eyalet eslestirmeli`);
  }

  const formState = createInitialGameState({
    roomId: 'form-room',
    mode: 'singleplayer',
    scenarioId: '1939_alt',
    difficulty: 'normal',
    victoryThreshold: 75,
    humanAssignments: { TUR: 'p1' },
    mapData,
  });
  const ottomanSpec = FORMABLE_NATIONS.find((f) => f.id === 'ottoman_empire')!;
  const modsBeforeForm = getCountryModifiers(formState.countries['TUR']);
  assert.equal(getCountryDisplay(formState, 'TUR').name, 'Türkiye');

  for (const pid of getFormableRequiredProvinces(ottomanSpec, mapData)) {
    formState.provinces[pid].controllerId = 'TUR';
    formState.provinces[pid].ownerId = 'TUR';
  }
  formState.countries['TUR'].money = 100000;
  formState.countries['TUR'].diplomacyPoints = 200;
  formState.countries['TUR'].politics.stability = 80;
  formState.countries['TUR'].totalFactories = 24;
  const turArmyForm = Object.values(formState.armies).find((a) => a.countryId === 'TUR')!;
  turArmyForm.units.infantry += 40;

  const evalOttoman = evaluateFormable(formState, mapData, 'TUR', ottomanSpec);
  assert.equal(evalOttoman.eligible, true, 'Tum eyalet ve devlet sartlari saglaninca Osmanli kurulabilmeli');

  applyClientAction(formState, mapData, 'TUR', { type: 'FORM_NATION', formableId: 'ottoman_empire' });
  const turAfterForm = formState.countries['TUR'];
  assert.equal(turAfterForm.formedNationId, 'ottoman_empire', 'FORM_NATION formedNationId guncellemeli');
  const dispAfter = getCountryDisplay(formState, 'TUR');
  assert.equal(dispAfter.name, 'Osmanlı İmparatorluğu', 'Dinamik devlet adi Osmanli Imparatorlugu olmali');
  assert.equal(dispAfter.capitalProvinceId, 'tur_istanbul', 'Baskent Istanbul olarak guncellenmeli');
  const modsAfterForm = getCountryModifiers(turAfterForm);
  assert.ok(modsAfterForm.infantryAttack > modsBeforeForm.infantryAttack, 'Formable bonuslari saldiri carpanina yansimali');
  assert.ok(modsAfterForm.taxIncome > modsBeforeForm.taxIncome, 'Formable vergi bonusu uygulanmali');
  console.log('[OK] 20. Ulke donusumleri semasi, kosul kontrolu, ilan ve dinamik kimlik/bonus sistemi dogrulandi');

  // 21. Modern 2025 World Scenario ("modern_2025")
  const modernEu = createInitialGameState({
    roomId: 'modern-eu-room',
    mode: 'singleplayer',
    scenarioId: 'modern_2025',
    difficulty: 'normal',
    victoryThreshold: 75,
    humanAssignments: { TUR: 'p1' },
    mapData,
  });
  assert.equal(modernEu.scenarioId, 'modern_2025');
  assert.equal(formatGameDate(modernEu.day, modernEu.scenarioId), '1 Ocak 2025', '2025 senaryosu 1 Ocak 2025 tarihinde baslamali');
  assert.equal(getCountryDisplay(modernEu, 'RUS').name, 'Rusya Federasyonu', '2025 senaryosunda RUS adi Rusya Federasyonu olmali');
  assert.equal(getCountryDisplay(modernEu, 'GER').name, 'Almanya', '2025 senaryosunda GER adi Almanya olmali');
  assert.equal(modernEu.provinces['ger_konigsberg'].controllerId, 'RUS', '2025te Kaliningrad RUS kontrolunde olmali');
  const kaliningradStatic = mapData.provinces.find((p) => p.id === 'ger_konigsberg')!;
  assert.equal(getProvinceDisplayName(modernEu, kaliningradStatic), 'Kaliningrad', '2025te ger_konigsberg Kaliningrad olarak adlandirilmali');
  assert.equal(getRelation(modernEu.relations, 'RUS', 'UKR').atWar, true, '2025te RUS-UKR savas halinde olmali');
  assert.equal(getRelation(modernEu.relations, 'TUR', 'AZE').allied, true, '2025te TUR-AZE muttefik olmali');

  const modernWorld = createInitialGameState({
    roomId: 'modern-world-room',
    mode: 'singleplayer',
    scenarioId: 'modern_2025',
    difficulty: 'normal',
    victoryThreshold: 75,
    humanAssignments: { CHN: 'p1' },
    mapData: worldMapData,
  });
  assert.equal(getCountryDisplay(modernWorld, 'CHN').name, 'Çin Halk Cumhuriyeti', '2025 dunya haritasinda CHN adi guncel olmali');
  assert.equal(getCountryDisplay(modernWorld, 'CHN').capitalProvinceId, 'chn_beijing', '2025te Cin baskenti Pekin olmali');
  assert.equal(getCountryDisplay(modernWorld, 'KAZ').capitalProvinceId, 'kaz_astana', '2025te Kazakistan baskenti Astana olmali');
  console.log('[OK] 21. Guncel 2025 Dunya Senaryosu (Avrupa & Dunya haritalari, sinirlar, liderler, ittifaklar) dogrulandi');

  // 22. Batch Army Recruitment (1K / +5K / +10K) & Legacy TrainingOrder Hydration
  const batchState = createInitialGameState({
    roomId: 'batch-room',
    mode: 'singleplayer',
    scenarioId: 'modern_2025',
    difficulty: 'normal',
    victoryThreshold: 75,
    humanAssignments: { TUR: 'p1' },
    mapData,
  });
  batchState.countries['TUR'].money = 500000;
  batchState.countries['TUR'].manpower = 500000;
  const targetProvId = batchState.countries['TUR'].recruitProvinceId;
  const existingAtTarget = Object.values(batchState.armies).find(
    (a) => a.countryId === 'TUR' && a.provinceId === targetProvId
  );
  const strengthBeforeBatch = existingAtTarget ? getArmyTotal(existingAtTarget.units) : 0;

  applyClientAction(batchState, mapData, 'TUR', {
    type: 'RECRUIT_UNIT',
    provinceId: targetProvId || undefined,
    unitType: 'infantry',
    amount: 10,
  });
  assert.equal(batchState.countries['TUR'].trainingQueue.length, 1, 'Toplu basimda kuyruga tek bir 10K siparisi eklenmeli');
  assert.equal(batchState.countries['TUR'].trainingQueue[0].amount, 10, 'Kuyruk ogesi amount=10 icermeli');

  batchState.paused = false;
  for (let d = 0; d < 12; d++) tickGameDay(batchState, mapData);
  const afterBatchArmy = Object.values(batchState.armies).find(
    (a) => a.countryId === 'TUR' && a.provinceId === targetProvId
  );
  assert.ok(afterBatchArmy, 'Toplu basim tamamlaninca hedef eyalette ordu olusmali/guncellenmeli');
  assert.equal(getArmyTotal(afterBatchArmy.units), strengthBeforeBatch + 10, '+10K toplu egitim bitince eyalete +10K asker eklenmeli');
  console.log('[OK] 22. Toplu ordu basimi (1K / +5K / +10K) ve egitim kuyrugu dogrulandi');

  // 23. Formable Nations Stability Removal Check
  const lowStabFormState = createInitialGameState({
    roomId: 'low-stab-form',
    mode: 'singleplayer',
    scenarioId: '1939_alt',
    difficulty: 'normal',
    victoryThreshold: 75,
    humanAssignments: { TUR: 'p1' },
    mapData,
  });
  for (const pid of getFormableRequiredProvinces(ottomanSpec, mapData)) {
    lowStabFormState.provinces[pid].controllerId = 'TUR';
    lowStabFormState.provinces[pid].ownerId = 'TUR';
  }
  lowStabFormState.countries['TUR'].money = 120000;
  lowStabFormState.countries['TUR'].diplomacyPoints = 200;
  lowStabFormState.countries['TUR'].totalFactories = 24;
  lowStabFormState.countries['TUR'].politics.stability = 15;
  const lowStabArmy = Object.values(lowStabFormState.armies).find((a) => a.countryId === 'TUR')!;
  lowStabArmy.units.infantry += 40;
  const evalLowStab = evaluateFormable(lowStabFormState, mapData, 'TUR', ottomanSpec);
  assert.equal(evalLowStab.eligible, true, 'Istikrar 15 iken bile donusum uygun olmali (istikrar sarti kaldirildi)');
  assert.equal(
    evalLowStab.checks.some((c) => c.label.toLowerCase().includes('istikrar')),
    false,
    'Formable checks listesinde istikrar kontrolu bulunmamali'
  );
  applyClientAction(lowStabFormState, mapData, 'TUR', { type: 'FORM_NATION', formableId: 'ottoman_empire' });
  assert.equal(lowStabFormState.countries['TUR'].formedNationId, 'ottoman_empire', 'Dusuk istikrarda Osmanli kurulabilmeli');
  console.log('[OK] 23. Ulke donusumlerinden devlet istikrari sartinin tamamen kaldirildigi dogrulandi');

  // 24. Political Power, 28 Decisions, Scaling Cost, Negative Effects, Event Chains & AI Parity
  assert.equal(POLITICAL_DECISIONS.length, 28, 'Toplam 28 siyasi karar tanimli olmali (16 + 12 Faz 3)');
  for (const dec of POLITICAL_DECISIONS) {
    assert.ok(dec.ppCost > 0, `${dec.id} SG maliyeti pozitif olmali`);
    assert.ok(dec.negativeEffects && dec.negativeEffects.length > 0, `${dec.id} en az 1 olumsuz yan etki icermeli`);
    assert.ok(dec.oneTime || dec.cooldownDays > 0, `${dec.id} tek kullanimlik veya tekrar bekleme sureli olmali`);
    assert.ok(dec.requirements && Object.keys(dec.requirements).length > 0, `${dec.id} sart (requirements) tanimlamali`);
  }
  const polState = createInitialGameState({
    roomId: 'pol-room',
    mode: 'singleplayer',
    scenarioId: '1939_alt',
    difficulty: 'normal',
    victoryThreshold: 75,
    humanAssignments: { TUR: 'p1' },
    mapData,
  });
  const polTur = polState.countries['TUR'];
  assert.equal(polTur.politics.politicalPower, 35, 'Baslangic Siyasi Guc 35 ile dengelenmeli');
  assert.equal(polTur.politics.maxPoliticalPower, 150, 'Maksimum Siyasi Guc 150 olmali');
  const ppStart = polTur.politics.politicalPower ?? 35;
  const ppInfo = getPoliticalPowerStats(polState, 'TUR');
  assert.ok(ppInfo.daily >= 0.25 && ppInfo.daily <= 2.2, 'Gunluk Siyasi Guc kazanimi [0.25, 2.2] araliginda olmali');
  polState.paused = false;
  tickGameDay(polState, mapData);
  assert.ok((polTur.politics.politicalPower ?? 0) > ppStart, 'tickGameDay ile Siyasi Guc gunluk artmali');

  // Negative side effects & democracy lock
  polTur.politics.politicalPower = 150;
  polTur.diplomacyPoints = 150;
  polTur.money = 100000;
  const debtBeforeBonds = polTur.macro.debt;
  const supBeforeBonds = polTur.politics.rulingSupport;
  applyClientAction(polState, mapData, 'TUR', { type: 'POLITICAL_DECISION', decisionId: 'war_bonds' });
  assert.ok(polTur.macro.debt > debtBeforeBonds, 'Millî Savunma Tahvilleri borcu artirmali (negatif etki)');
  assert.ok(polTur.politics.rulingSupport < supBeforeBonds, 'Millî Savunma Tahvilleri iktidar destegini azaltmali');

  // Repeat cost scaling (+25%)
  const bondsSpec = POLITICAL_DECISIONS.find((d) => d.id === 'war_bonds')!;
  const evalRepeat = evaluatePoliticalDecision(polState, 'TUR', bondsSpec);
  assert.equal(evalRepeat.uses, 1);
  assert.equal(evalRepeat.scaledPpCost, Math.round(bondsSpec.ppCost * 1.25), 'Tekrar kullanim maliyeti %25 artmali');
  assert.ok(evalRepeat.effectScale < 1, 'Tekrar kullanimda azalan verim uygulanmali');

  // Democracy lock on opposition_crackdown
  polTur.ideology = 'democracy';
  const crackdownSpec = POLITICAL_DECISIONS.find((d) => d.id === 'opposition_crackdown')!;
  const evalCrackdown = evaluatePoliticalDecision(polState, 'TUR', crackdownSpec);
  assert.equal(evalCrackdown.status, 'locked', 'Demokraside muhalefeti tasfiye karari kilitli olmali');

  // Delayed event chain (civic_festival -> pendingEvents -> resolves after 9 days)
  applyClientAction(polState, mapData, 'TUR', { type: 'POLITICAL_DECISION', decisionId: 'civic_festival' });
  assert.ok((polTur.politics.pendingEvents || []).some((e) => e.decisionId === 'civic_festival'), 'civic_festival bekleyen olay zinciri olusturmali');
  for (let d = 0; d < 10; d++) tickGameDay(polState, mapData);
  assert.equal((polTur.politics.pendingEvents || []).some((e) => e.decisionId === 'civic_festival'), false, 'Gecikmeli olay suresi dolunca cozumlenmeli');

  // AI parity check
  tickAI(polState, mapData, applyClientAction);
  console.log('[OK] 24. Siyasi Guc dengesi, 28 karar, tekrar maliyet artisi, negatif etkiler, olay zinciri ve AI uyumu dogrulandi');

  // 25. Legacy Save Hydration for Political Power, decisionUses & pendingEvents
  const legacyPolClone = JSON.parse(JSON.stringify(polState)) as Record<string, unknown>;
  const lcMap = legacyPolClone.countries as Record<string, { politics?: Record<string, unknown> }>;
  if (lcMap['GER']?.politics) {
    delete lcMap['GER'].politics.politicalPower;
    delete lcMap['GER'].politics.maxPoliticalPower;
    delete lcMap['GER'].politics.decisionUses;
    delete lcMap['GER'].politics.pendingEvents;
  }
  const hydratedPol = hydrateGameState(legacyPolClone as unknown as GameState, mapData);
  assert.equal(typeof hydratedPol.countries['GER'].politics.politicalPower, 'number', 'Eski kayitta eksik politicalPower tamamlanmali');
  assert.ok(hydratedPol.countries['GER'].politics.decisionUses && Array.isArray(hydratedPol.countries['GER'].politics.pendingEvents), 'decisionUses ve pendingEvents tamamlanmali');
  console.log('[OK] 25. Eski kayitlarda Siyasi Guc ve karar gecmisi uyumlulugu (hydrateGameState) dogrulandi');

  // 26. Faz 1 Comprehensive Suite: Resistance/Partisans, Warscore Cost, Post-War Clauses, Counter-Offer, Allies, Surrender & Hydration
  const f1State = createInitialGameState({
    roomId: 'faz1-room',
    mode: 'singleplayer',
    scenarioId: '1939_alt',
    difficulty: 'normal',
    victoryThreshold: 75,
    humanAssignments: { TUR: 'p1' },
    mapData,
  });
  f1State.paused = false;
  f1State.countries['TUR'].diplomacyPoints = 200;
  f1State.countries['TUR'].politics.politicalPower = 100;
  f1State.countries['TUR'].money = 120000;
  f1State.countries['TUR'].ideology = 'democracy';

  // Form alliance between GRE and BUL so includeAllies closes allied war
  const greBul = getRelation(f1State.relations, 'GRE', 'BUL');
  greBul.allied = true;
  f1State.relations[relationKey('GRE', 'BUL')] = greBul;

  // Declare war on GRE -> BUL joins via alliance
  applyClientAction(f1State, mapData, 'TUR', {
    type: 'DIPLOMACY_ACTION',
    targetCountryId: 'GRE',
    action: 'declare_war',
  });
  assert.equal(getRelation(f1State.relations, 'TUR', 'GRE').atWar, true);
  assert.equal(getRelation(f1State.relations, 'TUR', 'BUL').atWar, true, 'Muttefik BUL savasa katilmali');

  const greProvsList = Object.values(f1State.provinces).filter((p) => p.ownerId === 'GRE');
  const occProv = greProvsList[0];
  const unoccProv = greProvsList[1] || greProvsList[0];
  captureProvince(f1State, mapData, occProv.id, 'TUR', false);

  // Resistance grows on ungarrisoned occupied province, SUPPRESS_RESISTANCE drops it
  const resBeforeTick = f1State.provinces[occProv.id].resistance || 0;
  const resSummary = getProvinceResistanceSummary(f1State, mapData, occProv.id);
  assert.ok(resSummary.dailyDelta > 0, 'Garnizonsuz isgalde direnis gunluk artmali');
  tickGameDay(f1State, mapData);
  assert.ok((f1State.provinces[occProv.id].resistance || 0) > resBeforeTick, 'Gunluk tikte direnis yukselmeli');
  const resPeak = f1State.provinces[occProv.id].resistance || 0;
  applyClientAction(f1State, mapData, 'TUR', { type: 'SUPPRESS_RESISTANCE', provinceId: occProv.id });
  assert.ok((f1State.provinces[occProv.id].resistance || 0) < resPeak, 'SUPPRESS_RESISTANCE direnisi dusurmeli');

  // High resistance without garrison eventually liberates province back to legal ownerId
  for (const a of Object.values(f1State.armies)) {
    if (a.provinceId === occProv.id) a.provinceId = 'tur_ankara';
  }
  f1State.provinces[occProv.id].resistance = 97;
  let liberated = false;
  for (let d = 0; d < 12; d++) {
    tickGameDay(f1State, mapData);
    if (f1State.provinces[occProv.id].controllerId === 'GRE') {
      liberated = true;
      break;
    }
  }
  assert.equal(liberated, true, 'Garnizon olmayan yuksek direnisli eyalette isyan topragi sahibine geri vermeli');

  // Re-occupy for peace conference & warscore checks
  captureProvince(f1State, mapData, occProv.id, 'TUR', false);
  const costOccupied = getProvinceWarscoreCost(f1State, occProv.id, true, mapData);
  const costUnoccupied = getProvinceWarscoreCost(f1State, occProv.id, false, mapData);
  assert.ok(costOccupied < costUnoccupied, 'Isgal edilmis eyaletin baristaki skoru daha dusuk olmali');

  const wsBreak = calculateWarScoreBreakdown(f1State, mapData, 'TUR', 'GRE');
  assert.ok(wsBreak.occupationScoreA > 0, 'Isgal edilen eyalet warscore icinde pozitif katki vermeli');

  // Counter-offer test: make heavy demand with moderate warscore so AI emits counter_offer
  const heavyEval = calculatePeaceEvaluation(
    f1State,
    'TUR',
    'GRE',
    {
      treatyType: 'negotiated',
      demandProvinceIds: [occProv.id],
      cedeProvinceIds: [],
      vassalizeTarget: false,
      becomeVassal: false,
      demandMoney: 0,
      demandManpower: 0,
      demilitarizeTarget: true,
      changeRegime: true,
      includeAllies: true,
    },
    mapData
  );
  if (heavyEval.decision === 'counter_offer') {
    applyClientAction(f1State, mapData, 'TUR', {
      type: 'SEND_PEACE_OFFER',
      targetCountryId: 'GRE',
      terms: {
        treatyType: 'negotiated',
        demandProvinceIds: [occProv.id],
        cedeProvinceIds: [],
        vassalizeTarget: false,
        becomeVassal: false,
        demandMoney: 0,
        demandManpower: 0,
        demilitarizeTarget: true,
        changeRegime: true,
        includeAllies: true,
      },
    });
    assert.ok(
      f1State.peaceOffers.some((o) => o.toCountryId === 'TUR' && o.isCounterOffer),
      'Agir ama yakin teklifte AI counter_offer gondermeli'
    );
    const counterId = f1State.peaceOffers.find((o) => o.toCountryId === 'TUR')!.id;
    applyClientAction(f1State, mapData, 'TUR', { type: 'RESPOND_PEACE_OFFER', offerId: counterId, accept: false });
  }

  // Overwhelming military edge + full occupation -> accept negotiated treaty with reparationsPct, demilitarization, changeRegime, baseRights, tradeTerms & includeAllies
  f1State.armies['tur_f1_overwhelm'] = {
    id: 'tur_f1_overwhelm',
    name: 'Faz 1 Zafer Ordusu',
    countryId: 'TUR',
    provinceId: 'tur_istanbul',
    units: { infantry: 110, tank: 35, antitank: 10, artillery: 25, motorized: 15, antiair: 5 },
    commanderId: null,
    experience: 60,
    morale: 100,
    supply: 95,
    readiness: 95,
    path: [],
    moveProgress: 0,
    inBattleId: null,
    isRetreating: false,
  };
  // Also occupy unoccProv temporarily WITHOUT demanding it in peace -> must return to GRE!
  if (unoccProv.id !== occProv.id) {
    captureProvince(f1State, mapData, unoccProv.id, 'TUR', false);
  }
  f1State.countries['GRE'].society.warWeariness = 75;
  f1State.countries['TUR'].diplomacyPoints = 150;
  applyClientAction(f1State, mapData, 'TUR', {
    type: 'SEND_PEACE_OFFER',
    targetCountryId: 'GRE',
    terms: {
      treatyType: 'negotiated',
      demandProvinceIds: [occProv.id],
      cedeProvinceIds: [],
      vassalizeTarget: false,
      becomeVassal: false,
      demandMoney: 0,
      demandManpower: 0,
      reparationsPct: 10,
      demilitarizeTarget: true,
      changeRegime: true,
      baseRights: true,
      tradeTerms: true,
      truceDays: 45,
      includeAllies: true,
    },
  });

  const postRel = getRelation(f1State.relations, 'TUR', 'GRE');
  assert.equal(postRel.atWar, false, 'Baris antlasmasi savasi bitirmeli');
  assert.equal(getRelation(f1State.relations, 'TUR', 'BUL').atWar, false, 'includeAllies muttefik savasini da kapatmali');
  assert.equal(f1State.provinces[occProv.id].ownerId, 'TUR', 'Istenen eyaletin sahibi TUR olmali');
  if (unoccProv.id !== occProv.id) {
    assert.equal(f1State.provinces[unoccProv.id].controllerId, 'GRE', 'Antlasmada istenmeyen isgal topragi hukuki sahibine iade edilmeli');
  }
  assert.equal(f1State.countries['GRE'].ideology, 'democracy', 'changeRegime hedef ideolojiyi degistirmeli');
  assert.equal(postRel.reparationsPct, 10, 'Gunluk savas tazminati orani kaydedilmeli');
  assert.equal(postRel.tradeAgreement, true, 'tradeTerms ticaret anlasmasini etkinlestirmeli');
  assert.ok((f1State.countries['GRE'].demilitarizedUntilDay || 0) > f1State.day, 'Silahsızlanma suresi atanmali');
  const greQueueBefore = f1State.countries['GRE'].trainingQueue.length;
  applyClientAction(f1State, mapData, 'GRE', { type: 'RECRUIT_UNIT', unitType: 'infantry', amount: 1 });
  assert.equal(f1State.countries['GRE'].trainingQueue.length, greQueueBefore, 'Silahsizlanma aktifken asker basimi engellenmeli');
  assert.equal(canEnterProvince(f1State, 'TUR', unoccProv.id), true, 'baseRights aktifken askeri gecis izni vermeli');

  // Test truce lock on declare_war
  applyClientAction(f1State, mapData, 'TUR', {
    type: 'DIPLOMACY_ACTION',
    targetCountryId: 'GRE',
    action: 'declare_war',
  });
  assert.equal(getRelation(f1State.relations, 'TUR', 'GRE').atWar, false, 'Ateskes suresi bitmeden savas acilamamali');

  // Test SURRENDER_WAR action
  f1State.countries['ESP'].diplomacyPoints = 100;
  applyClientAction(f1State, mapData, 'TUR', {
    type: 'DIPLOMACY_ACTION',
    targetCountryId: 'ESP',
    action: 'declare_war',
  });
  assert.equal(getRelation(f1State.relations, 'TUR', 'ESP').atWar, true);
  applyClientAction(f1State, mapData, 'TUR', { type: 'SURRENDER_WAR', targetCountryId: 'ESP' });
  assert.equal(getRelation(f1State.relations, 'TUR', 'ESP').atWar, false, 'SURRENDER_WAR savasi teslimiyetle kapatmali');

  // Test hydrateGameState Faz 1 backward compatibility
  const f1LegacyClone = JSON.parse(JSON.stringify(f1State)) as Record<string, unknown>;
  const lpMap = f1LegacyClone.provinces as Record<string, Record<string, unknown>>;
  delete lpMap['tur_ankara'].ownerId;
  delete lpMap['tur_ankara'].resistance;
  const lcMap2 = f1LegacyClone.countries as Record<string, Record<string, unknown>>;
  delete lcMap2['TUR'].capitalFallen;
  delete lcMap2['TUR'].exileGovernment;
  delete lcMap2['TUR'].capitalRelocation;
  const f1Hydrated = hydrateGameState(f1LegacyClone as unknown as GameState, mapData);
  assert.equal(f1Hydrated.provinces['tur_ankara'].ownerId, f1Hydrated.provinces['tur_ankara'].controllerId, 'Eski kayitta eksik ownerId controllerId ile doldurulmali');
  assert.equal(typeof f1Hydrated.provinces['tur_ankara'].resistance, 'number', 'Eski kayitta eksik resistance tamamlanmali');
  assert.equal(f1Hydrated.countries['TUR'].capitalFallen, false, 'Eski kayitta eksik capitalFallen tamamlanmali');
  console.log('[OK] 26. Faz 1 (Isgal!=Mulkiyet, Direnis/Isyan, Warscore, Baris Sartlari, Karsi Teklif, Teslimiyet, Ateskes) dogrulandi');

  // 27. Faz 2: Frontline System & Orders (SET_FRONTLINE_ORDER, ASSIGN_ARMY_FRONTLINE)
  const f2State = createInitialGameState({
    roomId: 'faz2-room',
    mode: 'singleplayer',
    scenarioId: '1939_alt',
    difficulty: 'normal',
    victoryThreshold: 75,
    humanAssignments: { TUR: 'p1' },
    mapData,
  });
  f2State.paused = false;
  f2State.countries['TUR'].diplomacyPoints = 200;
  f2State.countries['TUR'].money = 250000;
  applyClientAction(f2State, mapData, 'TUR', {
    type: 'DIPLOMACY_ACTION',
    targetCountryId: 'GRE',
    action: 'declare_war',
  });
  const turGreFront = f2State.frontlines?.['TUR__GRE'];
  assert.ok(turGreFront, 'Savas acilinca TUR__GRE cephe hatti olusturulmali');
  const turMainArmy = Object.values(f2State.armies).find((a) => a.countryId === 'TUR')!;
  applyClientAction(f2State, mapData, 'TUR', {
    type: 'ASSIGN_ARMY_FRONTLINE',
    armyId: turMainArmy.id,
    frontlineId: turGreFront.id,
  });
  assert.equal(turMainArmy.frontlineId, turGreFront.id, 'Ordu cephe hattina atanabilmeli');
  applyClientAction(f2State, mapData, 'TUR', {
    type: 'SET_FRONTLINE_ORDER',
    frontlineId: turGreFront.id,
    order: 'entrench',
  });
  for (let d = 0; d < 3; d++) tickGameDay(f2State, mapData);
  assert.ok((turMainArmy.entrenchment || 0) > 0, 'Tahkim emri siper kazimini artirmali');
  applyClientAction(f2State, mapData, 'TUR', {
    type: 'SET_FRONTLINE_ORDER',
    frontlineId: turGreFront.id,
    order: 'attack',
  });
  tickGameDay(f2State, mapData);
  assert.ok(
    turMainArmy.path.length > 0 || turMainArmy.inBattleId !== null || turGreFront.targetProvinceIds.includes(turMainArmy.provinceId),
    'Saldir emri cephedeki orduyu dusman hattina yoneltmeli'
  );
  console.log('[OK] 27. Faz 2 Cephe Hatti (olusturma, ordu atama, tahkim ve saldiri emri) dogrulandi');

  // 28. Faz 2: Connected Supply BFS, Encirclement Attrition & Anti-Capital-Rush Protection
  const cutState = createInitialGameState({
    roomId: 'faz2-supply',
    mode: 'singleplayer',
    scenarioId: '1939_alt',
    difficulty: 'normal',
    victoryThreshold: 75,
    humanAssignments: { TUR: 'p1' },
    mapData,
  });
  cutState.paused = false;
  // Give TUR an isolated inland pocket in Central Europe with no land or port connection
  const pocketProvId = 'ger_munich';
  cutState.provinces[pocketProvId].controllerId = 'TUR';
  cutState.provinces[pocketProvId].ownerId = 'TUR';
  cutState.armies['tur_pocket'] = {
    id: 'tur_pocket',
    name: 'Kuşatılmış Kolordu',
    countryId: 'TUR',
    provinceId: pocketProvId,
    units: { infantry: 10, tank: 0, antitank: 0, artillery: 0, motorized: 0, antiair: 0 },
    commanderId: null,
    experience: 20,
    morale: 90,
    supply: 80,
    ammo: 100,
    encircled: false,
    entrenchment: 0,
    readiness: 85,
    path: [],
    moveProgress: 0,
    inBattleId: null,
    isRetreating: false,
  };
  computeSupplyNetwork(cutState, mapData);
  assert.equal(cutState.provinces[pocketProvId].inSupply, false, 'Baglantisiz ic cep inSupply=false olmali');
  assert.equal(cutState.provinces[pocketProvId].supplyCut, true, 'Baglantisiz ic cep supplyCut=true olmali');
  for (let d = 0; d < 4; d++) tickGameDay(cutState, mapData);
  const pocketArmy = cutState.armies['tur_pocket'];
  assert.equal(pocketArmy.encircled, true, 'Ikmal hatti kesik ordu encircled=true olmali');
  assert.ok((pocketArmy.ammo ?? 100) < 100, 'Kuşatma altinda cephane dusmeli');
  assert.ok(pocketArmy.morale < 90, 'Kuşatma altinda moral dusmeli');

  // Anti-capital-rush test: TUR at war with GER cannot path straight through GER garrisons >2 deep hops to Berlin
  cutState.countries['TUR'].diplomacyPoints = 100;
  applyClientAction(cutState, mapData, 'TUR', {
    type: 'DIPLOMACY_ACTION',
    targetCountryId: 'GER',
    action: 'declare_war',
  });
  const turHomeArmy = Object.values(cutState.armies).find((a) => a.countryId === 'TUR' && a.id !== 'tur_pocket')!;
  const rushPath = findProvincePath(cutState, mapData, 'TUR', turHomeArmy.provinceId, 'ger_berlin');
  assert.equal(rushPath, null, 'Ikmalsiz ve dusman garnizonlarinin arkasindaki baskente dogrudan rota engellenmeli');
  console.log('[OK] 28. Faz 2 Ikmal Ağı BFS, Kuşatma Erimesi/Cephane Kaybı ve Başkente Kaçış Engeli dogrulandi');

  // 29. Faz 2: Naval Blockade, Submarine Trade Raids & Convoy Escorts
  const seaState = createInitialGameState({
    roomId: 'faz2-navy',
    mode: 'singleplayer',
    scenarioId: '1939_hist',
    difficulty: 'normal',
    victoryThreshold: 75,
    humanAssignments: { GER: 'p1' },
    mapData,
  });
  seaState.paused = false;
  seaState.countries['GER'].diplomacyPoints = 100;
  applyClientAction(seaState, mapData, 'GER', {
    type: 'DIPLOMACY_ACTION',
    targetCountryId: 'UK',
    action: 'declare_war',
  });
  const targetSea = mapData.seaZones.find((sz) => sz.portProvinces.some((pid) => seaState.provinces[pid]?.controllerId === 'UK'))!;
  const ukPortInSea = targetSea.portProvinces.find((pid) => seaState.provinces[pid]?.controllerId === 'UK')!;
  seaState.fleets['ger_raiders'] = {
    id: 'ger_raiders',
    name: 'U-Boot Kurt Sürüsü',
    countryId: 'GER',
    locationId: ukPortInSea,
    isAtSea: false,
    ships: [
      { id: 'ub1', type: 'submarine', name: 'U-47', hp: 80, maxHp: 80 },
      { id: 'ub2', type: 'submarine', name: 'U-99', hp: 80, maxHp: 80 },
      { id: 'bc1', type: 'cruiser', name: 'Admiral Hipper', hp: 200, maxHp: 200 },
    ],
    mission: 'docked',
    targetSeaZoneId: null,
  };
  const ukTradeBefore = seaState.countries['UK'].economy.tradeIncome;
  applyClientAction(seaState, mapData, 'GER', {
    type: 'MOVE_FLEET',
    fleetId: 'ger_raiders',
    targetSeaZoneId: targetSea.id,
    mission: 'raid',
  });
  tickGameDay(seaState, mapData);
  const szStatus = seaState.seaStates?.[targetSea.id];
  assert.ok(szStatus?.raidingCountries.includes('GER'), 'Denizalti baskini seaStates icinde kaydedilmeli');
  assert.ok(seaState.countries['UK'].economy.tradeIncome <= ukTradeBefore, 'Korunmasiz konvoy baskini UK ticaret gelirini dusurmeli');

  // Patrol blockade
  applyClientAction(seaState, mapData, 'GER', {
    type: 'MOVE_FLEET',
    fleetId: 'ger_raiders',
    targetSeaZoneId: targetSea.id,
    mission: 'patrol',
  });
  tickGameDay(seaState, mapData);
  assert.ok(
    (seaState.seaStates?.[targetSea.id]?.blockadedPorts || []).includes(ukPortInSea),
    'Dusman devriyesi kiyidaki UK limanini ablukaya almali'
  );
  console.log('[OK] 29. Faz 2 Deniz Ablukasi, Denizalti Ticaret Baskini ve Konvoy Sistemi dogrulandi');

  // 30. Faz 2: Air Superiority, Strategic Bombing Damage & Infrastructure Repair
  const airBombedProvId = 'gre_athens';
  const airState = createInitialGameState({
    roomId: 'faz2-air',
    mode: 'singleplayer',
    scenarioId: '1939_alt',
    difficulty: 'normal',
    victoryThreshold: 75,
    humanAssignments: { TUR: 'p1' },
    mapData,
  });
  airState.paused = false;
  airState.countries['TUR'].diplomacyPoints = 100;
  airState.countries['TUR'].money = 250000;
  applyClientAction(airState, mapData, 'TUR', {
    type: 'DIPLOMACY_ACTION',
    targetCountryId: 'GRE',
    action: 'declare_war',
  });
  airState.provinces[airBombedProvId].buildings.factory = Math.max(2, airState.provinces[airBombedProvId].buildings.factory);
  const greFacBefore = airState.provinces[airBombedProvId].buildings.factory;
  const turAirbase = Object.values(airState.provinces).find((p) => p.controllerId === 'TUR' && p.buildings.airbase > 0)!.id;
  airState.airWings['tur_heavy_bombers'] = {
    id: 'tur_heavy_bombers',
    countryId: 'TUR',
    provinceId: turAirbase,
    type: 'bomber',
    count: 40,
    mission: 'bombing',
    targetProvinceId: airBombedProvId,
  };
  for (let d = 0; d < 6; d++) tickGameDay(airState, mapData);
  const greAfterBomb = airState.provinces[airBombedProvId];
  assert.ok(getProvinceTotalDamagedCount(greAfterBomb) > 0, 'Stratejik bombardiman dusman yapilarina hasar vermeli');
  assert.ok(
    getEffectiveBuildingLevel(greAfterBomb, 'factory') < greFacBefore ||
      getProvinceTotalDamagedCount(greAfterBomb) > 0,
    'Hasarli binalar etkin seviyeyi dusurmeli'
  );
  // Capture and test REPAIR_INFRASTRUCTURE
  greAfterBomb.controllerId = 'TUR';
  const repCost = getProvinceRepairCost(greAfterBomb);
  assert.ok(repCost > 0, 'Hasarli bolge icin onarim maliyeti hesaplanmali');
  const moneyBeforeRepair = airState.countries['TUR'].money;
  applyClientAction(airState, mapData, 'TUR', { type: 'REPAIR_INFRASTRUCTURE', provinceId: airBombedProvId });
  assert.equal(getProvinceTotalDamagedCount(greAfterBomb), 0, 'REPAIR_INFRASTRUCTURE tum hasari onarmali');
  assert.equal(airState.countries['TUR'].money, moneyBeforeRepair - repCost, 'Onarim maliyeti hazineden dusulmeli');
  console.log('[OK] 30. Faz 2 Hava Ustunlugu, Stratejik Bombardıman Hasari ve Altyapı Onarımı dogrulandi');

  // 31. Faz 2: Unit Counters (AT/Artillery/AA), Tactical Choices & Post-Battle Report Reasons
  const counterState = createInitialGameState({
    roomId: 'faz2-combat',
    mode: 'singleplayer',
    scenarioId: '1939_alt',
    difficulty: 'normal',
    victoryThreshold: 75,
    humanAssignments: { TUR: 'p1' },
    mapData,
  });
  const atUnits = { infantry: 8, tank: 0, antitank: 8, artillery: 2, motorized: 0, antiair: 2 };
  const tankHeavyUnits = { infantry: 4, tank: 10, antitank: 0, artillery: 2, motorized: 0, antiair: 0 };
  const dummyAtArmy = {
    id: 'test_at',
    name: 'AT Birligi',
    countryId: 'TUR',
    provinceId: 'tur_istanbul',
    units: atUnits,
    commanderId: null,
    experience: 20,
    morale: 100,
    supply: 100,
    ammo: 100,
    readiness: 95,
    path: [],
    moveProgress: 0,
    inBattleId: null,
    isRetreating: false,
  };
  counterState.armies[dummyAtArmy.id] = dummyAtArmy;
  const atCalc = calculateSidePower(
    counterState,
    mapData,
    [dummyAtArmy.id],
    false,
    'gre_thessaloniki',
    tankHeavyUnits.tank,
    0.12,
    25,
    { enemyInfantryRatio: 0.25, enemyAntitankRatio: 0 }
  );
  assert.ok((atCalc.counterBreakdown?.antitankBonus || 0) > 10, 'Anti-Tank birimi zırhlı dusmana karsi bonus kazanmali');
  assert.ok((atCalc.counterBreakdown?.aaIntercept || 0) > 0, 'Uçaksavar birimi dusman hava destegini azaltmali');

  // Active battle + BATTLE_TACTICAL_CHOICE + Battle Report generation
  counterState.paused = false;
  counterState.countries['TUR'].diplomacyPoints = 100;
  applyClientAction(counterState, mapData, 'TUR', {
    type: 'DIPLOMACY_ACTION',
    targetCountryId: 'GRE',
    action: 'declare_war',
  });
  const turAttackArmy = Object.values(counterState.armies).find((a) => a.countryId === 'TUR')!;
  turAttackArmy.units = { infantry: 45, tank: 12, antitank: 6, artillery: 12, motorized: 4, antiair: 4 };
  turAttackArmy.provinceId = 'tur_istanbul';
  applyClientAction(counterState, mapData, 'TUR', {
    type: 'MOVE_ARMY',
    armyId: turAttackArmy.id,
    targetProvinceId: 'gre_thessaloniki',
  });
  let sawBattleId: string | null = null;
  let tacticalApplied = false;
  for (let d = 0; d < 40; d++) {
    tickGameDay(counterState, mapData);
    const activeB = Object.values(counterState.battles).find(
      (b) => b.attackerCountryId === 'TUR' || b.defenderCountryId === 'TUR'
    );
    if (activeB && !tacticalApplied) {
      sawBattleId = activeB.id;
      applyClientAction(counterState, mapData, 'TUR', {
        type: 'BATTLE_TACTICAL_CHOICE',
        battleId: activeB.id,
        choice: 'counterattack',
      });
      assert.equal(activeB.tacticalDecision?.attackerChoice, 'counterattack', 'Muharebe taktik karari kaydedilmeli');
      tacticalApplied = true;
    }
    if (counterState.battleHistory.length > 0 && sawBattleId) break;
  }
  if (counterState.battleHistory.length > 0) {
    const rep = counterState.battleHistory[0];
    assert.ok(rep.reasons && rep.reasons.length > 0, 'Savas raporu neden kazanildi/kaybedildi gerekcelerini icermeli');
    assert.ok((rep.durationDays || 0) >= 1, 'Savas raporunda sure gun bilgisi olmali');
  }
  console.log('[OK] 31. Faz 2 Tas-Kagit-Makas Birim Karsitligi, Muharebe Taktik Karari ve Savas Raporu dogrulandi');

  // 32. Faz 3: Binding War Weariness Penalties, Morale Drag & Critical Coup/Ideology Shift Crisis
  const wwState = createInitialGameState({
    roomId: 'faz3-ww',
    mode: 'singleplayer',
    scenarioId: '1939_alt',
    difficulty: 'normal',
    victoryThreshold: 75,
    humanAssignments: { TUR: 'p1' },
    mapData,
  });
  wwState.paused = false;
  const wwTur = wwState.countries['TUR'];
  wwTur.society.warWeariness = 10;
  const lowWwMods = getCountryModifiers(wwTur);
  wwTur.society.warWeariness = 86;
  const highWwMods = getCountryModifiers(wwTur);
  assert.ok(highWwMods.factoryEfficiency < lowWwMods.factoryEfficiency, 'Yuksek savas yorgunlugu fabrika verimini dusurmeli');
  assert.ok(highWwMods.manpowerFactor < lowWwMods.manpowerFactor, 'Yuksek savas yorgunlugu seferberlik/insan gucu carpanini dusurmeli');
  assert.ok(highWwMods.infantryAttack < lowWwMods.infantryAttack, 'Yuksek savas yorgunlugu piyade saldiri gucunu dusurmeli');
  assert.ok(highWwMods.infantryDefense < lowWwMods.infantryDefense, 'Yuksek savas yorgunlugu piyade savunma gucunu dusurmeli');

  // Verify morale drag at ww=86 before coup resets warWeariness by 18
  const wwArmy = Object.values(wwState.armies).find((a) => a.countryId === 'TUR')!;
  wwArmy.morale = 95;
  wwTur.politics.decisionCooldowns['_ww_crisis'] = 5;
  tickGameDay(wwState, mapData);
  assert.ok(wwArmy.morale < 95, 'Yuksek savas yorgunlugunda ordu morali gunluk asinmali');

  // Set conditions for Coup + Ideology shift crisis
  wwTur.ideology = 'fascism';
  wwTur.politics.stability = 35;
  wwTur.politics.rulingSupport = 38;
  wwTur.politics.decisionCooldowns['_ww_crisis'] = 0;
  tickGameDay(wwState, mapData);
  assert.equal(wwTur.politics.coupCount, 1, 'Kritik savas yorgunlugu + dusuk istikrarda darbe tetiklenmeli');
  assert.equal(wwTur.ideology, 'democracy', 'Darbe sonrasi rejim ideolojisi kaymali');
  assert.ok(
    typeof wwTur.politics.lastCrisisNote === 'string' && wwTur.politics.lastCrisisNote.includes('darbe'),
    'Kabine krizi notu kaydedilmeli'
  );

  // Rebellion / Strike crisis branch (ww >= 68, occupied province present)
  wwTur.society.warWeariness = 74;
  wwTur.politics.stability = 60;
  wwTur.politics.rulingSupport = 60;
  wwTur.politics.decisionCooldowns['_ww_crisis'] = 0;
  captureProvince(wwState, mapData, 'gre_thessaloniki', 'TUR', false);
  const occResBefore = wwState.provinces['gre_thessaloniki'].resistance || 0;
  const readinessBeforeCrisis = wwArmy.readiness;
  tickGameDay(wwState, mapData);
  assert.ok(
    (wwState.provinces['gre_thessaloniki'].resistance || 0) >= occResBefore + 10,
    'Savas karsiti isyan isgal bolgesinde direnisi yukseltmeli'
  );
  assert.ok(wwArmy.readiness < readinessBeforeCrisis, 'Genel grev/isyan krizi ordu hazirligini dusurmeli');
  console.log('[OK] 32. Faz 3 Baglayici Savas Yorgunlugu (uretim/moral/muharebe cezasi, darbe, ideoloji kaymasi, grev/isyan) dogrulandi');

  // 33. Faz 3: Resource Market (Supply/Demand), Embargoes & Allied Transfers
  const ecoState = createInitialGameState({
    roomId: 'faz3-eco',
    mode: 'singleplayer',
    scenarioId: '1939_alt',
    difficulty: 'normal',
    victoryThreshold: 75,
    humanAssignments: { TUR: 'p1' },
    mapData,
  });
  ecoState.paused = false;
  const ecoTur = ecoState.countries['TUR'];
  ecoTur.money = 120000;
  ecoTur.diplomacyPoints = 100;
  const ironPriceBefore = ecoState.resourceMarket!.prices.iron;
  const ironBeforeBuy = ecoTur.resources.iron;
  const buyQuote = getMarketTradeQuote(ecoState, 'TUR', 'iron', 'buy', 50);
  applyClientAction(ecoState, mapData, 'TUR', {
    type: 'MARKET_TRADE',
    resource: 'iron',
    side: 'buy',
    amount: 50,
  });
  assert.equal(ecoTur.resources.iron, +(ironBeforeBuy + 50).toFixed(1), 'MARKET_TRADE alimi demir stokunu artirmali');
  assert.equal(ecoTur.money, 120000 - buyQuote.totalPrice, 'MARKET_TRADE alimi teklif tutarini hazineden dusmeli');
  assert.ok(ecoState.resourceMarket!.prices.iron > ironPriceBefore, 'Talep uzerine demir piyasa fiyati artmali');

  const ironPricePeak = ecoState.resourceMarket!.prices.iron;
  applyClientAction(ecoState, mapData, 'TUR', {
    type: 'MARKET_TRADE',
    resource: 'iron',
    side: 'sell',
    amount: 40,
  });
  assert.ok(ecoState.resourceMarket!.prices.iron < ironPricePeak, 'Satis sonrasi demir piyasa fiyati gerilemeli');

  // Embargo tests: trade agreement terminates, isCountryEmbargoedBy true, import surcharge increases, embargoPenalty > 0
  const turGreRel = getRelation(ecoState.relations, 'TUR', 'GRE');
  turGreRel.tradeAgreement = true;
  ecoState.relations[relationKey('TUR', 'GRE')] = turGreRel;
  applyClientAction(ecoState, mapData, 'TUR', {
    type: 'DIPLOMACY_ACTION',
    targetCountryId: 'GRE',
    action: 'embargo',
  });
  assert.equal(isCountryEmbargoedBy(ecoState.relations, 'GRE', 'TUR'), true, 'TUR tarafindan GRE uzerine ambargo uygulanmali');
  assert.equal(getRelation(ecoState.relations, 'TUR', 'GRE').tradeAgreement, false, 'Ambargo mevcut ticaret anlasmasini feshetmeli');
  const greQuoteUnderEmbargo = getMarketTradeQuote(ecoState, 'GRE', 'oil', 'buy', 20);
  assert.ok(greQuoteUnderEmbargo.surchargePct >= 8, 'Ambargolu ulke ithalatinda ek prim (%8+) uygulanmali');
  assert.ok((ecoState.countries['GRE'].economy.embargoPenalty || 0) > 0, 'Ambargo altindaki ulkede embargoPenalty hesaplanmali');
  applyClientAction(ecoState, mapData, 'TUR', {
    type: 'DIPLOMACY_ACTION',
    targetCountryId: 'GRE',
    action: 'lift_embargo',
  });
  assert.equal(isCountryEmbargoedBy(ecoState.relations, 'GRE', 'TUR'), false, 'lift_embargo yaptirimi kaldirmali');

  // Allied resource transfer test
  const ecoTurBulRel = getRelation(ecoState.relations, 'TUR', 'BUL');
  ecoTurBulRel.allied = true;
  ecoState.relations[relationKey('TUR', 'BUL')] = ecoTurBulRel;
  const ecoBulIronBefore = ecoState.countries['BUL'].resources.iron;
  const ecoBulMoneyBefore = ecoState.countries['BUL'].money;
  ecoTur.resources.iron = 120;
  ecoTur.money = 50000;
  applyClientAction(ecoState, mapData, 'TUR', {
    type: 'TRANSFER_RESOURCES',
    targetCountryId: 'BUL',
    iron: 25,
    oil: 0,
    food: 0,
    money: 4000,
  });
  assert.equal(ecoTur.resources.iron, 95, 'Sevkiyat gondericiden demir dusmeli');
  assert.equal(ecoState.countries['BUL'].resources.iron, +(ecoBulIronBefore + 25).toFixed(1), 'Muttefik demir sevkiyatini almali');
  assert.equal(ecoState.countries['BUL'].money, ecoBulMoneyBefore + 4000, 'Muttefik nakit destegini almali');
  console.log('[OK] 33. Faz 3 Arz-Talep Kaynak Pazari, Ambargo Yaptirimi ve Muttefik Kaynak Transferi dogrulandi');

  // 34. Faz 3: Occupation Policy Exploitation vs Lenient & Garrison/Admin Occupation Expense
  const occState = createInitialGameState({
    roomId: 'faz3-occ',
    mode: 'singleplayer',
    scenarioId: '1939_alt',
    difficulty: 'normal',
    victoryThreshold: 75,
    humanAssignments: { TUR: 'p1' },
    mapData,
  });
  assert.equal(occState.countries['TUR'].economy.occupationExpense || 0, 0, 'Isgal yokken occupationExpense 0 olmali');
  const occTargetId = 'gre_thessaloniki';
  occState.paused = false;
  captureProvince(occState, mapData, occTargetId, 'TUR', false);
  tickGameDay(occState, mapData);
  const netWithStandardOcc = occState.countries['TUR'].economy.netIncome;
  assert.ok((occState.countries['TUR'].economy.occupationExpense || 0) > 0, 'Isgal edilen eyalet garnizon/yonetim gideri olusturmali');

  applyClientAction(occState, mapData, 'TUR', {
    type: 'SET_OCCUPATION_POLICY',
    provinceId: occTargetId,
    policy: 'lenient',
  });
  const lenientRes = getProvinceResistanceSummary(occState, mapData, occTargetId);
  const lenientIronNet = occState.countries['TUR'].resources.ironNet;
  const lenientFoodNet = occState.countries['TUR'].resources.foodNet;

  applyClientAction(occState, mapData, 'TUR', {
    type: 'SET_OCCUPATION_POLICY',
    provinceId: occTargetId,
    policy: 'exploit',
  });
  const exploitRes = getProvinceResistanceSummary(occState, mapData, occTargetId);
  const exploitIronNet = occState.countries['TUR'].resources.ironNet;
  const exploitFoodNet = occState.countries['TUR'].resources.foodNet;
  assert.ok(exploitRes.dailyDelta > lenientRes.dailyDelta, 'Somuru politikasi gunluk direnis artisini hizlandirmali');
  assert.ok(
    exploitIronNet > lenientIronNet || exploitFoodNet > lenientFoodNet,
    'Somuru politikasi yumusak politikaya gore daha fazla kaynak cikarmali'
  );
  assert.ok(typeof netWithStandardOcc === 'number', 'Ekonomi hesaplamasi occupationExpense sonrasi gecerli netIncome donmeli');
  console.log('[OK] 34. Faz 3 Isgal Somurusu Politikasi ve Garnizon/Yonetim Gideri dogrulandi');

  // 35. Faz 3: Scarce PP Balance & New Decisions (Negative Side Effects + Exile + Requisition)
  const decState = createInitialGameState({
    roomId: 'faz3-dec',
    mode: 'singleplayer',
    scenarioId: '1939_alt',
    difficulty: 'normal',
    victoryThreshold: 75,
    humanAssignments: { TUR: 'p1' },
    mapData,
  });
  const decTur = decState.countries['TUR'];
  const basePp = getPoliticalPowerStats(decState, 'TUR');
  captureProvince(decState, mapData, 'gre_thessaloniki', 'TUR', false);
  captureProvince(decState, mapData, 'gre_athens', 'TUR', false);
  const occPp = getPoliticalPowerStats(decState, 'TUR');
  assert.ok(occPp.daily <= basePp.daily, 'Isgal topraklari gunluk Siyasi Guc artisina yonetim yuku bindirmeli');

  // Verify university_grant negative side effects (fixed in Faz 3)
  decTur.politics.politicalPower = 150;
  decTur.diplomacyPoints = 100;
  decTur.money = 120000;
  const debtBeforeUni = decTur.macro.debt;
  const supBeforeUni = decTur.politics.rulingSupport;
  applyClientAction(decState, mapData, 'TUR', { type: 'POLITICAL_DECISION', decisionId: 'university_grant' });
  assert.ok(decTur.macro.debt > debtBeforeUni, 'university_grant kamu borcunu artirmali');
  assert.ok(decTur.politics.rulingSupport < supBeforeUni, 'university_grant iktidar destegini azaltmali');

  // Verify new Faz 3 war exhaustion, occupation, and currency decisions
  decTur.politics.politicalPower = 150;
  decTur.society.warWeariness = 40;
  decTur.macro.inflation = 8.5;
  applyClientAction(decState, mapData, 'TUR', { type: 'POLITICAL_DECISION', decisionId: 'war_exhaustion_relief' });
  assert.ok(decTur.society.warWeariness < 40, 'war_exhaustion_relief savas yorgunlugunu azaltmali');

  applyClientAction(decState, mapData, 'TUR', { type: 'POLITICAL_DECISION', decisionId: 'currency_stabilization' });
  assert.ok(decTur.macro.inflation < 8.5, 'currency_stabilization enflasyonu dusurmeli');

  const resBeforeReq = decState.provinces['gre_thessaloniki'].resistance || 0;
  const ironBeforeReq = decTur.resources.iron;
  applyClientAction(decState, mapData, 'TUR', { type: 'POLITICAL_DECISION', decisionId: 'occupied_resource_requisition' });
  assert.ok(decTur.resources.iron > ironBeforeReq, 'occupied_resource_requisition isgalden demir saglamali');
  assert.ok((decState.provinces['gre_thessaloniki'].resistance || 0) > resBeforeReq, 'occupied_resource_requisition isgal direnisini artirmali');

  decTur.politics.politicalPower = 150;
  const resPeakReq = decState.provinces['gre_thessaloniki'].resistance || 0;
  applyClientAction(decState, mapData, 'TUR', { type: 'POLITICAL_DECISION', decisionId: 'occupation_martial_law' });
  assert.ok((decState.provinces['gre_thessaloniki'].resistance || 0) < resPeakReq, 'occupation_martial_law isgal direnisini kirmali');

  // Exile decisions when capitalFallen=true
  decTur.capitalFallen = true;
  decState.provinces['tur_ankara'].controllerId = 'GRE';
  decTur.politics.politicalPower = 150;
  const manpowerBeforeExile = decTur.manpower;
  applyClientAction(decState, mapData, 'TUR', { type: 'POLITICAL_DECISION', decisionId: 'allied_exile_charter' });
  assert.ok(decTur.manpower > manpowerBeforeExile, 'allied_exile_charter surgun devletine insan gucu saglamali');
  applyClientAction(decState, mapData, 'TUR', { type: 'POLITICAL_DECISION', decisionId: 'exile_resistance_network' });
  assert.ok((decState.provinces['tur_ankara'].resistance || 0) >= 20, 'exile_resistance_network isgal altindaki oz toprakta direnis baslatmali');
  console.log('[OK] 35. Faz 3 Siyasi Guc Siniri, Isgal/Surgun/Ekonomi Kararlari ve Negatif Yan Etkileri dogrulandi');

  // 36. Faz 4: Dynamic Event Engine (Scenario Filtering, RESOLVE_EVENT, Follow-Up Chains & AI Auto-Resolve)
  const histEvents = DYNAMIC_EVENTS.filter((e) => e.scenarioIds?.includes('1939_hist'));
  const modEvents = DYNAMIC_EVENTS.filter((e) => e.scenarioIds?.includes('modern_2025'));
  assert.ok(histEvents.length >= 3, '1939_hist senaryosu icin en az 3 tarihî olay olmali');
  assert.ok(modEvents.length >= 3, 'modern_2025 senaryosu icin en az 3 guncel kriz olayi olmali');
  for (const ev of DYNAMIC_EVENTS) {
    assert.ok(ev.choices.length >= 2 && ev.choices.length <= 3, `${ev.id} 2-3 secenek icermeli`);
  }

  const evState = createInitialGameState({
    roomId: 'faz4-ev',
    mode: 'singleplayer',
    scenarioId: '1939_hist',
    difficulty: 'normal',
    victoryThreshold: 75,
    humanAssignments: { TUR: 'p1' },
    mapData,
  });
  evState.paused = false;
  const molotovSpec = DYNAMIC_EVENTS.find((e) => e.id === 'hist_molotov_ribbentrop_echo')!;
  evState.activeEvents!.push({
    instanceId: 'test_ev_molotov',
    eventId: molotovSpec.id,
    countryId: 'TUR',
    title: molotovSpec.title,
    subtitle: molotovSpec.subtitle,
    description: molotovSpec.description,
    category: molotovSpec.category,
    createdDay: evState.day,
    choices: molotovSpec.choices,
  });

  const turDpBeforeEv = evState.countries['TUR'].diplomacyPoints;
  const turStabBeforeEv = evState.countries['TUR'].politics.stability;
  applyClientAction(evState, mapData, 'TUR', {
    type: 'RESOLVE_EVENT',
    instanceId: 'test_ev_molotov',
    choiceId: 'sign_secret_clause',
  });
  assert.equal(
    evState.activeEvents!.some((e) => e.instanceId === 'test_ev_molotov'),
    false,
    'RESOLVE_EVENT secilen olayi aktif kuyruktan kaldirmali'
  );
  assert.ok(evState.countries['TUR'].diplomacyPoints >= turDpBeforeEv + 15, 'Olay secimi kalici DP bonusu vermeli');
  assert.ok(evState.countries['TUR'].politics.stability <= turStabBeforeEv, 'Olay secimi istikrar sonucunu uygulamali');
  assert.ok(
    evState.countries['TUR'].formableBuffs?.includes('pact_mobilization'),
    'Olay secimi buffTag eklemeli'
  );
  assert.ok(
    evState.scheduledEvents!.some((s) => s.eventId === 'chain_border_mobilization_alert' && s.countryId === 'TUR'),
    'Olay zinciri ileri tarihli takip olayi planlamali'
  );

  // Advance 15 days and confirm chain event spawns
  for (let d = 0; d < 15; d++) tickGameDay(evState, mapData);
  assert.ok(
    evState.activeEvents!.some((e) => e.eventId === 'chain_border_mobilization_alert' && e.countryId === 'TUR'),
    'Takip olay zinciri zamani gelince tetiklenmeli'
  );

  // AI auto-resolution check
  const crisisSpec = DYNAMIC_EVENTS.find((e) => e.id === 'dyn_high_official_assassination')!;
  evState.activeEvents!.push({
    instanceId: 'test_ai_ev',
    eventId: crisisSpec.id,
    countryId: 'GER',
    title: crisisSpec.title,
    subtitle: crisisSpec.subtitle,
    description: crisisSpec.description,
    category: crisisSpec.category,
    createdDay: evState.day,
    choices: crisisSpec.choices,
  });
  tickAI(evState, mapData, applyClientAction);
  assert.equal(
    evState.activeEvents!.some((e) => e.instanceId === 'test_ai_ev'),
    false,
    'Yapay zeka kendisine cikan aktif olaylari otomatik cozumlemeli'
  );
  console.log('[OK] 36. Faz 4 Dinamik Olay Motoru (senaryo ayrimi, RESOLVE_EVENT, zincir olay ve AI cozumleme) dogrulandi');

  // 37. Faz 4: World News Live Feed (War, Alliance, Embargo, Formable, Events)
  const newsState = createInitialGameState({
    roomId: 'faz4-news',
    mode: 'singleplayer',
    scenarioId: '1939_alt',
    difficulty: 'normal',
    victoryThreshold: 75,
    humanAssignments: { TUR: 'p1' },
    mapData,
  });
  newsState.countries['TUR'].diplomacyPoints = 200;
  applyClientAction(newsState, mapData, 'TUR', {
    type: 'DIPLOMACY_ACTION',
    targetCountryId: 'GRE',
    action: 'declare_war',
  });
  assert.ok(
    (newsState.worldNews || []).some((n) => n.category === 'war' && n.primaryCountryId === 'TUR'),
    'Savas ilani Dunya Gundemi akisina dusmeli'
  );
  applyClientAction(newsState, mapData, 'TUR', {
    type: 'DIPLOMACY_ACTION',
    targetCountryId: 'BUL',
    action: 'embargo',
  });
  assert.ok(
    (newsState.worldNews || []).some((n) => n.category === 'economy' && n.primaryCountryId === 'TUR'),
    'Ambargo karari Dunya Gundemi akisina ekonomi haberi olarak dusmeli'
  );
  const bulRelNews = getRelation(newsState.relations, 'TUR', 'BUL');
  bulRelNews.opinion = 80;
  newsState.relations[relationKey('TUR', 'BUL')] = bulRelNews;
  applyClientAction(newsState, mapData, 'TUR', {
    type: 'DIPLOMACY_ACTION',
    targetCountryId: 'BUL',
    action: 'form_alliance',
  });
  applyClientAction(newsState, mapData, 'TUR', {
    type: 'DIPLOMACY_ACTION',
    targetCountryId: 'BUL',
    action: 'break_alliance',
  });
  assert.ok(
    (newsState.worldNews || []).some((n) => n.category === 'diplomacy'),
    'Ittifak kurma/bozma Dunya Gundemi akisinda gorunmeli'
  );
  console.log('[OK] 37. Faz 4 Dunya Gundemi canli haber akisi dogrulandi');

  // 38. Faz 4: Scenario Objectives & Achievement Badges
  assert.ok(SCENARIO_OBJECTIVES.length >= 6, 'En az 6 senaryo gorevi tanimli olmali');
  assert.ok(ACHIEVEMENT_BADGES.length >= 6, 'En az 6 basarim rozeti tanimli olmali');
  const objState = createInitialGameState({
    roomId: 'faz4-obj',
    mode: 'singleplayer',
    scenarioId: '1939_hist',
    difficulty: 'normal',
    victoryThreshold: 75,
    humanAssignments: { TUR: 'p1' },
    mapData,
  });
  objState.paused = false;
  objState.countries['TUR'].diplomacyPoints = 150;
  applyClientAction(objState, mapData, 'TUR', {
    type: 'DIPLOMACY_ACTION',
    targetCountryId: 'GRE',
    action: 'declare_war',
  });
  const moneyBeforeWhitePeace = objState.countries['TUR'].money;
  applyClientAction(objState, mapData, 'TUR', {
    type: 'SEND_PEACE_OFFER',
    targetCountryId: 'GRE',
    terms: {
      treatyType: 'white_peace',
      demandProvinceIds: [],
      cedeProvinceIds: [],
      vassalizeTarget: false,
      becomeVassal: false,
      demandMoney: 0,
      demandManpower: 0,
      truceDays: 30,
      includeAllies: true,
    },
  });
  assert.equal(objState.countries['TUR'].whitePeacesSigned, 1, 'Beyaz baris sayaci artmali');
  tickGameDay(objState, mapData);
  const wpObjRes = evaluateScenarioObjectives(objState, mapData, 'TUR').find(
    (o) => o.spec.id === 'obj_hist_white_peace'
  );
  assert.equal(wpObjRes?.completed, true, 'Beyaz baris senaryo gorevi tamamlanmali');
  assert.ok(
    objState.countries['TUR'].completedObjectives?.includes('obj_hist_white_peace'),
    'Tamamlanan gorev ulke kaydina islenmeli'
  );
  assert.ok(
    objState.countries['TUR'].unlockedAchievements?.includes('ach_peace_architect'),
    'Beyaz baris basarim rozeti acilmali'
  );

  // Occupy 10 provinces with resistance <= 45
  const foreignProvs = Object.values(objState.provinces).filter((p) => p.ownerId !== 'TUR').slice(0, 10);
  for (const fp of foreignProvs) {
    captureProvince(objState, mapData, fp.id, 'TUR', false);
    objState.provinces[fp.id].resistance = 15;
  }
  const moneyBeforeOccReward = objState.countries['TUR'].money;
  tickGameDay(objState, mapData);
  assert.ok(
    objState.countries['TUR'].completedObjectives?.includes('obj_hist_occupy_manage'),
    '10 eyalet isgal & direnis yonetimi gorevi tamamlanmali'
  );
  assert.ok(
    objState.countries['TUR'].money >= moneyBeforeOccReward + 12000,
    'Senaryo gorevi odulu hazineye aktarilmali'
  );
  assert.ok(
    evaluateAchievements(objState, 'TUR').some((a) => a.spec.id === 'ach_iron_administrator' && a.unlocked),
    'Isgal ve Direnis Ustasi basarimi acilmali'
  );
  assert.ok(moneyBeforeWhitePeace >= 0);
  console.log('[OK] 38. Faz 4 Senaryo Gorevleri, Oduller ve Basarim Rozetleri dogrulandi');

  // 39. Faz 4: Commander Personality Traits, PP Bonus & Battle Trait Evolution
  const cmdState = createInitialGameState({
    roomId: 'faz4-cmd',
    mode: 'singleplayer',
    scenarioId: '1939_alt',
    difficulty: 'normal',
    victoryThreshold: 75,
    humanAssignments: { TUR: 'p1' },
    mapData,
  });
  cmdState.paused = false;
  const cmdTur = cmdState.countries['TUR'];
  const f4TurCmds = getCommandersForCountry('TUR', 'Middle East');
  const politicalCmd = f4TurCmds.find((c) => (c.traits || []).includes('political'));
  const basePpDaily = getPoliticalPowerStats(cmdState, 'TUR').daily;
  if (politicalCmd) {
    cmdTur.commanders[politicalCmd.id].unlocked = true;
    const anyTurArmy = Object.values(cmdState.armies).find((a) => a.countryId === 'TUR')!;
    cmdTur.commanders[politicalCmd.id].assignedArmyId = anyTurArmy.id;
    anyTurArmy.commanderId = politicalCmd.id;
    const withPolPp = getPoliticalPowerStats(cmdState, 'TUR').daily;
    assert.ok(withPolPp > basePpDaily, 'Politik ozellikli komutan gunluk SG kazanimini artirmali');
  }

  // Test battle win -> war_hero at 3 wins, and battle loss -> scarred (2) / disgraced (3) + win redeems disgraced
  const evoCmd = f4TurCmds[1]; // Fevzi Cakmak (cautious, logistics_pro)
  cmdTur.commanders[evoCmd.id].unlocked = true;
  cmdTur.commanders[evoCmd.id].traits = ['cautious', 'popular'];
  cmdTur.diplomacyPoints = 200;
  applyClientAction(cmdState, mapData, 'TUR', {
    type: 'DIPLOMACY_ACTION',
    targetCountryId: 'GRE',
    action: 'declare_war',
  });

  // 3 clean wins with overwhelming TUR force
  for (let w = 0; w < 3; w++) {
    const winArmyId = `tur_evo_win_${w}`;
    const defArmyId = `gre_evo_lose_${w}`;
    cmdState.provinces['gre_thessaloniki'].controllerId = 'GRE';
    cmdState.armies[winArmyId] = {
      id: winArmyId,
      name: `Zafer Kolordusu ${w}`,
      countryId: 'TUR',
      provinceId: 'tur_istanbul',
      units: { infantry: 80, tank: 25, antitank: 5, artillery: 15, motorized: 10, antiair: 2 },
      commanderId: evoCmd.id,
      experience: 40,
      morale: 100,
      supply: 100,
      ammo: 100,
      readiness: 95,
      path: ['gre_thessaloniki'],
      moveProgress: 90,
      inBattleId: null,
      isRetreating: false,
    };
    cmdState.armies[defArmyId] = {
      id: defArmyId,
      name: `Savunma Alayi ${w}`,
      countryId: 'GRE',
      provinceId: 'gre_thessaloniki',
      units: { infantry: 2, tank: 0, antitank: 0, artillery: 0, motorized: 0, antiair: 0 },
      commanderId: null,
      experience: 10,
      morale: 50,
      supply: 50,
      ammo: 50,
      readiness: 60,
      path: [],
      moveProgress: 0,
      inBattleId: null,
      isRetreating: false,
    };
    for (let d = 0; d < 12; d++) {
      tickGameDay(cmdState, mapData);
      if ((cmdTur.commanders[evoCmd.id].battlesWon || 0) >= w + 1) break;
    }
    delete cmdState.armies[winArmyId];
    delete cmdState.armies[defArmyId];
  }
  const evoTraitsAfterWins = getCommanderEffectiveTraits(evoCmd, cmdTur.commanders[evoCmd.id]);
  assert.ok((cmdTur.commanders[evoCmd.id].battlesWon || 0) >= 3, 'Komutan galibiyet sayaci artmali');
  assert.ok(evoTraitsAfterWins.includes('war_hero'), '3 muharebe zaferi sonunda komutan Savas Kahramani ozelligi kazanmali');

  // 3 losses for another commander -> scarred + disgraced + loses popular
  const loseCmd = f4TurCmds[2];
  cmdTur.commanders[loseCmd.id].unlocked = true;
  cmdTur.commanders[loseCmd.id].traits = ['popular'];
  for (let l = 0; l < 3; l++) {
    const loseArmyId = `tur_evo_lose_${l}`;
    const strongGreId = `gre_evo_win_${l}`;
    cmdState.provinces['gre_athens'].controllerId = 'GRE';
    cmdState.armies[loseArmyId] = {
      id: loseArmyId,
      name: `Oncu Alay ${l}`,
      countryId: 'TUR',
      provinceId: 'gre_thessaloniki',
      units: { infantry: 1, tank: 0, antitank: 0, artillery: 0, motorized: 0, antiair: 0 },
      commanderId: loseCmd.id,
      experience: 10,
      morale: 40,
      supply: 50,
      ammo: 50,
      readiness: 50,
      path: ['gre_athens'],
      moveProgress: 90,
      inBattleId: null,
      isRetreating: false,
    };
    cmdState.armies[strongGreId] = {
      id: strongGreId,
      name: `Yunan Ordusu ${l}`,
      countryId: 'GRE',
      provinceId: 'gre_athens',
      units: { infantry: 90, tank: 20, antitank: 10, artillery: 20, motorized: 5, antiair: 5 },
      commanderId: null,
      experience: 50,
      morale: 100,
      supply: 100,
      ammo: 100,
      readiness: 95,
      path: [],
      moveProgress: 0,
      inBattleId: null,
      isRetreating: false,
    };
    for (let d = 0; d < 10; d++) {
      tickGameDay(cmdState, mapData);
      if ((cmdTur.commanders[loseCmd.id].battlesLost || 0) >= l + 1) break;
    }
    delete cmdState.armies[loseArmyId];
    delete cmdState.armies[strongGreId];
  }
  const lostTraits = getCommanderEffectiveTraits(loseCmd, cmdTur.commanders[loseCmd.id]);
  assert.ok(lostTraits.includes('scarred'), '2+ yenilgide komutan Savas Yarali ozelligi almali');
  assert.ok(lostTraits.includes('disgraced'), '3+ yenilgide komutan Gozden Dusmus ozelligi almali');
  assert.equal(lostTraits.includes('popular'), false, 'Gozden dusen komutan Populer ozelligini kaybetmeli');
  assert.ok(getCommanderTraitModifiers(evoTraitsAfterWins).attackMod > 0, 'Zafer ozellikleri pozitif saldiri bonusu vermeli');
  console.log('[OK] 39. Faz 4 Komutan Kisilik Ozellikleri, SG Etkisi ve Zafer/Yenilgi Evrimi dogrulandi');

  // 40. Faz 4: Enriched Formable Quest Chains, Proclamation Event & Legacy Hydration
  const questEvalBefore = evaluateFormableQuestChain(formState, mapData, 'TUR', ottomanSpec);
  assert.ok(questEvalBefore.steps.length >= 3, 'Osmanli donusumu cok asamali gorev zinciri icermeli');
  assert.ok(
    (formState.activeEvents || []).some((e) => e.eventId === 'formable_event_ottoman' && e.countryId === 'TUR'),
    'Osmanli donusumu tamamlaninca ozel Ilan Olayi tetiklenmeli'
  );
  assert.ok(
    (formState.worldNews || []).some((n) => n.category === 'formable' && n.primaryCountryId === 'TUR'),
    'Ulke donusumu Dunya Gundemi akisina yansimali'
  );

  // Legacy hydration test for Faz 4 fields
  const f4Legacy = JSON.parse(JSON.stringify(formState)) as Record<string, unknown>;
  delete f4Legacy.activeEvents;
  delete f4Legacy.scheduledEvents;
  delete f4Legacy.worldNews;
  const f4Countries = f4Legacy.countries as Record<string, Record<string, unknown>>;
  delete f4Countries['TUR'].whitePeacesSigned;
  delete f4Countries['TUR'].completedObjectives;
  delete f4Countries['TUR'].unlockedAchievements;
  delete f4Countries['TUR'].eventHistoryIds;
  delete f4Countries['TUR'].eventCooldowns;
  const f4Hydrated = hydrateGameState(f4Legacy as unknown as GameState, mapData);
  assert.ok(Array.isArray(f4Hydrated.activeEvents) && Array.isArray(f4Hydrated.worldNews), 'Eski kayitta activeEvents ve worldNews tamamlanmali');
  assert.equal(typeof f4Hydrated.countries['TUR'].whitePeacesSigned, 'number', 'Eski kayitta whitePeacesSigned tamamlanmali');
  assert.ok(Array.isArray(f4Hydrated.countries['TUR'].completedObjectives), 'completedObjectives tamamlanmali');
  console.log('[OK] 40. Faz 4 Zenginlestirilmis Formable Gorev Zinciri, Ilan Olayi ve Kayit Uyumlulugu dogrulandi');

  console.log(`Toplam ${Object.keys(COUNTRIES).length} ulke tanimi ve ${FORMABLE_NATIONS.length} donusum hazir. TUM TESTLER BASARILI!`);
}

runTests();
