import { Router } from 'express';
import crypto from 'node:crypto';
import { z } from 'zod';
import { db } from '../db/database.js';
import {
  normalizeEmail,
  optionalAuth,
  requireAuth,
  type AuthenticatedRequest,
} from '../utils/security.js';
import {
  computeNextStrike,
  formatPlayerLabel,
  generateBallCommentary,
  getFullMatchState,
  type BallRow,
} from '../utils/cricketEngine.js';
import { computeTournamentDetails } from '../utils/tournamentEngine.js';
import { cacheGet, cacheInvalidatePrefix, cacheSet } from '../utils/cache.js';
import { enqueueJob } from '../utils/jobQueue.js';

export type MatchBroadcastFn = (matchId: string, payload: any) => void;
let broadcastMatchUpdate: MatchBroadcastFn = () => {};

export function setMatchBroadcaster(fn: MatchBroadcastFn): void {
  broadcastMatchUpdate = (matchId: string, payload: any) => {
    void cacheInvalidatePrefix(`matches:detail:${matchId}`);
    void cacheInvalidatePrefix('matches:list:');
    void cacheInvalidatePrefix('tournaments:');
    fn(matchId, payload);
  };
}

export const matchesRouter = Router();

function isScorerOrHost(match: any, userId: string, role?: string): boolean {
  return role === 'admin' || match.host_id === userId || match.scorer_id === userId;
}

function copyTeamToMatchSquad(matchId: string, teamId: string): void {
  const members = db.prepare(`SELECT * FROM team_members WHERE team_id = ?`).all(teamId) as any[];
  const ins = db.prepare(`
    INSERT OR IGNORE INTO match_squads (id, match_id, team_id, player_key, display_name, is_registered, is_accepted, squad_role, is_captain, is_wk, batting_hand, bowling_arm, bowling_style, playing_role, entered_as_impact, batting_order)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
  `);
  members.forEach((m, idx) => {
    const pKey = m.user_id ? `user:${m.user_id}` : `member:${m.id}`;
    const role = idx < 11 ? 'playing_xi' : 'sub';
    ins.run(
      `sq_${crypto.randomUUID().slice(0, 10)}`,
      matchId,
      teamId,
      pKey,
      m.display_name,
      m.user_id ? 1 : 0,
      m.status === 'active' ? 1 : 0,
      role,
      m.is_captain,
      m.is_wk,
      m.batting_hand,
      m.bowling_arm,
      m.bowling_style,
      m.playing_role,
      idx + 1
    );
  });
}

function getAllOutWicketLimit(match: any, battingTeamId: string, squads: any[], isSuperOver = false): number {
  if (isSuperOver || match.current_innings >= 101) return 2;
  const activeCount = squads.filter(
    (s) =>
      s.team_id === battingTeamId &&
      (s.squad_role === 'playing_xi' ||
        ((s.squad_role === 'impact' || s.squad_role === 'sub') && s.entered_as_impact === 1))
  ).length;
  if (match.format === 'gully') {
    return activeCount >= 1 ? Math.min(10, activeCount) : 10;
  }
  return activeCount >= 2 ? Math.min(10, activeCount - 1) : 10;
}

function replayInningsCrease(matchId: string, inningsNumber: number) {
  const st = db
    .prepare(`SELECT * FROM match_innings_state WHERE match_id = ? AND innings_number = ?`)
    .get(matchId, inningsNumber) as any;
  if (!st) return;

  const balls = db
    .prepare(`SELECT * FROM balls WHERE match_id = ? AND innings_number = ? ORDER BY seq ASC`)
    .all(matchId, inningsNumber) as unknown as BallRow[];

  if (balls.length === 0) return;

  const last = balls[balls.length - 1];
  const legalInLastOver = balls.filter(
    (b) => b.over_number === last.over_number && b.is_legal === 1
  ).length;
  const completedOver = last.is_legal === 1 && legalInLastOver >= 6;

  // Replay strike from last ball
  const prevLegalCount = legalInLastOver - (last.is_legal === 1 ? 1 : 0);
  const res = computeNextStrike({
    strikerKey: last.striker_key,
    nonStrikerKey: last.non_striker_key,
    runsScored: last.runs_scored,
    extraType: last.extra_type,
    extraRuns: last.extra_runs,
    halfCriss: Boolean(last.half_criss),
    isLegal: Boolean(last.is_legal),
    currentLegalBallsInOver: prevLegalCount,
    isWicket: Boolean(last.is_wicket),
    wicketType: last.wicket_type,
    dismissedKey: last.dismissed_key,
  });

  db.prepare(
    `UPDATE match_innings_state SET
      striker_key = ?, non_striker_key = ?,
      bowler_key = ?, last_bowler_key = ?,
      awaiting_next_batter = ?
     WHERE match_id = ? AND innings_number = ?`
  ).run(
    res.nextStriker,
    res.nextNonStriker,
    completedOver ? '' : last.bowler_key,
    completedOver ? last.bowler_key : st.last_bowler_key,
    res.awaitingNextBatter ? 1 : 0,
    matchId,
    inningsNumber
  );
}

function finalizeMatchResult(
  matchId: string,
  override?: { winnerId?: string; resultText?: string; forceDeclareTie?: boolean }
) {
  const full = getFullMatchState(matchId);
  if (!full) return;

  let winnerId = '';
  let resultText = 'Match Tied';

  if (override?.resultText) {
    winnerId = override.winnerId || '';
    resultText = override.resultText;
  } else if (full.match.match_type === 'test') {
    const teamAId = full.teamA.id;
    const teamBId = full.teamB.id;
    const innByTeam = (tid: string) => full.innings.filter((i) => i.battingTeamId === tid);
    const totalA = innByTeam(teamAId).reduce((s, i) => s + i.totalRuns, 0);
    const totalB = innByTeam(teamBId).reduce((s, i) => s + i.totalRuns, 0);

    if (full.innings.length === 3) {
      const inn3 = full.innings[2];
      const twoInnTeamId = innByTeam(teamAId).length === 2 ? teamAId : teamBId;
      const oneInnTeamId = twoInnTeamId === teamAId ? teamBId : teamAId;
      const twoTotal = twoInnTeamId === teamAId ? totalA : totalB;
      const oneTotal = oneInnTeamId === teamAId ? totalA : totalB;
      if (twoTotal < oneTotal) {
        const winTeam = oneInnTeamId === teamAId ? full.teamA : full.teamB;
        winnerId = winTeam.id;
        resultText = `${winTeam.name} won by an innings and ${oneTotal - twoTotal} runs`;
      } else {
        return; // Needs 4th innings unless draw declared
      }
    } else if (full.innings.length >= 4) {
      const inn4 = full.innings[3];
      const chaseTotal = inn4.battingTeamId === teamAId ? totalA : totalB;
      const defendTotal = inn4.battingTeamId === teamAId ? totalB : totalA;
      if (chaseTotal > defendTotal) {
        winnerId = inn4.battingTeamId;
        const maxW = getAllOutWicketLimit(full.match, inn4.battingTeamId, full.squads);
        const wLeft = Math.max(1, maxW - inn4.wickets);
        resultText = `${inn4.battingTeamName} won by ${wLeft} wicket${wLeft > 1 ? 's' : ''}`;
      } else if (defendTotal > chaseTotal) {
        winnerId = inn4.bowlingTeamId;
        resultText = `${inn4.bowlingTeamName} won by ${defendTotal - chaseTotal} runs`;
      } else {
        winnerId = '';
        resultText = 'Test Match Tied';
      }
    } else {
      return;
    }
  } else {
    if (full.innings.length < 2) return;
    const inn1 = full.innings[0];
    const inn2 = full.innings[1];

    if (inn1.totalRuns > inn2.totalRuns) {
      winnerId = inn1.battingTeamId;
      resultText = `${inn1.battingTeamName} won by ${inn1.totalRuns - inn2.totalRuns} runs`;
    } else if (inn2.totalRuns > inn1.totalRuns) {
      winnerId = inn2.battingTeamId;
      const maxW = getAllOutWicketLimit(full.match, inn2.battingTeamId, full.squads);
      const wicketsLeft = Math.max(1, maxW - inn2.wickets);
      resultText = `${inn2.battingTeamName} won by ${wicketsLeft} wicket${wicketsLeft > 1 ? 's' : ''}`;
    } else if (full.match.compulsoryChase) {
      winnerId = inn1.battingTeamId;
      resultText = `${inn1.battingTeamName} won (Compulsory Chase — scores level)`;
    } else if (!override?.forceDeclareTie) {
      db.prepare(`UPDATE match_innings_state SET is_completed = 1 WHERE match_id = ?`).run(matchId);
      db.prepare(
        `UPDATE matches SET tie_decision_pending = 1, result_text = 'Match Tied — Play Super Over or Declare Tie' WHERE id = ?`
      ).run(matchId);
      return;
    }
  }

  const momKey = full.mvp[0]?.playerKey || '';
  const bestBat = [...full.mvp].sort((a, b) => b.runs - a.runs)[0]?.playerKey || momKey;
  const bestBowl =
    [...full.mvp].sort((a, b) => b.wickets - a.wickets || a.runsConceded - b.runsConceded)[0]
      ?.playerKey || momKey;

  db.prepare(`UPDATE match_innings_state SET is_completed = 1 WHERE match_id = ?`).run(matchId);
  db.prepare(
    `UPDATE matches SET status = 'completed', tie_decision_pending = 0, winner_team_id = ?, result_text = ?, mom_player_key = ?, best_batter_key = ?, best_bowler_key = ? WHERE id = ?`
  ).run(winnerId, resultText, momKey, bestBat, bestBowl, matchId);

  // Offload tournament MVP recomputation to background job queue when final completes
  if (full.match.is_final && full.match.tournament_id) {
    enqueueJob('tournament_awards', { tournamentId: full.match.tournament_id });
  }
  void cacheInvalidatePrefix('matches:');
  void cacheInvalidatePrefix('tournaments:');
}

matchesRouter.get('/', optionalAuth, async (req: AuthenticatedRequest, res) => {
  const statusFilter = req.query.status ? String(req.query.status) : '';
  const formatFilter = req.query.format ? String(req.query.format) : '';
  const scope = req.query.scope ? String(req.query.scope) : 'explore';
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(50, Math.max(1, Number(req.query.limit || 20)));
  const offset = (page - 1) * limit;
  const userId = req.user?.userId || null;

  const cacheKey = `matches:list:${userId || 'anon'}:${scope}:${statusFilter}:${formatFilter}:${page}:${limit}`;
  const cached = await cacheGet<any>(cacheKey);
  if (cached) {
    res.json(cached);
    return;
  }

  let whereSql = ` WHERE 1=1`;
  const params: any[] = [];

  if (scope === 'feed' && userId) {
    whereSql += ` AND (
      m.host_id = ?
      OR m.scorer_id = ?
      OR EXISTS (SELECT 1 FROM match_squads ms WHERE ms.match_id = m.id AND ms.player_key = ?)
      OR EXISTS (SELECT 1 FROM match_likes ml WHERE ml.match_id = m.id AND ml.user_id = ?)
      OR (m.tournament_id IS NOT NULL AND EXISTS (SELECT 1 FROM tournament_likes tl WHERE tl.tournament_id = m.tournament_id AND tl.user_id = ?))
    )`;
    params.push(userId, userId, `user:${userId}`, userId, userId);
  }

  if (statusFilter) {
    whereSql += ` AND m.status = ?`;
    params.push(statusFilter);
  }
  if (formatFilter) {
    whereSql += ` AND m.format = ?`;
    params.push(formatFilter);
  }

  const total =
    (db.prepare(`SELECT COUNT(*) as c FROM matches m${whereSql}`).get(...params) as any)?.c || 0;

  const matchRows = db
    .prepare(
      `SELECT m.* FROM matches m${whereSql}
       ORDER BY CASE m.status WHEN 'live' THEN 0 WHEN 'upcoming' THEN 1 ELSE 2 END, m.match_date DESC, m.created_at DESC
       LIMIT ? OFFSET ?`
    )
    .all(...params, limit, offset) as any[];

  if (matchRows.length === 0) {
    const emptyPayload = {
      matches: [],
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
        hasMore: false,
      },
    };
    await cacheSet(cacheKey, emptyPayload, 10);
    res.json(emptyPayload);
    return;
  }

  // Batched queries instead of N+1 per-match queries
  const matchIds = matchRows.map((m) => m.id);
  const mPlaceholders = matchIds.map(() => '?').join(',');

  const teamIds = Array.from(
    new Set(matchRows.flatMap((m) => [m.team_a_id, m.team_b_id]).filter(Boolean))
  );
  const teamMap = new Map<string, any>();
  if (teamIds.length > 0) {
    const tPh = teamIds.map(() => '?').join(',');
    const tRows = db.prepare(`SELECT * FROM teams WHERE id IN (${tPh})`).all(...teamIds) as any[];
    for (const t of tRows) teamMap.set(t.id, t);
  }

  const tourIds = Array.from(
    new Set(matchRows.map((m) => m.tournament_id).filter(Boolean))
  );
  const tourMap = new Map<string, string>();
  if (tourIds.length > 0) {
    const trPh = tourIds.map(() => '?').join(',');
    const trRows = db
      .prepare(`SELECT id, name FROM tournaments WHERE id IN (${trPh})`)
      .all(...tourIds) as { id: string; name: string }[];
    for (const tr of trRows) tourMap.set(tr.id, tr.name);
  }

  // Batch innings totals directly with GROUP BY (no per-match replay needed for feed cards)
  const inningsAggRows = db
    .prepare(
      `SELECT
        mis.match_id,
        mis.innings_number,
        mis.batting_team_id,
        COALESCE(SUM(b.total_runs), 0) AS total_runs,
        COALESCE(SUM(CASE WHEN b.is_wicket = 1 THEN 1 ELSE 0 END), 0) AS wickets,
        COALESCE(SUM(CASE WHEN b.is_legal = 1 THEN 1 ELSE 0 END), 0) AS legal_balls
       FROM match_innings_state mis
       LEFT JOIN balls b ON b.match_id = mis.match_id AND b.innings_number = mis.innings_number
       WHERE mis.match_id IN (${mPlaceholders}) AND COALESCE(mis.is_super_over, 0) = 0 AND mis.innings_number < 101
       GROUP BY mis.match_id, mis.innings_number, mis.batting_team_id
       ORDER BY mis.innings_number ASC`
    )
    .all(...matchIds) as any[];

  const inningsByMatchTeam = new Map<string, any>();
  for (const row of inningsAggRows) {
    const legal = Number(row.legal_balls || 0);
    const overs = `${Math.floor(legal / 6)}.${legal % 6}`;
    inningsByMatchTeam.set(`${row.match_id}:${row.batting_team_id}`, {
      inningsNumber: row.innings_number,
      battingTeamId: row.batting_team_id,
      totalRuns: Number(row.total_runs || 0),
      wickets: Number(row.wickets || 0),
      overs,
    });
  }

  const likesCountRows = db
    .prepare(`SELECT match_id, COUNT(*) as c FROM match_likes WHERE match_id IN (${mPlaceholders}) GROUP BY match_id`)
    .all(...matchIds) as { match_id: string; c: number }[];
  const likesCountMap = new Map<string, number>();
  for (const lr of likesCountRows) likesCountMap.set(lr.match_id, Number(lr.c || 0));

  const userLikedMatches = new Set<string>();
  const userLikedTours = new Set<string>();
  if (userId) {
    const mlRows = db
      .prepare(`SELECT match_id FROM match_likes WHERE user_id = ? AND match_id IN (${mPlaceholders})`)
      .all(userId, ...matchIds) as { match_id: string }[];
    for (const r of mlRows) userLikedMatches.add(r.match_id);

    if (tourIds.length > 0) {
      const trPh = tourIds.map(() => '?').join(',');
      const tlRows = db
        .prepare(`SELECT tournament_id FROM tournament_likes WHERE user_id = ? AND tournament_id IN (${trPh})`)
        .all(userId, ...tourIds) as { tournament_id: string }[];
      for (const r of tlRows) userLikedTours.add(r.tournament_id);
    }
  }

  const makeTbc = (label?: string) => ({
    id: '',
    name: label && label.trim() ? label.trim() : 'TBC',
    short_name: 'TBC',
    color: '#64748B',
    isTbc: true,
  });

  const list = matchRows.map((m) => {
    const teamA = (m.team_a_id ? teamMap.get(m.team_a_id) : null) || makeTbc(m.team_a_label);
    const teamB = (m.team_b_id ? teamMap.get(m.team_b_id) : null) || makeTbc(m.team_b_label);
    return {
      id: m.id,
      title: m.title,
      format: m.format,
      matchType: m.match_type || 'limited',
      oversPerInnings: m.overs_per_innings,
      status: m.status,
      venue: m.venue,
      matchDate: m.match_date,
      matchTime: m.match_time,
      seriesName: m.tournament_id ? tourMap.get(m.tournament_id) || '' : '',
      tournamentId: m.tournament_id,
      stage: m.stage || 'league',
      groupName: m.group_name || '',
      resultText: m.result_text,
      hostId: m.host_id,
      scorerId: m.scorer_id,
      isLiked: userLikedMatches.has(m.id),
      isTournamentLiked: Boolean(m.tournament_id && userLikedTours.has(m.tournament_id)),
      likesCount: likesCountMap.get(m.id) || 0,
      teamA: {
        id: teamA.id,
        name: teamA.name,
        shortName: teamA.short_name,
        color: teamA.color,
        isTbc: Boolean(teamA.isTbc),
        innings: teamA.id ? inningsByMatchTeam.get(`${m.id}:${teamA.id}`) || null : null,
      },
      teamB: {
        id: teamB.id,
        name: teamB.name,
        shortName: teamB.short_name,
        color: teamB.color,
        isTbc: Boolean(teamB.isTbc),
        innings: teamB.id ? inningsByMatchTeam.get(`${m.id}:${teamB.id}`) || null : null,
      },
    };
  });

  const payload = {
    matches: list,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      hasMore: offset + list.length < total,
    },
  };
  await cacheSet(cacheKey, payload, 10);
  res.json(payload);
});

matchesRouter.post('/:id/like', requireAuth, (req: AuthenticatedRequest, res) => {
  const matchId = String(req.params.id);
  const exists = db.prepare(`SELECT id FROM matches WHERE id = ?`).get(matchId);
  if (!exists) {
    res.status(404).json({ error: 'Match not found' });
    return;
  }
  db.prepare(`INSERT OR IGNORE INTO match_likes (user_id, match_id, created_at) VALUES (?, ?, ?)`).run(
    req.user!.userId,
    matchId,
    new Date().toISOString()
  );
  const count = (db.prepare(`SELECT COUNT(*) as c FROM match_likes WHERE match_id = ?`).get(matchId) as any)?.c || 0;
  void cacheInvalidatePrefix(`matches:list:`);
  res.json({ isLiked: true, likesCount: count });
});

matchesRouter.delete('/:id/like', requireAuth, (req: AuthenticatedRequest, res) => {
  const matchId = String(req.params.id);
  db.prepare(`DELETE FROM match_likes WHERE user_id = ? AND match_id = ?`).run(req.user!.userId, matchId);
  const count = (db.prepare(`SELECT COUNT(*) as c FROM match_likes WHERE match_id = ?`).get(matchId) as any)?.c || 0;
  void cacheInvalidatePrefix(`matches:list:`);
  res.json({ isLiked: false, likesCount: count });
});

matchesRouter.get('/:id', optionalAuth, async (req: AuthenticatedRequest, res) => {
  const matchId = String(req.params.id);
  const cacheKey = `matches:detail:${matchId}`;
  let full = await cacheGet<ReturnType<typeof getFullMatchState>>(cacheKey);
  if (!full) {
    full = getFullMatchState(matchId);
    if (full) {
      await cacheSet(cacheKey, full, 10);
    }
  }
  if (!full) {
    res.status(404).json({ error: 'Match not found' });
    return;
  }
  const userId = req.user?.userId || null;
  const likesCount = (db.prepare(`SELECT COUNT(*) as c FROM match_likes WHERE match_id = ?`).get(matchId) as any)?.c || 0;
  const isLiked = userId
    ? Boolean(db.prepare(`SELECT 1 FROM match_likes WHERE match_id = ? AND user_id = ?`).get(matchId, userId))
    : false;
  res.json({ ...full, isLiked, likesCount });
});

const createMatchSchema = z.object({
  title: z.string().min(2).max(120).optional(),
  seriesName: z.string().max(100).optional(),
  matchesCount: z.number().int().min(1).max(15).default(1),
  format: z.enum(['pro', 'gully']).default('pro'),
  matchType: z.enum(['limited', 'test']).default('limited'),
  oversPerInnings: z.number().int().min(1).max(90).default(20),
  followOnThreshold: z.number().int().min(0).max(500).default(200),
  compulsoryChase: z.boolean().default(false),
  teamAId: z.string().default(''),
  teamBId: z.string().default(''),
  teamALabel: z.string().max(40).default(''),
  teamBLabel: z.string().max(40).default(''),
  stage: z.enum(['league', 'group', 'quarterfinal', 'semifinal', 'final']).default('league'),
  groupName: z.string().max(40).default(''),
  venue: z.string().max(120).default('Local Cricket Ground'),
  matchDate: z.string().default(() => new Date().toISOString().slice(0, 10)),
  matchTime: z.string().default('04:00 PM'),
  umpires: z.string().max(120).optional(),
  streamingUrl: z.string().max(250).optional(),
  tournamentId: z.string().optional(),
  isFinal: z.boolean().default(false),
});

matchesRouter.post('/', requireAuth, (req: AuthenticatedRequest, res) => {
  const parsed = createMatchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid match details' });
    return;
  }
  const d = parsed.data;
  const now = new Date().toISOString();
  let tournamentId = d.tournamentId || null;
  const parentTour = tournamentId
    ? (db.prepare(`SELECT * FROM tournaments WHERE id = ?`).get(tournamentId) as any)
    : null;

  if (tournamentId && !parentTour) {
    res.status(404).json({ error: 'Tournament not found' });
    return;
  }
  if (parentTour && parentTour.host_id !== req.user!.userId) {
    res.status(403).json({ error: 'Only the tournament host can schedule tournament matches' });
    return;
  }

  const teamAId = d.teamAId.trim();
  const teamBId = d.teamBId.trim();

  if (!parentTour && (!teamAId || !teamBId)) {
    res.status(400).json({ error: 'Please select both Team A and Team B' });
    return;
  }
  if (teamAId && teamBId && teamAId === teamBId) {
    res.status(400).json({ error: 'Team A and Team B must be different' });
    return;
  }

  const teamA = teamAId
    ? (db.prepare(`SELECT * FROM teams WHERE id = ?`).get(teamAId) as any)
    : { id: '', name: d.teamALabel.trim() || 'TBC', short_name: 'TBC' };
  const teamB = teamBId
    ? (db.prepare(`SELECT * FROM teams WHERE id = ?`).get(teamBId) as any)
    : { id: '', name: d.teamBLabel.trim() || 'TBC', short_name: 'TBC' };

  if ((teamAId && !teamA) || (teamBId && !teamB)) {
    res.status(404).json({ error: 'Selected teams not found' });
    return;
  }

  const resolvedFormat = parentTour ? parentTour.format : d.format;
  const resolvedMatchType =
    resolvedFormat === 'pro' ? (parentTour?.match_type || d.matchType) : 'limited';
  const resolvedOvers = parentTour ? parentTour.overs_per_innings : d.oversPerInnings;
  const resolvedCompulsoryChase = Boolean(parentTour?.compulsory_chase || d.compulsoryChase);
  const resolvedStage = parentTour ? d.stage : 'league';
  const resolvedGroupName =
    parentTour && (resolvedStage === 'group' || resolvedStage === 'league')
      ? d.groupName.trim()
      : '';

  // If Multi-Match Series (matchesCount > 1), automatically create a series container
  if (!tournamentId && d.matchesCount > 1) {
    tournamentId = `ser_${crypto.randomUUID().slice(0, 10)}`;
    const serName = d.seriesName?.trim() || `${teamA.short_name} vs ${teamB.short_name} Series`;
    db.prepare(
      `INSERT INTO tournaments (id, host_id, name, type, format, match_type, overs_per_innings, start_date, venue, compulsory_chase, status, created_at)
       VALUES (?, ?, ?, 'series', ?, ?, ?, ?, ?, ?, 'ongoing', ?)`
    ).run(
      tournamentId,
      req.user!.userId,
      serName,
      resolvedFormat,
      resolvedMatchType,
      resolvedOvers,
      d.matchDate,
      d.venue,
      resolvedCompulsoryChase ? 1 : 0,
      now
    );

    if (teamA.id) {
      db.prepare(`INSERT OR IGNORE INTO tournament_teams (tournament_id, team_id) VALUES (?, ?)`).run(
        tournamentId,
        teamA.id
      );
    }
    if (teamB.id) {
      db.prepare(`INSERT OR IGNORE INTO tournament_teams (tournament_id, team_id) VALUES (?, ?)`).run(
        tournamentId,
        teamB.id
      );
    }
  } else if (parentTour) {
    if (teamA.id) {
      db.prepare(`INSERT OR IGNORE INTO tournament_teams (tournament_id, team_id) VALUES (?, ?)`).run(
        parentTour.id,
        teamA.id
      );
    }
    if (teamB.id) {
      db.prepare(`INSERT OR IGNORE INTO tournament_teams (tournament_id, team_id) VALUES (?, ?)`).run(
        parentTour.id,
        teamB.id
      );
    }
  }

  const maxRow = tournamentId
    ? (db.prepare(`SELECT COALESCE(MAX(match_number), 0) as maxNum FROM matches WHERE tournament_id = ?`).get(
        tournamentId
      ) as any)
    : { maxNum: 0 };
  const baseNum = Number(maxRow?.maxNum || 0);

  const stageLabelMap: Record<string, string> = {
    quarterfinal: 'Quarterfinal',
    semifinal: 'Semifinal',
    final: 'Final',
  };

  const createdIds: string[] = [];
  for (let i = 1; i <= d.matchesCount; i++) {
    const mId = `match_${crypto.randomUUID().slice(0, 10)}`;
    const matchNumber = baseNum + i;
    const prefix = stageLabelMap[resolvedStage] ? `${stageLabelMap[resolvedStage]}: ` : '';
    const mTitle =
      d.matchesCount > 1
        ? `${teamA.name} vs ${teamB.name}, Match ${matchNumber}`
        : d.title?.trim() || `${prefix}${teamA.name} vs ${teamB.name}`;
    const isFinalFlag = resolvedStage === 'final' || (d.isFinal && i === d.matchesCount) ? 1 : 0;

    db.prepare(
      `INSERT INTO matches (id, host_id, scorer_id, tournament_id, match_number, title, format, match_type, overs_per_innings, follow_on_threshold, compulsory_chase, team_a_id, team_b_id, team_a_label, team_b_label, stage, group_name, venue, match_date, match_time, umpires, streaming_url, status, current_innings, is_final, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'upcoming', 1, ?, ?)`
    ).run(
      mId,
      req.user!.userId,
      req.user!.userId,
      tournamentId,
      matchNumber,
      mTitle,
      resolvedFormat,
      resolvedMatchType,
      resolvedOvers,
      d.followOnThreshold,
      resolvedCompulsoryChase ? 1 : 0,
      teamA.id,
      teamB.id,
      teamA.id ? '' : d.teamALabel.trim() || 'TBC',
      teamB.id ? '' : d.teamBLabel.trim() || 'TBC',
      resolvedStage,
      resolvedGroupName,
      d.venue || parentTour?.venue || 'Local Cricket Ground',
      d.matchDate,
      d.matchTime,
      d.umpires || '',
      d.streamingUrl || '',
      isFinalFlag,
      now
    );
    if (teamA.id) copyTeamToMatchSquad(mId, teamA.id);
    if (teamB.id) copyTeamToMatchSquad(mId, teamB.id);
    createdIds.push(mId);
  }

  res.status(201).json({
    matchId: createdIds[0],
    matchIds: createdIds,
    tournamentId,
    match: getFullMatchState(createdIds[0]),
  });
  void cacheInvalidatePrefix('matches:');
  void cacheInvalidatePrefix('tournaments:');
});

matchesRouter.patch('/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const matchId = String(req.params.id);
  const match = db.prepare(`SELECT * FROM matches WHERE id = ?`).get(matchId) as any;
  if (!match) {
    res.status(404).json({ error: 'Match not found' });
    return;
  }
  const {
    oversPerInnings,
    format,
    matchType,
    matchDate,
    matchTime,
    venue,
    umpires,
    streamingUrl,
    title,
    isFinal,
    stage,
    groupName,
    teamAId,
    teamBId,
    teamALabel,
    teamBLabel,
  } = req.body;

  const isHost = match.host_id === req.user!.userId;
  const parentTour = match.tournament_id
    ? (db.prepare(`SELECT host_id FROM tournaments WHERE id = ?`).get(match.tournament_id) as any)
    : null;
  const isTourHost = parentTour ? parentTour.host_id === req.user!.userId : isHost;

  if (!isScorerOrHost(match, req.user!.userId) && !isTourHost) {
    res.status(403).json({ error: 'Only host or assigned scorer can edit match settings' });
    return;
  }

  const updatingTeamsOrStage =
    teamAId !== undefined ||
    teamBId !== undefined ||
    stage !== undefined ||
    groupName !== undefined;
  if (updatingTeamsOrStage && !isHost && !isTourHost) {
    res.status(403).json({ error: 'Only the host can assign teams or stage for this match' });
    return;
  }

  const nextTeamAId = teamAId !== undefined ? String(teamAId) : match.team_a_id;
  const nextTeamBId = teamBId !== undefined ? String(teamBId) : match.team_b_id;
  if (nextTeamAId && nextTeamBId && nextTeamAId === nextTeamBId) {
    res.status(400).json({ error: 'Team A and Team B must be different' });
    return;
  }

  const nextTeamA = nextTeamAId
    ? (db.prepare(`SELECT * FROM teams WHERE id = ?`).get(nextTeamAId) as any)
    : null;
  const nextTeamB = nextTeamBId
    ? (db.prepare(`SELECT * FROM teams WHERE id = ?`).get(nextTeamBId) as any)
    : null;
  if ((nextTeamAId && !nextTeamA) || (nextTeamBId && !nextTeamB)) {
    res.status(404).json({ error: 'Selected team not found' });
    return;
  }

  const nextFormat = format === 'gully' || format === 'pro' ? format : match.format;
  const nextMatchType =
    nextFormat === 'gully'
      ? 'limited'
      : matchType === 'test' || matchType === 'limited'
      ? matchType
      : match.match_type;
  const nextStage = stage ?? match.stage ?? 'league';
  const nextLabelA = nextTeamA ? nextTeamA.name : teamALabel ?? match.team_a_label ?? 'TBC';
  const nextLabelB = nextTeamB ? nextTeamB.name : teamBLabel ?? match.team_b_label ?? 'TBC';

  db.prepare(
    `UPDATE matches SET
      overs_per_innings = ?, format = ?, match_type = ?, match_date = ?, match_time = ?, venue = ?,
      umpires = ?, streaming_url = ?, title = ?, is_final = ?, stage = ?, group_name = ?,
      team_a_id = ?, team_b_id = ?, team_a_label = ?, team_b_label = ?
     WHERE id = ?`
  ).run(
    oversPerInnings ?? match.overs_per_innings,
    nextFormat,
    nextMatchType,
    matchDate ?? match.match_date,
    matchTime ?? match.match_time,
    venue ?? match.venue,
    umpires ?? match.umpires,
    streamingUrl ?? match.streaming_url,
    title ?? match.title,
    isFinal !== undefined ? (isFinal ? 1 : 0) : nextStage === 'final' ? 1 : match.is_final,
    nextStage,
    groupName ?? match.group_name ?? '',
    nextTeamAId,
    nextTeamBId,
    nextLabelA,
    nextLabelB,
    matchId
  );

  // Sync squads cleanly if TBC team was replaced on an upcoming match
  if (match.status === 'upcoming') {
    if (nextTeamAId && nextTeamAId !== match.team_a_id) {
      if (match.team_a_id) {
        db.prepare(`DELETE FROM match_squads WHERE match_id = ? AND team_id = ?`).run(
          matchId,
          match.team_a_id
        );
      }
      copyTeamToMatchSquad(matchId, nextTeamAId);
    }
    if (nextTeamBId && nextTeamBId !== match.team_b_id) {
      if (match.team_b_id) {
        db.prepare(`DELETE FROM match_squads WHERE match_id = ? AND team_id = ?`).run(
          matchId,
          match.team_b_id
        );
      }
      copyTeamToMatchSquad(matchId, nextTeamBId);
    }
  }

  const full = getFullMatchState(matchId);
  broadcastMatchUpdate(matchId, full);
  res.json(full);
});

matchesRouter.post('/:id/toss', requireAuth, (req: AuthenticatedRequest, res) => {
  const matchId = String(req.params.id);
  const match = db.prepare(`SELECT * FROM matches WHERE id = ?`).get(matchId) as any;
  if (!match) {
    res.status(404).json({ error: 'Match not found' });
    return;
  }
  if (!isScorerOrHost(match, req.user!.userId)) {
    res.status(403).json({ error: 'Only host or assigned scorer can start the match' });
    return;
  }
  if (!match.team_a_id || !match.team_b_id) {
    res.status(400).json({ error: 'Assign both Team A and Team B (replace TBC) before starting the toss' });
    return;
  }

  const { tossWinnerId, tossDecision } = req.body;
  if (![match.team_a_id, match.team_b_id].includes(tossWinnerId)) {
    res.status(400).json({ error: 'Invalid toss winner' });
    return;
  }
  const decision = tossDecision === 'bowl' ? 'bowl' : 'bat';
  const batFirst =
    decision === 'bat'
      ? tossWinnerId
      : tossWinnerId === match.team_a_id
      ? match.team_b_id
      : match.team_a_id;
  const bowlFirst = batFirst === match.team_a_id ? match.team_b_id : match.team_a_id;

  db.prepare(
    `UPDATE matches SET toss_winner_id = ?, toss_decision = ?, batting_first_team_id = ?, status = 'live', current_innings = 1 WHERE id = ?`
  ).run(tossWinnerId, decision, batFirst, matchId);

  db.prepare(
    `INSERT OR IGNORE INTO match_innings_state (match_id, innings_number, batting_team_id, bowling_team_id)
     VALUES (?, 1, ?, ?)`
  ).run(matchId, batFirst, bowlFirst);

  const full = getFullMatchState(matchId);
  broadcastMatchUpdate(matchId, full);
  res.json(full);
});

matchesRouter.post('/:id/squad', requireAuth, (req: AuthenticatedRequest, res) => {
  const matchId = String(req.params.id);
  const match = db.prepare(`SELECT * FROM matches WHERE id = ?`).get(matchId) as any;
  if (!match) {
    res.status(404).json({ error: 'Match not found' });
    return;
  }
  const {
    teamId,
    playerKey,
    email,
    squadRole,
    enteredAsImpact,
    isCaptain,
    isWk,
    displayName,
    battingHand,
    bowlingArm,
    bowlingStyle,
    playingRole,
    addToTeam,
  } = req.body;

  // Check host, scorer, or captain
  const isCap = db
    .prepare(`SELECT 1 FROM team_members WHERE team_id = ? AND user_id = ? AND is_captain = 1`)
    .get(teamId, req.user!.userId);
  if (!isScorerOrHost(match, req.user!.userId) && !isCap) {
    res.status(403).json({ error: 'Only host, scorer, or team captain can edit match squads' });
    return;
  }

  let resolvedKey = playerKey || '';
  const existing = resolvedKey
    ? (db
        .prepare(`SELECT * FROM match_squads WHERE match_id = ? AND team_id = ? AND player_key = ?`)
        .get(matchId, teamId, resolvedKey) as any)
    : null;

  if (existing) {
    if (isCaptain) {
      db.prepare(`UPDATE match_squads SET is_captain = 0 WHERE match_id = ? AND team_id = ?`).run(
        matchId,
        teamId
      );
    }
    const allowGuestRoleEdit = existing.is_registered === 0;
    db.prepare(
      `UPDATE match_squads SET
        squad_role = ?, entered_as_impact = ?, is_captain = ?, is_wk = ?,
        batting_hand = ?, bowling_arm = ?, bowling_style = ?, playing_role = ?
       WHERE id = ?`
    ).run(
      squadRole ?? existing.squad_role,
      enteredAsImpact !== undefined ? (enteredAsImpact ? 1 : 0) : existing.entered_as_impact,
      isCaptain !== undefined ? (isCaptain ? 1 : 0) : existing.is_captain,
      isWk !== undefined ? (isWk ? 1 : 0) : existing.is_wk,
      allowGuestRoleEdit ? battingHand ?? existing.batting_hand : existing.batting_hand,
      allowGuestRoleEdit ? bowlingArm ?? existing.bowling_arm : existing.bowling_arm,
      allowGuestRoleEdit ? bowlingStyle ?? existing.bowling_style : existing.bowling_style,
      allowGuestRoleEdit ? playingRole ?? existing.playing_role : existing.playing_role,
      existing.id
    );
  } else {
    const normEmail = email ? normalizeEmail(String(email)) : '';
    const regUser = normEmail
      ? (db.prepare(`SELECT * FROM users WHERE LOWER(email) = LOWER(?)`).get(normEmail) as any)
      : null;

    let isReg = 0;
    let isAccepted = 1;
    let pName = String(displayName || normEmail || 'Player').trim();
    let bHand = battingHand || 'right';
    let bArm = bowlingArm || 'right';
    let bStyle = bowlingStyle || 'Medium Fast';
    let pRole = playingRole || 'Batter';
    let memId = `unreg_${crypto.randomUUID().slice(0, 8)}`;

    if (regUser) {
      resolvedKey = `user:${regUser.id}`;
      isReg = 1;
      isAccepted = regUser.require_team_approval ? 0 : 1;
      pName = regUser.name;
      bHand = regUser.batting_hand;
      bArm = regUser.bowling_arm;
      bStyle = regUser.bowling_style;
      pRole = regUser.playing_role;
    } else {
      resolvedKey = playerKey || `member:${memId}`;
    }

    if (addToTeam) {
      const existingTm = regUser
        ? db
            .prepare(`SELECT id FROM team_members WHERE team_id = ? AND user_id = ?`)
            .get(teamId, regUser.id)
        : normEmail
        ? db
            .prepare(`SELECT id FROM team_members WHERE team_id = ? AND LOWER(email) = LOWER(?)`)
            .get(teamId, normEmail)
        : null;
      if (!existingTm) {
        const tmId = regUser ? `m_${crypto.randomUUID().slice(0, 10)}` : memId;
        if (!regUser) resolvedKey = `member:${tmId}`;
        db.prepare(
          `INSERT INTO team_members (id, team_id, user_id, phone, email, display_name, status, is_captain, is_wk, batting_hand, bowling_arm, bowling_style, playing_role, added_by, created_at)
           VALUES (?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          tmId,
          teamId,
          regUser ? regUser.id : null,
          normEmail,
          pName,
          regUser ? (regUser.require_team_approval ? 'pending' : 'active') : 'unregistered',
          isCaptain ? 1 : 0,
          isWk ? 1 : 0,
          bHand,
          bArm,
          bStyle,
          pRole,
          req.user!.userId,
          new Date().toISOString()
        );
      }
    }

    const curOrder =
      ((db
        .prepare(`SELECT COUNT(*) as c FROM match_squads WHERE match_id = ? AND team_id = ?`)
        .get(matchId, teamId) as any)?.c || 0) + 1;

    db.prepare(
      `INSERT OR REPLACE INTO match_squads (id, match_id, team_id, player_key, display_name, is_registered, is_accepted, squad_role, is_captain, is_wk, batting_hand, bowling_arm, bowling_style, playing_role, entered_as_impact, batting_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      `sq_${crypto.randomUUID().slice(0, 10)}`,
      matchId,
      teamId,
      resolvedKey,
      pName,
      isReg,
      isAccepted,
      squadRole || 'playing_xi',
      isCaptain ? 1 : 0,
      isWk ? 1 : 0,
      bHand,
      bArm,
      bStyle,
      pRole,
      enteredAsImpact ? 1 : 0,
      curOrder
    );
  }

  const full = getFullMatchState(matchId);
  broadcastMatchUpdate(matchId, full);
  res.json(full);
});

matchesRouter.delete('/:id/squad/:playerKey', requireAuth, (req: AuthenticatedRequest, res) => {
  const matchId = String(req.params.id);
  const playerKey = decodeURIComponent(String(req.params.playerKey));
  const teamId = String(req.query.teamId || '');
  const match = db.prepare(`SELECT * FROM matches WHERE id = ?`).get(matchId) as any;
  if (!match) {
    res.status(404).json({ error: 'Match not found' });
    return;
  }
  const isCap = teamId
    ? db
        .prepare(`SELECT 1 FROM team_members WHERE team_id = ? AND user_id = ? AND is_captain = 1`)
        .get(teamId, req.user!.userId)
    : null;
  if (!isScorerOrHost(match, req.user!.userId) && !isCap) {
    res.status(403).json({ error: 'Only host, scorer, or team captain can update match squads' });
    return;
  }
  if (teamId) {
    db.prepare(
      `DELETE FROM match_squads WHERE match_id = ? AND team_id = ? AND player_key = ?`
    ).run(matchId, teamId, playerKey);
  } else {
    db.prepare(`DELETE FROM match_squads WHERE match_id = ? AND player_key = ?`).run(
      matchId,
      playerKey
    );
  }
  const full = getFullMatchState(matchId);
  broadcastMatchUpdate(matchId, full);
  res.json(full);
});

matchesRouter.post('/:id/crease', requireAuth, (req: AuthenticatedRequest, res) => {
  const matchId = String(req.params.id);
  const match = db.prepare(`SELECT * FROM matches WHERE id = ?`).get(matchId) as any;
  if (!match || !isScorerOrHost(match, req.user!.userId)) {
    res.status(403).json({ error: 'Only host or assigned scorer can set batters/bowler' });
    return;
  }
  const inningsNumber = Number(req.body.inningsNumber || match.current_innings);
  const st = db
    .prepare(`SELECT * FROM match_innings_state WHERE match_id = ? AND innings_number = ?`)
    .get(matchId, inningsNumber) as any;
  if (!st) {
    res.status(404).json({ error: 'Innings not initialized' });
    return;
  }

  const nextStriker = req.body.strikerKey !== undefined ? req.body.strikerKey : st.striker_key;
  const nextNonStriker =
    req.body.nonStrikerKey !== undefined ? req.body.nonStrikerKey : st.non_striker_key;
  const nextBowler = req.body.bowlerKey !== undefined ? req.body.bowlerKey : st.bowler_key;
  if (nextStriker && nextNonStriker && nextStriker === nextNonStriker) {
    res.status(400).json({ error: 'Striker and non-striker must be different batters' });
    return;
  }
  const isGully = match.format === 'gully';
  const awaiting = nextStriker && (isGully || nextNonStriker) ? 0 : st.awaiting_next_batter;

  db.prepare(
    `UPDATE match_innings_state SET striker_key = ?, non_striker_key = ?, bowler_key = ?, awaiting_next_batter = ?
     WHERE match_id = ? AND innings_number = ?`
  ).run(nextStriker, nextNonStriker, nextBowler, awaiting, matchId, inningsNumber);

  const full = getFullMatchState(matchId);
  broadcastMatchUpdate(matchId, full);
  res.json(full);
});

// Mid-over bowler retired hurt (allowed in both Pro & Gully) — teammate completes remaining balls of the over
matchesRouter.post('/:id/bowler-retired-hurt', requireAuth, (req: AuthenticatedRequest, res) => {
  const matchId = String(req.params.id);
  const match = db.prepare(`SELECT * FROM matches WHERE id = ?`).get(matchId) as any;
  if (!match || !isScorerOrHost(match, req.user!.userId)) {
    res.status(403).json({ error: 'Only host or assigned scorer can retire an injured bowler' });
    return;
  }
  const st = db
    .prepare(`SELECT * FROM match_innings_state WHERE match_id = ? AND innings_number = ?`)
    .get(matchId, match.current_innings) as any;
  if (!st || !st.bowler_key) {
    res.status(400).json({ error: 'No active bowler in the current over to retire hurt' });
    return;
  }
  const replacementBowlerKey = String(req.body.replacementBowlerKey || '').trim();
  if (!replacementBowlerKey) {
    res.status(400).json({ error: 'Select a teammate to bowl the remaining balls of the over' });
    return;
  }
  if (replacementBowlerKey === st.bowler_key) {
    res.status(400).json({ error: 'Replacement bowler must be a different teammate' });
    return;
  }

  db.prepare(
    `UPDATE match_innings_state SET bowler_key = ? WHERE match_id = ? AND innings_number = ?`
  ).run(replacementBowlerKey, matchId, match.current_innings);

  const full = getFullMatchState(matchId);
  broadcastMatchUpdate(matchId, full);
  res.json(full);
});

const scoreBallSchema = z.object({
  runsScored: z.number().int().min(0).max(7).default(0),
  extraType: z.enum(['none', 'wide', 'noball', 'bye', 'legbye']).default('none'),
  extraRuns: z.number().int().min(0).max(12).default(0),
  isWicket: z.boolean().default(false),
  wicketType: z
    .enum([
      'none',
      'bowled',
      'lbw',
      'stumped',
      'caught',
      'run_out',
      'hit_wicket',
      'retired_hurt',
      'retired_declared',
    ])
    .default('none'),
  dismissedKey: z.string().optional(),
  fielderKey: z.string().optional(),
  fielderName: z.string().optional(),
  assistFielderKey: z.string().optional(),
  assistFielderName: z.string().optional(),
  runoutEnd: z.enum(['none', 'batsman_end', 'bowler_end']).default('none'),
  directThrow: z.boolean().default(false),
  halfCriss: z.boolean().default(false),
  outfieldZone: z.string().default(''),
  outfieldX: z.number().min(0).max(100).default(50),
  outfieldY: z.number().min(0).max(100).default(50),
  isSuperOver: z.boolean().default(false),
});

matchesRouter.post('/:id/balls', requireAuth, (req: AuthenticatedRequest, res) => {
  const matchId = String(req.params.id);
  const match = db.prepare(`SELECT * FROM matches WHERE id = ?`).get(matchId) as any;
  if (!match) {
    res.status(404).json({ error: 'Match not found' });
    return;
  }
  if (!isScorerOrHost(match, req.user!.userId)) {
    res.status(403).json({ error: 'Only host or assigned scorer can score balls' });
    return;
  }

  const parsed = scoreBallSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid ball payload' });
    return;
  }
  const d = parsed.data;

  const st = db
    .prepare(`SELECT * FROM match_innings_state WHERE match_id = ? AND innings_number = ?`)
    .get(matchId, match.current_innings) as any;
  const isGully = match.format === 'gully';
  if (!st || !st.striker_key || (!isGully && !st.non_striker_key) || !st.bowler_key) {
    res.status(400).json({
      error: isGully
        ? 'Select striker and current bowler before scoring (non-striker optional in Gully)'
        : 'Select striker, non-striker, and current bowler before scoring',
    });
    return;
  }

  const isSuperOverInnings = Boolean(st.is_super_over) || match.current_innings >= 101;
  const existingBalls = db
    .prepare(`SELECT * FROM balls WHERE match_id = ? AND innings_number = ? ORDER BY seq ASC`)
    .all(matchId, match.current_innings) as unknown as BallRow[];

  const legalCount = existingBalls.filter(
    (b) => b.is_legal === 1 && Boolean(b.is_super_over === 1) === isSuperOverInnings
  ).length;
  const overNumber = Math.floor(legalCount / 6);
  const legalInCurrentOver = legalCount % 6;

  const isLegal = d.extraType === 'wide' || d.extraType === 'noball' ? 0 : 1;
  const ballInOver = legalInCurrentOver + 1;
  const seq = existingBalls.length > 0 ? existingBalls[existingBalls.length - 1].seq + 1 : 1;

  // Calculate total runs & extras properly
  let extraRuns = d.extraRuns;
  let runsScored = d.runsScored;
  if (d.extraType === 'wide') {
    extraRuns = Math.max(1, d.extraRuns);
    runsScored = 0;
  } else if (d.extraType === 'noball') {
    extraRuns = 1;
  } else if (d.extraType === 'bye' || d.extraType === 'legbye') {
    extraRuns = Math.max(1, d.extraRuns);
    runsScored = 0;
  } else {
    extraRuns = 0;
  }

  const totalRuns = runsScored + extraRuns;
  const isFour = runsScored === 4 ? 1 : 0;
  const isSix = runsScored === 6 ? 1 : 0;

  const squads = db
    .prepare(`SELECT * FROM match_squads WHERE match_id = ?`)
    .all(matchId) as any[];
  const getSquadName = (key: string) => {
    const sp = squads.find((s) => s.player_key === key);
    return sp ? formatPlayerLabel(sp) : key;
  };

  const commentary = generateBallCommentary({
    bowlerName: getSquadName(st.bowler_key),
    strikerName: getSquadName(st.striker_key),
    runsScored,
    extraType: d.extraType,
    extraRuns,
    totalRuns,
    isFour: Boolean(isFour),
    isSix: Boolean(isSix),
    isWicket: d.isWicket,
    wicketType: d.wicketType,
    fielderName: d.fielderKey ? getSquadName(d.fielderKey) : d.fielderName || '',
    outfieldZone: d.outfieldZone,
    format: match.format,
    halfCriss: d.halfCriss,
  });

  const ballId = `b_${crypto.randomUUID().slice(0, 12)}`;
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO balls (id, match_id, innings_number, seq, over_number, ball_in_over, striker_key, non_striker_key, bowler_key, runs_scored, extra_type, extra_runs, total_runs, is_legal, is_four, is_six, is_wicket, wicket_type, dismissed_key, fielder_key, fielder_name, assist_fielder_key, assist_fielder_name, runout_end, direct_throw, half_criss, outfield_zone, outfield_x, outfield_y, commentary, is_super_over, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    ballId,
    matchId,
    match.current_innings,
    seq,
    overNumber,
    ballInOver,
    st.striker_key,
    st.non_striker_key,
    st.bowler_key,
    runsScored,
    d.extraType,
    extraRuns,
    totalRuns,
    isLegal,
    isFour,
    isSix,
    d.isWicket ? 1 : 0,
    d.isWicket ? d.wicketType : 'none',
    d.isWicket ? d.dismissedKey || st.striker_key : '',
    d.fielderKey || '',
    d.fielderName || '',
    d.assistFielderKey || '',
    d.assistFielderName || '',
    d.runoutEnd,
    d.directThrow ? 1 : 0,
    d.halfCriss ? 1 : 0,
    d.outfieldZone,
    d.outfieldX,
    d.outfieldY,
    commentary,
    isSuperOverInnings || d.isSuperOver ? 1 : 0,
    now
  );

  const resolvedDismissed =
    d.dismissedKey && (d.dismissedKey === st.striker_key || d.dismissedKey === st.non_striker_key)
      ? d.dismissedKey
      : st.striker_key;

  const strikeUpdate = computeNextStrike({
    strikerKey: st.striker_key,
    nonStrikerKey: st.non_striker_key,
    runsScored,
    extraType: d.extraType,
    extraRuns,
    halfCriss: d.halfCriss,
    isLegal: Boolean(isLegal),
    currentLegalBallsInOver: legalInCurrentOver,
    isWicket: d.isWicket,
    wicketType: d.wicketType,
    dismissedKey: resolvedDismissed,
  });

  db.prepare(
    `UPDATE match_innings_state SET
      striker_key = ?, non_striker_key = ?,
      bowler_key = ?, last_bowler_key = ?,
      awaiting_next_batter = ?
     WHERE match_id = ? AND innings_number = ?`
  ).run(
    strikeUpdate.nextStriker,
    strikeUpdate.nextNonStriker,
    strikeUpdate.overEnded ? '' : st.bowler_key,
    strikeUpdate.overEnded ? st.bowler_key : st.last_bowler_key,
    strikeUpdate.awaitingNextBatter ? 1 : 0,
    matchId,
    match.current_innings
  );

  // Auto-check innings end / match chase win
  let full = getFullMatchState(matchId)!;
  const curInn = isSuperOverInnings
    ? full.superOvers.find((i) => i.inningsNumber === match.current_innings)
    : full.innings.find((i) => i.inningsNumber === match.current_innings);
  if (curInn) {
    const maxWickets = getAllOutWicketLimit(match, curInn.battingTeamId, full.squads, isSuperOverInnings);

    if (isSuperOverInnings) {
      // Super Over: 1 over (6 legal balls), 2 wickets
      const isSecondHalfSO = match.current_innings % 2 === 0;
      const firstHalfSO = isSecondHalfSO
        ? full.superOvers.find((i) => i.inningsNumber === match.current_innings - 1)
        : null;

      if (isSecondHalfSO && firstHalfSO) {
        if (curInn.totalRuns > firstHalfSO.totalRuns) {
          finalizeMatchResult(matchId, {
            winnerId: curInn.battingTeamId,
            resultText: `${curInn.battingTeamName} won the Super Over`,
          });
          full = getFullMatchState(matchId)!;
        } else if (curInn.legalBalls >= 6 || curInn.wickets >= maxWickets) {
          if (curInn.totalRuns < firstHalfSO.totalRuns) {
            finalizeMatchResult(matchId, {
              winnerId: curInn.bowlingTeamId,
              resultText: `${curInn.bowlingTeamName} won the Super Over`,
            });
          } else {
            db.prepare(
              `UPDATE match_innings_state SET is_completed = 1 WHERE match_id = ? AND innings_number = ?`
            ).run(matchId, match.current_innings);
            db.prepare(
              `UPDATE matches SET tie_decision_pending = 1, result_text = 'Super Over Tied — Play Next Super Over or Declare Tie' WHERE id = ?`
            ).run(matchId);
          }
          full = getFullMatchState(matchId)!;
        }
      } else if (curInn.legalBalls >= 6 || curInn.wickets >= maxWickets) {
        db.prepare(
          `UPDATE match_innings_state SET is_completed = 1 WHERE match_id = ? AND innings_number = ?`
        ).run(matchId, match.current_innings);
        full = getFullMatchState(matchId)!;
      }
    } else if (match.match_type === 'test') {
      // Test Format: unlimited overs per innings; only ends at all-out, innings victory, or 4th-innings target chase
      if (match.current_innings === 4 && full.target !== null && curInn.totalRuns >= full.target) {
        finalizeMatchResult(matchId);
        full = getFullMatchState(matchId)!;
      } else if (curInn.wickets >= maxWickets) {
        db.prepare(
          `UPDATE match_innings_state SET is_completed = 1 WHERE match_id = ? AND innings_number = ?`
        ).run(matchId, match.current_innings);
        if (match.current_innings === 3 || match.current_innings === 4) {
          finalizeMatchResult(matchId);
        }
        full = getFullMatchState(matchId)!;
      }
    } else {
      // Limited-Overs Format
      const maxBalls = match.overs_per_innings * 6;
      if (match.current_innings === 2 && full.innings[0]) {
        if (curInn.totalRuns > full.innings[0].totalRuns) {
          finalizeMatchResult(matchId);
          full = getFullMatchState(matchId)!;
        } else if (curInn.legalBalls >= maxBalls || curInn.wickets >= maxWickets) {
          finalizeMatchResult(matchId);
          full = getFullMatchState(matchId)!;
        }
      } else if (match.current_innings === 1) {
        if (curInn.legalBalls >= maxBalls || curInn.wickets >= maxWickets) {
          db.prepare(
            `UPDATE match_innings_state SET is_completed = 1 WHERE match_id = ? AND innings_number = 1`
          ).run(matchId);
          full = getFullMatchState(matchId)!;
        }
      }
    }
  }

  broadcastMatchUpdate(matchId, full);
  res.status(201).json(full);
});

matchesRouter.delete('/:id/balls/last', requireAuth, (req: AuthenticatedRequest, res) => {
  const matchId = String(req.params.id);
  const match = db.prepare(`SELECT * FROM matches WHERE id = ?`).get(matchId) as any;
  if (!match || !isScorerOrHost(match, req.user!.userId)) {
    res.status(403).json({ error: 'Only host or assigned scorer can undo balls' });
    return;
  }

  const last = db
    .prepare(
      `SELECT * FROM balls WHERE match_id = ? AND innings_number = ? ORDER BY seq DESC LIMIT 1`
    )
    .get(matchId, match.current_innings) as unknown as BallRow | undefined;

  if (!last) {
    res.status(400).json({ error: 'No balls to undo in current innings' });
    return;
  }

  db.prepare(`DELETE FROM balls WHERE id = ?`).run(last.id);
  const remainingBalls = db
    .prepare(
      `SELECT * FROM balls WHERE match_id = ? AND innings_number = ? ORDER BY seq ASC`
    )
    .all(matchId, match.current_innings) as unknown as BallRow[];
  const remLegalCount = remainingBalls.filter((b) => b.is_legal === 1).length;
  const currentOverNum = Math.floor(remLegalCount / 6);
  const prevOverBall = remainingBalls
    .filter((b) => b.over_number === currentOverNum - 1)
    .slice(-1)[0];
  const prevBowlerKey = prevOverBall ? prevOverBall.bowler_key : '';

  db.prepare(
    `UPDATE match_innings_state SET striker_key = ?, non_striker_key = ?, bowler_key = ?, last_bowler_key = ?, awaiting_next_batter = 0, is_completed = 0
     WHERE match_id = ? AND innings_number = ?`
  ).run(
    last.striker_key,
    last.non_striker_key,
    last.bowler_key,
    prevBowlerKey,
    matchId,
    match.current_innings
  );

  // If match had been completed or waiting on tie decision, revert to live
  if (match.status === 'completed' || match.tie_decision_pending) {
    db.prepare(
      `UPDATE matches SET status = 'live', tie_decision_pending = 0, winner_team_id = '', result_text = '', mom_player_key = '' WHERE id = ?`
    ).run(matchId);
  }

  const full = getFullMatchState(matchId);
  broadcastMatchUpdate(matchId, full);
  res.json(full);
});

matchesRouter.patch('/:id/balls/:ballId', requireAuth, (req: AuthenticatedRequest, res) => {
  const matchId = String(req.params.id);
  const ballId = String(req.params.ballId);
  const match = db.prepare(`SELECT * FROM matches WHERE id = ?`).get(matchId) as any;
  if (!match || !isScorerOrHost(match, req.user!.userId)) {
    res.status(403).json({ error: 'Only host or assigned scorer can edit balls' });
    return;
  }

  const existing = db.prepare(`SELECT * FROM balls WHERE id = ? AND match_id = ?`).get(ballId, matchId) as any;
  if (!existing) {
    res.status(404).json({ error: 'Ball not found' });
    return;
  }

  const runsScored = req.body.runsScored !== undefined ? Number(req.body.runsScored) : existing.runs_scored;
  const extraType = req.body.extraType ?? existing.extra_type;
  const extraRuns = req.body.extraRuns !== undefined ? Number(req.body.extraRuns) : existing.extra_runs;
  const totalRuns = runsScored + extraRuns;
  const isLegal = extraType === 'wide' || extraType === 'noball' ? 0 : 1;
  const isFour = runsScored === 4 ? 1 : 0;
  const isSix = runsScored === 6 ? 1 : 0;
  const outfieldZone = req.body.outfieldZone ?? existing.outfield_zone;
  const outfieldX = req.body.outfieldX ?? existing.outfield_x;
  const outfieldY = req.body.outfieldY ?? existing.outfield_y;
  const isWicket = req.body.isWicket !== undefined ? (req.body.isWicket ? 1 : 0) : existing.is_wicket;
  const wicketType = req.body.wicketType ?? existing.wicket_type;
  const commentary = req.body.commentary ?? existing.commentary;

  db.prepare(
    `UPDATE balls SET
      runs_scored = ?, extra_type = ?, extra_runs = ?, total_runs = ?, is_legal = ?,
      is_four = ?, is_six = ?, is_wicket = ?, wicket_type = ?,
      outfield_zone = ?, outfield_x = ?, outfield_y = ?, commentary = ?
     WHERE id = ?`
  ).run(
    runsScored,
    extraType,
    extraRuns,
    totalRuns,
    isLegal,
    isFour,
    isSix,
    isWicket,
    wicketType,
    outfieldZone,
    outfieldX,
    outfieldY,
    commentary,
    ballId
  );

  replayInningsCrease(matchId, existing.innings_number);
  const full = getFullMatchState(matchId);
  broadcastMatchUpdate(matchId, full);
  res.json(full);
});

// Replace wrong batter name mid-match while maintaining all runs, balls & stats intact!
matchesRouter.post('/:id/swap-batter', requireAuth, (req: AuthenticatedRequest, res) => {
  const matchId = String(req.params.id);
  const match = db.prepare(`SELECT * FROM matches WHERE id = ?`).get(matchId) as any;
  if (!match || !isScorerOrHost(match, req.user!.userId)) {
    res.status(403).json({ error: 'Only host or assigned scorer can rectify batter name' });
    return;
  }
  const { inningsNumber, oldPlayerKey, newPlayerKey } = req.body;
  const innNum = Number(inningsNumber || match.current_innings);
  if (!oldPlayerKey || !newPlayerKey) {
    res.status(400).json({ error: 'Both oldPlayerKey and newPlayerKey are required' });
    return;
  }

  db.prepare(
    `UPDATE balls SET striker_key = ? WHERE match_id = ? AND innings_number = ? AND striker_key = ?`
  ).run(newPlayerKey, matchId, innNum, oldPlayerKey);
  db.prepare(
    `UPDATE balls SET non_striker_key = ? WHERE match_id = ? AND innings_number = ? AND non_striker_key = ?`
  ).run(newPlayerKey, matchId, innNum, oldPlayerKey);
  db.prepare(
    `UPDATE balls SET dismissed_key = ? WHERE match_id = ? AND innings_number = ? AND dismissed_key = ?`
  ).run(newPlayerKey, matchId, innNum, oldPlayerKey);

  db.prepare(
    `UPDATE match_innings_state SET striker_key = ? WHERE match_id = ? AND innings_number = ? AND striker_key = ?`
  ).run(newPlayerKey, matchId, innNum, oldPlayerKey);
  db.prepare(
    `UPDATE match_innings_state SET non_striker_key = ? WHERE match_id = ? AND innings_number = ? AND non_striker_key = ?`
  ).run(newPlayerKey, matchId, innNum, oldPlayerKey);

  const full = getFullMatchState(matchId);
  broadcastMatchUpdate(matchId, full);
  res.json(full);
});

matchesRouter.post('/:id/end-innings', requireAuth, (req: AuthenticatedRequest, res) => {
  const matchId = String(req.params.id);
  const match = db.prepare(`SELECT * FROM matches WHERE id = ?`).get(matchId) as any;
  if (!match || !isScorerOrHost(match, req.user!.userId)) {
    res.status(403).json({ error: 'Only host or assigned scorer can end innings' });
    return;
  }

  const curInnNum = Number(match.current_innings || 1);
  const curState = db
    .prepare(`SELECT * FROM match_innings_state WHERE match_id = ? AND innings_number = ?`)
    .get(matchId, curInnNum) as any;

  if (curState) {
    db.prepare(
      `UPDATE match_innings_state SET is_completed = 1 WHERE match_id = ? AND innings_number = ?`
    ).run(matchId, curInnNum);
  }

  if (curInnNum >= 101) {
    // Super Over progression
    if (curInnNum % 2 === 1 && curState) {
      const nextSO = curInnNum + 1;
      db.prepare(`UPDATE matches SET current_innings = ?, tie_decision_pending = 0 WHERE id = ?`).run(
        nextSO,
        matchId
      );
      db.prepare(
        `INSERT OR IGNORE INTO match_innings_state (match_id, innings_number, batting_team_id, bowling_team_id, is_super_over)
         VALUES (?, ?, ?, ?, 1)`
      ).run(matchId, nextSO, curState.bowling_team_id, curState.batting_team_id);
    } else {
      const fullNow = getFullMatchState(matchId)!;
      const so2 = fullNow.superOvers.find((i) => i.inningsNumber === curInnNum);
      const so1 = fullNow.superOvers.find((i) => i.inningsNumber === curInnNum - 1);
      if (so1 && so2) {
        if (so2.totalRuns > so1.totalRuns) {
          finalizeMatchResult(matchId, {
            winnerId: so2.battingTeamId,
            resultText: `${so2.battingTeamName} won the Super Over`,
          });
        } else if (so1.totalRuns > so2.totalRuns) {
          finalizeMatchResult(matchId, {
            winnerId: so1.battingTeamId,
            resultText: `${so1.battingTeamName} won the Super Over`,
          });
        } else {
          db.prepare(
            `UPDATE matches SET tie_decision_pending = 1, result_text = 'Super Over Tied — Play Next Super Over or Declare Tie' WHERE id = ?`
          ).run(matchId);
        }
      }
    }
  } else if (match.match_type === 'test') {
    if (curInnNum === 1 && curState) {
      db.prepare(`UPDATE matches SET current_innings = 2 WHERE id = ?`).run(matchId);
      db.prepare(
        `INSERT OR IGNORE INTO match_innings_state (match_id, innings_number, batting_team_id, bowling_team_id)
         VALUES (?, 2, ?, ?)`
      ).run(matchId, curState.bowling_team_id, curState.batting_team_id);
    } else if (curInnNum === 2) {
      // Wait for Follow-On vs Normal Innings 3 decision if Team 1 leads, else user clicks Start 3rd Innings
      const fullNow = getFullMatchState(matchId)!;
      if (fullNow.innings.length >= 2 && fullNow.innings[0].totalRuns <= fullNow.innings[1].totalRuns && curState) {
        db.prepare(`UPDATE matches SET current_innings = 3 WHERE id = ?`).run(matchId);
        db.prepare(
          `INSERT OR IGNORE INTO match_innings_state (match_id, innings_number, batting_team_id, bowling_team_id)
           VALUES (?, 3, ?, ?)`
        ).run(matchId, curState.bowling_team_id, curState.batting_team_id);
      }
      // If Team 1 leads after Innings 2, testSummary.awaitingInnings3Decision stays true for Follow-On prompt
    } else if (curInnNum === 3 && curState) {
      finalizeMatchResult(matchId);
      const after = db.prepare(`SELECT status FROM matches WHERE id = ?`).get(matchId) as any;
      if (after?.status !== 'completed') {
        db.prepare(`UPDATE matches SET current_innings = 4 WHERE id = ?`).run(matchId);
        db.prepare(
          `INSERT OR IGNORE INTO match_innings_state (match_id, innings_number, batting_team_id, bowling_team_id)
           VALUES (?, 4, ?, ?)`
        ).run(matchId, curState.bowling_team_id, curState.batting_team_id);
      }
    } else {
      finalizeMatchResult(matchId);
    }
  } else {
    if (curInnNum === 1 && curState) {
      db.prepare(`UPDATE matches SET current_innings = 2 WHERE id = ?`).run(matchId);
      db.prepare(
        `INSERT OR IGNORE INTO match_innings_state (match_id, innings_number, batting_team_id, bowling_team_id)
         VALUES (?, 2, ?, ?)`
      ).run(matchId, curState.bowling_team_id, curState.batting_team_id);
    } else {
      finalizeMatchResult(matchId);
    }
  }

  const full = getFullMatchState(matchId);
  broadcastMatchUpdate(matchId, full);
  res.json(full);
});

// Test Match: Start 3rd innings normally OR enforce Follow-On
matchesRouter.post('/:id/follow-on', requireAuth, (req: AuthenticatedRequest, res) => {
  const matchId = String(req.params.id);
  const match = db.prepare(`SELECT * FROM matches WHERE id = ?`).get(matchId) as any;
  if (!match || !isScorerOrHost(match, req.user!.userId)) {
    res.status(403).json({ error: 'Only host or assigned scorer can start the 3rd innings' });
    return;
  }
  if (match.match_type !== 'test') {
    res.status(400).json({ error: 'Follow-on is only available in Test matches' });
    return;
  }
  const st2 = db
    .prepare(`SELECT * FROM match_innings_state WHERE match_id = ? AND innings_number = 2`)
    .get(matchId) as any;
  if (!st2) {
    res.status(400).json({ error: '2nd innings has not been played yet' });
    return;
  }
  const enforce = Boolean(req.body?.enforce);
  const fullNow = getFullMatchState(matchId)!;
  const threshold = Number(match.follow_on_threshold ?? 200);
  const lead = (fullNow.innings[0]?.totalRuns || 0) - (fullNow.innings[1]?.totalRuns || 0);
  if (enforce && lead < threshold) {
    res.status(400).json({
      error: `Follow-on requires a lead of at least ${threshold} runs (current lead: ${lead})`,
    });
    return;
  }

  db.prepare(
    `UPDATE match_innings_state SET is_completed = 1 WHERE match_id = ? AND innings_number = 2`
  ).run(matchId);

  // Normal: Team that bowled in 2nd innings (Team A) bats in 3rd.
  // Follow-On: Team that batted in 2nd innings (Team B) bats again in 3rd!
  const batTeam3 = enforce ? st2.batting_team_id : st2.bowling_team_id;
  const bowlTeam3 = enforce ? st2.bowling_team_id : st2.batting_team_id;

  db.prepare(`UPDATE matches SET current_innings = 3, follow_on_enforced = ? WHERE id = ?`).run(
    enforce ? 1 : 0,
    matchId
  );
  db.prepare(
    `INSERT OR IGNORE INTO match_innings_state (match_id, innings_number, batting_team_id, bowling_team_id)
     VALUES (?, 3, ?, ?)`
  ).run(matchId, batTeam3, bowlTeam3);

  const full = getFullMatchState(matchId);
  broadcastMatchUpdate(matchId, full);
  res.json(full);
});

// Tied Match Decision: Scorer/Host chooses Super Over OR Declares Tie
matchesRouter.post('/:id/resolve-tie', requireAuth, (req: AuthenticatedRequest, res) => {
  const matchId = String(req.params.id);
  const match = db.prepare(`SELECT * FROM matches WHERE id = ?`).get(matchId) as any;
  if (!match || !isScorerOrHost(match, req.user!.userId)) {
    res.status(403).json({ error: 'Only host or assigned scorer can resolve a tied match' });
    return;
  }
  const decision = req.body?.decision === 'super_over' ? 'super_over' : 'declare_tie';

  if (decision === 'declare_tie') {
    finalizeMatchResult(matchId, { forceDeclareTie: true, winnerId: '', resultText: 'Match Tied' });
    const full = getFullMatchState(matchId);
    broadcastMatchUpdate(matchId, full);
    res.json(full);
    return;
  }

  // Start next Super Over (101/102 for 1st SO, 103/104 for 2nd SO, etc.)
  const existingSO = db
    .prepare(
      `SELECT * FROM match_innings_state WHERE match_id = ? AND innings_number >= 101 ORDER BY innings_number DESC LIMIT 1`
    )
    .get(matchId) as any;

  let nextSOInn = 101;
  let batFirstSO = '';
  let bowlFirstSO = '';

  if (!existingSO) {
    const st2 = db
      .prepare(`SELECT * FROM match_innings_state WHERE match_id = ? AND innings_number = 2`)
      .get(matchId) as any;
    // ICC rule: Team batting second in main match bats first in Super Over
    batFirstSO = st2 ? st2.batting_team_id : match.team_b_id;
    bowlFirstSO = st2 ? st2.bowling_team_id : match.team_a_id;
  } else {
    nextSOInn = Number(existingSO.innings_number) + 1;
    if (nextSOInn % 2 === 0) nextSOInn += 1; // Ensure odd start innings (103, 105...)
    // Team that batted second in previous Super Over bats first in subsequent Super Over
    batFirstSO = existingSO.batting_team_id;
    bowlFirstSO = existingSO.bowling_team_id;
  }

  db.prepare(
    `UPDATE matches SET status = 'live', current_innings = ?, tie_decision_pending = 0, result_text = '' WHERE id = ?`
  ).run(nextSOInn, matchId);
  db.prepare(
    `INSERT OR IGNORE INTO match_innings_state (match_id, innings_number, batting_team_id, bowling_team_id, is_super_over)
     VALUES (?, ?, ?, ?, 1)`
  ).run(matchId, nextSOInn, batFirstSO, bowlFirstSO);

  const full = getFullMatchState(matchId);
  broadcastMatchUpdate(matchId, full);
  res.json(full);
});

// Test Match Draw / Abandon Result
matchesRouter.post('/:id/finish-result', requireAuth, (req: AuthenticatedRequest, res) => {
  const matchId = String(req.params.id);
  const match = db.prepare(`SELECT * FROM matches WHERE id = ?`).get(matchId) as any;
  if (!match || !isScorerOrHost(match, req.user!.userId)) {
    res.status(403).json({ error: 'Only host or assigned scorer can finish match' });
    return;
  }
  const outcome = req.body?.outcome === 'nr' ? 'nr' : 'draw';
  const resultText = outcome === 'nr' ? 'No Result (Abandoned)' : 'Match Drawn';
  finalizeMatchResult(matchId, { winnerId: '', resultText });
  const full = getFullMatchState(matchId);
  broadcastMatchUpdate(matchId, full);
  res.json(full);
});

matchesRouter.post('/:id/transfer-scorer', requireAuth, (req: AuthenticatedRequest, res) => {
  const matchId = String(req.params.id);
  const match = db.prepare(`SELECT * FROM matches WHERE id = ?`).get(matchId) as any;
  if (!match) {
    res.status(404).json({ error: 'Match not found' });
    return;
  }
  if (match.host_id !== req.user!.userId) {
    res.status(403).json({ error: 'Only the match host can transfer scoring power' });
    return;
  }
  const email = normalizeEmail(String(req.body.email || ''));
  const targetUser = db
    .prepare(`SELECT * FROM users WHERE LOWER(email) = LOWER(?)`)
    .get(email) as any;
  if (!targetUser) {
    res.status(404).json({ error: 'No registered CriSco user found with that email ID' });
    return;
  }

  db.prepare(`UPDATE matches SET scorer_id = ? WHERE id = ?`).run(targetUser.id, matchId);
  db.prepare(
    `INSERT INTO scorer_transfers (id, match_id, from_user_id, to_user_id, status, created_at)
     VALUES (?, ?, ?, ?, 'accepted', ?)`
  ).run(`st_${crypto.randomUUID().slice(0, 10)}`, matchId, req.user!.userId, targetUser.id, new Date().toISOString());

  db.prepare(
    `INSERT INTO notifications (id, user_id, type, title, message, payload_json, is_read, created_at)
     VALUES (?, ?, 'scorer_assigned', ?, ?, ?, 0, ?)`
  ).run(
    `notif_${crypto.randomUUID().slice(0, 10)}`,
    targetUser.id,
    'Scorer Power Transferred',
    `You have been assigned as Scorer for ${match.title}.`,
    JSON.stringify({ matchId }),
    new Date().toISOString()
  );

  const full = getFullMatchState(matchId);
  broadcastMatchUpdate(matchId, full);
  res.json(full);
});
