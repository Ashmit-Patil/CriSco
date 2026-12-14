import { db } from '../db/database.js';
import { getFullMatchState, scaleMvpTo10 } from './cricketEngine.js';

export interface PointsTableRow {
  teamId: string;
  teamName: string;
  shortName: string;
  color: string;
  groupName: string;
  played: number;
  won: number;
  lost: number;
  tied: number;
  drawn: number;
  nr: number;
  points: number;
  runsFor: number;
  oversFacedDec: number;
  runsAgainst: number;
  oversBowledDec: number;
  nrr: number;
}

export function computeTournamentDetails(tournamentId: string) {
  const tournament = db.prepare(`SELECT * FROM tournaments WHERE id = ?`).get(tournamentId) as any;
  if (!tournament) return null;

  const hostUser = db
    .prepare(`SELECT id, name, email FROM users WHERE id = ?`)
    .get(tournament.host_id) as any;

  const teamRows = db
    .prepare(
      `SELECT t.*, tt.group_name FROM tournament_teams tt
       JOIN teams t ON t.id = tt.team_id
       WHERE tt.tournament_id = ?
       ORDER BY t.name ASC`
    )
    .all(tournamentId) as any[];

  const matchRows = db
    .prepare(
      `SELECT * FROM matches WHERE tournament_id = ? ORDER BY match_number ASC, match_date ASC, match_time ASC`
    )
    .all(tournamentId) as any[];

  const pointsMap = new Map<string, PointsTableRow>();
  for (const t of teamRows) {
    pointsMap.set(t.id, {
      teamId: t.id,
      teamName: t.name,
      shortName: t.short_name,
      color: t.color,
      groupName: t.group_name || 'Group A',
      played: 0,
      won: 0,
      lost: 0,
      tied: 0,
      drawn: 0,
      nr: 0,
      points: 0,
      runsFor: 0,
      oversFacedDec: 0,
      runsAgainst: 0,
      oversBowledDec: 0,
      nrr: 0,
    });
  }

  // Player aggregation across all matches in this tournament
  const batAgg = new Map<
    string,
    {
      playerKey: string;
      name: string;
      teamShort: string;
      matches: Set<string>;
      innings: number;
      notOuts: number;
      runs: number;
      balls: number;
      highScore: number;
      highScoreNotOut: boolean;
      fours: number;
      sixes: number;
      fifties: number;
      hundreds: number;
      nineties: number;
      mvpRaw: number;
    }
  >();

  const bowlAgg = new Map<
    string,
    {
      playerKey: string;
      name: string;
      teamShort: string;
      matches: Set<string>;
      innings: number;
      legalBalls: number;
      maidens: number;
      runs: number;
      wickets: number;
      fiveHauls: number;
      bestWickets: number;
      bestRuns: number;
      mvpRaw: number;
    }
  >();

  const mvpTotalMap = new Map<
    string,
    {
      playerKey: string;
      name: string;
      teamShort: string;
      rawPoints: number;
      matches: number;
      runs: number;
      wickets: number;
    }
  >();

  const matchesSummary: any[] = [];

  for (const m of matchRows) {
    const full = getFullMatchState(m.id);
    if (!full) continue;

    matchesSummary.push({
      id: m.id,
      matchNumber: m.match_number,
      title: m.title,
      format: m.format,
      matchType: m.match_type || 'limited',
      oversPerInnings: m.overs_per_innings,
      stage: m.stage || (m.is_final ? 'final' : 'league'),
      groupName: m.group_name || '',
      status: m.status,
      venue: m.venue,
      matchDate: m.match_date,
      matchTime: m.match_time,
      isFinal: Boolean(m.is_final),
      resultText: m.result_text,
      scorerId: m.scorer_id,
      scorerName: full.match.scorerName,
      teamA: {
        id: full.teamA.id,
        name: full.teamA.name,
        shortName: full.teamA.short_name,
        color: full.teamA.color,
        isTbc: Boolean(full.teamA.isTbc),
        score: full.teamA.id ? full.innings.find((i) => i.battingTeamId === full.teamA.id) || null : null,
      },
      teamB: {
        id: full.teamB.id,
        name: full.teamB.name,
        shortName: full.teamB.short_name,
        color: full.teamB.color,
        isTbc: Boolean(full.teamB.isTbc),
        score: full.teamB.id ? full.innings.find((i) => i.battingTeamId === full.teamB.id) || null : null,
      },
    });

    const isGroupOrLeagueStage =
      !m.stage || m.stage === 'league' || m.stage === 'group';

    // Points table updates only for completed group/league matches (not knockouts/TBC)
    if (m.status === 'completed' && isGroupOrLeagueStage && m.team_a_id && m.team_b_id) {
      const rowA = pointsMap.get(m.team_a_id);
      const rowB = pointsMap.get(m.team_b_id);
      if (rowA && rowB) {
        rowA.played += 1;
        rowB.played += 1;

        const rText = (m.result_text || '').toLowerCase();
        if (m.winner_team_id === m.team_a_id) {
          rowA.won += 1;
          rowA.points += tournament.points_win;
          rowB.lost += 1;
          rowB.points += tournament.points_loss;
        } else if (m.winner_team_id === m.team_b_id) {
          rowB.won += 1;
          rowB.points += tournament.points_win;
          rowA.lost += 1;
          rowA.points += tournament.points_loss;
        } else if (rText.includes('draw')) {
          const drawPts = tournament.points_draw ?? 1;
          rowA.drawn += 1;
          rowB.drawn += 1;
          rowA.points += drawPts;
          rowB.points += drawPts;
        } else if (rText.includes('tie')) {
          rowA.tied += 1;
          rowB.tied += 1;
          rowA.points += tournament.points_tie;
          rowB.points += tournament.points_tie;
        } else {
          rowA.nr += 1;
          rowB.nr += 1;
          rowA.points += tournament.points_nr;
          rowB.points += tournament.points_nr;
        }

        // NRR calculation: all-out limited-overs team counts full scheduled overs
        for (const inn of full.innings) {
          if (!inn) continue;
          const batRow = pointsMap.get(inn.battingTeamId);
          const bowlRow = pointsMap.get(inn.bowlingTeamId);
          const effectiveOvers =
            m.match_type !== 'test' && inn.wickets >= 10 ? m.overs_per_innings : inn.legalBalls / 6;
          if (batRow) {
            batRow.runsFor += inn.totalRuns;
            batRow.oversFacedDec += effectiveOvers;
          }
          if (bowlRow) {
            bowlRow.runsAgainst += inn.totalRuns;
            bowlRow.oversBowledDec += effectiveOvers;
          }
        }
      }
    }

    // Aggregate batting & bowling stats across live & completed matches
    if (m.status !== 'upcoming') {
      for (const inn of full.innings) {
        for (const b of inn.batters) {
          if (!batAgg.has(b.playerKey)) {
            batAgg.set(b.playerKey, {
              playerKey: b.playerKey,
              name: b.name,
              teamShort: inn.battingTeamShort,
              matches: new Set(),
              innings: 0,
              notOuts: 0,
              runs: 0,
              balls: 0,
              highScore: 0,
              highScoreNotOut: false,
              fours: 0,
              sixes: 0,
              fifties: 0,
              hundreds: 0,
              nineties: 0,
              mvpRaw: 0,
            });
          }
          const agg = batAgg.get(b.playerKey)!;
          agg.matches.add(m.id);
          agg.innings += 1;
          if (!b.isOut) agg.notOuts += 1;
          agg.runs += b.runs;
          agg.balls += b.balls;
          agg.fours += b.fours;
          agg.sixes += b.sixes;
          if (b.runs > agg.highScore || (b.runs === agg.highScore && !b.isOut)) {
            agg.highScore = b.runs;
            agg.highScoreNotOut = !b.isOut;
          }
          if (b.runs >= 100) agg.hundreds += 1;
          else if (b.runs >= 50) agg.fifties += 1;
          if (b.runs >= 90 && b.runs < 100) agg.nineties += 1;
        }

        for (const bw of inn.bowlers) {
          if (!bowlAgg.has(bw.playerKey)) {
            bowlAgg.set(bw.playerKey, {
              playerKey: bw.playerKey,
              name: bw.name,
              teamShort: inn.bowlingTeamShort,
              matches: new Set(),
              innings: 0,
              legalBalls: 0,
              maidens: 0,
              runs: 0,
              wickets: 0,
              fiveHauls: 0,
              bestWickets: -1,
              bestRuns: 9999,
              mvpRaw: 0,
            });
          }
          const agg = bowlAgg.get(bw.playerKey)!;
          agg.matches.add(m.id);
          agg.innings += 1;
          agg.legalBalls += bw.legalBalls;
          agg.maidens += bw.maidens;
          agg.runs += bw.runs;
          agg.wickets += bw.wickets;
          if (bw.wickets >= 5) agg.fiveHauls += 1;
          if (
            bw.wickets > agg.bestWickets ||
            (bw.wickets === agg.bestWickets && bw.runs < agg.bestRuns)
          ) {
            agg.bestWickets = bw.wickets;
            agg.bestRuns = bw.runs;
          }
        }
      }

      for (const mp of full.mvp) {
        if (!mvpTotalMap.has(mp.playerKey)) {
          mvpTotalMap.set(mp.playerKey, {
            playerKey: mp.playerKey,
            name: mp.name,
            teamShort: mp.teamShort,
            rawPoints: 0,
            matches: 0,
            runs: 0,
            wickets: 0,
          });
        }
        const t = mvpTotalMap.get(mp.playerKey)!;
        t.rawPoints += mp.rawMvpPoints;
        t.matches += 1;
        t.runs += mp.runs;
        t.wickets += mp.wickets;
      }
    }
  }

  const pointsTable = Array.from(pointsMap.values())
    .map((r) => {
      const forRate = r.oversFacedDec > 0 ? r.runsFor / r.oversFacedDec : 0;
      const againstRate = r.oversBowledDec > 0 ? r.runsAgainst / r.oversBowledDec : 0;
      r.nrr = Number((forRate - againstRate).toFixed(3));
      return r;
    })
    .sort((a, b) => b.points - a.points || b.nrr - a.nrr || b.won - a.won);

  // Build per-group standings for group-wise tournaments
  const groupBuckets = new Map<string, PointsTableRow[]>();
  for (const row of pointsTable) {
    const g = row.groupName || 'Group A';
    if (!groupBuckets.has(g)) groupBuckets.set(g, []);
    groupBuckets.get(g)!.push(row);
  }
  const groupedPointsTables = Array.from(groupBuckets.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([groupName, rows]) => ({
      groupName,
      rows: [...rows].sort((a, b) => b.points - a.points || b.nrr - a.nrr || b.won - a.won),
    }));

  const batList = Array.from(batAgg.values()).map((a) => {
    const dismissals = a.innings - a.notOuts;
    const avg = dismissals > 0 ? Number((a.runs / dismissals).toFixed(2)) : a.runs;
    const sr = a.balls > 0 ? Number(((a.runs / a.balls) * 100).toFixed(2)) : 0;
    return {
      playerKey: a.playerKey,
      name: a.name,
      teamShort: a.teamShort,
      matches: a.matches.size,
      innings: a.innings,
      runs: a.runs,
      balls: a.balls,
      highScore: a.highScore,
      highScoreLabel: `${a.highScore}${a.highScoreNotOut ? '*' : ''}`,
      average: avg,
      strikeRate: sr,
      hundreds: a.hundreds,
      fifties: a.fifties,
      fours: a.fours,
      sixes: a.sixes,
      nineties: a.nineties,
    };
  });

  const bowlList = Array.from(bowlAgg.values()).map((a) => {
    const oversDec = a.legalBalls / 6;
    const avg = a.wickets > 0 ? Number((a.runs / a.wickets).toFixed(2)) : 999;
    const eco = oversDec > 0 ? Number((a.runs / oversDec).toFixed(2)) : 999;
    const sr = a.wickets > 0 ? Number((a.legalBalls / a.wickets).toFixed(2)) : 999;
    return {
      playerKey: a.playerKey,
      name: a.name,
      teamShort: a.teamShort,
      matches: a.matches.size,
      innings: a.innings,
      overs: `${Math.floor(a.legalBalls / 6)}.${a.legalBalls % 6}`,
      runs: a.runs,
      wickets: a.wickets,
      average: avg,
      economy: eco,
      strikeRate: sr,
      fiveHauls: a.fiveHauls,
      bestWickets: a.bestWickets,
      bestRuns: a.bestRuns,
      bestBowling: a.bestWickets >= 0 ? `${a.bestWickets}/${a.bestRuns}` : '-',
    };
  });

  const stats = {
    batting: {
      mostRuns: [...batList].sort((a, b) => b.runs - a.runs),
      highestScores: [...batList].sort((a, b) => b.highScore - a.highScore),
      bestBattingAverage: [...batList].filter((x) => x.runs > 0).sort((a, b) => b.average - a.average),
      bestBattingStrikeRate: [...batList].filter((x) => x.balls >= 10).sort((a, b) => b.strikeRate - a.strikeRate),
      mostHundreds: [...batList].sort((a, b) => b.hundreds - a.hundreds || b.runs - a.runs),
      mostFifties: [...batList].sort((a, b) => b.fifties - a.fifties || b.runs - a.runs),
      mostFours: [...batList].sort((a, b) => b.fours - a.fours || b.runs - a.runs),
      mostSixes: [...batList].sort((a, b) => b.sixes - a.sixes || b.runs - a.runs),
      mostNineties: [...batList].sort((a, b) => b.nineties - a.nineties || b.runs - a.runs),
    },
    bowling: {
      mostWickets: [...bowlList].sort((a, b) => b.wickets - a.wickets || a.economy - b.economy),
      bestBowlingAverage: [...bowlList].filter((x) => x.wickets > 0).sort((a, b) => a.average - b.average),
      bestBowling: [...bowlList]
        .filter((x) => x.bestWickets >= 0)
        .sort((a, b) => b.bestWickets - a.bestWickets || a.bestRuns - b.bestRuns),
      mostFiveHauls: [...bowlList].sort((a, b) => b.fiveHauls - a.fiveHauls || b.wickets - a.wickets),
      bestEconomy: [...bowlList].filter((x) => x.runs >= 0 && x.overs !== '0.0').sort((a, b) => a.economy - b.economy),
      bestBowlingStrikeRate: [...bowlList].filter((x) => x.wickets > 0).sort((a, b) => a.strikeRate - b.strikeRate),
    },
  };

  const mvpStandings = Array.from(mvpTotalMap.values())
    .map((m) => ({
      ...m,
      avgMvp10: m.matches > 0 ? scaleMvpTo10(m.rawPoints / m.matches) : 0,
    }))
    .sort((a, b) => b.rawPoints - a.rawPoints);

  // Squads per team
  const squads = teamRows.map((t) => {
    const members = db
      .prepare(`SELECT * FROM team_members WHERE team_id = ? ORDER BY is_captain DESC, display_name ASC`)
      .all(t.id) as any[];
    return {
      team: t,
      members: members.map((mem) => ({
        ...mem,
        playerKey: mem.user_id ? `user:${mem.user_id}` : `member:${mem.id}`,
        formattedName:
          mem.status !== 'active'
            ? `#${mem.display_name.replace(/^#/, '')}`
            : mem.display_name,
      })),
    };
  });

  return {
    tournament: {
      ...tournament,
      hostName: hostUser?.name || '',
    },
    teams: teamRows,
    matches: matchesSummary,
    pointsTable,
    groupedPointsTables,
    stats,
    mvpStandings,
    manOfTheTournament: mvpStandings[0] || null,
    bestBatter: stats.batting.mostRuns[0] || null,
    bestBowler: stats.bowling.mostWickets[0] || null,
    squads,
  };
}

export function computePlayerProfile(playerKey: string) {
  const isUser = playerKey.startsWith('user:');
  const rawId = playerKey.replace(/^(user:|member:)/, '');

  let profile: any = null;
  if (isUser) {
    const u = db
      .prepare(
        `SELECT id, email, name, dob, avatar_url, batting_hand, bowling_arm, bowling_style, playing_role, gender, location, require_team_approval, created_at FROM users WHERE id = ?`
      )
      .get(rawId) as any;
    if (!u) {
      const sq = db
        .prepare(`SELECT * FROM match_squads WHERE player_key = ? LIMIT 1`)
        .get(playerKey) as any;
      if (!sq) return null;
      profile = {
        playerKey,
        isRegistered: false,
        isDeletedAccount: true,
        userId: null,
        name: sq.display_name,
        formattedName: sq.display_name,
        avatarUrl: '',
        battingHand: sq.batting_hand || 'right',
        bowlingArm: sq.bowling_arm || 'right',
        bowlingStyle: sq.bowling_style || 'Medium Fast',
        playingRole: sq.playing_role || 'Batter',
        gender: 'N/A',
        location: 'Profile Deleted',
        createdAt: '',
      };
    } else {
      profile = {
        playerKey,
        isRegistered: true,
        isDeletedAccount: false,
        userId: u.id,
        name: u.name,
        formattedName: u.name,
        avatarUrl: u.avatar_url,
        battingHand: u.batting_hand,
        bowlingArm: u.bowling_arm,
        bowlingStyle: u.bowling_style,
        playingRole: u.playing_role,
        gender: u.gender,
        location: u.location,
        createdAt: u.created_at,
      };
    }
  } else {
    const mem = db.prepare(`SELECT * FROM team_members WHERE id = ?`).get(rawId) as any;
    if (!mem) return null;
    const formatted =
      mem.status !== 'active' ? `#${mem.display_name.replace(/^#/, '')}` : mem.display_name;
    profile = {
      playerKey,
      isRegistered: mem.status === 'active' && Boolean(mem.user_id),
      userId: mem.user_id || null,
      name: mem.display_name,
      formattedName: formatted,
      avatarUrl: '',
      battingHand: mem.batting_hand,
      bowlingArm: mem.bowling_arm,
      bowlingStyle: mem.bowling_style,
      playingRole: mem.playing_role,
      gender: 'N/A',
      location: 'Unregistered Player',
      createdAt: mem.created_at,
    };
  }

  // Find all matches this player appeared in
  const squadMatches = db
    .prepare(`SELECT DISTINCT match_id FROM match_squads WHERE player_key = ?`)
    .all(playerKey) as { match_id: string }[];

  let matchesPlayed = 0;
  let totalRuns = 0;
  let totalBalls = 0;
  let highScore = 0;
  let fifties = 0;
  let hundreds = 0;
  let fours = 0;
  let sixes = 0;
  let inningsBatted = 0;
  let notOuts = 0;

  let wickets = 0;
  let legalBallsBowled = 0;
  let runsConceded = 0;
  let bestBowlW = -1;
  let bestBowlR = 9999;

  let totalMvpRaw = 0;
  let momCount = 0;
  let bestBatAwards = 0;
  let bestBowlAwards = 0;

  const recentMatches: any[] = [];

  for (const sm of squadMatches) {
    const full = getFullMatchState(sm.match_id);
    if (!full || full.match.status === 'upcoming') continue;
    matchesPlayed += 1;

    let matchBatStr = '-';
    let matchBowlStr = '-';

    for (const inn of full.innings) {
      const b = inn.batters.find((x) => x.playerKey === playerKey);
      if (b) {
        inningsBatted += 1;
        if (!b.isOut) notOuts += 1;
        totalRuns += b.runs;
        totalBalls += b.balls;
        fours += b.fours;
        sixes += b.sixes;
        if (b.runs > highScore) highScore = b.runs;
        if (b.runs >= 100) hundreds += 1;
        else if (b.runs >= 50) fifties += 1;
        matchBatStr = `${b.runs}(${b.balls})${b.isOut ? '' : '*'}`;
      }
      const bw = inn.bowlers.find((x) => x.playerKey === playerKey);
      if (bw) {
        wickets += bw.wickets;
        legalBallsBowled += bw.legalBalls;
        runsConceded += bw.runs;
        if (bw.wickets > bestBowlW || (bw.wickets === bestBowlW && bw.runs < bestBowlR)) {
          bestBowlW = bw.wickets;
          bestBowlR = bw.runs;
        }
        matchBowlStr = `${bw.wickets}/${bw.runs} (${bw.overs})`;
      }
    }

    const mvpEntry = full.mvp.find((x) => x.playerKey === playerKey);
    if (mvpEntry) totalMvpRaw += mvpEntry.rawMvpPoints;

    if (full.match.mom_player_key === playerKey) momCount += 1;
    if (full.match.best_batter_key === playerKey) bestBatAwards += 1;
    if (full.match.best_bowler_key === playerKey) bestBowlAwards += 1;

    recentMatches.push({
      matchId: full.match.id,
      title: full.match.title,
      date: full.match.match_date,
      format: full.match.format,
      status: full.match.status,
      resultText: full.match.result_text,
      batting: matchBatStr,
      bowling: matchBowlStr,
      mvpRating10: mvpEntry?.mvpRating10 || 0,
    });
  }

  // Teams where user/player has been a part
  const teams = isUser
    ? (db
        .prepare(
          `SELECT t.*, tm.is_captain, tm.status AS member_status FROM team_members tm
           JOIN teams t ON t.id = tm.team_id
           WHERE tm.user_id = ?`
        )
        .all(rawId) as any[])
    : (db
        .prepare(
          `SELECT t.*, tm.is_captain, tm.status AS member_status FROM team_members tm
           JOIN teams t ON t.id = tm.team_id
           WHERE tm.id = ?`
        )
        .all(rawId) as any[]);

  // Followers & Following (for registered users)
  let followers: any[] = [];
  let following: any[] = [];
  if (isUser) {
    followers = db
      .prepare(
        `SELECT u.id, u.name, u.avatar_url, u.playing_role FROM connections c
         JOIN users u ON u.id = c.follower_id WHERE c.following_id = ?`
      )
      .all(rawId) as any[];
    following = db
      .prepare(
        `SELECT u.id, u.name, u.avatar_url, u.playing_role FROM connections c
         JOIN users u ON u.id = c.following_id WHERE c.follower_id = ?`
      )
      .all(rawId) as any[];
  }

  // Badges computed dynamically from real stats
  const badges: { id: string; title: string; icon: string; desc: string }[] = [];
  if (totalRuns >= 50) badges.push({ id: 'fifty_club', title: 'Half-Century Club', icon: '🏏', desc: 'Scored 50+ career runs' });
  if (hundreds >= 1) badges.push({ id: 'centurion', title: 'Centurion', icon: '💯', desc: 'Scored a century' });
  if (wickets >= 3) badges.push({ id: 'strike_bowler', title: 'Strike Bowler', icon: '🎯', desc: 'Claimed 3+ career wickets' });
  if (momCount >= 1) badges.push({ id: 'match_winner', title: 'Match Winner', icon: '🏆', desc: 'Won Player of the Match' });
  if (sixes >= 5) badges.push({ id: 'six_machine', title: 'Six Machine', icon: '💥', desc: 'Hit 5+ career sixes' });
  if (matchesPlayed >= 1) badges.push({ id: 'active_cricketer', title: 'Active Cricketer', icon: '⭐', desc: 'Played verified CriSco match' });

  const dismissals = inningsBatted - notOuts;
  const batAvg = dismissals > 0 ? Number((totalRuns / dismissals).toFixed(2)) : totalRuns;
  const batSr = totalBalls > 0 ? Number(((totalRuns / totalBalls) * 100).toFixed(2)) : 0;
  const oversDec = legalBallsBowled / 6;
  const bowlEco = oversDec > 0 ? Number((runsConceded / oversDec).toFixed(2)) : 0;

  return {
    profile,
    careerStats: {
      matchesPlayed,
      batting: {
        innings: inningsBatted,
        runs: totalRuns,
        balls: totalBalls,
        highScore,
        average: batAvg,
        strikeRate: batSr,
        fours,
        sixes,
        fifties,
        hundreds,
      },
      bowling: {
        overs: `${Math.floor(legalBallsBowled / 6)}.${legalBallsBowled % 6}`,
        runsConceded,
        wickets,
        economy: bowlEco,
        bestBowling: bestBowlW >= 0 ? `${bestBowlW}/${bestBowlR}` : '-',
      },
      avgMvpRating10: matchesPlayed > 0 ? scaleMvpTo10(totalMvpRaw / matchesPlayed) : 0,
    },
    trophies: {
      playerOfMatch: momCount,
      bestBatter: bestBatAwards,
      bestBowler: bestBowlAwards,
      manOfTournament: (
        db.prepare(`SELECT COUNT(*) as c FROM tournaments WHERE mot_player_key = ?`).get(playerKey) as any
      )?.c || 0,
    },
    badges,
    teams,
    connections: {
      followersCount: followers.length,
      followingCount: following.length,
      followers,
      following,
    },
    recentMatches,
  };
}
