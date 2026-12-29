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
import { getFullMatchState } from '../utils/cricketEngine.js';
import { cacheGet, cacheInvalidatePrefix, cacheSet } from '../utils/cache.js';
import { convertImageInputToWebP } from '../utils/imageProcessor.js';

export const teamsRouter = Router();

function isTeamCaptainOrHost(team: any, userId?: string | null): boolean {
  if (!team || !userId) return false;
  if (team.created_by === userId) return true;
  if (team.captain_key === `user:${userId}`) return true;
  const cap = db
    .prepare(`SELECT 1 FROM team_members WHERE team_id = ? AND user_id = ? AND is_captain = 1`)
    .get(team.id, userId);
  return Boolean(cap);
}

function sanitizeTeamForViewer(team: any, viewerId?: string | null) {
  const isHostOrCaptain = isTeamCaptainOrHost(team, viewerId);
  if (isHostOrCaptain) return team;
  return {
    ...team,
    invite_code: '',
    captain_invite_code: '',
  };
}

function canManageTeam(teamId: string, userId: string): boolean {
  const team = db.prepare(`SELECT * FROM teams WHERE id = ?`).get(teamId) as any;
  if (!team) return false;
  if (isTeamCaptainOrHost(team, userId)) return true;
  // Also allow if user is host/scorer of an active match involving this team
  const matchRole = db
    .prepare(
      `SELECT 1 FROM matches WHERE (team_a_id = ? OR team_b_id = ?) AND (host_id = ? OR scorer_id = ?)`
    )
    .get(teamId, teamId, userId, userId);
  return Boolean(matchRole);
}

teamsRouter.get('/', optionalAuth, async (req: AuthenticatedRequest, res) => {
  const q = String(req.query.q || '').trim();
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(100, Math.max(1, Number(req.query.limit || 40)));
  const offset = (page - 1) * limit;
  const viewerId = req.user?.userId || null;
  const cacheKey = `teams:list:${viewerId || 'anon'}:${q}:${page}:${limit}`;
  const cached = await cacheGet<any>(cacheKey);
  if (cached) {
    res.json(cached);
    return;
  }

  const baseSelect = `
    SELECT t.*,
      (SELECT COUNT(*) FROM team_members tm WHERE tm.team_id = t.id) AS member_count,
      (SELECT tm.display_name FROM team_members tm WHERE tm.team_id = t.id AND tm.is_captain = 1 LIMIT 1) AS captain_name
    FROM teams t
  `;
  const whereClause = q ? ` WHERE t.name LIKE ? OR t.short_name LIKE ? OR t.city LIKE ?` : '';
  const whereParams = q ? [`%${q}%`, `%${q}%`, `%${q}%`] : [];

  const total =
    (db.prepare(`SELECT COUNT(*) as c FROM teams t${whereClause}`).get(...whereParams) as any)?.c || 0;
  const rows = db
    .prepare(`${baseSelect}${whereClause} ORDER BY t.created_at DESC LIMIT ? OFFSET ?`)
    .all(...whereParams, limit, offset) as any[];

  const payload = {
    teams: rows.map((t) => sanitizeTeamForViewer(t, viewerId)),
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

teamsRouter.get('/lookup/:inviteCode', optionalAuth, (req, res) => {
  const code = String(req.params.inviteCode).trim().toUpperCase();
  const team = db
    .prepare(
      `SELECT t.*,
        (SELECT COUNT(*) FROM team_members tm WHERE tm.team_id = t.id) AS member_count,
        (SELECT tm.display_name FROM team_members tm WHERE tm.team_id = t.id AND tm.is_captain = 1 LIMIT 1) AS captain_name
       FROM teams t
       WHERE upper(t.invite_code) = ? OR upper(t.captain_invite_code) = ?`
    )
    .get(code, code) as any;
  if (!team) {
    res.status(404).json({ error: 'Invalid or expired invite link' });
    return;
  }
  const role =
    team.captain_invite_code && team.captain_invite_code.toUpperCase() === code
      ? 'captain'
      : 'player';
  res.json({ team: sanitizeTeamForViewer(team, null), role });
});

const createTeamSchema = z.object({
  name: z.string().min(2).max(60),
  short_name: z.string().min(2).max(6).optional(),
  logo_url: z.string().max(500000).optional(),
  color: z.string().max(20).optional(),
  city: z.string().max(60).optional(),
  captain_email: z.string().optional(),
  captain_name: z.string().optional(),
});

teamsRouter.post('/', requireAuth, async (req: AuthenticatedRequest, res) => {
  const parsed = createTeamSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid team details' });
    return;
  }
  const d = parsed.data;
  const webpLogo = d.logo_url ? await convertImageInputToWebP(d.logo_url, 512) : '';
  const id = `t_${crypto.randomUUID().slice(0, 10)}`;
  const shortName =
    d.short_name?.toUpperCase() ||
    d.name
      .split(/\s+/)
      .map((w) => w[0])
      .join('')
      .slice(0, 3)
      .toUpperCase();
  const inviteCode = `${shortName}${crypto.randomInt(1000, 9999)}`;
  const captainInviteCode = `CAP${shortName}${crypto.randomInt(1000, 9999)}`;
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO teams (id, name, short_name, logo_url, color, captain_key, created_by, invite_code, captain_invite_code, city, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    d.name.trim(),
    shortName,
    webpLogo,
    d.color || '#009270',
    '',
    req.user!.userId,
    inviteCode,
    captainInviteCode,
    d.city || '',
    now
  );

  // Add captain if provided, otherwise creator is added as captain
  let captainKey = `user:${req.user!.userId}`;
  if (d.captain_email && d.captain_email.trim()) {
    const normEmail = normalizeEmail(d.captain_email);
    const capUser = db.prepare(`SELECT * FROM users WHERE LOWER(email) = LOWER(?)`).get(normEmail) as any;
    const memId = `m_${crypto.randomUUID().slice(0, 10)}`;
    if (capUser) {
      const status = capUser.require_team_approval ? 'pending' : 'active';
      captainKey = `user:${capUser.id}`;
      db.prepare(
        `INSERT INTO team_members (id, team_id, user_id, phone, email, display_name, status, is_captain, is_wk, batting_hand, bowling_arm, bowling_style, playing_role, added_by, created_at)
         VALUES (?, ?, ?, '', ?, ?, ?, 1, 0, ?, ?, ?, ?, ?, ?)`
      ).run(
        memId,
        id,
        capUser.id,
        capUser.email,
        capUser.name,
        status,
        capUser.batting_hand,
        capUser.bowling_arm,
        capUser.bowling_style,
        capUser.playing_role,
        req.user!.userId,
        now
      );
    } else {
      captainKey = `member:${memId}`;
      db.prepare(
        `INSERT INTO team_members (id, team_id, user_id, phone, email, display_name, status, is_captain, is_wk, batting_hand, bowling_arm, bowling_style, playing_role, added_by, created_at)
         VALUES (?, ?, NULL, '', ?, ?, 'unregistered', 1, 0, 'right', 'right', 'Medium Fast', 'Batter', ?, ?)`
      ).run(memId, id, normEmail, d.captain_name?.trim() || 'Captain', req.user!.userId, now);
    }
  } else {
    const creator = db.prepare(`SELECT * FROM users WHERE id = ?`).get(req.user!.userId) as any;
    if (creator) {
      db.prepare(
        `INSERT INTO team_members (id, team_id, user_id, phone, email, display_name, status, is_captain, is_wk, batting_hand, bowling_arm, bowling_style, playing_role, added_by, created_at)
         VALUES (?, ?, ?, '', ?, ?, 'active', 1, 0, ?, ?, ?, ?, ?, ?)`
      ).run(
        `m_${crypto.randomUUID().slice(0, 10)}`,
        id,
        creator.id,
        creator.email,
        creator.name,
        creator.batting_hand,
        creator.bowling_arm,
        creator.bowling_style,
        creator.playing_role,
        req.user!.userId,
        now
      );
    }
  }

  db.prepare(`UPDATE teams SET captain_key = ? WHERE id = ?`).run(captainKey, id);
  await cacheInvalidatePrefix('teams:');
  const team = db.prepare(`SELECT * FROM teams WHERE id = ?`).get(id);
  res.status(201).json({ team });
});

teamsRouter.get('/:id', optionalAuth, (req: AuthenticatedRequest, res) => {
  const id = String(req.params.id);
  const team = db.prepare(`SELECT * FROM teams WHERE id = ?`).get(id) as any;
  if (!team) {
    res.status(404).json({ error: 'Team not found' });
    return;
  }

  const viewerId = req.user?.userId || null;
  const isHostOrCaptain = isTeamCaptainOrHost(team, viewerId);
  const canManageRoster = Boolean(viewerId && canManageTeam(id, viewerId));

  const members = db
    .prepare(`SELECT * FROM team_members WHERE team_id = ? ORDER BY is_captain DESC, display_name ASC`)
    .all(id) as any[];

  const formattedMembers = members.map((m) => ({
    ...m,
    isRegistered: Boolean(m.user_id),
    playerKey: m.user_id ? `user:${m.user_id}` : `member:${m.id}`,
    formattedName: m.status !== 'active' ? `#${m.display_name.replace(/^#/, '')}` : m.display_name,
  }));

  const matchRows = db
    .prepare(
      `SELECT id FROM matches WHERE team_a_id = ? OR team_b_id = ? ORDER BY match_date DESC, created_at DESC`
    )
    .all(id, id) as { id: string }[];

  let played = 0;
  let won = 0;
  let lost = 0;
  let totalRuns = 0;
  const matches: any[] = [];

  for (const mr of matchRows) {
    const full = getFullMatchState(mr.id);
    if (!full) continue;
    if (full.match.status === 'completed') {
      played += 1;
      if (full.match.winner_team_id === id) won += 1;
      else if (full.match.winner_team_id) lost += 1;
    }
    const myInn = full.innings.find((i) => i.battingTeamId === id);
    if (myInn) totalRuns += myInn.totalRuns;

    matches.push({
      id: full.match.id,
      title: full.match.title,
      status: full.match.status,
      format: full.match.format,
      date: full.match.match_date,
      resultText: full.match.result_text,
      teamA: {
        id: full.teamA.id,
        shortName: full.teamA.short_name,
        score: full.innings.find((i) => i.battingTeamId === full.teamA.id) || null,
      },
      teamB: {
        id: full.teamB.id,
        shortName: full.teamB.short_name,
        score: full.innings.find((i) => i.battingTeamId === full.teamB.id) || null,
      },
    });
  }

  res.json({
    team: sanitizeTeamForViewer(team, viewerId),
    members: formattedMembers,
    matches,
    stats: { played, won, lost, totalRuns },
    permissions: {
      isHostOrCaptain,
      canShareLinks: isHostOrCaptain,
      canManageRoster,
    },
  });
});

const addMemberSchema = z
  .object({
    email: z.string().max(120).optional(),
    name: z.string().max(80).optional(),
    batting_hand: z.enum(['right', 'left']).default('right'),
    bowling_arm: z.enum(['right', 'left']).default('right'),
    bowling_style: z.string().default('Medium Fast'),
    playing_role: z.string().default('Batter'),
    is_captain: z.boolean().default(false),
    is_wk: z.boolean().default(false),
  })
  .refine((d) => Boolean(d.email?.trim() || d.name?.trim()), {
    message: 'Enter a registered email ID or player name',
  });

teamsRouter.post('/:id/members', requireAuth, (req: AuthenticatedRequest, res) => {
  const teamId = String(req.params.id);
  if (!canManageTeam(teamId, req.user!.userId)) {
    res.status(403).json({ error: 'Only host, scorer, or team captain can add players' });
    return;
  }
  const team = db.prepare(`SELECT * FROM teams WHERE id = ?`).get(teamId) as any;
  const parsed = addMemberSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid player details' });
    return;
  }

  const d = parsed.data;
  const rawEmail = d.email?.trim() || '';
  const normEmail = rawEmail ? normalizeEmail(rawEmail) : '';
  if (normEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normEmail)) {
    res.status(400).json({ error: 'Please enter a valid email address' });
    return;
  }
  if (normEmail) {
    const existing = db
      .prepare(`SELECT * FROM team_members WHERE team_id = ? AND LOWER(email) = LOWER(?)`)
      .get(teamId, normEmail) as any;
    if (existing) {
      res.status(409).json({ error: 'Player with this email ID is already in the team' });
      return;
    }
  }

  const regUser = normEmail
    ? (db.prepare(`SELECT * FROM users WHERE LOWER(email) = LOWER(?)`).get(normEmail) as any)
    : null;
  const memId = `m_${crypto.randomUUID().slice(0, 10)}`;
  const now = new Date().toISOString();

  let status: 'active' | 'pending' | 'unregistered' = 'unregistered';
  let userId: string | null = null;
  let displayName = d.name?.trim() || normEmail || 'Player';
  let batHand = d.batting_hand;
  let bowlArm = d.bowling_arm;
  let bowlStyle = d.bowling_style;
  let playRole = d.playing_role;

  if (regUser) {
    userId = regUser.id;
    displayName = regUser.name;
    batHand = regUser.batting_hand;
    bowlArm = regUser.bowling_arm;
    bowlStyle = regUser.bowling_style;
    playRole = regUser.playing_role;
    status = regUser.require_team_approval ? 'pending' : 'active';

    db.prepare(
      `INSERT INTO notifications (id, user_id, type, title, message, payload_json, is_read, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, ?)`
    ).run(
      `notif_${crypto.randomUUID().slice(0, 10)}`,
      regUser.id,
      status === 'pending' ? 'team_invite' : 'team_added',
      status === 'pending' ? `Team Invite: ${team.name}` : `Added to ${team.name}`,
      status === 'pending'
        ? `You were invited to join ${team.name}. Tap to accept.`
        : `You have been added to ${team.name} squad.`,
      JSON.stringify({ teamId: team.id, memberId: memId }),
      now
    );
  }

  if (d.is_captain) {
    db.prepare(`UPDATE team_members SET is_captain = 0 WHERE team_id = ?`).run(teamId);
    const capKey = userId ? `user:${userId}` : `member:${memId}`;
    db.prepare(`UPDATE teams SET captain_key = ? WHERE id = ?`).run(capKey, teamId);
  }

  db.prepare(
    `INSERT INTO team_members (id, team_id, user_id, phone, email, display_name, status, is_captain, is_wk, batting_hand, bowling_arm, bowling_style, playing_role, added_by, created_at)
     VALUES (?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    memId,
    teamId,
    userId,
    normEmail,
    displayName,
    status,
    d.is_captain ? 1 : 0,
    d.is_wk ? 1 : 0,
    batHand,
    bowlArm,
    bowlStyle,
    playRole,
    req.user!.userId,
    now
  );

  const member = db.prepare(`SELECT * FROM team_members WHERE id = ?`).get(memId) as any;
  res.status(201).json({
    member: {
      ...member,
      playerKey: member.user_id ? `user:${member.user_id}` : `member:${member.id}`,
      formattedName:
        member.status !== 'active'
          ? `#${member.display_name.replace(/^#/, '')}`
          : member.display_name,
    },
  });
});

teamsRouter.post('/:id/accept', requireAuth, (req: AuthenticatedRequest, res) => {
  const teamId = String(req.params.id);
  const userId = req.user!.userId;
  db.prepare(`UPDATE team_members SET status = 'active' WHERE team_id = ? AND user_id = ?`).run(
    teamId,
    userId
  );
  db.prepare(`UPDATE match_squads SET is_accepted = 1 WHERE team_id = ? AND player_key = ?`).run(
    teamId,
    `user:${userId}`
  );
  res.json({ accepted: true });
});

teamsRouter.post('/join/:inviteCode', requireAuth, (req: AuthenticatedRequest, res) => {
  const inviteCode = String(req.params.inviteCode).trim().toUpperCase();
  const team = db
    .prepare(
      `SELECT * FROM teams WHERE upper(invite_code) = ? OR upper(captain_invite_code) = ?`
    )
    .get(inviteCode, inviteCode) as any;
  if (!team) {
    res.status(404).json({ error: 'Invalid team invite link/code' });
    return;
  }
  const asCaptain =
    Boolean(team.captain_invite_code) && team.captain_invite_code.toUpperCase() === inviteCode;
  const user = db.prepare(`SELECT * FROM users WHERE id = ?`).get(req.user!.userId) as any;
  const existing = db
    .prepare(`SELECT * FROM team_members WHERE team_id = ? AND user_id = ?`)
    .get(team.id, user.id) as any;

  if (asCaptain) {
    db.prepare(`UPDATE team_members SET is_captain = 0 WHERE team_id = ?`).run(team.id);
    db.prepare(`UPDATE teams SET captain_key = ? WHERE id = ?`).run(`user:${user.id}`, team.id);
  }

  if (existing) {
    db.prepare(`UPDATE team_members SET status = 'active', is_captain = ? WHERE id = ?`).run(
      asCaptain ? 1 : existing.is_captain,
      existing.id
    );
  } else {
    db.prepare(
      `INSERT INTO team_members (id, team_id, user_id, phone, email, display_name, status, is_captain, is_wk, batting_hand, bowling_arm, bowling_style, playing_role, added_by, created_at)
       VALUES (?, ?, ?, '', ?, ?, 'active', ?, 0, ?, ?, ?, ?, ?, ?)`
    ).run(
      `m_${crypto.randomUUID().slice(0, 10)}`,
      team.id,
      user.id,
      user.email,
      user.name,
      asCaptain ? 1 : 0,
      user.batting_hand,
      user.bowling_arm,
      user.bowling_style,
      user.playing_role,
      user.id,
      new Date().toISOString()
    );
  }
  res.json({
    team: sanitizeTeamForViewer(team, user.id),
    role: asCaptain ? 'captain' : 'player',
  });
});

const updateMemberSchema = z.object({
  display_name: z.string().min(1).max(80).optional(),
  batting_hand: z.enum(['right', 'left']).optional(),
  bowling_arm: z.enum(['right', 'left']).optional(),
  bowling_style: z.string().max(50).optional(),
  playing_role: z.string().max(50).optional(),
});

teamsRouter.patch('/:id/members/:memberId', requireAuth, (req: AuthenticatedRequest, res) => {
  const teamId = String(req.params.id);
  const memberId = String(req.params.memberId);
  if (!canManageTeam(teamId, req.user!.userId)) {
    res.status(403).json({ error: 'Only host, scorer, or team captain can edit player roles' });
    return;
  }

  const member = db
    .prepare(`SELECT * FROM team_members WHERE id = ? AND team_id = ?`)
    .get(memberId, teamId) as any;
  if (!member) {
    res.status(404).json({ error: 'Team member not found' });
    return;
  }

  if (member.user_id) {
    res.status(403).json({
      error: 'Registered players have frozen roles managed from their own profile.',
    });
    return;
  }

  const parsed = updateMemberSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid player role details' });
    return;
  }

  const d = parsed.data;
  const nextName = d.display_name?.trim() || member.display_name;
  const nextBat = d.batting_hand ?? member.batting_hand;
  const nextBowlArm = d.bowling_arm ?? member.bowling_arm;
  const nextBowlStyle = d.bowling_style ?? member.bowling_style;
  const nextRole = d.playing_role ?? member.playing_role;

  db.prepare(
    `UPDATE team_members
     SET display_name = ?, batting_hand = ?, bowling_arm = ?, bowling_style = ?, playing_role = ?
     WHERE id = ? AND team_id = ?`
  ).run(nextName, nextBat, nextBowlArm, nextBowlStyle, nextRole, memberId, teamId);

  // Sync guest role into upcoming/live match squads if already copied
  db.prepare(
    `UPDATE match_squads
     SET display_name = ?, batting_hand = ?, bowling_arm = ?, bowling_style = ?, playing_role = ?
     WHERE team_id = ? AND player_key = ?`
  ).run(nextName, nextBat, nextBowlArm, nextBowlStyle, nextRole, teamId, `member:${memberId}`);

  const updated = db.prepare(`SELECT * FROM team_members WHERE id = ?`).get(memberId) as any;
  res.json({ member: updated });
});

teamsRouter.delete('/:id/members/:memberId', requireAuth, (req: AuthenticatedRequest, res) => {
  const teamId = String(req.params.id);
  const memberId = String(req.params.memberId);
  const team = db.prepare(`SELECT * FROM teams WHERE id = ?`).get(teamId) as any;
  if (!team) {
    res.status(404).json({ error: 'Team not found' });
    return;
  }

  if (!isTeamCaptainOrHost(team, req.user!.userId)) {
    res.status(403).json({ error: 'Only the team captain or host can remove players' });
    return;
  }

  const member = db
    .prepare(`SELECT * FROM team_members WHERE id = ? AND team_id = ?`)
    .get(memberId, teamId) as any;
  if (!member) {
    res.status(404).json({ error: 'Team member not found' });
    return;
  }

  const playerKey = member.user_id ? `user:${member.user_id}` : `member:${member.id}`;
  db.prepare(`DELETE FROM team_members WHERE id = ? AND team_id = ?`).run(memberId, teamId);

  if (member.is_captain === 1 || team.captain_key === playerKey) {
    db.prepare(`UPDATE teams SET captain_key = '' WHERE id = ?`).run(teamId);
  }

  res.json({ removed: true, memberId });
});

teamsRouter.patch('/:id/captain', requireAuth, (req: AuthenticatedRequest, res) => {
  const teamId = String(req.params.id);
  if (!canManageTeam(teamId, req.user!.userId)) {
    res.status(403).json({ error: 'Not authorized to assign captain' });
    return;
  }
  const { memberId } = req.body;
  const mem = db
    .prepare(`SELECT * FROM team_members WHERE id = ? AND team_id = ?`)
    .get(String(memberId), teamId) as any;
  if (!mem) {
    res.status(404).json({ error: 'Team member not found' });
    return;
  }
  db.prepare(`UPDATE team_members SET is_captain = 0 WHERE team_id = ?`).run(teamId);
  db.prepare(`UPDATE team_members SET is_captain = 1 WHERE id = ?`).run(mem.id);
  const capKey = mem.user_id ? `user:${mem.user_id}` : `member:${mem.id}`;
  db.prepare(`UPDATE teams SET captain_key = ? WHERE id = ?`).run(capKey, teamId);
  res.json({ captainKey: capKey });
});
