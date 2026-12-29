import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { cardElevation, cleanInputStyle, Colors } from '../../src/theme/colors';
import { apiRequest } from '../../src/services/api';
import { useAuth } from '../../src/context/AuthContext';
import { ShieldEmblem } from '../../src/components/CriScoIcons';
import { useDebounce } from '../../src/hooks/useDebounce';
import { LazyImage } from '../../src/components/LazyImage';
import { ListCardSkeleton } from '../../src/components/SkeletonLoader';
import { EmptyState } from '../../src/components/EmptyState';
import { useResponsiveLayout } from '../../src/utils/responsive';

export default function TeamsTab() {
  const router = useRouter();
  const { user } = useAuth();
  const { horizontalPadding, bottomSafePadding, contentMaxWidth } = useResponsiveLayout();
  const [teams, setTeams] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);
  const [inviteCode, setInviteCode] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const load = async (q = debouncedSearch, targetPage = 1, append = false) => {
    try {
      const res = await apiRequest<{ teams: any[]; pagination?: { hasMore: boolean } }>(
        `/api/teams?q=${encodeURIComponent(q)}&page=${targetPage}&limit=25`
      );
      const items = res.teams || [];
      setTeams((prev) => (append ? [...prev, ...items] : items));
      setPage(targetPage);
      setHasMore(Boolean(res.pagination?.hasMore));
    } catch {
      // ignore
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      void load(debouncedSearch, 1, false);
    }, [debouncedSearch])
  );

  useEffect(() => {
    void load(debouncedSearch, 1, false);
  }, [debouncedSearch]);

  const handleJoinInvite = async () => {
    if (!user) {
      router.push('/(auth)/login');
      return;
    }
    if (!inviteCode.trim()) return;
    try {
      const res = await apiRequest<{ team: any }>(`/api/teams/join/${inviteCode.trim()}`, {
        method: 'POST',
      });
      setInviteCode('');
      Alert.alert('Joined Team', `You are now part of ${res.team.name}.`);
      void load(debouncedSearch, 1, false);
    } catch (err: any) {
      Alert.alert('Invite Error', err.message || 'Invalid invite code');
    }
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: Colors.cbBg }}
      contentContainerStyle={{
        padding: horizontalPadding,
        paddingBottom: bottomSafePadding,
      }}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={async () => {
            setRefreshing(true);
            await load(debouncedSearch, 1, false);
            setRefreshing(false);
          }}
        />
      }
    >
      <View style={[styles.centerColumn, { maxWidth: contentMaxWidth }]}>
        <TouchableOpacity
          style={styles.createBanner}
          activeOpacity={0.88}
          onPress={() => router.push(user ? '/create/team' : '/(auth)/login')}
        >
          <View style={{ flex: 1 }}>
            <Text style={styles.createBannerTitle}>Create a New Team</Text>
            <Text style={styles.createBannerSub}>Set up your crest, captain & squad roster</Text>
          </View>
          <View style={styles.createPlusCircle}>
            <Ionicons name="add" size={20} color={Colors.cbHero} />
          </View>
        </TouchableOpacity>

        <View style={styles.toolsCard}>
          <View style={styles.inputRow}>
            <Ionicons name="search-outline" size={18} color={Colors.cbTextMuted} />
            <TextInput
              style={[styles.inputInner, cleanInputStyle]}
              placeholder="Search teams by name or city..."
              placeholderTextColor="#94A3B8"
              value={search}
              onChangeText={setSearch}
            />
          </View>
          <View style={styles.inviteRow}>
            <View style={[styles.inputRow, { flex: 1 }]}>
              <Ionicons name="ticket-outline" size={18} color={Colors.cbTextMuted} />
              <TextInput
                style={[styles.inputInner, cleanInputStyle]}
                placeholder="Enter invite code..."
                placeholderTextColor="#94A3B8"
                autoCapitalize="characters"
                value={inviteCode}
                onChangeText={setInviteCode}
              />
            </View>
            <TouchableOpacity style={styles.joinBtn} onPress={handleJoinInvite}>
              <Text style={styles.joinBtnText}>Join</Text>
            </TouchableOpacity>
          </View>
        </View>

        {loading ? (
          <ListCardSkeleton count={4} />
        ) : (
          <>
            {teams.map((t) => (
              <TouchableOpacity
                key={t.id}
                style={styles.teamCard}
                activeOpacity={0.86}
                onPress={() => router.push(`/team/${t.id}`)}
              >
                {t.logo_url ? (
                  <LazyImage source={t.logo_url} style={styles.avatarBadge} />
                ) : (
                  <View style={[styles.avatarBadge, { backgroundColor: t.color || Colors.cbGreen }]}>
                    <Text style={styles.avatarText}>{t.short_name}</Text>
                  </View>
                )}
                <View style={{ flex: 1 }}>
                  <Text style={styles.teamName}>{t.name}</Text>
                  <Text style={styles.teamMeta}>
                    {t.member_count || 0} Players • {t.city || 'Local'}
                    {t.invite_code ? ` • Code: ${t.invite_code}` : ''}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={Colors.cbTextMuted} />
              </TouchableOpacity>
            ))}

            {hasMore && (
              <TouchableOpacity
                style={styles.loadMoreBtn}
                disabled={loadingMore}
                onPress={() => {
                  setLoadingMore(true);
                  void load(debouncedSearch, page + 1, true);
                }}
              >
                <Text style={styles.loadMoreText}>
                  {loadingMore ? 'Loading...' : 'Load More Teams'}
                </Text>
              </TouchableOpacity>
            )}

            {teams.length === 0 && (
              <EmptyState
                emblem={<ShieldEmblem size={54} />}
                title={debouncedSearch ? 'No Matching Teams' : 'No Teams Registered Yet'}
                subtitle={
                  debouncedSearch
                    ? `No teams matched "${debouncedSearch}". Try a different name or create a new squad.`
                    : 'Create your club squad above or join an existing team using an invite code.'
                }
                actionLabel="Create Team"
                onAction={() => router.push(user ? '/create/team' : '/(auth)/login')}
              />
            )}
          </>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 14, paddingBottom: 36 },
  centerColumn: { width: '100%', maxWidth: 720, alignSelf: 'center', gap: 12 },
  createBanner: {
    backgroundColor: Colors.cbHero,
    padding: 16,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    ...cardElevation,
  },
  createBannerTitle: { color: '#FFFFFF', fontWeight: '800', fontSize: 15.5 },
  createBannerSub: { color: '#A7F3D0', fontSize: 12, marginTop: 2 },
  createPlusCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Colors.cbMint,
    justifyContent: 'center',
    alignItems: 'center',
  },
  toolsCard: {
    backgroundColor: Colors.cbCard,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: Colors.cbBorder,
    gap: 10,
    ...cardElevation,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: Colors.cbBorder,
    borderRadius: 12,
    paddingHorizontal: 12,
    backgroundColor: Colors.cbSurface,
    height: 44,
  },
  inputInner: { flex: 1, fontSize: 13.5, color: Colors.cbText },
  inviteRow: { flexDirection: 'row', gap: 8 },
  joinBtn: {
    backgroundColor: Colors.cbLinkBlue,
    paddingHorizontal: 18,
    borderRadius: 12,
    justifyContent: 'center',
    height: 44,
  },
  joinBtnText: { color: '#FFFFFF', fontWeight: '800', fontSize: 13.5 },
  teamCard: {
    backgroundColor: Colors.cbCard,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: Colors.cbBorder,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    ...cardElevation,
  },
  avatarBadge: {
    width: 48,
    height: 48,
    borderRadius: 24,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: { color: '#FFFFFF', fontWeight: '900', fontSize: 13.5 },
  teamName: { fontSize: 15.5, fontWeight: '800', color: Colors.cbText },
  teamMeta: { fontSize: 12, color: Colors.cbTextMuted, marginTop: 3 },
  emptyBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 34,
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: Colors.cbBorder,
    ...cardElevation,
  },
  emptyTitle: { fontSize: 16, fontWeight: '800', color: Colors.cbText, marginTop: 4 },
  emptySub: { fontSize: 13, color: Colors.cbTextMuted, textAlign: 'center', lineHeight: 19, maxWidth: 320 },
  loadMoreBtn: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: Colors.cbBorder,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  loadMoreText: { color: Colors.cbHero, fontWeight: '800', fontSize: 13.5 },
});
