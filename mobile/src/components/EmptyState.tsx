import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { cardElevation, Colors } from '../theme/colors';

interface EmptyStateProps {
  title: string;
  subtitle: string;
  icon?: React.ComponentProps<typeof Ionicons>['name'];
  emblem?: React.ReactNode;
  actionLabel?: string;
  onAction?: () => void;
}

export function EmptyState({
  title,
  subtitle,
  icon = 'sparkles-outline',
  emblem,
  actionLabel,
  onAction,
}: EmptyStateProps) {
  return (
    <View style={styles.card}>
      {emblem ? (
        <View style={styles.emblemWrap}>{emblem}</View>
      ) : (
        <View style={styles.iconBadge}>
          <Ionicons name={icon} size={28} color={Colors.cbHero} />
        </View>
      )}
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.subtitle}>{subtitle}</Text>
      {actionLabel && onAction ? (
        <TouchableOpacity style={styles.btn} activeOpacity={0.85} onPress={onAction}>
          <Text style={styles.btnText}>{actionLabel}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.cbBorder,
    ...cardElevation,
  },
  emblemWrap: {
    marginBottom: 10,
  },
  iconBadge: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: Colors.cbGreenLight,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 10,
  },
  title: {
    fontSize: 16,
    fontWeight: '800',
    color: Colors.cbText,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 13,
    color: Colors.cbTextMuted,
    textAlign: 'center',
    lineHeight: 19,
    marginTop: 5,
    maxWidth: 320,
  },
  btn: {
    marginTop: 14,
    backgroundColor: Colors.cbHero,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 10,
  },
  btnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
});
