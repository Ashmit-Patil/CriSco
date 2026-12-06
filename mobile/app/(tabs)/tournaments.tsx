import React, { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { cardElevation, Colors } from '../../src/theme/colors';
import { apiRequest } from '../../src/services/api';
import { useAuth } from '../../src/context/AuthContext';
import { TrophyEmblem } from '../../src/components/CriScoIcons';

export default function TournamentsTab() {
  const router = useRouter();
  const { user } = useAuth();
  const [list, setList] = useState<any[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const load = async () => {
    try {
      const res = await apiRequest<{ tournaments: any[] }>('/api/tournaments');
      setList(res.tournaments || []);
    } catch {
      // ignore
    }
  };

  useFocusEffect(
    useCallback(() => {
      load();
    }, [user?.id])
  );

  const toggleLike = async (tid: string, isLiked: boolean) => {
    if (!user) {
      router.push('/(auth)/login');
      return;
    }
    try {
      const res = await apiRequest<{ isLiked: boolean; likesCount: number }>(
        `/api/tournaments/${tid}/like`,
        { method: isLiked ? 'DELETE' : 'POST' }
      );
      setList((prev) =>
        prev.map((t) => (t.id === tid ? { ...t, isLiked: res.isLiked, likes_count: res.likesCount } : t))
      );
    } catch {
      // ignore
    }
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: Colors.cbBg }}
      contentContainerStyle={styles.container}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={async () => {
            setRefreshing(true);
            await load();
            setRefreshing(false);
          }}
        />
      }
    >
      <View style={styles.centerColumn}>
        <TouchableOpacity
          style={styles.createBanner}
          activeOpacity={0.88}
          onPress={() => router.push(user ? '/create/tournament' : '/(auth)/login')}
        >
          <View>
            <Text style={styles.createBannerTitle}>Host Tournament or Series</Text>
            <Text style={styles.createBannerSub}>Create knockout cups, leagues, or bilateral series</Text>
          </View>
          <View style={styles.createPlusCircle}>
            <Ionicons name="add" size={20} color={Colors.cbHero} />
          </View>
        </TouchableOpacity>

        {list.map((t) => (
          <TouchableOpacity
            key={t.id}
            style={styles.card}
            activeOpacity={0.88}
            onPress={() => router.push(`/tournament/${t.id}`)}
          >
            <View style={styles.rowBetween}>
              <View style={styles.typePill}>
                <Text style={styles.typePillText}>
                  {t.type.toUpperCase()} • {t.format.toUpperCase()} • {t.overs_per_innings} OV
                </Text>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View
                  style={[
                    styles.statusPill,
                    t.status === 'completed' && { backgroundColor: Colors.cbGreenLight },
                    t.status === 'upcoming' && { backgroundColor: '#FEF3C7' },
                  ]}
                >
                  <Text
                    style={[
                      styles.statusText,
                      t.status === 'completed' && { color: Colors.cbGreenDark },
                      t.status === 'upcoming' && { color: '#B45309' },
                    ]}
                  >
                    {t.status.toUpperCase()}
                  </Text>
                </View>
                <TouchableOpacity hitSlop={10} onPress={() => toggleLike(t.id, Boolean(t.isLiked))}>
                  <Ionicons
                    name={t.isLiked ? 'heart' : 'heart-outline'}
                    size={20}
                    color={t.isLiked ? '#E11D48' : Colors.cbTextMuted}
                  />
                </TouchableOpacity>
              </View>
            </View>
            <Text style={styles.title}>{t.name}</Text>
            <Text style={styles.meta}>
              {t.team_count} Teams • {t.match_count} Matches • Host: {t.host_name || 'Host'}
            </Text>
            <Text style={styles.meta}>
              {t.venue} • {t.start_date}
            </Text>
          </TouchableOpacity>
        ))}

        {list.length === 0 && (
          <View style={styles.emptyBox}>
            <TrophyEmblem size={54} />
            <Text style={styles.emptyTitle}>No Tournaments or Series Yet</Text>
            <Text style={styles.emptySub}>
              Organize your local cup or bilateral series with automatic schedules and points tables.
            </Text>
          </View>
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
  card: {
    backgroundColor: Colors.cbCard,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: Colors.cbBorder,
    ...cardElevation,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  typePill: { backgroundColor: Colors.cbGreenLight, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 10 },
  typePillText: { color: Colors.cbGreenDark, fontSize: 10.5, fontWeight: '800' },
  statusPill: { backgroundColor: '#EFF6FF', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10 },
  statusText: { color: Colors.cbLinkBlue, fontSize: 10, fontWeight: '800' },
  title: { fontSize: 16.5, fontWeight: '800', color: Colors.cbText, marginBottom: 6 },
  meta: { fontSize: 12.5, color: Colors.cbTextMuted, marginTop: 3 },
  emptyBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 36,
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: Colors.cbBorder,
    ...cardElevation,
  },
  emptyTitle: { fontSize: 16.5, fontWeight: '800', color: Colors.cbText, marginTop: 4 },
  emptySub: { fontSize: 13, color: Colors.cbTextMuted, textAlign: 'center', lineHeight: 19, maxWidth: 320 },
});
