import React from 'react';
import { View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { Colors } from '../theme/colors';

/** Minimalist emerald cricket ball & wickets mark for CriSco headers and empty states. */
export function CricketEmblem({ size = 44 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48" fill="none">
      <Defs>
        <LinearGradient id="criscoJade" x1="0" y1="0" x2="48" y2="48" gradientUnits="userSpaceOnUse">
          <Stop offset="0%" stopColor={Colors.cbHero} />
          <Stop offset="100%" stopColor={Colors.cbGreen} />
        </LinearGradient>
      </Defs>
      <Rect width="48" height="48" rx="16" fill={Colors.cbGreenLight} />
      <Circle cx="24" cy="24" r="12" fill="url(#criscoJade)" />
      <Path
        d="M16.8 15.2C20.2 19.8 20.2 28.2 16.8 32.8"
        stroke={Colors.cbMint}
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeDasharray="2.2 2.4"
      />
      <Path
        d="M31.2 15.2C27.8 19.8 27.8 28.2 31.2 32.8"
        stroke={Colors.cbMint}
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeDasharray="2.2 2.4"
      />
    </Svg>
  );
}

/** Refined emerald & mint match-feed emblem for empty feed state. */
export function FeedEmptyEmblem({ size = 56 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64" fill="none">
      <Circle cx="32" cy="32" r="30" fill={Colors.cbGreenLight} />
      <Circle cx="32" cy="32" r="22" fill="#FFFFFF" stroke={Colors.cbGreenSoft} strokeWidth="1.5" />
      <Path
        d="M23 23V41M32 20V41M41 23V41"
        stroke={Colors.cbHero}
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <Path
        d="M21 21H31M33 21H43"
        stroke={Colors.cbMint}
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <Circle cx="44" cy="40" r="6" fill={Colors.cbGreen} stroke="#FFFFFF" strokeWidth="2" />
    </Svg>
  );
}

/** Custom minimalist trophy silhouette in emerald and warm gold tones. */
export function TrophyEmblem({ size = 44 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48" fill="none">
      <Rect width="48" height="48" rx="16" fill="#FEF3C7" />
      <Path
        d="M17 14H31V21C31 24.866 27.866 28 24 28C20.134 28 17 24.866 17 21V14Z"
        fill="#D97706"
      />
      <Path
        d="M17 16H13.5C13.5 19.5 15 21.5 17 22M31 16H34.5C34.5 19.5 33 21.5 31 22"
        stroke="#B45309"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <Path d="M24 28V33M19 34H29" stroke="#B45309" strokeWidth="2.4" strokeLinecap="round" />
    </Svg>
  );
}

/** Minimalist geometric shield emblem for Teams & Invites. */
export function ShieldEmblem({ size = 44, color = Colors.cbHero }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48" fill="none">
      <Rect width="48" height="48" rx="16" fill={Colors.cbGreenLight} />
      <Path
        d="M24 11L35 15.5V23.5C35 30.2 30.2 35.8 24 38C17.8 35.8 13 30.2 13 23.5V15.5L24 11Z"
        fill={color}
      />
      <Path
        d="M20.5 24.5L23 27L28 21.5"
        stroke={Colors.cbMint}
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

/** Crisp emerald-sealed mail mark for verification screens. */
export function VerifySealEmblem({ size = 44 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48" fill="none">
      <Circle cx="24" cy="24" r="22" fill={Colors.cbGreenLight} />
      <Rect x="13" y="16" width="22" height="16" rx="3.5" stroke={Colors.cbHero} strokeWidth="2.2" fill="#FFFFFF" />
      <Path
        d="M14.5 18L24 25L33.5 18"
        stroke={Colors.cbGreen}
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Circle cx="34" cy="31" r="6" fill={Colors.cbGreen} stroke="#FFFFFF" strokeWidth="1.8" />
      <Path
        d="M31.8 31L33.3 32.5L36.4 29.4"
        stroke="#FFFFFF"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

/** Crisp crimson live status indicator dot with soft halo. */
export function LiveIndicatorDot({ color = Colors.cbWicketRed }: { color?: string }) {
  return (
    <View
      style={{
        width: 10,
        height: 10,
        borderRadius: 5,
        backgroundColor: `${color}24`,
        justifyContent: 'center',
        alignItems: 'center',
      }}
    >
      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: color }} />
    </View>
  );
}
