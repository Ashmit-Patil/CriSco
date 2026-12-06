import { Platform, Share } from 'react-native';
import * as Linking from 'expo-linking';

export function buildTeamInviteUrl(code: string): string {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    return `${window.location.origin}/join/${encodeURIComponent(code)}`;
  }
  return Linking.createURL(`/join/${encodeURIComponent(code)}`);
}

export async function shareTeamInvite(params: {
  teamName: string;
  code: string;
  role: 'player' | 'captain';
}) {
  const url = buildTeamInviteUrl(params.code);
  const message =
    params.role === 'captain'
      ? `You are invited as Captain of ${params.teamName} on CriSco! Tap the link to join & manage your squad: ${url} (Code: ${params.code})`
      : `Join ${params.teamName} on CriSco! Tap the link to join as a player: ${url} (Code: ${params.code})`;

  try {
    await Share.share({ message, url });
  } catch {
    // ignore share cancel
  }
  return url;
}
