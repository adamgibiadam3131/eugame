import type {
  AirWing,
  AirZoneStatus,
  Army,
  BattleTacticalChoice,
  BuildingType,
  ClientAction,
  ConscriptionLaw,
  CountryPolicies,
  CountryState,
  DifficultyLevel,
  DynamicEventSpec,
  EconomicCrisisId,
  EconomicHistoryPoint,
  EventChoiceSpec,
  Fleet,
  FrontlineOrder,
  GameState,
  IdeologyType,
  LandUnitType,
  MapDataStatic,
  NavalUnitType,
  OccupationPolicy,
  PeaceTreatyTerms,
  PolicyLevel,
  ProductionItemType,
  ProvinceState,
  ResourceType,
  ScenarioId,
  SeaZoneStatus,
  ShipInstance,
  TradeRouteSummary,
  VictorySummary,
  WorldNewsItem,
} from '../../src/shared/types.ts';
import { COUNTRIES } from '../../src/shared/data/countries.ts';
import { SCENARIOS } from '../../src/shared/data/scenarios.ts';
import { FORMABLE_NATIONS } from '../../src/shared/data/formables.ts';
import { getCommandersForCountry, HISTORICAL_COMMANDERS } from '../../src/shared/data/commanders.ts';
import { DYNAMIC_EVENTS } from '../../src/shared/data/events.ts';
import { TECH_TREE } from '../../src/shared/data/techTree.ts';
import { FOCUS_TREE, IDEOLOGY_DETAILS } from '../../src/shared/data/focusTree.ts';
import {
  AIR_UNITS,
  BUILDINGS,
  LAND_UNITS,
  NAVAL_UNITS,
  PRODUCTION_ITEMS,
  TERRAIN_MODIFIERS,
} from '../../src/shared/data/units.ts';
import {
  autoMergeStationaryArmies,
  calculatePeaceEvaluation,
  calculateWarScoreBreakdown,
  canEnterProvince,
  computeFrontlinesForState,
  computeSupplyNetwork,
  CONSCRIPTION_LAW_CONFIG,
  createInitialResourceMarket,
  DEFENSE_BUDGET_CONFIG,
  EDUCATION_INVEST_CONFIG,
  evaluateAchievements,
  evaluateDiplomaticProposal,
  evaluateFormable,
  evaluatePoliticalDecision,
  evaluateScenarioObjectives,
  findProvincePath,
  getArmyTotal,
  getCommanderEffectiveTraits,
  getCommanderTraitModifiers,
  getCountryDisplay,
  getCountryModifiers,
  getDiplomacyActionCost,
  getDiplomaticCapacityStats,
  getEffectiveBuildingLevel,
  getMarketTradeQuote,
  getPoliticalPowerStats,
  getProvinceRepairCost,
  getRelation,
  getWarAllies,
  INFRA_INVEST_CONFIG,
  isArmyInSupplyNetwork,
  isCountryEmbargoedBy,
  POLITICAL_DECISIONS,
  relationKey,
} from '../../src/shared/utils/gameHelpers.ts';
import {
  captureProvince,
  retreatArmyFromBattle,
  startOrJoinBattle,
  tickBattles,
  tickOccupations,
} from './CombatEngine.ts';
import { tickAI } from './AIEngine.ts';

function pushWorldNews(state: GameState, item: Omit<WorldNewsItem, 'id' | 'day'>) {
  if (!state.worldNews) state.worldNews = [];
  state.worldNews.unshift({
    id: `news_${state.day}_${Math.random().toString(36).slice(2, 7)}`,
    day: state.day,
    ...item,
  });
  if (state.worldNews.length > 60) state.worldNews.length = 60;
}

function spawnEventForCountry(
  state: GameState,
  countryId: string,
  spec: DynamicEventSpec,
  opts?: { relatedCountryId?: string; relatedCommanderId?: string; customFormableId?: string }
) {
  const country = state.countries[countryId];
  if (!country || country.eliminated) return;
  if (!state.activeEvents) state.activeEvents = [];
  if (state.activeEvents.some((e) => e.countryId === countryId && e.eventId === spec.id)) return;

  state.activeEvents.push({
    instanceId: `ev_${spec.id}_${countryId}_${state.day}_${Math.random().toString(36).slice(2, 6)}`,
    eventId: spec.id,
    countryId,
    title: spec.title,
    subtitle: spec.subtitle,
    description: spec.description,
    category: spec.category,
    createdDay: state.day,
    relatedCountryId: opts?.relatedCountryId,
    relatedCommanderId: opts?.relatedCommanderId,
    customFormableId: opts?.customFormableId,
    choices: spec.choices,
  });
}

function applyEventOutcome(
  state: GameState,
  mapData: MapDataStatic,
  countryId: string,
  ev: { eventId: string; title: string; relatedCountryId?: string; customFormableId?: string },
  choice: EventChoiceSpec
) {
  const country = state.countries[countryId];
  if (!country || country.eliminated) return;
  const o = choice.outcomes;

  if (o.moneyDelta) country.money = Math.max(0, Math.round(country.money + o.moneyDelta));
  if (o.dpDelta) {
    country.diplomacyPoints = Math.max(
      0,
      Math.min(country.maxDiplomacyPoints || 250, +(country.diplomacyPoints + o.dpDelta).toFixed(1))
    );
  }
  if (o.ppDelta && country.politics) {
    country.politics.politicalPower = Math.max(
      0,
      Math.min(country.politics.maxPoliticalPower || 150, +((country.politics.politicalPower ?? 35) + o.ppDelta).toFixed(1))
    );
  }
  if (o.stabilityDelta && country.politics) {
    country.politics.stability = Math.max(5, Math.min(100, +(country.politics.stability + o.stabilityDelta).toFixed(1)));
  }
  if (o.supportDelta && country.politics) {
    country.politics.rulingSupport = Math.max(10, Math.min(100, +(country.politics.rulingSupport + o.supportDelta).toFixed(1)));
  }
  if (o.happinessDelta && country.society) {
    country.society.happiness = Math.max(5, Math.min(100, +(country.society.happiness + o.happinessDelta).toFixed(1)));
  }
  if (o.warWearinessDelta && country.society) {
    country.society.warWeariness = Math.max(0, Math.min(100, +(country.society.warWeariness + o.warWearinessDelta).toFixed(1)));
  }
  if (o.manpowerDelta) {
    country.manpower = Math.max(0, Math.min(country.maxManpower, Math.round(country.manpower + o.manpowerDelta)));
  }
  if (o.inflationDelta && country.macro) {
    country.macro.inflation = Math.max(0.5, Math.min(45, +(country.macro.inflation + o.inflationDelta).toFixed(2)));
  }
  if (o.debtDelta && country.macro) {
    country.macro.debt = Math.max(0, Math.round(country.macro.debt + o.debtDelta));
  }
  if (o.ideologyShift) {
    country.ideology = o.ideologyShift;
  }

  if (o.armyMoraleDelta || o.armyReadinessDelta) {
    for (const army of Object.values(state.armies)) {
      if (army.countryId !== countryId) continue;
      if (o.armyMoraleDelta) army.morale = Math.max(15, Math.min(100, +(army.morale + o.armyMoraleDelta).toFixed(1)));
      if (o.armyReadinessDelta) army.readiness = Math.max(20, Math.min(100, Math.round((army.readiness ?? 85) + o.armyReadinessDelta)));
    }
  }

  if (o.breakAlliances) {
    for (const rel of Object.values(state.relations)) {
      if (rel.countryA !== countryId && rel.countryB !== countryId) continue;
      const otherId = rel.countryA === countryId ? rel.countryB : rel.countryA;
      if (country.vassalOfId === otherId || state.countries[otherId]?.vassalOfId === countryId) continue;
      if (rel.allied || rel.defensivePact) {
        rel.allied = false;
        rel.defensivePact = false;
        rel.opinion = Math.max(-100, rel.opinion - 30);
      }
    }
  }

  if (o.spawnResistanceOccupied) {
    for (const prov of Object.values(state.provinces)) {
      if (prov.controllerId === countryId && prov.ownerId !== countryId) {
        prov.resistance = Math.max(0, Math.min(100, +((prov.resistance || 0) + o.spawnResistanceOccupied).toFixed(1)));
      }
    }
  }

  if (o.buffTag) {
    if (!country.formableBuffs) country.formableBuffs = [];
    if (!country.formableBuffs.includes(o.buffTag)) country.formableBuffs.push(o.buffTag);
  }

  if (o.followUpEventId) {
    if (!state.scheduledEvents) state.scheduledEvents = [];
    state.scheduledEvents.push({
      id: `sch_${o.followUpEventId}_${countryId}_${state.day}_${Math.random().toString(36).slice(2, 5)}`,
      eventId: o.followUpEventId,
      countryId,
      triggerDay: state.day + Math.max(1, o.followUpDelayDays || 10),
      relatedCountryId: ev.relatedCountryId,
    });
  }

  if (!country.eventHistoryIds) country.eventHistoryIds = [];
  if (!country.eventHistoryIds.includes(ev.eventId)) {
    country.eventHistoryIds.push(ev.eventId);
  }
  if (!country.eventCooldowns) country.eventCooldowns = {};
  const spec = DYNAMIC_EVENTS.find((d) => d.id === ev.eventId);
  country.eventCooldowns[ev.eventId] = spec?.cooldownDays || 60;
  country.eventCooldowns['_any'] = 10;

  const cName = getCountryDisplay(state, countryId).name;
  pushWorldNews(state, {
    category: ev.eventId.startsWith('formable_event_')
      ? 'formable'
      : spec?.category === 'economic_shock'
        ? 'economy'
        : spec?.category === 'coup' || spec?.category === 'assassination' || spec?.category === 'crisis' || spec?.category === 'alliance_fracture'
          ? 'crisis'
          : 'event',
    headline: `${cName}: ${ev.title}`,
    detail: `Karar: "${choice.label}" — ${choice.effectsLabel.slice(0, 3).join(', ')}`,
    primaryCountryId: countryId,
  });

  recalculateAllCountryEconomies(state, mapData);
}

function defaultProductionAlloc(): Record<ProductionItemType, number> {
  return {
    infantry_gear: 2,
    tank_parts: 1,
    antitank_weapons: 1,
    artillery_guns: 1,
    consumer_goods: 3,
    fighters: 0,
    bombers: 0,
    warships: 0,
    submarines: 0,
  };
}

function defaultStockpiles(): Record<ProductionItemType, number> {
  return {
    infantry_gear: 45,
    tank_parts: 20,
    antitank_weapons: 25,
    artillery_guns: 25,
    consumer_goods: 120,
    fighters: 0,
    bombers: 0,
    warships: 0,
    submarines: 0,
  };
}

function defaultDailyProd(): Record<ProductionItemType, number> {
  return {
    infantry_gear: 0,
    tank_parts: 0,
    antitank_weapons: 0,
    artillery_guns: 0,
    consumer_goods: 0,
    fighters: 0,
    bombers: 0,
    warships: 0,
    submarines: 0,
  };
}

function defaultPolicies(isMajor: boolean, ideology: CountryState['ideology']): CountryPolicies {
  return {
    taxRate: 'medium',
    defenseBudget: isMajor ? 'high' : 'medium',
    educationInvestment: isMajor ? 'high' : 'medium',
    infraInvestment: 'medium',
    conscriptionLaw: ideology === 'fascism' || isMajor ? 'limited' : 'volunteer',
  };
}

function createSnapshot(country: CountryState, day: number): EconomicHistoryPoint {
  return {
    day,
    treasury: Math.round(country.money),
    netIncome: Math.round(country.economy.netIncome),
    debt: Math.round(country.macro.debt),
    inflation: +country.macro.inflation.toFixed(1),
    unemployment: +country.macro.unemployment.toFixed(1),
    gdp: Math.round(country.macro.gdp),
    stability: Math.round(country.politics.stability),
    happiness: Math.round(country.society.happiness),
  };
}

export function hydrateGameState(state: GameState, mapData: MapDataStatic): GameState {
  if (!state.mapId) {
    state.mapId = mapData.mapId || 'europe';
  }

  for (const prov of Object.values(state.provinces)) {
    if (!prov.ownerId) prov.ownerId = prov.controllerId;
    if (prov.resistance === undefined) prov.resistance = prov.controllerId !== prov.ownerId ? 15 : 0;
    if (!prov.occupationPolicy) prov.occupationPolicy = 'standard';
    if (!prov.damagedBuildings) prov.damagedBuildings = {};
    if (prov.inSupply === undefined) prov.inSupply = true;
    if (prov.supplyCut === undefined) prov.supplyCut = false;
  }

  for (const country of Object.values(state.countries)) {
    const cStatic = COUNTRIES[country.id];
    const isMajor = Boolean(cStatic?.isMajor);
    const ownedProvs = Object.values(state.provinces).filter((p) => p.controllerId === country.id);
    const totalPop = ownedProvs.reduce((s, p) => s + p.population, 0) || 1_000_000;
    const factories = Math.max(1, ownedProvs.reduce((s, p) => s + getEffectiveBuildingLevel(p, 'factory'), 0));

    if (!country.policies) country.policies = defaultPolicies(isMajor, country.ideology);
    if (!country.resources) {
      country.resources = {
        iron: 120 + factories * 15,
        oil: 90 + factories * 10,
        food: 160 + factories * 12,
        ironNet: 0,
        oilNet: 0,
        foodNet: 0,
      };
    }
    if (!country.macro) {
      country.macro = {
        debt: 0,
        inflation: 2.8,
        unemployment: 6.4,
        gdp: Math.round((totalPop / 1000) * 0.65 + factories * 420),
        bankrupt: false,
      };
    }
    if (!country.activeCrises) country.activeCrises = [];
    if (!country.society) {
      const popK = Math.max(200, Math.round(totalPop / 1000));
      country.society = {
        population: popK,
        growthRate: 1.1,
        workforce: Math.round(popK * 0.46),
        happiness: 72,
        education: isMajor ? 68 : 48,
        livingStandard: isMajor ? 66 : 50,
        warWeariness: 0,
      };
    }
    if (!country.politics) {
      country.politics = {
        stability: 74,
        rulingSupport: country.ideology === 'democracy' ? 62 : 76,
        politicalPower: 35,
        maxPoliticalPower: 150,
        dailyPoliticalPower: 1.1,
        decisionCooldowns: {},
        decisionUses: {},
        pendingEvents: [],
      };
    } else {
      if (country.politics.politicalPower === undefined) country.politics.politicalPower = 35;
      country.politics.maxPoliticalPower = 150;
      if (country.politics.dailyPoliticalPower === undefined) country.politics.dailyPoliticalPower = 1.1;
      if (!country.politics.decisionCooldowns) country.politics.decisionCooldowns = {};
      if (!country.politics.decisionUses) country.politics.decisionUses = {};
      if (!country.politics.pendingEvents) country.politics.pendingEvents = [];
    }
    if (!country.diplomacyCooldowns) country.diplomacyCooldowns = {};
    if (country.maxDiplomacyPoints === undefined) country.maxDiplomacyPoints = 250;
    if (country.diplomaticCapacityUsed === undefined) country.diplomaticCapacityUsed = 0;
    if (country.diplomaticCapacityMax === undefined) country.diplomaticCapacityMax = 6;
    if (!country.economicHistory) country.economicHistory = [];
    if (!country.coreProvinceIds) {
      country.coreProvinceIds = ownedProvs.map((p) => p.id);
    }
    if (country.capitalFallen === undefined) country.capitalFallen = false;
    if (country.exileGovernment === undefined) country.exileGovernment = false;
    if (country.capitalRelocation === undefined) country.capitalRelocation = null;
    if (country.demilitarizedUntilDay === undefined) country.demilitarizedUntilDay = 0;
    if (country.whitePeacesSigned === undefined) country.whitePeacesSigned = 0;
    if (!country.completedObjectives) country.completedObjectives = [];
    if (!country.unlockedAchievements) country.unlockedAchievements = [];
    if (!country.eventHistoryIds) country.eventHistoryIds = [];
    if (!country.eventCooldowns) country.eventCooldowns = {};
    if (!country.formableBuffs) country.formableBuffs = [];

    const cmdPool = getCommandersForCountry(country.id, cStatic?.region);
    for (const cmdState of Object.values(country.commanders || {})) {
      if (cmdState.battlesWon === undefined) cmdState.battlesWon = 0;
      if (cmdState.battlesLost === undefined) cmdState.battlesLost = 0;
      if (!cmdState.traits || cmdState.traits.length === 0) {
        const st = cmdPool.find((c) => c.id === cmdState.id);
        if (st?.traits) cmdState.traits = [...st.traits];
      }
    }

    if (country.economy) {
      country.economy.tradeIncome = country.economy.tradeIncome ?? 0;
      country.economy.interestExpense = country.economy.interestExpense ?? 0;
      country.economy.educationExpense = country.economy.educationExpense ?? 0;
      country.economy.infraExpense = country.economy.infraExpense ?? 0;
      country.economy.occupationExpense = country.economy.occupationExpense ?? 0;
      country.economy.embargoPenalty = country.economy.embargoPenalty ?? 0;
      country.economy.activeTradeRoutes = country.economy.activeTradeRoutes ?? [];
      country.economy.civilianFactories = country.economy.civilianFactories ?? Math.max(0, Math.round(factories * 0.4));
      country.economy.militaryFactories = country.economy.militaryFactories ?? Math.max(0, factories - country.economy.civilianFactories);
    }
  }

  for (const army of Object.values(state.armies)) {
    if (army.readiness === undefined) army.readiness = 85;
    if (army.ammo === undefined) army.ammo = 100;
    if (army.encircled === undefined) army.encircled = false;
    if (army.entrenchment === undefined) army.entrenchment = 0;
  }

  if (!state.seaStates) state.seaStates = {};
  if (!state.airStates) state.airStates = {};
  if (!state.resourceMarket) state.resourceMarket = createInitialResourceMarket();
  if (!state.frontlines) state.frontlines = computeFrontlinesForState(state, mapData);
  if (!state.activeEvents) state.activeEvents = [];
  if (!state.scheduledEvents) state.scheduledEvents = [];
  if (!state.worldNews) state.worldNews = [];

  computeSupplyNetwork(state, mapData);
  recalculateAllCountryEconomies(state, mapData);
  return state;
}

export function createInitialGameState(params: {
  roomId: string;
  mode: 'singleplayer' | 'multiplayer';
  scenarioId: ScenarioId;
  difficulty: DifficultyLevel;
  victoryThreshold: 75 | 80;
  humanAssignments: Record<string, string>; // countryId -> playerId
  mapData: MapDataStatic;
}): GameState {
  const scenario = SCENARIOS[params.scenarioId] || SCENARIOS['1939_alt'];
  const provinces: Record<string, ProvinceState> = {};

  for (const mp of params.mapData.provinces) {
    const ownerId = scenario.provinceOwnerOverrides[mp.id] || mp.countryId;
    const ownerCapId = scenario.countryOverrides?.[ownerId]?.capitalProvinceId || COUNTRIES[ownerId]?.capitalProvinceId;
    const isCap = (mp.id === ownerCapId) || (mp.isCapital && ownerId === mp.countryId);
    provinces[mp.id] = {
      id: mp.id,
      ownerId,
      controllerId: ownerId,
      occupationTargetId: null,
      occupationProgress: 0,
      population: mp.basePop * 1000,
      buildings: {
        factory: mp.baseFactories,
        housing: isCap ? 2 : 1,
        road: isCap ? 2 : 1,
        railway: 0,
        military_base: isCap ? 1 : 0,
        airbase: isCap || mp.baseFactories >= 4 ? 1 : 0,
        port: mp.isPort ? 1 : 0,
        radar: 0,
        nuclear_facility: 0,
      },
      constructions: [],
      supplyLevel: isCap ? 95 : 80,
      defenseLevel: isCap ? 15 : 5,
      nuked: false,
      occupationPolicy: 'standard',
    };
  }

  const countries: Record<string, CountryState> = {};
  const armies: Record<string, Army> = {};
  const fleets: Record<string, Fleet> = {};
  const airWings: Record<string, AirWing> = {};

  for (const cStatic of Object.values(COUNTRIES)) {
    const cOverride = scenario.countryOverrides?.[cStatic.id];
    const cName = cOverride?.name || cStatic.name;
    const cCapitalId = cOverride?.capitalProvinceId || cStatic.capitalProvinceId;
    const ownedProvs = Object.values(provinces).filter((p) => p.controllerId === cStatic.id);
    const totalFactories = ownedProvs.reduce((s, p) => s + p.buildings.factory, 0);
    const totalPop = ownedProvs.reduce((s, p) => s + p.population, 0);
    const isEliminated = ownedProvs.length === 0;
    const ideology = cOverride?.ideology || scenario.ideologyOverrides[cStatic.id] || cStatic.ideology;

    const cmdList = getCommandersForCountry(cStatic.id, cStatic.region);
    const commanders: CountryState['commanders'] = {};
    for (const cm of cmdList) {
      commanders[cm.id] = {
        id: cm.id,
        unlocked: false,
        assignedArmyId: null,
        level: 1,
        xp: 0,
        traits: cm.traits ? [...cm.traits] : [],
        battlesWon: 0,
        battlesLost: 0,
      };
    }

    const startMoney = cStatic.isMajor ? 55000 : Math.max(18000, totalFactories * 7500);
    const startManpower = Math.max(15000, Math.round(totalPop * 0.008));
    const popK = Math.max(200, Math.round(totalPop / 1000));
    const factories = Math.max(1, totalFactories);

    countries[cStatic.id] = {
      id: cStatic.id,
      isHuman: Boolean(params.humanAssignments[cStatic.id]),
      playerId: params.humanAssignments[cStatic.id] || null,
      ideology,
      money: startMoney,
      manpower: startManpower,
      maxManpower: Math.max(40000, Math.round(totalPop * 0.025)),
      uranium: 0,
      nukes: 0,
      diplomacyPoints: cStatic.isMajor ? 45 : 30,
      maxDiplomacyPoints: 250,
      diplomaticCapacityUsed: 0,
      diplomaticCapacityMax: 6,
      diplomacyCooldowns: {},
      totalFactories: factories,
      productionAllocations: defaultProductionAlloc(),
      stockpiles: defaultStockpiles(),
      dailyProduction: defaultDailyProd(),
      researchedTechs: cStatic.isMajor ? ['inf_1'] : [],
      activeResearch: [],
      maxResearchSlots: cStatic.isMajor ? 2 : 1,
      completedFocuses: [],
      trainingQueue: [],
      shipQueue: [],
      recruitProvinceId:
        ownedProvs.find((p) => p.id === cCapitalId)?.id || ownedProvs[0]?.id || null,
      commanders,
      economy: {
        taxIncome: 0,
        consumerGoodsIncome: 0,
        tradeIncome: 0,
        armyUpkeep: 0,
        navyUpkeep: 0,
        airUpkeep: 0,
        interestExpense: 0,
        educationExpense: 0,
        infraExpense: 0,
        occupationExpense: 0,
        embargoPenalty: 0,
        activeTradeRoutes: [],
        otherUpkeep: 0,
        netIncome: 0,
        factoryEfficiency: 100,
        totalFactories: factories,
        civilianFactories: Math.max(0, Math.round(factories * 0.38)),
        militaryFactories: Math.max(0, factories - Math.round(factories * 0.38)),
      },
      policies: defaultPolicies(cStatic.isMajor, ideology),
      resources: {
        iron: 140 + factories * 16,
        oil: 100 + factories * 12,
        food: 180 + factories * 14,
        ironNet: 0,
        oilNet: 0,
        foodNet: 0,
      },
      macro: {
        debt: 0,
        inflation: 2.6,
        unemployment: cStatic.isMajor ? 5.2 : 7.4,
        gdp: Math.round(popK * 0.65 + factories * 420),
        bankrupt: false,
      },
      activeCrises: [],
      society: {
        population: popK,
        growthRate: 1.15,
        workforce: Math.round(popK * 0.46),
        happiness: 74,
        education: cStatic.isMajor ? 70 : 48,
        livingStandard: cStatic.isMajor ? 68 : 50,
        warWeariness: 0,
      },
      politics: {
        stability: 76,
        rulingSupport: ideology === 'democracy' ? 62 : 76,
        politicalPower: 35,
        maxPoliticalPower: 150,
        dailyPoliticalPower: 1.1,
        decisionCooldowns: {},
        decisionUses: {},
        pendingEvents: [],
      },
      economicHistory: [],
      provincesCaptured: 0,
      totalCasualtiesInflicted: 0,
      totalCasualtiesTaken: 0,
      vassalOfId: null,
      eliminated: isEliminated,
      whitePeacesSigned: 0,
      completedObjectives: [],
      unlockedAchievements: [],
      eventHistoryIds: [],
      eventCooldowns: {},
      formableBuffs: [],
    };

    if (!isEliminated) {
      const cap =
        ownedProvs.find((p) => p.id === cCapitalId) || ownedProvs[0];
      const baseInf = cStatic.isMajor ? 18 : Math.max(4, Math.min(12, totalFactories * 2));
      const baseTank = cStatic.isMajor ? 4 : 0;
      const baseArt = cStatic.isMajor ? 4 : Math.max(1, Math.floor(totalFactories / 2));
      const baseAt = cStatic.isMajor ? 4 : 1;

      if (cStatic.isMajor) {
        countries[cStatic.id].researchedTechs.push('tank_1');
      }

      const armyId = `army_${cStatic.id}_1`;
      armies[armyId] = {
        id: armyId,
        name: `${cName} 1. Ordu`,
        countryId: cStatic.id,
        provinceId: cap.id,
        units: {
          infantry: baseInf,
          tank: baseTank,
          antitank: baseAt,
          artillery: baseArt,
          motorized: 0,
          antiair: 0,
        },
        commanderId: null,
        experience: cStatic.isMajor ? 20 : 10,
        morale: 100,
        supply: 95,
        ammo: 100,
        encircled: false,
        entrenchment: 0,
        readiness: cStatic.isMajor ? 92 : 84,
        path: [],
        moveProgress: 0,
        inBattleId: null,
        isRetreating: false,
      };

      if (ownedProvs.length >= 4) {
        const secondProv = ownedProvs.find((p) => p.id !== cap.id)!;
        const armyId2 = `army_${cStatic.id}_2`;
        armies[armyId2] = {
          id: armyId2,
          name: `${cName} 2. Kolordu`,
          countryId: cStatic.id,
          provinceId: secondProv.id,
          units: {
            infantry: Math.max(4, Math.round(baseInf * 0.55)),
            tank: Math.round(baseTank * 0.5),
            antitank: Math.max(1, Math.round(baseAt * 0.5)),
            artillery: Math.max(1, Math.round(baseArt * 0.5)),
            motorized: 0,
            antiair: 0,
          },
          commanderId: null,
          experience: 12,
          morale: 100,
          supply: 92,
          ammo: 100,
          encircled: false,
          entrenchment: 0,
          readiness: 88,
          path: [],
          moveProgress: 0,
          inBattleId: null,
          isRetreating: false,
        };
      }

      const portProv = ownedProvs.find((p) => p.buildings.port > 0);
      if (portProv) {
        const ships: ShipInstance[] = [
          { id: `ship_${cStatic.id}_tr1`, type: 'transport', name: `${cStatic.id} Nakliye I`, hp: 50, maxHp: 50 },
        ];
        if (cStatic.isMajor) {
          ships.push(
            { id: `ship_${cStatic.id}_dd1`, type: 'destroyer', name: `${cStatic.id} Muhrip I`, hp: 120, maxHp: 120 },
            { id: `ship_${cStatic.id}_dd2`, type: 'destroyer', name: `${cStatic.id} Muhrip II`, hp: 120, maxHp: 120 }
          );
          if (['UK', 'FRA', 'ITA', 'GER', 'USA', 'JPN'].includes(cStatic.id)) {
            ships.push({
              id: `ship_${cStatic.id}_bb1`,
              type: 'battleship',
              name: `${cStatic.id} Zırhlısı`,
              hp: 380,
              maxHp: 380,
            });
          }
        }
        fleets[`fleet_${cStatic.id}_1`] = {
          id: `fleet_${cStatic.id}_1`,
          name: `${cName} Donanması`,
          countryId: cStatic.id,
          locationId: portProv.id,
          isAtSea: false,
          ships,
          mission: 'docked',
          targetSeaZoneId: null,
        };
      }

      const airProv = ownedProvs.find((p) => p.buildings.airbase > 0);
      if (cStatic.isMajor && airProv) {
        countries[cStatic.id].researchedTechs.push('air_fighter_1');
        airWings[`wing_${cStatic.id}_1`] = {
          id: `wing_${cStatic.id}_1`,
          countryId: cStatic.id,
          provinceId: airProv.id,
          type: 'fighter',
          count: 15,
          mission: 'air_superiority',
          targetProvinceId: airProv.id,
        };
      }
    }
  }

  const relations: GameState['relations'] = {};
  const alliancePairs: [string, string][] = [...scenario.initialAlliances];
  if (params.mapData.mapId === 'world' && params.scenarioId === '1939_hist') {
    alliancePairs.push(['UK', 'CAN'], ['UK', 'AST'], ['UK', 'NZL'], ['USA', 'PHL']);
  }

  for (const [a, b] of alliancePairs) {
    if (countries[a]?.eliminated || countries[b]?.eliminated) continue;
    const key = relationKey(a, b);
    relations[key] = {
      countryA: a < b ? a : b,
      countryB: a < b ? b : a,
      opinion: 80,
      atWar: false,
      allied: true,
      nonAggression: true,
      tradeAgreement: true,
    };
  }
  for (const [a, b] of scenario.initialWars) {
    if (countries[a]?.eliminated || countries[b]?.eliminated) continue;
    const key = relationKey(a, b);
    relations[key] = {
      countryA: a < b ? a : b,
      countryB: a < b ? b : a,
      opinion: -100,
      atWar: true,
      allied: false,
      nonAggression: false,
      warStartDay: 0,
    };
  }

  const state: GameState = {
    roomId: params.roomId,
    mapId: params.mapData.mapId || 'europe',
    mode: params.mode,
    scenarioId: params.scenarioId,
    difficulty: params.difficulty,
    victoryThreshold: params.victoryThreshold,
    day: 0,
    paused: false,
    speed: 1,
    countries,
    provinces,
    armies,
    airWings,
    fleets,
    relations,
    peaceOffers: [],
    battles: {},
    battleHistory: [],
    frontlines: {},
    seaStates: {},
    airStates: {},
    resourceMarket: createInitialResourceMarket(),
    activeEvents: [],
    scheduledEvents: [],
    worldNews: [
      {
        id: `news_start_${params.scenarioId}`,
        day: 0,
        category: 'diplomacy',
        headline: `${scenario.startDate} — Küresel Gündem Açıldı`,
        detail: scenario.subtitle || 'Avrupa ve dünyada büyük güçler yeni döneme hazırlanıyor.',
      },
    ],
    notifications: [
      {
        id: 'notif_start',
        day: 0,
        type: 'info',
        title: `${scenario.startDate} — Seferberlik Başladı`,
        message: 'Fabrikalarınızı kurun, üretimi düzenleyin ve ordularınızı komuta edin.',
      },
    ],
    victory: null,
  };

  computeSupplyNetwork(state, params.mapData);
  state.frontlines = computeFrontlinesForState(state, params.mapData);
  recalculateAllCountryEconomies(state, params.mapData);

  for (const country of Object.values(state.countries)) {
    if (!country.eliminated) {
      country.economicHistory.push(createSnapshot(country, 0));
    }
  }

  return state;
}

const OIL_RICH_COUNTRIES = new Set(['RUS', 'USA', 'VEN', 'IRN', 'IRQ', 'SAU', 'ROM', 'IDN', 'MEX']);
const IRON_RICH_COUNTRIES = new Set(['GER', 'SWE', 'UK', 'FRA', 'USA', 'RUS', 'CHN', 'BRA', 'AST']);

function recalculateAllCountryEconomies(state: GameState, mapData?: MapDataStatic) {
  const ownedCounts: Record<string, number> = {};
  const provPopSum: Record<string, number> = {};
  const factoryCounts: Record<string, number> = {};
  const housingCounts: Record<string, number> = {};
  const portCounts: Record<string, number> = {};
  const occupationExpensesByCountry: Record<string, number> = {};
  const terrainResProd: Record<string, { iron: number; oil: number; food: number }> = {};

  const blockadedPortSet = new Set<string>();
  const exposedRaidsByCountry: Record<string, number> = {};
  for (const seaStatus of Object.values(state.seaStates || {})) {
    for (const bp of seaStatus.blockadedPorts || []) blockadedPortSet.add(bp);
    const raiders = seaStatus.raidingCountries || [];
    const escorts = new Set([...(seaStatus.escortingCountries || []), ...(seaStatus.patrollingCountries || [])]);
    for (const c of Object.values(state.countries)) {
      if (c.eliminated) continue;
      const enemyRaiding = raiders.some((rId) => getRelation(state.relations, c.id, rId).atWar);
      const hasAlliedEscort =
        escorts.has(c.id) ||
        [...escorts].some((eId) => getRelation(state.relations, c.id, eId).allied);
      if (enemyRaiding && !hasAlliedEscort) {
        exposedRaidsByCountry[c.id] = (exposedRaidsByCountry[c.id] || 0) + 1;
      }
    }
  }

  const staticProvMap = mapData ? new Map(mapData.provinces.map((p) => [p.id, p])) : null;

  for (const prov of Object.values(state.provinces)) {
    const cid = prov.controllerId;
    const isOccupied = prov.controllerId !== prov.ownerId;
    const occPolicy = prov.occupationPolicy || 'standard';
    const policyYieldMult = isOccupied ? (occPolicy === 'exploit' ? 1.2 : occPolicy === 'lenient' ? 0.8 : 1.0) : 1;
    const policyTerrainResMult = isOccupied ? (occPolicy === 'exploit' ? 1.65 : occPolicy === 'lenient' ? 0.8 : 1.0) : 1;
    const occYield = isOccupied ? 0.65 * policyYieldMult * Math.max(0.15, 1 - (prov.resistance || 0) * 0.0085) : 1;
    const resYield = isOccupied ? 0.65 * policyTerrainResMult * Math.max(0.15, 1 - (prov.resistance || 0) * 0.0065) : 1;

    const effFactory = getEffectiveBuildingLevel(prov, 'factory');
    const effHousing = getEffectiveBuildingLevel(prov, 'housing');
    const effPort = getEffectiveBuildingLevel(prov, 'port');

    ownedCounts[cid] = (ownedCounts[cid] || 0) + 1;
    provPopSum[cid] = (provPopSum[cid] || 0) + Math.round(prov.population * occYield);
    factoryCounts[cid] = (factoryCounts[cid] || 0) + +(effFactory * occYield).toFixed(2);
    housingCounts[cid] = (housingCounts[cid] || 0) + +(effHousing * occYield).toFixed(2);
    if (effPort > 0 && !blockadedPortSet.has(prov.id)) {
      portCounts[cid] = (portCounts[cid] || 0) + 1;
    }

    if (isOccupied) {
      const policyCostExtra = occPolicy === 'exploit' ? 65 : occPolicy === 'lenient' ? 40 : 0;
      const provOccExpense = Math.round(110 + effFactory * 45 + (prov.resistance || 0) * 4.5 + policyCostExtra);
      occupationExpensesByCountry[cid] = (occupationExpensesByCountry[cid] || 0) + provOccExpense;
    }

    if (!terrainResProd[cid]) terrainResProd[cid] = { iron: 0, oil: 0, food: 0 };
    const terrain = staticProvMap?.get(prov.id)?.terrain || 'plains';
    if (terrain === 'plains') {
      terrainResProd[cid].food += 3.5 * resYield;
      terrainResProd[cid].iron += 0.6 * resYield;
    } else if (terrain === 'forest') {
      terrainResProd[cid].food += 2.2 * resYield;
      terrainResProd[cid].iron += 1.1 * resYield;
    } else if (terrain === 'hills') {
      terrainResProd[cid].food += 1.6 * resYield;
      terrainResProd[cid].iron += 2.5 * resYield;
      terrainResProd[cid].oil += 0.5 * resYield;
    } else if (terrain === 'mountain') {
      terrainResProd[cid].food += 0.8 * resYield;
      terrainResProd[cid].iron += 3.2 * resYield;
    } else if (terrain === 'desert') {
      terrainResProd[cid].food += 0.4 * resYield;
      terrainResProd[cid].oil += 3.2 * resYield;
    } else {
      terrainResProd[cid].food += 1.1 * resYield;
      terrainResProd[cid].iron += 1.5 * resYield;
      terrainResProd[cid].oil += 0.5 * resYield;
    }
  }

  const armyUpkeepMap: Record<string, number> = {};
  const armyStrMap: Record<string, number> = {};
  const armorUnitsMap: Record<string, { tanks: number; motor: number }> = {};

  for (const army of Object.values(state.armies)) {
    let cost = 0;
    let str = 0;
    for (const [ut, cnt] of Object.entries(army.units)) {
      const c = cnt as number;
      str += c;
      cost += c * LAND_UNITS[ut as LandUnitType].dailyUpkeep;
    }
    armyUpkeepMap[army.countryId] = (armyUpkeepMap[army.countryId] || 0) + cost;
    armyStrMap[army.countryId] = (armyStrMap[army.countryId] || 0) + str;
    if (!armorUnitsMap[army.countryId]) armorUnitsMap[army.countryId] = { tanks: 0, motor: 0 };
    armorUnitsMap[army.countryId].tanks += army.units.tank;
    armorUnitsMap[army.countryId].motor += army.units.motorized;
  }

  const navyUpkeepMap: Record<string, number> = {};
  const shipCountMap: Record<string, number> = {};
  for (const fleet of Object.values(state.fleets)) {
    let cost = 0;
    for (const ship of fleet.ships) {
      cost += NAVAL_UNITS[ship.type].dailyUpkeep;
    }
    navyUpkeepMap[fleet.countryId] = (navyUpkeepMap[fleet.countryId] || 0) + cost;
    shipCountMap[fleet.countryId] = (shipCountMap[fleet.countryId] || 0) + fleet.ships.length;
  }

  const airUpkeepMap: Record<string, number> = {};
  const airCountMap: Record<string, number> = {};
  for (const wing of Object.values(state.airWings)) {
    const cost = wing.count * AIR_UNITS[wing.type].dailyUpkeep * 0.2;
    airUpkeepMap[wing.countryId] = (airUpkeepMap[wing.countryId] || 0) + cost;
    airCountMap[wing.countryId] = (airCountMap[wing.countryId] || 0) + wing.count;
  }

  for (const country of Object.values(state.countries)) {
    if (country.eliminated) continue;
    const mods = getCountryModifiers(country);
    const factories = Math.max(1, factoryCounts[country.id] || 0);
    const ownedProvs = Math.max(1, ownedCounts[country.id] || 1);
    const popRaw = provPopSum[country.id] || 500_000;
    const popK = country.society?.population || Math.round(popRaw / 1000);

    country.totalFactories = factories;
    country.maxManpower = Math.round(
      (popRaw * 0.025 + (housingCounts[country.id] || 0) * 8000) * mods.manpowerFactor
    );

    const totalWeight = Object.values(country.productionAllocations).reduce(
      (a, b) => a + Math.max(0, b),
      0
    );
    const consumerShare =
      totalWeight > 0
        ? (country.productionAllocations.consumer_goods / totalWeight) * factories
        : factories * 0.35;
    const civilianFactories = Math.max(0, Math.round(consumerShare));
    const militaryFactories = Math.max(0, factories - civilianFactories);

    const baseTax = (popRaw / 1000) * 0.28 + factories * 180;
    const taxIncome = Math.round(baseTax * mods.taxIncome);
    const consumerGoodsIncome = Math.round(consumerShare * 115 * mods.factoryEfficiency);

    // Trade income from active trade agreements + maritime ports + embargo penalties
    const tradeDisruptionMult = country.activeCrises?.includes('trade_disruption') ? 0.55 : 1;
    const isMaritimeExposed = (exposedRaidsByCountry[country.id] || 0) > 0;
    const raidPenaltyMult = Math.max(0.45, 1 - (exposedRaidsByCountry[country.id] || 0) * 0.22);

    let tradePartnerBonus = 0;
    let tradePartners = 0;
    let embargoPenalty = 0;
    const activeTradeRoutes: TradeRouteSummary[] = [];

    for (const rel of Object.values(state.relations)) {
      if (rel.countryA !== country.id && rel.countryB !== country.id) continue;
      const otherId = rel.countryA === country.id ? rel.countryB : rel.countryA;
      const other = state.countries[otherId];
      if (!other || other.eliminated || rel.atWar) continue;

      const isEmbargoed = Boolean(rel.embargoedByA || rel.embargoedByB);
      const basePartnerGain = 55 + Math.min(other.totalFactories, factories) * 11;

      if (rel.tradeAgreement) {
        if (isEmbargoed) {
          embargoPenalty += Math.round(basePartnerGain * 0.85);
          activeTradeRoutes.push({
            partnerId: otherId,
            partnerName: getCountryDisplay(state, otherId).name,
            dailyIncome: 0,
            maritimeExposed: isMaritimeExposed,
            embargoed: true,
          });
        } else {
          tradePartners += 1;
          tradePartnerBonus += basePartnerGain;
          activeTradeRoutes.push({
            partnerId: otherId,
            partnerName: getCountryDisplay(state, otherId).name,
            dailyIncome: Math.round(basePartnerGain * tradeDisruptionMult * raidPenaltyMult),
            maritimeExposed: isMaritimeExposed,
            embargoed: false,
          });
        }
      } else if (isCountryEmbargoedBy(state.relations, country.id, otherId)) {
        embargoPenalty += Math.round(35 + Math.min(other.totalFactories, factories) * 5);
      }
    }

    const portTrade = (portCounts[country.id] || 0) * 32;
    const rawTradeIncome = Math.round((tradePartnerBonus + portTrade) * tradeDisruptionMult * raidPenaltyMult);
    const tradeIncome = Math.max(0, rawTradeIncome - Math.round(embargoPenalty * 0.4));

    const defUpkeepMult =
      DEFENSE_BUDGET_CONFIG[country.policies?.defenseBudget || 'medium']?.upkeep || 1.0;
    const armyUpkeep = Math.round((armyUpkeepMap[country.id] || 0) * defUpkeepMult);
    const navyUpkeep = Math.round((navyUpkeepMap[country.id] || 0) * defUpkeepMult);
    const airUpkeep = Math.round((airUpkeepMap[country.id] || 0) * defUpkeepMult);

    const eduMult =
      EDUCATION_INVEST_CONFIG[country.policies?.educationInvestment || 'medium']?.costMult || 1.0;
    const infraMult =
      INFRA_INVEST_CONFIG[country.policies?.infraInvestment || 'medium']?.costMult || 1.0;

    const educationExpense = Math.round(((popK * 0.042) + factories * 22) * eduMult);
    const infraExpense = Math.round((ownedProvs * 24 + factories * 18) * infraMult);
    const occupationExpense = occupationExpensesByCountry[country.id] || 0;
    const interestExpense = Math.round((country.macro?.debt || 0) * 0.0045);
    const otherUpkeep = Math.round(factories * 16);

    const netIncome =
      taxIncome +
      consumerGoodsIncome +
      tradeIncome -
      armyUpkeep -
      navyUpkeep -
      airUpkeep -
      interestExpense -
      educationExpense -
      infraExpense -
      occupationExpense -
      otherUpkeep;

    country.economy = {
      taxIncome,
      consumerGoodsIncome,
      tradeIncome,
      armyUpkeep,
      navyUpkeep,
      airUpkeep,
      interestExpense,
      educationExpense,
      infraExpense,
      occupationExpense,
      embargoPenalty,
      activeTradeRoutes,
      otherUpkeep,
      netIncome,
      factoryEfficiency: Math.round(mods.factoryEfficiency * 100),
      totalFactories: factories,
      civilianFactories,
      militaryFactories,
    };

    // Update diplomatic capacity stats
    const cap = getDiplomaticCapacityStats(state, country.id);
    country.diplomaticCapacityUsed = cap.used;
    country.diplomaticCapacityMax = cap.max;
    country.maxDiplomacyPoints = 150 + cap.max * 12;

    // Resource net computation
    if (country.resources) {
      const resBase = terrainResProd[country.id] || { iron: 1.5, oil: 1, food: 3 };
      const oilBonus = OIL_RICH_COUNTRIES.has(country.id) ? 7.5 : 0;
      const ironBonus = IRON_RICH_COUNTRIES.has(country.id) ? 6.5 : 0;
      const armyStr = armyStrMap[country.id] || 0;
      const armor = armorUnitsMap[country.id] || { tanks: 0, motor: 0 };
      const ships = shipCountMap[country.id] || 0;
      const planes = airCountMap[country.id] || 0;

      const ironProd = resBase.iron + factories * 0.9 + ironBonus + tradePartners * 1.4;
      const oilProd = resBase.oil + factories * 0.35 + oilBonus + tradePartners * 1.1;
      const foodProd = resBase.food + (housingCounts[country.id] || 0) * 1.4 + tradePartners * 1.5;

      const ironUse = militaryFactories * 1.05 + armyStr * 0.06;
      const oilUse = armor.tanks * 0.42 + armor.motor * 0.3 + ships * 0.16 + planes * 0.1 + factories * 0.12;
      const foodUse = popK * 0.0024 + armyStr * 0.12;

      country.resources.ironNet = +(ironProd - ironUse).toFixed(1);
      country.resources.oilNet = +(oilProd - oilUse).toFixed(1);
      country.resources.foodNet = +(foodProd - foodUse).toFixed(1);
    }
  }

  // Apply daily vassal tribute (20% of positive vassal net income -> overlord)
  for (const country of Object.values(state.countries)) {
    if (country.eliminated || !country.vassalOfId) continue;
    const overlord = state.countries[country.vassalOfId];
    if (!overlord || overlord.eliminated) {
      country.vassalOfId = null;
      continue;
    }
    if (country.economy.netIncome > 0) {
      const tribute = Math.round(country.economy.netIncome * 0.2);
      country.economy.otherUpkeep += tribute;
      country.economy.netIncome -= tribute;
      overlord.economy.taxIncome += tribute;
      overlord.economy.netIncome += tribute;
    }
  }

  // Apply active Peace Treaty War Reparations & Forced Trade Obligations
  for (const rel of Object.values(state.relations)) {
    if (
      rel.reparationsUntilDay !== undefined &&
      rel.reparationsUntilDay >= state.day &&
      rel.reparationsPayerId &&
      rel.reparationsReceiverId &&
      (rel.reparationsPct || 0) > 0
    ) {
      const payer = state.countries[rel.reparationsPayerId];
      const receiver = state.countries[rel.reparationsReceiverId];
      if (payer && receiver && !payer.eliminated && !receiver.eliminated) {
        const rep = Math.max(45, Math.round(payer.economy.taxIncome * ((rel.reparationsPct || 0) / 100)));
        payer.economy.otherUpkeep += rep;
        payer.economy.netIncome -= rep;
        receiver.economy.tradeIncome += rep;
        receiver.economy.netIncome += rep;
      }
    }

    if (
      rel.forcedTradeUntilDay !== undefined &&
      rel.forcedTradeUntilDay >= state.day &&
      rel.forcedTradeBeneficiary
    ) {
      const beneficiary = state.countries[rel.forcedTradeBeneficiary];
      const otherId = rel.countryA === rel.forcedTradeBeneficiary ? rel.countryB : rel.countryA;
      const other = state.countries[otherId];
      if (beneficiary && other && !beneficiary.eliminated && !other.eliminated) {
        const bonus = 85;
        beneficiary.economy.tradeIncome += bonus;
        beneficiary.economy.netIncome += bonus;
        if (beneficiary.resources) {
          beneficiary.resources.ironNet = +(beneficiary.resources.ironNet + 0.8).toFixed(1);
          beneficiary.resources.oilNet = +(beneficiary.resources.oilNet + 0.6).toFixed(1);
        }
      }
    }
  }
}

export function tickGameDay(state: GameState, mapData: MapDataStatic) {
  if (state.paused || state.victory) return;
  state.day += 1;

  // Expire outdated war claims
  for (const rel of Object.values(state.relations)) {
    if (rel.claimUntilDay !== undefined && rel.claimUntilDay < state.day) {
      rel.claimAB = false;
      rel.claimBA = false;
      rel.claimUntilDay = undefined;
    }
  }

  // 1. Update Constructions & Supply levels per province
  for (const prov of Object.values(state.provinces)) {
    const mp = mapData.provinces.find((p) => p.id === prov.id);
    if (!mp) continue;

    for (let i = prov.constructions.length - 1; i >= 0; i--) {
      const c = prov.constructions[i];
      c.daysRemaining -= 1;
      if (c.daysRemaining <= 0) {
        prov.buildings[c.buildingType] += 1;
        prov.constructions.splice(i, 1);

        if (c.buildingType === 'housing') {
          const country = state.countries[prov.controllerId];
          if (country) country.manpower = Math.min(country.maxManpower, country.manpower + 8000);
        }
      }
    }

    const country = state.countries[prov.controllerId];
    if (
      country?.vassalOfId &&
      state.countries[country.vassalOfId] &&
      !state.countries[country.vassalOfId].eliminated
    ) {
      const ov = state.countries[country.vassalOfId];
      const key = relationKey(country.id, ov.id);
      const r = state.relations[key];
      if (!r || !r.allied || r.atWar) {
        state.relations[key] = {
          countryA: country.id < ov.id ? country.id : ov.id,
          countryB: country.id < ov.id ? ov.id : country.id,
          opinion: Math.max(40, r?.opinion || 40),
          atWar: false,
          allied: true,
          nonAggression: true,
        };
      }
    }
    const effBase = getEffectiveBuildingLevel(prov, 'military_base');
    prov.defenseLevel = Math.round(
      (TERRAIN_MODIFIERS[mp.terrain].defenseMod - 1) * 100 + effBase * 15
    );
  }

  const { connectedByCountry } = computeSupplyNetwork(state, mapData);

  // 2. Recalculate country economies, apply income, debt, macro, crises, society, politics, production, research
  recalculateAllCountryEconomies(state, mapData);
  tickResourceMarket(state);

  // Track which nations are currently at war & facing naval raiders
  const atWarCountMap: Record<string, number> = {};
  for (const rel of Object.values(state.relations)) {
    if (!rel.atWar) continue;
    atWarCountMap[rel.countryA] = (atWarCountMap[rel.countryA] || 0) + 1;
    atWarCountMap[rel.countryB] = (atWarCountMap[rel.countryB] || 0) + 1;
  }

  for (const country of Object.values(state.countries)) {
    if (country.eliminated) continue;
    const mods = getCountryModifiers(country);

    // Budget & Debt rollover
    const projectedMoney = Math.round(country.money + country.economy.netIncome);
    if (projectedMoney < 0) {
      country.macro.debt = Math.round(country.macro.debt + Math.abs(projectedMoney));
      country.money = 0;
    } else {
      country.money = projectedMoney;
    }

    country.diplomacyPoints = Math.min(
      country.maxDiplomacyPoints || 250,
      +(country.diplomacyPoints + 0.65 * mods.diplomacyGain).toFixed(1)
    );
    country.manpower = Math.min(
      country.maxManpower,
      country.manpower + Math.round(Math.max(120, country.maxManpower * 0.0025))
    );

    // Resources accumulation & consumption
    country.resources.iron = Math.max(0, Math.min(5000, +(country.resources.iron + country.resources.ironNet).toFixed(1)));
    country.resources.oil = Math.max(0, Math.min(5000, +(country.resources.oil + country.resources.oilNet).toFixed(1)));
    country.resources.food = Math.max(0, Math.min(5000, +(country.resources.food + country.resources.foodNet).toFixed(1)));

    // Society & Politics updates
    const atWarCount = atWarCountMap[country.id] || 0;
    const isAtWar = atWarCount > 0;
    const conscriptionCfg = CONSCRIPTION_LAW_CONFIG[country.policies.conscriptionLaw];
    const eduCfg = EDUCATION_INVEST_CONFIG[country.policies.educationInvestment];
    const infraCfg = INFRA_INVEST_CONFIG[country.policies.infraInvestment];

    const foodOk = country.resources.food > 0;
    const popGrowth = foodOk
      ? Math.max(0.1, 0.75 + (country.society.livingStandard - 50) * 0.015 - country.society.warWeariness * 0.01)
      : -0.4;
    country.society.growthRate = +popGrowth.toFixed(2);
    country.society.population = Math.max(150, +(country.society.population * (1 + popGrowth / 36500)).toFixed(1));
    country.society.workforce = Math.max(
      50,
      Math.round(country.society.population * Math.max(0.22, 0.48 - conscriptionCfg.workforcePenalty))
    );

    const eduTarget = country.policies.educationInvestment === 'high' ? 88 : country.policies.educationInvestment === 'medium' ? 62 : 38;
    country.society.education = Math.max(15, Math.min(100, +(country.society.education + (eduTarget - country.society.education) * 0.015 + eduCfg.eduDrift * 0.1).toFixed(1)));

    const livingTarget = Math.max(
      20,
      Math.min(
        98,
        52 +
          (country.policies.infraInvestment === 'high' ? 18 : country.policies.infraInvestment === 'medium' ? 6 : -10) -
          Math.max(0, country.macro.inflation - 6) * 0.9 -
          Math.max(0, country.macro.unemployment - 7) * 0.8 +
          (foodOk ? 4 : -14)
      )
    );
    country.society.livingStandard = Math.max(
      10,
      Math.min(100, +(country.society.livingStandard + (livingTarget - country.society.livingStandard) * 0.03 + infraCfg.livingDrift * 0.1).toFixed(1))
    );

    if (isAtWar) {
      country.society.warWeariness = Math.min(
        100,
        +(country.society.warWeariness + 0.16 * conscriptionCfg.warWearinessMult).toFixed(2)
      );
    } else {
      country.society.warWeariness = Math.max(0, +(country.society.warWeariness - 0.45).toFixed(2));
    }

    const taxMood = country.policies.taxRate === 'low' ? 6 : country.policies.taxRate === 'high' ? -9 : 1;
    const happinessTarget = Math.max(
      12,
      Math.min(
        98,
        country.society.livingStandard * 0.72 +
          24 +
          taxMood -
          country.society.warWeariness * 0.42 -
          country.activeCrises.length * 4
      )
    );
    country.society.happiness = Math.max(
      5,
      Math.min(100, +(country.society.happiness + (happinessTarget - country.society.happiness) * 0.06).toFixed(1))
    );

    // Macroeconomic indicators: GDP, Inflation, Unemployment, Bankruptcy
    const gdpGrowthDaily =
      ((country.economy.civilianFactories * 0.08 +
        (country.policies.infraInvestment === 'high' ? 0.04 : 0.01) +
        (country.economy.tradeIncome > 150 ? 0.03 : 0) -
        (country.macro.inflation > 14 ? 0.05 : 0) -
        country.activeCrises.length * 0.02) /
        100);
    country.macro.gdp = Math.max(100, Math.round(country.macro.gdp * (1 + gdpGrowthDaily)));

    const deficitPressure = country.economy.netIncome < 0 ? Math.min(4.5, Math.abs(country.economy.netIncome) / 450) : -0.4;
    const debtPressure = country.macro.debt > 0 ? Math.min(5, country.macro.debt / Math.max(4000, country.macro.gdp * 0.25)) : 0;
    const taxInflationOffset = country.policies.taxRate === 'high' ? -1.4 : country.policies.taxRate === 'low' ? 1.5 : 0;
    const inflationTarget = Math.max(
      1.0,
      Math.min(42, 2.5 + deficitPressure + debtPressure + taxInflationOffset + (isAtWar ? 1.8 : 0))
    );
    country.macro.inflation = Math.max(
      0.5,
      Math.min(45, +(country.macro.inflation + (inflationTarget - country.macro.inflation) * 0.04).toFixed(2))
    );

    const jobCapacity = Math.max(1, country.totalFactories * 14 + (isAtWar ? 35 : 0) + (country.policies.infraInvestment === 'high' ? 25 : 8));
    const workforceDemandRatio = jobCapacity / Math.max(20, country.society.workforce * 0.25);
    const unempTarget = Math.max(
      1.8,
      Math.min(32, 11.5 - Math.min(8, workforceDemandRatio * 4.2) + (country.macro.bankrupt ? 6 : 0))
    );
    country.macro.unemployment = Math.max(
      1.5,
      Math.min(35, +(country.macro.unemployment + (unempTarget - country.macro.unemployment) * 0.04).toFixed(2))
    );

    const bankruptThreshold = Math.max(18000, country.macro.gdp * 0.95);
    if (!country.macro.bankrupt && country.macro.debt > bankruptThreshold) {
      country.macro.bankrupt = true;
      if (country.isHuman) {
        state.notifications.unshift({
          id: `notif_bankrupt_${state.day}_${country.id}`,
          day: state.day,
          type: 'info',
          title: 'Malî İflas Tehlikesi!',
          message: 'Kamu borçları GSYH sınırını aştı! Üretim verimliliği ve ordu hazırlığı düştü.',
        });
      }
    } else if (country.macro.bankrupt && country.macro.debt < Math.max(10000, country.macro.gdp * 0.6)) {
      country.macro.bankrupt = false;
    }

    // Politics stability & ruling support
    const stabilityTarget = Math.max(
      10,
      Math.min(
        98,
        country.society.happiness * 0.65 +
          28 -
          country.society.warWeariness * 0.35 -
          country.activeCrises.length * 5 -
          (country.macro.bankrupt ? 15 : 0)
      )
    );
    country.politics.stability = Math.max(
      5,
      Math.min(100, +(country.politics.stability + (stabilityTarget - country.politics.stability) * 0.05).toFixed(1))
    );
    const supportTarget = Math.max(
      15,
      Math.min(95, country.politics.stability * 0.6 + country.society.happiness * 0.35)
    );
    country.politics.rulingSupport = Math.max(
      10,
      Math.min(100, +(country.politics.rulingSupport + (supportTarget - country.politics.rulingSupport) * 0.04).toFixed(1))
    );

    // Political Power daily accumulation (scarce governance capacity)
    const ppStats = getPoliticalPowerStats(state, country.id);
    country.politics.dailyPoliticalPower = ppStats.daily;
    country.politics.maxPoliticalPower = ppStats.max;
    country.politics.politicalPower = Math.min(
      ppStats.max,
      +((country.politics.politicalPower ?? 35) + ppStats.daily).toFixed(1)
    );

    // Binding War Weariness Critical Crisis Events (Darbe, İsyan / Grev, Hükûmet Krizi / İdeoloji Kayması)
    if (country.society.warWeariness >= 68 && (country.politics.decisionCooldowns['_ww_crisis'] || 0) <= 0) {
      country.politics.decisionCooldowns['_ww_crisis'] = 14;
      const ownArmiesForCrisis = Object.values(state.armies).filter((a) => a.countryId === country.id);
      const occProvsForCrisis = Object.values(state.provinces).filter(
        (p) => p.controllerId === country.id && p.ownerId !== country.id
      );

      if (
        country.society.warWeariness >= 84 &&
        (country.politics.stability < 45 || country.politics.rulingSupport < 45)
      ) {
        const nextIdeology: IdeologyType =
          country.ideology === 'democracy'
            ? 'fascism'
            : 'democracy';
        const prevIdeolName = IDEOLOGY_DETAILS[country.ideology].name;
        const nextIdeolName = IDEOLOGY_DETAILS[nextIdeology].name;
        country.ideology = nextIdeology;
        country.politics.coupCount = (country.politics.coupCount || 0) + 1;
        country.politics.stability = Math.max(12, +(country.politics.stability - 10).toFixed(1));
        country.politics.rulingSupport = 44;
        country.society.warWeariness = Math.max(42, +(country.society.warWeariness - 18).toFixed(1));
        country.politics.lastCrisisNote = `Gün ${state.day}: Aşırı savaş yorgunluğu nedeniyle darbe gerçekleşti (${prevIdeolName} → ${nextIdeolName}).`;
        const dispCoup = getCountryDisplay(state, country.id).name;
        state.notifications.unshift({
          id: `notif_ww_coup_${state.day}_${country.id}`,
          day: state.day,
          type: 'war',
          title: `Savaş Yorgunluğu Darbesi: ${dispCoup}!`,
          message: `Halk ve ordu baskısı yönetimi devirdi; rejim ${nextIdeolName} yönüne kaydı.`,
        });
        pushWorldNews(state, {
          category: 'crisis',
          headline: `${dispCoup} Başkentinde Savaş Yorgunluğu Darbesi!`,
          detail: `Yüksek yorgunluk yönetimi devirdi; yeni rejim ${nextIdeolName}.`,
          primaryCountryId: country.id,
        });
        if (state.notifications.length > 40) state.notifications.length = 40;
      } else if (occProvsForCrisis.length > 0 || country.politics.stability < 55) {
        country.politics.stability = Math.max(8, +(country.politics.stability - 8).toFixed(1));
        country.society.happiness = Math.max(5, +(country.society.happiness - 6).toFixed(1));
        for (const p of occProvsForCrisis) {
          p.resistance = Math.min(100, +((p.resistance || 0) + 12).toFixed(1));
        }
        for (const a of ownArmiesForCrisis) {
          a.readiness = Math.max(20, Math.round((a.readiness ?? 85) - 7));
        }
        country.politics.lastCrisisNote = `Gün ${state.day}: Genel grev ve savaş karşıtı ayaklanma patlak verdi (İstikrar -8, Direniş +12).`;
        state.notifications.unshift({
          id: `notif_ww_revolt_${state.day}_${country.id}`,
          day: state.day,
          type: 'war',
          title: `Savaş Karşıtı Grev ve İsyan: ${getCountryDisplay(state, country.id).name}`,
          message: 'Yüksek savaş yorgunluğu genel greve ve işgal bölgelerinde ayaklanmalara yol açtı!',
        });
        if (state.notifications.length > 40) state.notifications.length = 40;
      } else {
        country.politics.rulingSupport = Math.max(10, +(country.politics.rulingSupport - 10).toFixed(1));
        country.politics.politicalPower = Math.max(0, +(country.politics.politicalPower - 12).toFixed(1));
        country.politics.stability = Math.max(10, +(country.politics.stability - 5).toFixed(1));
        country.politics.lastCrisisNote = `Gün ${state.day}: Hükûmet krizi ve kabine sarsıntısı yaşandı (Destek -10, SG -12).`;
        if (country.isHuman) {
          state.notifications.unshift({
            id: `notif_ww_cabinet_${state.day}_${country.id}`,
            day: state.day,
            type: 'info',
            title: 'Kabine Krizi Patlak Verdi!',
            message: 'Savaş yorgunluğu koalisyonu sarstı (İktidar Desteği -10, İstikrar -5).',
          });
          if (state.notifications.length > 40) state.notifications.length = 40;
        }
      }
    }

    // Resolve delayed political event chains
    if (country.politics.pendingEvents && country.politics.pendingEvents.length > 0) {
      const remainingEvents = [];
      for (const ev of country.politics.pendingEvents) {
        if (state.day >= ev.triggerDay) {
          if (ev.decisionId === 'civic_festival') {
            if (country.politics.stability >= 50) {
              country.politics.rulingSupport = Math.min(100, +(country.politics.rulingSupport + 4).toFixed(1));
              country.society.happiness = Math.min(100, +(country.society.happiness + 3).toFixed(1));
              if (country.isHuman) {
                state.notifications.unshift({
                  id: `notif_ev_${state.day}_${ev.id}`,
                  day: state.day,
                  type: 'info',
                  title: 'Dayanışma Şenlikleri Başarıyla Tamamlandı',
                  message: 'Halk coşkusu yönetim desteğini (+4) ve mutluluğu (+3) pekiştirdi.',
                });
              }
            } else {
              country.politics.stability = Math.max(5, +(country.politics.stability - 3).toFixed(1));
              country.macro.inflation = Math.min(45, +(country.macro.inflation + 0.8).toFixed(2));
              if (country.isHuman) {
                state.notifications.unshift({
                  id: `notif_ev_${state.day}_${ev.id}`,
                  day: state.day,
                  type: 'info',
                  title: 'Şenlik Harcamalarına Muhalefet Tepkisi',
                  message: 'Ekonomik gerilim nedeniyle muhalefet israf eleştirisi başlattı (İstikrar -3).',
                });
              }
            }
          } else if (ev.decisionId === 'austerity_budget') {
            if (country.society.happiness >= 48) {
              country.macro.gdp = Math.round(country.macro.gdp * 1.02);
              country.macro.inflation = Math.max(0.5, +(country.macro.inflation - 1.0).toFixed(2));
              if (country.isHuman) {
                state.notifications.unshift({
                  id: `notif_ev_${state.day}_${ev.id}`,
                  day: state.day,
                  type: 'info',
                  title: 'Kemer Sıkma Piyasa Güveni Sağladı',
                  message: 'Malî disiplin sayesinde GSYH +%2 büyüdü ve enflasyon -%1.0 geriledi.',
                });
              }
            } else {
              country.politics.stability = Math.max(5, +(country.politics.stability - 5).toFixed(1));
              country.macro.unemployment = Math.min(35, +(country.macro.unemployment + 1.2).toFixed(2));
              if (country.isHuman) {
                state.notifications.unshift({
                  id: `notif_ev_${state.day}_${ev.id}`,
                  day: state.day,
                  type: 'info',
                  title: 'Sendika Grevleri Patlak Verdi!',
                  message: 'Düşük halk memnuniyeti nedeniyle genel grev başladı (İstikrar -5, İşsizlik +%1.2).',
                });
              }
            }
          } else if (ev.decisionId === 'secret_diplomatic_mission') {
            if (Math.random() < 0.72) {
              country.diplomacyPoints = Math.min(country.maxDiplomacyPoints || 250, +(country.diplomacyPoints + 16).toFixed(1));
              for (const rel of Object.values(state.relations)) {
                if ((rel.countryA === country.id || rel.countryB === country.id) && !rel.atWar) {
                  rel.opinion = Math.min(100, rel.opinion + 6);
                }
              }
              if (country.isHuman) {
                state.notifications.unshift({
                  id: `notif_ev_${state.day}_${ev.id}`,
                  day: state.day,
                  type: 'alliance',
                  title: 'Gizli Diplomatik Zirve Başarılı!',
                  message: 'Elçileriniz +16 DP ve tüm komşularla +6 ilişki kazanımıyla yurda döndü.',
                });
              }
            } else {
              country.politics.rulingSupport = Math.max(10, +(country.politics.rulingSupport - 4).toFixed(1));
              country.politics.politicalPower = Math.max(0, +((country.politics.politicalPower ?? 60) - 8).toFixed(1));
              if (country.isHuman) {
                state.notifications.unshift({
                  id: `notif_ev_${state.day}_${ev.id}`,
                  day: state.day,
                  type: 'info',
                  title: 'Gizli Müzakere Basına Sızdı',
                  message: 'Diplomatik sızıntı siyasi prestij kaybına yol açtı (Siyasi Güç -8, Destek -4).',
                });
              }
            }
          }
          if (state.notifications.length > 40) state.notifications.length = 40;
        } else {
          remainingEvents.push(ev);
        }
      }
      country.politics.pendingEvents = remainingEvents;
    }

    // Resolve Exile / Capital Relocation project
    if (country.capitalRelocation) {
      if (state.provinces[country.capitalRelocation.targetProvinceId]?.controllerId !== country.id) {
        country.capitalRelocation = null;
      } else {
        country.capitalRelocation.daysRemaining -= 1;
        if (country.capitalRelocation.daysRemaining <= 0) {
          const newCapId = country.capitalRelocation.targetProvinceId;
          const capName = mapData.provinces.find((p) => p.id === newCapId)?.name || newCapId;
          country.customCapitalProvinceId = newCapId;
          country.capitalFallen = false;
          country.exileGovernment = false;
          country.capitalRelocation = null;
          country.politics.stability = Math.min(100, +(country.politics.stability + 6).toFixed(1));
          state.notifications.unshift({
            id: `notif_cap_reloc_${state.day}_${country.id}`,
            day: state.day,
            type: 'info',
            title: `${getCountryDisplay(state, country.id).name} Yeni Başkent İlan Etti`,
            message: `Hükümet ${capName} şehrine taşındı; komuta ve yönetim düzeni yeniden kuruldu.`,
          });
          if (state.notifications.length > 40) state.notifications.length = 40;
        }
      }
    }

    // Evaluate active Economic Crises
    const crises: EconomicCrisisId[] = [];
    if (country.macro.inflation >= 13.5) crises.push('inflation_spike');
    if (country.macro.unemployment >= 14.0) crises.push('unemployment_crisis');
    if (country.economy.factoryEfficiency < 78) crises.push('production_slump');
    if (atWarCount >= 2) crises.push('trade_disruption');
    if (country.macro.debt >= Math.max(12000, country.macro.gdp * 0.62)) crises.push('debt_crisis');
    if (country.resources.iron <= 0 || country.resources.oil <= 0 || country.resources.food <= 0) {
      crises.push('resource_shortage');
    }
    country.activeCrises = crises;

    // Decrement political decision, diplomacy, and dynamic event cooldowns
    for (const [k, v] of Object.entries(country.politics.decisionCooldowns)) {
      if (v <= 1) delete country.politics.decisionCooldowns[k];
      else country.politics.decisionCooldowns[k] = v - 1;
    }
    for (const [k, v] of Object.entries(country.diplomacyCooldowns)) {
      if (v <= 1) delete country.diplomacyCooldowns[k];
      else country.diplomacyCooldowns[k] = v - 1;
    }
    if (country.eventCooldowns) {
      for (const [k, v] of Object.entries(country.eventCooldowns)) {
        if (v <= 1) delete country.eventCooldowns[k];
        else country.eventCooldowns[k] = v - 1;
      }
    }

    // Check Capitulation / Forced Surrender Threshold for AI or wiped-out countries without fighting allies
    if (isAtWar) {
      const controlledCount = Object.values(state.provinces).filter((p) => p.controllerId === country.id).length;
      const warEnemies = Object.values(state.relations)
        .filter((r) => r.atWar && (r.countryA === country.id || r.countryB === country.id))
        .map((r) => (r.countryA === country.id ? r.countryB : r.countryA))
        .filter((eid) => state.countries[eid] && !state.countries[eid].eliminated);

      if (warEnemies.length > 0) {
        let bestEnemyId = warEnemies[0];
        let highestSurrender = 0;
        for (const eid of warEnemies) {
          const ws = calculateWarScoreBreakdown(state, mapData, eid, country.id);
          if (ws.surrenderProgressB > highestSurrender) {
            highestSurrender = ws.surrenderProgressB;
            bestEnemyId = eid;
          }
        }

        const hasActiveAlly = Object.values(state.relations).some((r) => {
          if (!r.allied) return false;
          const allyId = r.countryA === country.id ? r.countryB : r.countryB === country.id ? r.countryA : null;
          return Boolean(
            allyId &&
              !state.countries[allyId]?.eliminated &&
              Object.values(state.provinces).some((p) => p.controllerId === allyId)
          );
        });

        const shouldCapitulate =
          (!country.isHuman && highestSurrender >= 95 && country.capitalFallen) ||
          (controlledCount === 0 && !hasActiveAlly);

        if (shouldCapitulate) {
          const occupiedByWinner = Object.values(state.provinces)
            .filter((p) => p.ownerId === country.id && p.controllerId !== country.id)
            .map((p) => p.id);

          executePeaceTreaty(state, mapData, bestEnemyId, country.id, {
            treatyType: 'surrender',
            demandProvinceIds: occupiedByWinner,
            cedeProvinceIds: [],
            vassalizeTarget: false,
            becomeVassal: false,
            demandMoney: Math.min(25000, Math.round(country.money * 0.5)),
            demandManpower: 0,
            reparationsPct: 10,
            demilitarizeTarget: true,
            truceDays: 45,
            includeAllies: true,
          });
        }
      }
    }

    // Record historical snapshot every 5 days
    if (state.day % 5 === 0) {
      country.economicHistory.push(createSnapshot(country, state.day));
      if (country.economicHistory.length > 36) {
        country.economicHistory.shift();
      }
    }

    // Production output
    const totalWeight = Object.values(country.productionAllocations).reduce((a, b) => a + Math.max(0, b), 0);
    for (const itemSpec of PRODUCTION_ITEMS) {
      if (itemSpec.requiredTech && !country.researchedTechs.includes(itemSpec.requiredTech)) {
        country.dailyProduction[itemSpec.id] = 0;
        continue;
      }
      const weight = Math.max(0, country.productionAllocations[itemSpec.id] || 0);
      const effectiveFactories = totalWeight > 0 ? (weight / totalWeight) * country.totalFactories : 0;
      const produced = +(effectiveFactories * itemSpec.perFactoryPerDay * mods.factoryEfficiency).toFixed(2);
      country.dailyProduction[itemSpec.id] = produced;
      country.stockpiles[itemSpec.id] = Math.min(
        itemSpec.maxStock,
        +(country.stockpiles[itemSpec.id] + produced).toFixed(1)
      );
    }

    // Active research
    for (let i = country.activeResearch.length - 1; i >= 0; i--) {
      const ar = country.activeResearch[i];
      ar.daysRemaining -= 1 * mods.researchSpeed;
      if (ar.daysRemaining <= 0) {
        country.activeResearch.splice(i, 1);
        if (!country.researchedTechs.includes(ar.techId)) {
          country.researchedTechs.push(ar.techId);
          const tech = TECH_TREE.find((t) => t.id === ar.techId);
          if (tech?.bonuses.researchSlots) {
            country.maxResearchSlots += tech.bonuses.researchSlots;
          }
          if (country.isHuman && tech) {
            state.notifications.unshift({
              id: `notif_tech_${Date.now()}_${Math.random()}`,
              day: state.day,
              type: 'research',
              title: `Araştırma Tamamlandı: ${tech.name}`,
              message: tech.description,
            });
          }
        }
      }
    }

    // Training Queue
    for (let i = country.trainingQueue.length - 1; i >= 0; i--) {
      const tr = country.trainingQueue[i];
      tr.daysRemaining -= 1;
      if (tr.daysRemaining <= 0) {
        country.trainingQueue.splice(i, 1);
        const unitCount = Math.max(1, Math.floor(tr.amount || 1));
        const targetProv =
          state.provinces[tr.targetProvinceId]?.controllerId === country.id
            ? tr.targetProvinceId
            : Object.values(state.provinces).find((p) => p.controllerId === country.id)?.id;

        if (targetProv) {
          const existingArmy = Object.values(state.armies).find(
            (a) => a.countryId === country.id && a.provinceId === targetProv && !a.inBattleId
          );
          if (existingArmy) {
            existingArmy.units[tr.unitType] += unitCount;
          } else {
            const newId = `army_${country.id}_${state.day}_${Math.random().toString(36).slice(2, 6)}`;
            state.armies[newId] = {
              id: newId,
              name: `${getCountryDisplay(state, country.id).name} Tümeni`,
              countryId: country.id,
              provinceId: targetProv,
              units: {
                infantry: tr.unitType === 'infantry' ? unitCount : 0,
                tank: tr.unitType === 'tank' ? unitCount : 0,
                antitank: tr.unitType === 'antitank' ? unitCount : 0,
                artillery: tr.unitType === 'artillery' ? unitCount : 0,
                motorized: tr.unitType === 'motorized' ? unitCount : 0,
                antiair: tr.unitType === 'antiair' ? unitCount : 0,
              },
                commanderId: null,
                experience: 5,
                morale: 100,
                supply: state.provinces[targetProv]?.supplyLevel || 80,
                ammo: 100,
                encircled: false,
                entrenchment: 0,
                readiness: Math.max(60, DEFENSE_BUDGET_CONFIG[country.policies.defenseBudget].readinessTarget - 5),
                path: [],
                moveProgress: 0,
                inBattleId: null,
                isRetreating: false,
              };
            }
          }
        }
      }

      // Ship Queue
      for (let i = country.shipQueue.length - 1; i >= 0; i--) {
        const sq = country.shipQueue[i];
        sq.daysRemaining -= 1 * mods.navalBuildSpeed;
        if (sq.daysRemaining <= 0) {
          country.shipQueue.splice(i, 1);
          const spec = NAVAL_UNITS[sq.shipType];
          let dockedFleet = Object.values(state.fleets).find(
            (f) => f.countryId === country.id && !f.isAtSea && f.locationId === sq.provinceId
          );
          if (!dockedFleet) {
            const fid = `fleet_${country.id}_${state.day}_${Math.random().toString(36).slice(2, 5)}`;
            dockedFleet = {
              id: fid,
              name: `${getCountryDisplay(state, country.id).name} Filosu`,
              countryId: country.id,
              locationId: sq.provinceId,
              isAtSea: false,
              ships: [],
              mission: 'docked',
              targetSeaZoneId: null,
            };
            state.fleets[fid] = dockedFleet;
          }
          dockedFleet.ships.push({
            id: `ship_${country.id}_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
            type: sq.shipType,
            name: `${spec.name} #${dockedFleet.ships.length + 1}`,
            hp: spec.maxHp,
            maxHp: spec.maxHp,
          });
        }
      }

      // Uranium production from nuclear facilities
      const nukeFacs = Object.values(state.provinces)
        .filter((p) => p.controllerId === country.id)
        .reduce((s, p) => s + getEffectiveBuildingLevel(p, 'nuclear_facility'), 0);
      if (nukeFacs > 0) {
        country.uranium += nukeFacs * 1.5;
        if (mods.nukeReady && country.uranium >= 100) {
          country.uranium -= 100;
          country.nukes += 1;
          if (country.isHuman) {
            state.notifications.unshift({
              id: `notif_nuke_ready_${Date.now()}`,
              day: state.day,
              type: 'nuke',
              title: 'Atom Bombası Hazır!',
              message: 'Nükleer cephaneliğinize 1 adet yeni nükleer silah eklendi.',
            });
          }
        }
      }
    }

  // 3. Army movement, supply/ammo/encirclement attrition, entrenchment & head-on border interception
  for (const army of Object.values(state.armies)) {
    if (!state.armies[army.id]) continue;
    if (getArmyTotal(army.units) <= 0) {
      delete state.armies[army.id];
      continue;
    }

    const ownerCountry = state.countries[army.countryId];
    if (ownerCountry) {
      const defCfg = DEFENSE_BUDGET_CONFIG[ownerCountry.policies?.defenseBudget || 'medium'];
      const lawCfg = CONSCRIPTION_LAW_CONFIG[ownerCountry.policies?.conscriptionLaw || 'limited'];
      const hasMech = army.units.tank > 0 || army.units.motorized > 0;
      const oilPenalty = hasMech && (ownerCountry.resources?.oil ?? 50) <= 0 ? 10 : 0;
      const bankruptPenalty = ownerCountry.macro?.bankrupt ? 15 : 0;
      const wearinessPenalty = (ownerCountry.society?.warWeariness || 0) * 0.16;
      const readinessTarget = Math.max(
        22,
        Math.min(100, defCfg.readinessTarget + lawCfg.readinessShift - oilPenalty - bankruptPenalty - wearinessPenalty)
      );
      army.readiness = Math.max(
        20,
        Math.min(100, Math.round((army.readiness ?? 85) * 0.8 + readinessTarget * 0.2))
      );
    }

    const curProv = state.provinces[army.provinceId];
    const inSupplyNet = isArmyInSupplyNetwork(state, mapData, army, connectedByCountry);
    const wasEncircled = Boolean(army.encircled);
    army.encircled = !inSupplyNet;

    if (curProv) {
      const targetSupply = inSupplyNet
        ? curProv.controllerId === army.countryId
          ? curProv.supplyLevel
          : Math.max(42, curProv.supplyLevel - 15)
        : 12;
      const decayWeight = army.encircled ? 0.16 : 0.28;
      army.supply = Math.round(army.supply * (1 - decayWeight) + targetSupply * decayWeight);
    }

    // Ammo logistics & Encirclement daily attrition (erime, moral ve cephane kaybı)
    const armyCmdState = army.commanderId ? ownerCountry?.commanders?.[army.commanderId] : null;
    const armyCmdSpec = army.commanderId
      ? HISTORICAL_COMMANDERS.find((c) => c.id === army.commanderId) ||
        getCommandersForCountry(army.countryId, COUNTRIES[army.countryId]?.region).find((c) => c.id === army.commanderId)
      : null;
    const armyCmdTraits = getCommanderEffectiveTraits(armyCmdSpec, armyCmdState);
    const armyTraitMods = getCommanderTraitModifiers(armyCmdTraits);

    if (army.encircled) {
      const ammoDrain = Math.max(1.5, +(5 * (1 - armyTraitMods.supplySaver)).toFixed(1));
      army.ammo = Math.max(0, +((army.ammo ?? 100) - ammoDrain).toFixed(1));
      army.morale = Math.max(12, +(army.morale - 3.0).toFixed(1));
      if (!wasEncircled && ownerCountry?.isHuman) {
        const pName = mapData.provinces.find((p) => p.id === army.provinceId)?.name || army.provinceId;
        state.notifications.unshift({
          id: `notif_encircle_${state.day}_${army.id}`,
          day: state.day,
          type: 'war',
          title: `Kuşatma Uyarısı: ${army.name}`,
          message: `${pName} bölgesindeki birlik ikmal hattından koptu; günlük erime ve cephane kaybı başladı!`,
        });
        if (state.notifications.length > 40) state.notifications.length = 40;
      }

      // Daily encirclement manpower/unit attrition when supply falls critically low
      if (army.supply <= 30) {
        const unitTypes: LandUnitType[] = ['infantry', 'motorized', 'tank', 'artillery', 'antitank', 'antiair'];
        const curTotal = getArmyTotal(army.units);
        let lossToApply = Math.max(1, Math.round(curTotal * 0.04));
        while (lossToApply > 0) {
          let didDeduct = false;
          for (const ut of unitTypes) {
            if (lossToApply <= 0) break;
            if (army.units[ut] > 0) {
              army.units[ut] -= 1;
              lossToApply -= 1;
              didDeduct = true;
            }
          }
          if (!didDeduct) break;
        }
        if (getArmyTotal(army.units) <= 0) {
          if (army.commanderId && ownerCountry?.commanders[army.commanderId]) {
            ownerCountry.commanders[army.commanderId].assignedArmyId = null;
          }
          delete state.armies[army.id];
          continue;
        }
      }
    } else if (!army.inBattleId) {
      const ammoRegen = army.supply >= 55 ? 10 : 5;
      army.ammo = Math.min(100, (army.ammo ?? 100) + ammoRegen);
    }

    if (army.inBattleId) continue;

    if (army.isRetreating) {
      army.isRetreating = false;
    }
    if (army.path.length === 0) {
      const moraleDrift = ownerCountry
        ? DEFENSE_BUDGET_CONFIG[ownerCountry.policies?.defenseBudget || 'medium'].moraleDrift
        : 0.15;
      const ww = ownerCountry?.society?.warWeariness || 0;
      const wwMoraleDrag = ww >= 50 ? -((ww - 45) * 0.085) : 0;
      const wwMoraleCap = ww >= 55 ? Math.max(40, Math.round(100 - (ww - 50) * 0.85)) : 100;
      if (!army.encircled) {
        army.morale = Math.max(
          20,
          Math.min(wwMoraleCap, +(army.morale + 2.3 + moraleDrift + wwMoraleDrag + armyTraitMods.moraleRecovery).toFixed(1))
        );
      }
      const flOrder = army.frontlineId ? state.frontlines?.[army.frontlineId]?.order : undefined;
      const entrenchGain = flOrder === 'entrench' ? 6 : flOrder === 'defend' ? 3 : 1;
      const entrenchCap = flOrder === 'entrench' ? 40 : flOrder === 'defend' ? 25 : 12;
      army.entrenchment = Math.min(entrenchCap, (army.entrenchment ?? 0) + entrenchGain);
      continue;
    }

    army.entrenchment = 0;

    const nextProvId = army.path[0];
    if (!canEnterProvince(state, army.countryId, nextProvId)) {
      army.path = [];
      army.moveProgress = 0;
      continue;
    }

    const mp = mapData.provinces.find((p) => p.id === nextProvId);
    const terrainMod = mp ? TERRAIN_MODIFIERS[mp.terrain].moveMod : 1;
    const effRoad = curProv ? getEffectiveBuildingLevel(curProv, 'road') : 0;
    const roadBonus = 1 + effRoad * 0.1;
    const readinessSpeedMult = 0.8 + ((army.readiness ?? 85) / 100) * 0.2;
    const supplyMoveMult = army.encircled || army.supply < 30 ? 0.45 : army.supply < 50 ? 0.72 : 1.0;
    const speedStep = 38 * terrainMod * roadBonus * readinessSpeedMult * supplyMoveMult;
    army.moveProgress += speedStep;

    const headOnEnemy = Object.values(state.armies).find(
      (other) =>
        other.id !== army.id &&
        !other.inBattleId &&
        other.provinceId === nextProvId &&
        other.path[0] === army.provinceId &&
        getArmyTotal(other.units) > 0 &&
        getRelation(state.relations, army.countryId, other.countryId).atWar
    );
    if (headOnEnemy && army.moveProgress + headOnEnemy.moveProgress >= 100) {
      headOnEnemy.moveProgress = 0;
      const battle = startOrJoinBattle(state, mapData, army, army.provinceId, nextProvId);
      if (battle) continue;
    }

    if (army.moveProgress >= 100) {
      const targetProv = state.provinces[nextProvId];
      if (!targetProv) {
        army.moveProgress = 0;
        army.path = [];
        continue;
      }

      // Anti-capital-rush guard: out-of-supply encircled spearheads cannot storm a hostile capital without supply
      const targetCtrlCapId = getCountryDisplay(state, targetProv.controllerId).capitalProvinceId;
      const isHostileCapital =
        targetProv.controllerId !== army.countryId &&
        getRelation(state.relations, army.countryId, targetProv.controllerId).atWar &&
        targetCtrlCapId === nextProvId;
      if (isHostileCapital && !inSupplyNet && (army.supply < 32 || (army.ammo ?? 100) <= 10)) {
        army.moveProgress = 82;
        army.path = [];
        continue;
      }

      army.moveProgress = 0;

      const enemies = Object.values(state.armies).filter(
        (a) =>
          a.provinceId === nextProvId &&
          a.countryId !== army.countryId &&
          getArmyTotal(a.units) > 0 &&
          getRelation(state.relations, army.countryId, a.countryId).atWar
      );
      if (enemies.length > 0) {
        startOrJoinBattle(state, mapData, army, army.provinceId, nextProvId);
        continue;
      }

      const rel = getRelation(state.relations, army.countryId, targetProv.controllerId);
      if (targetProv.controllerId !== army.countryId && rel.atWar) {
        targetProv.occupationTargetId = army.countryId;
        targetProv.occupationProgress = Math.max(targetProv.occupationProgress || 0, 22);
      }

      army.provinceId = nextProvId;
      army.path.shift();
      if (army.path.length === 0 && !army.inBattleId) {
        autoMergeStationaryArmies(state, army.countryId, nextProvId, army.id);
      }
    }
  }

  // Sweep provinces: ensure hostile at-war armies in the same province always engage in battle
  const armiesByProv: Record<string, Army[]> = {};
  for (const a of Object.values(state.armies)) {
    if (a.inBattleId || getArmyTotal(a.units) <= 0) continue;
    if (!armiesByProv[a.provinceId]) armiesByProv[a.provinceId] = [];
    armiesByProv[a.provinceId].push(a);
  }
  for (const [provId, list] of Object.entries(armiesByProv)) {
    if (list.length < 2) continue;
    for (let i = 0; i < list.length; i++) {
      const a1 = list[i];
      if (!state.armies[a1.id] || a1.inBattleId) continue;
      for (let j = i + 1; j < list.length; j++) {
        const a2 = list[j];
        if (!state.armies[a2.id] || a2.inBattleId) continue;
        if (getRelation(state.relations, a1.countryId, a2.countryId).atWar) {
          startOrJoinBattle(state, mapData, a1, a1.provinceId, provId);
          break;
        }
      }
    }
  }

  tickNavalCombat(state, mapData);
  tickAirOperations(state, mapData);
  tickBattles(state, mapData);
  tickOccupations(state, mapData);
  tickFrontlines(state, mapData);
  tickDynamicEvents(state);
  tickObjectivesAndAchievements(state, mapData);
  tickAI(state, mapData, applyClientAction);
  checkVictory(state, mapData);
}

function tickDynamicEvents(state: GameState) {
  if (!state.activeEvents) state.activeEvents = [];
  if (!state.scheduledEvents) state.scheduledEvents = [];

  // 1. Fire scheduled follow-up chain events when their triggerDay arrives
  const remainingScheduled = [];
  for (const sev of state.scheduledEvents) {
    if (sev.triggerDay <= state.day) {
      const spec = DYNAMIC_EVENTS.find((e) => e.id === sev.eventId);
      if (spec) {
        spawnEventForCountry(state, sev.countryId, spec, {
          relatedCountryId: sev.relatedCountryId,
          relatedCommanderId: sev.relatedCommanderId,
        });
      }
    } else {
      remainingScheduled.push(sev);
    }
  }
  state.scheduledEvents = remainingScheduled;

  if (state.day < 6) return;

  // 2. Periodically spawn scenario-appropriate and dynamic crisis events
  for (const country of Object.values(state.countries)) {
    if (country.eliminated) continue;
    const isMajor = Boolean(COUNTRIES[country.id]?.isMajor);
    if (!country.isHuman && !isMajor) continue;
    if (state.activeEvents.some((e) => e.countryId === country.id)) continue;
    if ((country.eventCooldowns?.['_any'] || 0) > 0) continue;

    const triggerProb = country.isHuman ? 0.16 : 0.04;
    if (Math.random() > triggerProb) continue;

    const hasAlly = Object.values(state.relations).some(
      (r) => r.allied && (r.countryA === country.id || r.countryB === country.id)
    );
    const historySet = new Set(country.eventHistoryIds || []);

    const candidates = DYNAMIC_EVENTS.filter((spec) => {
      if (spec.id.startsWith('chain_') || spec.id.startsWith('formable_event_')) return false;
      if (spec.minDay !== undefined && state.day < spec.minDay) return false;
      if (spec.scenarioIds && !spec.scenarioIds.includes(state.scenarioId)) return false;
      if (spec.targetCountryIds && !spec.targetCountryIds.includes(country.id)) return false;
      if (!spec.repeatable && historySet.has(spec.id)) return false;
      if ((country.eventCooldowns?.[spec.id] || 0) > 0) return false;

      if (spec.category === 'alliance_fracture' && !hasAlly) return false;
      if (spec.category === 'coup' && country.politics.stability >= 72 && country.society.warWeariness < 35) return false;
      if (spec.category === 'economic_shock' && country.macro.inflation < 4.5 && country.macro.debt < 4500 && state.day < 26) {
        return false;
      }
      return true;
    });

    if (candidates.length === 0) continue;

    // Prioritize scenario-exclusive events (1939_hist or modern_2025) over generic crises
    const scenarioSpecific = candidates.filter((c) => c.scenarioIds?.includes(state.scenarioId));
    const pool = scenarioSpecific.length > 0 ? scenarioSpecific : candidates;
    const picked = pool[Math.floor(Math.random() * pool.length)];
    if (picked) {
      spawnEventForCountry(state, country.id, picked);
    }
  }
}

function tickObjectivesAndAchievements(state: GameState, mapData: MapDataStatic) {
  for (const country of Object.values(state.countries)) {
    if (country.eliminated) continue;
    if (!country.completedObjectives) country.completedObjectives = [];
    if (!country.unlockedAchievements) country.unlockedAchievements = [];

    const evalObjs = evaluateScenarioObjectives(state, mapData, country.id);
    for (const obj of evalObjs) {
      if (obj.completed && !country.completedObjectives.includes(obj.spec.id)) {
        country.completedObjectives.push(obj.spec.id);
        if (obj.spec.rewardMoney) country.money += obj.spec.rewardMoney;
        if (obj.spec.rewardPp && country.politics) {
          country.politics.politicalPower = Math.min(
            country.politics.maxPoliticalPower || 150,
            +((country.politics.politicalPower ?? 35) + obj.spec.rewardPp).toFixed(1)
          );
        }
        if (obj.spec.rewardDp) {
          country.diplomacyPoints = Math.min(
            country.maxDiplomacyPoints || 250,
            +(country.diplomacyPoints + obj.spec.rewardDp).toFixed(1)
          );
        }
        if (country.isHuman) {
          state.notifications.unshift({
            id: `notif_obj_${obj.spec.id}_${state.day}`,
            day: state.day,
            type: 'info',
            title: `Senaryo Görevi Tamamlandı: ${obj.spec.title}`,
            message: `Ödül alındı: ${obj.spec.rewardLabel}`,
          });
          if (state.notifications.length > 40) state.notifications.length = 40;
        }
      }
    }

    const evalAchs = evaluateAchievements(state, country.id);
    for (const a of evalAchs) {
      if (a.unlocked && !country.unlockedAchievements.includes(a.spec.id)) {
        country.unlockedAchievements.push(a.spec.id);
        if (country.isHuman) {
          state.notifications.unshift({
            id: `notif_ach_${a.spec.id}_${state.day}`,
            day: state.day,
            type: 'info',
            title: `Başarım Kazanıldı: ${a.spec.title}`,
            message: a.spec.description,
          });
          if (state.notifications.length > 40) state.notifications.length = 40;
        }
      }
    }
  }
}

function tickNavalCombat(state: GameState, mapData: MapDataStatic) {
  const seaFleets: Record<string, Fleet[]> = {};
  for (const fleet of Object.values(state.fleets)) {
    fleet.ships = fleet.ships.filter((s) => s.hp > 0);
    if (fleet.ships.length === 0) {
      delete state.fleets[fleet.id];
      continue;
    }
    if (!fleet.isAtSea) continue;
    if (!seaFleets[fleet.locationId]) seaFleets[fleet.locationId] = [];
    seaFleets[fleet.locationId].push(fleet);
  }

  const nextSeaStates: Record<string, SeaZoneStatus> = {};

  for (const sea of mapData.seaZones) {
    const fleetsHere = seaFleets[sea.id] || [];
    const powerByCountry: Record<string, number> = {};
    const patrolCountries = new Set<string>();
    const escortCountries = new Set<string>();
    const raidCountries = new Set<string>();

    for (const fl of fleetsHere) {
      const mod = getCountryModifiers(state.countries[fl.countryId]).navalPower;
      const pow = fl.ships.reduce((s, sh) => s + NAVAL_UNITS[sh.type].attack, 0) * mod;
      powerByCountry[fl.countryId] = (powerByCountry[fl.countryId] || 0) + pow;
      if (fl.mission === 'patrol') patrolCountries.add(fl.countryId);
      else if (fl.mission === 'escort') escortCountries.add(fl.countryId);
      else if (fl.mission === 'raid') raidCountries.add(fl.countryId);
    }

    const ranked = Object.entries(powerByCountry).sort((a, b) => b[1] - a[1]);
    const dominantCountryId = ranked.length > 0 && (ranked.length === 1 || ranked[0][1] > ranked[1][1] * 1.15)
      ? ranked[0][0]
      : null;

    // Identify blockaded enemy ports adjacent to this sea zone
    const blockadedPorts: string[] = [];
    for (const portId of sea.portProvinces) {
      const p = state.provinces[portId];
      if (!p || getEffectiveBuildingLevel(p, 'port') <= 0) continue;
      for (const patCid of patrolCountries) {
        if (!getRelation(state.relations, patCid, p.controllerId).atWar) continue;
        const patPow = powerByCountry[patCid] || 0;
        const defPow = powerByCountry[p.controllerId] || 0;
        if (patPow > defPow * 1.15) {
          blockadedPorts.push(portId);
          break;
        }
      }
    }

    // Submarine convoy raiding vs Convoy escort anti-submarine warfare
    for (const raiderCid of raidCountries) {
      const raiderFleets = fleetsHere.filter((f) => f.countryId === raiderCid && f.mission === 'raid');
      const subPower = raiderFleets.reduce(
        (s, f) => s + f.ships.reduce((ss, sh) => ss + (sh.type === 'submarine' ? 28 : 14), 0),
        0
      );
      if (subPower <= 0) continue;

      for (const portId of sea.portProvinces) {
        const targetPort = state.provinces[portId];
        if (!targetPort) continue;
        const targetCid = targetPort.controllerId;
        if (!getRelation(state.relations, raiderCid, targetCid).atWar) continue;
        const targetCountry = state.countries[targetCid];
        if (!targetCountry || targetCountry.eliminated) continue;

        const hasEscort =
          escortCountries.has(targetCid) ||
          [...escortCountries].some((eId) => getRelation(state.relations, targetCid, eId).allied);

        if (hasEscort) {
          // Escorts intercept raiding submarines
          const escortFleets = fleetsHere.filter(
            (f) =>
              f.mission === 'escort' &&
              (f.countryId === targetCid || getRelation(state.relations, targetCid, f.countryId).allied)
          );
          const aswAttack = escortFleets.reduce(
            (s, f) =>
              s +
              f.ships.reduce(
                (ss, sh) => ss + (sh.type === 'destroyer' ? 28 : sh.type === 'carrier' ? 32 : 12),
                0
              ),
            0
          );
          const targetSubFleet = raiderFleets[0];
          const subShip = targetSubFleet?.ships.find((sh) => sh.hp > 0);
          if (subShip && aswAttack > 0) {
            subShip.hp = Math.max(0, subShip.hp - Math.round(aswAttack * 0.4));
          }
        } else {
          // Unescorted trade raid drains money and resources
          const moneyLoss = Math.min(targetCountry.money, Math.round(40 + subPower * 1.6));
          targetCountry.money = Math.max(0, targetCountry.money - moneyLoss);
          if (targetCountry.resources) {
            targetCountry.resources.oil = Math.max(0, +(targetCountry.resources.oil - 1.2).toFixed(1));
            targetCountry.resources.iron = Math.max(0, +(targetCountry.resources.iron - 1.0).toFixed(1));
          }
        }
      }
    }

    const activeParties = Object.keys(powerByCountry);
    let contested = false;
    for (let i = 0; i < activeParties.length; i++) {
      for (let j = i + 1; j < activeParties.length; j++) {
        if (getRelation(state.relations, activeParties[i], activeParties[j]).atWar) {
          contested = true;
          break;
        }
      }
      if (contested) break;
    }

    nextSeaStates[sea.id] = {
      seaZoneId: sea.id,
      blockadedPorts,
      raidingCountries: [...raidCountries],
      escortingCountries: [...escortCountries],
      patrollingCountries: [...patrolCountries],
      contested,
      dominantCountryId,
    };

    // Fleet-vs-Fleet combat
    if (fleetsHere.length >= 2) {
      for (let i = 0; i < fleetsHere.length; i++) {
        for (let j = i + 1; j < fleetsHere.length; j++) {
          const fa = fleetsHere[i];
          const fb = fleetsHere[j];
          if (fa.ships.length === 0 || fb.ships.length === 0) continue;
          const rel = getRelation(state.relations, fa.countryId, fb.countryId);
          if (!rel.atWar) continue;

          const modA = getCountryModifiers(state.countries[fa.countryId]).navalPower;
          const modB = getCountryModifiers(state.countries[fb.countryId]).navalPower;
          const atkA = fa.ships.reduce((s, sh) => s + NAVAL_UNITS[sh.type].attack, 0) * modA;
          const atkB = fb.ships.reduce((s, sh) => s + NAVAL_UNITS[sh.type].attack, 0) * modB;

          const targetB = fb.ships[Math.floor(Math.random() * fb.ships.length)];
          const targetA = fa.ships[Math.floor(Math.random() * fa.ships.length)];
          targetB.hp = Math.max(0, targetB.hp - Math.round(atkA * 0.45));
          targetA.hp = Math.max(0, targetA.hp - Math.round(atkB * 0.45));

          if (targetB.hp === 0 || targetA.hp === 0) {
            const seaName = sea.name || sea.id;
            state.notifications.unshift({
              id: `notif_naval_${Date.now()}_${Math.random()}`,
              day: state.day,
              type: 'war',
              title: `${seaName} Deniz Çatışması`,
              message: `${getCountryDisplay(state, fa.countryId).name} ve ${getCountryDisplay(state, fb.countryId).name} filoları arasında gemi battı!`,
            });
          }
        }
      }
    }
  }

  state.seaStates = nextSeaStates;
}

function tickAirOperations(state: GameState, mapData: MapDataStatic) {
  const nextAirStates: Record<string, AirZoneStatus> = {};
  const wingsByTarget: Record<string, AirWing[]> = {};

  for (const w of Object.values(state.airWings)) {
    if (w.count <= 0) {
      delete state.airWings[w.id];
      continue;
    }
    if (w.mission === 'idle' || !w.targetProvinceId) continue;
    if (!wingsByTarget[w.targetProvinceId]) wingsByTarget[w.targetProvinceId] = [];
    wingsByTarget[w.targetProvinceId].push(w);
  }

  for (const [provId, wings] of Object.entries(wingsByTarget)) {
    const prov = state.provinces[provId];
    if (!prov) continue;
    const ctrlId = prov.controllerId;
    const provName = mapData.provinces.find((p) => p.id === provId)?.name || provId;

    let defAirPower = 0;
    let atkAirPower = 0;
    const defWings: AirWing[] = [];
    const atkWings: AirWing[] = [];

    for (const w of wings) {
      const spec = AIR_UNITS[w.type];
      const mods = getCountryModifiers(state.countries[w.countryId]);
      const pwr = w.count * (spec.airAttack + spec.groundSupport * 0.35) * mods.airPower;
      if (w.countryId === ctrlId || getRelation(state.relations, w.countryId, ctrlId).allied) {
        defAirPower += pwr;
        defWings.push(w);
      } else if (getRelation(state.relations, w.countryId, ctrlId).atWar) {
        atkAirPower += pwr;
        atkWings.push(w);
      }
    }

    // Air superiority dogfights when opposing wings contest the sky
    if (atkWings.length > 0 && defWings.length > 0) {
      const atkKills = Math.min(3, Math.floor(atkAirPower / 240));
      const defKills = Math.min(3, Math.floor(defAirPower / 220));
      if (atkKills > 0 && defWings[0]) defWings[0].count = Math.max(0, defWings[0].count - atkKills);
      if (defKills > 0 && atkWings[0]) atkWings[0].count = Math.max(0, atkWings[0].count - defKills);
    }

    // Strategic Bombing of enemy factories, ports, railways, military bases & airbases
    let bombedDamageToday = 0;
    const bombingWings = atkWings.filter((w) => w.mission === 'bombing' && w.count > 0);
    if (bombingWings.length > 0) {
      const totalBombPower = bombingWings.reduce((s, w) => {
        const mods = getCountryModifiers(state.countries[w.countryId]);
        return s + w.count * AIR_UNITS[w.type].bombingPower * mods.airPower;
      }, 0);

      const effRadar = getEffectiveBuildingLevel(prov, 'radar');
      const groundAa = Object.values(state.armies)
        .filter((a) => a.provinceId === provId && (a.countryId === ctrlId || getRelation(state.relations, a.countryId, ctrlId).allied))
        .reduce((s, a) => s + a.units.antiair * LAND_UNITS.antiair.antiAir, 0);

      const airDefenseFactor = 1 + defAirPower / 180 + effRadar * 0.3 + groundAa / 55;
      const effectiveBombStrike = totalBombPower / airDefenseFactor;

      if (effectiveBombStrike >= 35) {
        const priorityTargets: BuildingType[] = ['factory', 'port', 'railway', 'airbase', 'military_base', 'road'];
        if (!prov.damagedBuildings) prov.damagedBuildings = {};
        for (const bt of priorityTargets) {
          const effLvl = getEffectiveBuildingLevel(prov, bt);
          if (effLvl > 0) {
            prov.damagedBuildings[bt] = Math.min(prov.buildings[bt], (prov.damagedBuildings[bt] || 0) + 1);
            bombedDamageToday += 1;
            break;
          }
        }
        if (bombedDamageToday > 0 && (state.countries[ctrlId]?.isHuman || bombingWings.some((bw) => state.countries[bw.countryId]?.isHuman))) {
          state.notifications.unshift({
            id: `notif_bomb_${state.day}_${provId}`,
            day: state.day,
            type: 'war',
            title: `Stratejik Bombardıman: ${provName}`,
            message: `${provName} altyapısı hava saldırısıyla hasar gördü (onarım gerekiyor).`,
          });
          if (state.notifications.length > 40) state.notifications.length = 40;
        }
      }
    }

    const supCid =
      atkAirPower > defAirPower * 1.15 && atkWings[0]
        ? atkWings[0].countryId
        : defAirPower > atkAirPower * 1.15 && defWings[0]
          ? defWings[0].countryId
          : null;

    nextAirStates[provId] = {
      provinceId: provId,
      superiorityCountryId: supCid,
      attackerAirPower: Math.round(atkAirPower),
      defenderAirPower: Math.round(defAirPower),
      bombedDamageToday,
    };
  }

  state.airStates = nextAirStates;
}

function tickFrontlines(state: GameState, mapData: MapDataStatic) {
  state.frontlines = computeFrontlinesForState(state, mapData);
  const provById = new Map(mapData.provinces.map((p) => [p.id, p]));

  for (const fl of Object.values(state.frontlines)) {
    if (fl.order === 'entrench') continue;
    const targetSet = new Set(fl.targetProvinceIds);
    const ownFrontSet = new Set(fl.provinceIds);

    for (const aid of fl.assignedArmyIds) {
      const army = state.armies[aid];
      if (!army || army.inBattleId || army.path.length > 0) continue;
      const str = getArmyTotal(army.units);
      if (str < 2) continue;

      const curMp = provById.get(army.provinceId);
      if (!curMp) continue;

      if (fl.order === 'attack') {
        if (army.encircled && army.supply < 25) continue;
        // Prefer undefended or favorable adjacent target along this front
        const candidates = curMp.neighbors
          .filter((nb) => targetSet.has(nb) && canEnterProvince(state, fl.countryId, nb))
          .map((nb) => {
            const defStr = Object.values(state.armies)
              .filter((a) => a.provinceId === nb && getRelation(state.relations, fl.countryId, a.countryId).atWar)
              .reduce((s, a) => s + getArmyTotal(a.units), 0);
            return { nb, defStr };
          })
          .filter((c) => c.defStr === 0 || str >= c.defStr * 0.85)
          .sort((a, b) => a.defStr - b.defStr);

        let chosenTarget: string | null = candidates[0]?.nb || null;
        if (!chosenTarget) {
          // If assigned army is behind the front (or facing heavy garrison), march toward nearest reachable front/target province
          const stagingProvs = [...fl.targetProvinceIds, ...fl.provinceIds].filter((pid) => pid !== army.provinceId);
          for (const pid of stagingProvs) {
            if (!canEnterProvince(state, fl.countryId, pid)) continue;
            const path = findProvincePath(state, mapData, fl.countryId, army.provinceId, pid);
            if (path && path.length > 0) {
              chosenTarget = pid;
              army.path = path;
              army.moveProgress = 0;
              break;
            }
          }
        } else {
          const path = findProvincePath(state, mapData, fl.countryId, army.provinceId, chosenTarget);
          if (path && path.length > 0) {
            army.path = path;
            army.moveProgress = 0;
          }
        }
      } else if (fl.order === 'defend') {
        // Reinforce adjacent frontline battle if needed
        const battleNb = curMp.neighbors.find((nb) =>
          ownFrontSet.has(nb) &&
          Object.values(state.battles).some(
            (b) => b.provinceId === nb && b.defenderCountryId === fl.countryId
          )
        );
        if (battleNb && str >= 4) {
          const path = findProvincePath(state, mapData, fl.countryId, army.provinceId, battleNb);
          if (path && path.length > 0) {
            army.path = path;
            army.moveProgress = 0;
          }
        }
      } else if (fl.order === 'retreat') {
        // Pull back away from war border into safe friendly interior if currently exposed on front edge
        if (ownFrontSet.has(army.provinceId) || targetSet.has(army.provinceId)) {
          const safeInterior = curMp.neighbors.find(
            (nb) =>
              state.provinces[nb]?.controllerId === fl.countryId &&
              !ownFrontSet.has(nb) &&
              !targetSet.has(nb)
          );
          const fallback =
            safeInterior ||
            curMp.neighbors.find(
              (nb) => state.provinces[nb]?.controllerId === fl.countryId && !targetSet.has(nb)
            );
          if (fallback) {
            const path = findProvincePath(state, mapData, fl.countryId, army.provinceId, fallback);
            if (path && path.length > 0) {
              army.path = path;
              army.moveProgress = 0;
            }
          }
        }
      }
    }
  }
}

function checkVictory(state: GameState, mapData: MapDataStatic) {
  const totalLand = mapData.provinces.length;
  if (totalLand === 0) return;

  const counts: Record<string, number> = {};
  const empireCounts: Record<string, number> = {};
  for (const p of Object.values(state.provinces)) {
    counts[p.controllerId] = (counts[p.controllerId] || 0) + 1;
    const ownerNode = state.countries[p.controllerId];
    const effective =
      ownerNode?.vassalOfId && !state.countries[ownerNode.vassalOfId]?.eliminated
        ? ownerNode.vassalOfId
        : p.controllerId;
    empireCounts[effective] = (empireCounts[effective] || 0) + 1;
  }

  const threshold = state.victoryThreshold;
  const activeCountries = Object.keys(counts).filter((cid) => counts[cid] > 0);
  const visited = new Set<string>();

  for (const cid of activeCountries) {
    const pct = ((empireCounts[cid] || 0) / totalLand) * 100;
    if (pct >= threshold) {
      state.victory = buildVictorySummary(state, totalLand, counts, 'country', [cid], pct);
      state.paused = true;
      return;
    }

    if (visited.has(cid)) continue;
    const component: string[] = [];
    const q = [cid];
    visited.add(cid);
    while (q.length > 0) {
      const cur = q.shift()!;
      component.push(cur);
      for (const other of activeCountries) {
        if (visited.has(other)) continue;
        const rel = getRelation(state.relations, cur, other);
        if (rel.allied) {
          visited.add(other);
          q.push(other);
        }
      }
    }

    if (component.length > 1) {
      const sumProvs = component.reduce((s, id) => s + (counts[id] || 0), 0);
      const coalitionPct = (sumProvs / totalLand) * 100;
      if (coalitionPct >= threshold) {
        state.victory = buildVictorySummary(state, totalLand, counts, 'coalition', component, coalitionPct);
        state.paused = true;
        return;
      }
    }
  }
}

function buildVictorySummary(
  state: GameState,
  totalLand: number,
  counts: Record<string, number>,
  winnerType: 'country' | 'coalition',
  winnerIds: string[],
  controlPercent: number
): VictorySummary {
  const rankings = Object.values(state.countries)
    .map((c) => {
      const provs = counts[c.id] || 0;
      const disp = getCountryDisplay(state, c.id);
      return {
        countryId: c.id,
        name: disp.name,
        color: disp.color,
        provinces: provs,
        controlPercent: +((provs / totalLand) * 100).toFixed(1),
        casualtiesInflicted: c.totalCasualtiesInflicted,
        casualtiesTaken: c.totalCasualtiesTaken,
        isHuman: c.isHuman,
      };
    })
    .filter((r) => r.provinces > 0 || r.isHuman)
    .sort((a, b) => b.provinces - a.provinces)
    .slice(0, 12);

  return {
    winnerType,
    winnerIds,
    winnerNames: winnerIds.map((id) => getCountryDisplay(state, id).name),
    controlPercent: +controlPercent.toFixed(1),
    thresholdPercent: state.victoryThreshold,
    day: state.day,
    rankings,
  };
}

function initiateWarAndCallAllies(
  state: GameState,
  aggressorId: string,
  defenderId: string
) {
  const key = relationKey(aggressorId, defenderId);
  const rel = state.relations[key] || {
    countryA: aggressorId < defenderId ? aggressorId : defenderId,
    countryB: aggressorId < defenderId ? defenderId : aggressorId,
    opinion: -100,
    atWar: false,
    allied: false,
    nonAggression: false,
  };
  rel.atWar = true;
  rel.allied = false;
  rel.defensivePact = false;
  rel.nonAggression = false;
  rel.tradeAgreement = false;
  rel.militaryAccessAB = false;
  rel.militaryAccessBA = false;
  rel.opinion = -100;
  rel.warStartDay = state.day;
  state.relations[key] = rel;

  // Auto call-to-arms: defender's allies, defensive pact partners, guarantors, and vassals; plus aggressor's vassals
  const defenderAllies = new Set<string>();
  for (const r of Object.values(state.relations)) {
    if (r.countryA !== defenderId && r.countryB !== defenderId) continue;
    const thirdId = r.countryA === defenderId ? r.countryB : r.countryA;
    if (thirdId === aggressorId) continue;
    const third = state.countries[thirdId];
    if (!third || third.eliminated) continue;
    const thirdGuaranteedDef =
      (r.countryA === defenderId && r.guaranteedByB) ||
      (r.countryB === defenderId && r.guaranteedByA);
    if (r.allied || r.defensivePact || thirdGuaranteedDef || third.vassalOfId === defenderId) {
      if (!getRelation(state.relations, aggressorId, thirdId).allied && third.vassalOfId !== aggressorId) {
        defenderAllies.add(thirdId);
      }
    }
  }

  for (const allyId of defenderAllies) {
    const k2 = relationKey(aggressorId, allyId);
    const r2 = state.relations[k2] || {
      countryA: aggressorId < allyId ? aggressorId : allyId,
      countryB: aggressorId < allyId ? allyId : aggressorId,
      opinion: -70,
      atWar: false,
      allied: false,
      nonAggression: false,
    };
    if (!r2.atWar) {
      r2.atWar = true;
      r2.allied = false;
      r2.defensivePact = false;
      r2.nonAggression = false;
      r2.tradeAgreement = false;
      r2.opinion = Math.min(-60, r2.opinion - 50);
      r2.warStartDay = state.day;
      state.relations[k2] = r2;
    }
  }

  // Aggressor's vassals join aggressor's war against defender
  for (const v of Object.values(state.countries)) {
    if (!v.eliminated && v.vassalOfId === aggressorId && v.id !== defenderId) {
      const k3 = relationKey(v.id, defenderId);
      const r3 = state.relations[k3] || {
        countryA: v.id < defenderId ? v.id : defenderId,
        countryB: v.id < defenderId ? defenderId : v.id,
        opinion: -80,
        atWar: false,
        allied: false,
        nonAggression: false,
      };
      r3.atWar = true;
      r3.allied = false;
      r3.nonAggression = false;
      r3.warStartDay = state.day;
      state.relations[k3] = r3;
    }
  }

  if (defenderAllies.size > 0) {
    const names = [...defenderAllies].map((id) => getCountryDisplay(state, id).name).join(', ');
    state.notifications.unshift({
      id: `notif_cta_${Date.now()}_${Math.random()}`,
      day: state.day,
      type: 'war',
      title: 'İttifak Çağrısı Tetiklendi!',
      message: `${getCountryDisplay(state, defenderId).name} savunma paktı/müttefikleri savaşa katıldı: ${names}.`,
    });
  }
}

export function applyClientAction(
  state: GameState,
  mapData: MapDataStatic,
  countryId: string,
  action: ClientAction
) {
  const country = state.countries[countryId];
  if (!country || country.eliminated) return;

  switch (action.type) {
    case 'RECRUIT_UNIT': {
      if (country.demilitarizedUntilDay && state.day < country.demilitarizedUntilDay) return;
      const spec = LAND_UNITS[action.unitType];
      if (!spec) return;
      if (spec.requiredTech && !country.researchedTechs.includes(spec.requiredTech)) return;
      const amount = Math.max(1, Math.min(50, Math.floor(action.amount || 1)));
      const totalMoney = spec.moneyCost * amount;
      const totalManpower = spec.manpowerCost * amount;
      if (country.money < totalMoney || country.manpower < totalManpower) return;

      let hasStock = true;
      for (const [eq, amt] of Object.entries(spec.equipmentCost)) {
        if ((country.stockpiles[eq as ProductionItemType] || 0) < (amt as number) * amount) {
          hasStock = false;
        }
      }
      if (hasStock) {
        for (const [eq, amt] of Object.entries(spec.equipmentCost)) {
          country.stockpiles[eq as ProductionItemType] -= (amt as number) * amount;
        }
      }

      country.money -= totalMoney;
      country.manpower -= totalManpower;

      const ownedProvs = Object.values(state.provinces).filter((p) => p.controllerId === countryId);
      const dispCap = getCountryDisplay(state, countryId).capitalProvinceId;
      const targetProv =
        (action.provinceId &&
          state.provinces[action.provinceId]?.controllerId === countryId &&
          action.provinceId) ||
        (country.recruitProvinceId &&
          state.provinces[country.recruitProvinceId]?.controllerId === countryId &&
          country.recruitProvinceId) ||
        ownedProvs.find((p) => p.id === dispCap)?.id ||
        ownedProvs[0]?.id;

      if (!targetProv) return;
      const extraDays = amount >= 10 ? 2 : amount >= 5 ? 1 : 0;
      const trainDays = (hasStock ? spec.trainDays : spec.trainDays + 3) + extraDays;
      country.trainingQueue.push({
        id: `trn_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        unitType: action.unitType,
        targetProvinceId: targetProv,
        daysRemaining: trainDays,
        totalDays: trainDays,
        amount,
      });
      break;
    }

    case 'SET_RECRUIT_PROVINCE': {
      const prov = state.provinces[action.provinceId];
      if (!prov || prov.controllerId !== countryId) return;
      country.recruitProvinceId = action.provinceId;
      break;
    }

    case 'BUY_MANPOWER_CAMPAIGN': {
      if (country.money < 12000) return;
      country.money -= 12000;
      country.manpower = Math.min(country.maxManpower, country.manpower + 10000);
      break;
    }

    case 'BUILD_STRUCTURE': {
      const prov = state.provinces[action.provinceId];
      const mp = mapData.provinces.find((p) => p.id === action.provinceId);
      const spec = BUILDINGS[action.buildingType];
      if (!prov || !mp || !spec) return;
      if (prov.controllerId !== countryId) return;
      if (spec.requiresPort && !mp.isPort) return;
      if (spec.requiredTech && !country.researchedTechs.includes(spec.requiredTech)) return;

      const queuedCount = prov.constructions.filter((c) => c.buildingType === action.buildingType).length;
      if (prov.buildings[action.buildingType] + queuedCount >= spec.maxPerProvince) return;
      if (country.money < spec.cost) return;

      country.money -= spec.cost;
      prov.constructions.push({
        id: `bld_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        buildingType: action.buildingType,
        daysRemaining: spec.buildDays,
        totalDays: spec.buildDays,
      });
      break;
    }

    case 'SET_PRODUCTION_ALLOCATION': {
      const item = PRODUCTION_ITEMS.find((i) => i.id === action.item);
      if (!item) return;
      if (item.requiredTech && !country.researchedTechs.includes(item.requiredTech)) return;
      country.productionAllocations[action.item] = Math.max(0, Math.min(20, Math.round(action.factories)));
      recalculateAllCountryEconomies(state, mapData);
      break;
    }

    case 'START_RESEARCH': {
      const tech = TECH_TREE.find((t) => t.id === action.techId);
      if (!tech) return;
      if (country.researchedTechs.includes(tech.id)) return;
      if (country.activeResearch.some((r) => r.techId === tech.id)) return;
      if (country.activeResearch.length >= country.maxResearchSlots) return;
      if (!tech.prerequisites.every((p) => country.researchedTechs.includes(p))) return;
      if (country.money < tech.cost) return;

      country.money -= tech.cost;
      country.activeResearch.push({
        techId: tech.id,
        daysRemaining: tech.days,
        totalDays: tech.days,
      });
      break;
    }

    case 'UNLOCK_COMMANDER': {
      const cmdState = country.commanders[action.commanderId];
      if (!cmdState || cmdState.unlocked) return;
      const list = getCommandersForCountry(countryId, COUNTRIES[countryId]?.region);
      const cmdSpec = list.find((c) => c.id === action.commanderId);
      if (!cmdSpec) return;
      if (country.diplomacyPoints < cmdSpec.unlockCost) return;

      country.diplomacyPoints -= cmdSpec.unlockCost;
      cmdState.unlocked = true;
      break;
    }

    case 'ASSIGN_COMMANDER': {
      const cmdState = country.commanders[action.commanderId];
      if (!cmdState || !cmdState.unlocked) return;

      if (cmdState.assignedArmyId && state.armies[cmdState.assignedArmyId]) {
        state.armies[cmdState.assignedArmyId].commanderId = null;
      }
      cmdState.assignedArmyId = null;

      if (action.armyId) {
        const army = state.armies[action.armyId];
        if (!army || army.countryId !== countryId) return;
        if (army.commanderId && country.commanders[army.commanderId]) {
          country.commanders[army.commanderId].assignedArmyId = null;
        }
        army.commanderId = action.armyId ? action.commanderId : null;
        cmdState.assignedArmyId = army.id;
      }
      break;
    }

    case 'SWITCH_IDEOLOGY': {
      if (country.ideology === action.ideology) return;
      const spec = IDEOLOGY_DETAILS[action.ideology];
      const hasDiscount = country.completedFocuses.some(
        (fid) => FOCUS_TREE.find((f) => f.id === fid)?.effects.ideologyDiscount === action.ideology
      );
      const moneyCost = hasDiscount ? Math.round(spec.switchCostMoney * 0.5) : spec.switchCostMoney;
      const dipCost = hasDiscount ? Math.round(spec.switchCostDiplomacy * 0.5) : spec.switchCostDiplomacy;

      if (country.money < moneyCost || country.diplomacyPoints < dipCost) return;
      country.money -= moneyCost;
      country.diplomacyPoints -= dipCost;
      country.ideology = action.ideology;
      recalculateAllCountryEconomies(state, mapData);
      break;
    }

    case 'COMPLETE_FOCUS': {
      const focus = FOCUS_TREE.find((f) => f.id === action.focusId);
      if (!focus || country.completedFocuses.includes(focus.id)) return;
      if (!focus.prerequisites.every((p) => country.completedFocuses.includes(p))) return;
      if (country.diplomacyPoints < focus.costDiplomacy) return;

      country.diplomacyPoints -= focus.costDiplomacy;
      country.completedFocuses.push(focus.id);
      recalculateAllCountryEconomies(state, mapData);
      break;
    }

    case 'UPDATE_POLICIES': {
      const p = action.policies;
      const validLevels: PolicyLevel[] = ['low', 'medium', 'high'];
      const validLaws: ConscriptionLaw[] = ['volunteer', 'limited', 'extensive', 'all_adults'];
      if (p.taxRate && validLevels.includes(p.taxRate)) country.policies.taxRate = p.taxRate;
      if (p.defenseBudget && validLevels.includes(p.defenseBudget)) country.policies.defenseBudget = p.defenseBudget;
      if (p.educationInvestment && validLevels.includes(p.educationInvestment)) country.policies.educationInvestment = p.educationInvestment;
      if (p.infraInvestment && validLevels.includes(p.infraInvestment)) country.policies.infraInvestment = p.infraInvestment;
      if (p.conscriptionLaw && validLaws.includes(p.conscriptionLaw)) country.policies.conscriptionLaw = p.conscriptionLaw;
      recalculateAllCountryEconomies(state, mapData);
      break;
    }

    case 'PAY_DEBT': {
      const payAmt = Math.min(country.money, country.macro.debt, Math.max(0, Math.round(action.amount || 0)));
      if (payAmt <= 0) return;
      country.money -= payAmt;
      country.macro.debt -= payAmt;
      country.macro.inflation = Math.max(0.5, +(country.macro.inflation - Math.min(1.5, payAmt / 12000)).toFixed(2));
      if (country.macro.bankrupt && country.macro.debt < Math.max(10000, country.macro.gdp * 0.6)) {
        country.macro.bankrupt = false;
      }
      recalculateAllCountryEconomies(state, mapData);
      break;
    }

    case 'POLITICAL_DECISION': {
      const spec = POLITICAL_DECISIONS.find((d) => d.id === action.decisionId);
      if (!spec) return;
      const evalRes = evaluatePoliticalDecision(state, countryId, spec);
      if (!evalRes.canExecute) return;

      country.politics.politicalPower = Math.max(
        0,
        +((country.politics.politicalPower ?? 35) - evalRes.scaledPpCost).toFixed(1)
      );
      country.money = Math.max(0, country.money - evalRes.scaledMoneyCost);
      country.diplomacyPoints = Math.max(0, +(country.diplomacyPoints - evalRes.scaledDpCost).toFixed(1));
      country.politics.decisionCooldowns[spec.id] = spec.cooldownDays;
      if (!country.politics.decisionUses) country.politics.decisionUses = {};
      country.politics.decisionUses[spec.id] = evalRes.uses + 1;

      const s = evalRes.effectScale;
      const ownArmies = Object.values(state.armies).filter((a) => a.countryId === countryId);
      const ownOccupiedProvs = Object.values(state.provinces).filter(
        (p) => p.controllerId === countryId && p.ownerId !== countryId
      );
      const homelandOccupiedProvs = Object.values(state.provinces).filter(
        (p) => p.ownerId === countryId && p.controllerId !== countryId
      );

      switch (spec.id) {
        case 'anti_inflation_package':
          country.macro.inflation = Math.max(0.5, +(country.macro.inflation - 3.2 * s).toFixed(2));
          country.politics.stability = Math.min(100, +(country.politics.stability + 4 * s).toFixed(1));
          country.macro.gdp = Math.max(100, Math.round(country.macro.gdp * 0.988));
          country.society.happiness = Math.max(5, +(country.society.happiness - 2).toFixed(1));
          break;
        case 'public_works':
          country.macro.unemployment = Math.max(1.5, +(country.macro.unemployment - 2.8 * s).toFixed(2));
          country.society.livingStandard = Math.min(100, +(country.society.livingStandard + 5 * s).toFixed(1));
          country.society.happiness = Math.min(100, +(country.society.happiness + 5 * s).toFixed(1));
          country.macro.inflation = Math.min(45, +(country.macro.inflation + 0.9).toFixed(2));
          break;
        case 'industrial_subsidy':
          country.resources.iron = Math.min(5000, +(country.resources.iron + 60 * s).toFixed(1));
          country.resources.oil = Math.min(5000, +(country.resources.oil + 45 * s).toFixed(1));
          country.macro.gdp = Math.round(country.macro.gdp * (1 + 0.025 * s));
          country.macro.inflation = Math.min(45, +(country.macro.inflation + 1.1).toFixed(2));
          country.macro.debt += 2500;
          break;
        case 'war_bonds':
          country.money += Math.round(14000 * s);
          country.macro.debt += 8500;
          country.politics.rulingSupport = Math.max(10, +(country.politics.rulingSupport - 4).toFixed(1));
          country.macro.inflation = Math.min(45, +(country.macro.inflation + 1.2).toFixed(2));
          break;
        case 'austerity_budget':
          country.macro.debt = Math.max(0, country.macro.debt - Math.round(8000 * s));
          country.macro.inflation = Math.max(0.5, +(country.macro.inflation - 2.0 * s).toFixed(2));
          country.society.happiness = Math.max(5, +(country.society.happiness - 7).toFixed(1));
          country.society.livingStandard = Math.max(10, +(country.society.livingStandard - 4).toFixed(1));
          country.politics.rulingSupport = Math.max(10, +(country.politics.rulingSupport - 5).toFixed(1));
          break;
        case 'trade_fair':
          country.money += Math.round(7500 * s);
          country.macro.gdp = Math.round(country.macro.gdp * (1 + 0.03 * s));
          country.macro.unemployment = Math.max(1.5, +(country.macro.unemployment - 1.5 * s).toFixed(2));
          country.resources.food = Math.max(0, +(country.resources.food - 25).toFixed(1));
          break;
        case 'secret_diplomatic_mission':
          country.diplomacyPoints = Math.min(
            country.maxDiplomacyPoints || 250,
            +(country.diplomacyPoints + 22 * s).toFixed(1)
          );
          for (const rel of Object.values(state.relations)) {
            if ((rel.countryA === countryId || rel.countryB === countryId) && !rel.atWar) {
              rel.opinion = Math.min(100, rel.opinion + Math.round(8 * s));
            }
          }
          country.politics.rulingSupport = Math.max(10, +(country.politics.rulingSupport - 2).toFixed(1));
          break;
        case 'emergency_mobilization':
          country.manpower = Math.min(country.maxManpower, country.manpower + Math.round(18000 * s));
          for (const a of ownArmies) {
            a.readiness = Math.min(100, Math.round((a.readiness ?? 85) + 8 * s));
          }
          country.society.warWeariness = Math.min(100, +(country.society.warWeariness + 8).toFixed(1));
          country.society.happiness = Math.max(5, +(country.society.happiness - 6).toFixed(1));
          break;
        case 'military_parade':
          country.politics.rulingSupport = Math.min(100, +(country.politics.rulingSupport + 6 * s).toFixed(1));
          country.politics.stability = Math.min(100, +(country.politics.stability + 3 * s).toFixed(1));
          for (const a of ownArmies) {
            a.morale = Math.min(100, +(a.morale + 8 * s).toFixed(1));
          }
          country.resources.oil = Math.max(0, +(country.resources.oil - 25).toFixed(1));
          country.macro.inflation = Math.min(45, +(country.macro.inflation + 0.6).toFixed(2));
          break;
        case 'officer_academy':
          for (const a of ownArmies) {
            a.experience = Math.min(100, +(a.experience + 8 * s).toFixed(1));
            a.readiness = Math.min(100, Math.round((a.readiness ?? 85) + 6 * s));
          }
          country.society.education = Math.min(100, +(country.society.education + 2 * s).toFixed(1));
          country.manpower = Math.max(0, country.manpower - 2000);
          break;
        case 'civic_festival':
          country.society.happiness = Math.min(100, +(country.society.happiness + 8 * s).toFixed(1));
          country.society.warWeariness = Math.max(0, +(country.society.warWeariness - 6 * s).toFixed(1));
          country.politics.stability = Math.min(100, +(country.politics.stability + 4 * s).toFixed(1));
          country.resources.food = Math.max(0, +(country.resources.food - 35).toFixed(1));
          country.macro.inflation = Math.min(45, +(country.macro.inflation + 0.7).toFixed(2));
          break;
        case 'rationing_decree':
          country.resources.food = Math.min(5000, +(country.resources.food + 85 * s).toFixed(1));
          country.resources.oil = Math.min(5000, +(country.resources.oil + 40 * s).toFixed(1));
          country.society.happiness = Math.max(5, +(country.society.happiness - 7).toFixed(1));
          country.society.livingStandard = Math.max(10, +(country.society.livingStandard - 5).toFixed(1));
          country.politics.rulingSupport = Math.max(10, +(country.politics.rulingSupport - 4).toFixed(1));
          break;
        case 'university_grant':
          country.society.education = Math.min(100, +(country.society.education + 10).toFixed(1));
          country.society.livingStandard = Math.min(100, +(country.society.livingStandard + 6).toFixed(1));
          for (const ar of country.activeResearch) {
            ar.daysRemaining = Math.max(1, ar.daysRemaining - 3);
          }
          country.macro.debt += 2000;
          country.politics.rulingSupport = Math.max(10, +(country.politics.rulingSupport - 3).toFixed(1));
          break;
        case 'propaganda_broadcast':
          country.politics.rulingSupport = Math.min(100, +(country.politics.rulingSupport + 9 * s).toFixed(1));
          country.politics.stability = Math.min(100, +(country.politics.stability + 4 * s).toFixed(1));
          country.society.warWeariness = Math.max(0, +(country.society.warWeariness - 4 * s).toFixed(1));
          country.society.education = Math.max(15, +(country.society.education - 1.5).toFixed(1));
          country.diplomacyPoints = Math.max(0, +(country.diplomacyPoints - 4).toFixed(1));
          break;
        case 'opposition_crackdown':
          country.politics.rulingSupport = Math.min(100, +(country.politics.rulingSupport + 14 * s).toFixed(1));
          country.politics.stability = Math.min(100, +(country.politics.stability + 6 * s).toFixed(1));
          country.society.happiness = Math.max(5, +(country.society.happiness - 9).toFixed(1));
          country.diplomacyPoints = Math.max(0, +(country.diplomacyPoints - 12).toFixed(1));
          break;
        case 'national_emergency_act':
          country.politics.stability = Math.min(100, +(country.politics.stability + 15).toFixed(1));
          country.society.warWeariness = Math.max(0, +(country.society.warWeariness - 14).toFixed(1));
          country.politics.rulingSupport = Math.min(100, +(country.politics.rulingSupport + 10).toFixed(1));
          country.society.livingStandard = Math.max(10, +(country.society.livingStandard - 6).toFixed(1));
          break;
        case 'war_exhaustion_relief':
          country.society.warWeariness = Math.max(0, +(country.society.warWeariness - 12 * s).toFixed(1));
          country.society.happiness = Math.min(100, +(country.society.happiness + 7 * s).toFixed(1));
          country.politics.stability = Math.min(100, +(country.politics.stability + 4 * s).toFixed(1));
          country.macro.debt += 3000;
          country.macro.inflation = Math.min(45, +(country.macro.inflation + 1.1).toFixed(2));
          break;
        case 'peace_demonstration_concession':
          country.society.warWeariness = Math.max(0, +(country.society.warWeariness - 16 * s).toFixed(1));
          country.politics.stability = Math.min(100, +(country.politics.stability + 7 * s).toFixed(1));
          country.society.happiness = Math.min(100, +(country.society.happiness + 5 * s).toFixed(1));
          country.politics.rulingSupport = Math.max(10, +(country.politics.rulingSupport - 8).toFixed(1));
          for (const a of ownArmies) {
            a.readiness = Math.max(20, Math.round((a.readiness ?? 85) - 6));
          }
          break;
        case 'total_war_propaganda':
          for (const a of ownArmies) {
            a.morale = Math.min(100, +(a.morale + 10 * s).toFixed(1));
          }
          country.manpower = Math.min(country.maxManpower, country.manpower + Math.round(10000 * s));
          country.politics.rulingSupport = Math.min(100, +(country.politics.rulingSupport + 6 * s).toFixed(1));
          country.society.warWeariness = Math.min(100, +(country.society.warWeariness + 6).toFixed(1));
          country.society.happiness = Math.max(5, +(country.society.happiness - 7).toFixed(1));
          country.diplomacyPoints = Math.max(0, +(country.diplomacyPoints - 8).toFixed(1));
          break;
        case 'occupation_martial_law':
          for (const p of ownOccupiedProvs) {
            p.resistance = Math.max(0, +((p.resistance || 0) - 16 * s).toFixed(1));
          }
          country.politics.stability = Math.min(100, +(country.politics.stability + 2 * s).toFixed(1));
          country.society.warWeariness = Math.min(100, +(country.society.warWeariness + 5).toFixed(1));
          country.society.happiness = Math.max(5, +(country.society.happiness - 4).toFixed(1));
          country.diplomacyPoints = Math.max(0, +(country.diplomacyPoints - 10).toFixed(1));
          break;
        case 'collaboration_administration':
          for (const p of ownOccupiedProvs) {
            p.resistance = Math.max(0, +((p.resistance || 0) - 10 * s).toFixed(1));
          }
          country.politics.stability = Math.min(100, +(country.politics.stability + 3 * s).toFixed(1));
          country.money += Math.round(2500 * s);
          country.politics.rulingSupport = Math.max(10, +(country.politics.rulingSupport - 6).toFixed(1));
          break;
        case 'occupied_resource_requisition':
          country.resources.iron = Math.min(5000, +(country.resources.iron + 75 * s).toFixed(1));
          country.resources.oil = Math.min(5000, +(country.resources.oil + 55 * s).toFixed(1));
          country.resources.food = Math.min(5000, +(country.resources.food + 65 * s).toFixed(1));
          country.money += Math.round(6500 * s);
          for (const p of ownOccupiedProvs) {
            p.resistance = Math.min(100, +((p.resistance || 0) + 16).toFixed(1));
          }
          country.politics.stability = Math.max(5, +(country.politics.stability - 4).toFixed(1));
          country.diplomacyPoints = Math.max(0, +(country.diplomacyPoints - 12).toFixed(1));
          break;
        case 'exile_resistance_network':
          for (const p of homelandOccupiedProvs) {
            p.resistance = Math.min(100, +((p.resistance || 0) + 22 * s).toFixed(1));
          }
          country.diplomacyPoints = Math.min(
            country.maxDiplomacyPoints || 250,
            +(country.diplomacyPoints + 16 * s).toFixed(1)
          );
          country.society.warWeariness = Math.min(100, +(country.society.warWeariness + 6).toFixed(1));
          country.politics.stability = Math.max(5, +(country.politics.stability - 4).toFixed(1));
          break;
        case 'allied_exile_charter':
          country.money += Math.round(12000 * s);
          country.manpower = Math.min(country.maxManpower, country.manpower + Math.round(8000 * s));
          country.politics.stability = Math.min(100, +(country.politics.stability + 8 * s).toFixed(1));
          country.macro.inflation = Math.min(45, +(country.macro.inflation + 1.5).toFixed(2));
          country.society.livingStandard = Math.max(10, +(country.society.livingStandard - 4).toFixed(1));
          country.macro.debt += 3000;
          break;
        case 'strategic_stockpile_release':
          country.resources.iron = Math.max(0, +(country.resources.iron - 40).toFixed(1));
          country.resources.oil = Math.max(0, +(country.resources.oil - 30).toFixed(1));
          country.money += Math.round(11000 * s);
          country.macro.inflation = Math.max(0.5, +(country.macro.inflation - 1.8 * s).toFixed(2));
          country.politics.stability = Math.max(5, +(country.politics.stability - 2).toFixed(1));
          break;
        case 'mercantile_convoy_subsidy':
          country.money += Math.round(8000 * s);
          country.macro.gdp = Math.round(country.macro.gdp * (1 + 0.025 * s));
          country.diplomacyPoints = Math.min(
            country.maxDiplomacyPoints || 250,
            +(country.diplomacyPoints + 6 * s).toFixed(1)
          );
          country.resources.oil = Math.max(0, +(country.resources.oil - 30).toFixed(1));
          country.macro.inflation = Math.min(45, +(country.macro.inflation + 0.9).toFixed(2));
          country.macro.debt += 2000;
          break;
        case 'currency_stabilization':
          country.macro.inflation = Math.max(0.5, +(country.macro.inflation - 4.8 * s).toFixed(2));
          country.politics.stability = Math.min(100, +(country.politics.stability + 5 * s).toFixed(1));
          country.macro.unemployment = Math.min(35, +(country.macro.unemployment + 2.2).toFixed(2));
          country.society.happiness = Math.max(5, +(country.society.happiness - 4).toFixed(1));
          break;
        case 'wartime_price_controls':
          country.macro.inflation = Math.max(0.5, +(country.macro.inflation - 2.8 * s).toFixed(2));
          country.resources.food = Math.min(5000, +(country.resources.food + 40 * s).toFixed(1));
          country.society.happiness = Math.min(100, +(country.society.happiness + 3 * s).toFixed(1));
          country.politics.rulingSupport = Math.max(10, +(country.politics.rulingSupport - 5).toFixed(1));
          country.macro.gdp = Math.max(100, Math.round(country.macro.gdp * 0.985));
          country.macro.unemployment = Math.min(35, +(country.macro.unemployment + 1.2).toFixed(2));
          break;
      }

      if (spec.eventChain) {
        if (!country.politics.pendingEvents) country.politics.pendingEvents = [];
        country.politics.pendingEvents.push({
          id: `pev_${spec.id}_${state.day}_${Math.random().toString(36).slice(2, 5)}`,
          decisionId: spec.id,
          title: spec.eventChain.title,
          createdDay: state.day,
          triggerDay: state.day + spec.eventChain.delayDays,
        });
      }

      recalculateAllCountryEconomies(state, mapData);
      break;
    }

    case 'DIPLOMACY_ACTION': {
      const target = state.countries[action.targetCountryId];
      if (!target || target.eliminated || action.targetCountryId === countryId) return;
      const key = relationKey(countryId, action.targetCountryId);
      const rel = state.relations[key] || {
        countryA: countryId < action.targetCountryId ? countryId : action.targetCountryId,
        countryB: countryId < action.targetCountryId ? action.targetCountryId : countryId,
        opinion: 0,
        atWar: false,
        allied: false,
        nonAggression: false,
      };
      state.relations[key] = rel;
      const isCountryA = rel.countryA === countryId;
      const cooldownKey = `${action.action}_${action.targetCountryId}`;

      if ((country.diplomacyCooldowns[cooldownKey] || 0) > 0) return;

      const dpCost = getDiplomacyActionCost(action.action);

      if (action.action === 'declare_war') {
        if (country.vassalOfId === action.targetCountryId || target.vassalOfId === countryId) return;
        if (rel.truceUntilDay && state.day < rel.truceUntilDay) return;
        const hasClaim = isCountryA ? rel.claimAB : rel.claimBA;
        const warCost = hasClaim ? Math.round(dpCost * 0.5) : dpCost;
        if (rel.atWar || country.diplomacyPoints < warCost) return;
        country.diplomacyPoints -= warCost;
        initiateWarAndCallAllies(state, countryId, action.targetCountryId);
        state.frontlines = computeFrontlinesForState(state, mapData);
        recalculateAllCountryEconomies(state, mapData);
        state.notifications.unshift({
          id: `notif_war_${Date.now()}_${Math.random()}`,
          day: state.day,
          type: 'war',
          title: 'Savaş İlanı!',
          message: `${getCountryDisplay(state, countryId).name} ülkesi ${getCountryDisplay(state, action.targetCountryId).name} ülkesine savaş ilan etti!`,
        });
        pushWorldNews(state, {
          category: 'war',
          headline: `${getCountryDisplay(state, countryId).name} — ${getCountryDisplay(state, action.targetCountryId).name} Savaşı Başladı`,
          detail: `${getCountryDisplay(state, countryId).name} resmen savaş ilan etti; sınır cepheleri harekete geçti.`,
          primaryCountryId: countryId,
          secondaryCountryId: action.targetCountryId,
        });
      } else if (action.action === 'release_vassal') {
        if (target.vassalOfId !== countryId) return;
        target.vassalOfId = null;
        rel.allied = false;
        recalculateAllCountryEconomies(state, mapData);
        state.notifications.unshift({
          id: `notif_vassal_free_${Date.now()}`,
          day: state.day,
          type: 'peace',
          title: 'Vasal Özgür Bırakıldı',
          message: `${getCountryDisplay(state, countryId).name}, ${getCountryDisplay(state, action.targetCountryId).name} devletinin bağımsızlığını tanıdı.`,
        });
      } else if (action.action === 'declare_independence') {
        if (country.vassalOfId !== action.targetCountryId) return;
        country.vassalOfId = null;
        initiateWarAndCallAllies(state, countryId, action.targetCountryId);
        state.frontlines = computeFrontlinesForState(state, mapData);
        recalculateAllCountryEconomies(state, mapData);
        state.notifications.unshift({
          id: `notif_indep_${Date.now()}`,
          day: state.day,
          type: 'war',
          title: 'Bağımsızlık Ayaklanması!',
          message: `${getCountryDisplay(state, countryId).name}, ${getCountryDisplay(state, action.targetCountryId).name} hakimiyetine karşı bağımsızlık ilan etti!`,
        });
      } else if (action.action === 'propose_peace') {
        if (!rel.atWar || country.diplomacyPoints < dpCost) return;
        country.diplomacyPoints -= dpCost;
        const quickTerms: PeaceTreatyTerms = {
          treatyType: 'white_peace',
          demandProvinceIds: [],
          cedeProvinceIds: [],
          vassalizeTarget: false,
          becomeVassal: false,
          demandMoney: 0,
          demandManpower: 0,
          truceDays: 35,
          includeAllies: true,
        };
        const evalRes = !target.isHuman
          ? calculatePeaceEvaluation(state, countryId, action.targetCountryId, quickTerms, mapData)
          : { willAiAccept: true };
        if (evalRes.willAiAccept) {
          executePeaceTreaty(state, mapData, countryId, action.targetCountryId, quickTerms);
        }
      } else if (action.action === 'form_alliance') {
        if (rel.atWar || rel.allied || country.diplomacyPoints < dpCost) return;
        if (country.diplomaticCapacityUsed >= country.diplomaticCapacityMax) return;
        const evalRes = !target.isHuman
          ? evaluateDiplomaticProposal(state, countryId, action.targetCountryId, 'form_alliance')
          : { accept: true };
        country.diplomacyPoints -= dpCost;
        country.diplomacyCooldowns[cooldownKey] = 8;
        if (evalRes.accept) {
          rel.allied = true;
          rel.defensivePact = true;
          rel.nonAggression = true;
          rel.opinion = Math.min(100, rel.opinion + 40);
          recalculateAllCountryEconomies(state, mapData);
          state.notifications.unshift({
            id: `notif_ally_${Date.now()}_${Math.random()}`,
            day: state.day,
            type: 'alliance',
            title: 'İttifak Kuruldu',
            message: `${getCountryDisplay(state, countryId).name} ve ${getCountryDisplay(state, action.targetCountryId).name} resmî müttefik oldu.`,
          });
          pushWorldNews(state, {
            category: 'diplomacy',
            headline: `${getCountryDisplay(state, countryId).name} ve ${getCountryDisplay(state, action.targetCountryId).name} İttifak Kurdu`,
            detail: 'İki başkent arasında resmî askerî ittifak ve ortak savunma anlaşması imzalandı.',
            primaryCountryId: countryId,
            secondaryCountryId: action.targetCountryId,
          });
        } else if (country.isHuman) {
          state.notifications.unshift({
            id: `notif_dip_rej_${Date.now()}_${Math.random()}`,
            day: state.day,
            type: 'info',
            title: `${getCountryDisplay(state, action.targetCountryId).name} İttifakı Reddetti`,
            message: 'İkili ilişkileri güçlendirin veya ticaret/savunma anlaşması deneyin.',
          });
        }
      } else if (action.action === 'break_alliance') {
        if (target.vassalOfId === countryId || country.vassalOfId === action.targetCountryId) return;
        if (country.diplomacyPoints >= dpCost) country.diplomacyPoints -= dpCost;
        rel.allied = false;
        rel.defensivePact = false;
        rel.opinion = Math.max(-100, rel.opinion - 40);
        pushWorldNews(state, {
          category: 'diplomacy',
          headline: `${getCountryDisplay(state, countryId).name} — ${getCountryDisplay(state, action.targetCountryId).name} İttifakı Bozuldu`,
          detail: 'Karşılıklı güvenlik paktı tek taraflı olarak feshedildi.',
          primaryCountryId: countryId,
          secondaryCountryId: action.targetCountryId,
        });
        recalculateAllCountryEconomies(state, mapData);
      } else if (action.action === 'non_aggression') {
        if (rel.atWar || rel.nonAggression || country.diplomacyPoints < dpCost) return;
        const evalRes = !target.isHuman
          ? evaluateDiplomaticProposal(state, countryId, action.targetCountryId, 'non_aggression')
          : { accept: true };
        country.diplomacyPoints -= dpCost;
        country.diplomacyCooldowns[cooldownKey] = 8;
        if (evalRes.accept) {
          rel.nonAggression = true;
          rel.opinion = Math.min(100, rel.opinion + 18);
          recalculateAllCountryEconomies(state, mapData);
        }
      } else if (action.action === 'defensive_pact') {
        if (rel.atWar || rel.defensivePact || country.diplomacyPoints < dpCost) return;
        if (country.diplomaticCapacityUsed >= country.diplomaticCapacityMax) return;
        const evalRes = !target.isHuman
          ? evaluateDiplomaticProposal(state, countryId, action.targetCountryId, 'defensive_pact')
          : { accept: true };
        country.diplomacyPoints -= dpCost;
        country.diplomacyCooldowns[cooldownKey] = 8;
        if (evalRes.accept) {
          rel.defensivePact = true;
          rel.nonAggression = true;
          rel.opinion = Math.min(100, rel.opinion + 24);
          recalculateAllCountryEconomies(state, mapData);
          if (country.isHuman) {
            state.notifications.unshift({
              id: `notif_def_${Date.now()}_${Math.random()}`,
              day: state.day,
              type: 'alliance',
              title: 'Savunma Paktı İmzalandı',
              message: `${getCountryDisplay(state, countryId).name} ve ${getCountryDisplay(state, action.targetCountryId).name} birbirinin toprak bütünlüğünü koruyacak.`,
            });
          }
        }
      } else if (action.action === 'guarantee') {
        if (rel.atWar || country.diplomacyPoints < dpCost) return;
        if (country.diplomaticCapacityUsed >= country.diplomaticCapacityMax) return;
        country.diplomacyPoints -= dpCost;
        if (isCountryA) rel.guaranteedByA = true;
        else rel.guaranteedByB = true;
        rel.opinion = Math.min(100, rel.opinion + 22);
        recalculateAllCountryEconomies(state, mapData);
      } else if (action.action === 'revoke_guarantee') {
        if (isCountryA) rel.guaranteedByA = false;
        else rel.guaranteedByB = false;
        rel.opinion = Math.max(-100, rel.opinion - 18);
        recalculateAllCountryEconomies(state, mapData);
      } else if (action.action === 'military_access') {
        if (rel.atWar || country.diplomacyPoints < dpCost) return;
        const evalRes = !target.isHuman
          ? evaluateDiplomaticProposal(state, countryId, action.targetCountryId, 'military_access')
          : { accept: true };
        country.diplomacyPoints -= dpCost;
        country.diplomacyCooldowns[cooldownKey] = 8;
        if (evalRes.accept) {
          rel.militaryAccessAB = true;
          rel.militaryAccessBA = true;
          rel.opinion = Math.min(100, rel.opinion + 10);
          recalculateAllCountryEconomies(state, mapData);
        }
      } else if (action.action === 'trade_agreement') {
        if (rel.atWar || rel.tradeAgreement || country.diplomacyPoints < dpCost) return;
        if (country.diplomaticCapacityUsed >= country.diplomaticCapacityMax) return;
        const evalRes = !target.isHuman
          ? evaluateDiplomaticProposal(state, countryId, action.targetCountryId, 'trade_agreement')
          : { accept: true };
        country.diplomacyPoints -= dpCost;
        country.diplomacyCooldowns[cooldownKey] = 8;
        if (evalRes.accept) {
          rel.tradeAgreement = true;
          rel.opinion = Math.min(100, rel.opinion + 16);
          recalculateAllCountryEconomies(state, mapData);
          if (country.isHuman) {
            state.notifications.unshift({
              id: `notif_trade_${Date.now()}_${Math.random()}`,
              day: state.day,
              type: 'info',
              title: 'Ticaret Anlaşması İmzalandı',
              message: `${getCountryDisplay(state, action.targetCountryId).name} ile günlük ticaret ve hammadde akışı başladı.`,
            });
          }
        }
      } else if (action.action === 'improve_relations') {
        if (rel.atWar || country.diplomacyPoints < dpCost) return;
        country.diplomacyPoints -= dpCost;
        country.diplomacyCooldowns[cooldownKey] = 10;
        rel.opinion = Math.min(100, rel.opinion + 20);
      } else if (action.action === 'justify_war') {
        if (rel.atWar || country.diplomacyPoints < dpCost) return;
        country.diplomacyPoints -= dpCost;
        country.diplomacyCooldowns[cooldownKey] = 15;
        if (isCountryA) rel.claimAB = true;
        else rel.claimBA = true;
        rel.claimUntilDay = state.day + 35;
        rel.opinion = Math.max(-100, rel.opinion - 28);
      } else if (action.action === 'ultimatum') {
        if (rel.atWar || country.diplomacyPoints < dpCost) return;
        if (rel.truceUntilDay && state.day < rel.truceUntilDay) return;
        if (country.vassalOfId === action.targetCountryId || target.vassalOfId === countryId) return;
        country.diplomacyPoints -= dpCost;
        country.diplomacyCooldowns[cooldownKey] = 18;
        const evalRes = !target.isHuman
          ? evaluateDiplomaticProposal(state, countryId, action.targetCountryId, 'ultimatum')
          : { accept: false };
        if (evalRes.accept) {
          const borderProv = Object.values(state.provinces).find((p) => {
            if (p.controllerId !== action.targetCountryId) return false;
            const mp = mapData.provinces.find((x) => x.id === p.id);
            return mp?.neighbors.some((nb) => state.provinces[nb]?.controllerId === countryId);
          });
          const targetCount = Object.values(state.provinces).filter(
            (p) => p.controllerId === action.targetCountryId
          ).length;
          if (borderProv && targetCount > 1 && action.demandProvinces) {
            captureProvince(state, mapData, borderProv.id, countryId, true);
          } else {
            target.vassalOfId = countryId;
            rel.allied = true;
            rel.nonAggression = true;
          }
          recalculateAllCountryEconomies(state, mapData);
          state.notifications.unshift({
            id: `notif_ult_acc_${Date.now()}_${Math.random()}`,
            day: state.day,
            type: 'conquest',
            title: `Ültimatom Kabul Edildi!`,
            message: `${getCountryDisplay(state, action.targetCountryId).name}, ${getCountryDisplay(state, countryId).name} taleplerine boyun eğdi.`,
          });
        } else {
          initiateWarAndCallAllies(state, countryId, action.targetCountryId);
          state.frontlines = computeFrontlinesForState(state, mapData);
          recalculateAllCountryEconomies(state, mapData);
          state.notifications.unshift({
            id: `notif_ult_war_${Date.now()}_${Math.random()}`,
            day: state.day,
            type: 'war',
            title: `Ültimatom Reddedildi — Savaş Başladı!`,
            message: `${getCountryDisplay(state, action.targetCountryId).name} ültimatomu reddetti; ordular harekete geçti!`,
          });
        }
      } else if (action.action === 'send_aid') {
        if (rel.atWar || country.money < 5000) return;
        country.money -= 5000;
        target.money += 5000;
        rel.opinion = Math.min(100, rel.opinion + 25);
      } else if (action.action === 'embargo') {
        const alreadyEmbargoed = isCountryA ? Boolean(rel.embargoedByA) : Boolean(rel.embargoedByB);
        if (rel.atWar || alreadyEmbargoed || country.diplomacyPoints < dpCost) return;
        country.diplomacyPoints -= dpCost;
        if (isCountryA) rel.embargoedByA = true;
        else rel.embargoedByB = true;
        rel.tradeAgreement = false;
        rel.opinion = Math.max(-100, rel.opinion - 25);
        recalculateAllCountryEconomies(state, mapData);
        state.notifications.unshift({
          id: `notif_embargo_${state.day}_${countryId}_${action.targetCountryId}`,
          day: state.day,
          type: 'info',
          title: 'Ekonomik Ambargo İlan Edildi',
          message: `${getCountryDisplay(state, countryId).name}, ${getCountryDisplay(state, action.targetCountryId).name} ile ticari ilişkileri dondurdu ve ambargo uyguladı.`,
        });
        pushWorldNews(state, {
          category: 'economy',
          headline: `${getCountryDisplay(state, countryId).name}, ${getCountryDisplay(state, action.targetCountryId).name}’a Ambargo Başlattı`,
          detail: 'İkili ticaret yolları donduruldu ve ithalat maliyetleri yükseldi.',
          primaryCountryId: countryId,
          secondaryCountryId: action.targetCountryId,
        });
        if (state.notifications.length > 40) state.notifications.length = 40;
      } else if (action.action === 'lift_embargo') {
        const hasEmbargo = isCountryA ? Boolean(rel.embargoedByA) : Boolean(rel.embargoedByB);
        if (!hasEmbargo || country.diplomacyPoints < dpCost) return;
        country.diplomacyPoints -= dpCost;
        if (isCountryA) rel.embargoedByA = false;
        else rel.embargoedByB = false;
        rel.opinion = Math.min(100, rel.opinion + 8);
        recalculateAllCountryEconomies(state, mapData);
        if (country.isHuman) {
          state.notifications.unshift({
            id: `notif_lift_emb_${state.day}_${countryId}_${action.targetCountryId}`,
            day: state.day,
            type: 'info',
            title: 'Ticaret Ambargosu Kaldırıldı',
            message: `${getCountryDisplay(state, action.targetCountryId).name} üzerindeki ekonomik kısıtlamalar sona erdi.`,
          });
          if (state.notifications.length > 40) state.notifications.length = 40;
        }
      }
      break;
    }

    case 'SEND_PEACE_OFFER': {
      const target = state.countries[action.targetCountryId];
      if (!target || target.eliminated || action.targetCountryId === countryId) return;
      const rel = getRelation(state.relations, countryId, action.targetCountryId);
      if (!rel.atWar || country.diplomacyPoints < 15) return;

      country.diplomacyPoints -= 15;
      const treatyType = action.terms.treatyType || 'negotiated';
      const sanitizedTerms: PeaceTreatyTerms = {
        treatyType,
        demandProvinceIds:
          treatyType === 'white_peace' || treatyType === 'ceasefire'
            ? []
            : (action.terms.demandProvinceIds || []).filter(
                (pid) => state.provinces[pid]?.ownerId === action.targetCountryId
              ),
        cedeProvinceIds:
          treatyType === 'white_peace' || treatyType === 'ceasefire'
            ? []
            : (action.terms.cedeProvinceIds || []).filter(
                (pid) => state.provinces[pid]?.ownerId === countryId
              ),
        vassalizeTarget:
          treatyType === 'negotiated' && Boolean(action.terms.vassalizeTarget && !action.terms.becomeVassal),
        becomeVassal:
          (treatyType === 'negotiated' || treatyType === 'surrender') &&
          Boolean(action.terms.becomeVassal && !action.terms.vassalizeTarget),
        demandMoney: treatyType === 'white_peace' || treatyType === 'ceasefire' ? 0 : Math.max(0, Math.round(action.terms.demandMoney || 0)),
        demandManpower: treatyType === 'white_peace' || treatyType === 'ceasefire' ? 0 : Math.max(0, Math.round(action.terms.demandManpower || 0)),
        reparationsPct: treatyType === 'negotiated' ? Math.max(0, Math.min(30, Math.round(action.terms.reparationsPct || 0))) : 0,
        demilitarizeTarget: treatyType === 'negotiated' && Boolean(action.terms.demilitarizeTarget),
        changeRegime: treatyType === 'negotiated' && Boolean(action.terms.changeRegime),
        baseRights: treatyType === 'negotiated' && Boolean(action.terms.baseRights),
        tradeTerms: treatyType === 'negotiated' && Boolean(action.terms.tradeTerms),
        truceDays: Math.max(20, Math.min(90, Math.round(action.terms.truceDays || (treatyType === 'ceasefire' ? 25 : 40)))),
        includeAllies: action.terms.includeAllies !== false,
      };

      if (!target.isHuman) {
        const evaluation = calculatePeaceEvaluation(state, countryId, action.targetCountryId, sanitizedTerms, mapData);
        if (evaluation.decision === 'accept') {
          executePeaceTreaty(state, mapData, countryId, action.targetCountryId, sanitizedTerms);
        } else if (evaluation.decision === 'counter_offer' && evaluation.counterTerms) {
          state.peaceOffers = state.peaceOffers.filter(
            (o) => !(o.fromCountryId === action.targetCountryId && o.toCountryId === countryId)
          );
          state.peaceOffers.push({
            id: `peace_counter_${action.targetCountryId}_${countryId}_${Date.now()}`,
            fromCountryId: action.targetCountryId,
            toCountryId: countryId,
            terms: evaluation.counterTerms,
            createdDay: state.day,
            isCounterOffer: true,
            note: 'Karşı taraf taleplerinizi yumuşatarak bu karşı antlaşmayı önerdi.',
          });
          state.notifications.unshift({
            id: `notif_peace_counter_${Date.now()}_${Math.random()}`,
            day: state.day,
            type: 'peace',
            title: `${getCountryDisplay(state, action.targetCountryId).name} Karşı Teklif Gönderdi`,
            message: 'Talepleriniz ağır bulundu; revize edilmiş barış şartları onayınızı bekliyor.',
          });
        } else {
          state.notifications.unshift({
            id: `notif_peace_reject_${Date.now()}_${Math.random()}`,
            day: state.day,
            type: 'info',
            title: `${getCountryDisplay(state, action.targetCountryId).name} Barış Teklifini Reddetti`,
            message: evaluation.summaryText,
          });
        }
      } else {
        state.peaceOffers = state.peaceOffers.filter(
          (o) => !(o.fromCountryId === countryId && o.toCountryId === action.targetCountryId)
        );
        state.peaceOffers.push({
          id: `peace_${countryId}_${action.targetCountryId}_${Date.now()}`,
          fromCountryId: countryId,
          toCountryId: action.targetCountryId,
          terms: sanitizedTerms,
          createdDay: state.day,
        });
      }
      break;
    }

    case 'RESPOND_PEACE_OFFER': {
      const idx = state.peaceOffers.findIndex(
        (o) => o.id === action.offerId && o.toCountryId === countryId
      );
      if (idx === -1) return;
      const offer = state.peaceOffers[idx];
      state.peaceOffers.splice(idx, 1);
      if (action.accept) {
        if (offer.isCounterOffer) {
          // Counter-offer terms are still written from original proposer's perspective (demandProvinceIds belong to counter-offer sender)
          executePeaceTreaty(state, mapData, offer.toCountryId, offer.fromCountryId, offer.terms);
        } else {
          executePeaceTreaty(state, mapData, offer.fromCountryId, offer.toCountryId, offer.terms);
        }
      } else {
        state.notifications.unshift({
          id: `notif_peace_declined_${Date.now()}`,
          day: state.day,
          type: 'info',
          title: 'Barış Teklifi Reddedildi',
          message: `${getCountryDisplay(state, countryId).name} sunulan barış koşullarını kabul etmedi.`,
        });
      }
      break;
    }

    case 'SUPPRESS_RESISTANCE': {
      const prov = state.provinces[action.provinceId];
      if (!prov || prov.controllerId !== countryId || prov.controllerId === prov.ownerId) return;
      const pp = country.politics?.politicalPower ?? 0;
      if (pp < 10 || country.money < 2500) return;
      if (country.politics) country.politics.politicalPower = +(pp - 10).toFixed(1);
      country.money -= 2500;
      prov.resistance = Math.max(0, +((prov.resistance || 0) - 26).toFixed(1));
      const provName = mapData.provinces.find((p) => p.id === action.provinceId)?.name || action.provinceId;
      if (country.isHuman) {
        state.notifications.unshift({
          id: `notif_supp_${state.day}_${action.provinceId}`,
          day: state.day,
          type: 'info',
          title: `${provName} Direniş Bastırıldı`,
          message: 'Askerî polis operasyonu bölge direnişini -26 puan düşürdü.',
        });
      }
      break;
    }

    case 'RELOCATE_CAPITAL': {
      const targetProv = state.provinces[action.provinceId];
      if (!targetProv || targetProv.controllerId !== countryId) return;
      if (!country.capitalFallen || country.capitalRelocation) return;
      const pp = country.politics?.politicalPower ?? 0;
      if (pp < 20 || country.money < 6000) return;
      if (country.politics) country.politics.politicalPower = +(pp - 20).toFixed(1);
      country.money -= 6000;
      country.capitalRelocation = {
        targetProvinceId: action.provinceId,
        daysRemaining: 5,
        totalDays: 5,
      };
      const provName = mapData.provinces.find((p) => p.id === action.provinceId)?.name || action.provinceId;
      state.notifications.unshift({
        id: `notif_reloc_start_${state.day}_${countryId}`,
        day: state.day,
        type: 'info',
        title: `Başkent Taşınıyor: ${provName}`,
        message: 'Hükümet kurumları yeni başkente aktarılıyor (5 gün).',
      });
      break;
    }

    case 'SURRENDER_WAR': {
      const target = state.countries[action.targetCountryId];
      if (!target || target.eliminated) return;
      const rel = getRelation(state.relations, countryId, action.targetCountryId);
      if (!rel.atWar) return;
      const occupiedByWinner = Object.values(state.provinces)
        .filter((p) => p.ownerId === countryId && p.controllerId !== countryId)
        .map((p) => p.id);
      executePeaceTreaty(state, mapData, action.targetCountryId, countryId, {
        treatyType: 'surrender',
        demandProvinceIds: occupiedByWinner,
        cedeProvinceIds: [],
        vassalizeTarget: false,
        becomeVassal: false,
        demandMoney: Math.min(20000, Math.round(country.money * 0.4)),
        demandManpower: 0,
        reparationsPct: 10,
        demilitarizeTarget: true,
        truceDays: 45,
        includeAllies: true,
      });
      break;
    }

    case 'MOVE_ARMY': {
      const army = state.armies[action.armyId];
      if (!army || army.countryId !== countryId || army.inBattleId) return;
      const path = findProvincePath(state, mapData, countryId, army.provinceId, action.targetProvinceId);
      if (path && path.length > 0) {
        army.path = path;
        army.moveProgress = 0;
      }
      break;
    }

    case 'RETREAT_ARMY': {
      const army = state.armies[action.armyId];
      if (!army || army.countryId !== countryId || !army.inBattleId) return;
      retreatArmyFromBattle(state, mapData, action.armyId, action.targetProvinceId);
      break;
    }

    case 'GATHER_INTEL': {
      const target = state.countries[action.targetCountryId];
      if (!target || target.eliminated || action.targetCountryId === countryId) return;
      if (country.diplomacyPoints < 12 || country.money < 4000) return;
      country.diplomacyPoints -= 12;
      country.money -= 4000;
      if (!country.intelReports) country.intelReports = {};
      country.intelReports[action.targetCountryId] = {
        revealedUntilDay: state.day + 45,
        level: 2,
      };
      state.notifications.unshift({
        id: `notif_intel_${Date.now()}_${Math.random()}`,
        day: state.day,
        type: 'info',
        title: `İstihbarat Ağı Kuruldu: ${getCountryDisplay(state, action.targetCountryId).name}`,
        message: '45 gün boyunca düşman orduları ve askerî durumu haritada izlenebilecek.',
      });
      if (state.notifications.length > 40) state.notifications.length = 40;
      break;
    }

    case 'SPLIT_ARMY': {
      const army = state.armies[action.armyId];
      if (!army || army.countryId !== countryId || army.inBattleId) return;
      const total = getArmyTotal(army.units);
      if (total < 2) return;

      const halfUnits = {
        infantry: Math.floor(army.units.infantry / 2),
        tank: Math.floor(army.units.tank / 2),
        antitank: Math.floor(army.units.antitank / 2),
        artillery: Math.floor(army.units.artillery / 2),
        motorized: Math.floor(army.units.motorized / 2),
        antiair: Math.floor(army.units.antiair / 2),
      };
      if (getArmyTotal(halfUnits) === 0) halfUnits.infantry = 1;

      army.units.infantry -= halfUnits.infantry;
      army.units.tank -= halfUnits.tank;
      army.units.antitank -= halfUnits.antitank;
      army.units.artillery -= halfUnits.artillery;
      army.units.motorized -= halfUnits.motorized;
      army.units.antiair -= halfUnits.antiair;

      const newId = `army_${countryId}_${state.day}_${Math.random().toString(36).slice(2, 6)}`;
      state.armies[newId] = {
        id: newId,
        name: `${army.name} (II)`,
        countryId,
        provinceId: army.provinceId,
        units: halfUnits,
        commanderId: null,
        experience: army.experience,
        morale: army.morale,
        supply: army.supply,
        readiness: army.readiness ?? 85,
        path: [],
        moveProgress: 0,
        inBattleId: null,
        isRetreating: false,
      };
      break;
    }

    case 'MERGE_ARMIES': {
      autoMergeStationaryArmies(state, countryId, action.provinceId);
      break;
    }

    case 'BUILD_AIR_WING': {
      const prov = state.provinces[action.provinceId];
      const spec = AIR_UNITS[action.airType];
      if (!prov || prov.controllerId !== countryId || !spec) return;
      if (prov.buildings.airbase <= 0) return;
      if (spec.requiredTech && !country.researchedTechs.includes(spec.requiredTech)) return;
      if (country.money < spec.moneyCost) return;

      const currentPlanes = Object.values(state.airWings)
        .filter((w) => w.provinceId === action.provinceId)
        .reduce((s, w) => s + w.count, 0);
      const maxCap = prov.buildings.airbase * 30;
      if (currentPlanes + 10 > maxCap) return;

      country.money -= spec.moneyCost;
      const existing = Object.values(state.airWings).find(
        (w) => w.countryId === countryId && w.provinceId === action.provinceId && w.type === action.airType
      );
      if (existing) {
        existing.count += 10;
      } else {
        const wid = `wing_${countryId}_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
        state.airWings[wid] = {
          id: wid,
          countryId,
          provinceId: action.provinceId,
          type: action.airType,
          count: 10,
          mission: 'air_superiority',
          targetProvinceId: action.provinceId,
        };
      }
      break;
    }

    case 'SET_AIR_MISSION': {
      const wing = state.airWings[action.wingId];
      if (!wing || wing.countryId !== countryId) return;
      wing.mission = action.mission;
      wing.targetProvinceId = action.targetProvinceId;
      break;
    }

    case 'BUILD_SHIP': {
      const prov = state.provinces[action.provinceId];
      const spec = NAVAL_UNITS[action.shipType];
      if (!prov || prov.controllerId !== countryId || !spec) return;
      if (prov.buildings.port <= 0) return;
      if (spec.requiredTech && !country.researchedTechs.includes(spec.requiredTech)) return;
      if (country.money < spec.moneyCost) return;

      country.money -= spec.moneyCost;
      country.shipQueue.push({
        id: `shipq_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        provinceId: action.provinceId,
        shipType: action.shipType,
        daysRemaining: spec.buildDays,
        totalDays: spec.buildDays,
      });
      break;
    }

    case 'MOVE_FLEET': {
      const fleet = state.fleets[action.fleetId];
      if (!fleet || fleet.countryId !== countryId) return;
      if (action.mission === 'docked') {
        const ownPort = Object.values(state.provinces).find(
          (p) => p.controllerId === countryId && p.buildings.port > 0
        );
        if (ownPort) {
          fleet.isAtSea = false;
          fleet.locationId = ownPort.id;
          fleet.mission = 'docked';
          fleet.targetSeaZoneId = null;
        }
      } else {
        const seaExists = mapData.seaZones.some((s) => s.id === action.targetSeaZoneId);
        if (!seaExists) return;
        fleet.isAtSea = true;
        fleet.locationId = action.targetSeaZoneId;
        fleet.mission = action.mission;
        fleet.targetSeaZoneId = action.targetSeaZoneId;
      }
      break;
    }

    case 'LAUNCH_NUKE': {
      if (country.nukes <= 0) return;
      const targetProv = state.provinces[action.targetProvinceId];
      if (!targetProv || targetProv.controllerId === countryId) return;
      const rel = getRelation(state.relations, countryId, targetProv.controllerId);
      if (!rel.atWar) return;

      country.nukes -= 1;
      targetProv.nuked = true;
      targetProv.buildings.factory = Math.max(0, Math.floor(targetProv.buildings.factory * 0.4));
      targetProv.buildings.military_base = 0;

      for (const army of Object.values(state.armies)) {
        if (army.provinceId === targetProv.id && army.countryId === targetProv.controllerId) {
          army.units.infantry = Math.floor(army.units.infantry * 0.35);
          army.units.tank = Math.floor(army.units.tank * 0.4);
          army.units.artillery = Math.floor(army.units.artillery * 0.35);
          army.units.antitank = Math.floor(army.units.antitank * 0.35);
          army.morale = 15;
        }
      }

      const provName = mapData.provinces.find((p) => p.id === targetProv.id)?.name || targetProv.id;
      state.notifications.unshift({
        id: `notif_nuke_${Date.now()}`,
        day: state.day,
        type: 'nuke',
        title: `NÜKLEER SALDIRI: ${provName}`,
        message: `${getCountryDisplay(state, countryId).name} tarafından ${provName} üzerine atom bombası atıldı!`,
      });
      pushWorldNews(state, {
        category: 'war',
        headline: `NÜKLEER ŞOK: ${provName} Vuruldu!`,
        detail: `${getCountryDisplay(state, countryId).name} atom silahı kullandı; dünya kamuoyu sarsıldı.`,
        primaryCountryId: countryId,
      });
      break;
    }

    case 'FORM_NATION': {
      const spec = FORMABLE_NATIONS.find((f) => f.id === action.formableId);
      if (!spec) return;
      const evaluation = evaluateFormable(state, mapData, countryId, spec);
      if (!evaluation.eligible) return;

      const prevDisplayName = getCountryDisplay(state, countryId).name;
      country.money = Math.max(0, country.money - spec.moneyCost);
      country.diplomacyPoints = Math.max(0, +(country.diplomacyPoints - spec.diplomacyCost).toFixed(1));
      country.formedNationId = spec.id;
      country.customName = spec.name;
      country.customColor = spec.newColor;
      country.customFlag = {
        colors: [...spec.newFlag.colors],
        layout: spec.newFlag.layout,
        symbol: spec.newFlag.symbol,
      };
      if (
        spec.newCapitalProvinceId &&
        state.provinces[spec.newCapitalProvinceId]?.controllerId === countryId
      ) {
        country.customCapitalProvinceId = spec.newCapitalProvinceId;
      }

      const existingCores = new Set(country.coreProvinceIds || []);
      for (const pid of evaluation.requiredIds) existingCores.add(pid);
      country.coreProvinceIds = [...existingCores];

      if (country.politics) {
        country.politics.stability = Math.min(100, +(country.politics.stability + 8).toFixed(1));
        country.politics.rulingSupport = Math.min(100, +(country.politics.rulingSupport + 6).toFixed(1));
      }

      recalculateAllCountryEconomies(state, mapData);

      state.notifications.unshift({
        id: `notif_form_${spec.id}_${Date.now()}_${Math.random()}`,
        day: state.day,
        type: 'conquest',
        title: `Yeni Devlet İlan Edildi: ${spec.name}`,
        message: `${prevDisplayName} tarihî dönüşümü gerçekleştirerek ${spec.name} devletini kurdu!`,
      });
      pushWorldNews(state, {
        category: 'formable',
        headline: `Tarihî Dönüşüm: ${spec.name} Kuruldu!`,
        detail: `${prevDisplayName}, zorunlu eyaletleri birleştirerek yeni devlet ilanını dünyaya duyurdu.`,
        primaryCountryId: countryId,
      });
      if (state.notifications.length > 40) state.notifications.length = 40;

      // Trigger enriched formable proclamation event chain
      const procId = spec.proclamationEventId || 'formable_event_generic';
      const procSpec = DYNAMIC_EVENTS.find((e) => e.id === procId);
      if (procSpec) {
        if (country.isHuman) {
          spawnEventForCountry(state, countryId, procSpec, { customFormableId: spec.id });
        } else if (procSpec.choices[0]) {
          applyEventOutcome(
            state,
            mapData,
            countryId,
            { eventId: procSpec.id, title: procSpec.title, customFormableId: spec.id },
            procSpec.choices[0]
          );
        }
      }
      break;
    }

    case 'SET_FRONTLINE_ORDER': {
      const fl = state.frontlines?.[action.frontlineId];
      if (!fl || fl.countryId !== countryId) return;
      const validOrders: FrontlineOrder[] = ['attack', 'defend', 'entrench', 'retreat'];
      if (!validOrders.includes(action.order)) return;
      fl.order = action.order;
      break;
    }

    case 'ASSIGN_ARMY_FRONTLINE': {
      const army = state.armies[action.armyId];
      if (!army || army.countryId !== countryId) return;
      if (action.frontlineId !== null) {
        const fl = state.frontlines?.[action.frontlineId];
        if (!fl || fl.countryId !== countryId) return;
      }
      army.frontlineId = action.frontlineId;
      state.frontlines = computeFrontlinesForState(state, mapData);
      break;
    }

    case 'REPAIR_INFRASTRUCTURE': {
      const prov = state.provinces[action.provinceId];
      if (!prov || prov.controllerId !== countryId || !prov.damagedBuildings) return;
      const cost = getProvinceRepairCost(prov, action.buildingType);
      if (cost <= 0 || country.money < cost) return;
      country.money -= cost;
      if (action.buildingType) {
        delete prov.damagedBuildings[action.buildingType];
      } else {
        prov.damagedBuildings = {};
      }
      computeSupplyNetwork(state, mapData);
      recalculateAllCountryEconomies(state, mapData);
      break;
    }

    case 'BATTLE_TACTICAL_CHOICE': {
      const battle = state.battles[action.battleId];
      if (!battle) return;
      const isAtk =
        battle.attackerCountryId === countryId ||
        getRelation(state.relations, countryId, battle.attackerCountryId).allied;
      const isDef =
        battle.defenderCountryId === countryId ||
        getRelation(state.relations, countryId, battle.defenderCountryId).allied;
      if (!isAtk && !isDef) return;

      const side: 'attacker' | 'defender' = isAtk ? 'attacker' : 'defender';
      if (!battle.tacticalDecision) battle.tacticalDecision = {};

      const lastDay = side === 'attacker' ? battle.tacticalDecision.attackerDay : battle.tacticalDecision.defenderDay;
      if (lastDay !== undefined && state.day - lastDay < 3) return;

      const validChoices: BattleTacticalChoice[] = ['counterattack', 'hold_line', 'tactical_retreat'];
      if (!validChoices.includes(action.choice)) return;

      if (side === 'attacker') {
        battle.tacticalDecision.attackerChoice = action.choice;
        battle.tacticalDecision.attackerDay = state.day;
      } else {
        battle.tacticalDecision.defenderChoice = action.choice;
        battle.tacticalDecision.defenderDay = state.day;
      }

      // Controlled tactical retreat pulls surviving armies out cleanly with minimal losses
      if (action.choice === 'tactical_retreat') {
        const sideArmyIds = [...(side === 'attacker' ? battle.attacker.armyIds : battle.defender.armyIds)];
        for (const aid of sideArmyIds) {
          if (state.battles[battle.id] && state.armies[aid]?.countryId === countryId) {
            retreatArmyFromBattle(state, mapData, aid);
          }
        }
      }
      break;
    }

    case 'MARKET_TRADE': {
      const validResources: ResourceType[] = ['iron', 'oil', 'food'];
      if (!validResources.includes(action.resource)) return;
      if (action.side !== 'buy' && action.side !== 'sell') return;
      const amount = Math.max(5, Math.min(250, Math.round(action.amount || 0)));
      if (!state.resourceMarket) state.resourceMarket = createInitialResourceMarket();

      const quote = getMarketTradeQuote(state, countryId, action.resource, action.side, amount);
      if (action.side === 'buy') {
        if (country.money < quote.totalPrice) return;
        country.money -= quote.totalPrice;
        country.resources[action.resource] = Math.min(
          5000,
          +(country.resources[action.resource] + amount).toFixed(1)
        );
        const shift = Math.max(1, Math.round(amount / 16));
        state.resourceMarket.prices[action.resource] = Math.min(
          195,
          state.resourceMarket.prices[action.resource] + shift
        );
        state.resourceMarket.trend[action.resource] = shift;
      } else {
        if ((country.resources[action.resource] || 0) < amount) return;
        country.resources[action.resource] = Math.max(
          0,
          +(country.resources[action.resource] - amount).toFixed(1)
        );
        country.money += quote.totalPrice;
        const shift = Math.max(1, Math.round(amount / 18));
        state.resourceMarket.prices[action.resource] = Math.max(
          28,
          state.resourceMarket.prices[action.resource] - shift
        );
        state.resourceMarket.trend[action.resource] = -shift;
      }
      recalculateAllCountryEconomies(state, mapData);
      break;
    }

    case 'TRANSFER_RESOURCES': {
      const target = state.countries[action.targetCountryId];
      if (!target || target.eliminated || action.targetCountryId === countryId) return;
      const rel = getRelation(state.relations, countryId, action.targetCountryId);
      if (rel.atWar || rel.embargoedByA || rel.embargoedByB) return;
      const isPartner =
        rel.allied ||
        rel.defensivePact ||
        target.vassalOfId === countryId ||
        country.vassalOfId === action.targetCountryId;
      if (!isPartner) return;

      const sendIron = Math.max(0, Math.min(country.resources.iron, Math.round(action.iron || 0)));
      const sendOil = Math.max(0, Math.min(country.resources.oil, Math.round(action.oil || 0)));
      const sendFood = Math.max(0, Math.min(country.resources.food, Math.round(action.food || 0)));
      const sendMoney = Math.max(0, Math.min(country.money, Math.round(action.money || 0)));
      if (sendIron + sendOil + sendFood + sendMoney <= 0) return;

      country.resources.iron = +(country.resources.iron - sendIron).toFixed(1);
      country.resources.oil = +(country.resources.oil - sendOil).toFixed(1);
      country.resources.food = +(country.resources.food - sendFood).toFixed(1);
      country.money -= sendMoney;

      // Apply minor convoy loss if sender faces enemy sea raiding
      const raided = Object.values(state.seaStates || {}).some((s) =>
        (s.raidingCountries || []).some((rid) => getRelation(state.relations, countryId, rid).atWar)
      );
      const transitMult = raided ? 0.88 : 1.0;

      target.resources.iron = Math.min(5000, +(target.resources.iron + sendIron * transitMult).toFixed(1));
      target.resources.oil = Math.min(5000, +(target.resources.oil + sendOil * transitMult).toFixed(1));
      target.resources.food = Math.min(5000, +(target.resources.food + sendFood * transitMult).toFixed(1));
      target.money += Math.round(sendMoney * transitMult);

      rel.opinion = Math.min(100, rel.opinion + 6);
      state.notifications.unshift({
        id: `notif_lendlease_${state.day}_${countryId}_${action.targetCountryId}`,
        day: state.day,
        type: 'alliance',
        title: `Müttefik Kaynak Sevkiyatı`,
        message: `${getCountryDisplay(state, countryId).name}, ${getCountryDisplay(state, action.targetCountryId).name} ülkesine stratejik ikmal gönderdi${raided ? ' (deniz akınında %12 kayıp)' : ''}.`,
      });
      if (state.notifications.length > 40) state.notifications.length = 40;
      recalculateAllCountryEconomies(state, mapData);
      break;
    }

    case 'SET_OCCUPATION_POLICY': {
      const prov = state.provinces[action.provinceId];
      if (!prov || prov.controllerId !== countryId || prov.ownerId === countryId) return;
      const validPolicies: OccupationPolicy[] = ['lenient', 'standard', 'exploit'];
      if (!validPolicies.includes(action.policy)) return;
      prov.occupationPolicy = action.policy;
      recalculateAllCountryEconomies(state, mapData);
      break;
    }

    case 'RESOLVE_EVENT': {
      if (!state.activeEvents) break;
      const idx = state.activeEvents.findIndex(
        (e) => e.instanceId === action.instanceId && e.countryId === countryId
      );
      if (idx === -1) break;
      const ev = state.activeEvents[idx];
      const choice = ev.choices.find((c) => c.id === action.choiceId);
      if (!choice) break;
      state.activeEvents.splice(idx, 1);
      applyEventOutcome(state, mapData, countryId, ev, choice);
      break;
    }

    default:
      break;
  }
}

function tickResourceMarket(state: GameState) {
  if (!state.resourceMarket) state.resourceMarket = createInitialResourceMarket();
  const market = state.resourceMarket;
  const activeCountries = Object.values(state.countries).filter((c) => !c.eliminated);
  const warPairs = Object.values(state.relations).filter((r) => r.atWar).length;

  const resources: ResourceType[] = ['iron', 'oil', 'food'];
  for (const res of resources) {
    const netKey = res === 'iron' ? 'ironNet' : res === 'oil' ? 'oilNet' : 'foodNet';
    let globalNet = 0;
    for (const c of activeCountries) {
      globalNet += c.resources?.[netKey] ?? 0;
    }

    const base = market.basePrices[res];
    const warDemandSpike = (res === 'oil' ? 3.5 : res === 'iron' ? 2.5 : 1.5) * Math.min(8, warPairs);
    const demandIdx = Math.max(40, Math.min(220, Math.round(100 + warDemandSpike - globalNet * 0.45)));
    const supplyIdx = Math.max(40, Math.min(220, Math.round(100 + globalNet * 0.4)));
    market.globalDemand[res] = demandIdx;
    market.globalSupply[res] = supplyIdx;

    const scarcityRatio = demandIdx / Math.max(45, supplyIdx);
    const targetPrice = Math.max(28, Math.min(195, Math.round(base * scarcityRatio)));
    const prevPrice = market.prices[res];
    const nextPrice = Math.max(28, Math.min(195, Math.round(prevPrice * 0.85 + targetPrice * 0.15)));
    market.trend[res] = nextPrice - prevPrice;
    market.prices[res] = nextPrice;
  }
}

function executePeaceTreaty(
  state: GameState,
  mapData: MapDataStatic,
  fromCountryId: string,
  toCountryId: string,
  terms: PeaceTreatyTerms
) {
  const fromCountry = state.countries[fromCountryId];
  const toCountry = state.countries[toCountryId];
  if (!fromCountry || !toCountry) return;

  const treatyType = terms.treatyType || 'negotiated';
  const truceUntil = state.day + Math.max(20, terms.truceDays || (treatyType === 'ceasefire' ? 25 : 40));
  const { sideAAllies, sideBAllies } = getWarAllies(state, fromCountryId, toCountryId);
  const sideA = terms.includeAllies !== false ? [fromCountryId, ...sideAAllies] : [fromCountryId];
  const sideB = terms.includeAllies !== false ? [toCountryId, ...sideBAllies] : [toCountryId];
  const sideASet = new Set(sideA);
  const sideBSet = new Set(sideB);

  // Close war & set truce across participating pairs
  for (const aId of sideA) {
    for (const bId of sideB) {
      const k = relationKey(aId, bId);
      const r = state.relations[k] || {
        countryA: aId < bId ? aId : bId,
        countryB: aId < bId ? bId : aId,
        opinion: -20,
        atWar: false,
        allied: false,
        nonAggression: false,
      };
      r.atWar = false;
      r.truceUntilDay = truceUntil;
      r.battlesWonA = 0;
      r.battlesWonB = 0;
      r.casualtiesA = 0;
      r.casualtiesB = 0;
      r.opinion = Math.max(-40, r.opinion);
      state.relations[k] = r;
    }
  }

  const key = relationKey(fromCountryId, toCountryId);
  const rel = state.relations[key];

  state.peaceOffers = state.peaceOffers.filter(
    (o) => !(sideASet.has(o.fromCountryId) && sideBSet.has(o.toCountryId)) && !(sideBSet.has(o.fromCountryId) && sideASet.has(o.toCountryId))
  );

  for (const [bid, b] of Object.entries(state.battles)) {
    if (
      (sideASet.has(b.attackerCountryId) && sideBSet.has(b.defenderCountryId)) ||
      (sideBSet.has(b.attackerCountryId) && sideASet.has(b.defenderCountryId))
    ) {
      for (const aid of [...b.attacker.armyIds, ...b.defender.armyIds]) {
        if (state.armies[aid]) state.armies[aid].inBattleId = null;
      }
      delete state.battles[bid];
    }
  }

  for (const army of Object.values(state.armies)) {
    if ((sideASet.has(army.countryId) || sideBSet.has(army.countryId)) && army.path.length > 0) {
      army.path = [];
      army.moveProgress = 0;
    }
  }

  // Territorial clauses (ONLY peace treaties transfer legal ownerId!)
  if (treatyType !== 'white_peace' && treatyType !== 'ceasefire') {
    let targetOwnedCount = Object.values(state.provinces).filter((p) => p.ownerId === toCountryId).length;
    for (const pid of terms.demandProvinceIds || []) {
      const p = state.provinces[pid];
      if (!p || p.ownerId !== toCountryId) continue;
      if (terms.vassalizeTarget && targetOwnedCount <= 1) break;
      captureProvince(state, mapData, pid, fromCountryId, true);
      targetOwnedCount -= 1;
    }

    let myOwnedCount = Object.values(state.provinces).filter((p) => p.ownerId === fromCountryId).length;
    for (const pid of terms.cedeProvinceIds || []) {
      const p = state.provinces[pid];
      if (!p || p.ownerId !== fromCountryId) continue;
      if (terms.becomeVassal && myOwnedCount <= 1) break;
      captureProvince(state, mapData, pid, toCountryId, true);
      myOwnedCount -= 1;
    }
  }

  // Any remaining occupied provinces between the signing sides return to their legal owners (unless ceasefire freezes lines!)
  if (treatyType !== 'ceasefire') {
    for (const prov of Object.values(state.provinces)) {
      if (
        prov.controllerId !== prov.ownerId &&
        ((sideASet.has(prov.controllerId) && sideBSet.has(prov.ownerId)) ||
          (sideBSet.has(prov.controllerId) && sideASet.has(prov.ownerId)))
      ) {
        prov.controllerId = prov.ownerId;
        prov.resistance = 0;
        prov.occupiedSinceDay = undefined;
        prov.occupationTargetId = null;
        prov.occupationProgress = 0;
      }
    }
  }

  // Restore capitalFallen / exileGovernment flags for sides whose capital is now safely controlled
  for (const cid of [...sideA, ...sideB]) {
    const c = state.countries[cid];
    if (!c || c.eliminated) continue;
    const capId = getCountryDisplay(state, cid).capitalProvinceId;
    if (capId && state.provinces[capId]?.controllerId === cid) {
      c.capitalFallen = false;
      c.exileGovernment = false;
    }
    const ownedCount = Object.values(state.provinces).filter((p) => p.controllerId === cid).length;
    if (ownedCount === 0) {
      c.eliminated = true;
      c.vassalOfId = null;
      for (const a of Object.values(state.armies)) {
        if (a.countryId === cid) delete state.armies[a.id];
      }
      for (const f of Object.values(state.fleets)) {
        if (f.countryId === cid) delete state.fleets[f.id];
      }
      for (const w of Object.values(state.airWings)) {
        if (w.countryId === cid) delete state.airWings[w.id];
      }
    }
  }

  // Economic & Military Clauses
  const extraMsgs: string[] = [];
  if (treatyType !== 'white_peace' && treatyType !== 'ceasefire') {
    const paidMoney = Math.min(toCountry.money, Math.max(0, terms.demandMoney || 0));
    toCountry.money -= paidMoney;
    fromCountry.money += paidMoney;

    const paidManpower = Math.min(toCountry.manpower, Math.max(0, terms.demandManpower || 0));
    toCountry.manpower -= paidManpower;
    fromCountry.manpower = Math.min(fromCountry.maxManpower, fromCountry.manpower + paidManpower);

    if ((terms.reparationsPct || 0) > 0 && !toCountry.eliminated) {
      rel.reparationsPayerId = toCountryId;
      rel.reparationsReceiverId = fromCountryId;
      rel.reparationsPct = terms.reparationsPct;
      rel.reparationsUntilDay = state.day + 60;
      extraMsgs.push(`%${terms.reparationsPct} savaş tazminatı`);
    }

    if (terms.demilitarizeTarget && !toCountry.eliminated) {
      toCountry.demilitarizedUntilDay = state.day + 45;
      for (const army of Object.values(state.armies)) {
        if (army.countryId !== toCountryId) continue;
        army.units.infantry = Math.floor(army.units.infantry * 0.5);
        army.units.tank = Math.floor(army.units.tank * 0.5);
        army.units.artillery = Math.floor(army.units.artillery * 0.5);
        army.units.motorized = Math.floor(army.units.motorized * 0.5);
        army.units.antitank = Math.floor(army.units.antitank * 0.5);
        army.units.antiair = Math.floor(army.units.antiair * 0.5);
        if (getArmyTotal(army.units) <= 0) delete state.armies[army.id];
      }
      extraMsgs.push('45 gün silahsızlanma');
    }

    if (terms.changeRegime && !toCountry.eliminated) {
      toCountry.ideology = fromCountry.ideology;
      rel.opinion = Math.max(25, rel.opinion);
      extraMsgs.push('rejim değişimi');
    }

    if (terms.baseRights && !toCountry.eliminated) {
      if (rel.countryA === fromCountryId) {
        rel.baseRightsAUntilDay = state.day + 60;
        rel.militaryAccessAB = true;
      } else {
        rel.baseRightsBUntilDay = state.day + 60;
        rel.militaryAccessBA = true;
      }
      extraMsgs.push('60 gün üs hakkı');
    }

    if (terms.tradeTerms && !toCountry.eliminated) {
      rel.tradeAgreement = true;
      rel.forcedTradeUntilDay = state.day + 60;
      rel.forcedTradeBeneficiary = fromCountryId;
      extraMsgs.push('ticaret ayrıcalığı');
    }

    const toRemaining = Object.values(state.provinces).filter((p) => p.controllerId === toCountryId).length;
    const fromRemaining = Object.values(state.provinces).filter((p) => p.controllerId === fromCountryId).length;
    if (terms.vassalizeTarget && !toCountry.eliminated && toRemaining > 0) {
      toCountry.vassalOfId = fromCountryId;
      rel.allied = true;
      rel.nonAggression = true;
      rel.opinion = 25;
      extraMsgs.push(`${getCountryDisplay(state, toCountryId).name} vasallaştırıldı`);
    } else if (terms.becomeVassal && !fromCountry.eliminated && fromRemaining > 0) {
      fromCountry.vassalOfId = toCountryId;
      rel.allied = true;
      rel.nonAggression = true;
      rel.opinion = 25;
      extraMsgs.push(`${getCountryDisplay(state, fromCountryId).name} vasal oldu`);
    }
  }

  recalculateAllCountryEconomies(state, mapData);

  const labelType =
    treatyType === 'white_peace'
      ? 'Beyaz Barış İmzalandı'
      : treatyType === 'ceasefire'
        ? 'Ateşkes İlan Edildi'
        : treatyType === 'surrender'
          ? 'Teslimiyet Antlaşması İmzalandı'
          : 'Barış Antlaşması İmzalandı';

  const detailsStr = extraMsgs.length > 0 ? ` (${extraMsgs.join(', ')})` : '';
  if (treatyType === 'white_peace') {
    for (const pid of new Set([...sideA, ...sideB])) {
      const pc = state.countries[pid];
      if (pc) pc.whitePeacesSigned = (pc.whitePeacesSigned || 0) + 1;
    }
  }
  state.notifications.unshift({
    id: `notif_peace_${Date.now()}_${Math.random()}`,
    day: state.day,
    type: 'peace',
    title: labelType,
    message: `${getCountryDisplay(state, fromCountryId).name} ve ${getCountryDisplay(state, toCountryId).name} arasında barış sağlandı${detailsStr}.`,
  });
  pushWorldNews(state, {
    category: 'peace',
    headline: `${getCountryDisplay(state, fromCountryId).name} — ${getCountryDisplay(state, toCountryId).name}: ${labelType}`,
    detail: `Taraflar arasındaki savaş resmen sona erdi${detailsStr}.`,
    primaryCountryId: fromCountryId,
    secondaryCountryId: toCountryId,
  });
}
