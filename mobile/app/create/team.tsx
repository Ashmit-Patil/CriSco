import React, { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { cardElevation, cleanInputStyle, Colors } from '../../src/theme/colors';
import { apiRequest } from '../../src/services/api';

const TEAM_COLORS = ['#00896B', '#1D63D8', '#6D28D9', '#DC2626', '#D97706', '#0F766E'];

export default function CreateTeamScreen() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [shortName, setShortName] = useState('');
  const [city, setCity] = useState('');
  const [color, setColor] = useState(TEAM_COLORS[0]);
  const [captainEmail, setCaptainEmail] = useState('');
  const [captainName, setCaptainName] = useState('');

  const previewShort =
    shortName.trim().toUpperCase() ||
    (name.trim()
      ? name
          .trim()
          .split(/\s+/)
          .map((w) => w[0])
          .join('')
          .slice(0, 3)
          .toUpperCase()
      : 'XI');

  const handleCreate = async () => {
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
      router.replace(`/team/${res.team.id}`);
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Could not create team');
    }
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: Colors.cbBg }} contentContainerStyle={styles.container}>
      <View style={styles.centerColumn}>
        <View style={styles.card}>
          {/* Live Crest Preview */}
          <View style={styles.previewCard}>
            <View style={[styles.previewBadge, { backgroundColor: color }]}>
              <Text style={styles.previewBadgeText}>{previewShort}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.previewTitle}>{name.trim() || 'Your Team Name'}</Text>
              <Text style={styles.previewSub}>
                {city.trim() || 'City / Locality'} • Club Crest Preview
              </Text>
            </View>
          </View>

          <Text style={styles.label}>Team Name *</Text>
          <TextInput
            style={[styles.input, cleanInputStyle]}
            placeholder="e.g. Royal Turf XI"
            placeholderTextColor="#94A3B8"
            value={name}
            onChangeText={setName}
          />

          <View style={styles.splitRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>Short Code (2-5 chars)</Text>
              <TextInput
                style={[styles.input, cleanInputStyle]}
                placeholder="RTX"
                placeholderTextColor="#94A3B8"
                maxLength={5}
                autoCapitalize="characters"
                value={shortName}
                onChangeText={setShortName}
              />
            </View>
            <View style={{ flex: 1.4 }}>
              <Text style={styles.label}>City / Locality</Text>
              <TextInput
                style={[styles.input, cleanInputStyle]}
                placeholder="Mumbai"
                placeholderTextColor="#94A3B8"
                value={city}
                onChangeText={setCity}
              />
            </View>
          </View>

          <Text style={styles.label}>Team Jersey Color</Text>
          <View style={styles.colorRow}>
            {TEAM_COLORS.map((c) => (
              <TouchableOpacity
                key={c}
                style={[styles.colorDot, { backgroundColor: c }, color === c && styles.colorDotActive]}
                onPress={() => setColor(c)}
              />
            ))}
          </View>

          <Text style={styles.label}>Captain Email ID (optional)</Text>
          <TextInput
            style={[styles.input, cleanInputStyle]}
            placeholder="captain@example.com"
            placeholderTextColor="#94A3B8"
            keyboardType="email-address"
            autoCapitalize="none"
            value={captainEmail}
            onChangeText={setCaptainEmail}
          />

          <Text style={styles.label}>Captain Display Name (optional)</Text>
          <TextInput
            style={[styles.input, cleanInputStyle]}
            placeholder="Optional (defaults to you if left blank)"
            placeholderTextColor="#94A3B8"
            value={captainName}
            onChangeText={setCaptainName}
          />

          <TouchableOpacity style={styles.createBtn} activeOpacity={0.88} onPress={handleCreate}>
            <Text style={styles.createBtnText}>Create Team & Manage Squad</Text>
          </TouchableOpacity>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 14, paddingBottom: 40 },
  centerColumn: { width: '100%', maxWidth: 640, alignSelf: 'center' },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
    borderColor: Colors.cbBorder,
    ...cardElevation,
  },
  previewCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: Colors.cbSurface,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 8,
  },
  previewBadge: { width: 52, height: 52, borderRadius: 26, justifyContent: 'center', alignItems: 'center' },
  previewBadgeText: { color: '#FFFFFF', fontWeight: '900', fontSize: 15 },
  previewTitle: { fontSize: 16.5, fontWeight: '800', color: Colors.cbText },
  previewSub: { fontSize: 12, color: Colors.cbTextMuted, marginTop: 2 },
  splitRow: { flexDirection: 'row', gap: 10 },
  label: { fontSize: 12.5, fontWeight: '700', color: Colors.cbText, marginTop: 12, marginBottom: 5 },
  input: {
    borderWidth: 1,
    borderColor: Colors.cbBorder,
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: Colors.cbSurface,
    fontSize: 14,
    color: Colors.cbText,
  },
  colorRow: { flexDirection: 'row', gap: 12, marginTop: 6 },
  colorDot: { width: 34, height: 34, borderRadius: 17 },
  colorDotActive: { borderWidth: 3, borderColor: '#0F172A', transform: [{ scale: 1.12 }] },
  createBtn: { backgroundColor: Colors.cbHero, paddingVertical: 15, borderRadius: 14, alignItems: 'center', marginTop: 22 },
  createBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
});
