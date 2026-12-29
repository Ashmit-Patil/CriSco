import React, { useEffect, useState } from 'react';
import {
  Alert,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { cardElevation, cleanInputStyle, Colors } from '../theme/colors';
import { apiRequest } from '../services/api';
import { buildTeamInviteUrl, shareTeamInvite } from '../utils/inviteLinks';
import { useDebounce } from '../hooks/useDebounce';

const TEAM_COLORS = ['#009270', '#1866DB', '#6A1B9A', '#D32F2F', '#EF6C00', '#0F766E'];

interface TeamPickerSectionProps {
  selectedIds: string[];
  multiSelect: boolean;
  onSelectIds: (ids: string[]) => void;
  label: string;
}

export function TeamSearchAndCreate({
  selectedIds,
  multiSelect,
  onSelectIds,
  label,
}: TeamPickerSectionProps) {
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);
  const [teams, setTeams] = useState<any[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [createdTeam, setCreatedTeam] = useState<any | null>(null);

  // New team form
  const [name, setName] = useState('');
  const [shortName, setShortName] = useState('');
  const [city, setCity] = useState('');
  const [color, setColor] = useState(TEAM_COLORS[0]);
  const [captainEmail, setCaptainEmail] = useState('');
  const [captainName, setCaptainName] = useState('');

  // Inline squad builder right after creating an uncreated team
  const [memberEmail, setMemberEmail] = useState('');
  const [memberName, setMemberName] = useState('');
  const [memberBat, setMemberBat] = useState<'right' | 'left'>('right');
  const [memberBowlArm, setMemberBowlArm] = useState<'right' | 'left'>('right');
  const [memberRole, setMemberRole] = useState('Batter');
  const [matchedMemberUser, setMatchedMemberUser] = useState<any | null>(null);
  const [addedMembers, setAddedMembers] = useState<any[]>([]);
  const [addingMember, setAddingMember] = useState(false);

  useEffect(() => {
    if (!createdTeam) return;
    const trimmed = memberEmail.trim();
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setMatchedMemberUser(null);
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
          setMatchedMemberUser(res.user);
          setMemberName(res.user.name || '');
          setMemberBat(res.user.batting_hand === 'left' ? 'left' : 'right');
          setMemberBowlArm(res.user.bowling_arm === 'left' ? 'left' : 'right');
          setMemberRole(res.user.playing_role || 'Batter');
        } else {
          setMatchedMemberUser(null);
        }
      } catch {
        if (!cancelled) setMatchedMemberUser(null);
      }
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [memberEmail, createdTeam?.id]);

  const handleAddMemberInline = async () => {
    if (!createdTeam) return;
    if (!memberEmail.trim() && !memberName.trim()) {
      Alert.alert('Player Details', 'Enter registered Email ID or player name.');
      return;
    }
    setAddingMember(true);
    try {
      const res = await apiRequest<{ member: any }>(`/api/teams/${createdTeam.id}/members`, {
        method: 'POST',
        body: {
          email: memberEmail.trim() || undefined,
          name: matchedMemberUser ? matchedMemberUser.name : memberName.trim() || undefined,
          batting_hand: matchedMemberUser ? matchedMemberUser.batting_hand : memberBat,
          bowling_arm: matchedMemberUser ? matchedMemberUser.bowling_arm : memberBowlArm,
          bowling_style: matchedMemberUser ? matchedMemberUser.bowling_style : 'Medium Fast',
          playing_role: matchedMemberUser ? matchedMemberUser.playing_role : memberRole,
        },
      });
      setAddedMembers((prev) => [...prev, res.member]);
      setTeams((prev) =>
        prev.map((t) =>
          t.id === createdTeam.id ? { ...t, member_count: (t.member_count || 0) + 1 } : t
        )
      );
      setMemberEmail('');
      setMemberName('');
      setMatchedMemberUser(null);
    } catch (err: any) {
      Alert.alert('Add Player Failed', err.message || 'Could not add player');
    } finally {
      setAddingMember(false);
    }
  };

  const loadTeams = async (q = search) => {
    try {
      const res = await apiRequest<{ teams: any[] }>(`/api/teams?q=${encodeURIComponent(q)}`);
      setTeams(res.teams || []);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void loadTeams(debouncedSearch);
  }, [debouncedSearch]);

  const toggleTeam = (tid: string) => {
    if (multiSelect) {
      onSelectIds(
        selectedIds.includes(tid)
          ? selectedIds.filter((x) => x !== tid)
          : [...selectedIds, tid]
      );
    } else {
      onSelectIds([tid]);
    }
  };

  const handleCreateTeam = async () => {
    if (!name.trim()) {
      Alert.alert('Name Required', 'Enter team name.');
      return;
    }
    try {
      const res = await apiRequest<{ team: any }>('/api/teams', {
        method: 'POST',
        body: {
          name: name.trim(),
          short_name: shortName.trim() || undefined,
          city: city.trim(),
          color,
          captain_email: captainEmail.trim() || undefined,
          captain_name: captainName.trim() || undefined,
        },
      });
      const t = res.team;
      setTeams((prev) => [t, ...prev]);
      if (multiSelect) {
        onSelectIds([...selectedIds, t.id]);
      } else {
        onSelectIds([t.id]);
      }
      setCreatedTeam(t);
      setName('');
      setShortName('');
      setCity('');
      setCaptainEmail('');
      setCaptainName('');
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Could not create team');
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <Text style={styles.label}>{label}</Text>
        <TouchableOpacity
          style={styles.newTeamBtn}
          onPress={() => {
            setCreatedTeam(null);
            setCreateOpen(true);
          }}
        >
          <Text style={styles.newTeamBtnText}>+ Create Team</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.searchBar}>
        <Ionicons name="search-outline" size={17} color={Colors.cbTextMuted} />
        <TextInput
          style={styles.searchInput}
          placeholder="Search any registered team by name or city..."
          value={search}
          onChangeText={setSearch}
        />
      </View>

      <ScrollView style={styles.teamListBox} nestedScrollEnabled>
        {teams.map((t) => {
          const isSel = selectedIds.includes(t.id);
          return (
            <TouchableOpacity
              key={t.id}
              style={[styles.teamRow, isSel && styles.teamRowActive]}
              onPress={() => toggleTeam(t.id)}
            >
              <View style={[styles.crest, { backgroundColor: t.color || Colors.cbGreen }]}>
                <Text style={styles.crestText}>{t.short_name}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.teamName}>{t.name}</Text>
                <Text style={styles.teamMeta}>
                  {t.city || 'Club'} • {t.member_count || 0} Players
                  {t.captain_name ? ` • Capt: ${t.captain_name}` : ''}
                </Text>
              </View>
              <Ionicons
                name={isSel ? 'checkmark-circle' : 'ellipse-outline'}
                size={22}
                color={isSel ? Colors.cbGreen : Colors.cbBorder}
              />
            </TouchableOpacity>
          );
        })}
        {teams.length === 0 && (
          <Text style={styles.emptyText}>No matching teams found. Tap "+ Create Team" above.</Text>
        )}
      </ScrollView>

      {/* Inline Create Team + Invite Links Modal */}
      <Modal visible={createOpen} transparent animationType="slide">
        <View style={styles.overlay}>
          <View style={styles.modalCard}>
            {createdTeam ? (
              <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
                <Text style={styles.modalTitle}>{createdTeam.name} Created</Text>
                <Text style={styles.teamMeta}>
                  Add all team members below (registered users auto-lock roles by Email ID), then tap Done.
                </Text>

                {/* Inline Add Players to Newly Created Team */}
                <View style={styles.linkBox}>
                  <Text style={styles.linkLabel}>
                    Add Team Members ({addedMembers.length} added here)
                  </Text>
                  <TextInput
                    style={styles.input}
                    placeholder="Player Email ID (if on CriSco)"
                    keyboardType="email-address"
                    autoCapitalize="none"
                    value={memberEmail}
                    onChangeText={setMemberEmail}
                  />
                  {matchedMemberUser && (
                    <Text style={{ fontSize: 11.5, color: Colors.cbGreenDark, fontWeight: '700' }}>
                      Registered: {matchedMemberUser.name} ({matchedMemberUser.playing_role}) — Roles Frozen
                    </Text>
                  )}
                  <TextInput
                    style={[
                      styles.input,
                      matchedMemberUser && { backgroundColor: '#EEF2F6', color: Colors.cbTextMuted },
                    ]}
                    editable={!matchedMemberUser}
                    placeholder="Player Name (for unregistered guest)"
                    value={memberName}
                    onChangeText={setMemberName}
                  />
                  {!matchedMemberUser && (
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
                      {['Batter', 'Bowler', 'Batting Allrounder', 'WK-Batter'].map((r) => (
                        <TouchableOpacity
                          key={r}
                          style={[
                            styles.miniChip,
                            memberRole === r && { backgroundColor: Colors.cbHero, borderColor: Colors.cbHero },
                          ]}
                          onPress={() => setMemberRole(r)}
                        >
                          <Text
                            style={[
                              styles.miniChipText,
                              memberRole === r && { color: '#FFFFFF' },
                            ]}
                          >
                            {r}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  )}
                  <TouchableOpacity
                    style={[styles.shareBtn, { backgroundColor: Colors.cbHero }]}
                    disabled={addingMember}
                    onPress={handleAddMemberInline}
                  >
                    <Ionicons name="person-add-outline" size={15} color="#FFFFFF" />
                    <Text style={styles.shareBtnText}>
                      {addingMember ? 'Adding...' : 'Add Player to Team'}
                    </Text>
                  </TouchableOpacity>
                  {addedMembers.length > 0 && (
                    <View style={{ marginTop: 6, gap: 3 }}>
                      {addedMembers.map((m: any) => (
                        <Text key={m.id} style={{ fontSize: 12, color: Colors.cbText, fontWeight: '600' }}>
                          • {m.formattedName || m.display_name} ({m.playing_role})
                        </Text>
                      ))}
                    </View>
                  )}
                </View>

                <View style={styles.linkBox}>
                  <Text style={styles.linkLabel}>Captain Invite Link</Text>
                  <Text style={styles.linkUrl} numberOfLines={1}>
                    {buildTeamInviteUrl(createdTeam.captain_invite_code || createdTeam.invite_code)}
                  </Text>
                  <TouchableOpacity
                    style={styles.shareBtn}
                    onPress={() =>
                      shareTeamInvite({
                        teamName: createdTeam.name,
                        code: createdTeam.captain_invite_code || createdTeam.invite_code,
                        role: 'captain',
                      })
                    }
                  >
                    <Ionicons name="share-social-outline" size={16} color="#FFFFFF" />
                    <Text style={styles.shareBtnText}>Send Captain Link</Text>
                  </TouchableOpacity>
                </View>

                <View style={styles.linkBox}>
                  <Text style={styles.linkLabel}>Player Invite Link</Text>
                  <Text style={styles.linkUrl} numberOfLines={1}>
                    {buildTeamInviteUrl(createdTeam.invite_code)}
                  </Text>
                  <TouchableOpacity
                    style={[styles.shareBtn, { backgroundColor: Colors.cbLinkBlue }]}
                    onPress={() =>
                      shareTeamInvite({
                        teamName: createdTeam.name,
                        code: createdTeam.invite_code,
                        role: 'player',
                      })
                    }
                  >
                    <Ionicons name="share-social-outline" size={16} color="#FFFFFF" />
                    <Text style={styles.shareBtnText}>Send Player Link</Text>
                  </TouchableOpacity>
                </View>

                <TouchableOpacity
                  style={styles.doneBtn}
                  onPress={() => {
                    setCreateOpen(false);
                    setCreatedTeam(null);
                    setAddedMembers([]);
                  }}
                >
                  <Text style={styles.doneBtnText}>Done</Text>
                </TouchableOpacity>
              </ScrollView>
            ) : (
              <ScrollView>
                <Text style={styles.modalTitle}>Create New Team</Text>

                <Text style={styles.fieldLabel}>Team Name *</Text>
                <TextInput style={styles.input} placeholder="e.g. Royal Turf XI" value={name} onChangeText={setName} />

                <Text style={styles.fieldLabel}>Short Code</Text>
                <TextInput
                  style={styles.input}
                  placeholder="RTX"
                  maxLength={5}
                  autoCapitalize="characters"
                  value={shortName}
                  onChangeText={setShortName}
                />

                <Text style={styles.fieldLabel}>City</Text>
                <TextInput style={styles.input} placeholder="Mumbai" value={city} onChangeText={setCity} />

                <Text style={styles.fieldLabel}>Team Color</Text>
                <View style={styles.colorRow}>
                  {TEAM_COLORS.map((c) => (
                    <TouchableOpacity
                      key={c}
                      style={[styles.colorDot, { backgroundColor: c }, color === c && styles.colorDotActive]}
                      onPress={() => setColor(c)}
                    />
                  ))}
                </View>

                <Text style={styles.fieldLabel}>Captain Email ID</Text>
                <TextInput
                  style={styles.input}
                  placeholder="captain@gmail.com (optional)"
                  keyboardType="email-address"
                  autoCapitalize="none"
                  value={captainEmail}
                  onChangeText={setCaptainEmail}
                />

                <Text style={styles.fieldLabel}>Captain Name</Text>
                <TextInput style={styles.input} placeholder="Optional" value={captainName} onChangeText={setCaptainName} />

                <View style={styles.modalActions}>
                  <TouchableOpacity style={styles.cancelBtn} onPress={() => setCreateOpen(false)}>
                    <Text style={{ fontWeight: '700' }}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.saveBtn} onPress={handleCreateTeam}>
                    <Text style={{ color: '#FFFFFF', fontWeight: '800' }}>Create & Add</Text>
                  </TouchableOpacity>
                </View>
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { marginTop: 10 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  label: { fontSize: 12.5, fontWeight: '700', color: Colors.cbText },
  newTeamBtn: { backgroundColor: Colors.cbGreenLight, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 6 },
  newTeamBtnText: { color: Colors.cbGreenDark, fontWeight: '800', fontSize: 12 },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: Colors.cbBorder,
    borderRadius: 11,
    paddingHorizontal: 11,
    backgroundColor: Colors.cbSurface,
  },
  searchInput: { flex: 1, paddingVertical: 9, fontSize: 13.5, color: Colors.cbText, ...(cleanInputStyle || {}) },
  teamListBox: {
    maxHeight: 200,
    borderWidth: 1,
    borderColor: Colors.cbBorder,
    borderRadius: 12,
    marginTop: 6,
    backgroundColor: '#FFFFFF',
  },
  teamRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 11,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  teamRowActive: { backgroundColor: '#ECFDF5' },
  crest: { width: 32, height: 32, borderRadius: 16, justifyContent: 'center', alignItems: 'center' },
  crestText: { color: '#FFFFFF', fontSize: 10, fontWeight: '900' },
  teamName: { fontSize: 13.5, fontWeight: '700', color: Colors.cbText },
  teamMeta: { fontSize: 11.5, color: Colors.cbTextMuted },
  emptyText: { padding: 14, textAlign: 'center', color: Colors.cbTextMuted, fontSize: 12.5 },
  overlay: { flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.55)', justifyContent: 'center', padding: 16 },
  modalCard: { backgroundColor: '#FFFFFF', borderRadius: 18, padding: 18, maxHeight: '88%', maxWidth: 460, width: '100%', alignSelf: 'center', ...cardElevation },
  modalTitle: { fontSize: 17.5, fontWeight: '800', color: Colors.cbText, marginBottom: 6 },
  fieldLabel: { fontSize: 12, fontWeight: '700', color: Colors.cbText, marginTop: 10, marginBottom: 4 },
  input: { borderWidth: 1, borderColor: Colors.cbBorder, borderRadius: 10, paddingHorizontal: 11, paddingVertical: 9, backgroundColor: Colors.cbSurface, fontSize: 14, color: Colors.cbText, ...(cleanInputStyle || {}) },
  colorRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
  colorDot: { width: 28, height: 28, borderRadius: 14 },
  colorDotActive: { borderWidth: 3, borderColor: '#0F172A' },
  modalActions: { flexDirection: 'row', gap: 10, marginTop: 14 },
  cancelBtn: { flex: 1, backgroundColor: '#E2E8F0', paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
  saveBtn: { flex: 1, backgroundColor: Colors.cbHero, paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
  linkBox: { backgroundColor: Colors.cbSurface, padding: 10, borderRadius: 8, marginTop: 10, gap: 5 },
  linkLabel: { fontSize: 12, fontWeight: '800', color: Colors.cbText },
  linkUrl: { fontSize: 11.5, color: Colors.cbTextMuted },
  shareBtn: { flexDirection: 'row', gap: 6, backgroundColor: Colors.cbGreen, paddingVertical: 9, borderRadius: 6, justifyContent: 'center', alignItems: 'center', marginTop: 4 },
  shareBtnText: { color: '#FFFFFF', fontWeight: '800', fontSize: 12.5 },
  doneBtn: { backgroundColor: Colors.cbDarkBar, paddingVertical: 12, borderRadius: 8, alignItems: 'center', marginTop: 14 },
  doneBtnText: { color: '#FFFFFF', fontWeight: '800', fontSize: 14 },
  miniChip: {
    borderWidth: 1,
    borderColor: Colors.cbBorder,
    borderRadius: 12,
    paddingHorizontal: 9,
    paddingVertical: 5,
    backgroundColor: '#FFFFFF',
  },
  miniChipText: { fontSize: 11, fontWeight: '700', color: Colors.cbText },
});
