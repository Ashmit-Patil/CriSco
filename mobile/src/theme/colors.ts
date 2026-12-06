import { Platform } from 'react-native';

export const Colors = {
  // Refined CriSco emerald & slate palette
  cbGreen: '#00896B',
  cbGreenDark: '#006B54',
  cbHero: '#003839',
  cbMint: '#22E584',
  cbGreenLight: '#E8F6F2',
  cbGreenSoft: '#B2DFDB',
  cbDarkBar: '#1E242B',
  cbDarkSub: '#2E3640',
  cbLinkBlue: '#1D63D8',
  cbBg: '#F4F6F8',
  cbCard: '#FFFFFF',
  cbSurface: '#F8FAFC',
  cbBorder: '#E5E7EB',
  cbText: '#0F172A',
  cbTextMuted: '#64748B',
  cbSixPurple: '#6D28D9',
  cbFourBlue: '#1D4ED8',
  cbWicketRed: '#DC2626',
  cbAmber: '#D97706',

  // Scorer dark mode palette
  scorerBg: '#0D0F12',
  scorerCard: '#171B21',
  scorerBorder: '#2D3440',
  scorerButton: '#1D222B',
  scorerButtonActive: '#00896B',
  scorerText: '#F3F4F6',
  scorerMuted: '#9CA3AF',
};

export const cardElevation = Platform.select({
  ios: {
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
  },
  android: {
    elevation: 2,
  },
  default: {
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
  },
});

export const cleanInputStyle =
  Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : undefined;
