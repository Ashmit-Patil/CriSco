import React, { useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { cardElevation, cleanInputStyle, Colors } from '../../src/theme/colors';
import { apiRequest } from '../../src/services/api';
import { TeamSearchAndCreate } from '../../src/components/TeamPickerModal';

const OVERS_PRESETS = ['5', '6', '8', '10', '15', '20', '50'];
const FOLLOW_ON_PRESETS = [
  { label: '200 (5-Day)', val: '200' },
  { label: '150 (3-4 Day)', val: '150' },
  { label: '100 (2-Day)', val: '100' },
  { label: '75 (1-Day)', val: '75' },
  { label: 'Any Lead', val: '1' },
];
const GROUP_OPTIONS = ['Group A', 'Group B', 'Group C', 'Group D'];

export default function CreateMatchScreen() {
  const { tournamentId } = useLocalSearchParams<{ tournamentId?: string }>();
  const router = useRouter();

  const [tourInfo, setTourInfo] = useState<any>(null);
  const [stage, setStage] = useState<'league' | 'group' | 'quarterfinal' | 'semifinal' | 'final'>('league');
  const [groupName, setGroupName] = useState('Group A');
  const [teamATbc, setTeamATbc] = useState(false);
  const [teamBTbc, setTeamBTbc] = useState(false);

  const [teamAId, setTeamAId] = useState('');
  const [teamBId, setTeamBId] = useState('');
  const [format, setFormat] = useState<'pro' | 'gully'>('pro');
  const [matchType, setMatchType] = useState<'limited' | 'test'>('limited');
  const [overs, setOvers] = useState('10');
  const [followOnMargin, setFollowOnMargin] = useState('200');
  const [compulsoryChase, setCompulsoryChase] = useState(false);
  const [title, setTitle] = useState('');
  const [venue, setVenue] = useState('');
  const [umpires, setUmpires] = useState('');
  const [streamingUrl, setStreamingUrl] = useState('');
  const [isFinal, setIsFinal] = useState(false);

  useEffect(() => {
    if (!tournamentId) return;
    apiRequest(`/api/tournaments/${tournamentId}`)
      .then((res: any) => {
        const tr = res.tournament;
        setTourInfo(tr);
        setFormat(tr.format || 'pro');
        setMatchType(tr.match_type || 'limited');
        setOvers(String(tr.overs_per_innings || 10));
        setCompulsoryChase(Boolean(tr.compulsory_chase));
        if (tr.venue && !venue) setVenue(tr.venue);
        if (tr.schedule_mode === 'group_wise') setStage('group');
      })
      .catch(() => {});
  }, [tournamentId]);

  const handleCreate = async () => {
    const resolvedA = tournamentId && teamATbc ? '' : teamAId;
    const resolvedB = tournamentId && teamBTbc ? '' : teamBId;
    if (!tournamentId && (!resolvedA || !resolvedB)) {
      Alert.alert('Select Teams', 'Pick two different teams.');
      return;
    }
    if (resolvedA && resolvedB && resolvedA === resolvedB) {
      Alert.alert('Select Teams', 'Pick two different teams.');
      return;
    }
    try {
      const res = await apiRequest('/api/matches', {
        method: 'POST',
        body: {
          title: title.trim() || undefined,
          matchesCount: 1,
          format,
          matchType: format === 'pro' ? matchType : 'limited',
          oversPerInnings: matchType === 'test' ? 90 : Number(overs) || 10,
          followOnThreshold: matchType === 'test' ? Number(followOnMargin) || 200 : 200,
          compulsoryChase: matchType === 'limited' ? compulsoryChase : false,
          teamAId: resolvedA,
          teamBId: resolvedB,
          stage: tournamentId ? stage : 'league',
          groupName: tournamentId && stage === 'group' ? groupName : '',
          venue: venue.trim() || 'Local Cricket Ground',
          umpires,
          streamingUrl,
          tournamentId: tournamentId || undefined,
          isFinal: isFinal || stage === 'final',
        },
      });
      if (!resolvedA || !resolvedB) {
        router.replace(`/tournament/${tournamentId}`);
      } else {
        router.replace(`/scorer/${res.matchId}`);
      }
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Could not create match');
    }
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: Colors.cbBg }} contentContainerStyle={styles.container}>
      <View style={styles.centerColumn}>
        <View style={styles.card}>
          <Text style={styles.title}>{tournamentId ? 'Schedule Tournament Match' : 'Match Setup'}</Text>
          <Text style={styles.sub}>
            {tournamentId
              ? 'Format and overs are inherited automatically from tournament rules.'
              : 'Choose format, overs, and both squads to begin toss.'}
          </Text>

          {tournamentId && tourInfo ? (
            <View style={styles.inheritedCard}>
              <Text style={styles.inheritedTitle}>{tourInfo.name}</Text>
              <Text style={styles.inheritedSub}>
                {tourInfo.format?.toUpperCase()} •{' '}
                {tourInfo.match_type === 'test' ? 'Test (2 Inn/Side)' : `${tourInfo.overs_per_innings} Overs`}
                {tourInfo.compulsory_chase ? ' • Compulsory Chase' : ''}
              </Text>
            </View>
          ) : (
            <>
              <Text style={styles.label}>Scoring Mode</Text>
              <View style={styles.row}>
                <TouchableOpacity
                  style={[styles.modeBtn, format === 'pro' && styles.modeBtnActive]}
                  onPress={() => setFormat('pro')}
                >
                  <Text style={[styles.modeTitle, format === 'pro' && { color: '#FFFFFF' }]}>Professional</Text>
                  <Text style={[styles.modeSub, format === 'pro' && { color: '#CCFBF1' }]}>
                    Outfield Wagon Wheel
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.modeBtn, format === 'gully' && styles.modeBtnActive]}
                  onPress={() => {
                    setFormat('gully');
                    setMatchType('limited');
                  }}
                >
                  <Text style={[styles.modeTitle, format === 'gully' && { color: '#FFFFFF' }]}>Gully / Turf</Text>
                  <Text style={[styles.modeSub, format === 'gully' && { color: '#CCFBF1' }]}>
                    Quick Tap Scoring
                  </Text>
                </TouchableOpacity>
              </View>

              {format === 'pro' && (
                <>
                  <Text style={styles.label}>Match Structure</Text>
                  <View style={styles.row}>
                    <TouchableOpacity
                      style={[styles.modeBtn, matchType === 'limited' && styles.modeBtnActive]}
                      onPress={() => setMatchType('limited')}
                    >
                      <Text style={[styles.modeTitle, matchType === 'limited' && { color: '#FFFFFF' }]}>
                        Limited Overs
                      </Text>
                      <Text style={[styles.modeSub, matchType === 'limited' && { color: '#CCFBF1' }]}>
                        1 Innings / Side + Super Over
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.modeBtn, matchType === 'test' && styles.modeBtnActive]}
                      onPress={() => setMatchType('test')}
                    >
                      <Text style={[styles.modeTitle, matchType === 'test' && { color: '#FFFFFF' }]}>
                        Test Match
                      </Text>
                      <Text style={[styles.modeSub, matchType === 'test' && { color: '#CCFBF1' }]}>
                        2 Innings / Side + Follow-On
                      </Text>
                    </TouchableOpacity>
                  </View>
                </>
              )}
            </>
          )}

          {tournamentId && (
            <>
              <Text style={styles.label}>Match Stage</Text>
              <View style={styles.presetRow}>
                {(tourInfo?.schedule_mode === 'group_wise'
                  ? (['group', 'quarterfinal', 'semifinal', 'final'] as const)
                  : (['league', 'quarterfinal', 'semifinal', 'final'] as const)
                ).map((st) => (
                  <TouchableOpacity
                    key={st}
                    style={[styles.presetChip, stage === st && styles.presetChipActive]}
                    onPress={() => setStage(st)}
                  >
                    <Text style={[styles.presetText, stage === st && styles.presetTextActive]}>
                      {st.toUpperCase()}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
              {tourInfo?.schedule_mode === 'group_wise' && stage === 'group' && (
                <>
                  <Text style={styles.label}>Group</Text>
                  <View style={styles.presetRow}>
                    {GROUP_OPTIONS.map((grp) => (
                      <TouchableOpacity
                        key={grp}
                        style={[styles.presetChip, groupName === grp && styles.presetChipActive]}
                        onPress={() => setGroupName(grp)}
                      >
                        <Text style={[styles.presetText, groupName === grp && styles.presetTextActive]}>
                          {grp}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </>
              )}
            </>
          )}

          <Text style={styles.label}>Match Title (optional)</Text>
          <TextInput
            style={[styles.input, cleanInputStyle]}
            placeholder="e.g. Sunday Turf Derby"
            placeholderTextColor="#94A3B8"
            value={title}
            onChangeText={setTitle}
          />

          {!tournamentId && (
            matchType === 'test' ? (
              <>
                <Text style={styles.label}>Follow-On Lead Requirement</Text>
                <View style={styles.presetRow}>
                  {FOLLOW_ON_PRESETS.map((fp) => (
                    <TouchableOpacity
                      key={fp.val}
                      style={[styles.presetChip, followOnMargin === fp.val && styles.presetChipActive]}
                      onPress={() => setFollowOnMargin(fp.val)}
                    >
                      <Text style={[styles.presetText, followOnMargin === fp.val && styles.presetTextActive]}>
                        {fp.label}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </>
            ) : (
              <>
                <Text style={styles.label}>Overs per Innings</Text>
                <View style={styles.presetRow}>
                  {OVERS_PRESETS.map((ov) => (
                    <TouchableOpacity
                      key={ov}
                      style={[styles.presetChip, overs === ov && styles.presetChipActive]}
                      onPress={() => setOvers(ov)}
                    >
                      <Text style={[styles.presetText, overs === ov && styles.presetTextActive]}>{ov} Ov</Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <TextInput
                  style={[styles.input, cleanInputStyle]}
                  keyboardType="numeric"
                  placeholder="Custom overs"
                  placeholderTextColor="#94A3B8"
                  value={overs}
                  onChangeText={setOvers}
                />

                <View style={styles.switchRow}>
                  <View style={{ flex: 1, marginRight: 10 }}>
                    <Text style={styles.switchLabel}>Compulsory Chase Format</Text>
                    <Text style={{ fontSize: 11.5, color: Colors.cbTextMuted }}>
                      If scores tie at the end of 2nd innings, team batting first wins automatically
                    </Text>
                  </View>
                  <Switch
                    value={compulsoryChase}
                    onValueChange={setCompulsoryChase}
                    trackColor={{ true: Colors.cbGreen }}
                  />
                </View>
              </>
            )
          )}

          {tournamentId && (
            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>Team A is TBC (Decide Later)</Text>
              <Switch value={teamATbc} onValueChange={setTeamATbc} trackColor={{ true: Colors.cbGreen }} />
            </View>
          )}
          {!(tournamentId && teamATbc) && (
            <TeamSearchAndCreate
              label="Team A (Search or Create)"
              multiSelect={false}
              selectedIds={teamAId ? [teamAId] : []}
              onSelectIds={(ids) => setTeamAId(ids[0] || '')}
            />
          )}

          {tournamentId && (
            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>Team B is TBC (Decide Later)</Text>
              <Switch value={teamBTbc} onValueChange={setTeamBTbc} trackColor={{ true: Colors.cbGreen }} />
            </View>
          )}
          {!(tournamentId && teamBTbc) && (
            <TeamSearchAndCreate
              label="Team B (Search or Create)"
              multiSelect={false}
              selectedIds={teamBId ? [teamBId] : []}
              onSelectIds={(ids) => setTeamBId(ids[0] || '')}
            />
          )}

          <Text style={styles.label}>Ground / Turf Venue</Text>
          <TextInput
            style={[styles.input, cleanInputStyle]}
            placeholder="Local Cricket Ground"
            placeholderTextColor="#94A3B8"
            value={venue}
            onChangeText={setVenue}
          />

          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>Umpires</Text>
              <TextInput
                style={[styles.input, cleanInputStyle]}
                placeholder="Optional"
                placeholderTextColor="#94A3B8"
                value={umpires}
                onChangeText={setUmpires}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>Stream URL</Text>
              <TextInput
                style={[styles.input, cleanInputStyle]}
                placeholder="Optional"
                placeholderTextColor="#94A3B8"
                value={streamingUrl}
                onChangeText={setStreamingUrl}
              />
            </View>
          </View>

          {tournamentId ? (
            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>Championship Final Match</Text>
              <Switch value={isFinal} onValueChange={setIsFinal} trackColor={{ true: Colors.cbGreen }} />
            </View>
          ) : null}

          <TouchableOpacity style={styles.createBtn} activeOpacity={0.88} onPress={handleCreate}>
            <Text style={styles.createBtnText}>Continue to Lineups & Toss</Text>
          </TouchableOpacity>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 14, paddingBottom: 42 },
  centerColumn: { width: '100%', maxWidth: 640, alignSelf: 'center' },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
    borderColor: Colors.cbBorder,
    ...cardElevation,
  },
  title: { fontSize: 19, fontWeight: '900', color: Colors.cbText },
  sub: { fontSize: 12.5, color: Colors.cbTextMuted, marginTop: 2, marginBottom: 8 },
  label: { fontSize: 12.5, fontWeight: '700', color: Colors.cbText, marginTop: 14, marginBottom: 5 },
  input: {
    borderWidth: 1,
    borderColor: Colors.cbBorder,
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: Colors.cbSurface,
    fontSize: 14,
    color: Colors.cbText,
  },
  row: { flexDirection: 'row', gap: 10 },
  modeBtn: {
    flex: 1,
    padding: 13,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.cbBorder,
    backgroundColor: Colors.cbSurface,
  },
  modeBtnActive: { backgroundColor: Colors.cbHero, borderColor: Colors.cbHero },
  modeTitle: { fontSize: 14.5, fontWeight: '800', color: Colors.cbText },
  modeSub: { fontSize: 11.5, color: Colors.cbTextMuted, marginTop: 3 },
  presetRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginBottom: 8 },
  presetChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.cbBorder,
    backgroundColor: Colors.cbSurface,
  },
  presetChipActive: { backgroundColor: Colors.cbHero, borderColor: Colors.cbHero },
  presetText: { fontSize: 12, fontWeight: '700', color: Colors.cbTextMuted },
  presetTextActive: { color: '#FFFFFF' },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  switchLabel: { fontSize: 13.5, fontWeight: '700', color: Colors.cbText },
  createBtn: { backgroundColor: Colors.cbHero, paddingVertical: 15, borderRadius: 14, alignItems: 'center', marginTop: 20 },
  createBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  inheritedCard: {
    backgroundColor: Colors.cbGreenLight,
    borderRadius: 12,
    padding: 12,
    marginTop: 8,
    marginBottom: 4,
    borderWidth: 1,
    borderColor: Colors.cbGreenSoft,
  },
  inheritedTitle: { fontSize: 13.5, fontWeight: '800', color: Colors.cbGreenDark },
  inheritedSub: { fontSize: 12, fontWeight: '700', color: Colors.cbText, marginTop: 2 },
});
