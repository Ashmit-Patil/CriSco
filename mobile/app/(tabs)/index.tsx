import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { cardElevation, Colors } from '../../src/theme/colors';
import { apiRequest } from '../../src/services/api';
import { useAuth } from '../../src/context/AuthContext';
import { useResponsiveLayout } from '../../src/utils/responsive';
import {
  CricketEmblem,
  FeedEmptyEmblem,
  LiveIndicatorDot,
  ShieldEmblem,
  TrophyEmblem,
} from '../../src/components/CriScoIcons';
import { LazyImage } from '../../src/components/LazyImage';
import { MatchFeedSkeleton } from '../../src/components/SkeletonLoader';

export default function HomeScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { width, insets, isCompact, isTablet, horizontalPadding, contentMaxWidth, numColumns } =
    useResponsiveLayout();

  const [scope, setScope] = useState<'feed' | 'explore'>('feed');
  const [matches, setMatches] = useState<any[]>([]);
  const [featuredMatches, setFeaturedMatches] = useState<any[]>([]);
  const [filter, setFilter] = useState<'ALL' | 'live' | 'upcoming' | 'completed'>('ALL');
  const [initialLoading, setInitialLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [plusMenuOpen, setPlusMenuOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const loadMatches = async (targetScope = scope, targetPage = 1, append = false) => {
    try {
      const effectiveScope = user ? targetScope : 'explore';
      const [feedRes, exploreRes] = await Promise.all([
        apiRequest<{ matches: any[]; pagination?: { hasMore: boolean } }>(
          `/api/matches?scope=${effectiveScope}&page=${targetPage}&limit=20`
        ),
        effectiveScope === 'explore' || append
          ? Promise.resolve(null)
          : apiRequest<{ matches: any[] }>('/api/matches?scope=explore&page=1&limit=12'),
      ]);
      const mainList = feedRes.matches || [];
      setMatches((prev) => (append ? [...prev, ...mainList] : mainList));
      setPage(targetPage);
      setHasMore(Boolean(feedRes.pagination?.hasMore));

      if (!append) {
        const exploreList = exploreRes ? exploreRes.matches || [] : mainList;
        const sortedFeatured = [...exploreList].sort((a, b) => {
          const order = { live: 0, upcoming: 1, completed: 2 } as Record<string, number>;
          return (order[a.status] ?? 3) - (order[b.status] ?? 3);
        });
        setFeaturedMatches(sortedFeatured.slice(0, 8));
      }
    } catch {
      // ignore offline
    } finally {
      setInitialLoading(false);
      setLoadingMore(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      loadMatches(scope, 1, false);
    }, [scope, user?.id])
  );

  useEffect(() => {
    const t = setInterval(() => loadMatches(scope, 1, false), 10000);
    return () => clearInterval(t);
  }, [scope, user?.id]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadMatches(scope, 1, false);
    setRefreshing(false);
  };

  // Optimistic UI heart toggle with automatic rollback on network failure
  const toggleLikeMatch = async (matchId: string, currentlyLiked: boolean) => {
    if (!user) {
      router.push('/(auth)/login');
      return;
    }
    const prevMatches = matches;
    const prevFeatured = featuredMatches;
    const optimisticUpdater = (prev: any[]) =>
      prev.map((m) =>
        m.id === matchId
          ? {
              ...m,
              isLiked: !currentlyLiked,
              likesCount: Math.max(0, Number(m.likesCount || 0) + (currentlyLiked ? -1 : 1)),
            }
          : m
      );
    setMatches(optimisticUpdater);
    setFeaturedMatches(optimisticUpdater);

    try {
      const res = await apiRequest<{ isLiked: boolean; likesCount: number }>(
        `/api/matches/${matchId}/like`,
        { method: currentlyLiked ? 'DELETE' : 'POST' }
      );
      const serverUpdater = (prev: any[]) =>
        prev.map((m) =>
          m.id === matchId ? { ...m, isLiked: res.isLiked, likesCount: res.likesCount } : m
        );
      setMatches(serverUpdater);
      setFeaturedMatches(serverUpdater);
      if (scope === 'feed' && !res.isLiked) {
        void loadMatches('feed', 1, false);
      }
    } catch (err: any) {
      setMatches(prevMatches);
      setFeaturedMatches(prevFeatured);
      Alert.alert('Sync Failed', err?.message || 'Could not update match favorite.');
    }
  };

  const filteredMatches = matches.filter((m) => {
    if (filter === 'ALL') return true;
    return m.status === filter;
  });

  const liveCount = featuredMatches.filter((m) => m.status === 'live').length;
  const featuredCardWidth = isTablet ? 330 : Math.min(Math.max(width - 54, 250), 330);

  const handleHostOption = (path: string) => {
    setPlusMenuOpen(false);
    if (!user) {
      router.push('/(auth)/login');
      return;
    }
    router.push(path as any);
  };

  const renderMatchCard = (m: any, isGrid = false) => (
    <TouchableOpacity
      key={m.id}
      style={[
        styles.matchCard,
        isGrid && { flexBasis: '48.8%', flexGrow: 1, maxWidth: '49.2%' },
      ]}
      activeOpacity={0.88}
      onPress={() => router.push(`/match/${m.id}`)}
    >
      <View style={styles.cardHeader}>
        <Text style={styles.cardSeriesText} numberOfLines={1}>
          {m.seriesName ? `${m.seriesName} • ` : ''}
          {m.oversPerInnings} Ov • {m.format === 'pro' ? 'Pro' : 'Gully'}
        </Text>
        <View style={styles.cardHeaderRight}>
          <View
            style={[
              styles.statusBadge,
              m.status === 'live' && { backgroundColor: '#FEE2E2' },
              m.status === 'completed' && { backgroundColor: Colors.cbGreenLight },
              m.status === 'upcoming' && { backgroundColor: '#FEF3C7' },
            ]}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
              {m.status === 'live' ? <LiveIndicatorDot color={Colors.cbWicketRed} /> : null}
              <Text
                style={[
                  styles.statusText,
                  m.status === 'live' && { color: Colors.cbWicketRed },
                  m.status === 'completed' && { color: Colors.cbGreenDark },
                  m.status === 'upcoming' && { color: '#B45309' },
                ]}
              >
                {m.status === 'live'
                  ? 'LIVE'
                  : m.status === 'completed'
                  ? 'RESULT'
                  : 'UPCOMING'}
              </Text>
            </View>
          </View>

          <TouchableOpacity
            hitSlop={10}
            style={styles.heartBtn}
            onPress={() => toggleLikeMatch(m.id, m.isLiked)}
          >
            <Ionicons
              name={m.isLiked ? 'heart' : 'heart-outline'}
              size={19}
              color={m.isLiked ? '#E11D48' : Colors.cbTextMuted}
            />
          </TouchableOpacity>
        </View>
      </View>

      <Text style={styles.matchTitle} numberOfLines={1}>
        {m.title}
      </Text>

      {/* Team A */}
      <View style={styles.teamRow}>
        <View style={styles.teamLeft}>
          <View style={[styles.teamCrest, { backgroundColor: m.teamA.color || Colors.cbGreen }]}>
            <Text style={styles.teamCrestText}>{m.teamA.shortName}</Text>
          </View>
          <Text style={styles.teamName} numberOfLines={1}>
            {m.teamA.name}
          </Text>
        </View>
        <Text style={styles.teamScore}>
          {m.teamA.innings
            ? `${m.teamA.innings.totalRuns}/${m.teamA.innings.wickets} (${m.teamA.innings.overs})`
            : m.status === 'upcoming'
            ? '—'
            : 'Yet to bat'}
        </Text>
      </View>

      {/* Team B */}
      <View style={styles.teamRow}>
        <View style={styles.teamLeft}>
          <View style={[styles.teamCrest, { backgroundColor: m.teamB.color || Colors.cbLinkBlue }]}>
            <Text style={styles.teamCrestText}>{m.teamB.shortName}</Text>
          </View>
          <Text style={styles.teamName} numberOfLines={1}>
            {m.teamB.name}
          </Text>
        </View>
        <Text style={styles.teamScore}>
          {m.teamB.innings
            ? `${m.teamB.innings.totalRuns}/${m.teamB.innings.wickets} (${m.teamB.innings.overs})`
            : m.status === 'upcoming'
            ? '—'
            : 'Yet to bat'}
        </Text>
      </View>

      <View style={styles.cardFooter}>
        <Text style={styles.resultLine} numberOfLines={1}>
          {m.status === 'completed'
            ? m.resultText
            : m.status === 'live'
            ? m.venue || 'Live Match'
            : `${m.matchDate} • ${m.matchTime} • ${m.venue}`}
        </Text>
        {user && (user.id === m.hostId || user.id === m.scorerId) && m.status !== 'completed' ? (
          <TouchableOpacity
            style={styles.quickScoreBtn}
            onPress={() => router.push(`/scorer/${m.id}`)}
          >
            <Text style={styles.quickScoreText}>Score</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </TouchableOpacity>
  );

  return (
    <View style={styles.screenRoot}>
      <StatusBar style="light" />

      {/* Unified Emerald Hero & Status Bar Area */}
      <View style={[styles.heroBlock, { paddingTop: insets.top, paddingHorizontal: horizontalPadding }]}>
        <View style={[styles.topBarInner, { maxWidth: contentMaxWidth }]}>
          <View style={styles.brandGroup}>
            <LazyImage
              source={require('../../assets/splash-icon.png')}
              style={styles.brandIcon}
              contentFit="contain"
            />
            <View>
              <Text style={[styles.logoText, isCompact && { fontSize: 19 }]}>CriSco</Text>
              <Text style={styles.logoSub}>Match Center & Live Scoring</Text>
            </View>
          </View>
          <View style={styles.topActions}>
            {liveCount > 0 ? (
              <TouchableOpacity
                style={styles.liveCountPill}
                onPress={() => {
                  setScope('explore');
                  setFilter('live');
                }}
              >
                <LiveIndicatorDot color={Colors.cbMint} />
                <Text style={styles.liveCountText}>{liveCount} Live</Text>
              </TouchableOpacity>
            ) : null}
            {user ? (
              <TouchableOpacity style={styles.userPill} onPress={() => router.push('/(tabs)/profile')}>
                <Ionicons name="person-circle-outline" size={17} color="#A7F3D0" />
                <Text style={styles.userPillText} numberOfLines={1}>
                  {user.name.split(' ')[0]}
                </Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity style={styles.loginBtn} onPress={() => router.push('/(auth)/login')}>
                <Text style={styles.loginBtnText}>Sign In</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>

        {/* Personalized Feed vs Discover Segmented Toggle */}
        {user ? (
          <View style={[styles.scopeWrap, { maxWidth: contentMaxWidth }]}>
            <View style={styles.scopePillTrack}>
              <TouchableOpacity
                style={[styles.scopeBtn, scope === 'feed' && styles.scopeBtnActive]}
                onPress={() => setScope('feed')}
              >
                <Text style={[styles.scopeText, scope === 'feed' && styles.scopeTextActive]}>
                  My Matches
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.scopeBtn, scope === 'explore' && styles.scopeBtnActive]}
                onPress={() => setScope('explore')}
              >
                <Text style={[styles.scopeText, scope === 'explore' && styles.scopeTextActive]}>
                  Discover
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : null}
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={[styles.listContent, { paddingBottom: 92 }]}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.cbGreen} />
        }
      >
        {/* Cricbuzz-style Featured Horizontal Match Carousel */}
        {featuredMatches.length > 0 && (
          <View style={styles.featuredBand}>
            <View style={[styles.sectionHeaderRow, { maxWidth: contentMaxWidth, paddingHorizontal: horizontalPadding }]}>
              <Text style={styles.sectionTitle}>MATCH SPOTLIGHT</Text>
              <TouchableOpacity onPress={() => setScope('explore')}>
                <Text style={styles.sectionLink}>See All</Text>
              </TouchableOpacity>
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ paddingHorizontal: horizontalPadding, gap: 10, paddingBottom: 4 }}
            >
              {featuredMatches.map((fm) => (
                <TouchableOpacity
                  key={`feat_${fm.id}`}
                  style={[styles.featuredCard, { width: featuredCardWidth }]}
                  activeOpacity={0.9}
                  onPress={() => router.push(`/match/${fm.id}`)}
                >
                  <View style={styles.featuredTop}>
                    <Text style={styles.featuredMeta} numberOfLines={1}>
                      {fm.seriesName || `${fm.oversPerInnings} Ov • ${fm.format === 'pro' ? 'Pro' : 'Gully'}`}
                    </Text>
                    <View
                      style={[
                        styles.featuredBadge,
                        fm.status === 'live' && { backgroundColor: '#FEE2E2' },
                        fm.status === 'completed' && { backgroundColor: Colors.cbGreenLight },
                        fm.status === 'upcoming' && { backgroundColor: '#FEF3C7' },
                      ]}
                    >
                      <Text
                        style={[
                          styles.featuredBadgeText,
                          fm.status === 'live' && { color: Colors.cbWicketRed },
                          fm.status === 'completed' && { color: Colors.cbGreenDark },
                          fm.status === 'upcoming' && { color: '#B45309' },
                        ]}
                      >
                        {fm.status.toUpperCase()}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.featuredTeamRow}>
                    <View style={[styles.smallCrest, { backgroundColor: fm.teamA.color || Colors.cbGreen }]}>
                      <Text style={styles.smallCrestText}>{fm.teamA.shortName}</Text>
                    </View>
                    <Text style={styles.featuredTeamName} numberOfLines={1}>
                      {fm.teamA.name}
                    </Text>
                    <Text style={styles.featuredScore}>
                      {fm.teamA.innings
                        ? `${fm.teamA.innings.totalRuns}/${fm.teamA.innings.wickets} (${fm.teamA.innings.overs})`
                        : '—'}
                    </Text>
                  </View>

                  <View style={styles.featuredTeamRow}>
                    <View style={[styles.smallCrest, { backgroundColor: fm.teamB.color || Colors.cbLinkBlue }]}>
                      <Text style={styles.smallCrestText}>{fm.teamB.shortName}</Text>
                    </View>
                    <Text style={styles.featuredTeamName} numberOfLines={1}>
                      {fm.teamB.name}
                    </Text>
                    <Text style={styles.featuredScore}>
                      {fm.teamB.innings
                        ? `${fm.teamB.innings.totalRuns}/${fm.teamB.innings.wickets} (${fm.teamB.innings.overs})`
                        : '—'}
                    </Text>
                  </View>

                  <View style={styles.featuredFooter}>
                    <Text style={styles.featuredFootNote} numberOfLines={1}>
                      {fm.status === 'completed'
                        ? fm.resultText
                        : fm.status === 'live'
                        ? fm.venue || 'In Progress'
                        : `${fm.matchDate} • ${fm.matchTime}`}
                    </Text>
                    <Text style={styles.featuredFootCta}>MATCH CENTER →</Text>
                  </View>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        )}

        {/* Cricbuzz-style Quick Action Hub Strip */}
        <View style={styles.quickHubWrap}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: horizontalPadding, gap: 8 }}
          >
            <TouchableOpacity style={styles.hubPill} onPress={() => handleHostOption('/create/match')}>
              <Ionicons name="add-circle-outline" size={16} color={Colors.cbGreenDark} />
              <Text style={styles.hubPillText}>Start Match</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.hubPill} onPress={() => handleHostOption('/create/tournament')}>
              <Ionicons name="trophy-outline" size={16} color={Colors.cbGreenDark} />
              <Text style={styles.hubPillText}>Host Series</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.hubPill} onPress={() => handleHostOption('/create/team')}>
              <Ionicons name="shield-outline" size={16} color={Colors.cbGreenDark} />
              <Text style={styles.hubPillText}>Create Team</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.hubPill} onPress={() => router.push('/(tabs)/tournaments')}>
              <Ionicons name="ribbon-outline" size={16} color={Colors.cbGreenDark} />
              <Text style={styles.hubPillText}>Browse Series</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.hubPill} onPress={() => router.push('/(tabs)/teams')}>
              <Ionicons name="people-outline" size={16} color={Colors.cbGreenDark} />
              <Text style={styles.hubPillText}>Squads</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>

        {/* Status Filter Bar */}
        <View style={styles.filterWrap}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={[styles.filterRow, { paddingHorizontal: horizontalPadding }]}
          >
            {(
              [
                ['ALL', 'All Matches'],
                ['live', 'Live'],
                ['upcoming', 'Upcoming'],
                ['completed', 'Results'],
              ] as const
            ).map(([key, label]) => (
              <TouchableOpacity
                key={key}
                style={[styles.filterChip, filter === key && styles.filterChipActive]}
                onPress={() => setFilter(key)}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  {key === 'live' ? (
                    <LiveIndicatorDot color={filter === key ? Colors.cbMint : Colors.cbWicketRed} />
                  ) : null}
                  <Text style={[styles.filterChipText, filter === key && styles.filterChipTextActive]}>
                    {label}
                  </Text>
                </View>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>

        {/* Adaptive Feed Section */}
        <View style={[styles.centerColumn, { maxWidth: contentMaxWidth, paddingHorizontal: horizontalPadding }]}>
          <View style={styles.feedHeadingRow}>
            <Text style={styles.sectionTitle}>
              {scope === 'feed' && user ? 'YOUR MATCH FEED' : 'ALL MATCHES'}
            </Text>
            <Text style={styles.countBadge}>{filteredMatches.length}</Text>
          </View>

          {initialLoading ? (
            <MatchFeedSkeleton count={3} />
          ) : filteredMatches.length > 0 ? (
            <View style={{ gap: 12 }}>
              <View style={numColumns === 2 ? styles.gridContainer : styles.stackContainer}>
                {filteredMatches.map((m) => renderMatchCard(m, numColumns === 2))}
              </View>
              {hasMore && (
                <TouchableOpacity
                  style={styles.secondaryCta}
                  disabled={loadingMore}
                  onPress={() => {
                    setLoadingMore(true);
                    void loadMatches(scope, page + 1, true);
                  }}
                >
                  <Text style={[styles.secondaryCtaText, { textAlign: 'center' }]}>
                    {loadingMore ? 'Loading more matches...' : 'Load More Matches'}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          ) : (
            <View style={styles.emptyBox}>
              {scope === 'feed' && user ? <FeedEmptyEmblem size={54} /> : <CricketEmblem size={52} />}
              <Text style={styles.emptyTitle}>
                {scope === 'feed' && user ? 'Your Match Feed is Quiet' : 'No Matches Found'}
              </Text>
              <Text style={styles.emptyText}>
                {scope === 'feed' && user
                  ? 'Tap ♥ on any match in Discover or start a new fixture below to follow it here.'
                  : 'Tap the + button below to start a match, host a series, or build a squad.'}
              </Text>
              <View style={{ flexDirection: 'row', gap: 10, marginTop: 4, flexWrap: 'wrap', justifyContent: 'center' }}>
                {scope === 'feed' && user ? (
                  <TouchableOpacity style={styles.exploreCta} onPress={() => setScope('explore')}>
                    <Text style={styles.exploreCtaText}>Browse Discover</Text>
                  </TouchableOpacity>
                ) : null}
                <TouchableOpacity
                  style={styles.secondaryCta}
                  onPress={() => handleHostOption('/create/match')}
                >
                  <Text style={styles.secondaryCtaText}>+ Start Match</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
        </View>
      </ScrollView>

      {/* "+" HOST FAB */}
      <TouchableOpacity
        style={[styles.fab, { right: horizontalPadding + 4, bottom: 16 }]}
        activeOpacity={0.9}
        onPress={() => setPlusMenuOpen(true)}
      >
        <Ionicons name="add" size={28} color="#FFFFFF" />
      </TouchableOpacity>

      {/* Host Menu Sheet */}
      <Modal visible={plusMenuOpen} transparent animationType="fade">
        <TouchableOpacity
          style={styles.modalBackdrop}
          activeOpacity={1}
          onPress={() => setPlusMenuOpen(false)}
        >
          <View style={[styles.plusSheet, { paddingBottom: Math.max(insets.bottom + 20, 28) }]}>
            <View style={styles.sheetHandle} />
            <Text style={styles.plusTitle}>Create on CriSco</Text>
            <TouchableOpacity style={styles.plusOption} onPress={() => handleHostOption('/create/match')}>
              <CricketEmblem size={42} />
              <View style={{ flex: 1 }}>
                <Text style={styles.plusOptionTitle}>Start a Match</Text>
                <Text style={styles.plusOptionSub}>Single match with Pro or Gully scoring</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={Colors.cbTextMuted} />
            </TouchableOpacity>

            <TouchableOpacity style={styles.plusOption} onPress={() => handleHostOption('/create/tournament')}>
              <TrophyEmblem size={42} />
              <View style={{ flex: 1 }}>
                <Text style={styles.plusOptionTitle}>Host Tournament / Series</Text>
                <Text style={styles.plusOptionSub}>Bilateral series or multi-team competition</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={Colors.cbTextMuted} />
            </TouchableOpacity>

            <TouchableOpacity style={styles.plusOption} onPress={() => handleHostOption('/create/team')}>
              <ShieldEmblem size={42} />
              <View style={{ flex: 1 }}>
                <Text style={styles.plusOptionTitle}>Create a Team</Text>
                <Text style={styles.plusOptionSub}>Custom crest, captain & squad invites</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={Colors.cbTextMuted} />
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screenRoot: { flex: 1, backgroundColor: Colors.cbBg },
  heroBlock: {
    backgroundColor: Colors.cbHero,
    paddingBottom: 12,
  },
  topBarInner: {
    width: '100%',
    alignSelf: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
  },
  brandGroup: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  brandIcon: { width: 32, height: 32 },
  logoText: { color: '#FFFFFF', fontSize: 21, fontWeight: '900', letterSpacing: 0.3 },
  logoSub: { color: '#A7F3D0', fontSize: 10.5, fontWeight: '600', marginTop: -1 },
  topActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  liveCountPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(34,229,132,0.16)',
    borderWidth: 1,
    borderColor: 'rgba(34,229,132,0.35)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 16,
  },
  liveCountText: { color: '#6EE7B7', fontWeight: '800', fontSize: 11.5 },
  loginBtn: { backgroundColor: Colors.cbMint, paddingHorizontal: 14, paddingVertical: 7, borderRadius: 18 },
  loginBtnText: { color: '#002B2C', fontWeight: '800', fontSize: 12.5 },
  userPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: 125,
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 18,
  },
  userPillText: { color: '#FFFFFF', fontWeight: '700', fontSize: 12.5 },
  scopeWrap: {
    width: '100%',
    alignSelf: 'center',
    marginTop: 2,
  },
  scopePillTrack: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderRadius: 12,
    padding: 3.5,
    gap: 4,
    maxWidth: 460,
    width: '100%',
    alignSelf: 'center',
  },
  scopeBtn: {
    flex: 1,
    paddingVertical: 7.5,
    borderRadius: 9,
    alignItems: 'center',
  },
  scopeBtnActive: { backgroundColor: '#FFFFFF' },
  scopeText: { color: '#CCFBF1', fontSize: 13, fontWeight: '700' },
  scopeTextActive: { color: Colors.cbHero, fontWeight: '800' },

  listContent: { paddingTop: 12 },
  featuredBand: { marginBottom: 10 },
  sectionHeaderRow: {
    width: '100%',
    alignSelf: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  sectionTitle: { fontSize: 12, fontWeight: '800', color: Colors.cbTextMuted, letterSpacing: 0.7 },
  sectionLink: { fontSize: 12, fontWeight: '800', color: Colors.cbGreenDark },
  featuredCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 13,
    borderWidth: 1,
    borderColor: Colors.cbBorder,
    ...cardElevation,
  },
  featuredTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 9,
  },
  featuredMeta: { fontSize: 11, color: Colors.cbTextMuted, fontWeight: '600', flex: 1, marginRight: 8 },
  featuredBadge: { paddingHorizontal: 7, paddingVertical: 2.5, borderRadius: 8 },
  featuredBadgeText: { fontSize: 9.5, fontWeight: '800' },
  featuredTeamRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 7 },
  smallCrest: { width: 24, height: 24, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
  smallCrestText: { color: '#FFFFFF', fontSize: 9, fontWeight: '900' },
  featuredTeamName: { flex: 1, fontSize: 13.5, fontWeight: '700', color: Colors.cbText },
  featuredScore: { fontSize: 13.5, fontWeight: '800', color: Colors.cbText },
  featuredFooter: {
    marginTop: 4,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  featuredFootNote: { flex: 1, fontSize: 11, color: Colors.cbGreenDark, fontWeight: '600', marginRight: 8 },
  featuredFootCta: { fontSize: 10.5, fontWeight: '800', color: Colors.cbTextMuted },

  quickHubWrap: { marginBottom: 10 },
  hubPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: Colors.cbBorder,
    borderRadius: 12,
    paddingHorizontal: 13,
    paddingVertical: 9,
    ...cardElevation,
  },
  hubPillText: { fontSize: 12.5, fontWeight: '700', color: Colors.cbText },

  filterWrap: {
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: Colors.cbBorder,
    marginBottom: 12,
  },
  filterRow: {
    paddingVertical: 10,
    gap: 8,
    flexGrow: 1,
    justifyContent: 'flex-start',
  },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 6.5,
    borderRadius: 20,
    backgroundColor: Colors.cbSurface,
    borderWidth: 1,
    borderColor: Colors.cbBorder,
  },
  filterChipActive: { backgroundColor: Colors.cbHero, borderColor: Colors.cbHero },
  filterChipText: { fontSize: 12.5, fontWeight: '600', color: Colors.cbTextMuted },
  filterChipTextActive: { color: '#FFFFFF', fontWeight: '700' },

  centerColumn: { width: '100%', alignSelf: 'center' },
  feedHeadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  countBadge: {
    fontSize: 11.5,
    fontWeight: '800',
    color: Colors.cbGreenDark,
    backgroundColor: Colors.cbGreenLight,
    paddingHorizontal: 9,
    paddingVertical: 2,
    borderRadius: 10,
  },
  stackContainer: { gap: 11 },
  gridContainer: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },

  matchCard: {
    backgroundColor: Colors.cbCard,
    borderRadius: 16,
    padding: 15,
    borderWidth: 1,
    borderColor: Colors.cbBorder,
    minHeight: 158,
    ...cardElevation,
  },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 7 },
  cardSeriesText: { fontSize: 11.5, color: Colors.cbTextMuted, fontWeight: '600', flex: 1, marginRight: 8 },
  cardHeaderRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  statusBadge: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: 12 },
  statusText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.4 },
  heartBtn: { padding: 2 },
  matchTitle: { fontSize: 15, fontWeight: '800', color: Colors.cbText, marginBottom: 11 },
  teamRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, minHeight: 30 },
  teamLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, marginRight: 8 },
  teamCrest: { width: 30, height: 30, borderRadius: 15, justifyContent: 'center', alignItems: 'center' },
  teamCrestText: { color: '#FFFFFF', fontSize: 10, fontWeight: '900' },
  teamName: { fontSize: 14, fontWeight: '700', color: Colors.cbText, flex: 1 },
  teamScore: { fontSize: 14.5, fontWeight: '800', color: Colors.cbText },
  cardFooter: {
    marginTop: 7,
    paddingTop: 9,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  resultLine: { fontSize: 12, color: Colors.cbGreenDark, fontWeight: '600', flex: 1, marginRight: 8 },
  quickScoreBtn: {
    backgroundColor: Colors.cbHero,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 14,
  },
  quickScoreText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },

  emptyBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 26,
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: Colors.cbBorder,
    marginTop: 4,
    ...cardElevation,
  },
  emptyTitle: { fontSize: 16.5, fontWeight: '800', color: Colors.cbText, marginTop: 2 },
  emptyText: { color: Colors.cbTextMuted, textAlign: 'center', fontSize: 12.5, lineHeight: 18, maxWidth: 320 },
  exploreCta: { backgroundColor: Colors.cbHero, paddingHorizontal: 18, paddingVertical: 10, borderRadius: 20 },
  exploreCtaText: { color: '#FFFFFF', fontWeight: '800', fontSize: 12.5 },
  secondaryCta: {
    backgroundColor: Colors.cbGreenLight,
    borderWidth: 1,
    borderColor: Colors.cbGreenSoft,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 20,
  },
  secondaryCtaText: { color: Colors.cbGreenDark, fontWeight: '800', fontSize: 12.5 },

  fab: {
    position: 'absolute',
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: Colors.cbHero,
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 6,
    shadowColor: '#003839',
    shadowOpacity: 0.3,
    shadowRadius: 10,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'flex-end',
  },
  plusSheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    gap: 10,
    maxWidth: 540,
    width: '100%',
    alignSelf: 'center',
  },
  sheetHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#E2E8F0',
    alignSelf: 'center',
    marginBottom: 4,
  },
  plusTitle: { fontSize: 17.5, fontWeight: '800', color: Colors.cbText, marginBottom: 4 },
  plusOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 13,
    borderRadius: 14,
    backgroundColor: Colors.cbSurface,
    borderWidth: 1,
    borderColor: Colors.cbBorder,
  },
  plusOptionTitle: { fontSize: 15, fontWeight: '800', color: Colors.cbText },
  plusOptionSub: { fontSize: 12, color: Colors.cbTextMuted, marginTop: 1 },
});
