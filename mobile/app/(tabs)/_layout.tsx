import React from 'react';
import { Platform, useWindowDimensions } from 'react-native';
import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '../../src/theme/colors';

export default function TabsLayout() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const isCompact = width < 360;
  const isTablet = width >= 720;
  const bottomPad = insets.bottom > 0 ? insets.bottom + 4 : Platform.OS === 'android' ? 10 : 8;
  const tabContentHeight = isCompact ? 54 : 58;

  return (
    <Tabs
      safeAreaInsets={{ bottom: 0 }}
      screenOptions={{
        tabBarActiveTintColor: Colors.cbGreenDark,
        tabBarInactiveTintColor: Colors.cbTextMuted,
        tabBarLabelStyle: {
          fontSize: isCompact ? 10 : isTablet ? 12 : 11,
          fontWeight: '700',
          marginTop: -2,
        },
        tabBarItemStyle: {
          paddingTop: 5,
          paddingBottom: 2,
          height: tabContentHeight,
        },
        tabBarStyle: {
          backgroundColor: '#FFFFFF',
          borderTopColor: Colors.cbBorder,
          borderTopWidth: 1,
          height: tabContentHeight + bottomPad,
          paddingBottom: bottomPad,
          elevation: 10,
          shadowColor: '#0F172A',
          shadowOpacity: 0.06,
          shadowRadius: 8,
          shadowOffset: { width: 0, height: -2 },
        },
        headerStyle: { backgroundColor: Colors.cbHero },
        headerTintColor: '#FFFFFF',
        headerTitleStyle: { fontWeight: '800', fontSize: isTablet ? 20 : 18 },
        headerShadowVisible: false,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'CriSco',
          tabBarLabel: 'Matches',
          headerShown: false,
          tabBarIcon: ({ color, focused, size }) => (
            <Ionicons name={focused ? 'baseball' : 'baseball-outline'} size={size} color={String(color)} />
          ),
        }}
      />
      <Tabs.Screen
        name="tournaments"
        options={{
          title: 'Tournaments & Series',
          tabBarLabel: 'Tournaments',
          tabBarIcon: ({ color, focused, size }) => (
            <Ionicons name={focused ? 'trophy' : 'trophy-outline'} size={size} color={String(color)} />
          ),
        }}
      />
      <Tabs.Screen
        name="teams"
        options={{
          title: 'Teams',
          tabBarLabel: 'Teams',
          tabBarIcon: ({ color, focused, size }) => (
            <Ionicons name={focused ? 'people' : 'people-outline'} size={size} color={String(color)} />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'My Locker',
          tabBarLabel: 'Profile',
          tabBarIcon: ({ color, focused, size }) => (
            <Ionicons
              name={focused ? 'person-circle' : 'person-circle-outline'}
              size={size}
              color={String(color)}
            />
          ),
        }}
      />
    </Tabs>
  );
}
