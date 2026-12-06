import React, { useCallback, useState } from 'react';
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

export default function TeamsTab() {
  const router = useRouter();
  const { user } = useAuth();
  const [teams, setTeams] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const load = async (q = search) => {
    try {
      const res = await apiRequest<{ teams: any[] }>(`/api/teams?q=${encodeURIComponent(q)}`);
      setTeams(res.teams || []);
    } catch {
      // ignore
    }
  };

  useFocusEffect(
    useCallback(() => {
      load();
    }, [])
  );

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
      load();
    } catch (err: any) {
      Alert.alert('Invite Error', err.message || 'Invalid invite code');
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
          onPress={() => router.push(user ? '/create/team' : '/(auth)/login')}
        >
          <View>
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
              onChangeText={(txt) => {
                setSearch(txt);
                load(txt);
              }}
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

        {teams.map((t) => (
          <TouchableOpacity
            key={t.id}
            style={styles.teamCard}
            activeOpacity={0.86}
            onPress={() => router.push(`/team/${t.id}`)}
          >
            <View style={[styles.avatarBadge, { backgroundColor: t.color || Colors.cbGreen }]}>
              <Text style={styles.avatarText}>{t.short_name}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.teamName}>{t.name}</Text>
              <Text style={styles.teamMeta}>
                {t.member_count || 0} Players • {t.city || 'Local'} • Code: {t.invite_code}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={Colors.cbTextMuted} />
          </TouchableOpacity>
        ))}

        {teams.length === 0 && (
          <View style={styles.emptyBox}>
            <ShieldEmblem size={54} />
            <Text style={styles.emptyTitle}>No Teams Registered Yet</Text>
            <Text style={styles.emptySub}>
              Create your club squad above or join an existing team using an invite code.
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
});
