import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '../theme/colors';
import { OutfieldMapModal } from './OutfieldMap';

interface ScorerConsoleProps {
  matchData: any;
  onScoreBall: (payload: any) => Promise<void>;
  onUndoBall: () => Promise<void>;
  onEditBall: (ballId: string, payload: any) => Promise<void>;
  onSetCrease: (payload: { strikerKey?: string; nonStrikerKey?: string; bowlerKey?: string }) => Promise<void>;
  onBowlerRetiredHurt: (replacementBowlerKey: string) => Promise<void>;
  onSwapBatter: (oldKey: string, newKey: string) => Promise<void>;
  onEndInnings: () => Promise<void>;
  onActivateImpact: (teamId: string, playerKey: string) => Promise<void>;
  onTransferScorer: (email: string) => Promise<void>;
  onStartToss: (winnerId: string, decision: 'bat' | 'bowl') => Promise<void>;
}

type ExtraMode = 'none' | 'bye' | 'legbye' | 'wide' | 'noball';

export function ScorerConsole({
  matchData,
  onScoreBall,
  onUndoBall,
  onEditBall,
  onSetCrease,
  onBowlerRetiredHurt,
  onSwapBatter,
  onEndInnings,
  onActivateImpact,
  onTransferScorer,
  onStartToss,
}: ScorerConsoleProps) {
  const match = matchData.match;
  const insets = useSafeAreaInsets();
  const isPro = match.format === 'pro';
  const innings = matchData.innings || [];
  const inn1 = innings[0];
  const inn2 = innings[1];
  const currentInn = innings.find((i: any) => i.inningsNumber === match.current_innings) || inn1;
  const crease = matchData.liveCrease;

  const [extraMode, setExtraMode] = useState<ExtraMode>('none');
  const [halfCriss, setHalfCriss] = useState<boolean>(false);
  const [busy, setBusy] = useState<boolean>(false);

  const modePulse = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (extraMode !== 'none' || halfCriss) {
      const anim = Animated.loop(
        Animated.sequence([
          Animated.timing(modePulse, { toValue: 0.72, duration: 500, useNativeDriver: true }),
          Animated.timing(modePulse, { toValue: 1, duration: 500, useNativeDriver: true }),
        ])
      );
      anim.start();
      return () => anim.stop();
    }
    modePulse.setValue(1);
  }, [extraMode, halfCriss, modePulse]);

  const [pendingProBall, setPendingProBall] = useState<{ label: string; payload: any } | null>(null);

  // Out modal state
  const [outModalVisible, setOutModalVisible] = useState(false);
  const [outType, setOutType] = useState<
    'bowled' | 'lbw' | 'stumped' | 'caught' | 'run_out' | 'hit_wicket' | 'retired_hurt' | 'retired_declared'
  >('caught');
  const [outFielderKey, setOutFielderKey] = useState('');
  const [outFielderName, setOutFielderName] = useState('');
  const [outAssistKey, setOutAssistKey] = useState('');
  const [outDismissedKey, setOutDismissedKey] = useState('');
  const [runoutEnd, setRunoutEnd] = useState<'batsman_end' | 'bowler_end'>('batsman_end');
  const [directThrow, setDirectThrow] = useState(true);

  const [creaseModalMode, setCreaseModalMode] = useState<
    'striker' | 'nonStriker' | 'bowler' | 'retireBowler' | 'swapBatter' | null
  >(null);
  const [swapOldKey, setSwapOldKey] = useState('');

  const [editBallTarget, setEditBallTarget] = useState<any | null>(null);
  const [editRuns, setEditRuns] = useState('0');
  const [editExtraType, setEditExtraType] = useState<ExtraMode>('none');

  const [tossWinner, setTossWinner] = useState(match.team_a_id);
  const [tossDecision, setTossDecision] = useState<'bat' | 'bowl'>('bat');

  const [transferModalOpen, setTransferModalOpen] = useState(false);
  const [transferEmail, setTransferEmail] = useState('');

  const activeState = (matchData.inningsStates || []).find(
    (s: any) => s.innings_number === match.current_innings
  );

  const battingSquad = (matchData.squads || []).filter(
    (s: any) =>
      s.team_id === activeState?.batting_team_id &&
      (s.squad_role === 'playing_xi' || (s.squad_role === 'impact' && s.entered_as_impact === 1))
  );
  const bowlingSquad = (matchData.squads || []).filter(
    (s: any) =>
      s.team_id === activeState?.bowling_team_id &&
      (s.squad_role === 'playing_xi' || (s.squad_role === 'impact' && s.entered_as_impact === 1))
  );
  const impactCandidates = (matchData.squads || []).filter(
    (s: any) => (s.squad_role === 'impact' || s.squad_role === 'sub') && s.entered_as_impact === 0
  );

  const strikerSquadObj = battingSquad.find((s: any) => s.player_key === crease?.striker?.playerKey);
  const strikerHand: 'right' | 'left' = strikerSquadObj?.batting_hand === 'left' ? 'left' : 'right';

  const submitBallFinal = async (payload: any) => {
    setBusy(true);
    try {
      await onScoreBall(payload);
      setExtraMode('none');
      setHalfCriss(false);
    } catch (err: any) {
      Alert.alert('Scoring Error', err.message || 'Could not record ball');
    } finally {
      setBusy(false);
    }
  };

  const handleRunPress = async (runs: number) => {
    if (busy) return;
    if (!crease?.striker || (isPro && !crease?.nonStriker) || !crease?.bowler) {
      Alert.alert(
        'Select Players',
        isPro
          ? 'Please select Striker, Non-Striker, and Current Bowler.'
          : 'Please select Striker and Current Bowler (Non-Striker is optional in Gully).'
      );
      return;
    }

    let payload: any = {
      runsScored: runs,
      extraType: 'none',
      extraRuns: 0,
      isWicket: false,
      wicketType: 'none',
      halfCriss,
    };
    let label = `${runs} Run${runs === 1 ? '' : 's'}`;

    if (extraMode === 'wide') {
      payload = { ...payload, runsScored: 0, extraType: 'wide', extraRuns: 1 + runs };
      label = runs > 0 ? `Wide + ${runs}` : 'Wide';
    } else if (extraMode === 'noball') {
      payload = { ...payload, runsScored: runs, extraType: 'noball', extraRuns: 1 };
      label = runs > 0 ? `No Ball + ${runs}` : 'No Ball';
    } else if (extraMode === 'bye' || extraMode === 'legbye') {
      const byeCount = Math.max(1, runs);
      payload = { ...payload, runsScored: 0, extraType: extraMode, extraRuns: byeCount };
      label = `${extraMode === 'legbye' ? 'Leg Bye' : 'Bye'} + ${byeCount}`;
    }

    if (isPro && extraMode !== 'wide') {
      setPendingProBall({ label, payload });
      return;
    }

    await submitBallFinal(payload);
  };

  const handleConfirmOut = async () => {
    if (outType === 'caught' && !outFielderKey && !outFielderName.trim()) {
      Alert.alert('Fielder Required', 'Select or enter the fielder name.');
      return;
    }
    if (outType === 'run_out' && !outFielderKey && !outFielderName.trim()) {
      Alert.alert('Fielder Required', 'Select or enter the fielder name.');
      return;
    }

    const fObj = bowlingSquad.find((s: any) => s.player_key === outFielderKey);
    const aObj = bowlingSquad.find((s: any) => s.player_key === outAssistKey);

    const payload = {
      runsScored: 0,
      extraType: extraMode === 'noball' || extraMode === 'wide' ? extraMode : 'none',
      extraRuns: extraMode === 'noball' || extraMode === 'wide' ? 1 : 0,
      isWicket: true,
      wicketType: outType,
      dismissedKey: outDismissedKey || crease?.striker?.playerKey,
      fielderKey: outFielderKey,
      fielderName: fObj?.formattedName || outFielderName.trim(),
      assistFielderKey: outAssistKey,
      assistFielderName: aObj?.formattedName || '',
      runoutEnd: outType === 'run_out' ? runoutEnd : 'none',
      directThrow: outType === 'run_out' ? directThrow : false,
      halfCriss,
    };

    setOutModalVisible(false);
    if (isPro && (outType === 'caught' || outType === 'run_out')) {
      setPendingProBall({ label: `OUT (${outType.replace('_', ' ')})`, payload });
      return;
    }
    await submitBallFinal(payload);
  };

  if (match.status === 'upcoming') {
    return (
      <View style={styles.tossContainer}>
        <Text style={styles.tossTitle}>Match Toss</Text>
        <Text style={styles.tossSub}>{match.title}</Text>
        <Text style={styles.tossLabel}>Toss Won By</Text>
        <View style={styles.tossRow}>
          {[matchData.teamA, matchData.teamB].map((t: any) => (
            <TouchableOpacity
              key={t.id}
              style={[styles.tossBtn, tossWinner === t.id && styles.tossBtnActive]}
              onPress={() => setTossWinner(t.id)}
            >
              <Text style={styles.tossBtnText}>{t.name}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <Text style={styles.tossLabel}>Elected To</Text>
        <View style={styles.tossRow}>
          {(['bat', 'bowl'] as const).map((dec) => (
            <TouchableOpacity
              key={dec}
              style={[styles.tossBtn, tossDecision === dec && styles.tossBtnActive]}
              onPress={() => setTossDecision(dec)}
            >
              <Text style={styles.tossBtnText}>{dec.toUpperCase()}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <TouchableOpacity
          style={styles.startMatchBtn}
          onPress={() => onStartToss(tossWinner, tossDecision)}
        >
          <Text style={styles.startMatchBtnText}>Start Match</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const latestOverBalls = currentInn?.oversSummary?.[0]?.balls || [];

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{ paddingBottom: Math.max(insets.bottom + 24, 36) }}
    >
      {/* TOP LIVE SCORE HUD */}
      <View style={styles.hudCard}>
        <View style={styles.hudRow}>
          <Text style={styles.hudTeamScore}>
            {matchData.teamA.short_name}:{' '}
            {inn1 && inn1.battingTeamId === matchData.teamA.id
              ? `${inn1.totalRuns}/${inn1.wickets}(${inn1.overs})`
              : inn2 && inn2.battingTeamId === matchData.teamA.id
              ? `${inn2.totalRuns}/${inn2.wickets}(${inn2.overs})`
              : 'Yet to bat'}
          </Text>
          <View style={styles.formatBadge}>
            <Text style={styles.formatBadgeText}>{isPro ? 'PRO' : 'GULLY'}</Text>
          </View>
          <Text style={styles.hudTeamScore}>
            {matchData.teamB.short_name}:{' '}
            {inn1 && inn1.battingTeamId === matchData.teamB.id
              ? `${inn1.totalRuns}/${inn1.wickets}(${inn1.overs})`
              : inn2 && inn2.battingTeamId === matchData.teamB.id
              ? `${inn2.totalRuns}/${inn2.wickets}(${inn2.overs})`
              : 'Yet to bat'}
          </Text>
        </View>

        <View style={styles.hudDivider} />

        {/* Batters & Bowlers */}
        <View style={styles.hudRow}>
          <TouchableOpacity style={{ flex: 1 }} onPress={() => setCreaseModalMode('striker')}>
            <Text style={styles.hudPlayerText}>
              {crease?.striker
                ? `${crease.striker.name}: ${crease.striker.runs}(${crease.striker.balls}) *`
                : '+ Striker *'}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity style={{ flex: 1, alignItems: 'flex-end' }} onPress={() => setCreaseModalMode('bowler')}>
            <Text style={styles.hudPlayerText}>
              {crease?.bowler
                ? `${crease.bowler.name}: ${crease.bowler.runs}/${crease.bowler.wickets}(${crease.bowler.overs}) *`
                : '+ Bowler *'}
            </Text>
          </TouchableOpacity>
        </View>

        <View style={[styles.hudRow, { marginTop: 6 }]}>
          <TouchableOpacity style={{ flex: 1 }} onPress={() => setCreaseModalMode('nonStriker')}>
            <Text style={styles.hudMutedText}>
              {crease?.nonStriker
                ? `${crease.nonStriker.name}: ${crease.nonStriker.runs}(${crease.nonStriker.balls})`
                : isPro
                ? '+ Non-Striker'
                : '+ Non-Striker (Optional / Solo)'}
            </Text>
          </TouchableOpacity>
          <View style={{ flex: 1, alignItems: 'flex-end' }}>
            <Text style={styles.hudMutedText}>
              {crease?.lastBowler
                ? `${crease.lastBowler.name}: ${crease.lastBowler.runs}/${crease.lastBowler.wickets}(${crease.lastBowler.overs})`
                : 'Prev: —'}
            </Text>
          </View>
        </View>

        {/* Current Over Balls */}
        <View style={styles.overStrip}>
          <Text style={styles.overStripLabel}>Over: </Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {latestOverBalls.map((b: any) => (
              <TouchableOpacity
                key={b.id}
                style={[
                  styles.overPill,
                  b.isWicket && { backgroundColor: Colors.cbWicketRed },
                  b.isSix && { backgroundColor: Colors.cbSixPurple },
                  b.isFour && { backgroundColor: Colors.cbFourBlue },
                ]}
                onPress={() => {
                  setEditBallTarget(b);
                  setEditRuns(String(b.runs));
                  setEditExtraType((b.extraType as ExtraMode) || 'none');
                }}
              >
                <Text style={styles.overPillText}>{b.label}</Text>
              </TouchableOpacity>
            ))}
            {latestOverBalls.length === 0 && (
              <Text style={{ color: Colors.scorerMuted, fontSize: 12 }}>New Over</Text>
            )}
          </ScrollView>
        </View>
      </View>

      {/* ACTIVE EXTRA / HALF-CROSS BANNER */}
      {(extraMode !== 'none' || halfCriss) && (
        <Animated.View style={[styles.modeBanner, { opacity: modePulse }]}>
          <Text style={styles.modeBannerText}>
            {extraMode !== 'none' ? `${extraMode.toUpperCase()} + Tap Runs` : ''}
            {extraMode !== 'none' && halfCriss ? '  •  ' : ''}
            {halfCriss ? 'Half Cross' : ''}
          </Text>
          <TouchableOpacity
            onPress={() => {
              setExtraMode('none');
              setHalfCriss(false);
            }}
          >
            <Text style={styles.modeClearText}>CLEAR</Text>
          </TouchableOpacity>
        </Animated.View>
      )}

      {/* CIRCULAR SCORING PAD */}
      <View style={styles.gridWrap}>
        {/* Row 1: 0, 1, 2 */}
        <View style={styles.circleRow}>
          {[0, 1, 2].map((n) => (
            <TouchableOpacity key={n} style={styles.circleBtn} onPress={() => handleRunPress(n)}>
              <Text style={styles.circleBtnText}>{n}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Row 2: 4, 6 */}
        <View style={[styles.circleRow, { gap: 48 }]}>
          <TouchableOpacity style={[styles.circleBtn, styles.circleBtnFour]} onPress={() => handleRunPress(4)}>
            <Text style={styles.circleBtnText}>4</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.circleBtn, styles.circleBtnSix]} onPress={() => handleRunPress(6)}>
            <Text style={styles.circleBtnText}>6</Text>
          </TouchableOpacity>
        </View>

        {/* Row 3: 3, OUT, 5 */}
        <View style={styles.circleRow}>
          <TouchableOpacity style={styles.circleBtn} onPress={() => handleRunPress(3)}>
            <Text style={styles.circleBtnText}>3</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.circleBtn, styles.circleBtnOut]}
            onPress={() => {
              setOutDismissedKey(crease?.striker?.playerKey || '');
              setOutModalVisible(true);
            }}
          >
            <Text style={styles.circleBtnText}>OUT</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.circleBtn} onPress={() => handleRunPress(5)}>
            <Text style={styles.circleBtnText}>5</Text>
          </TouchableOpacity>
        </View>

        {/* Row 4: Byes, Wide, No Ball */}
        <View style={styles.circleRow}>
          <TouchableOpacity
            style={[styles.circleBtn, extraMode === 'bye' && styles.circleBtnSelected]}
            onPress={() => setExtraMode(extraMode === 'bye' ? 'none' : 'bye')}
          >
            <Text style={styles.circleBtnSmall}>Byes</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.circleBtn, extraMode === 'wide' && styles.circleBtnSelected]}
            onPress={() => setExtraMode(extraMode === 'wide' ? 'none' : 'wide')}
          >
            <Text style={styles.circleBtnSmall}>Wide</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.circleBtn, extraMode === 'noball' && styles.circleBtnSelected]}
            onPress={() => setExtraMode(extraMode === 'noball' ? 'none' : 'noball')}
          >
            <Text style={styles.circleBtnSmall}>No{'\n'}Ball</Text>
          </TouchableOpacity>
        </View>

        {/* Bottom Utility Pills */}
        <View style={styles.bottomUtilityRow}>
          <TouchableOpacity
            style={[styles.utilPill, extraMode === 'legbye' && styles.utilPillActive]}
            onPress={() => setExtraMode(extraMode === 'legbye' ? 'none' : 'legbye')}
          >
            <Text style={styles.utilPillText}>Leg Byes</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.utilPill, halfCriss && styles.utilPillActive]}
            onPress={() => setHalfCriss(!halfCriss)}
          >
            <Text style={styles.utilPillText}>Half Cross {halfCriss ? '✓' : ''}</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* MATCH CONTROLS */}
      <View style={styles.controlsCard}>
        <View style={styles.controlsGrid}>
          <TouchableOpacity style={styles.ctrlBtnDanger} onPress={onUndoBall}>
            <Text style={styles.ctrlBtnText}>Undo</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.ctrlBtn}
            onPress={() => {
              setSwapOldKey(crease?.striker?.playerKey || '');
              setCreaseModalMode('swapBatter');
            }}
          >
            <Text style={styles.ctrlBtnText}>Change Batter</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.ctrlBtn} onPress={() => setCreaseModalMode('bowler')}>
            <Text style={styles.ctrlBtnText}>Change Bowler</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.ctrlBtn}
            onPress={() => {
              if (!crease?.bowler) {
                Alert.alert('No Active Bowler', 'Select the current bowler first.');
                return;
              }
              setCreaseModalMode('retireBowler');
            }}
          >
            <Text style={styles.ctrlBtnText}>Bowler Retired Hurt</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.ctrlBtn} onPress={() => setTransferModalOpen(true)}>
            <Text style={styles.ctrlBtnText}>Transfer Scorer</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.ctrlBtnGreen} onPress={onEndInnings}>
            <Text style={styles.ctrlBtnText}>
              {match.current_innings === 1 ? 'End Innings' : 'Finish Match'}
            </Text>
          </TouchableOpacity>
        </View>

        {impactCandidates.length > 0 && (
          <View style={{ marginTop: 10 }}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              {impactCandidates.map((ic: any) => (
                <TouchableOpacity
                  key={ic.id}
                  style={styles.impactChip}
                  onPress={() => onActivateImpact(ic.team_id, ic.player_key)}
                >
                  <Text style={styles.impactChipText}>+ Impact: {ic.formattedName}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        )}
      </View>

      {/* PRO OUTFIELD TAP MODAL */}
      <OutfieldMapModal
        visible={Boolean(pendingProBall)}
        battingHand={strikerHand}
        strikerName={crease?.striker?.name || 'Batter'}
        pendingRunLabel={pendingProBall?.label || ''}
        onSelectZone={async (zone, x, y) => {
          if (!pendingProBall) return;
          const p = { ...pendingProBall.payload, outfieldZone: zone, outfieldX: x, outfieldY: y };
          setPendingProBall(null);
          await submitBallFinal(p);
        }}
        onUndoRun={() => setPendingProBall(null)}
      />

      {/* OUT MODAL */}
      <Modal visible={outModalVisible} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Wicket</Text>
            <View style={styles.outTypesWrap}>
              {(
                [
                  ['bowled', 'Bowled'],
                  ['lbw', 'LBW'],
                  ['stumped', 'Stumped'],
                  ['caught', 'Catch'],
                  ['run_out', 'Run Out'],
                  ['hit_wicket', 'Hit Wicket'],
                  ['retired_hurt', 'Retired Hurt'],
                  ['retired_declared', 'Retired Out'],
                ] as const
              ).map(([k, lbl]) => (
                <TouchableOpacity
                  key={k}
                  style={[styles.outChip, outType === k && styles.outChipActive]}
                  onPress={() => setOutType(k)}
                >
                  <Text style={styles.outChipText}>{lbl}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.modalLabel}>Batter Out</Text>
            <View style={styles.outTypesWrap}>
              {[crease?.striker, crease?.nonStriker].filter(Boolean).map((b: any) => (
                <TouchableOpacity
                  key={b.playerKey}
                  style={[styles.outChip, outDismissedKey === b.playerKey && styles.outChipActive]}
                  onPress={() => setOutDismissedKey(b.playerKey)}
                >
                  <Text style={styles.outChipText}>{b.name}</Text>
                </TouchableOpacity>
              ))}
            </View>

            {(outType === 'caught' || outType === 'stumped' || outType === 'run_out') && (
              <>
                <Text style={styles.modalLabel}>Fielder / WK</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ maxHeight: 40, marginBottom: 8 }}>
                  {bowlingSquad.map((f: any) => (
                    <TouchableOpacity
                      key={f.player_key}
                      style={[styles.outChip, { marginRight: 6 }, outFielderKey === f.player_key && styles.outChipActive]}
                      onPress={() => {
                        setOutFielderKey(f.player_key);
                        setOutFielderName(f.formattedName);
                      }}
                    >
                      <Text style={styles.outChipText}>{f.formattedName}</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
                <TextInput
                  style={styles.modalInput}
                  placeholder="Fielder name"
                  placeholderTextColor="#6B7280"
                  value={outFielderName}
                  onChangeText={(v) => {
                    setOutFielderName(v);
                    setOutFielderKey('');
                  }}
                />
              </>
            )}

            {outType === 'run_out' && (
              <>
                <Text style={styles.modalLabel}>End</Text>
                <View style={styles.outTypesWrap}>
                  <TouchableOpacity
                    style={[styles.outChip, runoutEnd === 'batsman_end' && styles.outChipActive]}
                    onPress={() => setRunoutEnd('batsman_end')}
                  >
                    <Text style={styles.outChipText}>Batsman End</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.outChip, runoutEnd === 'bowler_end' && styles.outChipActive]}
                    onPress={() => setRunoutEnd('bowler_end')}
                  >
                    <Text style={styles.outChipText}>Bowler End</Text>
                  </TouchableOpacity>
                </View>

                <Text style={styles.modalLabel}>Direct Throw</Text>
                <View style={styles.outTypesWrap}>
                  <TouchableOpacity
                    style={[styles.outChip, directThrow && styles.outChipActive]}
                    onPress={() => setDirectThrow(true)}
                  >
                    <Text style={styles.outChipText}>Yes</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.outChip, !directThrow && styles.outChipActive]}
                    onPress={() => setDirectThrow(false)}
                  >
                    <Text style={styles.outChipText}>No</Text>
                  </TouchableOpacity>
                </View>

                {!directThrow && (
                  <>
                    <Text style={styles.modalLabel}>Assist Fielder</Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ maxHeight: 40 }}>
                      {bowlingSquad.map((f: any) => (
                        <TouchableOpacity
                          key={f.player_key}
                          style={[styles.outChip, { marginRight: 6 }, outAssistKey === f.player_key && styles.outChipActive]}
                          onPress={() => setOutAssistKey(outAssistKey === f.player_key ? '' : f.player_key)}
                        >
                          <Text style={styles.outChipText}>{f.formattedName}</Text>
                        </TouchableOpacity>
                      ))}
                    </ScrollView>
                  </>
                )}
              </>
            )}

            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.modalCancelBtn} onPress={() => setOutModalVisible(false)}>
                <Text style={styles.ctrlBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.modalConfirmBtn} onPress={handleConfirmOut}>
                <Text style={styles.ctrlBtnText}>Confirm Out</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* CREASE / SWAP BATTER / BOWLER RETIRED MODAL */}
      <Modal visible={Boolean(creaseModalMode)} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>
              {creaseModalMode === 'striker'
                ? 'Select Striker'
                : creaseModalMode === 'nonStriker'
                ? isPro
                  ? 'Select Non-Striker'
                  : 'Select Non-Striker (Optional in Gully)'
                : creaseModalMode === 'bowler'
                ? 'Select Bowler'
                : creaseModalMode === 'retireBowler'
                ? 'Bowler Retired Hurt'
                : 'Select Correct Batter'}
            </Text>
            {creaseModalMode === 'retireBowler' ? (
              <Text style={styles.modalLabel}>
                Pick a teammate to bowl the remaining balls of this over.
              </Text>
            ) : null}
            <ScrollView style={{ maxHeight: 300 }}>
              {creaseModalMode === 'nonStriker' && !isPro && crease?.nonStriker ? (
                <TouchableOpacity
                  style={[styles.playerPickRow, { backgroundColor: '#1E293B', paddingHorizontal: 8, borderRadius: 8 }]}
                  onPress={async () => {
                    setCreaseModalMode(null);
                    await onSetCrease({ nonStrikerKey: '' });
                  }}
                >
                  <Text style={[styles.playerPickName, { color: '#34D399' }]}>
                    Solo Batter Mode (No Non-Striker)
                  </Text>
                  <Text style={styles.playerPickMeta}>Gully</Text>
                </TouchableOpacity>
              ) : null}
              {(creaseModalMode === 'bowler' || creaseModalMode === 'retireBowler' ? bowlingSquad : battingSquad)
                .filter((p: any) => {
                  if (creaseModalMode === 'retireBowler') return p.player_key !== crease?.bowler?.playerKey;
                  if (creaseModalMode === 'striker') return p.player_key !== crease?.nonStriker?.playerKey;
                  if (creaseModalMode === 'nonStriker') return p.player_key !== crease?.striker?.playerKey;
                  return true;
                })
                .map((p: any) => (
                  <TouchableOpacity
                    key={p.player_key}
                    style={styles.playerPickRow}
                    onPress={async () => {
                      const mode = creaseModalMode;
                      setCreaseModalMode(null);
                      try {
                        if (mode === 'striker') await onSetCrease({ strikerKey: p.player_key });
                        else if (mode === 'nonStriker') await onSetCrease({ nonStrikerKey: p.player_key });
                        else if (mode === 'bowler') await onSetCrease({ bowlerKey: p.player_key });
                        else if (mode === 'retireBowler') await onBowlerRetiredHurt(p.player_key);
                        else if (mode === 'swapBatter' && swapOldKey) await onSwapBatter(swapOldKey, p.player_key);
                      } catch (err: any) {
                        Alert.alert('Update Failed', err.message || 'Could not update player');
                      }
                    }}
                  >
                    <Text style={styles.playerPickName}>{p.formattedName}</Text>
                    <Text style={styles.playerPickMeta}>
                      {p.playing_role} • {p.batting_hand.toUpperCase()}
                    </Text>
                  </TouchableOpacity>
                ))}
            </ScrollView>
            <TouchableOpacity style={[styles.modalCancelBtn, { marginTop: 10 }]} onPress={() => setCreaseModalMode(null)}>
              <Text style={styles.ctrlBtnText}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* EDIT BALL MODAL */}
      <Modal visible={Boolean(editBallTarget)} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Edit Ball ({editBallTarget?.label})</Text>
            <Text style={styles.modalLabel}>Runs</Text>
            <TextInput
              style={styles.modalInput}
              keyboardType="numeric"
              value={editRuns}
              onChangeText={setEditRuns}
            />
            <Text style={styles.modalLabel}>Extra</Text>
            <View style={styles.outTypesWrap}>
              {(['none', 'wide', 'noball', 'bye', 'legbye'] as const).map((et) => (
                <TouchableOpacity
                  key={et}
                  style={[styles.outChip, editExtraType === et && styles.outChipActive]}
                  onPress={() => setEditExtraType(et)}
                >
                  <Text style={styles.outChipText}>{et}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.modalCancelBtn} onPress={() => setEditBallTarget(null)}>
                <Text style={styles.ctrlBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.modalConfirmBtn}
                onPress={async () => {
                  const r = Number(editRuns) || 0;
                  await onEditBall(editBallTarget.id, {
                    runsScored: editExtraType === 'none' || editExtraType === 'noball' ? r : 0,
                    extraType: editExtraType,
                    extraRuns: editExtraType === 'none' ? 0 : Math.max(1, r),
                  });
                  setEditBallTarget(null);
                }}
              >
                <Text style={styles.ctrlBtnText}>Save</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* TRANSFER SCORER MODAL */}
      <Modal visible={transferModalOpen} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Transfer Scorer</Text>
            <Text style={styles.modalLabel}>Scorer Email ID</Text>
            <TextInput
              style={styles.modalInput}
              placeholder="scorer@gmail.com"
              placeholderTextColor="#6B7280"
              keyboardType="email-address"
              autoCapitalize="none"
              value={transferEmail}
              onChangeText={setTransferEmail}
            />
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.modalCancelBtn} onPress={() => setTransferModalOpen(false)}>
                <Text style={styles.ctrlBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.modalConfirmBtn}
                onPress={async () => {
                  await onTransferScorer(transferEmail);
                  setTransferEmail('');
                  setTransferModalOpen(false);
                }}
              >
                <Text style={styles.ctrlBtnText}>Transfer</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.scorerBg },
  hudCard: {
    margin: 12,
    backgroundColor: Colors.scorerCard,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: Colors.scorerBorder,
  },
  hudRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  hudTeamScore: { color: '#FFFFFF', fontSize: 13.5, fontWeight: '700' },
  formatBadge: { backgroundColor: '#1E293B', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10 },
  formatBadgeText: { color: '#34D399', fontSize: 10, fontWeight: '800' },
  hudDivider: { height: 1, backgroundColor: Colors.scorerBorder, marginVertical: 10 },
  hudPlayerText: { color: '#F9FAFB', fontSize: 12.5, fontWeight: '600' },
  hudMutedText: { color: Colors.scorerMuted, fontSize: 12 },
  overStrip: { flexDirection: 'row', alignItems: 'center', marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: Colors.scorerBorder },
  overStripLabel: { color: Colors.scorerMuted, fontSize: 12, fontWeight: '600', marginRight: 6 },
  overPill: {
    backgroundColor: '#2A303B',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 12,
  },
  overPillText: { color: '#FFFFFF', fontSize: 11.5, fontWeight: '700' },
  modeBanner: {
    marginHorizontal: 12,
    marginBottom: 10,
    backgroundColor: '#065F46',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  modeBannerText: { color: '#ECFDF5', fontSize: 12, fontWeight: '700', flex: 1 },
  modeClearText: { color: '#FDE68A', fontSize: 12, fontWeight: '800', marginLeft: 8 },
  gridWrap: { paddingHorizontal: 18, paddingTop: 10, gap: 18, alignItems: 'center' },
  circleRow: { flexDirection: 'row', justifyContent: 'center', gap: 32 },
  circleBtn: {
    width: 68,
    height: 68,
    borderRadius: 34,
    borderWidth: 1.5,
    borderColor: '#D1D5DB',
    backgroundColor: Colors.scorerButton,
    justifyContent: 'center',
    alignItems: 'center',
  },
  circleBtnFour: { borderColor: Colors.cbFourBlue, backgroundColor: '#102A43' },
  circleBtnSix: { borderColor: Colors.cbSixPurple, backgroundColor: '#2E1049' },
  circleBtnOut: { borderColor: Colors.cbWicketRed, backgroundColor: '#450A0A' },
  circleBtnSelected: { borderColor: '#34D399', backgroundColor: '#065F46', borderWidth: 2.5 },
  circleBtnText: { color: '#FFFFFF', fontSize: 18, fontWeight: '700' },
  circleBtnSmall: { color: '#FFFFFF', fontSize: 13, fontWeight: '700', textAlign: 'center' },
  bottomUtilityRow: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 6,
  },
  utilPill: {
    backgroundColor: '#1F2937',
    borderWidth: 1,
    borderColor: '#4B5563',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 18,
  },
  utilPillActive: { backgroundColor: Colors.cbGreen, borderColor: '#34D399' },
  utilPillText: { color: '#F3F4F6', fontSize: 12.5, fontWeight: '700' },
  controlsCard: {
    margin: 12,
    marginTop: 22,
    backgroundColor: Colors.scorerCard,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: Colors.scorerBorder,
  },
  controlsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  ctrlBtn: { backgroundColor: '#262C36', paddingHorizontal: 12, paddingVertical: 9, borderRadius: 8 },
  ctrlBtnDanger: { backgroundColor: '#7F1D1D', paddingHorizontal: 12, paddingVertical: 9, borderRadius: 8 },
  ctrlBtnGreen: { backgroundColor: Colors.cbGreen, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 8 },
  ctrlBtnText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  impactChip: { backgroundColor: '#1E3A8A', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 14 },
  impactChipText: { color: '#DBEAFE', fontSize: 11.5, fontWeight: '600' },
  tossContainer: { flex: 1, backgroundColor: Colors.scorerBg, padding: 20, justifyContent: 'center' },
  tossTitle: { color: '#FFFFFF', fontSize: 22, fontWeight: '800', textAlign: 'center' },
  tossSub: { color: Colors.scorerMuted, fontSize: 13, textAlign: 'center', marginTop: 4, marginBottom: 20 },
  tossLabel: { color: '#E5E7EB', fontSize: 14, fontWeight: '700', marginBottom: 8, marginTop: 12 },
  tossRow: { flexDirection: 'row', gap: 10 },
  tossBtn: {
    flex: 1,
    padding: 14,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.scorerBorder,
    backgroundColor: Colors.scorerCard,
    alignItems: 'center',
  },
  tossBtnActive: { borderColor: '#34D399', backgroundColor: '#064E3B' },
  tossBtnText: { color: '#FFFFFF', fontWeight: '700' },
  startMatchBtn: {
    marginTop: 26,
    backgroundColor: Colors.cbGreen,
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: 'center',
  },
  startMatchBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    justifyContent: 'center',
    padding: 16,
  },
  modalCard: {
    backgroundColor: Colors.scorerCard,
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: Colors.scorerBorder,
    maxHeight: '86%',
    maxWidth: 460,
    width: '100%',
    alignSelf: 'center',
  },
  modalTitle: { color: '#FFFFFF', fontSize: 16, fontWeight: '800', marginBottom: 10 },
  modalLabel: { color: Colors.scorerMuted, fontSize: 12, marginTop: 8, marginBottom: 6 },
  outTypesWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  outChip: {
    backgroundColor: '#252B36',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#374151',
  },
  outChipActive: { backgroundColor: Colors.cbGreen, borderColor: '#34D399' },
  outChipText: { color: '#FFFFFF', fontSize: 12, fontWeight: '600' },
  modalInput: {
    backgroundColor: '#0D0F12',
    borderWidth: 1,
    borderColor: '#374151',
    borderRadius: 8,
    color: '#FFFFFF',
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginTop: 4,
  },
  modalActions: { flexDirection: 'row', gap: 10, marginTop: 14 },
  modalCancelBtn: {
    flex: 1,
    backgroundColor: '#374151',
    paddingVertical: 11,
    borderRadius: 8,
    alignItems: 'center',
  },
  modalConfirmBtn: {
    flex: 1,
    backgroundColor: Colors.cbGreen,
    paddingVertical: 11,
    borderRadius: 8,
    alignItems: 'center',
  },
  playerPickRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: '#252B36',
  },
  playerPickName: { color: '#FFFFFF', fontSize: 14, fontWeight: '600' },
  playerPickMeta: { color: Colors.scorerMuted, fontSize: 12 },
});
