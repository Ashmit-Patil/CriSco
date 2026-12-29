import React, { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from '../src/context/AuthContext';
import { Colors } from '../src/theme/colors';
import { LazyImage } from '../src/components/LazyImage';

function NavigationGate() {
  const { user, loading, guestMode } = useAuth();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    const first = segments[0] || '';
    const inTabs = first === '(tabs)' || first === '';
    if (!user && !guestMode && inTabs) {
      router.replace('/welcome');
    }
  }, [loading, user, guestMode, segments, router]);

  if (loading) {
    return (
      <View style={styles.splash}>
        <LazyImage
          source={require('../assets/splash-icon.png')}
          style={styles.splashImg}
          contentFit="contain"
        />
        <Text style={styles.splashTitle}>CriSco</Text>
        <ActivityIndicator color="#22E584" style={{ marginTop: 18 }} />
      </View>
    );
  }

  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: Colors.cbHero },
        headerTintColor: '#FFFFFF',
        headerTitleStyle: { fontWeight: '800', fontSize: 17 },
        headerShadowVisible: false,
        contentStyle: { backgroundColor: Colors.cbBg },
        animation: 'slide_from_right',
        animationDuration: 220,
        gestureEnabled: true,
      }}
    >
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="welcome" options={{ headerShown: false, animation: 'fade' }} />
      <Stack.Screen
        name="(auth)/login"
        options={{
          title: '',
          headerStyle: { backgroundColor: Colors.cbHero },
          headerShadowVisible: false,
        }}
      />
      <Stack.Screen
        name="(auth)/signup"
        options={{
          title: '',
          headerStyle: { backgroundColor: Colors.cbHero },
          headerShadowVisible: false,
        }}
      />
      <Stack.Screen name="match/[id]" options={{ title: 'Match Center' }} />
      <Stack.Screen
        name="scorer/[id]"
        options={{
          title: 'Live Scorer Console',
          headerStyle: { backgroundColor: Colors.scorerBg },
        }}
      />
      <Stack.Screen name="tournament/[id]" options={{ title: 'Tournament Center' }} />
      <Stack.Screen name="player/[id]" options={{ title: 'Player Profile' }} />
      <Stack.Screen name="team/[id]" options={{ title: 'Team Hub' }} />
      <Stack.Screen name="join/[code]" options={{ title: 'Team Invite' }} />
      <Stack.Screen name="create/match" options={{ title: 'Start Match' }} />
      <Stack.Screen name="create/tournament" options={{ title: 'Host Tournament' }} />
      <Stack.Screen name="create/team" options={{ title: 'Create Team' }} />
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <StatusBar style="light" />
        <NavigationGate />
      </AuthProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  splash: {
    flex: 1,
    backgroundColor: '#003839',
    justifyContent: 'center',
    alignItems: 'center',
  },
  splashImg: {
    width: 132,
    height: 132,
  },
  splashTitle: {
    color: '#FFFFFF',
    fontSize: 32,
    fontWeight: '900',
    letterSpacing: 1.2,
    marginTop: 10,
  },
});
