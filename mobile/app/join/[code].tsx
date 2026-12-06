import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { cardElevation, Colors } from '../../src/theme/colors';
import { apiRequest } from '../../src/services/api';
import { useAuth } from '../../src/context/AuthContext';

export default function JoinByInviteScreen() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const router = useRouter();
  const { user } = useAuth();

  const [lookup, setLookup] = useState<{ team: any; role: 'player' | 'captain' } | null>(null);
  const [error, setError] = useState('');
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    if (!code) return;
    apiRequest<{ team: any; role: 'player' | 'captain' }>(
      `/api/teams/lookup/${encodeURIComponent(code)}`
    )
      .then(setLookup)
      .catch((err) => setError(err.message || 'Invalid invite link'));
  }, [code]);

  const handleJoin = async () => {
    if (!user) {
      router.push({ pathname: '/(auth)/login', params: { redirect: `/join/${code}` } } as any);
      return;
    }
    setJoining(true);
    try {
      const res = await apiRequest<{ team: any; role: string }>(
        `/api/teams/join/${encodeURIComponent(code)}`,
        { method: 'POST' }
      );
      Alert.alert(
        'Joined Team',
        res.role === 'captain'
          ? `You are now the Captain of ${res.team.name}!`
          : `You have joined ${res.team.name}!`
      );
      router.replace(`/team/${res.team.id}`);
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Unable to join team');
    } finally {
      setJoining(false);
    }
  };

  if (error) {
    return (
      <View style={styles.center}>
        <Ionicons name="alert-circle-outline" size={48} color={Colors.cbWicketRed} />
        <Text style={styles.errText}>{error}</Text>
        <TouchableOpacity style={styles.btn} onPress={() => router.replace('/(tabs)')}>
          <Text style={styles.btnText}>Go Home</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (!lookup) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={Colors.cbGreen} />
      </View>
    );
  }

  const { team, role } = lookup;

  return (
    <View style={styles.center}>
      <View style={styles.card}>
        <View style={[styles.crest, { backgroundColor: team.color || Colors.cbGreen }]}>
          <Text style={styles.crestText}>{team.short_name}</Text>
        </View>
        <Text style={styles.teamName}>{team.name}</Text>
        <Text style={styles.meta}>
          {team.city || 'Cricket Club'} • {team.member_count || 0} Players
        </Text>
        <View style={styles.rolePill}>
          <Text style={styles.roleText}>
            {role === 'captain' ? 'CAPTAIN INVITE' : 'PLAYER INVITE'}
          </Text>
        </View>

        <TouchableOpacity style={styles.btn} onPress={handleJoin} disabled={joining}>
          {joining ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.btnText}>
              {user
                ? role === 'captain'
                  ? 'Accept & Join as Captain'
                  : 'Join Team as Player'
                : 'Sign In to Join Team'}
            </Text>
          )}
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 18, backgroundColor: Colors.cbBg },
  card: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.cbBorder,
    ...cardElevation,
  },
  crest: { width: 74, height: 74, borderRadius: 37, justifyContent: 'center', alignItems: 'center', marginBottom: 14 },
  crestText: { color: '#FFFFFF', fontSize: 22, fontWeight: '900' },
  teamName: { fontSize: 20, fontWeight: '900', color: Colors.cbText, textAlign: 'center' },
  meta: { fontSize: 13, color: Colors.cbTextMuted, marginTop: 4 },
  rolePill: { backgroundColor: Colors.cbGreenLight, paddingHorizontal: 14, paddingVertical: 5, borderRadius: 14, marginTop: 12 },
  roleText: { color: Colors.cbGreenDark, fontWeight: '800', fontSize: 12 },
  btn: { backgroundColor: Colors.cbHero, paddingHorizontal: 22, paddingVertical: 14, borderRadius: 12, marginTop: 22, width: '100%', alignItems: 'center' },
  btnText: { color: '#FFFFFF', fontWeight: '800', fontSize: 14.5 },
  errText: { color: Colors.cbWicketRed, fontSize: 15, fontWeight: '700', marginVertical: 12, textAlign: 'center' },
});
