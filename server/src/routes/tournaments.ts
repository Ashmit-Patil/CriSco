import { Router } from 'express';
import crypto from 'node:crypto';
import { z } from 'zod';
import { db } from '../db/database.js';
import { optionalAuth, requireAuth, type AuthenticatedRequest } from '../utils/security.js';
import { computeTournamentDetails } from '../utils/tournamentEngine.js';

export const tournamentsRouter = Router();

tournamentsRouter.get('/', optionalAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.user?.userId || null;
  const rows = db
    .prepare(
      `SELECT t.*, u.name AS host_name,
        (SELECT COUNT(*) FROM tournament_teams tt WHERE tt.tournament_id = t.id) AS team_count,
        (SELECT COUNT(*) FROM matches m WHERE m.tournament_id = t.id) AS match_count,
        (SELECT COUNT(*) FROM tournament_likes tl WHERE tl.tournament_id = t.id) AS likes_count
       FROM tournaments t
       LEFT JOIN users u ON u.id = t.host_id
       ORDER BY t.created_at DESC`
    )
    .all() as any[];

  const enriched = rows.map((r) => ({
    ...r,
    isLiked: userId
      ? Boolean(
          db
            .prepare(`SELECT 1 FROM tournament_likes WHERE tournament_id = ? AND user_id = ?`)
            .get(r.id, userId)
        )
      : false,
  }));
  res.json({ tournaments: enriched });
});

tournamentsRouter.post('/:id/like', requireAuth, (req: AuthenticatedRequest, res) => {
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
  res.json({ isLiked: true, likesCount });
});

tournamentsRouter.delete('/:id/like', requireAuth, (req: AuthenticatedRequest, res) => {
  const tid = String(req.params.id);
  db.prepare(`DELETE FROM tournament_likes WHERE user_id = ? AND tournament_id = ?`).run(
    req.user!.userId,
    tid
  );
  const likesCount =
    (db.prepare(`SELECT COUNT(*) as c FROM tournament_likes WHERE tournament_id = ?`).get(tid) as any)
      ?.c || 0;
  res.json({ isLiked: false, likesCount });
});

tournamentsRouter.get('/:id', optionalAuth, (req: AuthenticatedRequest, res) => {
  const tid = String(req.params.id);
  const details = computeTournamentDetails(tid);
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
  teamIds: z.array(z.string()).min(2),
  autoSchedule: z.boolean().default(true),
});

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
    `INSERT INTO tournaments (id, host_id, name, type, format, match_type, overs_per_innings, start_date, end_date, venue, points_win, points_loss, points_tie, points_draw, points_nr, compulsory_chase, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ongoing', ?)`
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
    now
  );

  for (const tid of d.teamIds) {
    db.prepare(`INSERT OR IGNORE INTO tournament_teams (tournament_id, team_id) VALUES (?, ?)`).run(
      id,
      tid
    );
  }

  // Host automatically follows their own tournament
  db.prepare(
    `INSERT OR IGNORE INTO tournament_likes (user_id, tournament_id, created_at) VALUES (?, ?, ?)`
  ).run(req.user!.userId, id, now);

  if (d.autoSchedule) {
    let matchNum = 1;
    const copySquad = (mId: string, tId: string) => {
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
    };

    const pairs: [string, string][] = [];
    if (d.teamIds.length === 2) {
      const count = d.matchesCount || 3;
      for (let k = 0; k < count; k++) {
        pairs.push([d.teamIds[0], d.teamIds[1]]);
      }
    } else {
      for (let i = 0; i < d.teamIds.length; i++) {
        for (let j = i + 1; j < d.teamIds.length; j++) {
          pairs.push([d.teamIds[i], d.teamIds[j]]);
        }
      }
    }

    pairs.forEach(([tAId, tBId], idx) => {
      const teamA = db.prepare(`SELECT * FROM teams WHERE id = ?`).get(tAId) as any;
      const teamB = db.prepare(`SELECT * FROM teams WHERE id = ?`).get(tBId) as any;
      if (!teamA || !teamB) return;

      const mId = `match_${crypto.randomUUID().slice(0, 10)}`;
      const mDate = new Date(Date.parse(d.startDate) + idx * 86400000)
        .toISOString()
        .slice(0, 10);
      const isFinalMatch = idx === pairs.length - 1 ? 1 : 0;
      db.prepare(
        `INSERT INTO matches (id, host_id, scorer_id, tournament_id, match_number, title, format, match_type, overs_per_innings, compulsory_chase, team_a_id, team_b_id, venue, match_date, match_time, status, current_innings, is_final, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '04:00 PM', 'upcoming', 1, ?, ?)`
      ).run(
        mId,
        req.user!.userId,
        req.user!.userId,
        id,
        matchNum,
        `${teamA.name} vs ${teamB.name}, Match ${matchNum}`,
        d.format,
        resolvedMatchType,
        d.oversPerInnings,
        d.compulsoryChase ? 1 : 0,
        teamA.id,
        teamB.id,
        d.venue,
        mDate,
        isFinalMatch,
        now
      );
      copySquad(mId, teamA.id);
      copySquad(mId, teamB.id);
      matchNum += 1;
    });
  }

  res.status(201).json(computeTournamentDetails(id));
});

tournamentsRouter.patch('/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const id = String(req.params.id);
  const t = db.prepare(`SELECT * FROM tournaments WHERE id = ?`).get(id) as any;
  if (!t) {
    res.status(404).json({ error: 'Tournament not found' });
    return;
  }
  if (t.host_id !== req.user!.userId) {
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
  res.json(computeTournamentDetails(id));
});
