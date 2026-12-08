import { useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export function useResponsiveLayout() {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();

  const isCompact = width < 360;
  const isTablet = width >= 720;
  const isLandscape = width > height;

  return {
    width,
    height,
    insets,
    isCompact,
    isTablet,
    isLandscape,
    horizontalPadding: isCompact ? 10 : isTablet ? 24 : 14,
    contentMaxWidth: isTablet ? 900 : 720,
    numColumns: isTablet ? 2 : 1,
    bottomSafePadding: Math.max(insets.bottom + 24, 36),
  };
}
