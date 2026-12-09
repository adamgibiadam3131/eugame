import type {
  ClientAction,
  FrontlineOrder,
  GameState,
  LandUnitType,
  MapDataStatic,
} from '../../src/shared/types.ts';
import { LAND_UNITS, BUILDINGS } from '../../src/shared/data/units.ts';
import { TECH_TREE } from '../../src/shared/data/techTree.ts';
import {
  calculateWarScoreBreakdown,
  evaluateDiplomaticProposal,
  evaluateFormable,
  evaluatePoliticalDecision,
  getArmyTotal,
  getFormablesForCountry,
  getProvinceRepairCost,
  getProvinceTotalDamagedCount,
  getProvinceWarscoreCost,
  getRelation,
  POLITICAL_DECISIONS,
} from '../../src/shared/utils/gameHelpers.ts';

function getCountryStrength(state: GameState, countryId: string): number {
  let sum = 0;
  for (const a of Object.values(state.armies)) {
    if (a.countryId === countryId) sum += getArmyTotal(a.units);
  }
  return sum;
}

export function tickAI(
  state: GameState,
  mapData: MapDataStatic,
  executeAction: (state: GameState, mapData: MapDataStatic, countryId: string, action: ClientAction) => void
) {
  const cadence = state.difficulty === 'hard' ? 2 : state.difficulty === 'normal' ? 4 : 7;
  const countryIds = Object.keys(state.countries);

  for (let i = 0; i < countryIds.length; i++) {
    const cid = countryIds[i];
    const country = state.countries[cid];
    if (!country || country.isHuman || country.eliminated) continue;

    if ((state.day + i) % cadence !== 0) continue;

    // -1. Resolve any active dynamic events targeting this AI country
    const pendingAiEvents = (state.activeEvents || []).filter((e) => e.countryId === cid);
    for (const ev of pendingAiEvents) {
      if (ev.choices.length === 0) continue;
      let picked = ev.choices[0];
      if ((country.society?.warWeariness || 0) >= 50 || (country.politics?.stability || 70) < 55) {
        const calmChoice = ev.choices.find(
          (c) => (c.outcomes.stabilityDelta || 0) > 0 || (c.outcomes.warWearinessDelta || 0) < 0
        );
        if (calmChoice) picked = calmChoice;
      }
      executeAction(state, mapData, cid, {
        type: 'RESOLVE_EVENT',
        instanceId: ev.instanceId,
        choiceId: picked.id,
      });
    }

    const ownedProvs = Object.values(state.provinces).filter((p) => p.controllerId === cid);
    if (ownedProvs.length === 0) continue;

    const atWarWith = new Set<string>();
    for (const rel of Object.values(state.relations)) {
      if (!rel.atWar) continue;
      if (rel.countryA === cid) atWarWith.add(rel.countryB);
      if (rel.countryB === cid) atWarWith.add(rel.countryA);
    }
    const isAtWar = atWarWith.size > 0;

    // 0a0. Relocate fallen capital if possible
    if (
      country.capitalFallen &&
      !country.capitalRelocation &&
      (country.politics?.politicalPower ?? 0) >= 20 &&
      country.money >= 6000
    ) {
      const safeChoices = [...ownedProvs].sort((a, b) => {
        const aOwn = a.ownerId === cid ? 1 : 0;
        const bOwn = b.ownerId === cid ? 1 : 0;
        if (aOwn !== bOwn) return bOwn - aOwn;
        return b.buildings.factory * 10 + b.population / 100000 - (a.buildings.factory * 10 + a.population / 100000);
      });
      if (safeChoices[0]) {
        executeAction(state, mapData, cid, {
          type: 'RELOCATE_CAPITAL',
          provinceId: safeChoices[0].id,
        });
      }
    }

    // 0a1. Suppress critical partisan resistance in occupied territories
    const highResOcc = ownedProvs
      .filter((p) => p.ownerId !== cid && (p.resistance || 0) >= 52)
      .sort((a, b) => (b.resistance || 0) - (a.resistance || 0));
    if (
      highResOcc.length > 0 &&
      (country.politics?.politicalPower ?? 0) >= 10 &&
      country.money >= 4500
    ) {
      executeAction(state, mapData, cid, {
        type: 'SUPPRESS_RESISTANCE',
        provinceId: highResOcc[0].id,
      });
    }

    // 0a2. Proactive AI Peace Diplomacy (decisive victory or severe war weariness)
    if (isAtWar && country.diplomacyPoints >= 15) {
      for (const eid of atWarWith) {
        const enemy = state.countries[eid];
        if (!enemy || enemy.eliminated) continue;
        const alreadyOffered = (state.peaceOffers || []).some(
          (o) => o.fromCountryId === cid && o.toCountryId === eid
        );
        if (alreadyOffered) continue;

        const ws = calculateWarScoreBreakdown(state, mapData, cid, eid);
        const rel = getRelation(state.relations, cid, eid);
        const warAge = state.day - (rel.warStartDay ?? state.day);

        if (ws.scoreForA >= 44 || (enemy.capitalFallen && ws.scoreForA >= 30)) {
          const occByUs = Object.values(state.provinces)
            .filter((p) => p.ownerId === eid && p.controllerId === cid)
            .sort(
              (a, b) =>
                getProvinceWarscoreCost(state, a.id, true, mapData) -
                getProvinceWarscoreCost(state, b.id, true, mapData)
            );
          let budget = Math.max(10, ws.sideAPoints);
          const demands: string[] = [];
          for (const p of occByUs) {
            const cost = getProvinceWarscoreCost(state, p.id, true, mapData);
            if (demands.length < occByUs.length && budget >= cost + 2) {
              demands.push(p.id);
              budget -= cost;
            }
          }
          if (demands.length > 0 || ws.scoreForA >= 55) {
            executeAction(state, mapData, cid, {
              type: 'SEND_PEACE_OFFER',
              targetCountryId: eid,
              terms: {
                treatyType: 'negotiated',
                demandProvinceIds: demands,
                cedeProvinceIds: [],
                vassalizeTarget: false,
                becomeVassal: false,
                demandMoney: budget >= 8 ? Math.min(8000, Math.round(enemy.money * 0.25)) : 0,
                demandManpower: 0,
                reparationsPct: budget >= 10 ? 10 : 0,
                truceDays: 40,
                includeAllies: true,
              },
            });
            break;
          }
        } else if (
          warAge >= 25 &&
          (((country.society?.warWeariness || 0) >= 58 && Math.abs(ws.scoreForA) <= 18) ||
            (ws.surrenderProgressA >= 78 && ws.scoreForA <= -25))
        ) {
          executeAction(state, mapData, cid, {
            type: 'SEND_PEACE_OFFER',
            targetCountryId: eid,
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
          break;
        }
      }
    }

    // 0a. Formable Nation Decision (AI Parity)
    const countryFormables = getFormablesForCountry(cid);
    const eligibleFormables = countryFormables
      .filter((spec) => evaluateFormable(state, mapData, cid, spec).eligible)
      .sort((a, b) => b.tier - a.tier);
    if (eligibleFormables.length > 0) {
      executeAction(state, mapData, cid, {
        type: 'FORM_NATION',
        formableId: eligibleFormables[0].id,
      });
    }

    // Build set of desired formable target provinces for strategic prioritization
    const desiredFormableTargetProvs = new Set<string>();
    for (const spec of countryFormables) {
      const ev = evaluateFormable(state, mapData, cid, spec);
      if (ev.mapSupported && !ev.alreadyFormed && ev.progressPct >= 30) {
        for (const pid of ev.missingIds) desiredFormableTargetProvs.add(pid);
      }
    }

    // 0. Fiscal & Social Policy + Debt Management + Crisis Decisions
    if (country.policies && country.macro) {
      const desiredReserve = state.difficulty === 'hard' ? 4500 : 6500;
      if (country.macro.debt > 1200 && country.money > desiredReserve + 3500) {
        executeAction(state, mapData, cid, {
          type: 'PAY_DEBT',
          amount: Math.min(country.macro.debt, country.money - desiredReserve),
        });
      }

      const policyPatch: Partial<typeof country.policies> = {};
      if (country.macro.debt > 7000 || country.economy.netIncome < -120) {
        if (country.policies.taxRate !== 'high') policyPatch.taxRate = 'high';
        if (!isAtWar && country.policies.defenseBudget === 'high') policyPatch.defenseBudget = 'medium';
        if (country.policies.infraInvestment === 'high') policyPatch.infraInvestment = 'medium';
      } else if (country.economy.netIncome > 350 && country.macro.debt === 0) {
        if (country.policies.taxRate === 'high') policyPatch.taxRate = 'medium';
        if (isAtWar && country.policies.defenseBudget !== 'high') policyPatch.defenseBudget = 'high';
        if (!isAtWar && country.policies.infraInvestment !== 'high') policyPatch.infraInvestment = 'high';
      }

      if (isAtWar && country.manpower < 9000 && country.policies.conscriptionLaw === 'volunteer') {
        policyPatch.conscriptionLaw = 'limited';
      } else if (isAtWar && country.manpower < 5000 && country.policies.conscriptionLaw === 'limited') {
        policyPatch.conscriptionLaw = 'extensive';
      } else if (!isAtWar && country.policies.conscriptionLaw === 'all_adults') {
        policyPatch.conscriptionLaw = 'limited';
      }

      if (Object.keys(policyPatch).length > 0) {
        executeAction(state, mapData, cid, { type: 'UPDATE_POLICIES', policies: policyPatch });
      }

      // Crisis, war weariness & strategic political decisions (shared evaluator parity)
      const crises = country.activeCrises || [];
      const tryDecision = (decisionId: (typeof POLITICAL_DECISIONS)[number]['id']) => {
        const spec = POLITICAL_DECISIONS.find((d) => d.id === decisionId);
        if (!spec) return false;
        if (!evaluatePoliticalDecision(state, cid, spec).canExecute) return false;
        executeAction(state, mapData, cid, { type: 'POLITICAL_DECISION', decisionId });
        return true;
      };

      if (crises.includes('inflation_spike')) {
        if (!tryDecision('currency_stabilization')) tryDecision('anti_inflation_package');
      } else if (crises.includes('unemployment_crisis')) tryDecision('public_works');
      else if (crises.includes('resource_shortage')) {
        if (!tryDecision('industrial_subsidy')) tryDecision('rationing_decree');
        if (country.money > 14000) {
          const shortRes = (['oil', 'iron', 'food'] as const).find((r) => (country.resources?.[r] ?? 0) <= 5);
          if (shortRes) {
            executeAction(state, mapData, cid, { type: 'MARKET_TRADE', resource: shortRes, side: 'buy', amount: 25 });
          }
        }
      } else if (crises.includes('debt_crisis')) tryDecision('austerity_budget');
      else if ((country.society?.warWeariness || 0) >= 56) {
        if (!tryDecision('war_exhaustion_relief') && !tryDecision('peace_demonstration_concession')) {
          tryDecision('civic_festival');
        }
      } else if (isAtWar && country.manpower < 5000) tryDecision('emergency_mobilization');
      else if ((country.politics?.stability ?? 70) < 52 && (country.society?.warWeariness ?? 0) >= 25) {
        if (!tryDecision('national_emergency_act')) tryDecision('civic_festival');
      } else if (highResOcc.length > 0 && (highResOcc[0].resistance || 0) >= 48) {
        if (!tryDecision('occupation_martial_law')) tryDecision('collaboration_administration');
      } else if ((country.society?.warWeariness || 0) >= 38) {
        if (!tryDecision('civic_festival')) tryDecision('propaganda_broadcast');
      } else if ((country.politics?.rulingSupport ?? 65) < 48) {
        if (!tryDecision('military_parade')) tryDecision('opposition_crackdown');
      } else if (!isAtWar && (country.politics?.politicalPower ?? 0) >= 95) {
        if (!tryDecision('university_grant')) tryDecision('trade_fair');
      }
    }

    // 1. Research: keep slots busy
    if (country.activeResearch.length < country.maxResearchSlots && country.money > 8000) {
      const available = TECH_TREE.filter(
        (t) =>
          !country.researchedTechs.includes(t.id) &&
          !country.activeResearch.some((r) => r.techId === t.id) &&
          t.cost <= country.money * 0.65 &&
          t.prerequisites.every((p) => country.researchedTechs.includes(p))
      );
      if (available.length > 0) {
        const pick =
          available.find((t) => ['infantry', 'economy', 'tank', 'artillery'].includes(t.category)) ||
          available[0];
        executeAction(state, mapData, cid, { type: 'START_RESEARCH', techId: pick.id });
      }
    }

    // 2. Repair bombed infrastructure first, then build factories, housing, or roads
    const damagedProv = ownedProvs.find((p) => getProvinceTotalDamagedCount(p) > 0);
    if (damagedProv) {
      const repairCost = getProvinceRepairCost(damagedProv);
      if (repairCost > 0 && country.money >= repairCost + 3000) {
        executeAction(state, mapData, cid, {
          type: 'REPAIR_INFRASTRUCTURE',
          provinceId: damagedProv.id,
        });
      }
    }

    const capitalProv =
      ownedProvs.find((p) => mapData.provinces.find((mp) => mp.id === p.id)?.isCapital) || ownedProvs[0];

    if (country.money > 22000 && capitalProv.constructions.length < 2 && !(country.macro?.debt > 8000)) {
      if (country.manpower < 12000 && capitalProv.buildings.housing < BUILDINGS.housing.maxPerProvince) {
        executeAction(state, mapData, cid, {
          type: 'BUILD_STRUCTURE',
          provinceId: capitalProv.id,
          buildingType: 'housing',
        });
      } else if (capitalProv.buildings.factory < BUILDINGS.factory.maxPerProvince && Math.random() < 0.55) {
        executeAction(state, mapData, cid, {
          type: 'BUILD_STRUCTURE',
          provinceId: capitalProv.id,
          buildingType: 'factory',
        });
      } else if (capitalProv.buildings.road < 3) {
        executeAction(state, mapData, cid, {
          type: 'BUILD_STRUCTURE',
          provinceId: capitalProv.id,
          buildingType: 'road',
        });
      }
    }

    // 3. Recruit troops (balanced composition, avoid bankruptcy & respect demilitarization)
    const desiredReserve = state.difficulty === 'hard' ? 4000 : 6000;
    const isDemilitarized = Boolean(country.demilitarizedUntilDay && state.day < country.demilitarizedUntilDay);
    if (
      !isDemilitarized &&
      country.money > desiredReserve &&
      country.manpower >= 2000 &&
      country.economy.netIncome > -150 &&
      !country.macro?.bankrupt &&
      country.trainingQueue.length < 3
    ) {
      const myArmies = Object.values(state.armies).filter((a) => a.countryId === cid);
      const totalInf = myArmies.reduce((s, a) => s + a.units.infantry, 0);
      const totalTank = myArmies.reduce((s, a) => s + a.units.tank, 0);
      const totalArt = myArmies.reduce((s, a) => s + a.units.artillery, 0);
      const totalAt = myArmies.reduce((s, a) => s + a.units.antitank, 0);
      const totalAa = myArmies.reduce((s, a) => s + a.units.antiair, 0);

      let unitToBuy: LandUnitType = 'infantry';
      if (country.researchedTechs.includes('tank_1') && totalTank < totalInf * 0.25 && country.money > 10000) {
        unitToBuy = 'tank';
      } else if (totalArt < totalInf * 0.2 && country.money > 7000) {
        unitToBuy = 'artillery';
      } else if (totalAt < totalInf * 0.18 && country.money > 6000) {
        unitToBuy = 'antitank';
      } else if (country.researchedTechs.includes('art_aa') && totalAa < totalInf * 0.12 && country.money > 5000) {
        unitToBuy = 'antiair';
      }

      if (country.money >= LAND_UNITS[unitToBuy].moneyCost) {
        executeAction(state, mapData, cid, {
          type: 'RECRUIT_UNIT',
          unitType: unitToBuy,
          provinceId: capitalProv.id,
        });
      }
    } else if (country.manpower < 3000 && country.money > 18000) {
      executeAction(state, mapData, cid, { type: 'BUY_MANPOWER_CAMPAIGN' });
    }

    // 4. Unlock & assign a commander if diplomacy points allow
    if (country.diplomacyPoints >= 65) {
      const lockedCmd = Object.values(country.commanders).find((c) => !c.unlocked);
      if (lockedCmd) {
        executeAction(state, mapData, cid, { type: 'UNLOCK_COMMANDER', commanderId: lockedCmd.id });
      }
    }
    const freeCmd = Object.values(country.commanders).find((c) => c.unlocked && !c.assignedArmyId);
    if (freeCmd) {
      const unassignedArmy = Object.values(state.armies)
        .filter((a) => a.countryId === cid && !a.commanderId)
        .sort((a, b) => getArmyTotal(b.units) - getArmyTotal(a.units))[0];
      if (unassignedArmy) {
        executeAction(state, mapData, cid, {
          type: 'ASSIGN_COMMANDER',
          commanderId: freeCmd.id,
          armyId: unassignedArmy.id,
        });
      }
    }

    // 5. Warfare: Frontline Strategic Orders, Tactical Decisions, Naval/Air Ops & Homeland Interception
    if (atWarWith.size > 0) {
      // Update AI frontline strategic posture
      const myStr = getCountryStrength(state, cid);
      for (const fl of Object.values(state.frontlines || {})) {
        if (fl.countryId !== cid) continue;
        const enemyStr = getCountryStrength(state, fl.enemyCountryId);
        let desiredOrder: FrontlineOrder = 'defend';
        if (myStr >= enemyStr * 1.18) desiredOrder = 'attack';
        else if (myStr < enemyStr * 0.72) desiredOrder = 'entrench';
        if (fl.order !== desiredOrder) {
          executeAction(state, mapData, cid, {
            type: 'SET_FRONTLINE_ORDER',
            frontlineId: fl.id,
            order: desiredOrder,
          });
        }
      }

      // Live tactical battle decisions
      for (const battle of Object.values(state.battles)) {
        if (battle.attackerCountryId !== cid && battle.defenderCountryId !== cid) continue;
        const isAtk = battle.attackerCountryId === cid;
        const lastDay = isAtk ? battle.tacticalDecision?.attackerDay : battle.tacticalDecision?.defenderDay;
        if (lastDay !== undefined && state.day - lastDay < 4) continue;
        if (!isAtk && battle.progress > 60 && battle.defender.currentStrength > 2) {
          executeAction(state, mapData, cid, { type: 'BATTLE_TACTICAL_CHOICE', battleId: battle.id, choice: 'hold_line' });
        } else if (isAtk && battle.progress >= 48 && battle.attacker.currentStrength >= battle.defender.currentStrength * 1.1) {
          executeAction(state, mapData, cid, { type: 'BATTLE_TACTICAL_CHOICE', battleId: battle.id, choice: 'counterattack' });
        }
      }

      // Naval convoy escort / raid / patrol sorties
      for (const fleet of Object.values(state.fleets)) {
        if (fleet.countryId !== cid || fleet.isAtSea || fleet.ships.length === 0) continue;
        const portMp = mapData.provinces.find((p) => p.id === fleet.locationId);
        const seaTarget = portMp?.seaNeighbors?.[0];
        if (!seaTarget) continue;
        const hasSubs = fleet.ships.some((s) => s.type === 'submarine');
        const hasWarships = fleet.ships.some((s) => s.type === 'destroyer' || s.type === 'cruiser' || s.type === 'battleship' || s.type === 'carrier');
        const mission = hasSubs && !hasWarships ? 'raid' : hasWarships ? 'patrol' : 'escort';
        executeAction(state, mapData, cid, {
          type: 'MOVE_FLEET',
          fleetId: fleet.id,
          targetSeaZoneId: seaTarget,
          mission,
        });
      }

      // Air wing war missions (bombers bomb enemy industrial border, fighters gain air superiority)
      const firstEnemyProv = Object.values(state.provinces).find((p) => atWarWith.has(p.controllerId));
      if (firstEnemyProv) {
        for (const wing of Object.values(state.airWings)) {
          if (wing.countryId !== cid || wing.count <= 0) continue;
          const desiredMission = wing.type === 'bomber' ? 'bombing' : wing.type === 'cas' ? 'cas' : 'air_superiority';
          if (wing.mission !== desiredMission || wing.targetProvinceId !== firstEnemyProv.id) {
            executeAction(state, mapData, cid, {
              type: 'SET_AIR_MISSION',
              wingId: wing.id,
              mission: desiredMission,
              targetProvinceId: firstEnemyProv.id,
            });
          }
        }
      }
    }

    const myArmies = Object.values(state.armies).filter(
      (a) => a.countryId === cid && !a.inBattleId && a.path.length === 0 && getArmyTotal(a.units) > 0
    );

    if (atWarWith.size > 0) {
      const threatenedProvIds: string[] = [];
      for (const battle of Object.values(state.battles)) {
        if (battle.defenderCountryId === cid) threatenedProvIds.push(battle.provinceId);
      }
      const threateningEnemies = Object.values(state.armies).filter(
        (ea) =>
          atWarWith.has(ea.countryId) &&
          getArmyTotal(ea.units) > 0 &&
          (ea.path.some((pid) => state.provinces[pid]?.controllerId === cid) ||
            mapData.provinces
              .find((mp) => mp.id === ea.provinceId)
              ?.neighbors.some((nb) => state.provinces[nb]?.controllerId === cid))
      );
      for (const te of threateningEnemies) {
        const targetedOwn = te.path.find((pid) => state.provinces[pid]?.controllerId === cid);
        if (targetedOwn && !threatenedProvIds.includes(targetedOwn)) {
          threatenedProvIds.push(targetedOwn);
        }
      }

      for (const army of myArmies) {
        const str = getArmyTotal(army.units);
        if (str < 2) continue;

        const curProvState = state.provinces[army.provinceId];
        if (
          curProvState &&
          curProvState.controllerId !== cid &&
          atWarWith.has(curProvState.controllerId)
        ) {
          continue;
        }

        const staticProv = mapData.provinces.find((p) => p.id === army.provinceId);
        if (!staticProv) continue;

        let targetId: string | null = null;
        let bestScore = -999;

        if (threatenedProvIds.length > 0) {
          const capThreat = threatenedProvIds.includes(capitalProv.id) ? capitalProv.id : threatenedProvIds[0];
          if (army.provinceId !== capThreat) {
            targetId = capThreat;
          }
        }

        if (!targetId) {
          for (const nbId of staticProv.neighbors) {
            const nbProv = state.provinces[nbId];
            if (!nbProv || !atWarWith.has(nbProv.controllerId)) continue;
            const defStr = Object.values(state.armies)
              .filter((a) => a.provinceId === nbId && atWarWith.has(a.countryId))
              .reduce((s, a) => s + getArmyTotal(a.units), 0);

            if (defStr > 0 && str >= defStr * (state.difficulty === 'easy' ? 1.15 : 0.72)) {
              const score = 600 + (str - defStr);
              if (score > bestScore) {
                bestScore = score;
                targetId = nbId;
              }
            } else if (defStr === 0) {
              const score = threateningEnemies.some((te) => te.provinceId === nbId) ? 700 : 300;
              if (score > bestScore) {
                bestScore = score;
                targetId = nbId;
              }
            }
          }
        }

        if (!targetId) {
          const visited = new Set<string>([army.provinceId]);
          const q: string[] = [army.provinceId];
          while (q.length > 0 && !targetId) {
            const cur = q.shift()!;
            const curMp = mapData.provinces.find((p) => p.id === cur);
            if (!curMp) continue;
            for (const nb of curMp.neighbors) {
              if (visited.has(nb)) continue;
              visited.add(nb);
              const nbProv = state.provinces[nb];
              if (nbProv && atWarWith.has(nbProv.controllerId)) {
                targetId = nb;
                break;
              }
              if (nbProv && nbProv.controllerId === cid) {
                q.push(nb);
              }
            }
          }
        }

        if (targetId) {
          executeAction(state, mapData, cid, {
            type: 'MOVE_ARMY',
            armyId: army.id,
            targetProvinceId: targetId,
          });
        }
      }
    } else {
      // Peacetime: garrison high-resistance occupied provinces first, then position armies onto borders
      const ungarrisonedResProv = ownedProvs.find(
        (op) =>
          op.ownerId !== cid &&
          (op.resistance || 0) >= 45 &&
          !Object.values(state.armies).some(
            (a) => a.provinceId === op.id && a.countryId === cid && getArmyTotal(a.units) > 0
          )
      );
      if (ungarrisonedResProv && myArmies.length > 0) {
        const garrisonUnit = myArmies[0];
        executeAction(state, mapData, cid, {
          type: 'MOVE_ARMY',
          armyId: garrisonUnit.id,
          targetProvinceId: ungarrisonedResProv.id,
        });
      }

      const borderProvs = ownedProvs.filter((op) => {
        const sp = mapData.provinces.find((p) => p.id === op.id);
        return sp?.neighbors.some((nb) => state.provinces[nb]?.controllerId !== cid);
      });
      if (borderProvs.length > 0 && myArmies.length > 0) {
        for (const army of myArmies) {
          if (ungarrisonedResProv && army.id === myArmies[0].id) continue;
          const isOnBorder = borderProvs.some((bp) => bp.id === army.provinceId);
          if (!isOnBorder && Math.random() < 0.35) {
            const target = borderProvs[Math.floor(Math.random() * borderProvs.length)];
            executeAction(state, mapData, cid, {
              type: 'MOVE_ARMY',
              armyId: army.id,
              targetProvinceId: target.id,
            });
          }
        }
      }

      // Structured AI Diplomacy respecting DP capacity, cooldowns, and evaluator
      if (state.day > 15 && country.diplomacyPoints >= 30 && Math.random() < (state.difficulty === 'hard' ? 0.1 : 0.05)) {
        const myStrength = getCountryStrength(state, cid);
        const neighborCountries = new Set<string>();
        for (const op of ownedProvs) {
          const sp = mapData.provinces.find((p) => p.id === op.id);
          for (const nb of sp?.neighbors || []) {
            const owner = state.provinces[nb]?.controllerId;
            if (owner && owner !== cid) neighborCountries.add(owner);
          }
        }

        const hasCapacity = (country.diplomaticCapacityUsed || 0) < (country.diplomaticCapacityMax || 6);

        for (const nbCid of neighborCountries) {
          if (country.vassalOfId === nbCid) continue;
          const rel = getRelation(state.relations, cid, nbCid);
          if (rel.atWar) continue;
          const nbCountry = state.countries[nbCid];
          if (!nbCountry || nbCountry.eliminated || nbCountry.vassalOfId === cid) continue;
          const nbStrength = getCountryStrength(state, nbCid);
          const cd = country.diplomacyCooldowns || {};

          const holdsFormableTarget = ownedProvs.length > 0 && Array.from(desiredFormableTargetProvs).some(
            (pid) => state.provinces[pid]?.controllerId === nbCid
          );
          const truceActive = Boolean(rel.truceUntilDay && state.day < rel.truceUntilDay);
          if (
            !truceActive &&
            !rel.allied &&
            !rel.nonAggression &&
            !rel.defensivePact &&
            country.diplomacyPoints >= 40 &&
            myStrength >= Math.max(12, nbStrength * (holdsFormableTarget ? 1.2 : 1.45)) &&
            (country.ideology !== 'democracy' || holdsFormableTarget) &&
            (country.society?.warWeariness || 0) < 35
          ) {
            executeAction(state, mapData, cid, {
              type: 'DIPLOMACY_ACTION',
              targetCountryId: nbCid,
              action: 'declare_war',
            });
            break;
          } else if (
            hasCapacity &&
            !rel.tradeAgreement &&
            !rel.embargoedByA &&
            !rel.embargoedByB &&
            !cd[`trade_agreement_${nbCid}`] &&
            nbCountry.ideology === country.ideology &&
            evaluateDiplomaticProposal(state, cid, nbCid, 'trade_agreement').accept
          ) {
            executeAction(state, mapData, cid, {
              type: 'DIPLOMACY_ACTION',
              targetCountryId: nbCid,
              action: 'trade_agreement',
            });
            break;
          } else if (
            hasCapacity &&
            !rel.defensivePact &&
            !rel.allied &&
            !cd[`defensive_pact_${nbCid}`] &&
            nbCountry.ideology === country.ideology &&
            evaluateDiplomaticProposal(state, cid, nbCid, 'defensive_pact').accept &&
            Math.random() < 0.35
          ) {
            executeAction(state, mapData, cid, {
              type: 'DIPLOMACY_ACTION',
              targetCountryId: nbCid,
              action: 'defensive_pact',
            });
            break;
          }
        }
      }
    }
  }
}
