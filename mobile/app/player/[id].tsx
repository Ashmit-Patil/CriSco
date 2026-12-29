import React, { useCallback, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { cardElevation, Colors } from '../../src/theme/colors';
import { apiRequest } from '../../src/services/api';
import { useAuth } from '../../src/context/AuthContext';
import { ConnectionsModal } from '../../src/components/ConnectionsModal';
import { useResponsiveLayout } from '../../src/utils/responsive';
import { DetailHeaderSkeleton } from '../../src/components/SkeletonLoader';
import { LazyImage } from '../../src/components/LazyImage';

export default function PlayerProfileScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const { bottomSafePadding, horizontalPadding, contentMaxWidth } = useResponsiveLayout();
  const [data, setData] = useState<any>(null);
  const [connModalOpen, setConnModalOpen] = useState(false);
  const [connTab, setConnTab] = useState<'followers' | 'following'>('followers');

  const load = async () => {
    try {
      const res = await apiRequest(`/api/users/profile/${encodeURIComponent(id)}`);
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
    return <DetailHeaderSkeleton />;
  }

  const p = data.profile;
  const st = data.careerStats;
  const tr = data.trophies;

  // Optimistic follow/unfollow with rollback on error
  const toggleFollow = async () => {
    if (!user) {
      router.push('/(auth)/login');
      return;
    }
    if (!p.userId) return;
    const prevData = data;
    const wasFollowing = Boolean(data.isFollowing);
    setData({
      ...data,
      isFollowing: !wasFollowing,
      connections: data.connections
        ? {
            ...data.connections,
            followersCount: Math.max(
              0,
              Number(data.connections.followersCount || 0) + (wasFollowing ? -1 : 1)
            ),
          }
        : data.connections,
    });
    try {
      await apiRequest(`/api/users/${p.userId}/follow`, {
        method: wasFollowing ? 'DELETE' : 'POST',
      });
      void load();
    } catch (err: any) {
      setData(prevData);
      Alert.alert('Error', err.message);
    }
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: Colors.cbBg }}
      contentContainerStyle={{ padding: horizontalPadding, paddingBottom: bottomSafePadding }}
    >
      <View style={[styles.centerColumn, { maxWidth: contentMaxWidth }]}>
        {/* Player Hero Card */}
        <View style={styles.heroCard}>
          {p.avatarUrl ? (
            <LazyImage source={p.avatarUrl} style={styles.avatarCircle} />
          ) : (
            <View style={styles.avatarCircle}>
              <Text style={styles.avatarText}>{p.formattedName.replace('#', '').slice(0, 2).toUpperCase()}</Text>
            </View>
          )}
          <View style={{ flex: 1 }}>
            <Text style={styles.name}>{p.formattedName}</Text>
            <Text style={styles.meta}>
              {p.playingRole} • {p.battingHand === 'right' ? 'Right' : 'Left'} Hand Bat
            </Text>
            <Text style={styles.meta}>
              Bowl: {p.bowlingArm === 'right' ? 'Right' : 'Left'} Arm {p.bowlingStyle}
            </Text>
            <Text style={styles.meta}>{p.location}</Text>
          </View>
          {p.isRegistered && p.userId && user?.id !== p.userId && (
            <TouchableOpacity
              style={[styles.followBtn, data.isFollowing && styles.followingBtn]}
              onPress={toggleFollow}
            >
              <Text style={[styles.followBtnText, data.isFollowing && { color: Colors.cbGreenDark }]}>
                {data.isFollowing ? 'Following' : '+ Follow'}
              </Text>
            </TouchableOpacity>
          )}
        </View>

        {/* Instagram-style Tappable Followers & Following Strip */}
        {p.isRegistered && (
          <View style={styles.socialStrip}>
            <TouchableOpacity
              style={styles.socialCell}
              onPress={() => {
                setConnTab('followers');
                setConnModalOpen(true);
              }}
            >
              <Text style={styles.socialNum}>{data.connections.followersCount}</Text>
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
              <Text style={styles.socialNum}>{data.connections.followingCount}</Text>
              <Text style={styles.socialLbl}>Following</Text>
            </TouchableOpacity>
          </View>
        )}

        {!p.isRegistered && (
          <View style={styles.unregBanner}>
            <Text style={styles.unregText}>
              {p.isDeletedAccount ? 'Deleted Profile (Match Archive)' : 'Unregistered Guest Slot'}
            </Text>
          </View>
        )}

        {/* Career Stats */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Career Statistics ({st.matchesPlayed} Matches)</Text>
          <View style={styles.statsRow}>
            <StatBox label="Runs" value={String(st.batting.runs)} />
            <StatBox label="High Score" value={String(st.batting.highScore)} />
            <StatBox label="Bat Avg" value={String(st.batting.average)} />
            <StatBox label="Bat SR" value={String(st.batting.strikeRate)} />
          </View>
          <View style={[styles.statsRow, { marginTop: 8 }]}>
            <StatBox label="Wickets" value={String(st.bowling.wickets)} />
            <StatBox label="Best Bowl" value={String(st.bowling.bestBowling)} />
            <StatBox label="Economy" value={String(st.bowling.economy)} />
            <StatBox label="Avg MVP" value={`${st.avgMvpRating10}/10`} />
          </View>
        </View>

        {/* Trophies & Badges */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Trophies & Awards</Text>
          <View style={styles.trophyRow}>
            <View style={styles.trophyTile}>
              <Text style={styles.trophyNum}>{tr.playerOfMatch}</Text>
              <Text style={styles.trophyLbl}>PoM</Text>
            </View>
            <View style={styles.trophyTile}>
              <Text style={styles.trophyNum}>{tr.bestBatter}</Text>
              <Text style={styles.trophyLbl}>Best Bat</Text>
            </View>
            <View style={styles.trophyTile}>
              <Text style={styles.trophyNum}>{tr.bestBowler}</Text>
              <Text style={styles.trophyLbl}>Best Bowl</Text>
            </View>
            <View style={styles.trophyTile}>
              <Text style={styles.trophyNum}>{tr.manOfTournament}</Text>
              <Text style={styles.trophyLbl}>MoT</Text>
            </View>
          </View>
          {(data.badges || []).length > 0 ? (
            <View style={styles.badgesWrap}>
              {(data.badges || []).map((b: any) => (
                <View key={b.id} style={styles.badgePill}>
                  <Text style={styles.badgeText}>{b.title}</Text>
                </View>
              ))}
            </View>
          ) : null}
        </View>

        {/* Teams */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Teams</Text>
          {(data.teams || []).length === 0 ? (
            <Text style={styles.emptyInline}>No active teams yet.</Text>
          ) : (
            (data.teams || []).map((t: any) => (
              <TouchableOpacity key={t.id} style={styles.linkRow} onPress={() => router.push(`/team/${t.id}`)}>
                <Text style={styles.linkText}>
                  {t.name} ({t.short_name}) {t.is_captain ? '• Captain' : ''}
                </Text>
                <Ionicons name="chevron-forward" size={16} color={Colors.cbTextMuted} />
              </TouchableOpacity>
            ))
          )}
        </View>

        {/* Connections */}
        {p.isRegistered && (
          <View style={styles.card}>
            <View style={styles.rowBetween}>
              <Text style={styles.sectionTitle}>Connections</Text>
              <TouchableOpacity
                onPress={() => {
                  setConnTab('followers');
                  setConnModalOpen(true);
                }}
              >
                <Text style={styles.seeAllLink}>View All →</Text>
              </TouchableOpacity>
            </View>
            {data.connections.followers.length === 0 ? (
              <Text style={styles.emptyInline}>No followers yet.</Text>
            ) : (
              data.connections.followers.slice(0, 3).map((f: any) => (
                <TouchableOpacity
                  key={f.id}
                  style={styles.linkRow}
                  onPress={() => router.push(`/player/${encodeURIComponent(`user:${f.id}`)}`)}
                >
                  <Text style={styles.linkText}>{f.name} ({f.playing_role})</Text>
                  <Ionicons name="chevron-forward" size={16} color={Colors.cbTextMuted} />
                </TouchableOpacity>
              ))
            )}
          </View>
        )}

        <ConnectionsModal
          visible={connModalOpen}
          onClose={() => setConnModalOpen(false)}
          playerName={p.formattedName}
          initialTab={connTab}
          followers={data.connections?.followers || []}
          following={data.connections?.following || []}
          viewerFollowingIds={data.viewerFollowingIds || []}
          onChanged={load}
        />

        {/* Previous Matches */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Previous Matches</Text>
          {(data.recentMatches || []).length === 0 ? (
            <Text style={styles.emptyInline}>No recorded matches yet.</Text>
          ) : (
            (data.recentMatches || []).map((rm: any) => (
              <TouchableOpacity
                key={rm.matchId}
                style={styles.matchRow}
                onPress={() => router.push(`/match/${rm.matchId}`)}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.matchTitle}>{rm.title}</Text>
                  <Text style={styles.meta}>
                    {rm.batting} • {rm.bowling} • MVP: {rm.mvpRating10}/10
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={Colors.cbTextMuted} />
              </TouchableOpacity>
            ))
          )}
        </View>
      </View>
    </ScrollView>
  );
}

function StatBox({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.statBox}>
      <Text style={styles.statVal}>{value}</Text>
      <Text style={styles.statLbl}>{label}</Text>
    </View>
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
    gap: 12,
    ...cardElevation,
  },
  avatarCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: Colors.cbHero,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: { color: '#22E584', fontSize: 20, fontWeight: '900' },
  name: { fontSize: 18, fontWeight: '900', color: Colors.cbText },
  meta: { fontSize: 12, color: Colors.cbTextMuted, marginTop: 2.5 },
  emptyInline: { fontSize: 12.5, color: Colors.cbTextMuted, fontStyle: 'italic' },
  followBtn: { backgroundColor: Colors.cbHero, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 18 },
  followingBtn: { backgroundColor: Colors.cbGreenLight, borderWidth: 1, borderColor: Colors.cbGreen },
  followBtnText: { color: '#FFFFFF', fontWeight: '800', fontSize: 12.5 },
  unregBanner: { backgroundColor: '#FEF3C7', padding: 11, borderRadius: 12, borderWidth: 1, borderColor: '#FDE68A' },
  unregText: { color: '#92400E', fontSize: 12.5, fontWeight: '700' },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 15,
    borderWidth: 1,
    borderColor: Colors.cbBorder,
    ...cardElevation,
  },
  sectionTitle: { fontSize: 15, fontWeight: '800', color: Colors.cbText, marginBottom: 10 },
  statsRow: { flexDirection: 'row', gap: 8 },
  statBox: {
    flex: 1,
    backgroundColor: Colors.cbSurface,
    paddingVertical: 10,
    paddingHorizontal: 6,
    borderRadius: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#EEF2F6',
  },
  statVal: { fontSize: 16, fontWeight: '900', color: Colors.cbHero },
  statLbl: { fontSize: 11, color: Colors.cbTextMuted, marginTop: 2, fontWeight: '600' },
  trophyRow: { flexDirection: 'row', gap: 8 },
  trophyTile: {
    flex: 1,
    backgroundColor: Colors.cbSurface,
    paddingVertical: 10,
    borderRadius: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#EEF2F6',
  },
  trophyNum: { fontSize: 14.5, fontWeight: '800', color: Colors.cbText },
  trophyLbl: { fontSize: 11, color: Colors.cbTextMuted, marginTop: 2, fontWeight: '600' },
  badgesWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
  badgePill: { backgroundColor: '#FEF3C7', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 14 },
  badgeText: { color: '#92400E', fontSize: 12, fontWeight: '700' },
  linkRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  linkText: { color: Colors.cbLinkBlue, fontWeight: '700', fontSize: 13.5 },
  matchRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  matchTitle: { fontSize: 13.5, fontWeight: '700', color: Colors.cbText },
  socialStrip: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.cbBorder,
    paddingVertical: 11,
    alignItems: 'center',
    ...cardElevation,
  },
  socialCell: { flex: 1, alignItems: 'center' },
  socialNum: { fontSize: 17, fontWeight: '900', color: Colors.cbHero },
  socialLbl: { fontSize: 11.5, fontWeight: '700', color: Colors.cbTextMuted, marginTop: 1 },
  socialDivider: { width: 1, height: 28, backgroundColor: Colors.cbBorder },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  seeAllLink: { fontSize: 12.5, fontWeight: '800', color: Colors.cbGreenDark },
});
