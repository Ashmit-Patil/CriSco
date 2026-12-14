import React, { useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { cardElevation, cleanInputStyle, Colors } from '../../src/theme/colors';
import { apiRequest } from '../../src/services/api';
import { TeamSearchAndCreate } from '../../src/components/TeamPickerModal';

const OVERS_PRESETS = ['6', '8', '10', '15', '20', '50'];
const GROUP_OPTIONS = ['Group A', 'Group B', 'Group C', 'Group D'];

export default function CreateTournamentScreen() {
  const router = useRouter();
  const [selectedTeamIds, setSelectedTeamIds] = useState<string[]>([]);
  const [teamsLookup, setTeamsLookup] = useState<Record<string, { id: string; name: string; short_name: string }>>({});
  const [name, setName] = useState('');
  const [format, setFormat] = useState<'pro' | 'gully'>('pro');
  const [matchType, setMatchType] = useState<'limited' | 'test'>('limited');
  const [overs, setOvers] = useState('10');
  const [matchesCount, setMatchesCount] = useState('3');
  const [venue, setVenue] = useState('');
  const [pointsWin, setPointsWin] = useState('2');
  const [pointsLoss, setPointsLoss] = useState('0');
  const [pointsTie, setPointsTie] = useState('1');
  const [pointsDraw, setPointsDraw] = useState('1');
  const [pointsNr, setPointsNr] = useState('1');
  const [compulsoryChase, setCompulsoryChase] = useState(false);
  const [scheduleMode, setScheduleMode] = useState<'round_robin' | 'group_wise'>('round_robin');
  const [teamGroups, setTeamGroups] = useState<Record<string, string>>({});
  const [autoSchedule, setAutoSchedule] = useState(false);

  const isSeries = selectedTeamIds.length === 2;

  useEffect(() => {
    apiRequest<{ teams: any[] }>('/api/teams')
      .then((res) => {
        const map: Record<string, { id: string; name: string; short_name: string }> = {};
        (res.teams || []).forEach((t) => {
          map[t.id] = t;
        });
        setTeamsLookup(map);
      })
      .catch(() => {});
  }, [selectedTeamIds.length]);

  const handleCreate = async () => {
    if (!name.trim()) {
      Alert.alert('Name Required', 'Enter a tournament or series name.');
      return;
    }
    if (selectedTeamIds.length < 2) {
      Alert.alert('Teams Required', 'Select or create at least 2 teams.');
      return;
    }
    const resolvedScheduleMode = isSeries ? 'round_robin' : scheduleMode;
    const resolvedTeamGroups =
      resolvedScheduleMode === 'group_wise'
        ? selectedTeamIds.map((teamId, idx) => ({
            teamId,
            groupName: teamGroups[teamId] || (idx % 2 === 0 ? 'Group A' : 'Group B'),
          }))
        : undefined;

    try {
      const res = await apiRequest('/api/tournaments', {
        method: 'POST',
        body: {
          name: name.trim(),
          type: isSeries ? 'series' : 'tournament',
          format,
          matchType: format === 'pro' ? matchType : 'limited',
          oversPerInnings: matchType === 'test' ? 90 : Number(overs) || 10,
          matchesCount: isSeries ? Number(matchesCount) || 3 : undefined,
          venue: venue.trim() || 'City Cricket Ground',
          pointsWin: Number(pointsWin) || 0,
          pointsLoss: Number(pointsLoss) || 0,
          pointsTie: Number(pointsTie) || 0,
          pointsDraw: Number(pointsDraw) || 0,
          pointsNr: Number(pointsNr) || 0,
          compulsoryChase: matchType === 'limited' ? compulsoryChase : false,
          scheduleMode: resolvedScheduleMode,
          teamIds: selectedTeamIds,
          teamGroups: resolvedTeamGroups,
          autoSchedule,
        },
      });
      router.replace(`/tournament/${res.tournament.id}`);
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Could not create tournament');
    }
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: Colors.cbBg }} contentContainerStyle={styles.container}>
      <View style={styles.centerColumn}>
        <View style={styles.card}>
          <Text style={styles.title}>Host Tournament / Series</Text>
          <Text style={styles.sub}>Pick 2 teams for a bilateral series, or 3+ teams for a tournament.</Text>

          <Text style={styles.label}>Competition Name *</Text>
          <TextInput
            style={[styles.input, cleanInputStyle]}
            placeholder="e.g. Premier Turf Cup 2026"
            placeholderTextColor="#94A3B8"
            value={name}
            onChangeText={setName}
          />

          <Text style={styles.label}>Format</Text>
          <View style={styles.row}>
            {(['pro', 'gully'] as const).map((f) => (
              <TouchableOpacity
                key={f}
                style={[styles.modeBtn, format === f && styles.modeBtnActive]}
                onPress={() => {
                  setFormat(f);
                  if (f === 'gully') setMatchType('limited');
                }}
              >
                <Text style={[styles.modeText, format === f && styles.modeTextActive]}>
                  {f === 'pro' ? 'Professional' : 'Gully / Turf'}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {format === 'pro' && (
            <>
              <Text style={styles.label}>Match Structure</Text>
              <View style={styles.row}>
                <TouchableOpacity
                  style={[styles.modeBtn, matchType === 'limited' && styles.modeBtnActive]}
                  onPress={() => setMatchType('limited')}
                >
                  <Text style={[styles.modeText, matchType === 'limited' && styles.modeTextActive]}>
                    Limited Overs
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.modeBtn, matchType === 'test' && styles.modeBtnActive]}
                  onPress={() => setMatchType('test')}
                >
                  <Text style={[styles.modeText, matchType === 'test' && styles.modeTextActive]}>
                    Test (2 Inn/Side)
                  </Text>
                </TouchableOpacity>
              </View>
            </>
          )}

          {matchType !== 'test' && (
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
                value={overs}
                onChangeText={setOvers}
              />
            </>
          )}

          <Text style={styles.label}>Primary Venue</Text>
          <TextInput
            style={[styles.input, cleanInputStyle]}
            placeholder="City Cricket Ground"
            placeholderTextColor="#94A3B8"
            value={venue}
            onChangeText={setVenue}
          />

          <Text style={styles.label}>Points System (Win, Loss, Tie, Draw, NR)</Text>
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={styles.miniLbl}>Win</Text>
              <TextInput style={[styles.input, cleanInputStyle]} keyboardType="numeric" value={pointsWin} onChangeText={setPointsWin} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.miniLbl}>Loss</Text>
              <TextInput style={[styles.input, cleanInputStyle]} keyboardType="numeric" value={pointsLoss} onChangeText={setPointsLoss} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.miniLbl}>Tie</Text>
              <TextInput style={[styles.input, cleanInputStyle]} keyboardType="numeric" value={pointsTie} onChangeText={setPointsTie} />
            </View>
          </View>
          <View style={[styles.row, { marginTop: 8 }]}>
            <View style={{ flex: 1 }}>
              <Text style={styles.miniLbl}>Draw</Text>
              <TextInput style={[styles.input, cleanInputStyle]} keyboardType="numeric" value={pointsDraw} onChangeText={setPointsDraw} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.miniLbl}>No Result</Text>
              <TextInput style={[styles.input, cleanInputStyle]} keyboardType="numeric" value={pointsNr} onChangeText={setPointsNr} />
            </View>
          </View>

          {matchType === 'limited' && (
            <View style={styles.switchRow}>
              <View style={{ flex: 1, marginRight: 10 }}>
                <Text style={styles.switchLabel}>Compulsory Chase Rule</Text>
                <Text style={{ fontSize: 11.5, color: Colors.cbTextMuted }}>
                  If scores tie in 2nd innings, team batting first wins automatically
                </Text>
              </View>
              <Switch
                value={compulsoryChase}
                onValueChange={setCompulsoryChase}
                trackColor={{ true: Colors.cbGreen }}
              />
            </View>
          )}

          {!isSeries && (
            <>
              <Text style={styles.label}>Tournament Format / Structure</Text>
              <View style={styles.row}>
                <TouchableOpacity
                  style={[styles.modeBtn, scheduleMode === 'round_robin' && styles.modeBtnActive]}
                  onPress={() => setScheduleMode('round_robin')}
                >
                  <Text style={[styles.modeText, scheduleMode === 'round_robin' && styles.modeTextActive]}>
                    All-Play-All
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.modeBtn, scheduleMode === 'group_wise' && styles.modeBtnActive]}
                  onPress={() => setScheduleMode('group_wise')}
                >
                  <Text style={[styles.modeText, scheduleMode === 'group_wise' && styles.modeTextActive]}>
                    Group-Wise
                  </Text>
                </TouchableOpacity>
              </View>
            </>
          )}

          <TeamSearchAndCreate
            label={`Participating Teams (${selectedTeamIds.length} selected)`}
            multiSelect
            selectedIds={selectedTeamIds}
            onSelectIds={setSelectedTeamIds}
          />

          {!isSeries && scheduleMode === 'group_wise' && selectedTeamIds.length >= 2 && (
            <View style={styles.groupAssignBox}>
              <Text style={styles.groupAssignTitle}>Assign Teams to Groups</Text>
              {selectedTeamIds.map((tid, idx) => {
                const tInfo = teamsLookup[tid];
                const currentGrp = teamGroups[tid] || (idx % 2 === 0 ? 'Group A' : 'Group B');
                return (
                  <View key={tid} style={styles.groupTeamRow}>
                    <Text style={styles.groupTeamName} numberOfLines={1}>
                      {tInfo?.name || `Team ${idx + 1}`}
                    </Text>
                    <View style={styles.groupChipRow}>
                      {GROUP_OPTIONS.map((grp) => (
                        <TouchableOpacity
                          key={grp}
                          style={[styles.grpChip, currentGrp === grp && styles.grpChipActive]}
                          onPress={() => setTeamGroups((prev) => ({ ...prev, [tid]: grp }))}
                        >
                          <Text style={[styles.grpChipText, currentGrp === grp && styles.grpChipTextActive]}>
                            {grp.replace('Group ', 'G-')}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </View>
                );
              })}
            </View>
          )}

          {isSeries && (
            <>
              <Text style={styles.label}>Series Length (Matches)</Text>
              <TextInput
                style={[styles.input, cleanInputStyle]}
                keyboardType="numeric"
                value={matchesCount}
                onChangeText={setMatchesCount}
              />
            </>
          )}

          <View style={styles.switchRow}>
            <View style={{ flex: 1, marginRight: 10 }}>
              <Text style={styles.switchLabel}>Auto-generate Match Schedule</Text>
              <Text style={{ fontSize: 11.5, color: Colors.cbTextMuted }}>
                Off by default so host can schedule group/league & knockout matches manually
              </Text>
            </View>
            <Switch value={autoSchedule} onValueChange={setAutoSchedule} trackColor={{ true: Colors.cbGreen }} />
          </View>

          <TouchableOpacity style={styles.createBtn} activeOpacity={0.88} onPress={handleCreate}>
            <Text style={styles.createBtnText}>
              {isSeries ? `Create ${matchesCount}-Match Series` : 'Create Tournament'}
            </Text>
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
  miniLbl: { fontSize: 11, fontWeight: '700', color: Colors.cbTextMuted, marginBottom: 4 },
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
    borderWidth: 1,
    borderColor: Colors.cbBorder,
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: 'center',
    backgroundColor: Colors.cbSurface,
  },
  modeBtnActive: { backgroundColor: Colors.cbHero, borderColor: Colors.cbHero },
  modeText: { fontSize: 13.5, fontWeight: '700', color: Colors.cbText },
  modeTextActive: { color: '#FFFFFF' },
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
  groupAssignBox: {
    marginTop: 12,
    padding: 12,
    borderRadius: 12,
    backgroundColor: Colors.cbSurface,
    borderWidth: 1,
    borderColor: Colors.cbBorder,
    gap: 8,
  },
  groupAssignTitle: { fontSize: 12.5, fontWeight: '800', color: Colors.cbText },
  groupTeamRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingVertical: 4,
  },
  groupTeamName: { flex: 1, fontSize: 12.5, fontWeight: '700', color: Colors.cbText },
  groupChipRow: { flexDirection: 'row', gap: 5 },
  grpChip: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.cbBorder,
    backgroundColor: '#FFFFFF',
  },
  grpChipActive: { backgroundColor: Colors.cbHero, borderColor: Colors.cbHero },
  grpChipText: { fontSize: 11, fontWeight: '700', color: Colors.cbTextMuted },
  grpChipTextActive: { color: '#FFFFFF' },
});
