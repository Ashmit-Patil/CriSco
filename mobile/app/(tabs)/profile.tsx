import React, { useCallback, useState } from 'react';
import {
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
import * as ImagePicker from 'expo-image-picker';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { cardElevation, cleanInputStyle, Colors } from '../../src/theme/colors';
import { useAuth } from '../../src/context/AuthContext';
import { apiRequest } from '../../src/services/api';
import { DatePickerField } from '../../src/components/DatePickerField';
import { CricketEmblem } from '../../src/components/CriScoIcons';
import { ConnectionsModal } from '../../src/components/ConnectionsModal';
import { LazyImage } from '../../src/components/LazyImage';

const BOWLING_STYLES = ['Fast', 'Medium Fast', 'Leg Break', 'Off Break', 'Slow Left-Arm Orthodox', 'None'];
const PLAYING_ROLES = ['Batter', 'Bowler', 'Batting Allrounder', 'Bowling Allrounder', 'WK-Batter'];
const GENDERS = ['Male', 'Female', 'Other'];

export default function ProfileTab() {
  const router = useRouter();
  const { user, refreshUser, logout } = useAuth();
  const [profileData, setProfileData] = useState<any>(null);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [editing, setEditing] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [connModalOpen, setConnModalOpen] = useState(false);
  const [connTab, setConnTab] = useState<'followers' | 'following'>('followers');

  // Edit fields
  const [name, setName] = useState('');
  const [dob, setDob] = useState('');
  const [battingHand, setBattingHand] = useState<'right' | 'left'>('right');
  const [bowlingArm, setBowlingArm] = useState<'right' | 'left'>('right');
  const [bowlingStyle, setBowlingStyle] = useState('Medium Fast');
  const [playingRole, setPlayingRole] = useState('Batting Allrounder');
  const [gender, setGender] = useState('Male');
  const [location, setLocation] = useState('');
  const [requireApproval, setRequireApproval] = useState(false);

  const loadData = async () => {
    if (!user) return;
    try {
      const [pRes, nRes] = await Promise.all([
        apiRequest(`/api/users/profile/${encodeURIComponent(`user:${user.id}`)}`),
        apiRequest<{ notifications: any[] }>('/api/users/notifications'),
      ]);
      setProfileData(pRes);
      setNotifications(nRes.notifications || []);
      setName(user.name);
      setDob(user.dob || '');
      setBattingHand(user.batting_hand);
      setBowlingArm(user.bowling_arm);
      setBowlingStyle(user.bowling_style);
      setPlayingRole(user.playing_role);
      setGender(user.gender || 'Male');
      setLocation(user.location);
      setRequireApproval(Boolean(user.require_team_approval));
    } catch {
      // ignore
    }
  };

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [user?.id])
  );

  if (!user) {
    return (
      <View style={styles.guestWrap}>
        <View style={styles.guestCard}>
          <CricketEmblem size={58} />
          <Text style={styles.guestTitle}>Your CriSco Locker</Text>
          <Text style={styles.guestSub}>
            Sign in to track your career stats, trophies, badges, team squads, and host live matches.
          </Text>
          <TouchableOpacity style={styles.primaryBtn} onPress={() => router.push('/(auth)/login')}>
            <Text style={styles.primaryBtnText}>Sign In / Create Account</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  const pickAvatar = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.4,
      base64: true,
    });
    if (!res.canceled && res.assets[0]) {
      const uri = res.assets[0].base64
        ? `data:image/jpeg;base64,${res.assets[0].base64}`
        : res.assets[0].uri;
      await apiRequest('/api/users/me', { method: 'PATCH', body: { avatar_url: uri } });
      await refreshUser();
      loadData();
    }
  };

  const saveProfile = async () => {
    try {
      await apiRequest('/api/users/me', {
        method: 'PATCH',
        body: {
          name,
          dob,
          batting_hand: battingHand,
          bowling_arm: bowlingArm,
          bowling_style: bowlingStyle,
          playing_role: playingRole,
          gender,
          location,
          require_team_approval: requireApproval,
        },
      });
      await refreshUser();
      setEditing(false);
      loadData();
      Alert.alert('Saved', 'Your cricketing profile has been updated.');
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Update failed');
    }
  };

  const toggleApproval = async (val: boolean) => {
    setRequireApproval(val);
    await apiRequest('/api/users/me', { method: 'PATCH', body: { require_team_approval: val } });
    await refreshUser();
  };

  const acceptTeamInvite = async (notif: any) => {
    try {
      const payload = JSON.parse(notif.payload_json || '{}');
      if (payload.teamId) {
        await apiRequest(`/api/teams/${payload.teamId}/accept`, { method: 'POST' });
      }
      await apiRequest(`/api/users/notifications/${notif.id}/read`, { method: 'POST' });
      loadData();
      Alert.alert('Accepted', 'You are now an active member of the team.');
    } catch {
      // ignore
    }
  };

  const stats = profileData?.careerStats;
  const trophies = profileData?.trophies;

  return (
    <ScrollView style={{ flex: 1, backgroundColor: Colors.cbBg }} contentContainerStyle={styles.container}>
      <View style={styles.centerColumn}>
        {/* Profile Header Card */}
        <View style={styles.card}>
          <View style={styles.headerRow}>
            <TouchableOpacity onPress={pickAvatar} style={styles.avatarWrap}>
              {user.avatar_url ? (
                <LazyImage source={user.avatar_url} style={styles.avatarImg} />
              ) : (
                <View style={styles.avatarFallback}>
                  <Text style={styles.avatarInitials}>{user.name.slice(0, 2).toUpperCase()}</Text>
                </View>
              )}
              <Text style={styles.photoHint}>Change</Text>
            </TouchableOpacity>
            <View style={{ flex: 1 }}>
              <Text style={styles.name}>{user.name}</Text>
              <Text style={styles.subMeta}>
                {user.playing_role} • {user.location}
              </Text>
              <Text style={styles.subMeta}>
                Bat: {user.batting_hand === 'right' ? 'Right' : 'Left'} • Bowl:{' '}
                {user.bowling_arm === 'right' ? 'Right' : 'Left'} {user.bowling_style}
              </Text>
              <Text style={styles.subMeta} numberOfLines={1}>
                {user.email} • DOB: {user.dob}
              </Text>
            </View>
            <TouchableOpacity style={styles.editBtn} onPress={() => setEditing(!editing)}>
              <Text style={styles.editBtnText}>{editing ? 'Cancel' : 'Edit'}</Text>
            </TouchableOpacity>
          </View>

          {/* Instagram-style Tappable Followers & Following Row */}
          {profileData?.connections && (
            <View style={styles.socialStrip}>
              <TouchableOpacity
                style={styles.socialCell}
                onPress={() => {
                  setConnTab('followers');
                  setConnModalOpen(true);
                }}
              >
                <Text style={styles.socialNum}>{profileData.connections.followersCount}</Text>
                <Text style={styles.socialLbl}>Followers</Text>
              </TouchableOpacity>
              <View style={styles.socialDivider} />
              <TouchableOpacity
                style={styles.socialCell}
                onPress={() => {
                  setConnTab('following');
                  setConnModalOpen(true);
                }}
              >
                <Text style={styles.socialNum}>{profileData.connections.followingCount}</Text>
                <Text style={styles.socialLbl}>Following</Text>
              </TouchableOpacity>
            </View>
          )}

          {/* Permission Preference */}
          <View style={styles.settingRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.settingTitle}>Team Invite Approval</Text>
              <Text style={styles.settingSub}>
                Require my approval before captains add me to a squad
              </Text>
            </View>
            <Switch value={requireApproval} onValueChange={toggleApproval} trackColor={{ true: Colors.cbGreen }} />
          </View>
        </View>

        {/* Edit Profile Form */}
        {editing && (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Edit Cricketing Profile</Text>
            <Text style={styles.label}>Player Name</Text>
            <TextInput style={[styles.input, cleanInputStyle]} value={name} onChangeText={setName} />
            <Text style={styles.label}>Date of Birth</Text>
            <DatePickerField value={dob} onChange={setDob} />
            <Text style={styles.label}>City / Location</Text>
            <TextInput style={[styles.input, cleanInputStyle]} value={location} onChangeText={setLocation} />

            <Text style={styles.label}>Gender</Text>
            <View style={styles.chipRow}>
              {GENDERS.map((g) => (
                <TouchableOpacity
                  key={g}
                  style={[styles.chip, gender === g && styles.chipActive]}
                  onPress={() => setGender(g)}
                >
                  <Text style={[styles.chipText, gender === g && styles.chipTextActive]}>{g}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.label}>Batting Hand</Text>
            <View style={styles.chipRow}>
              {(['right', 'left'] as const).map((h) => (
                <TouchableOpacity
                  key={h}
                  style={[styles.chip, battingHand === h && styles.chipActive]}
                  onPress={() => setBattingHand(h)}
                >
                  <Text style={[styles.chipText, battingHand === h && styles.chipTextActive]}>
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
                  style={[styles.chip, bowlingArm === a && styles.chipActive]}
                  onPress={() => setBowlingArm(a)}
                >
                  <Text style={[styles.chipText, bowlingArm === a && styles.chipTextActive]}>
                    {a === 'right' ? 'Right Arm' : 'Left Arm'}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.label}>Bowling Style</Text>
            <View style={styles.chipRow}>
              {BOWLING_STYLES.map((st) => (
                <TouchableOpacity
                  key={st}
                  style={[styles.chip, bowlingStyle === st && styles.chipActive]}
                  onPress={() => setBowlingStyle(st)}
                >
                  <Text style={[styles.chipText, bowlingStyle === st && styles.chipTextActive]}>{st}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.label}>Playing Role</Text>
            <View style={styles.chipRow}>
              {PLAYING_ROLES.map((r) => (
                <TouchableOpacity
                  key={r}
                  style={[styles.chip, playingRole === r && styles.chipActive]}
                  onPress={() => setPlayingRole(r)}
                >
                  <Text style={[styles.chipText, playingRole === r && styles.chipTextActive]}>{r}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <TouchableOpacity style={[styles.primaryBtn, { marginTop: 16 }]} onPress={saveProfile}>
              <Text style={styles.primaryBtnText}>Save Profile Changes</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Career Stats Summary (balanced 2x2 grid) */}
        {stats && (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Career Stats ({stats.matchesPlayed} Matches)</Text>
            <View style={styles.statsRow}>
              <View style={styles.statBox}>
                <Text style={styles.statVal}>{stats.batting.runs}</Text>
                <Text style={styles.statLbl}>Runs (HS {stats.batting.highScore})</Text>
              </View>
              <View style={styles.statBox}>
                <Text style={styles.statVal}>{stats.batting.strikeRate}</Text>
                <Text style={styles.statLbl}>Strike Rate</Text>
              </View>
            </View>
            <View style={[styles.statsRow, { marginTop: 8 }]}>
              <View style={styles.statBox}>
                <Text style={styles.statVal}>{stats.bowling.wickets}</Text>
                <Text style={styles.statLbl}>Wickets ({stats.bowling.bestBowling})</Text>
              </View>
              <View style={styles.statBox}>
                <Text style={styles.statVal}>{stats.avgMvpRating10}/10</Text>
                <Text style={styles.statLbl}>Avg MVP Rating</Text>
              </View>
            </View>
          </View>
        )}

        {/* Trophies & Badges */}
        {trophies && (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Trophies & Awards</Text>
            <View style={styles.trophyRow}>
              <View style={styles.trophyTile}>
                <Text style={styles.trophyNum}>{trophies.playerOfMatch}</Text>
                <Text style={styles.trophyLbl}>PoM</Text>
              </View>
              <View style={styles.trophyTile}>
                <Text style={styles.trophyNum}>{trophies.bestBatter}</Text>
                <Text style={styles.trophyLbl}>Best Bat</Text>
              </View>
              <View style={styles.trophyTile}>
                <Text style={styles.trophyNum}>{trophies.bestBowler}</Text>
                <Text style={styles.trophyLbl}>Best Bowl</Text>
              </View>
              <View style={styles.trophyTile}>
                <Text style={styles.trophyNum}>{trophies.manOfTournament}</Text>
                <Text style={styles.trophyLbl}>MoT</Text>
              </View>
            </View>
            {(profileData?.badges || []).length > 0 ? (
              <View style={[styles.chipRow, { marginTop: 10 }]}>
                {(profileData?.badges || []).map((b: any) => (
                  <View key={b.id} style={styles.badgePill}>
                    <Text style={styles.badgeText}>{b.title}</Text>
                  </View>
                ))}
              </View>
            ) : null}
          </View>
        )}

        {/* My Teams */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>My Teams</Text>
          {(profileData?.teams || []).length === 0 ? (
            <Text style={styles.emptyInline}>No teams joined yet. Create or join a squad in Teams.</Text>
          ) : (
            (profileData?.teams || []).map((t: any) => (
              <TouchableOpacity key={t.id} style={styles.teamLinkRow} onPress={() => router.push(`/team/${t.id}`)}>
                <Text style={styles.teamLinkText}>
                  {t.name} ({t.short_name}) {t.is_captain ? '• Captain' : ''}
                </Text>
                <Ionicons name="chevron-forward" size={16} color={Colors.cbTextMuted} />
              </TouchableOpacity>
            ))
          )}
        </View>

        {/* Connections */}
        {profileData?.connections && (
          <View style={styles.card}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <Text style={[styles.sectionTitle, { marginBottom: 0 }]}>Connections</Text>
              <View style={{ flexDirection: 'row', gap: 12 }}>
                <TouchableOpacity
                  onPress={() => {
                    setConnTab('followers');
                    setConnModalOpen(true);
                  }}
                >
                  <Text style={styles.connLink}>{profileData.connections.followersCount} Followers</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => {
                    setConnTab('following');
                    setConnModalOpen(true);
                  }}
                >
                  <Text style={styles.connLink}>{profileData.connections.followingCount} Following</Text>
                </TouchableOpacity>
              </View>
            </View>
            {profileData.connections.following.length === 0 ? (
              <Text style={styles.emptyInline}>
                Tap Followers or Following above to browse player connections.
              </Text>
            ) : (
              profileData.connections.following.slice(0, 3).map((f: any) => (
                <TouchableOpacity
                  key={f.id}
                  style={styles.teamLinkRow}
                  onPress={() => router.push(`/player/${encodeURIComponent(`user:${f.id}`)}`)}
                >
                  <Text style={styles.teamLinkText}>{f.name} ({f.playing_role})</Text>
                  <Ionicons name="chevron-forward" size={16} color={Colors.cbTextMuted} />
                </TouchableOpacity>
              ))
            )}
          </View>
        )}

        <ConnectionsModal
          visible={connModalOpen}
          onClose={() => setConnModalOpen(false)}
          playerName={user.name}
          initialTab={connTab}
          followers={profileData?.connections?.followers || []}
          following={profileData?.connections?.following || []}
          viewerFollowingIds={profileData?.viewerFollowingIds || []}
          onChanged={loadData}
        />

        {/* Notifications */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Notifications ({notifications.length})</Text>
          {notifications.length === 0 && <Text style={styles.emptyInline}>No new notifications.</Text>}
          {notifications.map((n) => (
            <View key={n.id} style={styles.notifRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.notifTitle}>{n.title}</Text>
                <Text style={styles.subMeta}>{n.message}</Text>
              </View>
              {n.type === 'team_invite' && !n.is_read && (
                <TouchableOpacity style={styles.acceptBtn} onPress={() => acceptTeamInvite(n)}>
                  <Text style={styles.acceptBtnText}>Accept</Text>
                </TouchableOpacity>
              )}
            </View>
          ))}
        </View>

        <TouchableOpacity
          style={styles.fullProfileBtn}
          onPress={() => router.push(`/player/${encodeURIComponent(`user:${user.id}`)}`)}
        >
          <Text style={styles.fullProfileBtnText}>View Public Cricketing Profile</Text>
        </TouchableOpacity>

        <View style={styles.accountActionsRow}>
          <TouchableOpacity style={styles.logoutBtn} onPress={logout}>
            <Text style={styles.logoutBtnText}>Sign Out</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.deleteBtn} onPress={() => setDeleteModalOpen(true)}>
            <Text style={styles.deleteBtnText}>Delete Profile</Text>
          </TouchableOpacity>
        </View>

        <Modal visible={deleteModalOpen} transparent animationType="fade">
          <View style={styles.modalOverlay}>
            <View style={styles.modalCard}>
              <Text style={styles.modalTitle}>Delete Profile Permanently?</Text>
              <Text style={styles.modalSub}>
                Your profile, team memberships, and connections will be deleted. Past match scorecards and squads will continue showing your username, and you can sign up again later with the same email ID.
              </Text>
              <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
                <TouchableOpacity
                  style={styles.modalCancelBtn}
                  onPress={() => setDeleteModalOpen(false)}
                  disabled={deleting}
                >
                  <Text style={{ fontWeight: '700', color: Colors.cbText }}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.modalConfirmDeleteBtn}
                  disabled={deleting}
                  onPress={async () => {
                    setDeleting(true);
                    try {
                      await apiRequest('/api/users/me', { method: 'DELETE' });
                      setDeleteModalOpen(false);
                      await logout();
                      Alert.alert('Profile Deleted', 'Your account has been permanently deleted.');
                      router.replace('/(tabs)');
                    } catch (err: any) {
                      Alert.alert('Error', err.message || 'Could not delete profile');
                    } finally {
                      setDeleting(false);
                    }
                  }}
                >
                  <Text style={{ fontWeight: '800', color: '#FFFFFF' }}>
                    {deleting ? 'Deleting...' : 'Delete Forever'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 14, paddingBottom: 42 },
  centerColumn: { width: '100%', maxWidth: 720, alignSelf: 'center', gap: 12 },
  guestWrap: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, backgroundColor: Colors.cbBg },
  guestCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 28,
    maxWidth: 400,
    width: '100%',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.cbBorder,
    ...cardElevation,
  },
  guestTitle: { fontSize: 21, fontWeight: '900', color: Colors.cbText, marginTop: 14 },
  guestSub: { color: Colors.cbTextMuted, textAlign: 'center', marginVertical: 12, fontSize: 13.5, lineHeight: 20 },
  primaryBtn: { backgroundColor: Colors.cbHero, paddingHorizontal: 24, paddingVertical: 13, borderRadius: 14, alignItems: 'center', width: '100%' },
  primaryBtnText: { color: '#FFFFFF', fontWeight: '800', fontSize: 14.5 },
  card: {
    backgroundColor: Colors.cbCard,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: Colors.cbBorder,
    ...cardElevation,
  },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatarWrap: { alignItems: 'center' },
  avatarImg: { width: 64, height: 64, borderRadius: 32 },
  avatarFallback: { width: 64, height: 64, borderRadius: 32, backgroundColor: Colors.cbHero, justifyContent: 'center', alignItems: 'center' },
  avatarInitials: { color: Colors.cbMint, fontSize: 21, fontWeight: '900' },
  photoHint: { fontSize: 10.5, color: Colors.cbLinkBlue, fontWeight: '700', marginTop: 4 },
  name: { fontSize: 18, fontWeight: '900', color: Colors.cbText },
  subMeta: { fontSize: 12, color: Colors.cbTextMuted, marginTop: 2.5 },
  emptyInline: { fontSize: 12.5, color: Colors.cbTextMuted, fontStyle: 'italic' },
  editBtn: { backgroundColor: Colors.cbGreenLight, paddingHorizontal: 13, paddingVertical: 7, borderRadius: 10 },
  editBtnText: { color: Colors.cbGreenDark, fontWeight: '800', fontSize: 12 },
  settingRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: '#F1F5F9' },
  settingTitle: { fontSize: 13.5, fontWeight: '700', color: Colors.cbText },
  settingSub: { fontSize: 11.5, color: Colors.cbTextMuted, marginTop: 2 },
  sectionTitle: { fontSize: 15, fontWeight: '800', color: Colors.cbText, marginBottom: 10 },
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
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  chip: { borderWidth: 1, borderColor: Colors.cbBorder, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16, backgroundColor: Colors.cbSurface },
  chipActive: { backgroundColor: Colors.cbHero, borderColor: Colors.cbHero },
  chipText: { fontSize: 12, color: Colors.cbText, fontWeight: '600' },
  chipTextActive: { color: '#FFFFFF', fontWeight: '700' },
  statsRow: { flexDirection: 'row', gap: 10 },
  statBox: {
    flex: 1,
    backgroundColor: Colors.cbSurface,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#EEF2F6',
  },
  statVal: { fontSize: 20, fontWeight: '900', color: Colors.cbHero },
  statLbl: { fontSize: 11.5, color: Colors.cbTextMuted, marginTop: 2, fontWeight: '600' },
  trophyRow: { flexDirection: 'row', gap: 8 },
  trophyTile: {
    flex: 1,
    backgroundColor: Colors.cbSurface,
    paddingVertical: 11,
    borderRadius: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#EEF2F6',
  },
  trophyNum: { fontSize: 17, fontWeight: '900', color: Colors.cbHero },
  trophyLbl: { fontSize: 11, color: Colors.cbTextMuted, marginTop: 2, fontWeight: '600' },
  badgePill: { backgroundColor: '#FEF3C7', paddingHorizontal: 11, paddingVertical: 5, borderRadius: 14 },
  badgeText: { color: '#92400E', fontSize: 12, fontWeight: '700' },
  teamLinkRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  teamLinkText: { color: Colors.cbLinkBlue, fontWeight: '700', fontSize: 13.5 },
  notifRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  notifTitle: { fontSize: 13, fontWeight: '700', color: Colors.cbText },
  acceptBtn: { backgroundColor: Colors.cbGreen, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 },
  acceptBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 12 },
  fullProfileBtn: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: Colors.cbLinkBlue,
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
  },
  fullProfileBtnText: { color: Colors.cbLinkBlue, fontWeight: '800', fontSize: 14 },
  accountActionsRow: { flexDirection: 'row', gap: 10 },
  logoutBtn: { flex: 1, backgroundColor: '#FEE2E2', borderRadius: 12, paddingVertical: 13, alignItems: 'center' },
  logoutBtnText: { color: '#B91C1C', fontWeight: '800', fontSize: 14 },
  deleteBtn: { flex: 1, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#DC2626', borderRadius: 12, paddingVertical: 13, alignItems: 'center' },
  deleteBtnText: { color: '#DC2626', fontWeight: '800', fontSize: 14 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.55)', justifyContent: 'center', padding: 18 },
  modalCard: { backgroundColor: '#FFFFFF', borderRadius: 18, padding: 20, maxWidth: 420, width: '100%', alignSelf: 'center' },
  modalTitle: { fontSize: 17, fontWeight: '800', color: Colors.cbText, marginBottom: 8 },
  modalSub: { fontSize: 13, color: Colors.cbTextMuted, lineHeight: 19 },
  modalCancelBtn: { flex: 1, backgroundColor: '#E2E8F0', paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
  modalConfirmDeleteBtn: { flex: 1, backgroundColor: '#DC2626', paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
  socialStrip: {
    flexDirection: 'row',
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    alignItems: 'center',
  },
  socialCell: { flex: 1, alignItems: 'center' },
  socialNum: { fontSize: 17, fontWeight: '900', color: Colors.cbHero },
  socialLbl: { fontSize: 11.5, fontWeight: '700', color: Colors.cbTextMuted, marginTop: 1 },
  socialDivider: { width: 1, height: 26, backgroundColor: Colors.cbBorder },
  connLink: { fontSize: 12.5, fontWeight: '800', color: Colors.cbGreenDark },
});
