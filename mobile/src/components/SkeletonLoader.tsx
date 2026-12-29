import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { cardElevation, Colors } from '../theme/colors';

function usePulseOpacity() {
  const opacity = useRef(new Animated.Value(0.45)).current;

  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, {
          toValue: 0.9,
          duration: 650,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 0.45,
          duration: 650,
          useNativeDriver: true,
        }),
      ])
    );
    anim.start();
    return () => anim.stop();
  }, [opacity]);

  return opacity;
}

function SkeletonBar({
  width,
  height,
  borderRadius = 6,
  opacity,
}: {
  width: number | `${number}%`;
  height: number;
  borderRadius?: number;
  opacity: Animated.Value;
}) {
  return (
    <Animated.View
      style={{
        width,
        height,
        borderRadius,
        backgroundColor: '#E2E8F0',
        opacity,
      }}
    />
  );
}

export function MatchFeedSkeleton({ count = 3 }: { count?: number }) {
  const opacity = usePulseOpacity();
  return (
    <View style={{ gap: 12 }}>
      {Array.from({ length: count }).map((_, idx) => (
        <View key={idx} style={styles.card}>
          <View style={styles.rowBetween}>
            <SkeletonBar width="42%" height={12} opacity={opacity} />
            <SkeletonBar width={58} height={20} borderRadius={8} opacity={opacity} />
          </View>
          <View style={{ marginTop: 10, marginBottom: 12 }}>
            <SkeletonBar width="68%" height={16} opacity={opacity} />
          </View>
          <View style={[styles.rowBetween, { marginBottom: 10 }]}>
            <View style={styles.teamLeft}>
              <SkeletonBar width={28} height={28} borderRadius={14} opacity={opacity} />
              <SkeletonBar width={110} height={14} opacity={opacity} />
            </View>
            <SkeletonBar width={66} height={14} opacity={opacity} />
          </View>
          <View style={[styles.rowBetween, { marginBottom: 12 }]}>
            <View style={styles.teamLeft}>
              <SkeletonBar width={28} height={28} borderRadius={14} opacity={opacity} />
              <SkeletonBar width={100} height={14} opacity={opacity} />
            </View>
            <SkeletonBar width={56} height={14} opacity={opacity} />
          </View>
          <View style={styles.footer}>
            <SkeletonBar width="55%" height={12} opacity={opacity} />
          </View>
        </View>
      ))}
    </View>
  );
}

export function ListCardSkeleton({ count = 4 }: { count?: number }) {
  const opacity = usePulseOpacity();
  return (
    <View style={{ gap: 10 }}>
      {Array.from({ length: count }).map((_, idx) => (
        <View key={idx} style={styles.listCard}>
          <SkeletonBar width={44} height={44} borderRadius={22} opacity={opacity} />
          <View style={{ flex: 1, gap: 8 }}>
            <SkeletonBar width="60%" height={15} opacity={opacity} />
            <SkeletonBar width="42%" height={12} opacity={opacity} />
          </View>
        </View>
      ))}
    </View>
  );
}

export function DetailHeaderSkeleton() {
  const opacity = usePulseOpacity();
  return (
    <View style={styles.detailWrap}>
      <View style={styles.card}>
        <View style={styles.teamLeft}>
          <SkeletonBar width={56} height={56} borderRadius={28} opacity={opacity} />
          <View style={{ flex: 1, gap: 8 }}>
            <SkeletonBar width="55%" height={18} opacity={opacity} />
            <SkeletonBar width="40%" height={13} opacity={opacity} />
            <SkeletonBar width="32%" height={12} opacity={opacity} />
          </View>
        </View>
      </View>
      <View style={styles.card}>
        <SkeletonBar width="45%" height={14} opacity={opacity} />
        <View style={{ marginTop: 12, gap: 10 }}>
          <SkeletonBar width="100%" height={14} opacity={opacity} />
          <SkeletonBar width="85%" height={14} opacity={opacity} />
          <SkeletonBar width="70%" height={14} opacity={opacity} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 15,
    borderWidth: 1,
    borderColor: Colors.cbBorder,
    minHeight: 156,
    ...cardElevation,
  },
  listCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: Colors.cbBorder,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 74,
    ...cardElevation,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  teamLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  footer: {
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  detailWrap: {
    flex: 1,
    padding: 14,
    gap: 12,
    backgroundColor: Colors.cbBg,
  },
});
