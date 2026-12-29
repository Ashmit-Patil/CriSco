import { Router } from 'express';
import crypto from 'node:crypto';
import { z } from 'zod';
import { db } from '../db/database.js';
import { optionalAuth, requireAuth, type AuthenticatedRequest } from '../utils/security.js';
import { computeTournamentDetails } from '../utils/tournamentEngine.js';
import { cacheGet, cacheInvalidatePrefix, cacheSet } from '../utils/cache.js';

export const tournamentsRouter = Router();

tournamentsRouter.get('/', optionalAuth, async (req: AuthenticatedRequest, res) => {
  const userId = req.user?.userId || null;
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(50, Math.max(1, Number(req.query.limit || 20)));
  const offset = (page - 1) * limit;
  const cacheKey = `tournaments:list:${userId || 'anon'}:${page}:${limit}`;
  const cached = await cacheGet<any>(cacheKey);
  if (cached) {
    res.json(cached);
    return;
  }

  const total = (db.prepare(`SELECT COUNT(*) as c FROM tournaments`).get() as any)?.c || 0;
  const rows = db
    .prepare(
      `SELECT t.*, u.name AS host_name,
        (SELECT COUNT(*) FROM tournament_teams tt WHERE tt.tournament_id = t.id) AS team_count,
        (SELECT COUNT(*) FROM matches m WHERE m.tournament_id = t.id) AS match_count,
        (SELECT COUNT(*) FROM tournament_likes tl WHERE tl.tournament_id = t.id) AS likes_count
       FROM tournaments t
       LEFT JOIN users u ON u.id = t.host_id
       ORDER BY t.created_at DESC
       LIMIT ? OFFSET ?`
    )
    .all(limit, offset) as any[];

  // Batch-load viewer likes in 1 query (fixes N+1)
  const likedSet = new Set<string>();
  if (userId && rows.length > 0) {
    const placeholders = rows.map(() => '?').join(',');
    const likedRows = db
      .prepare(
        `SELECT tournament_id FROM tournament_likes WHERE user_id = ? AND tournament_id IN (${placeholders})`
      )
      .all(userId, ...rows.map((r) => r.id)) as { tournament_id: string }[];
    for (const lr of likedRows) likedSet.add(lr.tournament_id);
  }

  const enriched = rows.map((r) => ({
    ...r,
    isLiked: likedSet.has(r.id),
  }));

  const payload = {
    tournaments: enriched,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      hasMore: offset + rows.length < total,
    },
  };
  await cacheSet(cacheKey, payload, 15);
  res.json(payload);
});

tournamentsRouter.post('/:id/like', requireAuth, async (req: AuthenticatedRequest, res) => {
  const tid = String(req.params.id);
  const exists = db.prepare(`SELECT id FROM tournaments WHERE id = ?`).get(tid);
  if (!exists) {
    res.status(404).json({ error: 'Tournament not found' });
    return;
  }
  db.prepare(
    `INSERT OR IGNORE INTO tournament_likes (user_id, tournament_id, created_at) VALUES (?, ?, ?)`
  ).run(req.user!.userId, tid, new Date().toISOString());
  const likesCount =
    (db.prepare(`SELECT COUNT(*) as c FROM tournament_likes WHERE tournament_id = ?`).get(tid) as any)
      ?.c || 0;
  await cacheInvalidatePrefix('tournaments:');
  res.json({ isLiked: true, likesCount });
});

tournamentsRouter.delete('/:id/like', requireAuth, async (req: AuthenticatedRequest, res) => {
  const tid = String(req.params.id);
  db.prepare(`DELETE FROM tournament_likes WHERE user_id = ? AND tournament_id = ?`).run(
    req.user!.userId,
    tid
  );
  const likesCount =
    (db.prepare(`SELECT COUNT(*) as c FROM tournament_likes WHERE tournament_id = ?`).get(tid) as any)
      ?.c || 0;
  await cacheInvalidatePrefix('tournaments:');
  res.json({ isLiked: false, likesCount });
});

tournamentsRouter.get('/:id', optionalAuth, async (req: AuthenticatedRequest, res) => {
  const tid = String(req.params.id);
  const cacheKey = `tournaments:detail:${tid}`;
  let details = await cacheGet<ReturnType<typeof computeTournamentDetails>>(cacheKey);
  if (!details) {
    details = computeTournamentDetails(tid);
    if (details) {
      await cacheSet(cacheKey, details, 15);
    }
  }
  if (!details) {
    res.status(404).json({ error: 'Tournament not found' });
    return;
  }
  const userId = req.user?.userId || null;
  const likesCount =
    (db.prepare(`SELECT COUNT(*) as c FROM tournament_likes WHERE tournament_id = ?`).get(tid) as any)
      ?.c || 0;
  const isLiked = userId
    ? Boolean(
        db
          .prepare(`SELECT 1 FROM tournament_likes WHERE tournament_id = ? AND user_id = ?`)
          .get(tid, userId)
      )
    : false;
  res.json({ ...details, isLiked, likesCount });
});

const createTournamentSchema = z.object({
  name: z.string().min(2).max(100),
  type: z.enum(['tournament', 'series']).optional(),
  format: z.enum(['pro', 'gully']).default('pro'),
  matchType: z.enum(['limited', 'test']).default('limited'),
  oversPerInnings: z.number().int().min(1).max(90).default(20),
  matchesCount: z.number().int().min(1).max(20).optional(),
  startDate: z.string().default(() => new Date().toISOString().slice(0, 10)),
  endDate: z.string().optional(),
  venue: z.string().max(120).default('City Cricket Ground'),
  pointsWin: z.number().int().min(0).max(20).default(2),
  pointsLoss: z.number().int().min(-10).max(20).default(0),
  pointsTie: z.number().int().min(0).max(20).default(1),
  pointsDraw: z.number().int().min(0).max(20).default(1),
  pointsNr: z.number().int().min(0).max(20).default(1),
  compulsoryChase: z.boolean().default(false),
  scheduleMode: z.enum(['round_robin', 'group_wise']).default('round_robin'),
  teamIds: z.array(z.string()).min(2),
  teamGroups: z
    .array(z.object({ teamId: z.string(), groupName: z.string().min(1).max(30) }))
    .optional(),
  autoSchedule: z.boolean().default(false),
});

function copyTeamToMatchSquadForTour(mId: string, tId: string) {
  if (!tId) return;
  const members = db.prepare(`SELECT * FROM team_members WHERE team_id = ?`).all(tId) as any[];
  const ins = db.prepare(`
    INSERT OR IGNORE INTO match_squads (id, match_id, team_id, player_key, display_name, is_registered, is_accepted, squad_role, is_captain, is_wk, batting_hand, bowling_arm, bowling_style, playing_role, entered_as_impact, batting_order)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
  `);
  members.forEach((m, idx) => {
    ins.run(
      `sq_${crypto.randomUUID().slice(0, 10)}`,
      mId,
      tId,
      m.user_id ? `user:${m.user_id}` : `member:${m.id}`,
      m.display_name,
      m.user_id ? 1 : 0,
      m.status === 'active' ? 1 : 0,
      idx < 11 ? 'playing_xi' : 'sub',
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

tournamentsRouter.post('/', requireAuth, (req: AuthenticatedRequest, res) => {
  const parsed = createTournamentSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid tournament data' });
    return;
  }
  const d = parsed.data;
  const resolvedType = d.type ?? (d.teamIds.length === 2 ? 'series' : 'tournament');
  const resolvedMatchType = d.format === 'pro' ? d.matchType : 'limited';
  const id = `tour_${crypto.randomUUID().slice(0, 10)}`;
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO tournaments (id, host_id, name, type, format, match_type, overs_per_innings, start_date, end_date, venue, points_win, points_loss, points_tie, points_draw, points_nr, compulsory_chase, schedule_mode, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ongoing', ?)`
  ).run(
    id,
    req.user!.userId,
    d.name.trim(),
    resolvedType,
    d.format,
    resolvedMatchType,
    d.oversPerInnings,
    d.startDate,
    d.endDate || '',
    d.venue,
    d.pointsWin,
    d.pointsLoss,
    d.pointsTie,
    d.pointsDraw,
    d.pointsNr,
    d.compulsoryChase ? 1 : 0,
    d.scheduleMode,
    now
  );

  const groupMap = new Map<string, string>();
  (d.teamGroups || []).forEach((tg) => groupMap.set(tg.teamId, tg.groupName.trim()));

  d.teamIds.forEach((tid, idx) => {
    const defaultGrp =
      d.scheduleMode === 'group_wise' ? (idx % 2 === 0 ? 'Group A' : 'Group B') : 'Group A';
    const grp = groupMap.get(tid) || defaultGrp;
    db.prepare(
      `INSERT OR IGNORE INTO tournament_teams (tournament_id, team_id, group_name) VALUES (?, ?, ?)`
    ).run(id, tid, grp);
  });

  // Host automatically follows their own tournament
  db.prepare(
    `INSERT OR IGNORE INTO tournament_likes (user_id, tournament_id, created_at) VALUES (?, ?, ?)`
  ).run(req.user!.userId, id, now);

  if (d.autoSchedule) {
    let matchNum = 1;
    const fixtures: { a: string; b: string; stage: string; groupName: string }[] = [];
    if (d.teamIds.length === 2) {
      const count = d.matchesCount || 3;
      for (let k = 0; k < count; k++) {
        fixtures.push({ a: d.teamIds[0], b: d.teamIds[1], stage: 'league', groupName: '' });
      }
    } else if (d.scheduleMode === 'group_wise') {
      const byGroup = new Map<string, string[]>();
      d.teamIds.forEach((tid, idx) => {
        const g = groupMap.get(tid) || (idx % 2 === 0 ? 'Group A' : 'Group B');
        if (!byGroup.has(g)) byGroup.set(g, []);
        byGroup.get(g)!.push(tid);
      });
      for (const [gName, gTeams] of Array.from(byGroup.entries()).sort((x, y) =>
        x[0].localeCompare(y[0])
      )) {
        for (let i = 0; i < gTeams.length; i++) {
          for (let j = i + 1; j < gTeams.length; j++) {
            fixtures.push({ a: gTeams[i], b: gTeams[j], stage: 'group', groupName: gName });
          }
        }
      }
    } else {
      for (let i = 0; i < d.teamIds.length; i++) {
        for (let j = i + 1; j < d.teamIds.length; j++) {
          fixtures.push({ a: d.teamIds[i], b: d.teamIds[j], stage: 'league', groupName: '' });
        }
      }
    }

    fixtures.forEach((fx, idx) => {
      const teamA = db.prepare(`SELECT * FROM teams WHERE id = ?`).get(fx.a) as any;
      const teamB = db.prepare(`SELECT * FROM teams WHERE id = ?`).get(fx.b) as any;
      if (!teamA || !teamB) return;

      const mId = `match_${crypto.randomUUID().slice(0, 10)}`;
      const mDate = new Date(Date.parse(d.startDate) + idx * 86400000)
        .toISOString()
        .slice(0, 10);
      const isFinalMatch = d.teamIds.length === 2 && idx === fixtures.length - 1 ? 1 : 0;
      const prefix = fx.groupName ? `${fx.groupName} • ` : '';
      db.prepare(
        `INSERT INTO matches (id, host_id, scorer_id, tournament_id, match_number, title, format, match_type, overs_per_innings, compulsory_chase, stage, group_name, team_a_id, team_b_id, team_a_label, team_b_label, venue, match_date, match_time, status, current_innings, is_final, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '04:00 PM', 'upcoming', 1, ?, ?)`
      ).run(
        mId,
        req.user!.userId,
        req.user!.userId,
        id,
        matchNum,
        `${prefix}${teamA.name} vs ${teamB.name}`,
        d.format,
        resolvedMatchType,
        d.oversPerInnings,
        d.compulsoryChase ? 1 : 0,
        fx.stage,
        fx.groupName,
        teamA.id,
        teamB.id,
        teamA.name,
        teamB.name,
        d.venue,
        mDate,
        isFinalMatch,
        now
      );
      copyTeamToMatchSquadForTour(mId, teamA.id);
      copyTeamToMatchSquadForTour(mId, teamB.id);
      matchNum += 1;
    });
  }

  res.status(201).json(computeTournamentDetails(id));
  void cacheInvalidatePrefix('tournaments:');
  void cacheInvalidatePrefix('matches:');
});

const scheduleTournamentMatchSchema = z.object({
  stage: z.enum(['league', 'group', 'quarterfinal', 'semifinal', 'final']).default('league'),
  groupName: z.string().max(40).default(''),
  teamAId: z.string().default(''),
  teamBId: z.string().default(''),
  teamALabel: z.string().max(50).default('TBC'),
  teamBLabel: z.string().max(50).default('TBC'),
  matchDate: z.string().default(() => new Date().toISOString().slice(0, 10)),
  matchTime: z.string().max(25).default('04:00 PM'),
  venue: z.string().max(120).optional(),
  title: z.string().max(120).optional(),
});

// Host-only: schedule group/league match OR TBC knockout (Quarterfinal/Semifinal/Final) inheriting tournament format & overs
tournamentsRouter.post('/:id/matches', requireAuth, (req: AuthenticatedRequest, res) => {
  const id = String(req.params.id);
  const t = db.prepare(`SELECT * FROM tournaments WHERE id = ?`).get(id) as any;
  if (!t) {
    res.status(404).json({ error: 'Tournament not found' });
    return;
  }
  if (t.host_id !== req.user!.userId) {
    res.status(403).json({ error: 'Only the tournament host can schedule matches' });
    return;
  }
  const parsed = scheduleTournamentMatchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid match schedule' });
    return;
  }
  const d = parsed.data;
  if (d.teamAId && d.teamBId && d.teamAId === d.teamBId) {
    res.status(400).json({ error: 'Team A and Team B must be different' });
    return;
  }
  const teamA = d.teamAId
    ? (db.prepare(`SELECT * FROM teams WHERE id = ?`).get(d.teamAId) as any)
    : null;
  const teamB = d.teamBId
    ? (db.prepare(`SELECT * FROM teams WHERE id = ?`).get(d.teamBId) as any)
    : null;
  if ((d.teamAId && !teamA) || (d.teamBId && !teamB)) {
    res.status(404).json({ error: 'Selected team not found' });
    return;
  }

  const existingCount =
    ((db.prepare(`SELECT COUNT(*) as c FROM matches WHERE tournament_id = ?`).get(id) as any)?.c || 0) +
    1;
  const labelA = teamA ? teamA.name : d.teamALabel.trim() || 'TBC';
  const labelB = teamB ? teamB.name : d.teamBLabel.trim() || 'TBC';
  const stagePrefixMap: Record<string, string> = {
    league: '',
    group: d.groupName ? `${d.groupName}: ` : '',
    quarterfinal: 'Quarterfinal: ',
    semifinal: 'Semifinal: ',
    final: 'Final: ',
  };
  const computedTitle =
    d.title?.trim() || `${stagePrefixMap[d.stage] || ''}${labelA} vs ${labelB}`;
  const mId = `match_${crypto.randomUUID().slice(0, 10)}`;
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO matches (id, host_id, scorer_id, tournament_id, match_number, title, format, match_type, overs_per_innings, compulsory_chase, stage, group_name, team_a_id, team_b_id, team_a_label, team_b_label, venue, match_date, match_time, status, current_innings, is_final, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'upcoming', 1, ?, ?)`
  ).run(
    mId,
    req.user!.userId,
    req.user!.userId,
    id,
    existingCount,
    computedTitle,
    t.format,
    t.match_type || 'limited',
    t.overs_per_innings,
    t.compulsory_chase ? 1 : 0,
    d.stage,
    d.stage === 'group' ? d.groupName : '',
    teamA?.id || '',
    teamB?.id || '',
    labelA,
    labelB,
    d.venue?.trim() || t.venue || 'City Cricket Ground',
    d.matchDate,
    d.matchTime,
    d.stage === 'final' ? 1 : 0,
    now
  );

  if (teamA) copyTeamToMatchSquadForTour(mId, teamA.id);
  if (teamB) copyTeamToMatchSquadForTour(mId, teamB.id);

  res.status(201).json(computeTournamentDetails(id));
  void cacheInvalidatePrefix('tournaments:');
  void cacheInvalidatePrefix('matches:');
});

// Host-only: update team groups in tournament
tournamentsRouter.patch('/:id/teams', requireAuth, (req: AuthenticatedRequest, res) => {
  const id = String(req.params.id);
  const t = db.prepare(`SELECT * FROM tournaments WHERE id = ?`).get(id) as any;
  if (!t) {
    res.status(404).json({ error: 'Tournament not found' });
    return;
  }
  if (t.host_id !== req.user!.userId && req.user!.role !== 'admin') {
    res.status(403).json({ error: 'Only the tournament host can organize team groups' });
    return;
  }
  const teamGroups = Array.isArray(req.body?.teamGroups) ? req.body.teamGroups : [];
  for (const tg of teamGroups) {
    if (tg?.teamId && tg?.groupName) {
      db.prepare(
        `UPDATE tournament_teams SET group_name = ? WHERE tournament_id = ? AND team_id = ?`
      ).run(String(tg.groupName).trim(), id, String(tg.teamId));
    }
  }
  void cacheInvalidatePrefix('tournaments:');
  res.json(computeTournamentDetails(id));
});

// Host-only: delete unstarted scheduled match
tournamentsRouter.delete('/:id/matches/:matchId', requireAuth, (req: AuthenticatedRequest, res) => {
  const id = String(req.params.id);
  const matchId = String(req.params.matchId);
  const t = db.prepare(`SELECT * FROM tournaments WHERE id = ?`).get(id) as any;
  if (!t) {
    res.status(404).json({ error: 'Tournament not found' });
    return;
  }
  if (t.host_id !== req.user!.userId && req.user!.role !== 'admin') {
    res.status(403).json({ error: 'Only the tournament host can remove scheduled matches' });
    return;
  }
  const m = db
    .prepare(`SELECT * FROM matches WHERE id = ? AND tournament_id = ?`)
    .get(matchId, id) as any;
  if (!m) {
    res.status(404).json({ error: 'Match not found in this tournament' });
    return;
  }
  if (m.status !== 'upcoming') {
    res.status(400).json({ error: 'Only upcoming matches can be deleted' });
    return;
  }
  db.prepare(`DELETE FROM matches WHERE id = ?`).run(matchId);
  void cacheInvalidatePrefix('tournaments:');
  void cacheInvalidatePrefix('matches:');
  res.json(computeTournamentDetails(id));
});

tournamentsRouter.patch('/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const id = String(req.params.id);
  const t = db.prepare(`SELECT * FROM tournaments WHERE id = ?`).get(id) as any;
  if (!t) {
    res.status(404).json({ error: 'Tournament not found' });
    return;
  }
  if (t.host_id !== req.user!.userId && req.user!.role !== 'admin') {
    res.status(403).json({ error: 'Only the host can edit tournament settings' });
    return;
  }
  const {
    name,
    oversPerInnings,
    pointsWin,
    pointsLoss,
    pointsTie,
    pointsDraw,
    pointsNr,
    compulsoryChase,
    venue,
    status,
  } = req.body;
  db.prepare(
    `UPDATE tournaments SET name = ?, overs_per_innings = ?, points_win = ?, points_loss = ?, points_tie = ?, points_draw = ?, points_nr = ?, compulsory_chase = ?, venue = ?, status = ? WHERE id = ?`
  ).run(
    name ?? t.name,
    oversPerInnings ?? t.overs_per_innings,
    pointsWin ?? t.points_win,
    pointsLoss ?? t.points_loss,
    pointsTie ?? t.points_tie,
    pointsDraw ?? t.points_draw ?? 1,
    pointsNr ?? t.points_nr,
    compulsoryChase !== undefined ? (compulsoryChase ? 1 : 0) : t.compulsory_chase ?? 0,
    venue ?? t.venue,
    status ?? t.status,
    id
  );
  if (compulsoryChase !== undefined) {
    db.prepare(`UPDATE matches SET compulsory_chase = ? WHERE tournament_id = ?`).run(
      compulsoryChase ? 1 : 0,
      id
    );
  }
  void cacheInvalidatePrefix('tournaments:');
  void cacheInvalidatePrefix('matches:');
  res.json(computeTournamentDetails(id));
});
