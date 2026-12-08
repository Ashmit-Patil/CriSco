import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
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
import { useResponsiveLayout } from '../../src/utils/responsive';

const BOWL_STYLES = ['Fast', 'Medium Fast', 'Leg Break', 'Off Break', 'Slow Left-Arm Orthodox', 'None'];
const PLAYING_ROLES = ['Batter', 'Bowler', 'Batting Allrounder', 'Bowling Allrounder', 'WK-Batter'];

export default function TeamDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const { bottomSafePadding, horizontalPadding, contentMaxWidth } = useResponsiveLayout();

  const [data, setData] = useState<any>(null);
  const [addModalOpen, setAddModalOpen] = useState(false);

  // Add player fields
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [batHand, setBatHand] = useState<'right' | 'left'>('right');
  const [bowlArm, setBowlArm] = useState<'right' | 'left'>('right');
  const [bowlStyle, setBowlStyle] = useState('Medium Fast');
  const [role, setRole] = useState('Batter');

  // Registered user auto-lookup state (freezes roles when found)
  const [lookingUpEmail, setLookingUpEmail] = useState(false);
  const [matchedUser, setMatchedUser] = useState<any | null>(null);

  // Edit unregistered guest player modal
  const [editingMember, setEditingMember] = useState<any | null>(null);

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
    }, [id, user?.id])
  );

  // Lookup email automatically while typing in Add Player modal
  useEffect(() => {
    if (!addModalOpen) return;
    const trimmed = email.trim();
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setMatchedUser(null);
      setLookingUpEmail(false);
      return;
    }

    let cancelled = false;
    setLookingUpEmail(true);
    const t = setTimeout(async () => {
      try {
        const res = await apiRequest<{ found: boolean; user: any | null }>(
          `/api/users/lookup?email=${encodeURIComponent(trimmed)}`
        );
        if (cancelled) return;
        if (res.found && res.user) {
          setMatchedUser(res.user);
          setName(res.user.name || '');
          setBatHand(res.user.batting_hand === 'left' ? 'left' : 'right');
          setBowlArm(res.user.bowling_arm === 'left' ? 'left' : 'right');
          setBowlStyle(res.user.bowling_style || 'Medium Fast');
          setRole(res.user.playing_role || 'Batter');
        } else {
          setMatchedUser(null);
        }
      } catch {
        if (!cancelled) setMatchedUser(null);
      } finally {
        if (!cancelled) setLookingUpEmail(false);
      }
    }, 320);

    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [email, addModalOpen]);

  if (!data) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: Colors.cbBg }}>
        <ActivityIndicator size="large" color={Colors.cbGreen} />
      </View>
    );
  }

  const team = data.team;
  const st = data.stats;
  const permissions = data.permissions || {};
  const canShareLinks = Boolean(permissions.canShareLinks);
  const canManageRoster = Boolean(permissions.canManageRoster);
  const isHostOrCaptain = Boolean(permissions.isHostOrCaptain);

  const resetForm = () => {
    setEmail('');
    setName('');
    setBatHand('right');
    setBowlArm('right');
    setBowlStyle('Medium Fast');
    setRole('Batter');
    setMatchedUser(null);
    setLookingUpEmail(false);
  };

  const openAddModal = () => {
    resetForm();
    setAddModalOpen(true);
  };

  const openEditGuestModal = (member: any) => {
    if (member.isRegistered || member.user_id) return;
    setEditingMember(member);
    setName(member.display_name || '');
    setBatHand(member.batting_hand === 'left' ? 'left' : 'right');
    setBowlArm(member.bowling_arm === 'left' ? 'left' : 'right');
    setBowlStyle(member.bowling_style || 'Medium Fast');
    setRole(member.playing_role || 'Batter');
  };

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
          name: matchedUser ? matchedUser.name : name.trim() || undefined,
          batting_hand: matchedUser ? matchedUser.batting_hand : batHand,
          bowling_arm: matchedUser ? matchedUser.bowling_arm : bowlArm,
          bowling_style: matchedUser ? matchedUser.bowling_style : bowlStyle,
          playing_role: matchedUser ? matchedUser.playing_role : role,
        },
      });
      resetForm();
      setAddModalOpen(false);
      load();
    } catch (err: any) {
      Alert.alert('Add Player Failed', err.message || 'Could not add player');
    }
  };

  const handleSaveGuestRoles = async () => {
    if (!editingMember) return;
    try {
      await apiRequest(`/api/teams/${id}/members/${editingMember.id}`, {
        method: 'PATCH',
        body: {
          display_name: name.trim() || editingMember.display_name,
          batting_hand: batHand,
          bowling_arm: bowlArm,
          bowling_style: bowlStyle,
          playing_role: role,
        },
      });
      setEditingMember(null);
      resetForm();
      load();
    } catch (err: any) {
      Alert.alert('Update Failed', err.message || 'Could not update player roles');
    }
  };

  const confirmRemoveMember = (member: any) => {
    const executeRemove = async () => {
      try {
        await apiRequest(`/api/teams/${id}/members/${member.id}`, { method: 'DELETE' });
        load();
      } catch (err: any) {
        Alert.alert('Remove Failed', err.message || 'Could not remove player');
      }
    };

    const msg = `Remove ${member.formattedName} from ${team.name}?`;
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      if (window.confirm(msg)) void executeRemove();
      return;
    }
    Alert.alert('Remove Player', msg, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => void executeRemove() },
    ]);
  };

  const rolesFrozen = Boolean(matchedUser);

  const renderRoleSelectors = (disabled: boolean) => (
    <View style={disabled ? styles.frozenWrap : undefined}>
      {disabled && (
        <View style={styles.frozenBanner}>
          <Ionicons name="lock-closed" size={14} color={Colors.cbGreenDark} />
          <Text style={styles.frozenText}>
            Roles locked to {matchedUser?.name}'s registered CriSco profile
          </Text>
        </View>
      )}

      <Text style={styles.label}>Batting Hand</Text>
      <View style={styles.chipRow}>
        {(['right', 'left'] as const).map((h) => (
          <TouchableOpacity
            key={h}
            disabled={disabled}
            style={[styles.chip, batHand === h && styles.chipActive, disabled && styles.chipLocked]}
            onPress={() => setBatHand(h)}
          >
            <Text style={[styles.chipText, batHand === h && styles.chipTextActive]}>
              {h === 'right' ? 'Right Hand' : 'Left Hand'}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <Text style={styles.label}>Bowling Arm</Text>
      <View style={styles.chipRow}>
        {(['right', 'left'] as const).map((a) => (
          <TouchableOpacity
            key={a}
            disabled={disabled}
            style={[styles.chip, bowlArm === a && styles.chipActive, disabled && styles.chipLocked]}
            onPress={() => setBowlArm(a)}
          >
            <Text style={[styles.chipText, bowlArm === a && styles.chipTextActive]}>
              {a === 'right' ? 'Right Arm' : 'Left Arm'}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <Text style={styles.label}>Bowling Style</Text>
      <View style={styles.chipRow}>
        {BOWL_STYLES.map((stName) => (
          <TouchableOpacity
            key={stName}
            disabled={disabled}
            style={[
              styles.chip,
              bowlStyle === stName && styles.chipActive,
              disabled && styles.chipLocked,
            ]}
            onPress={() => setBowlStyle(stName)}
          >
            <Text style={[styles.chipText, bowlStyle === stName && styles.chipTextActive]}>
              {stName}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <Text style={styles.label}>Playing Role</Text>
      <View style={styles.chipRow}>
        {PLAYING_ROLES.map((rName) => (
          <TouchableOpacity
            key={rName}
            disabled={disabled}
            style={[styles.chip, role === rName && styles.chipActive, disabled && styles.chipLocked]}
            onPress={() => setRole(rName)}
          >
            <Text style={[styles.chipText, role === rName && styles.chipTextActive]}>{rName}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: Colors.cbBg }}
      contentContainerStyle={{ padding: horizontalPadding, paddingBottom: bottomSafePadding }}
    >
      <View style={[styles.centerColumn, { maxWidth: contentMaxWidth }]}>
        <View style={styles.heroCard}>
          <View style={[styles.badge, { backgroundColor: team.color || Colors.cbGreen }]}>
            <Text style={styles.badgeText}>{team.short_name}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>{team.name}</Text>
            <Text style={styles.meta}>
              {team.city || 'Local'}
              {canShareLinks && team.invite_code ? (
                <>
                  {' • Invite Code: '}
                  <Text style={{ fontWeight: '800', color: Colors.cbGreenDark }}>
                    {team.invite_code}
                  </Text>
                </>
              ) : null}
            </Text>
            <Text style={styles.meta}>
              Played: {st.played} • Won: {st.won} • Lost: {st.lost} • {st.totalRuns} Runs
            </Text>
          </View>
        </View>

        {/* ONLY Captain / Host can view & share team invite / captain links */}
        {canShareLinks && (team.captain_invite_code || team.invite_code) ? (
          <View style={styles.inviteCard}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text style={[styles.sectionTitle, { marginBottom: 0 }]}>Captain & Team Invite Links</Text>
              <View style={styles.hostBadge}>
                <Ionicons name="shield-checkmark" size={12} color={Colors.cbGreenDark} />
                <Text style={styles.hostBadgeText}>Host / Captain Only</Text>
              </View>
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {team.invite_code ? (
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
              ) : null}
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
            {team.invite_code ? (
              <Text style={styles.linkPreview} selectable>
                Player: {buildTeamInviteUrl(team.invite_code)}
              </Text>
            ) : null}
            {team.captain_invite_code ? (
              <Text style={styles.linkPreview} selectable>
                Captain: {buildTeamInviteUrl(team.captain_invite_code)}
              </Text>
            ) : null}
          </View>
        ) : null}

        {canManageRoster && (
          <TouchableOpacity style={styles.addBtn} activeOpacity={0.88} onPress={openAddModal}>
            <Text style={styles.addBtnText}>+ Add Player by Email ID or Name</Text>
          </TouchableOpacity>
        )}

        {/* Squads */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Squad ({data.members.length} Players)</Text>
          {data.members.length === 0 ? (
            <Text style={styles.emptyInline}>No players added yet.</Text>
          ) : (
            data.members.map((m: any) => {
              const isReg = Boolean(m.isRegistered || m.user_id);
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
                  <View style={{ flex: 1, marginRight: 8 }}>
                    <PlayerLink
                      playerKey={m.playerKey}
                      label={`${m.formattedName}${m.is_captain ? ' (c)' : ''}${m.is_wk ? ' (wk)' : ''}`}
                    />
                    <Text style={styles.meta}>
                      {m.playing_role} • {m.batting_hand === 'right' ? 'RHB' : 'LHB'} •{' '}
                      {m.bowling_arm === 'right' ? 'RA' : 'LA'} {m.bowling_style}
                    </Text>
                  </View>

                  <View style={styles.memberActions}>
                    <View style={[styles.statusPill, { backgroundColor: statusBg }]}>
                      <Text style={[styles.statusPillText, { color: statusFg }]}>
                        {m.status === 'active' ? 'Active' : m.status === 'pending' ? 'Pending' : 'Guest #'}
                      </Text>
                    </View>

                    {/* Only scorer/host/captain can set/edit roles for UNREGISTERED players; registered roles are frozen */}
                    {canManageRoster && !isReg && (
                      <TouchableOpacity
                        style={styles.iconActionBtn}
                        onPress={() => openEditGuestModal(m)}
                      >
                        <Ionicons name="create-outline" size={16} color={Colors.cbHero} />
                      </TouchableOpacity>
                    )}

                    {/* Only captain/host can remove players from the team */}
                    {isHostOrCaptain && (
                      <TouchableOpacity
                        style={styles.removeActionBtn}
                        onPress={() => confirmRemoveMember(m)}
                      >
                        <Ionicons name="trash-outline" size={16} color={Colors.cbWicketRed} />
                      </TouchableOpacity>
                    )}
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

                <Text style={styles.label}>Email ID (registered players auto-fill & enter directly)</Text>
                <TextInput
                  style={[styles.input, cleanInputStyle]}
                  placeholder="player@example.com (optional if unregistered)"
                  placeholderTextColor="#94A3B8"
                  keyboardType="email-address"
                  autoCapitalize="none"
                  value={email}
                  onChangeText={setEmail}
                />

                {lookingUpEmail && (
                  <Text style={styles.lookupHint}>Checking registered CriSco account...</Text>
                )}

                {matchedUser && (
                  <View style={styles.matchedCard}>
                    <Ionicons name="checkmark-circle" size={18} color={Colors.cbGreenDark} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.matchedTitle}>Registered Player: {matchedUser.name}</Text>
                      <Text style={styles.matchedSub}>
                        {matchedUser.playing_role} • {matchedUser.batting_hand === 'right' ? 'RHB' : 'LHB'} •{' '}
                        {matchedUser.bowling_arm === 'right' ? 'RA' : 'LA'} {matchedUser.bowling_style}
                      </Text>
                    </View>
                  </View>
                )}

                <Text style={styles.label}>
                  Player Name {rolesFrozen ? '(auto-filled)' : '(unregistered #player)'}
                </Text>
                <TextInput
                  style={[
                    styles.input,
                    cleanInputStyle,
                    rolesFrozen && { backgroundColor: '#EEF2F6', color: Colors.cbTextMuted },
                  ]}
                  editable={!rolesFrozen}
                  placeholder="e.g. Rohit Sharma"
                  placeholderTextColor="#94A3B8"
                  value={name}
                  onChangeText={setName}
                />

                {renderRoleSelectors(rolesFrozen)}

                <View style={{ flexDirection: 'row', gap: 10, marginTop: 18 }}>
                  <TouchableOpacity
                    style={styles.cancelBtn}
                    onPress={() => {
                      resetForm();
                      setAddModalOpen(false);
                    }}
                  >
                    <Text style={{ fontWeight: '700', color: Colors.cbText }}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.saveBtn} onPress={handleAddPlayer}>
                    <Text style={{ color: '#FFFFFF', fontWeight: '800' }}>
                      {matchedUser ? 'Add Registered Player' : 'Add Player'}
                    </Text>
                  </TouchableOpacity>
                </View>
              </ScrollView>
            </View>
          </View>
        </Modal>

        {/* Edit Unregistered Guest Roles Modal */}
        <Modal visible={Boolean(editingMember)} transparent animationType="slide">
          <View style={styles.modalOverlay}>
            <View style={styles.modalCard}>
              <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
                <Text style={styles.sectionTitle}>Edit Guest Player Roles</Text>
                <Text style={styles.label}>Display Name</Text>
                <TextInput
                  style={[styles.input, cleanInputStyle]}
                  value={name}
                  onChangeText={setName}
                />
                {renderRoleSelectors(false)}
                <View style={{ flexDirection: 'row', gap: 10, marginTop: 18 }}>
                  <TouchableOpacity
                    style={styles.cancelBtn}
                    onPress={() => {
                      setEditingMember(null);
                      resetForm();
                    }}
                  >
                    <Text style={{ fontWeight: '700', color: Colors.cbText }}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.saveBtn} onPress={handleSaveGuestRoles}>
                    <Text style={{ color: '#FFFFFF', fontWeight: '800' }}>Save Roles</Text>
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
  centerColumn: { width: '100%', alignSelf: 'center', gap: 12 },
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
  hostBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.cbGreenLight,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
  },
  hostBadgeText: { fontSize: 10.5, fontWeight: '800', color: Colors.cbGreenDark },
  inviteBtn: {
    flex: 1,
    flexDirection: 'row',
    gap: 6,
    borderRadius: 11,
    paddingVertical: 11,
    justifyContent: 'center',
    alignItems: 'center',
  },
  linkPreview: { fontSize: 11, color: Colors.cbTextMuted },
  addBtn: {
    backgroundColor: Colors.cbHero,
    borderRadius: 14,
    paddingVertical: 13,
    alignItems: 'center',
    ...cardElevation,
  },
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
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  memberActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  statusPill: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 12 },
  statusPillText: { fontSize: 11, fontWeight: '800' },
  iconActionBtn: {
    width: 30,
    height: 30,
    borderRadius: 8,
    backgroundColor: Colors.cbGreenLight,
    justifyContent: 'center',
    alignItems: 'center',
  },
  removeActionBtn: {
    width: 30,
    height: 30,
    borderRadius: 8,
    backgroundColor: '#FEE2E2',
    justifyContent: 'center',
    alignItems: 'center',
  },
  matchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  matchTitle: { fontSize: 13.5, fontWeight: '700', color: Colors.cbText },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'center',
    padding: 16,
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 18,
    maxHeight: '88%',
    maxWidth: 480,
    width: '100%',
    alignSelf: 'center',
  },
  label: { fontSize: 12, fontWeight: '700', color: Colors.cbText, marginTop: 10, marginBottom: 5 },
  input: {
    borderWidth: 1,
    borderColor: Colors.cbBorder,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    backgroundColor: Colors.cbSurface,
    fontSize: 14,
    color: Colors.cbText,
  },
  lookupHint: { fontSize: 11.5, color: Colors.cbTextMuted, marginTop: 4, fontStyle: 'italic' },
  matchedCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 8,
    padding: 10,
    borderRadius: 10,
    backgroundColor: Colors.cbGreenLight,
    borderWidth: 1,
    borderColor: Colors.cbGreenSoft,
  },
  matchedTitle: { fontSize: 13, fontWeight: '800', color: Colors.cbGreenDark },
  matchedSub: { fontSize: 11.5, color: Colors.cbHero, marginTop: 1 },
  frozenWrap: { opacity: 0.72 },
  frozenBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.cbGreenLight,
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 7,
    marginTop: 10,
  },
  frozenText: { fontSize: 11.5, fontWeight: '700', color: Colors.cbGreenDark, flex: 1 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  chip: {
    borderWidth: 1,
    borderColor: Colors.cbBorder,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: Colors.cbSurface,
  },
  chipActive: { backgroundColor: Colors.cbHero, borderColor: Colors.cbHero },
  chipLocked: { opacity: 0.78 },
  chipText: { fontSize: 11.5, color: Colors.cbText, fontWeight: '600' },
  chipTextActive: { color: '#FFFFFF', fontWeight: '700' },
  cancelBtn: {
    flex: 1,
    backgroundColor: '#E2E8F0',
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
  },
  saveBtn: {
    flex: 1,
    backgroundColor: Colors.cbHero,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
  },
});
