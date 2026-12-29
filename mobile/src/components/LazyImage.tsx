import React from 'react';
import { Image as ExpoImage, type ImageContentFit, type ImageSource } from 'expo-image';
import { type ImageStyle, type StyleProp } from 'react-native';

interface LazyImageProps {
  source: ImageSource | string | number;
  style?: StyleProp<ImageStyle>;
  contentFit?: ImageContentFit;
  accessibilityLabel?: string;
}

export function LazyImage({
  source,
  style,
  contentFit = 'cover',
  accessibilityLabel,
}: LazyImageProps) {
  const resolvedSource = typeof source === 'string' ? { uri: source } : source;
  return (
    <ExpoImage
      source={resolvedSource}
      style={style as any}
      contentFit={contentFit}
      transition={200}
      cachePolicy="memory-disk"
      accessibilityLabel={accessibilityLabel}
    />
  );
}
