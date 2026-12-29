import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { cardElevation, Colors } from '../../src/theme/colors';
import { apiRequest, WS_BASE_URL } from '../../src/services/api';
import { useAuth } from '../../src/context/AuthContext';
import { PlayerLink, TeamLink } from '../../src/components/ClickableText';
import { CricbuzzGraphs } from '../../src/components/CricbuzzGraphs';
import { useResponsiveLayout } from '../../src/utils/responsive';
import { DetailHeaderSkeleton } from '../../src/components/SkeletonLoader';

type MatchTab = 'Info' | 'Live' | 'Scorecard' | 'Squads' | 'Overs' | 'Graphs';

export default function MatchCenterScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const { bottomSafePadding } = useResponsiveLayout();

  const [data, setData] = useState<any>(null);
  const [tab, setTab] = useState<MatchTab>('Live');
  const [scorecardInnIdx, setScorecardInnIdx] = useState(0);
  const [oversInnIdx, setOversInnIdx] = useState(0);

  // Host / Scorer Edit Match modal
  const [editOpen, setEditOpen] = useState(false);
  const [editOvers, setEditOvers] = useState('20');
  const [editFormat, setEditFormat] = useState<'pro' | 'gully'>('pro');
  const [editMatchType, setEditMatchType] = useState<'limited' | 'test'>('limited');
  const [editDate, setEditDate] = useState('');
  const [editTime, setEditTime] = useState('');
  const [editVenue, setEditVenue] = useState('');
  const [tourTeams, setTourTeams] = useState<any[]>([]);
  const [editTeamAId, setEditTeamAId] = useState('');
  const [editTeamBId, setEditTeamBId] = useState('');

  const loadMatch = async () => {
    try {
      const res = await apiRequest(`/api/matches/${id}`);
      setData(res);
      setEditOvers(String(res.match.overs_per_innings));
      setEditFormat(res.match.format || 'pro');
      setEditMatchType(res.match.match_type || 'limited');
      setEditDate(res.match.match_date);
      setEditTime(res.match.match_time);
      setEditVenue(res.match.venue);
      setEditTeamAId(res.teamA?.id || '');
      setEditTeamBId(res.teamB?.id || '');
      if (res.match.tournament_id) {
        apiRequest(`/api/tournaments/${res.match.tournament_id}`)
          .then((tr: any) => setTourTeams(tr.teams || []))
          .catch(() => {});
      }
    } catch {
      // ignore
    }
  };

  useFocusEffect(
    useCallback(() => {
      loadMatch();
    }, [id])
  );

  // Real-time WebSocket subscription for live updates
  useEffect(() => {
    let ws: WebSocket | null = null;
    try {
      ws = new WebSocket(WS_BASE_URL);
      ws.onopen = () => {
        ws?.send(JSON.stringify({ type: 'subscribe', matchId: id }));
      };
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          if (msg.type === 'match_update' && msg.matchId === id && msg.data) {
            setData(msg.data);
          }
        } catch {
          // ignore
        }
      };
    } catch {
      // ignore ws errors on unsupported platforms
    }
    return () => {
      ws?.close();
    };
  }, [id]);

  if (!data) {
    return <DetailHeaderSkeleton />;
  }

  const m = data.match;
  const inn1 = data.innings?.[0] || null;
  const inn2 = data.innings?.[1] || null;
  const allDisplayInnings = [...(data.innings || []), ...(data.superOvers || [])];
  const isHost = user?.id === m.host_id;
  const isScorer = user?.id === m.host_id || user?.id === m.scorer_id;
  const crease = data.liveCrease;

  const formatInnLabel = (inn: any, idx: number) => {
    if (inn.inningsNumber >= 101) {
      const soNum = Math.ceil((inn.inningsNumber - 100) / 2);
      return `${inn.battingTeamShort} (SO${soNum})`;
    }
    const ord = ['1st Inn', '2nd Inn', '3rd Inn', '4th Inn'][idx] || `Inn ${idx + 1}`;
    return `${inn.battingTeamShort} (${ord})`;
  };

  const getTeamScoreText = (team: any) => {
    const teamInns = (data.innings || []).filter((i: any) => i.battingTeamId === team.id);
    if (teamInns.length === 0) return m.status === 'upcoming' ? 'Scheduled' : 'Yet to bat';
    return teamInns
      .map((i: any) => `${i.totalRuns}/${i.wickets} (${i.overs})`)
      .join(' & ');
  };

  const momObj = (data.mvp || []).find((x: any) => x.playerKey === m.mom_player_key) || data.mvp?.[0];

  const hasTbcTeam =
    !data.teamA?.id ||
    !data.teamB?.id ||
    Boolean(data.teamA?.isTbc) ||
    Boolean(data.teamB?.isTbc);

  const handleSaveHostEdits = async () => {
    if (editTeamAId && editTeamBId && editTeamAId === editTeamBId) {
      Alert.alert('Invalid Teams', 'Team A and Team B must be different.');
      return;
    }
    try {
      const bodyPayload: any = {
        oversPerInnings: Number(editOvers) || m.overs_per_innings,
        format: editFormat,
        matchType: editFormat === 'pro' ? editMatchType : 'limited',
        matchDate: editDate,
        matchTime: editTime,
        venue: editVenue,
      };
      if (isHost && m.tournament_id && tourTeams.length > 0) {
        bodyPayload.teamAId = editTeamAId;
        bodyPayload.teamBId = editTeamBId;
      }
      const updated = await apiRequest(`/api/matches/${id}`, {
        method: 'PATCH',
        body: bodyPayload,
      });
      setData(updated);
      setEditOpen(false);
    } catch (err: any) {
      Alert.alert('Edit Error', err.message);
    }
  };

  const toggleSquadRole = async (sq: any) => {
    if (!isScorer) return;
    const nextRole =
      sq.squad_role === 'playing_xi'
        ? 'sub'
        : sq.squad_role === 'sub'
        ? 'impact'
        : 'playing_xi';
    try {
      const updated = await apiRequest(`/api/matches/${id}/squad`, {
        method: 'POST',
        body: { teamId: sq.team_id, playerKey: sq.player_key, squadRole: nextRole },
      });
      setData(updated);
    } catch (err: any) {
      Alert.alert('Squad Error', err.message);
    }
  };

  const ballPillColors = (b: any) => {
    if (b.isWicket) return { bg: Colors.cbWicketRed, fg: '#FFFFFF' };
    if (b.isSix) return { bg: Colors.cbSixPurple, fg: '#FFFFFF' };
    if (b.isFour) return { bg: Colors.cbFourBlue, fg: '#FFFFFF' };
    if (b.extraType !== 'none') return { bg: '#DBEAFE', fg: '#1E3A8A' };
    return { bg: '#F3F4F6', fg: '#374151' };
  };

  const tabs: MatchTab[] = ['Info', 'Live', 'Scorecard', 'Squads', 'Overs', 'Graphs'];
  const activeScorecardInn = allDisplayInnings[scorecardInnIdx] || inn1;
  const activeOversInn = allDisplayInnings[oversInnIdx] || inn1;

  return (
    <View style={{ flex: 1, backgroundColor: Colors.cbBg }}>
      {/* Match Title Header */}
      <View style={styles.headerCard}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
          <Text style={[styles.headerTitle, { flex: 1 }]}>{m.title}</Text>
          <TouchableOpacity
            hitSlop={10}
            onPress={async () => {
              if (!user) {
                router.push('/(auth)/login');
                return;
              }
              const prevData = data;
              const nextLiked = !data.isLiked;
              setData({
                ...data,
                isLiked: nextLiked,
                likesCount: Math.max(0, Number(data.likesCount || 0) + (nextLiked ? 1 : -1)),
              });
              try {
                const r = await apiRequest(`/api/matches/${id}/like`, {
                  method: data.isLiked ? 'DELETE' : 'POST',
                });
                setData({ ...data, isLiked: r.isLiked, likesCount: r.likesCount });
              } catch {
                setData(prevData);
              }
            }}
          >
            <Ionicons
              name={data.isLiked ? 'heart' : 'heart-outline'}
              size={22}
              color={data.isLiked ? '#E11D48' : Colors.cbTextMuted}
            />
          </TouchableOpacity>
        </View>
        <Text style={styles.headerSub}>
          {m.seriesName ? `${m.seriesName} • ` : ''}
          {m.venue} • {m.match_date} {m.match_time}
        </Text>
        <View style={styles.headerActions}>
          {isScorer && m.status !== 'completed' && !hasTbcTeam && (
            <TouchableOpacity style={styles.scoreActionBtn} onPress={() => router.push(`/scorer/${id}`)}>
              <Text style={styles.scoreActionText}>Score Match</Text>
            </TouchableOpacity>
          )}
          {hasTbcTeam && (
            <View style={[styles.hostEditBtn, { backgroundColor: '#FEF3C7' }]}>
              <Text style={[styles.hostEditText, { color: '#92400E' }]}>
                Teams TBC — Assign teams before scoring
              </Text>
            </View>
          )}
          {isScorer && (
            <TouchableOpacity style={styles.hostEditBtn} onPress={() => setEditOpen(true)}>
              <Text style={styles.hostEditText}>Edit Match</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Cricbuzz Green-Underlined Tab Strip */}
      <View style={styles.tabBar}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 8 }}>
          {tabs.map((t) => {
            const active = tab === t;
            return (
              <TouchableOpacity
                key={t}
                style={[styles.tabItem, active && styles.tabItemActive]}
                onPress={() => setTab(t)}
              >
                <Text style={[styles.tabText, active && styles.tabTextActive]}>{t}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomSafePadding }]}
      >
        {/* 1. INFO TAB */}
        {tab === 'Info' && (
          <View style={styles.card}>
            <Text style={styles.sectionBanner}>INFO</Text>
            <InfoRow label="Match" value={m.title} />
            {m.seriesName ? (
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Series</Text>
                <TouchableOpacity style={{ flex: 2 }} onPress={() => router.push(`/tournament/${m.tournament_id}`)}>
                  <Text style={[styles.infoVal, { color: Colors.cbLinkBlue, fontWeight: '700' }]}>
                    {m.seriesName} ›
                  </Text>
                </TouchableOpacity>
              </View>
            ) : null}
            <InfoRow
              label="Format"
              value={`${m.format.toUpperCase()} • ${m.match_type === 'test' ? 'Test (2 Inn/Side)' : `${m.overs_per_innings} Overs`}${m.compulsoryChase ? ' • Compulsory Chase' : ''}`}
            />
            <InfoRow label="Date" value={m.match_date} />
            <InfoRow label="Time" value={m.match_time} />
            <InfoRow
              label="Toss"
              value={
                m.toss_winner_id
                  ? `${m.toss_winner_id === data.teamA.id ? data.teamA.name : data.teamB.name} won the toss and opted to ${m.toss_decision}`
                  : 'Toss pending'
              }
            />
            <InfoRow label="Venue" value={m.venue} />
            {m.umpires ? <InfoRow label="Umpires" value={m.umpires} /> : null}
            {m.third_umpire ? <InfoRow label="3rd Umpire" value={m.third_umpire} /> : null}
            {m.referee ? <InfoRow label="Referee" value={m.referee} /> : null}
            {m.streaming_url ? <InfoRow label="Streaming" value={m.streaming_url} /> : null}
            <InfoRow label="Host / Scorer" value={`${m.hostName} / ${m.scorerName}`} />

            <Text style={[styles.sectionBanner, { marginTop: 12 }]}>SQUADS SUMMARY</Text>
            {[data.teamA, data.teamB].map((tm: any) => {
              const players = (data.squads || []).filter((s: any) => s.team_id === tm.id);
              return (
                <View key={tm.id} style={styles.infoSquadBlock}>
                  <TeamLink teamId={tm.id} label={`${tm.name} Squad`} style={{ fontSize: 13.5, marginBottom: 4 }} />
                  <View style={styles.inlineWrap}>
                    {players.map((p: any, idx: number) => (
                      <React.Fragment key={p.id}>
                        <PlayerLink
                          playerKey={p.player_key}
                          label={`${p.formattedName}${p.is_captain ? ' (c)' : ''}${p.is_wk ? ' (wk)' : ''}`}
                          style={{ fontSize: 12.5 }}
                        />
                        {idx < players.length - 1 ? <Text style={{ color: Colors.cbTextMuted }}>, </Text> : null}
                      </React.Fragment>
                    ))}
                  </View>
                </View>
              );
            })}
          </View>
        )}

        {/* 2. LIVE / COMMENTARY TAB */}
        {tab === 'Live' && (
          <>
            {/* Top Cricbuzz Score Banner */}
            <View style={styles.liveBanner}>
              {m.status === 'completed' && m.result_text ? (
                <Text style={styles.liveResultText}>{m.result_text}</Text>
              ) : null}
              <View style={styles.liveScoreRow}>
                <TeamLink teamId={data.teamA.id} label={data.teamA.name} style={styles.liveTeamName} />
                <Text style={styles.liveScoreNum}>{getTeamScoreText(data.teamA)}</Text>
              </View>
              <View style={styles.liveScoreRow}>
                <TeamLink teamId={data.teamB.id} label={data.teamB.name} style={styles.liveTeamName} />
                <Text style={styles.liveScoreNum}>{getTeamScoreText(data.teamB)}</Text>
              </View>
              {m.status === 'live' && data.target ? (
                <Text style={styles.targetText}>
                  Target: {data.target} • Need{' '}
                  {Math.max(
                    0,
                    data.target -
                      ((allDisplayInnings.find((x: any) => x.inningsNumber === m.current_innings)?.totalRuns) || 0)
                  )}{' '}
                  runs
                </Text>
              ) : null}
              {(data.superOvers || []).length > 0 && (
                <Text style={{ color: '#FDE68A', fontSize: 12, fontWeight: '800', marginTop: 6 }}>
                  Super Over:{' '}
                  {(data.superOvers || [])
                    .map((so: any) => `${so.battingTeamShort} ${so.totalRuns}/${so.wickets} (${so.overs})`)
                    .join(' vs ')}
                </Text>
              )}
            </View>

            {/* Player of the Match & Man of Tournament (if completed) */}
            {m.status === 'completed' && momObj && (
              <View style={styles.momCard}>
                <Text style={styles.momHeading}>PLAYER OF THE MATCH</Text>
                <View style={styles.momRow}>
                  <View style={styles.momAvatar}>
                    <Text style={styles.momAvatarText}>{momObj.name.slice(0, 2).toUpperCase()}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <PlayerLink playerKey={momObj.playerKey} label={momObj.name} style={{ fontSize: 15 }} />
                    <Text style={styles.momStats}>
                      {momObj.runs > 0 ? `${momObj.runs}(${momObj.ballsFaced}) ` : ''}
                      {momObj.wickets > 0 ? `${momObj.wickets}/${momObj.runsConceded} ` : ''}
                      • MVP Rating: {momObj.mvpRating10}/10
                    </Text>
                  </View>
                </View>
                {m.is_final && m.tournament_id ? (
                  <TouchableOpacity
                    style={{ marginTop: 8 }}
                    onPress={() => router.push(`/tournament/${m.tournament_id}`)}
                  >
                    <Text style={{ color: Colors.cbGreenDark, fontWeight: '800', fontSize: 12.5 }}>
                      View Man of the Tournament Standings
                    </Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            )}

            {/* Live Crease Card (Batters & Bowlers with *) */}
            {m.status === 'live' && crease && (
              <View style={styles.card}>
                <View style={styles.tableHeader}>
                  <Text style={[styles.th, { flex: 2.2 }]}>Batter</Text>
                  <Text style={styles.th}>R</Text>
                  <Text style={styles.th}>B</Text>
                  <Text style={styles.th}>4s</Text>
                  <Text style={styles.th}>6s</Text>
                  <Text style={styles.th}>SR</Text>
                </View>
                {[
                  { b: crease.striker, star: true },
                  { b: crease.nonStriker, star: false },
                ]
                  .filter((x) => x.b)
                  .map(({ b, star }) => (
                    <View key={b.playerKey} style={styles.tableRow}>
                      <View style={{ flex: 2.2 }}>
                        <PlayerLink playerKey={b.playerKey} label={`${b.name}${star ? ' *' : ''}`} />
                      </View>
                      <Text style={[styles.td, { fontWeight: '800' }]}>{b.runs}</Text>
                      <Text style={styles.td}>{b.balls}</Text>
                      <Text style={styles.td}>{b.fours ?? 0}</Text>
                      <Text style={styles.td}>{b.sixes ?? 0}</Text>
                      <Text style={styles.td}>{b.strikeRate ?? 0}</Text>
                    </View>
                  ))}
                {crease.awaitingNextBatter && (
                  <Text style={{ color: Colors.cbWicketRed, fontSize: 12, fontWeight: '700', marginTop: 6 }}>
                    Wicket fell — awaiting next batter confirmation...
                  </Text>
                )}

                <View style={[styles.tableHeader, { marginTop: 10 }]}>
                  <Text style={[styles.th, { flex: 2.2 }]}>Bowler</Text>
                  <Text style={styles.th}>O</Text>
                  <Text style={styles.th}>M</Text>
                  <Text style={styles.th}>R</Text>
                  <Text style={styles.th}>W</Text>
                  <Text style={styles.th}>ECO</Text>
                </View>
                {[
                  { bw: crease.bowler, star: true },
                  { bw: crease.lastBowler, star: false },
                ]
                  .filter((x) => x.bw)
                  .map(({ bw, star }) => (
                    <View key={bw.playerKey} style={styles.tableRow}>
                      <View style={{ flex: 2.2 }}>
                        <PlayerLink playerKey={bw.playerKey} label={`${bw.name}${star ? ' *' : ''}`} />
                      </View>
                      <Text style={styles.td}>{bw.overs}</Text>
                      <Text style={styles.td}>{bw.maidens ?? 0}</Text>
                      <Text style={styles.td}>{bw.runs}</Text>
                      <Text style={[styles.td, { fontWeight: '800' }]}>{bw.wickets}</Text>
                      <Text style={styles.td}>{bw.economy ?? 0}</Text>
                    </View>
                  ))}
              </View>
            )}

            {/* Ball-by-Ball Commentary */}
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Ball-by-Ball Commentary</Text>
              {[...(inn2?.balls || []), ...(inn1?.balls || [])]
                .sort((a: any, b: any) =>
                  a.innings_number !== b.innings_number
                    ? b.innings_number - a.innings_number
                    : b.seq - a.seq
                )
                .map((b: any) => {
                  const pStyle = ballPillColors(b);
                  const badgeTxt = b.is_wicket
                    ? 'W'
                    : b.is_six
                    ? '6'
                    : b.is_four
                    ? '4'
                    : b.extra_type !== 'none'
                    ? b.extra_type.slice(0, 2).toUpperCase()
                    : String(b.total_runs);
                  return (
                    <View key={b.id} style={styles.commRow}>
                      <View style={styles.commLeft}>
                        <Text style={styles.commOver}>{b.overLabel}</Text>
                        <View style={[styles.commBadge, { backgroundColor: pStyle.bg }]}>
                          <Text style={[styles.commBadgeText, { color: pStyle.fg }]}>{badgeTxt}</Text>
                        </View>
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.commText}>{b.commentary}</Text>
                        <View style={styles.commLinks}>
                          <PlayerLink playerKey={b.bowler_key} label={b.bowlerName} style={{ fontSize: 11 }} />
                          <Text style={{ fontSize: 11, color: Colors.cbTextMuted }}> → </Text>
                          <PlayerLink playerKey={b.striker_key} label={b.strikerName} style={{ fontSize: 11 }} />
                        </View>
                      </View>
                    </View>
                  );
                })}
              {!inn1?.balls?.length && (
                <Text style={{ color: Colors.cbTextMuted }}>Match commentary will appear once play starts.</Text>
              )}
            </View>
          </>
        )}

        {/* 3. SCORECARD TAB */}
        {tab === 'Scorecard' && (
          <>
            {allDisplayInnings.length > 0 && (
              <View style={styles.pillSwitchRow}>
                {allDisplayInnings.map((inn: any, idx: number) => (
                  <TouchableOpacity
                    key={inn.inningsNumber}
                    style={[styles.innPill, scorecardInnIdx === idx && styles.innPillActive]}
                    onPress={() => setScorecardInnIdx(idx)}
                  >
                    <Text style={[styles.innPillText, scorecardInnIdx === idx && styles.innPillTextActive]}>
                      {formatInnLabel(inn, idx)}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}

            {activeScorecardInn ? (
              <View style={styles.card}>
                <View style={styles.scGreenHeader}>
                  <Text style={styles.scGreenTitle}>{activeScorecardInn.battingTeamName}</Text>
                  <Text style={styles.scGreenTitle}>
                    {activeScorecardInn.totalRuns}-{activeScorecardInn.wickets} ({activeScorecardInn.overs} Ov)
                  </Text>
                </View>

                {/* Batters Table */}
                <View style={styles.tableHeader}>
                  <Text style={[styles.th, { flex: 2.5 }]}>Batter</Text>
                  <Text style={styles.th}>R</Text>
                  <Text style={styles.th}>B</Text>
                  <Text style={styles.th}>4s</Text>
                  <Text style={styles.th}>6s</Text>
                  <Text style={styles.th}>SR</Text>
                </View>
                {activeScorecardInn.batters.map((b: any) => (
                  <View key={b.playerKey} style={styles.scBatterRow}>
                    <View style={{ flex: 2.5 }}>
                      <PlayerLink
                        playerKey={b.playerKey}
                        label={`${b.name}${b.isCaptain ? ' (c)' : ''}${b.isWk ? ' (wk)' : ''}`}
                      />
                      <Text style={styles.dismissalText}>{b.dismissalText}</Text>
                    </View>
                    <Text style={[styles.td, { fontWeight: '800' }]}>{b.runs}</Text>
                    <Text style={styles.td}>{b.balls}</Text>
                    <Text style={styles.td}>{b.fours}</Text>
                    <Text style={styles.td}>{b.sixes}</Text>
                    <Text style={styles.td}>{b.strikeRate}</Text>
                  </View>
                ))}

                {/* Extras & Total */}
                <View style={styles.extrasRow}>
                  <Text style={styles.extrasLabel}>Extras</Text>
                  <Text style={styles.extrasVal}>
                    {activeScorecardInn.extras.total} (b {activeScorecardInn.extras.byes}, lb{' '}
                    {activeScorecardInn.extras.legByes}, w {activeScorecardInn.extras.wides}, nb{' '}
                    {activeScorecardInn.extras.noBalls}, p 0)
                  </Text>
                </View>
                <View style={styles.extrasRow}>
                  <Text style={[styles.extrasLabel, { fontWeight: '800' }]}>Total</Text>
                  <Text style={[styles.extrasVal, { fontWeight: '800' }]}>
                    {activeScorecardInn.totalRuns}-{activeScorecardInn.wickets} ({activeScorecardInn.overs} Overs, RR: {activeScorecardInn.runRate})
                  </Text>
                </View>

                {activeScorecardInn.didNotBat?.length > 0 && (
                  <View style={styles.dnbWrap}>
                    <Text style={styles.extrasLabel}>Did not Bat: </Text>
                    <View style={[styles.inlineWrap, { flex: 1 }]}>
                      {activeScorecardInn.didNotBat.map((p: any, idx: number) => (
                        <React.Fragment key={p.playerKey}>
                          <PlayerLink playerKey={p.playerKey} label={p.name} style={{ fontSize: 12 }} />
                          {idx < activeScorecardInn.didNotBat.length - 1 ? <Text>, </Text> : null}
                        </React.Fragment>
                      ))}
                    </View>
                  </View>
                )}

                {/* Bowlers Table */}
                <View style={[styles.tableHeader, { marginTop: 14 }]}>
                  <Text style={[styles.th, { flex: 2.4 }]}>Bowler</Text>
                  <Text style={styles.th}>O</Text>
                  <Text style={styles.th}>M</Text>
                  <Text style={styles.th}>R</Text>
                  <Text style={styles.th}>W</Text>
                  <Text style={styles.th}>NB</Text>
                  <Text style={styles.th}>WD</Text>
                  <Text style={styles.th}>ECO</Text>
                </View>
                {activeScorecardInn.bowlers.map((bw: any) => (
                  <View key={bw.playerKey} style={styles.tableRow}>
                    <View style={{ flex: 2.4 }}>
                      <PlayerLink playerKey={bw.playerKey} label={bw.name} />
                    </View>
                    <Text style={styles.td}>{bw.overs}</Text>
                    <Text style={styles.td}>{bw.maidens}</Text>
                    <Text style={styles.td}>{bw.runs}</Text>
                    <Text style={[styles.td, { fontWeight: '800' }]}>{bw.wickets}</Text>
                    <Text style={styles.td}>{bw.noBalls}</Text>
                    <Text style={styles.td}>{bw.wides}</Text>
                    <Text style={styles.td}>{bw.economy}</Text>
                  </View>
                ))}

                {/* Fall of Wickets */}
                {activeScorecardInn.fallOfWickets?.length > 0 && (
                  <>
                    <View style={[styles.tableHeader, { marginTop: 14 }]}>
                      <Text style={[styles.th, { flex: 2 }]}>Fall of Wickets</Text>
                      <Text style={styles.th}>Score</Text>
                      <Text style={styles.th}>Over</Text>
                    </View>
                    {activeScorecardInn.fallOfWickets.map((fow: any) => (
                      <View key={fow.wicketNumber} style={styles.tableRow}>
                        <View style={{ flex: 2 }}>
                          <PlayerLink playerKey={fow.playerKey} label={fow.playerName} />
                        </View>
                        <Text style={styles.td}>
                          {fow.score}-{fow.wicketNumber}
                        </Text>
                        <Text style={styles.td}>{fow.over}</Text>
                      </View>
                    ))}
                  </>
                )}

                {/* Partnerships */}
                {activeScorecardInn.partnerships?.length > 0 && (
                  <>
                    <View style={[styles.tableHeader, { marginTop: 14 }]}>
                      <Text style={[styles.th, { flex: 1 }]}>Partnerships</Text>
                    </View>
                    {activeScorecardInn.partnerships.map((pt: any, i: number) => (
                      <View key={i} style={styles.tableRow}>
                        <View style={{ flex: 1.5, flexDirection: 'row', gap: 4 }}>
                          <PlayerLink playerKey={pt.batter1Key} label={pt.batter1Name} style={{ fontSize: 12 }} />
                          <Text style={{ fontSize: 12, color: Colors.cbTextMuted }}>
                            {pt.batter1Runs}({pt.batter1Balls})
                          </Text>
                        </View>
                        <Text style={{ fontWeight: '800', fontSize: 12, color: Colors.cbText }}>
                          {pt.totalRuns}({pt.totalBalls})
                        </Text>
                        <View style={{ flex: 1.5, flexDirection: 'row', justifyContent: 'flex-end', gap: 4 }}>
                          <Text style={{ fontSize: 12, color: Colors.cbTextMuted }}>
                            {pt.batter2Runs}({pt.batter2Balls})
                          </Text>
                          <PlayerLink playerKey={pt.batter2Key} label={pt.batter2Name} style={{ fontSize: 12 }} />
                        </View>
                      </View>
                    ))}
                  </>
                )}
              </View>
            ) : (
              <View style={styles.card}>
                <Text style={{ color: Colors.cbTextMuted }}>Scorecard will appear once match starts.</Text>
              </View>
            )}

            {/* MVP Leaderboard (Scaled to 10) */}
            {data.mvp?.length > 0 && (
              <View style={styles.card}>
                <Text style={styles.sectionTitle}>Match MVP Leaderboard (Scaled / 10)</Text>
                <View style={styles.tableHeader}>
                  <Text style={[styles.th, { flex: 2 }]}>Player</Text>
                  <Text style={styles.th}>Bat</Text>
                  <Text style={styles.th}>Bowl</Text>
                  <Text style={styles.th}>Fld</Text>
                  <Text style={styles.th}>MVP/10</Text>
                </View>
                {data.mvp.slice(0, 8).map((mp: any) => (
                  <View key={mp.playerKey} style={styles.tableRow}>
                    <View style={{ flex: 2 }}>
                      <PlayerLink playerKey={mp.playerKey} label={`${mp.name} (${mp.teamShort})`} />
                    </View>
                    <Text style={styles.td}>{mp.battingPoints + mp.strikeRatePoints}</Text>
                    <Text style={styles.td}>{mp.bowlingPoints + mp.economyPoints}</Text>
                    <Text style={styles.td}>{mp.fieldingPoints}</Text>
                    <Text style={[styles.td, { fontWeight: '800', color: Colors.cbGreenDark }]}>
                      {mp.mvpRating10}
                    </Text>
                  </View>
                ))}
              </View>
            )}
          </>
        )}

        {/* 4. SQUADS TAB */}
        {tab === 'Squads' && (
          <View style={styles.card}>
            <View style={styles.squadHeaderBar}>
              <TeamLink teamId={data.teamA.id} label={data.teamA.short_name} style={{ fontSize: 15 }} />
              <Text style={{ fontWeight: '800', color: Colors.cbTextMuted }}>Playing XI & Subs</Text>
              <TeamLink teamId={data.teamB.id} label={data.teamB.short_name} style={{ fontSize: 15 }} />
            </View>

            {(['playing_xi', 'sub', 'impact'] as const).map((group) => {
              const listA = (data.squads || []).filter(
                (s: any) => s.team_id === data.teamA.id && s.squad_role === group
              );
              const listB = (data.squads || []).filter(
                (s: any) => s.team_id === data.teamB.id && s.squad_role === group
              );
              if (listA.length === 0 && listB.length === 0) return null;
              const maxLen = Math.max(listA.length, listB.length);
              return (
                <View key={group} style={{ marginTop: 10 }}>
                  <Text style={styles.squadGroupTitle}>
                    {group === 'playing_xi' ? 'Playing XI' : group === 'sub' ? 'Bench / Subs' : 'Impact Players'}
                  </Text>
                  {Array.from({ length: maxLen }).map((_, i) => {
                    const pA = listA[i];
                    const pB = listB[i];
                    return (
                      <View key={i} style={styles.squadSplitRow}>
                        <View style={styles.squadCellLeft}>
                          {pA ? (
                            <>
                              <PlayerLink
                                playerKey={pA.player_key}
                                label={`${pA.formattedName}${pA.is_captain ? ' (c)' : ''}${pA.is_wk ? ' (wk)' : ''}${pA.entered_as_impact ? ' ▲' : ''}`}
                              />
                              <TouchableOpacity disabled={!isScorer} onPress={() => toggleSquadRole(pA)}>
                                <Text style={styles.squadRoleText}>{pA.playing_role} • {pA.squad_role}</Text>
                              </TouchableOpacity>
                            </>
                          ) : null}
                        </View>
                        <View style={styles.squadCellRight}>
                          {pB ? (
                            <>
                              <PlayerLink
                                playerKey={pB.player_key}
                                label={`${pB.formattedName}${pB.is_captain ? ' (c)' : ''}${pB.is_wk ? ' (wk)' : ''}${pB.entered_as_impact ? ' ▲' : ''}`}
                                style={{ textAlign: 'right' }}
                              />
                              <TouchableOpacity disabled={!isScorer} onPress={() => toggleSquadRole(pB)}>
                                <Text style={[styles.squadRoleText, { textAlign: 'right' }]}>
                                  {pB.playing_role} • {pB.squad_role}
                                </Text>
                              </TouchableOpacity>
                            </>
                          ) : null}
                        </View>
                      </View>
                    );
                  })}
                </View>
              );
            })}
          </View>
        )}

        {/* 5. OVERS TAB */}
        {tab === 'Overs' && (
          <>
            {allDisplayInnings.length > 0 && (
              <View style={styles.pillSwitchRow}>
                {allDisplayInnings.map((inn: any, idx: number) => (
                  <TouchableOpacity
                    key={inn.inningsNumber}
                    style={[styles.innPill, oversInnIdx === idx && styles.innPillActive]}
                    onPress={() => setOversInnIdx(idx)}
                  >
                    <Text style={[styles.innPillText, oversInnIdx === idx && styles.innPillTextActive]}>
                      {formatInnLabel(inn, idx)}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}

            <View style={styles.card}>
              {(activeOversInn?.oversSummary || []).map((ov: any) => (
                <View key={ov.overNumber} style={styles.overRow}>
                  <View style={styles.overLeftCol}>
                    <Text style={styles.overTitle}>Ov {ov.displayOver}</Text>
                    <Text style={styles.overCumScore}>
                      {ov.cumulativeScore}-{ov.cumulativeWickets}
                    </Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.overMeta}>
                      {ov.bowlerName} to {ov.battersText}
                    </Text>
                    <View style={styles.overPillsWrap}>
                      {ov.balls.map((b: any) => {
                        const pStyle = ballPillColors(b);
                        return (
                          <View key={b.id} style={[styles.overBallSquare, { backgroundColor: pStyle.bg }]}>
                            <Text style={[styles.overBallText, { color: pStyle.fg }]}>{b.label}</Text>
                          </View>
                        );
                      })}
                    </View>
                  </View>
                  <View style={styles.overRunsCol}>
                    <Text style={styles.overRunsVal}>{ov.runsInOver}</Text>
                    <Text style={{ fontSize: 10, color: Colors.cbTextMuted }}>Runs</Text>
                  </View>
                </View>
              ))}
              {!activeOversInn?.oversSummary?.length && (
                <Text style={{ color: Colors.cbTextMuted }}>No overs bowled yet.</Text>
              )}
            </View>
          </>
        )}

        {/* 6. GRAPHS TAB */}
        {tab === 'Graphs' && <CricbuzzGraphs matchData={data} />}
      </ScrollView>

      {/* Host / Scorer Edit Match Modal */}
      <Modal visible={editOpen} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}>
            <View style={styles.modalCard}>
              <Text style={styles.modalTitle}>Edit Match Settings</Text>

              {isHost && m.tournament_id && tourTeams.length > 0 && (
                <>
                  <Text style={styles.modalLabel}>Team A</Text>
                  <View style={styles.chipWrap}>
                    <TouchableOpacity
                      style={[styles.pickChip, editTeamAId === '' && styles.pickChipActive]}
                      onPress={() => setEditTeamAId('')}
                    >
                      <Text style={[styles.pickChipText, editTeamAId === '' && styles.pickChipTextActive]}>TBC</Text>
                    </TouchableOpacity>
                    {tourTeams.map((tm: any) => (
                      <TouchableOpacity
                        key={tm.id}
                        style={[styles.pickChip, editTeamAId === tm.id && styles.pickChipActive]}
                        onPress={() => setEditTeamAId(tm.id)}
                      >
                        <Text style={[styles.pickChipText, editTeamAId === tm.id && styles.pickChipTextActive]}>
                          {tm.short_name || tm.name}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                  <Text style={styles.modalLabel}>Team B</Text>
                  <View style={styles.chipWrap}>
                    <TouchableOpacity
                      style={[styles.pickChip, editTeamBId === '' && styles.pickChipActive]}
                      onPress={() => setEditTeamBId('')}
                    >
                      <Text style={[styles.pickChipText, editTeamBId === '' && styles.pickChipTextActive]}>TBC</Text>
                    </TouchableOpacity>
                    {tourTeams.map((tm: any) => (
                      <TouchableOpacity
                        key={tm.id}
                        style={[styles.pickChip, editTeamBId === tm.id && styles.pickChipActive]}
                        onPress={() => setEditTeamBId(tm.id)}
                      >
                        <Text style={[styles.pickChipText, editTeamBId === tm.id && styles.pickChipTextActive]}>
                          {tm.short_name || tm.name}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </>
              )}

              <Text style={styles.modalLabel}>Format & Structure</Text>
              <View style={styles.chipWrap}>
                {(['pro', 'gully'] as const).map((f) => (
                  <TouchableOpacity
                    key={f}
                    style={[styles.pickChip, editFormat === f && styles.pickChipActive]}
                    onPress={() => {
                      setEditFormat(f);
                      if (f === 'gully') setEditMatchType('limited');
                    }}
                  >
                    <Text style={[styles.pickChipText, editFormat === f && styles.pickChipTextActive]}>
                      {f === 'pro' ? 'Professional' : 'Gully'}
                    </Text>
                  </TouchableOpacity>
                ))}
                {editFormat === 'pro' && (
                  <>
                    <TouchableOpacity
                      style={[styles.pickChip, editMatchType === 'limited' && styles.pickChipActive]}
                      onPress={() => setEditMatchType('limited')}
                    >
                      <Text style={[styles.pickChipText, editMatchType === 'limited' && styles.pickChipTextActive]}>
                        Limited
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.pickChip, editMatchType === 'test' && styles.pickChipActive]}
                      onPress={() => setEditMatchType('test')}
                    >
                      <Text style={[styles.pickChipText, editMatchType === 'test' && styles.pickChipTextActive]}>
                        Test
                      </Text>
                    </TouchableOpacity>
                  </>
                )}
              </View>

              {editMatchType !== 'test' && (
                <>
                  <Text style={styles.modalLabel}>Overs per Innings</Text>
                  <TextInput style={styles.modalInput} keyboardType="numeric" value={editOvers} onChangeText={setEditOvers} />
                </>
              )}
              <Text style={styles.modalLabel}>Date</Text>
              <TextInput style={styles.modalInput} value={editDate} onChangeText={setEditDate} />
              <Text style={styles.modalLabel}>Time</Text>
              <TextInput style={styles.modalInput} value={editTime} onChangeText={setEditTime} />
              <Text style={styles.modalLabel}>Venue</Text>
              <TextInput style={styles.modalInput} value={editVenue} onChangeText={setEditVenue} />
              <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
                <TouchableOpacity style={styles.cancelBtn} onPress={() => setEditOpen(false)}>
                  <Text style={{ fontWeight: '700' }}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.saveBtn} onPress={handleSaveHostEdits}>
                  <Text style={{ color: '#FFFFFF', fontWeight: '700' }}>Save Changes</Text>
                </TouchableOpacity>
              </View>
            </View>
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoVal}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  loaderWrap: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: Colors.cbBg },
  headerCard: { backgroundColor: '#FFFFFF', padding: 14, borderBottomWidth: 1, borderBottomColor: Colors.cbBorder },
  headerTitle: { fontSize: 16.5, fontWeight: '800', color: Colors.cbText },
  headerSub: { fontSize: 12, color: Colors.cbTextMuted, marginTop: 3 },
  headerActions: { flexDirection: 'row', gap: 8, marginTop: 10 },
  scoreActionBtn: { backgroundColor: Colors.cbHero, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10 },
  scoreActionText: { color: '#FFFFFF', fontWeight: '800', fontSize: 12.5 },
  hostEditBtn: { backgroundColor: Colors.cbGreenLight, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10 },
  hostEditText: { color: Colors.cbGreenDark, fontWeight: '800', fontSize: 12.5 },
  tabBar: { backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: Colors.cbBorder },
  tabItem: { paddingHorizontal: 15, paddingVertical: 12, borderBottomWidth: 3, borderBottomColor: 'transparent' },
  tabItemActive: { borderBottomColor: Colors.cbHero },
  tabText: { fontSize: 13.5, fontWeight: '600', color: Colors.cbTextMuted },
  tabTextActive: { color: Colors.cbHero, fontWeight: '800' },
  scrollContent: { padding: 12, gap: 12, paddingBottom: 42, maxWidth: 820, width: '100%', alignSelf: 'center' },
  card: { backgroundColor: '#FFFFFF', borderRadius: 14, padding: 14, borderWidth: 1, borderColor: Colors.cbBorder, ...cardElevation },
  sectionBanner: { backgroundColor: Colors.cbSurface, paddingHorizontal: 10, paddingVertical: 7, fontSize: 11.5, fontWeight: '800', color: Colors.cbText, marginBottom: 6, borderRadius: 6 },
  infoRow: { flexDirection: 'row', paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  infoLabel: { flex: 1, fontSize: 12.5, fontWeight: '700', color: Colors.cbText },
  infoVal: { flex: 2, fontSize: 12.5, color: Colors.cbTextMuted },
  infoSquadBlock: { paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  inlineWrap: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
  liveBanner: { backgroundColor: '#0F294A', borderRadius: 14, padding: 16, ...cardElevation },
  liveResultText: { color: '#93C5FD', fontSize: 13, fontWeight: '700', marginBottom: 8 },
  liveScoreRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 5 },
  liveTeamName: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
  liveScoreNum: { color: '#FFFFFF', fontSize: 16, fontWeight: '900' },
  targetText: { color: '#FDE68A', fontSize: 12.5, fontWeight: '700', marginTop: 6 },
  momCard: { backgroundColor: '#FFFFFF', borderRadius: 14, padding: 14, borderWidth: 1, borderColor: Colors.cbBorder, ...cardElevation },
  momHeading: { fontSize: 11, fontWeight: '800', color: Colors.cbTextMuted, letterSpacing: 0.6, marginBottom: 8 },
  momRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  momAvatar: { width: 42, height: 42, borderRadius: 21, backgroundColor: Colors.cbGreen, justifyContent: 'center', alignItems: 'center' },
  momAvatarText: { color: '#FFFFFF', fontWeight: '800' },
  momStats: { fontSize: 12, color: Colors.cbTextMuted, marginTop: 2 },
  sectionTitle: { fontSize: 14, fontWeight: '800', color: Colors.cbText, marginBottom: 8 },
  tableHeader: { flexDirection: 'row', backgroundColor: '#ECEFF1', paddingVertical: 6, paddingHorizontal: 6, borderRadius: 4 },
  th: { flex: 0.7, fontSize: 11.5, fontWeight: '700', color: Colors.cbTextMuted, textAlign: 'right' },
  tableRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 7, paddingHorizontal: 6, borderBottomWidth: 1, borderBottomColor: '#F3F4F6' },
  td: { flex: 0.7, fontSize: 12, color: Colors.cbText, textAlign: 'right' },
  commRow: { flexDirection: 'row', gap: 10, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: '#F3F4F6' },
  commLeft: { width: 40, alignItems: 'center', gap: 4 },
  commOver: { fontSize: 12, fontWeight: '800', color: Colors.cbText },
  commBadge: { width: 24, height: 24, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
  commBadgeText: { fontSize: 11, fontWeight: '800' },
  commText: { fontSize: 13, color: Colors.cbText, lineHeight: 18 },
  commLinks: { flexDirection: 'row', alignItems: 'center', marginTop: 3 },
  pillSwitchRow: { flexDirection: 'row', gap: 8 },
  innPill: { backgroundColor: '#DCE8E4', paddingHorizontal: 14, paddingVertical: 7, borderRadius: 18 },
  innPillActive: { backgroundColor: Colors.cbGreen },
  innPillText: { color: Colors.cbText, fontSize: 12.5, fontWeight: '700' },
  innPillTextActive: { color: '#FFFFFF' },
  scGreenHeader: { backgroundColor: Colors.cbGreen, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 4, flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  scGreenTitle: { color: '#FFFFFF', fontWeight: '800', fontSize: 13.5 },
  scBatterRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 7, paddingHorizontal: 6, borderBottomWidth: 1, borderBottomColor: '#F3F4F6' },
  dismissalText: { fontSize: 11, color: Colors.cbTextMuted, marginTop: 2 },
  extrasRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 7, paddingHorizontal: 6, borderBottomWidth: 1, borderBottomColor: '#F3F4F6' },
  extrasLabel: { fontSize: 12.5, fontWeight: '700', color: Colors.cbText },
  extrasVal: { fontSize: 12.5, color: Colors.cbText },
  dnbWrap: { flexDirection: 'row', paddingVertical: 8, paddingHorizontal: 6, borderBottomWidth: 1, borderBottomColor: '#F3F4F6' },
  squadHeaderBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: Colors.cbBorder },
  squadGroupTitle: { backgroundColor: '#ECEFF1', textAlign: 'center', paddingVertical: 5, fontWeight: '800', fontSize: 12.5, color: Colors.cbText },
  squadSplitRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: '#F3F4F6', paddingVertical: 8 },
  squadCellLeft: { flex: 1, paddingRight: 8, borderRightWidth: 1, borderRightColor: '#F3F4F6' },
  squadCellRight: { flex: 1, paddingLeft: 8 },
  squadRoleText: { fontSize: 11, color: Colors.cbTextMuted, marginTop: 2 },
  overRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: '#F3F4F6' },
  overLeftCol: { width: 52 },
  overTitle: { fontSize: 12.5, fontWeight: '800', color: Colors.cbText },
  overCumScore: { fontSize: 11, color: Colors.cbTextMuted },
  overMeta: { fontSize: 12, color: Colors.cbTextMuted, marginBottom: 5 },
  overPillsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  overBallSquare: { minWidth: 26, height: 24, borderRadius: 4, paddingHorizontal: 5, justifyContent: 'center', alignItems: 'center' },
  overBallText: { fontSize: 11, fontWeight: '800' },
  overRunsCol: { width: 38, alignItems: 'center' },
  overRunsVal: { fontSize: 14, fontWeight: '800', color: Colors.cbText },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 18 },
  modalCard: { backgroundColor: '#FFFFFF', borderRadius: 12, padding: 16 },
  modalTitle: { fontSize: 16, fontWeight: '800', color: Colors.cbText, marginBottom: 8 },
  modalLabel: { fontSize: 12, fontWeight: '700', color: Colors.cbText, marginTop: 8, marginBottom: 4 },
  modalInput: { borderWidth: 1, borderColor: Colors.cbBorder, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8 },
  cancelBtn: { flex: 1, backgroundColor: '#E5E7EB', paddingVertical: 10, borderRadius: 8, alignItems: 'center' },
  saveBtn: { flex: 1, backgroundColor: Colors.cbGreen, paddingVertical: 10, borderRadius: 8, alignItems: 'center' },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 4 },
  pickChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Colors.cbBorder,
    backgroundColor: Colors.cbSurface,
  },
  pickChipActive: { backgroundColor: Colors.cbHero, borderColor: Colors.cbHero },
  pickChipText: { fontSize: 11.5, fontWeight: '700', color: Colors.cbTextMuted },
  pickChipTextActive: { color: '#FFFFFF' },
});
