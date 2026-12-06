import React from 'react';
import { Text, TouchableOpacity, type StyleProp, type TextStyle } from 'react-native';
import { useRouter } from 'expo-router';
import { Colors } from '../theme/colors';

export function PlayerLink({
  playerKey,
  label,
  style,
}: {
  playerKey: string;
  label: string;
  style?: StyleProp<TextStyle>;
}) {
  const router = useRouter();
  if (!playerKey) {
    return <Text style={style}>{label}</Text>;
  }
  return (
    <TouchableOpacity
      activeOpacity={0.6}
      onPress={() => router.push(`/player/${encodeURIComponent(playerKey)}`)}
    >
      <Text style={[{ color: Colors.cbLinkBlue, fontWeight: '600' }, style]}>{label}</Text>
    </TouchableOpacity>
  );
}

export function TeamLink({
  teamId,
  label,
  style,
}: {
  teamId: string;
  label: string;
  style?: StyleProp<TextStyle>;
}) {
  const router = useRouter();
  if (!teamId) {
    return <Text style={style}>{label}</Text>;
  }
  return (
    <TouchableOpacity activeOpacity={0.6} onPress={() => router.push(`/team/${teamId}`)}>
      <Text style={[{ color: Colors.cbLinkBlue, fontWeight: '600' }, style]}>{label}</Text>
    </TouchableOpacity>
  );
}
