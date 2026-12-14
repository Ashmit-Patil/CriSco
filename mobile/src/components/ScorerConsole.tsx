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
import { Ionicons } from '@expo/vector-icons';
import { apiRequest } from '../services/api';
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
  onSaveSquadMember?: (payload: any) => Promise<void>;
  onRemoveSquadMember?: (teamId: string, playerKey: string) => Promise<void>;
  onFollowOnDecision?: (enforce: boolean) => Promise<void>;
  onResolveTie?: (decision: 'super_over' | 'declare_tie') => Promise<void>;
  onFinishResult?: (outcome: 'draw' | 'nr') => Promise<void>;
  onOpenMatchCenter?: () => void;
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
  onSaveSquadMember,
  onRemoveSquadMember,
  onFollowOnDecision,
  onResolveTie,
  onFinishResult,
  onOpenMatchCenter,
  onTransferScorer,
  onStartToss,
}: ScorerConsoleProps) {
  const match = matchData.match;
  const insets = useSafeAreaInsets();
  const isPro = match.format === 'pro';
  const isTest = match.match_type === 'test';
  const isSuperOver = Number(match.current_innings) >= 101;
  const innings = matchData.innings || [];
  const superOvers = matchData.superOvers || [];
  const allInnings = [...innings, ...superOvers];
  const inn1 = innings[0];
  const inn2 = innings[1];
  const currentInn =
    allInnings.find((i: any) => i.inningsNumber === match.current_innings) || inn1;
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
  const [outRuns, setOutRuns] = useState(0);
  const [outExtraMode, setOutExtraMode] = useState<ExtraMode>('none');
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

  // Pre-Toss Squads & Lineup Builder State
  const [preStep, setPreStep] = useState<'lineups' | 'toss'>('lineups');
  const [lineupTeamId, setLineupTeamId] = useState(match.team_a_id);
  const [addSquadOpen, setAddSquadOpen] = useState(false);
  const [sqEmail, setSqEmail] = useState('');
  const [sqName, setSqName] = useState('');
  const [sqRole, setSqRole] = useState('Batter');
  const [sqBatHand, setSqBatHand] = useState<'right' | 'left'>('right');
  const [sqBowlArm, setSqBowlArm] = useState<'right' | 'left'>('right');
  const [sqSquadRole, setSqSquadRole] = useState<'playing_xi' | 'sub'>('playing_xi');
  const [sqMatchedUser, setSqMatchedUser] = useState<any | null>(null);

  useEffect(() => {
    if (!addSquadOpen) return;
    const trimmed = sqEmail.trim();
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setSqMatchedUser(null);
      return;
    }
    let cancelled = false;
    const t = setTimeout(async () => {
      try {
        const res = await apiRequest<{ found: boolean; user: any | null }>(
          `/api/users/lookup?email=${encodeURIComponent(trimmed)}`
        );
        if (cancelled) return;
        if (res.found && res.user) {
          setSqMatchedUser(res.user);
          setSqName(res.user.name || '');
          setSqRole(res.user.playing_role || 'Batter');
          setSqBatHand(res.user.batting_hand === 'left' ? 'left' : 'right');
          setSqBowlArm(res.user.bowling_arm === 'left' ? 'left' : 'right');
        } else {
          setSqMatchedUser(null);
        }
      } catch {
        if (!cancelled) setSqMatchedUser(null);
      }
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [sqEmail, addSquadOpen]);

  const [transferModalOpen, setTransferModalOpen] = useState(false);
  const [transferEmail, setTransferEmail] = useState('');

  const activeState = (matchData.inningsStates || []).find(
    (s: any) => s.innings_number === match.current_innings
  );

  const battingSquad = (matchData.squads || []).filter(
    (s: any) =>
      s.team_id === activeState?.batting_team_id &&
      (s.squad_role === 'playing_xi' || s.entered_as_impact === 1)
  );
  const bowlingSquad = (matchData.squads || []).filter(
    (s: any) =>
      s.team_id === activeState?.bowling_team_id &&
      (s.squad_role === 'playing_xi' || s.entered_as_impact === 1)
  );
  // Subs can act as both Impact Player AND Substitute Fielder
  const bowlingFielders = (matchData.squads || []).filter(
    (s: any) =>
      s.team_id === activeState?.bowling_team_id &&
      (s.squad_role === 'playing_xi' || s.squad_role === 'sub' || s.entered_as_impact === 1)
  );
  const impactCandidates = (matchData.squads || []).filter(
    (s: any) =>
      (s.squad_role === 'impact' || s.squad_role === 'sub') && s.entered_as_impact === 0
  );
  const dismissedKeys = new Set(
    (currentInn?.batters || []).filter((b: any) => b.isOut).map((b: any) => b.playerKey)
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

    const fObj = bowlingFielders.find((s: any) => s.player_key === outFielderKey);
    const aObj = bowlingFielders.find((s: any) => s.player_key === outAssistKey);

    const activeOutRuns = outType === 'run_out' ? Math.max(0, outRuns) : 0;
    const effectiveExtra: ExtraMode =
      outType === 'run_out'
        ? outExtraMode
        : outExtraMode === 'noball' || outExtraMode === 'wide'
        ? outExtraMode
        : 'none';

    let runsScored = 0;
    let extraRuns = 0;
    if (effectiveExtra === 'wide') {
      extraRuns = 1 + activeOutRuns;
    } else if (effectiveExtra === 'noball') {
      runsScored = activeOutRuns;
      extraRuns = 1;
    } else if (effectiveExtra === 'bye' || effectiveExtra === 'legbye') {
      extraRuns = Math.max(1, activeOutRuns);
    } else {
      runsScored = activeOutRuns;
    }

    const payload = {
      runsScored,
      extraType: effectiveExtra,
      extraRuns,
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

    const runSummary =
      outType === 'run_out' && (runsScored > 0 || extraRuns > 0)
        ? `${effectiveExtra !== 'none' ? `${effectiveExtra.toUpperCase()} ` : ''}${
            runsScored || extraRuns
          } + Run Out`
        : `OUT (${outType.replace('_', ' ')})`;

    setOutModalVisible(false);
    setOutRuns(0);
    if (isPro && (outType === 'caught' || outType === 'run_out')) {
      setPendingProBall({ label: runSummary, payload });
      return;
    }
    await submitBallFinal(payload);
  };

  if (match.status === 'upcoming') {
    const teamAPlaying = (matchData.squads || []).filter(
      (s: any) => s.team_id === match.team_a_id && s.squad_role === 'playing_xi'
    ).length;
    const teamBPlaying = (matchData.squads || []).filter(
      (s: any) => s.team_id === match.team_b_id && s.squad_role === 'playing_xi'
    ).length;
    const teamASubs = (matchData.squads || []).filter(
      (s: any) => s.team_id === match.team_a_id && (s.squad_role === 'sub' || s.squad_role === 'impact')
    ).length;
    const teamBSubs = (matchData.squads || []).filter(
      (s: any) => s.team_id === match.team_b_id && (s.squad_role === 'sub' || s.squad_role === 'impact')
    ).length;
    const activeLineupPlayers = (matchData.squads || []).filter(
      (s: any) => s.team_id === lineupTeamId
    );
    const activeTeamObj = lineupTeamId === match.team_a_id ? matchData.teamA : matchData.teamB;

    return (
      <ScrollView
        style={styles.container}
        contentContainerStyle={{ padding: 14, paddingBottom: Math.max(insets.bottom + 24, 36) }}
      >
        <Text style={styles.tossTitle}>Pre-Match Setup</Text>
        <Text style={styles.tossSub}>
          {match.title} • {isTest ? 'Test Match (2 Inn/Side)' : `${match.overs_per_innings} Ov`}
        </Text>

        {/* Step Toggle: 1. Playing Squads & Subs  |  2. Toss */}
        <View style={styles.preStepRow}>
          <TouchableOpacity
            style={[styles.preStepBtn, preStep === 'lineups' && styles.preStepBtnActive]}
            onPress={() => setPreStep('lineups')}
          >
            <Text style={[styles.preStepText, preStep === 'lineups' && styles.preStepTextActive]}>
              1. Squads & Lineups
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.preStepBtn, preStep === 'toss' && styles.preStepBtnActive]}
            onPress={() => setPreStep('toss')}
          >
            <Text style={[styles.preStepText, preStep === 'toss' && styles.preStepTextActive]}>
              2. Toss & Start
            </Text>
          </TouchableOpacity>
        </View>

        {preStep === 'lineups' ? (
          <View>
            {/* Team A / Team B Switch */}
            <View style={styles.tossRow}>
              {[
                { tm: matchData.teamA, playing: teamAPlaying, subs: teamASubs },
                { tm: matchData.teamB, playing: teamBPlaying, subs: teamBSubs },
              ].map(({ tm, playing, subs }) => (
                <TouchableOpacity
                  key={tm.id}
                  style={[styles.tossBtn, lineupTeamId === tm.id && styles.tossBtnActive]}
                  onPress={() => setLineupTeamId(tm.id)}
                >
                  <Text style={styles.tossBtnText} numberOfLines={1}>
                    {tm.short_name}: {playing} Playing • {subs} Sub
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <View style={styles.lineupBanner}>
              <Text style={styles.lineupHint}>
                Set any number of Playing members (11 or custom) & Subs (Subs act as both Impact Player & Substitute Fielder).
              </Text>
            </View>

            {onSaveSquadMember && (
              <TouchableOpacity
                style={styles.addSquadBtn}
                onPress={() => {
                  setSqEmail('');
                  setSqName('');
                  setSqMatchedUser(null);
                  setSqSquadRole('playing_xi');
                  setAddSquadOpen(true);
                }}
              >
                <Ionicons name="person-add-outline" size={16} color="#FFFFFF" />
                <Text style={styles.addSquadBtnText}>+ Add Player to {activeTeamObj.short_name}</Text>
              </TouchableOpacity>
            )}

            {activeLineupPlayers.length === 0 ? (
              <View style={styles.hudCard}>
                <Text style={{ color: Colors.scorerMuted, textAlign: 'center', fontSize: 13 }}>
                  No players in {activeTeamObj.name} yet. Tap "+ Add Player" above to add squad members before the toss.
                </Text>
              </View>
            ) : (
              activeLineupPlayers.map((p: any) => (
                <View key={p.player_key} style={styles.lineupCard}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <View style={{ flex: 1, marginRight: 8 }}>
                      <Text style={styles.playerPickName}>
                        {p.formattedName}
                        {p.is_captain ? ' (c)' : ''}
                        {p.is_wk ? ' (wk)' : ''}
                      </Text>
                      <Text style={styles.playerPickMeta}>
                        {p.playing_role} • {p.batting_hand === 'left' ? 'LHB' : 'RHB'}
                      </Text>
                    </View>
                    {onRemoveSquadMember && (
                      <TouchableOpacity
                        style={{ padding: 6 }}
                        onPress={() => onRemoveSquadMember(lineupTeamId, p.player_key)}
                      >
                        <Ionicons name="trash-outline" size={17} color="#FCA5A5" />
                      </TouchableOpacity>
                    )}
                  </View>

                  <View style={styles.lineupRolesRow}>
                    {(
                      [
                        ['playing_xi', 'Playing'],
                        ['sub', 'Sub (Imp/Fld)'],
                        ['bench', 'Bench'],
                      ] as const
                    ).map(([roleKey, lbl]) => (
                      <TouchableOpacity
                        key={roleKey}
                        style={[
                          styles.roleToggleBtn,
                          p.squad_role === roleKey && styles.roleToggleBtnActive,
                        ]}
                        onPress={() =>
                          onSaveSquadMember?.({
                            teamId: lineupTeamId,
                            playerKey: p.player_key,
                            squadRole: roleKey,
                          })
                        }
                      >
                        <Text
                          style={[
                            styles.roleToggleText,
                            p.squad_role === roleKey && { color: '#FFFFFF', fontWeight: '800' },
                          ]}
                        >
                          {lbl}
                        </Text>
                      </TouchableOpacity>
                    ))}
                    <TouchableOpacity
                      style={[styles.roleToggleBtn, Boolean(p.is_captain) && styles.roleBadgeActive]}
                      onPress={() =>
                        onSaveSquadMember?.({
                          teamId: lineupTeamId,
                          playerKey: p.player_key,
                          isCaptain: !p.is_captain,
                        })
                      }
                    >
                      <Text style={styles.roleToggleText}>(c)</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.roleToggleBtn, Boolean(p.is_wk) && styles.roleBadgeActive]}
                      onPress={() =>
                        onSaveSquadMember?.({
                          teamId: lineupTeamId,
                          playerKey: p.player_key,
                          isWk: !p.is_wk,
                        })
                      }
                    >
                      <Text style={styles.roleToggleText}>(wk)</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ))
            )}

            <TouchableOpacity style={styles.startMatchBtn} onPress={() => setPreStep('toss')}>
              <Text style={styles.startMatchBtnText}>Proceed to Toss →</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View>
            <View style={styles.hudCard}>
              <Text style={styles.hudMutedText}>
                {matchData.teamA.short_name}: {teamAPlaying} Playing, {teamASubs} Sub/Impact  •{' '}
                {matchData.teamB.short_name}: {teamBPlaying} Playing, {teamBSubs} Sub/Impact
              </Text>
            </View>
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
              onPress={() => {
                if (teamAPlaying === 0 || teamBPlaying === 0) {
                  Alert.alert(
                    'Lineups Incomplete',
                    'Please add and select at least 1 Playing player for both teams first.'
                  );
                  setPreStep('lineups');
                  return;
                }
                onStartToss(tossWinner, tossDecision);
              }}
            >
              <Text style={styles.startMatchBtnText}>Start Match</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Inline Add Player Modal (Pre-Toss) */}
        <Modal visible={addSquadOpen} transparent animationType="slide">
          <View style={styles.modalOverlay}>
            <View style={styles.modalCard}>
              <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
                <Text style={styles.modalTitle}>Add Player to {activeTeamObj.name}</Text>
                <Text style={styles.modalLabel}>Email ID (registered players freeze roles)</Text>
                <TextInput
                  style={styles.modalInput}
                  placeholder="player@example.com (optional for guest)"
                  placeholderTextColor="#6B7280"
                  keyboardType="email-address"
                  autoCapitalize="none"
                  value={sqEmail}
                  onChangeText={setSqEmail}
                />
                {sqMatchedUser && (
                  <Text style={{ color: '#4ADE80', fontSize: 12, fontWeight: '700', marginTop: 6 }}>
                    Registered: {sqMatchedUser.name} ({sqMatchedUser.playing_role}) — Roles Locked
                  </Text>
                )}
                <Text style={styles.modalLabel}>
                  Player Name {sqMatchedUser ? '(auto-filled)' : '(unregistered guest #player)'}
                </Text>
                <TextInput
                  style={[styles.modalInput, sqMatchedUser && { opacity: 0.6 }]}
                  editable={!sqMatchedUser}
                  placeholder="Player Name"
                  placeholderTextColor="#6B7280"
                  value={sqName}
                  onChangeText={setSqName}
                />

                <Text style={styles.modalLabel}>Match Slot</Text>
                <View style={styles.outTypesWrap}>
                  <TouchableOpacity
                    style={[styles.outChip, sqSquadRole === 'playing_xi' && styles.outChipActive]}
                    onPress={() => setSqSquadRole('playing_xi')}
                  >
                    <Text style={styles.outChipText}>Playing</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.outChip, sqSquadRole === 'sub' && styles.outChipActive]}
                    onPress={() => setSqSquadRole('sub')}
                  >
                    <Text style={styles.outChipText}>Sub (Impact & Fielder)</Text>
                  </TouchableOpacity>
                </View>

                {!sqMatchedUser && (
                  <>
                    <Text style={styles.modalLabel}>Playing Role</Text>
                    <View style={styles.outTypesWrap}>
                      {['Batter', 'Bowler', 'Batting Allrounder', 'WK-Batter'].map((r) => (
                        <TouchableOpacity
                          key={r}
                          style={[styles.outChip, sqRole === r && styles.outChipActive]}
                          onPress={() => setSqRole(r)}
                        >
                          <Text style={styles.outChipText}>{r}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                    <Text style={styles.modalLabel}>Batting Hand / Bowling Arm</Text>
                    <View style={styles.outTypesWrap}>
                      {(['right', 'left'] as const).map((h) => (
                        <TouchableOpacity
                          key={`bat_${h}`}
                          style={[styles.outChip, sqBatHand === h && styles.outChipActive]}
                          onPress={() => setSqBatHand(h)}
                        >
                          <Text style={styles.outChipText}>{h === 'right' ? 'RHB' : 'LHB'}</Text>
                        </TouchableOpacity>
                      ))}
                      {(['right', 'left'] as const).map((a) => (
                        <TouchableOpacity
                          key={`bowl_${a}`}
                          style={[styles.outChip, sqBowlArm === a && styles.outChipActive]}
                          onPress={() => setSqBowlArm(a)}
                        >
                          <Text style={styles.outChipText}>{a === 'right' ? 'RA' : 'LA'} Bowl</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </>
                )}

                <View style={styles.modalActions}>
                  <TouchableOpacity style={styles.modalCancelBtn} onPress={() => setAddSquadOpen(false)}>
                    <Text style={styles.ctrlBtnText}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.modalConfirmBtn}
                    onPress={async () => {
                      if (!sqEmail.trim() && !sqName.trim()) {
                        Alert.alert('Required', 'Enter Email ID or player name.');
                        return;
                      }
                      try {
                        await onSaveSquadMember?.({
                          teamId: lineupTeamId,
                          email: sqEmail.trim() || undefined,
                          displayName: sqMatchedUser ? sqMatchedUser.name : sqName.trim(),
                          battingHand: sqMatchedUser ? sqMatchedUser.batting_hand : sqBatHand,
                          bowlingArm: sqMatchedUser ? sqMatchedUser.bowling_arm : sqBowlArm,
                          bowlingStyle: sqMatchedUser ? sqMatchedUser.bowling_style : 'Medium Fast',
                          playingRole: sqMatchedUser ? sqMatchedUser.playing_role : sqRole,
                          squadRole: sqSquadRole,
                          addToTeam: true,
                        });
                        setAddSquadOpen(false);
                      } catch (err: any) {
                        Alert.alert('Error', err.message || 'Could not add player');
                      }
                    }}
                  >
                    <Text style={styles.ctrlBtnText}>Add Player</Text>
                  </TouchableOpacity>
                </View>
              </ScrollView>
            </View>
          </View>
        </Modal>
      </ScrollView>
    );
  }

  const latestOverBalls = currentInn?.oversSummary?.[0]?.balls || [];

  const testSum = matchData.testSummary;
  const tiePending = Boolean(match.tie_decision_pending);
  const needsStriker = !crease?.striker;
  const needsNonStriker = isPro && !crease?.nonStriker;
  const needsBowler = !crease?.bowler;

  const formatHudTeamScore = (teamId: string) => {
    const teamInns = innings.filter((i: any) => i.battingTeamId === teamId);
    if (teamInns.length === 0) return 'Yet to bat';
    return teamInns.map((i: any) => `${i.totalRuns}/${i.wickets}(${i.overs})`).join(' & ');
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{ paddingBottom: Math.max(insets.bottom + 24, 36) }}
    >
      {/* TOP LIVE SCORE HUD */}
      <View style={styles.hudCard}>
        <View style={styles.hudRow}>
          <Text style={styles.hudTeamScore} numberOfLines={1}>
            {matchData.teamA.short_name}: {formatHudTeamScore(matchData.teamA.id)}
          </Text>
          <View style={styles.formatBadge}>
            <Text style={styles.formatBadgeText}>
              {isSuperOver
                ? 'SUPER OVER'
                : isTest
                ? `TEST • INN ${match.current_innings}`
                : isPro
                ? 'PRO'
                : 'GULLY'}
            </Text>
          </View>
          <Text style={styles.hudTeamScore} numberOfLines={1}>
            {matchData.teamB.short_name}: {formatHudTeamScore(matchData.teamB.id)}
          </Text>
        </View>

        {isSuperOver && superOvers.length > 0 && (
          <Text style={{ color: '#FDE68A', fontSize: 12, fontWeight: '700', marginTop: 6, textAlign: 'center' }}>
            SO: {superOvers.map((s: any) => `${s.battingTeamShort} ${s.totalRuns}/${s.wickets}(${s.overs})`).join(' vs ')}
            {matchData.target ? ` • Target ${matchData.target}` : ''}
          </Text>
        )}

        {!isSuperOver && matchData.target && match.status === 'live' ? (
          <Text style={{ color: '#4ADE80', fontSize: 12, fontWeight: '700', marginTop: 6, textAlign: 'center' }}>
            Target: {matchData.target} • Need {Math.max(0, matchData.target - (currentInn?.totalRuns || 0))} runs
          </Text>
        ) : null}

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

      {/* COMPLETED MATCH BANNER */}
      {match.status === 'completed' && (
        <View style={styles.decisionCard}>
          <Text style={styles.decisionTitle}>Match Completed</Text>
          <Text style={styles.decisionSub}>{match.result_text}</Text>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
            {onOpenMatchCenter && (
              <TouchableOpacity style={styles.ctrlBtnGreen} onPress={onOpenMatchCenter}>
                <Text style={styles.ctrlBtnText}>View Full Scorecard</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity style={styles.ctrlBtnDanger} onPress={onUndoBall}>
              <Text style={styles.ctrlBtnText}>Undo Last Ball</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* TIED MATCH / SUPER OVER DECISION */}
      {match.status === 'live' && tiePending && onResolveTie && (
        <View style={styles.decisionCard}>
          <Text style={styles.decisionTitle}>Scores Level — Match Tied!</Text>
          <Text style={styles.decisionSub}>
            Scorer / Host decision: continue with a Super Over or declare the match tied.
          </Text>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
            <TouchableOpacity style={[styles.ctrlBtnGreen, { flex: 1, alignItems: 'center' }]} onPress={() => onResolveTie('super_over')}>
              <Text style={styles.ctrlBtnText}>Play Super Over</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.ctrlBtn, { flex: 1, alignItems: 'center' }]} onPress={() => onResolveTie('declare_tie')}>
              <Text style={styles.ctrlBtnText}>Declare Match Tied</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* TEST MATCH FOLLOW-ON / INNINGS 3 DECISION */}
      {match.status === 'live' && testSum?.awaitingInnings3Decision && onFollowOnDecision && (
        <View style={styles.decisionCard}>
          <Text style={styles.decisionTitle}>2nd Innings Complete</Text>
          <Text style={styles.decisionSub}>
            {matchData.innings?.[0]?.battingTeamName} leads by {testSum.leadAfterInn2} runs
            {testSum.canEnforceFollowOn
              ? ` (Follow-On available — threshold ${testSum.followOnThreshold})`
              : ` (Follow-On requires ${testSum.followOnThreshold}+ run lead)`}
          </Text>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
            {testSum.canEnforceFollowOn && (
              <TouchableOpacity style={styles.ctrlBtnGreen} onPress={() => onFollowOnDecision(true)}>
                <Text style={styles.ctrlBtnText}>Enforce Follow-On</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity style={styles.ctrlBtn} onPress={() => onFollowOnDecision(false)}>
              <Text style={styles.ctrlBtnText}>Bat Again (3rd Inn)</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* AWAITING BATTER / BOWLER PROMPT */}
      {match.status === 'live' && !tiePending && !testSum?.awaitingInnings3Decision && (needsStriker || needsNonStriker || needsBowler) && (
        <View style={styles.awaitBanner}>
          <Text style={styles.awaitText}>
            Next up:{' '}
            {[
              needsStriker ? 'Select Striker' : '',
              needsNonStriker ? 'Select Non-Striker' : '',
              needsBowler ? 'Select Bowler' : '',
            ]
              .filter(Boolean)
              .join(' • ')}
          </Text>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {needsStriker && (
              <TouchableOpacity style={styles.awaitBtn} onPress={() => setCreaseModalMode('striker')}>
                <Text style={styles.awaitBtnText}>+ Striker</Text>
              </TouchableOpacity>
            )}
            {needsNonStriker && (
              <TouchableOpacity style={styles.awaitBtn} onPress={() => setCreaseModalMode('nonStriker')}>
                <Text style={styles.awaitBtnText}>+ Non-Striker</Text>
              </TouchableOpacity>
            )}
            {needsBowler && (
              <TouchableOpacity style={styles.awaitBtn} onPress={() => setCreaseModalMode('bowler')}>
                <Text style={styles.awaitBtnText}>+ Bowler</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      )}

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
              setOutRuns(0);
              setOutExtraMode(extraMode);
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
              {isTest
                ? match.current_innings < 4
                  ? 'Declare / End Inn'
                  : 'Finish Test'
                : isSuperOver
                ? match.current_innings % 2 === 1
                  ? 'End SO Innings'
                  : 'Finish SO'
                : match.current_innings === 1
                ? 'End Innings'
                : 'Finish Match'}
            </Text>
          </TouchableOpacity>
          {isTest && match.status === 'live' && onFinishResult && (
            <TouchableOpacity
              style={styles.ctrlBtn}
              onPress={() =>
                Alert.alert('Declare Draw?', 'End this Test match as a Draw?', [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Declare Draw', onPress: () => onFinishResult('draw') },
                ])
              }
            >
              <Text style={styles.ctrlBtnText}>Declare Draw</Text>
            </TouchableOpacity>
          )}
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
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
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

              {outType === 'run_out' && (
                <>
                  <Text style={styles.modalLabel}>Runs Completed Before Run Out</Text>
                  <View style={styles.outTypesWrap}>
                    {[0, 1, 2, 3, 4].map((rVal) => (
                      <TouchableOpacity
                        key={`ro_r_${rVal}`}
                        style={[styles.outChip, outRuns === rVal && styles.outChipActive]}
                        onPress={() => setOutRuns(rVal)}
                      >
                        <Text style={styles.outChipText}>{rVal}</Text>
                      </TouchableOpacity>
                    ))}
                    <TouchableOpacity
                      style={styles.outChip}
                      onPress={() => setOutRuns((prev) => Math.min(7, prev + 1))}
                    >
                      <Text style={styles.outChipText}>+1 ({outRuns})</Text>
                    </TouchableOpacity>
                  </View>

                  <Text style={styles.modalLabel}>Extra Type (if any)</Text>
                  <View style={styles.outTypesWrap}>
                    {(
                      [
                        ['none', 'Bat Runs'],
                        ['bye', 'Bye'],
                        ['legbye', 'Leg Bye'],
                        ['wide', 'Wide'],
                        ['noball', 'No Ball'],
                      ] as const
                    ).map(([ek, elbl]) => (
                      <TouchableOpacity
                        key={`ro_e_${ek}`}
                        style={[styles.outChip, outExtraMode === ek && styles.outChipActive]}
                        onPress={() => {
                          setOutExtraMode(ek);
                          if ((ek === 'bye' || ek === 'legbye') && outRuns === 0) {
                            setOutRuns(1);
                          }
                        }}
                      >
                        <Text style={styles.outChipText}>{elbl}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </>
              )}

            {(outType === 'caught' || outType === 'stumped' || outType === 'run_out') && (
              <>
                <Text style={styles.modalLabel}>Fielder / WK</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ maxHeight: 40, marginBottom: 8 }}>
                  {bowlingFielders.map((f: any) => (
                    <TouchableOpacity
                      key={f.player_key}
                      style={[styles.outChip, { marginRight: 6 }, outFielderKey === f.player_key && styles.outChipActive]}
                      onPress={() => {
                        setOutFielderKey(f.player_key);
                        setOutFielderName(f.formattedName);
                      }}
                    >
                      <Text style={styles.outChipText}>
                        {f.formattedName}
                        {f.squad_role === 'sub' ? ' (Sub)' : ''}
                      </Text>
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
                      {bowlingFielders.map((f: any) => (
                        <TouchableOpacity
                          key={f.player_key}
                          style={[styles.outChip, { marginRight: 6 }, outAssistKey === f.player_key && styles.outChipActive]}
                          onPress={() => setOutAssistKey(outAssistKey === f.player_key ? '' : f.player_key)}
                        >
                          <Text style={styles.outChipText}>
                            {f.formattedName}
                            {f.squad_role === 'sub' ? ' (Sub)' : ''}
                          </Text>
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
                  <Text style={styles.ctrlBtnText}>
                    {outType === 'run_out' && (outRuns > 0 || outExtraMode !== 'none')
                      ? `Confirm (${outExtraMode !== 'none' ? `${outExtraMode.toUpperCase()} ` : ''}${outRuns}+Out)`
                      : 'Confirm Out'}
                  </Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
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
                  if (creaseModalMode === 'striker') {
                    return p.player_key !== crease?.nonStriker?.playerKey && !dismissedKeys.has(p.player_key);
                  }
                  if (creaseModalMode === 'nonStriker') {
                    return p.player_key !== crease?.striker?.playerKey && !dismissedKeys.has(p.player_key);
                  }
                  return true;
                })
                .map((p: any) => {
                  const isPrevBowler =
                    creaseModalMode === 'bowler' && crease?.lastBowler?.playerKey === p.player_key;
                  return (
                    <TouchableOpacity
                      key={p.player_key}
                      style={[styles.playerPickRow, isPrevBowler && { opacity: 0.55 }]}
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
                      <Text style={styles.playerPickName}>
                        {p.formattedName}
                        {isPrevBowler ? ' (Prev Over)' : ''}
                      </Text>
                      <Text style={styles.playerPickMeta}>
                        {p.playing_role} • {p.batting_hand.toUpperCase()}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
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
  preStepRow: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  preStepBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: Colors.scorerCard,
    borderWidth: 1,
    borderColor: Colors.scorerBorder,
    alignItems: 'center',
  },
  preStepBtnActive: { backgroundColor: Colors.cbGreen, borderColor: '#34D399' },
  preStepText: { color: Colors.scorerMuted, fontWeight: '700', fontSize: 12.5 },
  preStepTextActive: { color: '#FFFFFF', fontWeight: '800' },
  lineupBanner: {
    backgroundColor: '#13202E',
    borderWidth: 1,
    borderColor: '#1E3A5F',
    borderRadius: 10,
    padding: 10,
    marginTop: 10,
  },
  lineupHint: { color: '#BFDBFE', fontSize: 11.5, lineHeight: 16 },
  addSquadBtn: {
    flexDirection: 'row',
    gap: 6,
    backgroundColor: Colors.cbGreen,
    borderRadius: 10,
    paddingVertical: 11,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 10,
  },
  addSquadBtnText: { color: '#FFFFFF', fontWeight: '800', fontSize: 13 },
  lineupCard: {
    backgroundColor: Colors.scorerCard,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: Colors.scorerBorder,
    marginTop: 8,
    gap: 8,
  },
  lineupRolesRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  roleToggleBtn: {
    backgroundColor: '#252B36',
    borderWidth: 1,
    borderColor: '#374151',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
  },
  roleToggleBtnActive: { backgroundColor: Colors.cbGreen, borderColor: '#34D399' },
  roleBadgeActive: { backgroundColor: '#1D4ED8', borderColor: '#60A5FA' },
  roleToggleText: { color: '#E5E7EB', fontSize: 11, fontWeight: '700' },
  decisionCard: {
    marginHorizontal: 12,
    marginBottom: 10,
    backgroundColor: '#0F2922',
    borderWidth: 1,
    borderColor: '#059669',
    borderRadius: 12,
    padding: 14,
  },
  decisionTitle: { color: '#6EE7B7', fontSize: 15, fontWeight: '800' },
  decisionSub: { color: '#D1FAE5', fontSize: 12.5, marginTop: 4 },
  awaitBanner: {
    marginHorizontal: 12,
    marginBottom: 10,
    backgroundColor: '#2D2006',
    borderWidth: 1,
    borderColor: '#D97706',
    borderRadius: 10,
    padding: 10,
    gap: 8,
  },
  awaitText: { color: '#FDE68A', fontSize: 12, fontWeight: '700' },
  awaitBtn: {
    backgroundColor: '#B45309',
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 8,
  },
  awaitBtnText: { color: '#FFFFFF', fontSize: 11.5, fontWeight: '800' },
});
