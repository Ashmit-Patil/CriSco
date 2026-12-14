import { db } from '../db/database.js';

export interface SquadPlayer {
  id: string;
  match_id: string;
  team_id: string;
  player_key: string;
  display_name: string;
  is_registered: number;
  is_accepted: number;
  squad_role: 'playing_xi' | 'sub' | 'impact' | 'bench' | 'support_staff';
  is_captain: number;
  is_wk: number;
  batting_hand: 'right' | 'left';
  bowling_arm: 'right' | 'left';
  bowling_style: string;
  playing_role: string;
  entered_as_impact: number;
  batting_order: number;
}

export interface BallRow {
  id: string;
  match_id: string;
  innings_number: number;
  seq: number;
  over_number: number;
  ball_in_over: number;
  striker_key: string;
  non_striker_key: string;
  bowler_key: string;
  runs_scored: number;
  extra_type: 'none' | 'wide' | 'noball' | 'bye' | 'legbye';
  extra_runs: number;
  total_runs: number;
  is_legal: number;
  is_four: number;
  is_six: number;
  is_wicket: number;
  wicket_type:
    | 'none'
    | 'bowled'
    | 'lbw'
    | 'stumped'
    | 'caught'
    | 'run_out'
    | 'hit_wicket'
    | 'retired_hurt'
    | 'retired_declared';
  dismissed_key: string;
  fielder_key: string;
  fielder_name: string;
  assist_fielder_key: string;
  assist_fielder_name: string;
  runout_end: 'none' | 'batsman_end' | 'bowler_end';
  direct_throw: number;
  half_criss: number;
  outfield_zone: string;
  outfield_x: number;
  outfield_y: number;
  commentary: string;
  is_super_over: number;
  created_at: string;
}

export function formatPlayerLabel(p: Pick<SquadPlayer, 'display_name' | 'is_registered' | 'is_accepted'>): string {
  const needsHash = p.is_registered === 0 || p.is_accepted === 0;
  const clean = p.display_name.startsWith('#') ? p.display_name.slice(1) : p.display_name;
  return needsHash ? `#${clean}` : clean;
}

export function ballsToOvers(legalBalls: number): string {
  const overs = Math.floor(legalBalls / 6);
  const rem = legalBalls % 6;
  return `${overs}.${rem}`;
}

export function ballsToDecimalOvers(legalBalls: number): number {
  return legalBalls / 6;
}

export interface BatterStats {
  playerKey: string;
  name: string;
  isCaptain: boolean;
  isWk: boolean;
  battingHand: 'right' | 'left';
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  isOut: boolean;
  isRetired: boolean;
  retiredType: 'none' | 'retired_hurt' | 'retired_declared';
  dismissalText: string;
  didBat: boolean;
}

export interface BowlerStats {
  playerKey: string;
  name: string;
  bowlingArm: 'right' | 'left';
  bowlingStyle: string;
  legalBalls: number;
  overs: string;
  maidens: number;
  runs: number;
  wickets: number;
  bowledOrLbwWickets: number;
  dotBalls: number;
  noBalls: number;
  wides: number;
  economy: number;
}

export interface FallOfWicket {
  wicketNumber: number;
  playerKey: string;
  playerName: string;
  score: number;
  over: string;
}

export interface Partnership {
  batter1Key: string;
  batter1Name: string;
  batter1Runs: number;
  batter1Balls: number;
  batter2Key: string;
  batter2Name: string;
  batter2Runs: number;
  batter2Balls: number;
  totalRuns: number;
  totalBalls: number;
}

export interface OverBallPill {
  id: string;
  seq: number;
  label: string;
  runs: number;
  extraType: string;
  isWicket: boolean;
  isFour: boolean;
  isSix: boolean;
  isLegal: boolean;
  bowlerKey: string;
  strikerKey: string;
  outfieldZone: string;
  outfieldX: number;
  outfieldY: number;
}

export interface OverSummary {
  overNumber: number;
  displayOver: number;
  runsInOver: number;
  wicketsInOver: number;
  cumulativeScore: number;
  cumulativeWickets: number;
  bowlerKey: string;
  bowlerName: string;
  battersText: string;
  balls: OverBallPill[];
}

export interface InningsComputed {
  inningsNumber: number;
  battingTeamId: string;
  battingTeamName: string;
  battingTeamShort: string;
  bowlingTeamId: string;
  bowlingTeamName: string;
  bowlingTeamShort: string;
  totalRuns: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  extras: {
    total: number;
    byes: number;
    legByes: number;
    wides: number;
    noBalls: number;
    penalty: number;
  };
  batters: BatterStats[];
  didNotBat: { playerKey: string; name: string }[];
  bowlers: BowlerStats[];
  fallOfWickets: FallOfWicket[];
  partnerships: Partnership[];
  oversSummary: OverSummary[];
  balls: (BallRow & {
    overLabel: string;
    strikerName: string;
    nonStrikerName: string;
    bowlerName: string;
  })[];
}

export interface PlayerMvpBreakdown {
  playerKey: string;
  name: string;
  teamId: string;
  teamShort: string;
  playingRole: string;
  battingPoints: number;
  bowlingPoints: number;
  fieldingPoints: number;
  economyPoints: number;
  strikeRatePoints: number;
  rawMvpPoints: number;
  mvpRating10: number;
  runs: number;
  ballsFaced: number;
  fours: number;
  sixes: number;
  wickets: number;
  runsConceded: number;
  legalBallsBowled: number;
  catches: number;
  stumpings: number;
  runOuts: number;
}

function getBattingSrPoints(sr: number): number {
  if (sr > 200) return 8;
  if (sr > 170) return 6;
  if (sr > 140) return 4;
  if (sr > 120) return 2;
  if (sr > 80) return 0;
  if (sr > 60) return -2;
  if (sr > 40) return -4;
  return -6;
}

function getEconomyPoints(eco: number): number {
  if (eco < 3.0) return 8;
  if (eco < 4.0) return 6;
  if (eco < 5.0) return 4;
  if (eco <= 6.0) return 2;
  if (eco <= 8.0) return 0;
  if (eco <= 10.0) return -2;
  if (eco <= 12.0) return -4;
  return -6;
}

function getBattingMilestoneBonus(runs: number): number {
  if (runs < 25) return 0;
  if (runs < 50) return 4;
  if (runs < 75) return 8;
  if (runs < 100) return 12;
  const extraFifties = Math.floor((runs - 100) / 50);
  return 16 + extraFifties * 8;
}

function getBowlingHaulBonus(wickets: number): number {
  if (wickets < 3) return 0;
  if (wickets === 3) return 4;
  if (wickets === 4) return 8;
  if (wickets === 5) return 12;
  const extraFiveHauls = Math.floor((wickets - 5) / 5);
  return 12 + extraFiveHauls * 8;
}

export function scaleMvpTo10(rawPoints: number): number {
  if (rawPoints <= 0) return 0;
  const scaled = Math.min(10, rawPoints / 12);
  return Number(scaled.toFixed(2));
}

export function computeInnings(
  match: any,
  inningsNumber: number,
  battingTeam: any,
  bowlingTeam: any,
  squads: SquadPlayer[],
  balls: BallRow[],
  includeSuperOver = false
): InningsComputed {
  const playerMap = new Map<string, SquadPlayer>();
  for (const s of squads) {
    playerMap.set(s.player_key, s);
  }
  const getLabel = (key: string) => {
    const p = playerMap.get(key);
    return p ? formatPlayerLabel(p) : key;
  };

  const batterMap = new Map<string, BatterStats>();
  const batterOrder: string[] = [];
  const bowlerMap = new Map<string, BowlerStats>();
  const bowlerOrder: string[] = [];

  const ensureBatter = (key: string) => {
    if (!key) return null;
    if (!batterMap.has(key)) {
      const p = playerMap.get(key);
      batterOrder.push(key);
      batterMap.set(key, {
        playerKey: key,
        name: getLabel(key),
        isCaptain: Boolean(p?.is_captain),
        isWk: Boolean(p?.is_wk),
        battingHand: (p?.batting_hand as 'right' | 'left') || 'right',
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        strikeRate: 0,
        isOut: false,
        isRetired: false,
        retiredType: 'none',
        dismissalText: 'not out',
        didBat: true,
      });
    }
    return batterMap.get(key)!;
  };

  const ensureBowler = (key: string) => {
    if (!key) return null;
    if (!bowlerMap.has(key)) {
      const p = playerMap.get(key);
      bowlerOrder.push(key);
      bowlerMap.set(key, {
        playerKey: key,
        name: getLabel(key),
        bowlingArm: (p?.bowling_arm as 'right' | 'left') || 'right',
        bowlingStyle: p?.bowling_style || 'Medium Fast',
        legalBalls: 0,
        overs: '0.0',
        maidens: 0,
        runs: 0,
        wickets: 0,
        bowledOrLbwWickets: 0,
        dotBalls: 0,
        noBalls: 0,
        wides: 0,
        economy: 0,
      });
    }
    return bowlerMap.get(key)!;
  };

  let totalRuns = 0;
  let wickets = 0;
  let legalBalls = 0;
  const extras = { total: 0, byes: 0, legByes: 0, wides: 0, noBalls: 0, penalty: 0 };
  const fallOfWickets: FallOfWicket[] = [];

  // Partnership tracking
  const partnerships: Partnership[] = [];
  let activePair: {
    b1: string;
    b2: string;
    r1: number;
    ball1: number;
    r2: number;
    ball2: number;
    totalR: number;
    totalB: number;
  } | null = null;

  // Per-over tracking for maidens & OverSummary
  const overBuckets = new Map<
    number,
    {
      overNumber: number;
      bowlerKey: string;
      bowlersSet: Set<string>;
      bowlerRuns: number;
      legalCount: number;
      runsInOver: number;
      wicketsInOver: number;
      endScore: number;
      endWickets: number;
      battersSet: Set<string>;
      pills: OverBallPill[];
    }
  >();

  const enrichedBalls: InningsComputed['balls'] = [];

  for (const b of balls) {
    if (Boolean(b.is_super_over === 1) !== includeSuperOver) continue;
    const striker = ensureBatter(b.striker_key);
    const nonStriker = ensureBatter(b.non_striker_key);
    const bowler = ensureBowler(b.bowler_key);

    if (!activePair && b.striker_key && b.non_striker_key) {
      activePair = {
        b1: b.striker_key,
        b2: b.non_striker_key,
        r1: 0,
        ball1: 0,
        r2: 0,
        ball2: 0,
        totalR: 0,
        totalB: 0,
      };
    }

    totalRuns += b.total_runs;
    if (b.is_legal) {
      legalBalls += 1;
    }

    // Extras breakdown
    if (b.extra_type === 'wide') {
      extras.wides += b.extra_runs;
      extras.total += b.extra_runs;
    } else if (b.extra_type === 'noball') {
      extras.noBalls += b.extra_runs;
      extras.total += b.extra_runs;
    } else if (b.extra_type === 'bye') {
      extras.byes += b.extra_runs;
      extras.total += b.extra_runs;
    } else if (b.extra_type === 'legbye') {
      extras.legByes += b.extra_runs;
      extras.total += b.extra_runs;
    }

    // Batter runs & balls
    const batRuns =
      b.extra_type === 'none' || b.extra_type === 'noball' ? b.runs_scored : 0;
    const countsBallFaced = b.extra_type !== 'wide';
    if (striker) {
      striker.runs += batRuns;
      if (countsBallFaced) striker.balls += 1;
      if (b.is_four) striker.fours += 1;
      if (b.is_six) striker.sixes += 1;
      if (striker.isRetired) {
        striker.isRetired = false;
        striker.retiredType = 'none';
        striker.dismissalText = 'not out';
      }
    }

    // Bowler stats
    const bowlerRuns =
      b.extra_type === 'bye' || b.extra_type === 'legbye' ? 0 : b.total_runs;
    if (bowler) {
      if (b.is_legal) bowler.legalBalls += 1;
      bowler.runs += bowlerRuns;
      if (b.extra_type === 'wide') bowler.wides += b.extra_runs;
      if (b.extra_type === 'noball') bowler.noBalls += 1;
      if (b.is_legal && b.total_runs === 0 && !b.is_wicket) {
        bowler.dotBalls += 1;
      }
    }

    // Partnership update
    if (activePair) {
      activePair.totalR += b.total_runs;
      if (b.extra_type !== 'wide') activePair.totalB += 1;
      if (b.striker_key === activePair.b1) {
        activePair.r1 += batRuns;
        if (countsBallFaced) activePair.ball1 += 1;
      } else if (b.striker_key === activePair.b2) {
        activePair.r2 += batRuns;
        if (countsBallFaced) activePair.ball2 += 1;
      }
    }

    // Wicket handling
    if (b.is_wicket && b.wicket_type !== 'none') {
      const isRetired = b.wicket_type === 'retired_hurt' || b.wicket_type === 'retired_declared';
      const dismissedKey = b.dismissed_key || b.striker_key;
      const dismissedBatter = ensureBatter(dismissedKey);
      const bowlerName = getLabel(b.bowler_key);
      const fielderLabel = b.fielder_key ? getLabel(b.fielder_key) : b.fielder_name || 'Sub';

      if (isRetired) {
        if (dismissedBatter) {
          dismissedBatter.isRetired = true;
          dismissedBatter.retiredType = b.wicket_type as 'retired_hurt' | 'retired_declared';
          dismissedBatter.dismissalText =
            b.wicket_type === 'retired_hurt' ? 'retired hurt' : 'retired out (declared)';
        }
      } else {
        wickets += 1;
        if (dismissedBatter) {
          dismissedBatter.isOut = true;
          if (b.wicket_type === 'bowled') {
            dismissedBatter.dismissalText = `b ${bowlerName}`;
          } else if (b.wicket_type === 'lbw') {
            dismissedBatter.dismissalText = `lbw b ${bowlerName}`;
          } else if (b.wicket_type === 'caught') {
            dismissedBatter.dismissalText =
              b.fielder_key === b.bowler_key
                ? `c & b ${bowlerName}`
                : `c ${fielderLabel} b ${bowlerName}`;
          } else if (b.wicket_type === 'stumped') {
            dismissedBatter.dismissalText = `st ${fielderLabel} b ${bowlerName}`;
          } else if (b.wicket_type === 'hit_wicket') {
            dismissedBatter.dismissalText = `hit wicket b ${bowlerName}`;
          } else if (b.wicket_type === 'run_out') {
            const assist = b.assist_fielder_key
              ? `/${getLabel(b.assist_fielder_key)}`
              : b.assist_fielder_name
              ? `/${b.assist_fielder_name}`
              : '';
            dismissedBatter.dismissalText = `run out (${fielderLabel}${assist})`;
          }
        }

        if (bowler && b.wicket_type !== 'run_out') {
          bowler.wickets += 1;
          if (b.wicket_type === 'bowled' || b.wicket_type === 'lbw') {
            bowler.bowledOrLbwWickets += 1;
          }
        }

        fallOfWickets.push({
          wicketNumber: wickets,
          playerKey: dismissedKey,
          playerName: getLabel(dismissedKey),
          score: totalRuns,
          over: ballsToOvers(legalBalls),
        });
      }

      if (activePair) {
        partnerships.push({
          batter1Key: activePair.b1,
          batter1Name: getLabel(activePair.b1),
          batter1Runs: activePair.r1,
          batter1Balls: activePair.ball1,
          batter2Key: activePair.b2,
          batter2Name: getLabel(activePair.b2),
          batter2Runs: activePair.r2,
          batter2Balls: activePair.ball2,
          totalRuns: activePair.totalR,
          totalBalls: activePair.totalB,
        });
        activePair = null;
      }
    }

    // Over bucket update
    if (!overBuckets.has(b.over_number)) {
      overBuckets.set(b.over_number, {
        overNumber: b.over_number,
        bowlerKey: b.bowler_key,
        bowlersSet: new Set<string>(),
        bowlerRuns: 0,
        legalCount: 0,
        runsInOver: 0,
        wicketsInOver: 0,
        endScore: totalRuns,
        endWickets: wickets,
        battersSet: new Set<string>(),
        pills: [],
      });
    }
    const bucket = overBuckets.get(b.over_number)!;
    if (b.bowler_key) bucket.bowlersSet.add(b.bowler_key);
    bucket.bowlerRuns += bowlerRuns;
    if (b.is_legal) bucket.legalCount += 1;
    bucket.runsInOver += b.total_runs;
    if (b.is_wicket && b.wicket_type !== 'retired_hurt' && b.wicket_type !== 'retired_declared') {
      bucket.wicketsInOver += 1;
    }
    bucket.endScore = totalRuns;
    bucket.endWickets = wickets;
    bucket.battersSet.add(getLabel(b.striker_key));

    let label = String(b.total_runs);
    if (b.is_wicket && b.wicket_type !== 'retired_hurt' && b.wicket_type !== 'retired_declared') {
      if (b.extra_type === 'wide') {
        label = b.total_runs > 1 ? `Wd+${b.total_runs - 1}+W` : 'Wd+W';
      } else if (b.extra_type === 'noball') {
        label = b.runs_scored > 0 ? `Nb+${b.runs_scored}+W` : 'Nb+W';
      } else if (b.extra_type === 'bye') {
        label = `B${b.extra_runs}+W`;
      } else if (b.extra_type === 'legbye') {
        label = `LB${b.extra_runs}+W`;
      } else {
        label = b.total_runs > 0 ? `${b.total_runs}+W` : 'W';
      }
    } else if (b.extra_type === 'wide') {
      label = b.total_runs > 1 ? `Wd${b.total_runs}` : 'Wd';
    } else if (b.extra_type === 'noball') {
      label = b.runs_scored > 0 ? `N${b.runs_scored}` : 'Nb';
    } else if (b.extra_type === 'bye') {
      label = `B${b.extra_runs}`;
    } else if (b.extra_type === 'legbye') {
      label = `LB${b.extra_runs}`;
    } else if (b.total_runs === 0) {
      label = '•';
    }

    bucket.pills.push({
      id: b.id,
      seq: b.seq,
      label,
      runs: b.total_runs,
      extraType: b.extra_type,
      isWicket: Boolean(b.is_wicket),
      isFour: Boolean(b.is_four),
      isSix: Boolean(b.is_six),
      isLegal: Boolean(b.is_legal),
      bowlerKey: b.bowler_key,
      strikerKey: b.striker_key,
      outfieldZone: b.outfield_zone,
      outfieldX: b.outfield_x,
      outfieldY: b.outfield_y,
    });

    const overLabel = `${b.over_number}.${b.ball_in_over}`;
    enrichedBalls.push({
      ...b,
      overLabel,
      strikerName: getLabel(b.striker_key),
      nonStrikerName: getLabel(b.non_striker_key),
      bowlerName: getLabel(b.bowler_key),
    });
  }

  // Push ongoing partnership if active
  if (activePair) {
    partnerships.push({
      batter1Key: activePair.b1,
      batter1Name: getLabel(activePair.b1),
      batter1Runs: activePair.r1,
      batter1Balls: activePair.ball1,
      batter2Key: activePair.b2,
      batter2Name: getLabel(activePair.b2),
      batter2Runs: activePair.r2,
      batter2Balls: activePair.ball2,
      totalRuns: activePair.totalR,
      totalBalls: activePair.totalB,
    });
  }

  // Finalize maidens (only when one bowler bowled all 6 legal balls for 0 runs)
  for (const bucket of overBuckets.values()) {
    if (bucket.legalCount === 6 && bucket.bowlerRuns === 0 && bucket.bowlersSet.size === 1) {
      const bStats = bowlerMap.get(bucket.bowlerKey);
      if (bStats) bStats.maidens += 1;
    }
  }

  const batters: BatterStats[] = batterOrder.map((k) => {
    const b = batterMap.get(k)!;
    b.strikeRate = b.balls > 0 ? Number(((b.runs / b.balls) * 100).toFixed(2)) : 0;
    return b;
  });

  const bowlers: BowlerStats[] = bowlerOrder.map((k) => {
    const bw = bowlerMap.get(k)!;
    bw.overs = ballsToOvers(bw.legalBalls);
    const dec = bw.legalBalls / 6;
    bw.economy = dec > 0 ? Number((bw.runs / dec).toFixed(2)) : 0;
    return bw;
  });

  // Did not bat (batting team Playing XI + entered impact players not in batterMap)
  const didNotBat = squads
    .filter(
      (s) =>
        s.team_id === battingTeam.id &&
        (s.squad_role === 'playing_xi' || (s.squad_role === 'impact' && s.entered_as_impact === 1)) &&
        !batterMap.has(s.player_key)
    )
    .sort((a, b) => a.batting_order - b.batting_order)
    .map((s) => ({ playerKey: s.player_key, name: formatPlayerLabel(s) }));

  const oversSummary: OverSummary[] = Array.from(overBuckets.values())
    .sort((a, b) => b.overNumber - a.overNumber)
    .map((bucket) => ({
      overNumber: bucket.overNumber,
      displayOver: bucket.overNumber + 1,
      runsInOver: bucket.runsInOver,
      wicketsInOver: bucket.wicketsInOver,
      cumulativeScore: bucket.endScore,
      cumulativeWickets: bucket.endWickets,
      bowlerKey: bucket.bowlerKey,
      bowlerName:
        Array.from(bucket.bowlersSet).map(getLabel).join(' & ') || getLabel(bucket.bowlerKey),
      battersText: Array.from(bucket.battersSet).join(' & '),
      balls: bucket.pills,
    }));

  const decOvers = legalBalls / 6;
  const runRate = decOvers > 0 ? Number((totalRuns / decOvers).toFixed(2)) : 0;

  return {
    inningsNumber,
    battingTeamId: battingTeam.id,
    battingTeamName: battingTeam.name,
    battingTeamShort: battingTeam.short_name,
    bowlingTeamId: bowlingTeam.id,
    bowlingTeamName: bowlingTeam.name,
    bowlingTeamShort: bowlingTeam.short_name,
    totalRuns,
    wickets,
    legalBalls,
    overs: ballsToOvers(legalBalls),
    runRate,
    extras,
    batters,
    didNotBat,
    bowlers,
    fallOfWickets,
    partnerships,
    oversSummary,
    balls: enrichedBalls,
  };
}

export function computeMatchMvp(
  match: any,
  inningsList: InningsComputed[],
  squads: SquadPlayer[],
  allBalls: BallRow[]
): PlayerMvpBreakdown[] {
  const scheduledOvers = Number(match.overs_per_innings || 20);
  const minQualBallsBat = Math.max(10, Math.ceil(scheduledOvers * 6 * 0.1));
  const minQualOversBowl = Math.max(2, scheduledOvers * 0.1);

  const playerMap = new Map<string, SquadPlayer>();
  for (const s of squads) {
    playerMap.set(s.player_key, s);
  }

  const mvpMap = new Map<string, PlayerMvpBreakdown>();
  const ensure = (key: string) => {
    const p = playerMap.get(key);
    if (!mvpMap.has(key)) {
      mvpMap.set(key, {
        playerKey: key,
        name: p ? formatPlayerLabel(p) : key,
        teamId: p?.team_id || '',
        teamShort: '',
        playingRole: p?.playing_role || 'Batter',
        battingPoints: 0,
        bowlingPoints: 0,
        fieldingPoints: 0,
        economyPoints: 0,
        strikeRatePoints: 0,
        rawMvpPoints: 0,
        mvpRating10: 0,
        runs: 0,
        ballsFaced: 0,
        fours: 0,
        sixes: 0,
        wickets: 0,
        runsConceded: 0,
        legalBallsBowled: 0,
        catches: 0,
        stumpings: 0,
        runOuts: 0,
      });
    }
    return mvpMap.get(key)!;
  };

  // Per-innings batting, bowling, SR, economy
  for (const inn of inningsList) {
    for (const bat of inn.batters) {
      const m = ensure(bat.playerKey);
      m.runs += bat.runs;
      m.ballsFaced += bat.balls;
      m.fours += bat.fours;
      m.sixes += bat.sixes;

      let batPts = bat.runs * 1 + bat.fours * 1 + bat.sixes * 2;
      batPts += getBattingMilestoneBonus(bat.runs);

      // Duck penalty applies to Batters, Wicket-Keepers and All-Rounders (not pure Bowler)
      const isDuckEligible = m.playingRole.toLowerCase() !== 'bowler';
      if (bat.isOut && bat.runs === 0 && isDuckEligible) {
        batPts -= 3;
      }
      m.battingPoints += batPts;

      if (bat.balls >= minQualBallsBat) {
        m.strikeRatePoints += getBattingSrPoints(bat.strikeRate);
      }
    }

    for (const bowl of inn.bowlers) {
      const m = ensure(bowl.playerKey);
      m.wickets += bowl.wickets;
      m.runsConceded += bowl.runs;
      m.legalBallsBowled += bowl.legalBalls;

      let bowlPts =
        bowl.wickets * 25 +
        bowl.bowledOrLbwWickets * 8 +
        bowl.dotBalls * 1 +
        bowl.maidens * 8 +
        getBowlingHaulBonus(bowl.wickets);
      m.bowlingPoints += bowlPts;

      const oversDec = bowl.legalBalls / 6;
      if (oversDec >= minQualOversBowl) {
        m.economyPoints += getEconomyPoints(bowl.economy);
      }
    }
  }

  // Fielding points across the match (excluding Super Over & regular substitutes)
  const catchesCount = new Map<string, number>();
  const isFieldingEligible = (key: string) => {
    const p = playerMap.get(key);
    if (!p) return false;
    if (p.squad_role === 'sub' && p.entered_as_impact === 0) return false;
    if (p.squad_role === 'bench' || p.squad_role === 'support_staff') return false;
    if (p.squad_role === 'impact' && p.entered_as_impact === 0) return false;
    return true;
  };

  for (const b of allBalls) {
    if (b.is_super_over === 1 || !b.is_wicket) continue;
    const fKey = b.fielder_key;
    if (b.wicket_type === 'caught' && fKey && isFieldingEligible(fKey)) {
      const m = ensure(fKey);
      m.fieldingPoints += 8;
      m.catches += 1;
      catchesCount.set(fKey, (catchesCount.get(fKey) || 0) + 1);
    } else if (b.wicket_type === 'stumped' && fKey && isFieldingEligible(fKey)) {
      const m = ensure(fKey);
      m.fieldingPoints += 12;
      m.stumpings += 1;
    } else if (b.wicket_type === 'run_out') {
      const afKey = b.assist_fielder_key;
      if (afKey && fKey && afKey !== fKey) {
        if (isFieldingEligible(fKey)) {
          const m1 = ensure(fKey);
          m1.fieldingPoints += 6;
          m1.runOuts += 1;
        }
        if (isFieldingEligible(afKey)) {
          const m2 = ensure(afKey);
          m2.fieldingPoints += 6;
          m2.runOuts += 1;
        }
      } else if (fKey && isFieldingEligible(fKey)) {
        const m = ensure(fKey);
        m.fieldingPoints += b.direct_throw ? 12 : 6;
        m.runOuts += 1;
      }
    }
  }

  // 3+ catches bonus awarded once per match
  for (const [fKey, cCount] of catchesCount.entries()) {
    if (cCount >= 3) {
      ensure(fKey).fieldingPoints += 4;
    }
  }

  const list = Array.from(mvpMap.values()).map((m) => {
    m.rawMvpPoints =
      m.battingPoints + m.bowlingPoints + m.fieldingPoints + m.economyPoints + m.strikeRatePoints;
    m.mvpRating10 = scaleMvpTo10(m.rawMvpPoints);
    return m;
  });

  list.sort((a, b) => b.rawMvpPoints - a.rawMvpPoints || b.runs - a.runs || b.wickets - a.wickets);
  return list;
}

export function computeGraphs(inningsList: InningsComputed[], oversLimit: number) {
  const inn1 = inningsList[0] || null;
  const inn2 = inningsList[1] || null;

  const maxOvers = Math.max(
    oversLimit,
    inn1?.oversSummary.length || 0,
    inn2?.oversSummary.length || 0
  );

  const mapByOver = (inn: InningsComputed | null) => {
    const m = new Map<number, OverSummary>();
    if (!inn) return m;
    for (const o of inn.oversSummary) {
      m.set(o.displayOver, o);
    }
    return m;
  };

  const m1 = mapByOver(inn1);
  const m2 = mapByOver(inn2);

  const oversChart: {
    over: number;
    team1Runs: number;
    team1Wickets: number;
    team2Runs: number;
    team2Wickets: number;
  }[] = [];

  const runRateChart: {
    over: number;
    team1RR: number | null;
    team2RR: number | null;
    team1Wicket: boolean;
    team2Wicket: boolean;
  }[] = [];

  const wormChart: {
    over: number;
    team1Total: number | null;
    team2Total: number | null;
    team1Wicket: boolean;
    team2Wicket: boolean;
  }[] = [];

  const winProbability: {
    over: number;
    team1Pct: number;
    team2Pct: number;
  }[] = [];

  for (let ov = 1; ov <= maxOvers; ov++) {
    const o1 = m1.get(ov);
    const o2 = m2.get(ov);
    if (!o1 && !o2) continue;

    oversChart.push({
      over: ov,
      team1Runs: o1 ? o1.runsInOver : 0,
      team1Wickets: o1 ? o1.wicketsInOver : 0,
      team2Runs: o2 ? o2.runsInOver : 0,
      team2Wickets: o2 ? o2.wicketsInOver : 0,
    });

    runRateChart.push({
      over: ov,
      team1RR: o1 ? Number((o1.cumulativeScore / ov).toFixed(2)) : null,
      team2RR: o2 ? Number((o2.cumulativeScore / ov).toFixed(2)) : null,
      team1Wicket: Boolean(o1 && o1.wicketsInOver > 0),
      team2Wicket: Boolean(o2 && o2.wicketsInOver > 0),
    });

    wormChart.push({
      over: ov,
      team1Total: o1 ? o1.cumulativeScore : null,
      team2Total: o2 ? o2.cumulativeScore : null,
      team1Wicket: Boolean(o1 && o1.wicketsInOver > 0),
      team2Wicket: Boolean(o2 && o2.wicketsInOver > 0),
    });

    // Heuristic win probability progression
    let team1Pct = 50;
    if (o2 && inn1) {
      const target = inn1.totalRuns + 1;
      const runsNeeded = Math.max(0, target - o2.cumulativeScore);
      const oversRemaining = Math.max(0.1, oversLimit - ov);
      const reqRR = runsNeeded / oversRemaining;
      const wicketsLeft = Math.max(0, 10 - o2.cumulativeWickets);
      const chaseStrength = (wicketsLeft * 5) - (reqRR - 7.5) * 4;
      const team2Pct = Math.min(98, Math.max(2, Math.round(50 + chaseStrength)));
      team1Pct = 100 - team2Pct;
    } else if (o1) {
      const rr = o1.cumulativeScore / ov;
      const wktPenalty = o1.cumulativeWickets * 4.5;
      team1Pct = Math.min(90, Math.max(10, Math.round(50 + (rr - 7.5) * 3 - wktPenalty)));
    }
    winProbability.push({ over: ov, team1Pct, team2Pct: 100 - team1Pct });
  }

  return {
    oversChart,
    runRateChart,
    wormChart,
    winProbability,
    avgRR1: inn1?.runRate || 0,
    avgRR2: inn2?.runRate || 0,
  };
}

export function getFullMatchState(matchId: string) {
  const match = db.prepare(`SELECT * FROM matches WHERE id = ?`).get(matchId) as any;
  if (!match) return null;

  const makeTbcTeam = (label?: string) => ({
    id: '',
    name: label && label.trim() ? label.trim() : 'TBC',
    short_name: 'TBC',
    color: '#64748B',
    city: '',
    isTbc: true,
  });
  const teamA =
    (match.team_a_id
      ? (db.prepare(`SELECT * FROM teams WHERE id = ?`).get(match.team_a_id) as any)
      : null) || makeTbcTeam(match.team_a_label);
  const teamB =
    (match.team_b_id
      ? (db.prepare(`SELECT * FROM teams WHERE id = ?`).get(match.team_b_id) as any)
      : null) || makeTbcTeam(match.team_b_label);
  const tournament = match.tournament_id
    ? (db.prepare(`SELECT * FROM tournaments WHERE id = ?`).get(match.tournament_id) as any)
    : null;
  const hostUser = db.prepare(`SELECT id, name, email FROM users WHERE id = ?`).get(match.host_id) as any;
  const scorerUser = db.prepare(`SELECT id, name, email FROM users WHERE id = ?`).get(match.scorer_id) as any;

  const squads = db
    .prepare(`SELECT * FROM match_squads WHERE match_id = ? ORDER BY batting_order ASC, display_name ASC`)
    .all(matchId) as unknown as SquadPlayer[];

  const inningsStates = db
    .prepare(`SELECT * FROM match_innings_state WHERE match_id = ? ORDER BY innings_number ASC`)
    .all(matchId) as any[];

  const allBalls = db
    .prepare(`SELECT * FROM balls WHERE match_id = ? ORDER BY innings_number ASC, seq ASC`)
    .all(matchId) as unknown as BallRow[];

  const inningsList: InningsComputed[] = [];
  const superOverList: InningsComputed[] = [];
  for (const st of inningsStates) {
    const batTeam = st.batting_team_id === teamA.id ? teamA : teamB;
    const bowlTeam = st.bowling_team_id === teamA.id ? teamA : teamB;
    const innBalls = allBalls.filter((b) => b.innings_number === st.innings_number);
    const isSuper = Boolean(st.is_super_over) || st.innings_number >= 101;
    const computed = computeInnings(
      match,
      st.innings_number,
      batTeam,
      bowlTeam,
      squads,
      innBalls,
      isSuper
    );
    if (isSuper) {
      superOverList.push(computed);
    } else {
      inningsList.push(computed);
    }
  }

  const allComputedInnings = [...inningsList, ...superOverList];
  const activeState = inningsStates.find((s) => s.innings_number === match.current_innings) || null;
  const currentInningsComputed =
    allComputedInnings.find((i) => i.inningsNumber === match.current_innings) || null;

  // Build active crease snapshot for Live & Scorer views
  let liveCrease: any = null;
  if (activeState && currentInningsComputed) {
    const findBat = (k: string) =>
      currentInningsComputed.batters.find((b) => b.playerKey === k) || {
        playerKey: k,
        name: (() => {
          const sp = squads.find((s) => s.player_key === k);
          return sp ? formatPlayerLabel(sp) : k;
        })(),
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        strikeRate: 0,
      };
    const findBowl = (k: string) =>
      currentInningsComputed.bowlers.find((b) => b.playerKey === k) || {
        playerKey: k,
        name: (() => {
          const sp = squads.find((s) => s.player_key === k);
          return sp ? formatPlayerLabel(sp) : k;
        })(),
        overs: '0.0',
        maidens: 0,
        runs: 0,
        wickets: 0,
        economy: 0,
      };

    liveCrease = {
      striker: activeState.striker_key ? findBat(activeState.striker_key) : null,
      nonStriker: activeState.non_striker_key ? findBat(activeState.non_striker_key) : null,
      bowler: activeState.bowler_key ? findBowl(activeState.bowler_key) : null,
      lastBowler: activeState.last_bowler_key ? findBowl(activeState.last_bowler_key) : null,
      awaitingNextBatter: Boolean(activeState.awaiting_next_batter),
      isCompleted: Boolean(activeState.is_completed),
    };
  }

  const mvpList = computeMatchMvp(match, inningsList, squads, allBalls).map((m) => ({
    ...m,
    teamShort: m.teamId === teamA.id ? teamA.short_name : teamB.short_name,
  }));

  const graphs = computeGraphs(inningsList, match.overs_per_innings);

  const isTestMatch = match.match_type === 'test';
  const mainStates = inningsStates.filter((s) => !s.is_super_over && s.innings_number < 101);

  let target: number | null = null;
  if (match.current_innings >= 101 && superOverList.length >= 2) {
    // Even super over innings (102, 104...) chases the immediately preceding odd SO innings (101, 103...)
    if (match.current_innings % 2 === 0) {
      const prevSo = superOverList.find((i) => i.inningsNumber === match.current_innings - 1);
      if (prevSo) target = prevSo.totalRuns + 1;
    }
  } else if (!isTestMatch) {
    if (inningsList.length >= 2 || (match.current_innings === 2 && inningsList[0])) {
      target = inningsList[0].totalRuns + 1;
    }
  } else if (match.current_innings === 4 && currentInningsComputed) {
    const bat4Id = currentInningsComputed.battingTeamId;
    const bowl4Id = currentInningsComputed.bowlingTeamId;
    const batPrev = inningsList
      .filter((i) => i.inningsNumber < 4 && i.battingTeamId === bat4Id)
      .reduce((acc, i) => acc + i.totalRuns, 0);
    const oppTotal = inningsList
      .filter((i) => i.inningsNumber < 4 && i.battingTeamId === bowl4Id)
      .reduce((acc, i) => acc + i.totalRuns, 0);
    target = Math.max(1, oppTotal - batPrev + 1);
  }

  let testSummary: any = null;
  if (isTestMatch) {
    const teamATotal = inningsList
      .filter((i) => i.battingTeamId === teamA.id)
      .reduce((s, i) => s + i.totalRuns, 0);
    const teamBTotal = inningsList
      .filter((i) => i.battingTeamId === teamB.id)
      .reduce((s, i) => s + i.totalRuns, 0);
    const leadAfterInn2 =
      inningsList.length >= 2 ? inningsList[0].totalRuns - inningsList[1].totalRuns : 0;
    const threshold = Number(match.follow_on_threshold ?? 200);
    const awaitingInnings3Decision =
      mainStates.length === 2 &&
      Boolean(mainStates[1]?.is_completed) &&
      match.status === 'live';
    const canEnforceFollowOn =
      awaitingInnings3Decision &&
      leadAfterInn2 > 0 &&
      leadAfterInn2 >= threshold;

    testSummary = {
      teamATotal,
      teamBTotal,
      leadAfterInn2,
      followOnThreshold: threshold,
      followOnEnforced: Boolean(match.follow_on_enforced),
      awaitingInnings3Decision,
      canEnforceFollowOn,
    };
  }

  return {
    match: {
      ...match,
      hostName: hostUser?.name || '',
      scorerName: scorerUser?.name || '',
      scorerEmail: scorerUser?.email || '',
      seriesName: tournament?.name || '',
      seriesType: tournament?.type || '',
      compulsoryChase: Boolean(match.compulsory_chase || tournament?.compulsory_chase),
    },
    teamA,
    teamB,
    squads: squads.map((s) => ({
      ...s,
      formattedName: formatPlayerLabel(s),
    })),
    innings: inningsList,
    superOvers: superOverList,
    inningsStates,
    liveCrease,
    target,
    testSummary,
    mvp: mvpList,
    graphs,
  };
}

export function computeNextStrike(params: {
  strikerKey: string;
  nonStrikerKey: string;
  runsScored: number;
  extraType: 'none' | 'wide' | 'noball' | 'bye' | 'legbye';
  extraRuns: number;
  halfCriss: boolean;
  isLegal: boolean;
  currentLegalBallsInOver: number;
  isWicket: boolean;
  wicketType: string;
  dismissedKey: string;
}): { nextStriker: string; nextNonStriker: string; awaitingNextBatter: boolean; overEnded: boolean } {
  let s = params.strikerKey;
  let ns = params.nonStrikerKey;

  // Determine runs crossed by running between wickets
  let runningRuns = params.runsScored;
  if (params.extraType === 'wide') {
    // 1 wide penalty does not cross; additional runs > 0 mean batters ran (extraRuns - 1)
    runningRuns = Math.max(0, params.extraRuns - 1);
  } else if (params.extraType === 'bye' || params.extraType === 'legbye') {
    runningRuns = params.extraRuns;
  } else if (params.extraType === 'noball') {
    runningRuns = params.runsScored;
  }

  const oddRuns = runningRuns % 2 === 1;
  // ICC Law 18.11 (2022): For caught/bowled/lbw/stumped/hit_wicket, batters do NOT swap for crossing;
  // crossing only determines strike on non-wicket balls, run-outs, or retired hurt/declared.
  const canCrossForRun =
    !params.isWicket ||
    params.wicketType === 'none' ||
    params.wicketType === 'run_out' ||
    params.wicketType === 'retired_hurt' ||
    params.wicketType === 'retired_declared';

  const shouldSwapForRun = canCrossForRun && (params.halfCriss ? !oddRuns : oddRuns);
  if (shouldSwapForRun && s && ns) {
    [s, ns] = [ns, s];
  }

  let awaitingNextBatter = false;
  if (params.isWicket && params.wicketType !== 'none') {
    awaitingNextBatter = true;
    const outKey = params.dismissedKey || params.strikerKey;
    if (s === outKey) {
      s = '';
    } else if (ns === outKey) {
      ns = '';
    }
  }

  // ICC Law 18: At the end of every over, batters swap ends — including when a wicket fell on ball 6!
  // Only skip end-of-over swap in Gully 1-batter solo mode when no wicket fell and there is no partner.
  const overEnded = params.isLegal && params.currentLegalBallsInOver + 1 >= 6;
  if (overEnded && ((s && ns) || params.isWicket)) {
    [s, ns] = [ns, s];
  }

  return {
    nextStriker: s,
    nextNonStriker: ns,
    awaitingNextBatter,
    overEnded,
  };
}

export function generateBallCommentary(params: {
  bowlerName: string;
  strikerName: string;
  runsScored: number;
  extraType: string;
  extraRuns: number;
  totalRuns: number;
  isFour: boolean;
  isSix: boolean;
  isWicket: boolean;
  wicketType: string;
  fielderName: string;
  outfieldZone: string;
  format: 'pro' | 'gully';
  halfCriss: boolean;
}): string {
  const zoneText =
    params.format === 'pro' && params.outfieldZone ? ` towards ${params.outfieldZone}` : '';
  const halfText = params.halfCriss ? ' (crossed half-crease)' : '';

  if (params.isWicket) {
    if (params.wicketType === 'caught') {
      return `${params.bowlerName} to ${params.strikerName}, OUT! Caught by ${params.fielderName || 'fielder'}${zoneText}!`;
    }
    if (params.wicketType === 'bowled') {
      return `${params.bowlerName} to ${params.strikerName}, OUT! Clean bowled!`;
    }
    if (params.wicketType === 'lbw') {
      return `${params.bowlerName} to ${params.strikerName}, OUT! LBW, trapped right in front!`;
    }
    if (params.wicketType === 'stumped') {
      const wdPrefix = params.extraType === 'wide' ? 'WIDE + ' : '';
      return `${params.bowlerName} to ${params.strikerName}, ${wdPrefix}OUT! Stumped by ${params.fielderName || 'keeper'}!`;
    }
    if (params.wicketType === 'run_out') {
      let runPrefix = '';
      if (params.extraType === 'wide') {
        const extra = params.extraRuns > 1 ? ` + ${params.extraRuns - 1} run(s)` : '';
        runPrefix = `WIDE${extra} + `;
      } else if (params.extraType === 'noball') {
        const extra = params.runsScored > 0 ? ` + ${params.runsScored} run(s)` : '';
        runPrefix = `NO BALL${extra} + `;
      } else if (params.extraType === 'bye') {
        runPrefix = `${params.extraRuns} bye(s) + `;
      } else if (params.extraType === 'legbye') {
        runPrefix = `${params.extraRuns} leg bye(s) + `;
      } else if (params.runsScored > 0) {
        runPrefix = `${params.runsScored} run${params.runsScored > 1 ? 's' : ''} + `;
      }
      return `${params.bowlerName} to ${params.strikerName}, ${runPrefix}OUT! Run out by ${params.fielderName || 'fielder'}${zoneText}${halfText}!`;
    }
    if (params.wicketType === 'retired_hurt') {
      return `${params.strikerName} retires hurt and leaves the crease.`;
    }
    if (params.wicketType === 'retired_declared') {
      return `${params.strikerName} retires declared (can return later).`;
    }
    return `${params.bowlerName} to ${params.strikerName}, OUT!`;
  }

  if (params.extraType === 'wide') {
    const extra = params.extraRuns > 1 ? ` + ${params.extraRuns - 1} run(s)` : '';
    return `${params.bowlerName} to ${params.strikerName}, WIDE${extra}${halfText}.`;
  }
  if (params.extraType === 'noball') {
    const extra = params.runsScored > 0 ? ` + ${params.runsScored} run(s)${zoneText}` : '';
    return `${params.bowlerName} to ${params.strikerName}, NO BALL${extra}${halfText}.`;
  }
  if (params.extraType === 'bye') {
    return `${params.bowlerName} to ${params.strikerName}, ${params.extraRuns} bye(s)${zoneText}${halfText}.`;
  }
  if (params.extraType === 'legbye') {
    return `${params.bowlerName} to ${params.strikerName}, ${params.extraRuns} leg bye(s)${zoneText}${halfText}.`;
  }

  if (params.isSix) {
    return `${params.bowlerName} to ${params.strikerName}, SIX! Cracked high and handsome${zoneText}!`;
  }
  if (params.isFour) {
    return `${params.bowlerName} to ${params.strikerName}, FOUR! Driven cleanly${zoneText}.`;
  }
  if (params.totalRuns === 0) {
    return `${params.bowlerName} to ${params.strikerName}, no run${zoneText}.`;
  }
  return `${params.bowlerName} to ${params.strikerName}, ${params.totalRuns} run${params.totalRuns > 1 ? 's' : ''}${zoneText}${halfText}.`;
}
