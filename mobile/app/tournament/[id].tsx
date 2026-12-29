import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { cardElevation, Colors } from '../../src/theme/colors';
import { apiRequest } from '../../src/services/api';
import { useAuth } from '../../src/context/AuthContext';
import { PlayerLink, TeamLink } from '../../src/components/ClickableText';
import { DetailHeaderSkeleton } from '../../src/components/SkeletonLoader';

type TourTab = 'Matches' | 'Point Table' | 'Stats' | 'Squads';
type MatchStage = 'league' | 'group' | 'quarterfinal' | 'semifinal' | 'final';

const GROUP_OPTIONS = ['Group A', 'Group B', 'Group C', 'Group D'];

const STAGE_LABELS: Record<string, string> = {
  league: 'LEAGUE',
  group: 'GROUP',
  quarterfinal: 'QUARTERFINAL',
  semifinal: 'SEMIFINAL',
  final: 'FINAL',
};

const STAT_CATEGORIES = {
  Batting: [
    ['mostRuns', 'Most Runs', (r: any) => `${r.runs} (${r.innings} inn)`],
    ['highestScores', 'Highest Scores', (r: any) => r.highScoreLabel],
    ['bestBattingAverage', 'Best Batting Average', (r: any) => String(r.average)],
    ['bestBattingStrikeRate', 'Best Batting Strike Rate', (r: any) => String(r.strikeRate)],
    ['mostHundreds', 'Most Hundreds', (r: any) => String(r.hundreds)],
    ['mostFifties', 'Most Fifties', (r: any) => String(r.fifties)],
    ['mostFours', 'Most Fours', (r: any) => String(r.fours)],
    ['mostSixes', 'Most Sixes', (r: any) => String(r.sixes)],
    ['mostNineties', 'Most Nineties', (r: any) => String(r.nineties)],
  ] as const,
  Bowling: [
    ['mostWickets', 'Most Wickets', (r: any) => `${r.wickets} (${r.overs} ov)`],
    ['bestBowlingAverage', 'Best Bowling Average', (r: any) => String(r.average)],
    ['bestBowling', 'Best Bowling', (r: any) => r.bestBowling],
    ['mostFiveHauls', 'Most 5 Wickets Haul', (r: any) => String(r.fiveHauls)],
    ['bestEconomy', 'Best Economy', (r: any) => String(r.economy)],
    ['bestBowlingStrikeRate', 'Best Bowling Strike Rate', (r: any) => String(r.strikeRate)],
  ] as const,
};

export default function TournamentCenterScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();

  const [data, setData] = useState<any>(null);
  const [tab, setTab] = useState<TourTab>('Matches');
  const [statGroup, setStatGroup] = useState<'Batting' | 'Bowling'>('Batting');
  const [selectedStatKey, setSelectedStatKey] = useState<string>('mostRuns');

  const [editOpen, setEditOpen] = useState(false);
  const [ptsWin, setPtsWin] = useState('2');
  const [ptsLoss, setPtsLoss] = useState('0');
  const [ptsTie, setPtsTie] = useState('1');
  const [ptsDraw, setPtsDraw] = useState('1');
  const [ptsNr, setPtsNr] = useState('1');
  const [compulsoryChase, setCompulsoryChase] = useState(false);

  // Host Schedule Match / Knockout Modal
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [schedStage, setSchedStage] = useState<MatchStage>('league');
  const [schedGroup, setSchedGroup] = useState('Group A');
  const [schedTeamAId, setSchedTeamAId] = useState('');
  const [schedTeamBId, setSchedTeamBId] = useState('');
  const [schedTeamALabel, setSchedTeamALabel] = useState('TBC');
  const [schedTeamBLabel, setSchedTeamBLabel] = useState('TBC');
  const [schedTitle, setSchedTitle] = useState('');
  const [schedDate, setSchedDate] = useState(new Date().toISOString().slice(0, 10));
  const [schedTime, setSchedTime] = useState('04:00 PM');
  const [schedVenue, setSchedVenue] = useState('');

  // Host Edit Single Match / Assign TBC Teams Modal
  const [editMatchOpen, setEditMatchOpen] = useState(false);
  const [editingMatchId, setEditingMatchId] = useState('');
  const [editMatchTeamAId, setEditMatchTeamAId] = useState('');
  const [editMatchTeamBId, setEditMatchTeamBId] = useState('');
  const [editMatchTeamALabel, setEditMatchTeamALabel] = useState('TBC');
  const [editMatchTeamBLabel, setEditMatchTeamBLabel] = useState('TBC');
  const [editMatchStage, setEditMatchStage] = useState<MatchStage>('league');
  const [editMatchGroup, setEditMatchGroup] = useState('');
  const [editMatchOvers, setEditMatchOvers] = useState('10');
  const [editMatchFormat, setEditMatchFormat] = useState<'pro' | 'gully'>('pro');
  const [editMatchType, setEditMatchType] = useState<'limited' | 'test'>('limited');
  const [editMatchDate, setEditMatchDate] = useState('');
  const [editMatchTime, setEditMatchTime] = useState('');
  const [editMatchVenue, setEditMatchVenue] = useState('');
  const [editMatchTitle, setEditMatchTitle] = useState('');

  // Host Manage Groups Modal
  const [groupsOpen, setGroupsOpen] = useState(false);
  const [groupDraft, setGroupDraft] = useState<Record<string, string>>({});

  const load = async () => {
    try {
      const res = await apiRequest(`/api/tournaments/${id}`);
      setData(res);
      setPtsWin(String(res.tournament.points_win));
      setPtsLoss(String(res.tournament.points_loss ?? 0));
      setPtsTie(String(res.tournament.points_tie));
      setPtsDraw(String(res.tournament.points_draw ?? 1));
      setPtsNr(String(res.tournament.points_nr));
      setCompulsoryChase(Boolean(res.tournament.compulsory_chase));
      const gMap: Record<string, string> = {};
      (res.teams || []).forEach((tm: any, idx: number) => {
        gMap[tm.id] = tm.group_name || (idx % 2 === 0 ? 'Group A' : 'Group B');
      });
      setGroupDraft(gMap);
    } catch {
      // ignore
    }
  };

  useFocusEffect(
    useCallback(() => {
      load();
    }, [id])
  );

  if (!data) {
    return <DetailHeaderSkeleton />;
  }

  const t = data.tournament;
  const isHost = user?.id === t.host_id;

  const activeList =
    statGroup === 'Batting'
      ? data.stats?.batting?.[selectedStatKey] || []
      : data.stats?.bowling?.[selectedStatKey] || [];

  const activeCategoryMeta =
    statGroup === 'Batting'
      ? STAT_CATEGORIES.Batting.find((c) => c[0] === selectedStatKey) || STAT_CATEGORIES.Batting[0]
      : STAT_CATEGORIES.Bowling.find((c) => c[0] === selectedStatKey) || STAT_CATEGORIES.Bowling[0];

  const savePointsConfig = async () => {
    try {
      const updated = await apiRequest(`/api/tournaments/${id}`, {
        method: 'PATCH',
        body: {
          pointsWin: Number(ptsWin) || 0,
          pointsLoss: Number(ptsLoss) || 0,
          pointsTie: Number(ptsTie) || 0,
          pointsDraw: Number(ptsDraw) || 0,
          pointsNr: Number(ptsNr) || 0,
          compulsoryChase,
        },
      });
      setData(updated);
      setEditOpen(false);
    } catch (err: any) {
      Alert.alert('Error', err.message);
    }
  };

  const openScheduleModal = () => {
    const defaultStage: MatchStage = t.schedule_mode === 'group_wise' ? 'group' : 'league';
    setSchedStage(defaultStage);
    setSchedGroup('Group A');
    setSchedTeamAId('');
    setSchedTeamBId('');
    setSchedTeamALabel('TBC');
    setSchedTeamBLabel('TBC');
    setSchedTitle('');
    setSchedDate(new Date().toISOString().slice(0, 10));
    setSchedTime('04:00 PM');
    setSchedVenue(t.venue || '');
    setScheduleOpen(true);
  };

  const handleScheduleMatch = async () => {
    if (schedTeamAId && schedTeamBId && schedTeamAId === schedTeamBId) {
      Alert.alert('Invalid Matchup', 'Team A and Team B must be different.');
      return;
    }
    try {
      const updated = await apiRequest(`/api/tournaments/${id}/matches`, {
        method: 'POST',
        body: {
          stage: schedStage,
          groupName: schedStage === 'group' ? schedGroup : '',
          teamAId: schedTeamAId,
          teamBId: schedTeamBId,
          teamALabel: schedTeamAId ? '' : schedTeamALabel.trim() || 'TBC',
          teamBLabel: schedTeamBId ? '' : schedTeamBLabel.trim() || 'TBC',
          title: schedTitle.trim() || undefined,
          matchDate: schedDate.trim() || undefined,
          matchTime: schedTime.trim() || undefined,
          venue: schedVenue.trim() || undefined,
        },
      });
      setData(updated);
      setScheduleOpen(false);
    } catch (err: any) {
      Alert.alert('Schedule Failed', err.message || 'Could not schedule match');
    }
  };

  const openEditMatchModal = (m: any) => {
    setEditingMatchId(m.id);
    setEditMatchTeamAId(m.teamA?.id || '');
    setEditMatchTeamBId(m.teamB?.id || '');
    setEditMatchTeamALabel(m.teamA?.isTbc ? m.teamA.name : 'TBC');
    setEditMatchTeamBLabel(m.teamB?.isTbc ? m.teamB.name : 'TBC');
    setEditMatchStage((m.stage as MatchStage) || 'league');
    setEditMatchGroup(m.groupName || (t.schedule_mode === 'group_wise' ? 'Group A' : ''));
    setEditMatchOvers(String(m.oversPerInnings || t.overs_per_innings));
    setEditMatchFormat(m.format || t.format);
    setEditMatchType(m.matchType || t.match_type || 'limited');
    setEditMatchDate(m.matchDate || '');
    setEditMatchTime(m.matchTime || '');
    setEditMatchVenue(m.venue || '');
    setEditMatchTitle(m.title || '');
    setEditMatchOpen(true);
  };

  const handleSaveMatchEdit = async () => {
    if (editMatchTeamAId && editMatchTeamBId && editMatchTeamAId === editMatchTeamBId) {
      Alert.alert('Invalid Matchup', 'Team A and Team B must be different.');
      return;
    }
    try {
      await apiRequest(`/api/matches/${editingMatchId}`, {
        method: 'PATCH',
        body: {
          teamAId: editMatchTeamAId,
          teamBId: editMatchTeamBId,
          teamALabel: editMatchTeamAId ? '' : editMatchTeamALabel.trim() || 'TBC',
          teamBLabel: editMatchTeamBId ? '' : editMatchTeamBLabel.trim() || 'TBC',
          stage: editMatchStage,
          groupName: editMatchStage === 'group' ? editMatchGroup : '',
          oversPerInnings: Number(editMatchOvers) || undefined,
          format: editMatchFormat,
          matchType: editMatchFormat === 'pro' ? editMatchType : 'limited',
          matchDate: editMatchDate.trim(),
          matchTime: editMatchTime.trim(),
          venue: editMatchVenue.trim(),
          title: editMatchTitle.trim() || undefined,
        },
      });
      setEditMatchOpen(false);
      load();
    } catch (err: any) {
      Alert.alert('Update Failed', err.message || 'Could not update match');
    }
  };

  const handleDeleteMatch = (m: any) => {
    const performDelete = async () => {
      try {
        const updated = await apiRequest(`/api/tournaments/${id}/matches/${m.id}`, {
          method: 'DELETE',
        });
        setData(updated);
      } catch (err: any) {
        Alert.alert('Delete Failed', err.message || 'Could not delete match');
      }
    };

    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.confirm(`Remove "${m.title}" from schedule?`)) {
        performDelete();
      }
      return;
    }
    Alert.alert('Remove Match', `Remove "${m.title}" from the schedule?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: performDelete },
    ]);
  };

  const handleSaveGroups = async () => {
    try {
      const teamGroups = (data.teams || []).map((tm: any) => ({
        teamId: tm.id,
        groupName: groupDraft[tm.id] || 'Group A',
      }));
      const updated = await apiRequest(`/api/tournaments/${id}/teams`, {
        method: 'PATCH',
        body: { teamGroups },
      });
      setData(updated);
      setGroupsOpen(false);
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Could not update team groups');
    }
  };

  const stageChoices: MatchStage[] =
    t.schedule_mode === 'group_wise'
      ? ['group', 'quarterfinal', 'semifinal', 'final']
      : ['league', 'quarterfinal', 'semifinal', 'final'];

  return (
    <View style={{ flex: 1, backgroundColor: Colors.cbBg }}>
      <View style={styles.headerCard}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={[styles.title, { flex: 1 }]}>{t.name}</Text>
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
                const r = await apiRequest(`/api/tournaments/${id}/like`, {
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
        <Text style={styles.sub}>
          {t.type.toUpperCase()} • {t.format.toUpperCase()}
          {t.match_type === 'test' ? ' TEST' : ` (${t.overs_per_innings} Ov)`}
          {t.type !== 'series'
            ? t.schedule_mode === 'group_wise'
              ? ' • GROUP-WISE'
              : ' • ALL-PLAY-ALL'
            : ''}{' '}
          • {t.venue}
          {t.compulsory_chase ? ' • Compulsory Chase' : ''}
        </Text>
        {isHost && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
            <TouchableOpacity style={styles.hostBtn} onPress={() => setEditOpen(true)}>
              <Text style={styles.hostBtnText}>Edit Points System</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.hostBtn} onPress={openScheduleModal}>
              <Text style={styles.hostBtnText}>+ Schedule Match / Knockout</Text>
            </TouchableOpacity>
            {t.schedule_mode === 'group_wise' && (
              <TouchableOpacity style={styles.hostBtn} onPress={() => setGroupsOpen(true)}>
                <Text style={styles.hostBtnText}>Manage Groups</Text>
              </TouchableOpacity>
            )}
          </View>
        )}
      </View>

      {/* Tabs: Matches, Point Table, Stats, Squads */}
      <View style={styles.tabBar}>
        {(['Matches', 'Point Table', 'Stats', 'Squads'] as const).map((tb) => {
          const active = tab === tb;
          return (
            <TouchableOpacity
              key={tb}
              style={[styles.tabItem, active && styles.tabItemActive]}
              onPress={() => setTab(tb)}
            >
              <Text style={[styles.tabText, active && styles.tabTextActive]}>{tb}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.scrollContent}>
        {/* Awards Banner */}
        {data.manOfTheTournament && (
          <View style={styles.awardsCard}>
            <Text style={styles.awardsTitle}>Tournament MVP & Leaders (Scaled / 10)</Text>
            <View style={styles.awardsGrid}>
              <View style={styles.awardBox}>
                <Text style={styles.awardLabel}>Man of Tournament</Text>
                <PlayerLink
                  playerKey={data.manOfTheTournament.playerKey}
                  label={data.manOfTheTournament.name}
                />
                <Text style={styles.awardSub}>MVP: {data.manOfTheTournament.avgMvp10}/10</Text>
              </View>
              {data.bestBatter && (
                <View style={styles.awardBox}>
                  <Text style={styles.awardLabel}>Best Batter</Text>
                  <PlayerLink playerKey={data.bestBatter.playerKey} label={data.bestBatter.name} />
                  <Text style={styles.awardSub}>{data.bestBatter.runs} Runs</Text>
                </View>
              )}
              {data.bestBowler && (
                <View style={styles.awardBox}>
                  <Text style={styles.awardLabel}>Best Bowler</Text>
                  <PlayerLink playerKey={data.bestBowler.playerKey} label={data.bestBowler.name} />
                  <Text style={styles.awardSub}>{data.bestBowler.wickets} Wkts</Text>
                </View>
              )}
            </View>
          </View>
        )}

        {/* 1. MATCHES TAB */}
        {tab === 'Matches' && data.matches.length === 0 && (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>No Matches Scheduled Yet</Text>
            <Text style={styles.metaText}>
              {isHost
                ? 'Use "+ Schedule Match / Knockout" above to schedule league/group matches and Quarterfinals, Semifinals, or Final (TBC).'
                : 'The tournament host has not scheduled matches yet.'}
            </Text>
          </View>
        )}
        {tab === 'Matches' &&
          data.matches.map((m: any) => {
            const stageTxt =
              m.stage === 'group' && m.groupName
                ? m.groupName.toUpperCase()
                : STAGE_LABELS[m.stage || 'league'] || 'LEAGUE';
            const isKnockout = ['quarterfinal', 'semifinal', 'final'].includes(m.stage);
            return (
              <View key={m.id} style={styles.card}>
                <TouchableOpacity onPress={() => router.push(`/match/${m.id}`)} activeOpacity={0.85}>
                  <View style={styles.rowBetween}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                      <View style={[styles.stagePill, isKnockout && styles.stagePillKo]}>
                        <Text style={[styles.stagePillText, isKnockout && styles.stagePillTextKo]}>
                          {stageTxt}
                        </Text>
                      </View>
                      <Text style={styles.metaText}>
                        Match {m.matchNumber} • {m.matchDate} {m.matchTime}
                      </Text>
                    </View>
                    <Text
                      style={[
                        styles.statusTag,
                        m.status === 'live' && { color: Colors.cbWicketRed },
                        m.status === 'completed' && { color: Colors.cbGreenDark },
                      ]}
                    >
                      {m.status.toUpperCase()}
                    </Text>
                  </View>
                  <Text style={styles.matchTitle}>{m.title}</Text>
                  <View style={styles.rowBetween}>
                    <Text style={[styles.scoreLine, m.teamA?.isTbc && styles.tbcName]}>
                      {m.teamA.name}
                    </Text>
                    <Text style={styles.scoreBold}>
                      {m.teamA.score
                        ? `${m.teamA.score.totalRuns}/${m.teamA.score.wickets} (${m.teamA.score.overs})`
                        : '—'}
                    </Text>
                  </View>
                  <View style={[styles.rowBetween, { marginTop: 4 }]}>
                    <Text style={[styles.scoreLine, m.teamB?.isTbc && styles.tbcName]}>
                      {m.teamB.name}
                    </Text>
                    <Text style={styles.scoreBold}>
                      {m.teamB.score
                        ? `${m.teamB.score.totalRuns}/${m.teamB.score.wickets} (${m.teamB.score.overs})`
                        : '—'}
                    </Text>
                  </View>
                  <Text style={styles.resultLine}>
                    {m.resultText ||
                      `Venue: ${m.venue} • ${m.format?.toUpperCase()} ${
                        m.matchType === 'test' ? 'Test' : `${m.oversPerInnings} Ov`
                      }`}
                  </Text>
                </TouchableOpacity>
                {isHost && (
                  <View style={styles.matchAdminRow}>
                    <TouchableOpacity style={styles.smallEditBtn} onPress={() => openEditMatchModal(m)}>
                      <Ionicons name="create-outline" size={13} color={Colors.cbGreenDark} />
                      <Text style={styles.smallEditText}>
                        {m.teamA?.isTbc || m.teamB?.isTbc ? 'Assign Teams / Edit' : 'Edit Match'}
                      </Text>
                    </TouchableOpacity>
                    {m.status === 'upcoming' && (
                      <TouchableOpacity style={styles.smallDelBtn} onPress={() => handleDeleteMatch(m)}>
                        <Ionicons name="trash-outline" size={13} color={Colors.cbWicketRed} />
                        <Text style={styles.smallDelText}>Delete</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                )}
              </View>
            );
          })}

        {/* 2. POINT TABLE TAB */}
        {tab === 'Point Table' && (
          <View style={{ gap: 12 }}>
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>
                Points: W {t.points_win} | L {t.points_loss ?? 0} | T {t.points_tie} | D {t.points_draw ?? 1} | NR {t.points_nr}
              </Text>
              <Text style={styles.metaText}>
                {t.schedule_mode === 'group_wise'
                  ? 'Group-wise standings (League / Group stage matches only; Knockouts excluded)'
                  : 'League standings (Knockout matches excluded)'}
              </Text>
            </View>

            {(t.schedule_mode === 'group_wise' && data.groupedPointsTables?.length > 0
              ? data.groupedPointsTables
              : [{ groupName: 'Standings', rows: data.pointsTable || [] }]
            ).map((grp: any) => (
              <View key={grp.groupName} style={styles.card}>
                {t.schedule_mode === 'group_wise' && (
                  <Text style={[styles.sectionTitle, { color: Colors.cbGreenDark }]}>{grp.groupName}</Text>
                )}
                <View style={styles.tableHeader}>
                  <Text style={[styles.th, { flex: 2.0, textAlign: 'left' }]}>Team</Text>
                  <Text style={styles.th}>M</Text>
                  <Text style={styles.th}>W</Text>
                  <Text style={styles.th}>L</Text>
                  <Text style={styles.th}>T</Text>
                  <Text style={styles.th}>D</Text>
                  <Text style={styles.th}>Pts</Text>
                  <Text style={[styles.th, { flex: 1.15 }]}>NRR</Text>
                </View>
                {(grp.rows || []).map((r: any, idx: number) => (
                  <View key={r.teamId} style={styles.tableRow}>
                    <View style={{ flex: 2.0, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Text style={{ fontSize: 12, color: Colors.cbTextMuted, width: 16 }}>{idx + 1}</Text>
                      <TeamLink teamId={r.teamId} label={r.shortName} />
                    </View>
                    <Text style={styles.td}>{r.played}</Text>
                    <Text style={styles.td}>{r.won}</Text>
                    <Text style={styles.td}>{r.lost}</Text>
                    <Text style={styles.td}>{r.tied || 0}</Text>
                    <Text style={styles.td}>{r.drawn || 0}</Text>
                    <Text style={[styles.td, { fontWeight: '800', color: Colors.cbGreenDark }]}>{r.points}</Text>
                    <Text style={[styles.td, { flex: 1.15 }]}>
                      {r.nrr >= 0 ? `+${r.nrr.toFixed(3)}` : r.nrr.toFixed(3)}
                    </Text>
                  </View>
                ))}
              </View>
            ))}
          </View>
        )}

        {/* 3. STATS TAB (Exact Cricbuzz Batting & Bowling Menu!) */}
        {tab === 'Stats' && (
          <View style={{ gap: 10 }}>
            <View style={styles.card}>
              <View style={styles.statGroupToggle}>
                {(['Batting', 'Bowling'] as const).map((g) => (
                  <TouchableOpacity
                    key={g}
                    style={[styles.groupBtn, statGroup === g && styles.groupBtnActive]}
                    onPress={() => {
                      setStatGroup(g);
                      setSelectedStatKey(g === 'Batting' ? 'mostRuns' : 'mostWickets');
                    }}
                  >
                    <Text style={[styles.groupBtnText, statGroup === g && styles.groupBtnTextActive]}>
                      {g}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <View style={styles.catList}>
                {(statGroup === 'Batting' ? STAT_CATEGORIES.Batting : STAT_CATEGORIES.Bowling).map(
                  ([key, label]) => {
                    const active = selectedStatKey === key;
                    return (
                      <TouchableOpacity
                        key={key}
                        style={[styles.catItem, active && styles.catItemActive]}
                        onPress={() => setSelectedStatKey(key)}
                      >
                        <Text style={[styles.catText, active && styles.catTextActive]}>{label}</Text>
                        <Text style={[styles.catText, active && styles.catTextActive]}>›</Text>
                      </TouchableOpacity>
                    );
                  }
                )}
              </View>
            </View>

            <View style={styles.card}>
              <Text style={styles.sectionTitle}>{activeCategoryMeta[1]}</Text>
              <View style={styles.tableHeader}>
                <Text style={[styles.th, { flex: 2.2, textAlign: 'left' }]}>Player</Text>
                <Text style={styles.th}>Team</Text>
                <Text style={[styles.th, { flex: 1.4 }]}>Stat</Text>
              </View>
              {activeList.slice(0, 15).map((row: any, idx: number) => (
                <View key={row.playerKey} style={styles.tableRow}>
                  <View style={{ flex: 2.2, flexDirection: 'row', gap: 6 }}>
                    <Text style={{ color: Colors.cbTextMuted, fontSize: 12 }}>{idx + 1}.</Text>
                    <PlayerLink playerKey={row.playerKey} label={row.name} />
                  </View>
                  <Text style={styles.td}>{row.teamShort}</Text>
                  <Text style={[styles.td, { flex: 1.4, fontWeight: '800' }]}>
                    {activeCategoryMeta[2](row)}
                  </Text>
                </View>
              ))}
              {activeList.length === 0 && (
                <Text style={{ color: Colors.cbTextMuted, paddingVertical: 10 }}>
                  No player stats recorded yet.
                </Text>
              )}
            </View>
          </View>
        )}

        {/* 4. SQUADS TAB */}
        {tab === 'Squads' &&
          data.squads.map((sq: any) => (
            <View key={sq.team.id} style={styles.card}>
              <View style={[styles.rowBetween, { marginBottom: 8 }]}>
                <TeamLink teamId={sq.team.id} label={`${sq.team.name} (${sq.team.short_name})`} style={{ fontSize: 15 }} />
                {t.schedule_mode === 'group_wise' && !!sq.team.group_name && (
                  <View style={styles.stagePill}>
                    <Text style={styles.stagePillText}>{sq.team.group_name}</Text>
                  </View>
                )}
              </View>
              {sq.members.map((mem: any) => (
                <View key={mem.id} style={styles.squadMemberRow}>
                  <PlayerLink
                    playerKey={mem.playerKey}
                    label={`${mem.formattedName}${mem.is_captain ? ' (c)' : ''}${mem.is_wk ? ' (wk)' : ''}`}
                  />
                  <Text style={styles.metaText}>{mem.playing_role}</Text>
                </View>
              ))}
            </View>
          ))}
      </ScrollView>

      {/* Host Edit Points Modal */}
      <Modal visible={editOpen} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.sectionTitle}>Tournament Rules & Points System</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Text style={styles.metaText}>Win</Text>
                <TextInput style={styles.input} keyboardType="numeric" value={ptsWin} onChangeText={setPtsWin} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.metaText}>Loss</Text>
                <TextInput style={styles.input} keyboardType="numeric" value={ptsLoss} onChangeText={setPtsLoss} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.metaText}>Tie</Text>
                <TextInput style={styles.input} keyboardType="numeric" value={ptsTie} onChangeText={setPtsTie} />
              </View>
            </View>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
              <View style={{ flex: 1 }}>
                <Text style={styles.metaText}>Draw</Text>
                <TextInput style={styles.input} keyboardType="numeric" value={ptsDraw} onChangeText={setPtsDraw} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.metaText}>No Result</Text>
                <TextInput style={styles.input} keyboardType="numeric" value={ptsNr} onChangeText={setPtsNr} />
              </View>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10 }}>
              <Text style={{ fontSize: 12.5, fontWeight: '700', color: Colors.cbText, flex: 1 }}>
                Compulsory Chase (Tie = Bat 1st Wins)
              </Text>
              <Switch value={compulsoryChase} onValueChange={setCompulsoryChase} trackColor={{ true: Colors.cbGreen }} />
            </View>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setEditOpen(false)}>
                <Text style={{ fontWeight: '700' }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.saveBtn} onPress={savePointsConfig}>
                <Text style={{ color: '#FFFFFF', fontWeight: '700' }}>Save</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Host Schedule Match / Knockout Modal (No Repeated Format/Overs Questions) */}
      <Modal visible={scheduleOpen} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}>
            <View style={styles.modalCard}>
              <Text style={styles.sectionTitle}>Schedule Tournament Match</Text>
              <View style={styles.inheritedBanner}>
                <Text style={styles.inheritedText}>
                  Tournament Rules Applied: {t.format.toUpperCase()} •{' '}
                  {t.match_type === 'test' ? 'Test (2 Inn/Side)' : `${t.overs_per_innings} Overs`}
                </Text>
              </View>

              <Text style={styles.metaText}>Stage</Text>
              <View style={styles.chipWrap}>
                {stageChoices.map((st) => (
                  <TouchableOpacity
                    key={st}
                    style={[styles.pickChip, schedStage === st && styles.pickChipActive]}
                    onPress={() => setSchedStage(st)}
                  >
                    <Text style={[styles.pickChipText, schedStage === st && styles.pickChipTextActive]}>
                      {st === 'group'
                        ? 'Group Match'
                        : st === 'league'
                        ? 'League Match'
                        : STAGE_LABELS[st]}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              {t.schedule_mode === 'group_wise' && schedStage === 'group' && (
                <>
                  <Text style={styles.metaText}>Group</Text>
                  <View style={styles.chipWrap}>
                    {GROUP_OPTIONS.map((grp) => (
                      <TouchableOpacity
                        key={grp}
                        style={[styles.pickChip, schedGroup === grp && styles.pickChipActive]}
                        onPress={() => setSchedGroup(grp)}
                      >
                        <Text style={[styles.pickChipText, schedGroup === grp && styles.pickChipTextActive]}>
                          {grp}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </>
              )}

              <Text style={styles.metaText}>Team A</Text>
              <View style={styles.chipWrap}>
                <TouchableOpacity
                  style={[styles.pickChip, schedTeamAId === '' && styles.pickChipActive]}
                  onPress={() => setSchedTeamAId('')}
                >
                  <Text style={[styles.pickChipText, schedTeamAId === '' && styles.pickChipTextActive]}>TBC</Text>
                </TouchableOpacity>
                {(data.teams || []).map((tm: any) => (
                  <TouchableOpacity
                    key={tm.id}
                    style={[styles.pickChip, schedTeamAId === tm.id && styles.pickChipActive]}
                    onPress={() => setSchedTeamAId(tm.id)}
                  >
                    <Text style={[styles.pickChipText, schedTeamAId === tm.id && styles.pickChipTextActive]}>
                      {tm.short_name || tm.name}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
              {schedTeamAId === '' && (
                <TextInput
                  style={styles.input}
                  placeholder="Placeholder label (e.g. TBC or Winner QF1)"
                  value={schedTeamALabel}
                  onChangeText={setSchedTeamALabel}
                />
              )}

              <Text style={styles.metaText}>Team B</Text>
              <View style={styles.chipWrap}>
                <TouchableOpacity
                  style={[styles.pickChip, schedTeamBId === '' && styles.pickChipActive]}
                  onPress={() => setSchedTeamBId('')}
                >
                  <Text style={[styles.pickChipText, schedTeamBId === '' && styles.pickChipTextActive]}>TBC</Text>
                </TouchableOpacity>
                {(data.teams || []).map((tm: any) => (
                  <TouchableOpacity
                    key={tm.id}
                    style={[styles.pickChip, schedTeamBId === tm.id && styles.pickChipActive]}
                    onPress={() => setSchedTeamBId(tm.id)}
                  >
                    <Text style={[styles.pickChipText, schedTeamBId === tm.id && styles.pickChipTextActive]}>
                      {tm.short_name || tm.name}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
              {schedTeamBId === '' && (
                <TextInput
                  style={styles.input}
                  placeholder="Placeholder label (e.g. TBC or Winner QF2)"
                  value={schedTeamBLabel}
                  onChangeText={setSchedTeamBLabel}
                />
              )}

              <Text style={styles.metaText}>Match Title (Optional)</Text>
              <TextInput
                style={styles.input}
                placeholder="Auto-generated if left blank"
                value={schedTitle}
                onChangeText={setSchedTitle}
              />

              <View style={{ flexDirection: 'row', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.metaText}>Date</Text>
                  <TextInput style={styles.input} value={schedDate} onChangeText={setSchedDate} placeholder="YYYY-MM-DD" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.metaText}>Time</Text>
                  <TextInput style={styles.input} value={schedTime} onChangeText={setSchedTime} placeholder="04:00 PM" />
                </View>
              </View>

              <Text style={styles.metaText}>Venue</Text>
              <TextInput style={styles.input} value={schedVenue} onChangeText={setSchedVenue} placeholder={t.venue} />

              <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
                <TouchableOpacity style={styles.cancelBtn} onPress={() => setScheduleOpen(false)}>
                  <Text style={{ fontWeight: '700' }}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.saveBtn} onPress={handleScheduleMatch}>
                  <Text style={{ color: '#FFFFFF', fontWeight: '700' }}>Add to Schedule</Text>
                </TouchableOpacity>
              </View>
            </View>
          </ScrollView>
        </View>
      </Modal>

      {/* Host Edit Single Match / Assign TBC Teams Modal */}
      <Modal visible={editMatchOpen} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}>
            <View style={styles.modalCard}>
              <Text style={styles.sectionTitle}>Edit Match / Assign Teams</Text>

              <Text style={styles.metaText}>Stage</Text>
              <View style={styles.chipWrap}>
                {stageChoices.map((st) => (
                  <TouchableOpacity
                    key={st}
                    style={[styles.pickChip, editMatchStage === st && styles.pickChipActive]}
                    onPress={() => setEditMatchStage(st)}
                  >
                    <Text style={[styles.pickChipText, editMatchStage === st && styles.pickChipTextActive]}>
                      {st === 'group' ? 'Group' : st === 'league' ? 'League' : STAGE_LABELS[st]}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              {t.schedule_mode === 'group_wise' && editMatchStage === 'group' && (
                <>
                  <Text style={styles.metaText}>Group</Text>
                  <View style={styles.chipWrap}>
                    {GROUP_OPTIONS.map((grp) => (
                      <TouchableOpacity
                        key={grp}
                        style={[styles.pickChip, editMatchGroup === grp && styles.pickChipActive]}
                        onPress={() => setEditMatchGroup(grp)}
                      >
                        <Text style={[styles.pickChipText, editMatchGroup === grp && styles.pickChipTextActive]}>
                          {grp}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </>
              )}

              <Text style={styles.metaText}>Team A</Text>
              <View style={styles.chipWrap}>
                <TouchableOpacity
                  style={[styles.pickChip, editMatchTeamAId === '' && styles.pickChipActive]}
                  onPress={() => setEditMatchTeamAId('')}
                >
                  <Text style={[styles.pickChipText, editMatchTeamAId === '' && styles.pickChipTextActive]}>TBC</Text>
                </TouchableOpacity>
                {(data.teams || []).map((tm: any) => (
                  <TouchableOpacity
                    key={tm.id}
                    style={[styles.pickChip, editMatchTeamAId === tm.id && styles.pickChipActive]}
                    onPress={() => setEditMatchTeamAId(tm.id)}
                  >
                    <Text style={[styles.pickChipText, editMatchTeamAId === tm.id && styles.pickChipTextActive]}>
                      {tm.short_name || tm.name}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
              {editMatchTeamAId === '' && (
                <TextInput
                  style={styles.input}
                  value={editMatchTeamALabel}
                  onChangeText={setEditMatchTeamALabel}
                  placeholder="TBC"
                />
              )}

              <Text style={styles.metaText}>Team B</Text>
              <View style={styles.chipWrap}>
                <TouchableOpacity
                  style={[styles.pickChip, editMatchTeamBId === '' && styles.pickChipActive]}
                  onPress={() => setEditMatchTeamBId('')}
                >
                  <Text style={[styles.pickChipText, editMatchTeamBId === '' && styles.pickChipTextActive]}>TBC</Text>
                </TouchableOpacity>
                {(data.teams || []).map((tm: any) => (
                  <TouchableOpacity
                    key={tm.id}
                    style={[styles.pickChip, editMatchTeamBId === tm.id && styles.pickChipActive]}
                    onPress={() => setEditMatchTeamBId(tm.id)}
                  >
                    <Text style={[styles.pickChipText, editMatchTeamBId === tm.id && styles.pickChipTextActive]}>
                      {tm.short_name || tm.name}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
              {editMatchTeamBId === '' && (
                <TextInput
                  style={styles.input}
                  value={editMatchTeamBLabel}
                  onChangeText={setEditMatchTeamBLabel}
                  placeholder="TBC"
                />
              )}

              <Text style={styles.metaText}>Title</Text>
              <TextInput style={styles.input} value={editMatchTitle} onChangeText={setEditMatchTitle} />

              <Text style={styles.metaText}>Format Override</Text>
              <View style={styles.chipWrap}>
                {(['pro', 'gully'] as const).map((f) => (
                  <TouchableOpacity
                    key={f}
                    style={[styles.pickChip, editMatchFormat === f && styles.pickChipActive]}
                    onPress={() => {
                      setEditMatchFormat(f);
                      if (f === 'gully') setEditMatchType('limited');
                    }}
                  >
                    <Text style={[styles.pickChipText, editMatchFormat === f && styles.pickChipTextActive]}>
                      {f.toUpperCase()}
                    </Text>
                  </TouchableOpacity>
                ))}
                {editMatchFormat === 'pro' && (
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

              <View style={{ flexDirection: 'row', gap: 8 }}>
                {editMatchType !== 'test' && (
                  <View style={{ flex: 0.7 }}>
                    <Text style={styles.metaText}>Overs</Text>
                    <TextInput
                      style={styles.input}
                      keyboardType="numeric"
                      value={editMatchOvers}
                      onChangeText={setEditMatchOvers}
                    />
                  </View>
                )}
                <View style={{ flex: 1 }}>
                  <Text style={styles.metaText}>Date</Text>
                  <TextInput style={styles.input} value={editMatchDate} onChangeText={setEditMatchDate} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.metaText}>Time</Text>
                  <TextInput style={styles.input} value={editMatchTime} onChangeText={setEditMatchTime} />
                </View>
              </View>

              <Text style={styles.metaText}>Venue</Text>
              <TextInput style={styles.input} value={editMatchVenue} onChangeText={setEditMatchVenue} />

              <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
                <TouchableOpacity style={styles.cancelBtn} onPress={() => setEditMatchOpen(false)}>
                  <Text style={{ fontWeight: '700' }}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.saveBtn} onPress={handleSaveMatchEdit}>
                  <Text style={{ color: '#FFFFFF', fontWeight: '700' }}>Save Match</Text>
                </TouchableOpacity>
              </View>
            </View>
          </ScrollView>
        </View>
      </Modal>

      {/* Host Manage Groups Modal */}
      <Modal visible={groupsOpen} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}>
            <View style={styles.modalCard}>
              <Text style={styles.sectionTitle}>Assign Teams to Groups</Text>
              {(data.teams || []).map((tm: any) => (
                <View key={tm.id} style={[styles.rowBetween, { paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: '#F3F4F6' }]}>
                  <Text style={{ fontSize: 13, fontWeight: '700', color: Colors.cbText, flex: 1 }} numberOfLines={1}>
                    {tm.name}
                  </Text>
                  <View style={{ flexDirection: 'row', gap: 4 }}>
                    {GROUP_OPTIONS.map((grp) => (
                      <TouchableOpacity
                        key={grp}
                        style={[styles.pickChip, groupDraft[tm.id] === grp && styles.pickChipActive]}
                        onPress={() => setGroupDraft((prev) => ({ ...prev, [tm.id]: grp }))}
                      >
                        <Text style={[styles.pickChipText, groupDraft[tm.id] === grp && styles.pickChipTextActive]}>
                          {grp.replace('Group ', 'G-')}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
              ))}
              <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
                <TouchableOpacity style={styles.cancelBtn} onPress={() => setGroupsOpen(false)}>
                  <Text style={{ fontWeight: '700' }}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.saveBtn} onPress={handleSaveGroups}>
                  <Text style={{ color: '#FFFFFF', fontWeight: '700' }}>Save Groups</Text>
                </TouchableOpacity>
              </View>
            </View>
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  headerCard: { backgroundColor: '#FFFFFF', padding: 16, borderBottomWidth: 1, borderBottomColor: Colors.cbBorder },
  title: { fontSize: 18, fontWeight: '900', color: Colors.cbText },
  sub: { fontSize: 12, color: Colors.cbTextMuted, marginTop: 3 },
  hostBtn: { backgroundColor: Colors.cbGreenLight, paddingHorizontal: 11, paddingVertical: 7, borderRadius: 9 },
  hostBtnText: { color: Colors.cbGreenDark, fontWeight: '800', fontSize: 12 },
  tabBar: { flexDirection: 'row', backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: Colors.cbBorder },
  tabItem: { flex: 1, paddingVertical: 12, alignItems: 'center', borderBottomWidth: 3, borderBottomColor: 'transparent' },
  tabItemActive: { borderBottomColor: Colors.cbHero },
  tabText: { fontSize: 13, fontWeight: '600', color: Colors.cbTextMuted },
  tabTextActive: { color: Colors.cbHero, fontWeight: '800' },
  scrollContent: { padding: 12, gap: 12, paddingBottom: 40, maxWidth: 820, width: '100%', alignSelf: 'center' },
  awardsCard: { backgroundColor: Colors.cbGreenLight, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: Colors.cbGreenSoft, ...cardElevation },
  awardsTitle: { fontSize: 13, fontWeight: '800', color: Colors.cbGreenDark, marginBottom: 8 },
  awardsGrid: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  awardBox: { flex: 1, minWidth: 100, backgroundColor: '#FFFFFF', borderRadius: 10, padding: 10 },
  awardLabel: { fontSize: 10, fontWeight: '800', color: Colors.cbTextMuted, textTransform: 'uppercase' },
  awardSub: { fontSize: 11.5, color: Colors.cbText, fontWeight: '700', marginTop: 2 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 14, padding: 14, borderWidth: 1, borderColor: Colors.cbBorder, ...cardElevation },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  metaText: { fontSize: 11.5, color: Colors.cbTextMuted },
  statusTag: { fontSize: 11, fontWeight: '800', color: Colors.cbLinkBlue },
  matchTitle: { fontSize: 14, fontWeight: '700', color: Colors.cbText, marginVertical: 6 },
  scoreLine: { fontSize: 13.5, fontWeight: '600', color: Colors.cbText },
  scoreBold: { fontSize: 13.5, fontWeight: '800', color: Colors.cbText },
  resultLine: { fontSize: 12, color: Colors.cbLinkBlue, fontWeight: '600', marginTop: 6 },
  sectionTitle: { fontSize: 14, fontWeight: '800', color: Colors.cbText, marginBottom: 8 },
  tableHeader: { flexDirection: 'row', backgroundColor: '#ECEFF1', paddingVertical: 6, paddingHorizontal: 6, borderRadius: 4 },
  th: { flex: 0.7, fontSize: 11.5, fontWeight: '700', color: Colors.cbTextMuted, textAlign: 'right' },
  tableRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, paddingHorizontal: 6, borderBottomWidth: 1, borderBottomColor: '#F3F4F6' },
  td: { flex: 0.7, fontSize: 12.5, color: Colors.cbText, textAlign: 'right' },
  statGroupToggle: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  groupBtn: { flex: 1, paddingVertical: 8, borderRadius: 6, backgroundColor: '#F3F4F6', alignItems: 'center' },
  groupBtnActive: { backgroundColor: Colors.cbGreen },
  groupBtnText: { fontWeight: '700', color: Colors.cbTextMuted },
  groupBtnTextActive: { color: '#FFFFFF' },
  catList: { borderTopWidth: 1, borderTopColor: '#F3F4F6' },
  catItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  catItemActive: { backgroundColor: Colors.cbGreen },
  catText: { fontSize: 13.5, fontWeight: '600', color: Colors.cbText },
  catTextActive: { color: '#FFFFFF', fontWeight: '800' },
  squadMemberRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: '#F3F4F6' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 18 },
  modalCard: { backgroundColor: '#FFFFFF', borderRadius: 12, padding: 16, gap: 6 },
  input: { borderWidth: 1, borderColor: Colors.cbBorder, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8 },
  cancelBtn: { flex: 1, backgroundColor: '#E5E7EB', paddingVertical: 10, borderRadius: 8, alignItems: 'center' },
  saveBtn: { flex: 1, backgroundColor: Colors.cbGreen, paddingVertical: 10, borderRadius: 8, alignItems: 'center' },
  stagePill: {
    backgroundColor: Colors.cbGreenLight,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  stagePillKo: { backgroundColor: '#FEF3C7' },
  stagePillText: { fontSize: 10, fontWeight: '800', color: Colors.cbGreenDark },
  stagePillTextKo: { color: '#92400E' },
  tbcName: { color: '#64748B', fontStyle: 'italic' },
  matchAdminRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
  },
  smallEditBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.cbGreenLight,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  smallEditText: { fontSize: 11.5, fontWeight: '800', color: Colors.cbGreenDark },
  smallDelBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  smallDelText: { fontSize: 11.5, fontWeight: '800', color: Colors.cbWicketRed },
  inheritedBanner: {
    backgroundColor: Colors.cbGreenLight,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    marginBottom: 4,
  },
  inheritedText: { fontSize: 12, fontWeight: '700', color: Colors.cbGreenDark },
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
