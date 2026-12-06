import React, { useCallback, useState } from 'react';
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
import { cardElevation, cleanInputStyle, Colors } from '../../src/theme/colors';
import { apiRequest } from '../../src/services/api';
import { useAuth } from '../../src/context/AuthContext';
import { PlayerLink } from '../../src/components/ClickableText';
import { buildTeamInviteUrl, shareTeamInvite } from '../../src/utils/inviteLinks';

export default function TeamDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const [data, setData] = useState<any>(null);
  const [addModalOpen, setAddModalOpen] = useState(false);

  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [batHand, setBatHand] = useState<'right' | 'left'>('right');
  const [bowlArm, setBowlArm] = useState<'right' | 'left'>('right');
  const [bowlStyle, setBowlStyle] = useState('Medium Fast');
  const [role, setRole] = useState('Batter');

  const load = async () => {
    try {
      const res = await apiRequest(`/api/teams/${id}`);
      setData(res);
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

  const team = data.team;
  const st = data.stats;

  const handleAddPlayer = async () => {
    if (!email.trim() && !name.trim()) {
      Alert.alert('Details Required', 'Enter an Email ID (for CriSco users) or player name.');
      return;
    }
    try {
      await apiRequest(`/api/teams/${id}/members`, {
        method: 'POST',
        body: {
          email: email.trim() || undefined,
          name: name.trim() || undefined,
          batting_hand: batHand,
          bowling_arm: bowlArm,
          bowling_style: bowlStyle,
          playing_role: role,
        },
      });
      setEmail('');
      setName('');
      setAddModalOpen(false);
      load();
    } catch (err: any) {
      Alert.alert('Add Player Failed', err.message);
    }
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: Colors.cbBg }} contentContainerStyle={styles.container}>
      <View style={styles.centerColumn}>
        <View style={styles.heroCard}>
          <View style={[styles.badge, { backgroundColor: team.color || Colors.cbGreen }]}>
            <Text style={styles.badgeText}>{team.short_name}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>{team.name}</Text>
            <Text style={styles.meta}>
              {team.city || 'Local'} • Invite Code:{' '}
              <Text style={{ fontWeight: '800', color: Colors.cbGreenDark }}>{team.invite_code}</Text>
            </Text>
            <Text style={styles.meta}>
              Played: {st.played} • Won: {st.won} • Lost: {st.lost} • {st.totalRuns} Runs
            </Text>
          </View>
        </View>

        {user && (
          <View style={styles.inviteCard}>
            <Text style={styles.sectionTitle}>Team Invite Links</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TouchableOpacity
                style={[styles.inviteBtn, { backgroundColor: Colors.cbHero }]}
                onPress={() =>
                  shareTeamInvite({
                    teamName: team.name,
                    code: team.invite_code,
                    role: 'player',
                  })
                }
              >
                <Ionicons name="share-social-outline" size={16} color="#FFFFFF" />
                <Text style={styles.addBtnText}>Player Link</Text>
              </TouchableOpacity>
              {team.captain_invite_code ? (
                <TouchableOpacity
                  style={[styles.inviteBtn, { backgroundColor: Colors.cbLinkBlue }]}
                  onPress={() =>
                    shareTeamInvite({
                      teamName: team.name,
                      code: team.captain_invite_code,
                      role: 'captain',
                    })
                  }
                >
                  <Ionicons name="shield-checkmark-outline" size={16} color="#FFFFFF" />
                  <Text style={styles.addBtnText}>Captain Link</Text>
                </TouchableOpacity>
              ) : null}
            </View>
            <Text style={styles.linkPreview} selectable>
              Player: {buildTeamInviteUrl(team.invite_code)}
            </Text>
            {team.captain_invite_code ? (
              <Text style={styles.linkPreview} selectable>
                Captain: {buildTeamInviteUrl(team.captain_invite_code)}
              </Text>
            ) : null}
          </View>
        )}

        {user && (
          <TouchableOpacity style={styles.addBtn} activeOpacity={0.88} onPress={() => setAddModalOpen(true)}>
            <Text style={styles.addBtnText}>+ Add Player by Email ID or Name</Text>
          </TouchableOpacity>
        )}

        {/* Squads */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Squad ({data.members.length} Players)</Text>
          {data.members.length === 0 ? (
            <Text style={styles.emptyInline}>No players added yet. Tap "+ Add Player" above.</Text>
          ) : (
            data.members.map((m: any) => {
              const statusBg =
                m.status === 'active'
                  ? Colors.cbGreenLight
                  : m.status === 'pending'
                  ? '#FEF3C7'
                  : '#F1F5F9';
              const statusFg =
                m.status === 'active'
                  ? Colors.cbGreenDark
                  : m.status === 'pending'
                  ? '#B45309'
                  : Colors.cbTextMuted;
              return (
                <View key={m.id} style={styles.memberRow}>
                  <View style={{ flex: 1 }}>
                    <PlayerLink
                      playerKey={m.playerKey}
                      label={`${m.formattedName}${m.is_captain ? ' (c)' : ''}${m.is_wk ? ' (wk)' : ''}`}
                    />
                    <Text style={styles.meta}>
                      {m.playing_role} • {m.batting_hand === 'right' ? 'RHB' : 'LHB'} •{' '}
                      {m.bowling_arm === 'right' ? 'RA' : 'LA'} {m.bowling_style}
                    </Text>
                  </View>
                  <View style={[styles.statusPill, { backgroundColor: statusBg }]}>
                    <Text style={[styles.statusPillText, { color: statusFg }]}>
                      {m.status === 'active' ? 'Active' : m.status === 'pending' ? 'Pending' : 'Guest #'}
                    </Text>
                  </View>
                </View>
              );
            })
          )}
        </View>

        {/* Matches */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Team Matches</Text>
          {data.matches.length === 0 ? (
            <Text style={styles.emptyInline}>No matches played by this squad yet.</Text>
          ) : (
            data.matches.map((m: any) => (
              <TouchableOpacity key={m.id} style={styles.matchRow} onPress={() => router.push(`/match/${m.id}`)}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.matchTitle}>{m.title}</Text>
                  <Text style={styles.meta}>
                    {m.resultText || `${m.status.toUpperCase()} • ${m.date}`}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={Colors.cbTextMuted} />
              </TouchableOpacity>
            ))
          )}
        </View>

        {/* Scrollable Add Player Modal */}
        <Modal visible={addModalOpen} transparent animationType="slide">
          <View style={styles.modalOverlay}>
            <View style={styles.modalCard}>
              <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
                <Text style={styles.sectionTitle}>Add Player to {team.name}</Text>
                <Text style={styles.label}>Email ID (CriSco user or invite slot)</Text>
                <TextInput
                  style={[styles.input, cleanInputStyle]}
                  placeholder="player@example.com (optional if by name)"
                  placeholderTextColor="#94A3B8"
                  keyboardType="email-address"
                  autoCapitalize="none"
                  value={email}
                  onChangeText={setEmail}
                />
                <Text style={styles.label}>Player Name (unregistered #player)</Text>
                <TextInput
                  style={[styles.input, cleanInputStyle]}
                  placeholder="e.g. Rohit Sharma"
                  placeholderTextColor="#94A3B8"
                  value={name}
                  onChangeText={setName}
                />

                <Text style={styles.label}>Batting Hand</Text>
                <View style={styles.chipRow}>
                  {(['right', 'left'] as const).map((h) => (
                    <TouchableOpacity key={h} style={[styles.chip, batHand === h && styles.chipActive]} onPress={() => setBatHand(h)}>
                      <Text style={[styles.chipText, batHand === h && styles.chipTextActive]}>
                        {h === 'right' ? 'Right Hand' : 'Left Hand'}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <Text style={styles.label}>Bowling Arm</Text>
                <View style={styles.chipRow}>
                  {(['right', 'left'] as const).map((a) => (
                    <TouchableOpacity key={a} style={[styles.chip, bowlArm === a && styles.chipActive]} onPress={() => setBowlArm(a)}>
                      <Text style={[styles.chipText, bowlArm === a && styles.chipTextActive]}>
                        {a === 'right' ? 'Right Arm' : 'Left Arm'}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <Text style={styles.label}>Bowling Style & Playing Role</Text>
                <View style={styles.chipRow}>
                  {['Fast', 'Medium Fast', 'Leg Break', 'Off Break'].map((stName) => (
                    <TouchableOpacity key={stName} style={[styles.chip, bowlStyle === stName && styles.chipActive]} onPress={() => setBowlStyle(stName)}>
                      <Text style={[styles.chipText, bowlStyle === stName && styles.chipTextActive]}>{stName}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <View style={[styles.chipRow, { marginTop: 8 }]}>
                  {['Batter', 'Bowler', 'Batting Allrounder', 'WK-Batter'].map((rName) => (
                    <TouchableOpacity key={rName} style={[styles.chip, role === rName && styles.chipActive]} onPress={() => setRole(rName)}>
                      <Text style={[styles.chipText, role === rName && styles.chipTextActive]}>{rName}</Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <View style={{ flexDirection: 'row', gap: 10, marginTop: 18 }}>
                  <TouchableOpacity style={styles.cancelBtn} onPress={() => setAddModalOpen(false)}>
                    <Text style={{ fontWeight: '700', color: Colors.cbText }}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.saveBtn} onPress={handleAddPlayer}>
                    <Text style={{ color: '#FFFFFF', fontWeight: '800' }}>Add Player</Text>
                  </TouchableOpacity>
                </View>
              </ScrollView>
            </View>
          </View>
        </Modal>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 14, paddingBottom: 40 },
  centerColumn: { width: '100%', maxWidth: 720, alignSelf: 'center', gap: 12 },
  heroCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: Colors.cbBorder,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    ...cardElevation,
  },
  badge: { width: 56, height: 56, borderRadius: 28, justifyContent: 'center', alignItems: 'center' },
  badgeText: { color: '#FFFFFF', fontWeight: '900', fontSize: 15 },
  title: { fontSize: 18, fontWeight: '900', color: Colors.cbText },
  meta: { fontSize: 12, color: Colors.cbTextMuted, marginTop: 3 },
  emptyInline: { fontSize: 12.5, color: Colors.cbTextMuted, fontStyle: 'italic' },
  inviteCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 15,
    borderWidth: 1,
    borderColor: Colors.cbBorder,
    gap: 8,
    ...cardElevation,
  },
  inviteBtn: { flex: 1, flexDirection: 'row', gap: 6, borderRadius: 11, paddingVertical: 11, justifyContent: 'center', alignItems: 'center' },
  linkPreview: { fontSize: 11, color: Colors.cbTextMuted },
  addBtn: { backgroundColor: Colors.cbHero, borderRadius: 14, paddingVertical: 13, alignItems: 'center', ...cardElevation },
  addBtnText: { color: '#FFFFFF', fontWeight: '800', fontSize: 13.5 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 15,
    borderWidth: 1,
    borderColor: Colors.cbBorder,
    ...cardElevation,
  },
  sectionTitle: { fontSize: 15, fontWeight: '800', color: Colors.cbText, marginBottom: 10 },
  memberRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  statusPill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  statusPillText: { fontSize: 11, fontWeight: '800' },
  matchRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  matchTitle: { fontSize: 13.5, fontWeight: '700', color: Colors.cbText },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.55)', justifyContent: 'center', padding: 16 },
  modalCard: { backgroundColor: '#FFFFFF', borderRadius: 18, padding: 18, maxHeight: '88%', maxWidth: 480, width: '100%', alignSelf: 'center' },
  label: { fontSize: 12, fontWeight: '700', color: Colors.cbText, marginTop: 10, marginBottom: 5 },
  input: { borderWidth: 1, borderColor: Colors.cbBorder, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: Colors.cbSurface, fontSize: 14, color: Colors.cbText },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  chip: { borderWidth: 1, borderColor: Colors.cbBorder, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 14, backgroundColor: Colors.cbSurface },
  chipActive: { backgroundColor: Colors.cbHero, borderColor: Colors.cbHero },
  chipText: { fontSize: 11.5, color: Colors.cbText, fontWeight: '600' },
  chipTextActive: { color: '#FFFFFF', fontWeight: '700' },
  cancelBtn: { flex: 1, backgroundColor: '#E2E8F0', paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
  saveBtn: { flex: 1, backgroundColor: Colors.cbHero, paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
});
