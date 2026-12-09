import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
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

type TourTab = 'Matches' | 'Point Table' | 'Stats' | 'Squads';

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
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
        <ActivityIndicator size="large" color={Colors.cbGreen} />
      </View>
    );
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
              const r = await apiRequest(`/api/tournaments/${id}/like`, {
                method: data.isLiked ? 'DELETE' : 'POST',
              });
              setData({ ...data, isLiked: r.isLiked, likesCount: r.likesCount });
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
          {t.match_type === 'test' ? ' TEST' : ` (${t.overs_per_innings} Ov)`} • {t.venue}
          {t.compulsory_chase ? ' • Compulsory Chase' : ''}
        </Text>
        {isHost && (
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
            <TouchableOpacity style={styles.hostBtn} onPress={() => setEditOpen(true)}>
              <Text style={styles.hostBtnText}>Edit Points System</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.hostBtn}
              onPress={() => router.push(`/create/match?tournamentId=${t.id}`)}
            >
              <Text style={styles.hostBtnText}>+ Add Match to Schedule</Text>
            </TouchableOpacity>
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
        {tab === 'Matches' &&
          data.matches.map((m: any) => (
            <TouchableOpacity
              key={m.id}
              style={styles.card}
              onPress={() => router.push(`/match/${m.id}`)}
            >
              <View style={styles.rowBetween}>
                <Text style={styles.metaText}>
                  Match {m.matchNumber} • {m.matchDate} {m.matchTime}
                </Text>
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
                <Text style={styles.scoreLine}>{m.teamA.name}</Text>
                <Text style={styles.scoreBold}>
                  {m.teamA.score
                    ? `${m.teamA.score.totalRuns}/${m.teamA.score.wickets} (${m.teamA.score.overs})`
                    : '—'}
                </Text>
              </View>
              <View style={[styles.rowBetween, { marginTop: 4 }]}>
                <Text style={styles.scoreLine}>{m.teamB.name}</Text>
                <Text style={styles.scoreBold}>
                  {m.teamB.score
                    ? `${m.teamB.score.totalRuns}/${m.teamB.score.wickets} (${m.teamB.score.overs})`
                    : '—'}
                </Text>
              </View>
              <Text style={styles.resultLine}>
                {m.resultText || `Venue: ${m.venue} • Scorer: ${m.scorerName}`}
              </Text>
            </TouchableOpacity>
          ))}

        {/* 2. POINT TABLE TAB */}
        {tab === 'Point Table' && (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>
              Points: W {t.points_win} | L {t.points_loss ?? 0} | T {t.points_tie} | D {t.points_draw ?? 1} | NR {t.points_nr}
            </Text>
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
            {data.pointsTable.map((r: any, idx: number) => (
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
              <TeamLink teamId={sq.team.id} label={`${sq.team.name} (${sq.team.short_name})`} style={{ fontSize: 15, marginBottom: 8 }} />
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
});
