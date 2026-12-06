import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Image,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../src/context/AuthContext';

export default function WelcomeScreen() {
  const router = useRouter();
  const { enterGuestMode } = useAuth();

  const fadeAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(22)).current;
  const scaleAnim = useRef(new Animated.Value(0.92)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeAnim, { toValue: 1, duration: 550, useNativeDriver: true }),
      Animated.timing(slideAnim, { toValue: 0, duration: 550, useNativeDriver: true }),
      Animated.spring(scaleAnim, { toValue: 1, friction: 7, useNativeDriver: true }),
    ]).start();
  }, [fadeAnim, slideAnim, scaleAnim]);

  const handleBrowseGuest = () => {
    enterGuestMode();
    router.replace('/(tabs)');
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* Subtle geometric stadium rings */}
      <View style={styles.ringOuter} pointerEvents="none" />
      <View style={styles.ringInner} pointerEvents="none" />

      {/* Hero Centerpiece */}
      <Animated.View
        style={[
          styles.heroSection,
          { opacity: fadeAnim, transform: [{ translateY: slideAnim }, { scale: scaleAnim }] },
        ]}
      >
        <View style={styles.logoFrame}>
          <Image
            source={require('../assets/splash-icon.png')}
            style={styles.logoImage}
            resizeMode="contain"
          />
        </View>

        <Text style={styles.wordmark}>CriSco</Text>
        <Text style={styles.tagline}>Every ball. Every ground. Every stat.</Text>

        <View style={styles.pillsRow}>
          <View style={styles.featurePill}>
            <Ionicons name="radio-button-on-outline" size={13} color="#22E584" />
            <Text style={styles.featureText}>Pro & Gully</Text>
          </View>
          <View style={styles.featurePill}>
            <Ionicons name="analytics-outline" size={13} color="#22E584" />
            <Text style={styles.featureText}>Live Analytics</Text>
          </View>
          <View style={styles.featurePill}>
            <Ionicons name="trophy-outline" size={13} color="#22E584" />
            <Text style={styles.featureText}>Series & Cups</Text>
          </View>
        </View>
      </Animated.View>

      {/* Minimalist Action Dock */}
      <Animated.View style={[styles.bottomDock, { opacity: fadeAnim, transform: [{ translateY: slideAnim }] }]}>
        <TouchableOpacity
          style={styles.primaryBtn}
          activeOpacity={0.86}
          onPress={() => router.push('/(auth)/signup')}
        >
          <Text style={styles.primaryBtnText}>Get Started</Text>
          <Ionicons name="arrow-forward" size={18} color="#002B2C" />
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.secondaryBtn}
          activeOpacity={0.8}
          onPress={() => router.push('/(auth)/login')}
        >
          <Text style={styles.secondaryBtnText}>Sign In</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.guestLink} onPress={handleBrowseGuest}>
          <Text style={styles.guestText}>Explore Matches as Guest</Text>
        </TouchableOpacity>
      </Animated.View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#003839',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingVertical: 28,
    overflow: 'hidden',
  },
  ringOuter: {
    position: 'absolute',
    width: 520,
    height: 520,
    borderRadius: 260,
    borderWidth: 1,
    borderColor: 'rgba(34, 229, 132, 0.10)',
    top: '12%',
  },
  ringInner: {
    position: 'absolute',
    width: 340,
    height: 340,
    borderRadius: 170,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
    top: '21%',
  },
  heroSection: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    width: '100%',
    maxWidth: 400,
  },
  logoFrame: {
    width: 156,
    height: 156,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 14,
  },
  logoImage: {
    width: 148,
    height: 148,
  },
  wordmark: {
    color: '#FFFFFF',
    fontSize: 40,
    fontWeight: '900',
    letterSpacing: 1.5,
  },
  tagline: {
    color: '#A7F3D0',
    fontSize: 14.5,
    fontWeight: '500',
    letterSpacing: 0.4,
    marginTop: 6,
    textAlign: 'center',
  },
  pillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
    marginTop: 26,
  },
  featurePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255, 255, 255, 0.07)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
  },
  featureText: {
    color: '#E6FFFA',
    fontSize: 12,
    fontWeight: '600',
  },
  bottomDock: {
    width: '100%',
    maxWidth: 380,
    gap: 12,
    paddingBottom: 10,
  },
  primaryBtn: {
    backgroundColor: '#22E584',
    height: 54,
    borderRadius: 28,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    shadowColor: '#22E584',
    shadowOpacity: 0.28,
    shadowRadius: 12,
    elevation: 5,
  },
  primaryBtnText: {
    color: '#002B2C',
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  secondaryBtn: {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.24)',
    height: 52,
    borderRadius: 28,
    justifyContent: 'center',
    alignItems: 'center',
  },
  secondaryBtnText: {
    color: '#FFFFFF',
    fontSize: 15.5,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  guestLink: {
    paddingVertical: 10,
    alignItems: 'center',
  },
  guestText: {
    color: 'rgba(255, 255, 255, 0.65)',
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
});
