import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import Svg, { Circle, Line, Polyline, Rect, Text as SvgText } from 'react-native-svg';
import { Colors } from '../theme/colors';

type GraphSubTab = 'Ball Map' | 'Win Probability' | 'Partnerships' | 'Overs' | 'Run Rate' | 'Worm';

export function CricbuzzGraphs({ matchData }: { matchData: any }) {
  const [subTab, setSubTab] = useState<GraphSubTab>('Ball Map');
  const [selectedInnings, setSelectedInnings] = useState<number>(0);
  const [filterTeam, setFilterTeam] = useState<'Both' | 'A' | 'B'>('Both');
  const [bowlerFilter, setBowlerFilter] = useState<string>('ALL');
  const [batterFilter, setBatterFilter] = useState<string>('ALL');
  const { width } = useWindowDimensions();
  const chartWidth = Math.min(width - 44, 520);

  const innings = matchData.innings || [];
  const activeInn = innings[selectedInnings] || innings[0];
  const teamAShort = innings[0]?.battingTeamShort || matchData.teamA?.short_name || 'T1';
  const teamBShort = innings[1]?.battingTeamShort || matchData.teamB?.short_name || 'T2';
  const graphs = matchData.graphs || {};

  const colorA = '#D32F2F';
  const colorB = '#D97706';

  const ballPillStyle = (p: any) => {
    if (p.isWicket) return { bg: Colors.cbWicketRed, fg: '#FFFFFF' };
    if (p.isSix) return { bg: Colors.cbSixPurple, fg: '#FFFFFF' };
    if (p.isFour) return { bg: Colors.cbFourBlue, fg: '#FFFFFF' };
    if (p.extraType !== 'none') return { bg: '#DBEAFE', fg: '#1E3A8A' };
    if (p.runs === 0) return { bg: '#F3F4F6', fg: '#4B5563' };
    return { bg: '#E0F2FE', fg: '#0369A1' };
  };

  const filteredOversSummary = useMemo(() => {
    if (!activeInn) return [];
    const list = [...(activeInn.oversSummary || [])].sort((a: any, b: any) => a.displayOver - b.displayOver);
    return list.map((ov: any) => ({
      ...ov,
      balls: ov.balls.filter((b: any) => {
        if (bowlerFilter !== 'ALL' && b.bowlerKey !== bowlerFilter) return false;
        if (batterFilter !== 'ALL' && b.strikerKey !== batterFilter) return false;
        return true;
      }),
    }));
  }, [activeInn, bowlerFilter, batterFilter]);

  const subTabs: GraphSubTab[] = [
    'Ball Map',
    'Win Probability',
    'Partnerships',
    'Overs',
    'Run Rate',
    'Worm',
  ];

  return (
    <View style={styles.container}>
      {/* Horizontal Graph Pills */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pillRow}>
        {subTabs.map((t) => {
          const active = subTab === t;
          return (
            <TouchableOpacity
              key={t}
              style={[styles.pill, active && styles.pillActive]}
              onPress={() => setSubTab(t)}
            >
              <Text style={[styles.pillText, active && styles.pillTextActive]}>{t}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* Innings Switcher for Ball Map & Partnerships */}
      {(subTab === 'Ball Map' || subTab === 'Partnerships') && innings.length > 0 && (
        <View style={styles.innSwitchRow}>
          {innings.map((inn: any, idx: number) => (
            <TouchableOpacity
              key={inn.inningsNumber}
              style={[styles.innBtn, selectedInnings === idx && styles.innBtnActive]}
              onPress={() => {
                setSelectedInnings(idx);
                setBowlerFilter('ALL');
                setBatterFilter('ALL');
              }}
            >
              <Text style={[styles.innBtnText, selectedInnings === idx && styles.innBtnTextActive]}>
                {inn.battingTeamShort} ({idx === 0 ? '1st Inn' : '2nd Inn'})
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      {/* 1. BALL MAP */}
      {subTab === 'Ball Map' && activeInn && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>
            {activeInn.battingTeamShort} {activeInn.totalRuns}-{activeInn.wickets} ({activeInn.overs} ov)
          </Text>
          {/* Bowler & Batter Filter Chips */}
          <Text style={styles.filterLabel}>Filter by Bowler:</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 8 }}>
            <TouchableOpacity
              style={[styles.filterChip, bowlerFilter === 'ALL' && styles.filterChipActive]}
              onPress={() => setBowlerFilter('ALL')}
            >
              <Text style={[styles.filterChipText, bowlerFilter === 'ALL' && styles.filterChipTextActive]}>
                All Bowlers
              </Text>
            </TouchableOpacity>
            {activeInn.bowlers.map((bw: any) => (
              <TouchableOpacity
                key={bw.playerKey}
                style={[styles.filterChip, bowlerFilter === bw.playerKey && styles.filterChipActive]}
                onPress={() => setBowlerFilter(bw.playerKey)}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    bowlerFilter === bw.playerKey && styles.filterChipTextActive,
                  ]}
                >
                  {bw.name}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          <Text style={styles.filterLabel}>Filter by Batter:</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
            <TouchableOpacity
              style={[styles.filterChip, batterFilter === 'ALL' && styles.filterChipActive]}
              onPress={() => setBatterFilter('ALL')}
            >
              <Text style={[styles.filterChipText, batterFilter === 'ALL' && styles.filterChipTextActive]}>
                All Batters
              </Text>
            </TouchableOpacity>
            {activeInn.batters.map((bt: any) => (
              <TouchableOpacity
                key={bt.playerKey}
                style={[styles.filterChip, batterFilter === bt.playerKey && styles.filterChipActive]}
                onPress={() => setBatterFilter(bt.playerKey)}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    batterFilter === bt.playerKey && styles.filterChipTextActive,
                  ]}
                >
                  {bt.name}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          {filteredOversSummary.map((ov: any) => (
            <View key={ov.overNumber} style={styles.ballMapRow}>
              <Text style={styles.overNumCol}>{ov.displayOver}</Text>
              <View style={styles.ballMapGrid}>
                {ov.balls.map((b: any) => {
                  const st = ballPillStyle(b);
                  return (
                    <View key={b.id} style={[styles.ballSquare, { backgroundColor: st.bg }]}>
                      <Text style={[styles.ballSquareText, { color: st.fg }]}>{b.label}</Text>
                    </View>
                  );
                })}
                {ov.balls.length === 0 && <Text style={{ color: Colors.cbTextMuted, fontSize: 11 }}>—</Text>}
              </View>
            </View>
          ))}
        </View>
      )}

      {/* 2. PARTNERSHIPS */}
      {subTab === 'Partnerships' && activeInn && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Partnerships — {activeInn.battingTeamName}</Text>
          {(activeInn.partnerships || []).map((pt: any, i: number) => {
            const maxP = Math.max(1, pt.totalRuns);
            const leftRatio = pt.batter1Runs / maxP;
            const rightRatio = pt.batter2Runs / maxP;
            return (
              <View key={i} style={styles.partnershipRow}>
                <View style={styles.partnerSide}>
                  <Text style={styles.partnerName}>{pt.batter1Name}</Text>
                  <Text style={styles.partnerScore}>
                    {pt.batter1Runs}({pt.batter1Balls})
                  </Text>
                </View>
                <View style={styles.partnerCenter}>
                  <Text style={styles.partnerTotal}>
                    {pt.totalRuns} ({pt.totalBalls})
                  </Text>
                  <View style={styles.partnerBarTrack}>
                    <View style={[styles.partnerBarLeft, { flex: Math.max(0.05, leftRatio) }]} />
                    <View style={[styles.partnerBarRight, { flex: Math.max(0.05, rightRatio) }]} />
                  </View>
                </View>
                <View style={[styles.partnerSide, { alignItems: 'flex-end' }]}>
                  <Text style={styles.partnerName}>{pt.batter2Name}</Text>
                  <Text style={styles.partnerScore}>
                    {pt.batter2Runs}({pt.batter2Balls})
                  </Text>
                </View>
              </View>
            );
          })}
        </View>
      )}

      {/* TEAM FILTER BAR FOR OVERS / RR / WORM */}
      {(subTab === 'Overs' || subTab === 'Run Rate' || subTab === 'Worm') && (
        <View style={styles.innSwitchRow}>
          {(['Both', 'A', 'B'] as const).map((opt) => (
            <TouchableOpacity
              key={opt}
              style={[styles.innBtn, filterTeam === opt && styles.innBtnActive]}
              onPress={() => setFilterTeam(opt)}
            >
              <Text style={[styles.innBtnText, filterTeam === opt && styles.innBtnTextActive]}>
                {opt === 'Both' ? 'Both' : opt === 'A' ? teamAShort : teamBShort}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      {/* 3. OVERS BAR CHART */}
      {subTab === 'Overs' && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Runs Per Over</Text>
          <OversBarSvg
            data={graphs.oversChart || []}
            width={chartWidth}
            filter={filterTeam}
            colorA={colorA}
            colorB={colorB}
            avgRR1={graphs.avgRR1 || 0}
          />
          <LegendRow teamA={teamAShort} teamB={teamBShort} colorA={colorA} colorB={colorB} />
        </View>
      )}

      {/* 4. RUN RATE LINE CHART */}
      {subTab === 'Run Rate' && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Run Rate Progression</Text>
          <LineChartSvg
            data={graphs.runRateChart || []}
            width={chartWidth}
            filter={filterTeam}
            colorA={colorA}
            colorB={colorB}
            keyA="team1RR"
            keyB="team2RR"
            yLabel="RR"
          />
          <LegendRow teamA={teamAShort} teamB={teamBShort} colorA={colorA} colorB={colorB} />
        </View>
      )}

      {/* 5. WORM CHART */}
      {subTab === 'Worm' && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Score Progression (Worm)</Text>
          <LineChartSvg
            data={graphs.wormChart || []}
            width={chartWidth}
            filter={filterTeam}
            colorA={colorA}
            colorB={colorB}
            keyA="team1Total"
            keyB="team2Total"
            yLabel="Runs"
          />
          <LegendRow teamA={teamAShort} teamB={teamBShort} colorA={colorA} colorB={colorB} />
        </View>
      )}

      {/* 6. WIN PROBABILITY */}
      {subTab === 'Win Probability' && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Win Probability</Text>
          <LineChartSvg
            data={(graphs.winProbability || []).map((w: any) => ({
              over: w.over,
              team1Pct: w.team1Pct,
              team2Pct: w.team2Pct,
            }))}
            width={chartWidth}
            filter="Both"
            colorA={colorA}
            colorB={colorB}
            keyA="team1Pct"
            keyB="team2Pct"
            yLabel="%"
            fixedMaxY={100}
          />
          <LegendRow teamA={teamAShort} teamB={teamBShort} colorA={colorA} colorB={colorB} />
        </View>
      )}
    </View>
  );
}

function LegendRow({
  teamA,
  teamB,
  colorA,
  colorB,
}: {
  teamA: string;
  teamB: string;
  colorA: string;
  colorB: string;
}) {
  return (
    <View style={styles.legendRow}>
      <View style={styles.legendItem}>
        <View style={[styles.legendDot, { backgroundColor: colorA }]} />
        <Text style={styles.legendText}>{teamA}</Text>
      </View>
      <View style={styles.legendItem}>
        <View style={[styles.legendDot, { backgroundColor: colorB }]} />
        <Text style={styles.legendText}>{teamB}</Text>
      </View>
      <View style={styles.legendItem}>
        <View style={[styles.legendDot, { backgroundColor: '#111827' }]} />
        <Text style={styles.legendText}>Wickets</Text>
      </View>
    </View>
  );
}

function OversBarSvg({
  data,
  width,
  filter,
  colorA,
  colorB,
  avgRR1,
}: {
  data: any[];
  width: number;
  filter: 'Both' | 'A' | 'B';
  colorA: string;
  colorB: string;
  avgRR1: number;
}) {
  if (!data.length) return <Text style={{ color: Colors.cbTextMuted }}>No over data yet</Text>;
  const height = 210;
  const padL = 28;
  const padB = 24;
  const padT = 16;
  const plotW = width - padL - 10;
  const plotH = height - padB - padT;
  const maxY = Math.max(12, ...data.map((d) => Math.max(d.team1Runs, d.team2Runs, 6)));
  const groupW = plotW / Math.max(1, data.length);
  const barW = Math.max(4, Math.min(14, groupW * 0.34));

  return (
    <Svg width={width} height={height}>
      {[0, 0.25, 0.5, 0.75, 1].map((r, i) => {
        const y = padT + plotH * (1 - r);
        const val = Math.round(maxY * r);
        return (
          <React.Fragment key={i}>
            <Line x1={padL} y1={y} x2={width - 8} y2={y} stroke="#E5E7EB" strokeDasharray="3,3" strokeWidth="1" />
            <SvgText x={padL - 4} y={y + 3} fontSize="9" fill="#6B7280" textAnchor="end">
              {val}
            </SvgText>
          </React.Fragment>
        );
      })}
      {avgRR1 > 0 && (
        <Line
          x1={padL}
          y1={padT + plotH * (1 - Math.min(1, avgRR1 / maxY))}
          x2={width - 8}
          y2={padT + plotH * (1 - Math.min(1, avgRR1 / maxY))}
          stroke={colorA}
          strokeDasharray="4,3"
          strokeWidth="1"
        />
      )}
      {data.map((d, idx) => {
        const cx = padL + idx * groupW + groupW / 2;
        const h1 = (d.team1Runs / maxY) * plotH;
        const h2 = (d.team2Runs / maxY) * plotH;
        const x1 = filter === 'Both' ? cx - barW - 1 : cx - barW / 2;
        const x2 = filter === 'Both' ? cx + 1 : cx - barW / 2;
        return (
          <React.Fragment key={d.over}>
            {filter !== 'B' && (
              <>
                <Rect x={x1} y={padT + plotH - h1} width={barW} height={h1} fill={colorA} rx="2" />
                {d.team1Wickets > 0 && (
                  <Circle cx={x1 + barW / 2} cy={padT + plotH - h1 - 5} r="2.8" fill={colorA} />
                )}
              </>
            )}
            {filter !== 'A' && d.team2Runs >= 0 && (
              <>
                <Rect x={x2} y={padT + plotH - h2} width={barW} height={h2} fill={colorB} rx="2" />
                {d.team2Wickets > 0 && (
                  <Circle cx={x2 + barW / 2} cy={padT + plotH - h2 - 5} r="2.8" fill={colorB} />
                )}
              </>
            )}
            <SvgText x={cx} y={height - 6} fontSize="9" fill="#6B7280" textAnchor="middle">
              {d.over}
            </SvgText>
          </React.Fragment>
        );
      })}
    </Svg>
  );
}

function LineChartSvg({
  data,
  width,
  filter,
  colorA,
  colorB,
  keyA,
  keyB,
  fixedMaxY,
}: {
  data: any[];
  width: number;
  filter: 'Both' | 'A' | 'B';
  colorA: string;
  colorB: string;
  keyA: string;
  keyB: string;
  yLabel: string;
  fixedMaxY?: number;
}) {
  if (!data.length) return <Text style={{ color: Colors.cbTextMuted }}>No chart data yet</Text>;
  const height = 210;
  const padL = 32;
  const padB = 24;
  const padT = 16;
  const plotW = width - padL - 12;
  const plotH = height - padB - padT;

  const vals = data.flatMap((d) => [d[keyA] ?? 0, d[keyB] ?? 0]);
  const maxY = fixedMaxY || Math.max(10, ...vals);
  const stepX = data.length > 1 ? plotW / (data.length - 1) : plotW;

  const ptsA = data
    .filter((d) => d[keyA] !== null && d[keyA] !== undefined)
    .map((d, i) => `${padL + i * stepX},${padT + plotH * (1 - d[keyA] / maxY)}`)
    .join(' ');
  const ptsB = data
    .filter((d) => d[keyB] !== null && d[keyB] !== undefined)
    .map((d, i) => `${padL + i * stepX},${padT + plotH * (1 - d[keyB] / maxY)}`)
    .join(' ');

  return (
    <Svg width={width} height={height}>
      {[0, 0.25, 0.5, 0.75, 1].map((r, i) => {
        const y = padT + plotH * (1 - r);
        return (
          <React.Fragment key={i}>
            <Line x1={padL} y1={y} x2={width - 8} y2={y} stroke="#E5E7EB" strokeDasharray="3,3" strokeWidth="1" />
            <SvgText x={padL - 4} y={y + 3} fontSize="9" fill="#6B7280" textAnchor="end">
              {Math.round(maxY * r)}
            </SvgText>
          </React.Fragment>
        );
      })}
      {filter !== 'B' && ptsA ? (
        <Polyline points={ptsA} fill="none" stroke={colorA} strokeWidth="2.2" />
      ) : null}
      {filter !== 'A' && ptsB ? (
        <Polyline points={ptsB} fill="none" stroke={colorB} strokeWidth="2.2" />
      ) : null}
      {data.map((d, i) => {
        const x = padL + i * stepX;
        return (
          <React.Fragment key={d.over}>
            {filter !== 'B' && d[keyA] !== null && d[keyA] !== undefined && (
              <Circle
                cx={x}
                cy={padT + plotH * (1 - d[keyA] / maxY)}
                r={d.team1Wicket ? '4' : '2.5'}
                fill={d.team1Wicket ? '#111827' : colorA}
              />
            )}
            {filter !== 'A' && d[keyB] !== null && d[keyB] !== undefined && (
              <Circle
                cx={x}
                cy={padT + plotH * (1 - d[keyB] / maxY)}
                r={d.team2Wicket ? '4' : '2.5'}
                fill={d.team2Wicket ? '#111827' : colorB}
              />
            )}
            <SvgText x={x} y={height - 6} fontSize="9" fill="#6B7280" textAnchor="middle">
              {d.over}
            </SvgText>
          </React.Fragment>
        );
      })}
    </Svg>
  );
}

const styles = StyleSheet.create({
  container: { gap: 10 },
  pillRow: { gap: 8, paddingVertical: 4 },
  pill: {
    backgroundColor: '#DCE8E4',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 18,
  },
  pillActive: { backgroundColor: Colors.cbGreen },
  pillText: { color: '#1F2937', fontSize: 12.5, fontWeight: '600' },
  pillTextActive: { color: '#FFFFFF' },
  innSwitchRow: { flexDirection: 'row', gap: 8 },
  innBtn: {
    borderWidth: 1,
    borderColor: Colors.cbBorder,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
  },
  innBtnActive: { backgroundColor: Colors.cbGreenLight, borderColor: Colors.cbGreen },
  innBtnText: { color: Colors.cbTextMuted, fontSize: 12, fontWeight: '600' },
  innBtnTextActive: { color: Colors.cbGreenDark, fontWeight: '700' },
  card: {
    backgroundColor: Colors.cbCard,
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: Colors.cbBorder,
  },
  cardTitle: { fontSize: 14, fontWeight: '700', color: Colors.cbText, marginBottom: 10 },
  filterLabel: { fontSize: 11, color: Colors.cbTextMuted, fontWeight: '600', marginBottom: 4 },
  filterChip: {
    borderWidth: 1,
    borderColor: Colors.cbBorder,
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginRight: 6,
    backgroundColor: '#F9FAFB',
  },
  filterChipActive: { backgroundColor: Colors.cbGreen, borderColor: Colors.cbGreen },
  filterChipText: { fontSize: 11.5, color: Colors.cbText },
  filterChipTextActive: { color: '#FFFFFF', fontWeight: '600' },
  ballMapRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 6, gap: 8 },
  overNumCol: { width: 22, fontSize: 11.5, fontWeight: '700', color: Colors.cbTextMuted },
  ballMapGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, flex: 1 },
  ballSquare: {
    minWidth: 26,
    height: 24,
    borderRadius: 4,
    paddingHorizontal: 5,
    justifyContent: 'center',
    alignItems: 'center',
  },
  ballSquareText: { fontSize: 11, fontWeight: '700' },
  partnershipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
    gap: 8,
  },
  partnerSide: { flex: 1 },
  partnerName: { fontSize: 12, fontWeight: '600', color: Colors.cbLinkBlue },
  partnerScore: { fontSize: 11.5, color: Colors.cbTextMuted },
  partnerCenter: { flex: 1.2, alignItems: 'center' },
  partnerTotal: { fontSize: 12, fontWeight: '700', color: Colors.cbText, marginBottom: 4 },
  partnerBarTrack: { flexDirection: 'row', width: '100%', height: 6, borderRadius: 3, overflow: 'hidden', gap: 2 },
  partnerBarLeft: { backgroundColor: '#D32F2F', height: 6 },
  partnerBarRight: { backgroundColor: '#FCA5A5', height: 6 },
  legendRow: { flexDirection: 'row', justifyContent: 'center', gap: 16, marginTop: 8 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendText: { fontSize: 11.5, color: Colors.cbTextMuted, fontWeight: '600' },
});
