import React, { useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import Svg, { Circle, Line, Rect, Text as SvgText } from 'react-native-svg';
import { Colors } from '../theme/colors';

export interface OutfieldZone {
  id: string;
  label: string;
  x: number; // 0-100 for Right-Handed Batter (Off side = left, Leg side = right)
  y: number; // 0-100 (Top = behind WK, Bottom = straight hit / bowler end)
  major?: boolean;
}

const OUTFIELD_ZONES_RHB: OutfieldZone[] = [
  // Top behind WK
  { id: 'long_stop', label: 'Long stop', x: 50, y: 6, major: true },
  { id: 'fine_third_man', label: 'Fine Third Man', x: 35, y: 10 },
  { id: 'deep_third_man', label: 'Deep Third Man', x: 22, y: 14 },
  { id: 'third_man', label: 'Third Man', x: 30, y: 21, major: true },
  { id: 'square_third_man', label: 'Square Third Man', x: 17, y: 26 },
  { id: 'short_third_man', label: 'Short Third Man', x: 34, y: 28 },

  { id: 'long_leg', label: 'Long leg', x: 65, y: 10 },
  { id: 'straight_fine_leg', label: 'Straight Fine Leg', x: 59, y: 16 },
  { id: 'deep_fine_leg', label: 'Deep Fine Leg', x: 78, y: 14 },
  { id: 'fine_leg', label: 'Fine Leg', x: 70, y: 22, major: true },
  { id: 'square_fine_leg', label: 'Square Fine Leg', x: 83, y: 27 },
  { id: 'short_fine_leg', label: 'Short Fine Leg', x: 66, y: 28 },

  // Close catching & inner
  { id: 'fly_slip', label: 'Fly Slip', x: 38, y: 31 },
  { id: 'slips', label: 'Slips', x: 45, y: 34, major: true },
  { id: 'gully', label: 'Gully', x: 34, y: 39, major: true },
  { id: 'leg_slip', label: 'Leg Slip', x: 56, y: 34 },
  { id: 'leg_gully', label: 'Leg Gully', x: 63, y: 38 },
  { id: 'backward_short_leg', label: 'Backward Short Leg', x: 62, y: 32 },

  // Off-side (left for RHB)
  { id: 'deep_bwd_point', label: 'Deep Backward Point', x: 10, y: 36 },
  { id: 'bwd_point', label: 'Backward Point', x: 24, y: 40 },
  { id: 'deep_point', label: 'Deep Point', x: 6, y: 46 },
  { id: 'point', label: 'Point', x: 24, y: 46, major: true },
  { id: 'fwd_point', label: 'Forward Point', x: 24, y: 52 },
  { id: 'cover_point', label: 'Cover Point', x: 24, y: 58 },
  { id: 'deep_cover_point', label: 'Deep Cover Point', x: 6, y: 58 },
  { id: 'cover', label: 'Cover', x: 25, y: 65, major: true },
  { id: 'deep_cover', label: 'Deep Cover', x: 9, y: 71 },
  { id: 'extra_cover', label: 'Extra Cover', x: 29, y: 72 },
  { id: 'deep_extra_cover', label: 'Deep Extra Cover (Sweeper Cover)', x: 15, y: 81 },

  // Leg-side (right for RHB)
  { id: 'deep_bwd_sq_leg', label: 'Deep Backward Square Leg', x: 90, y: 36 },
  { id: 'bwd_sq_leg', label: 'Backward Square Leg', x: 76, y: 40 },
  { id: 'deep_sq_leg', label: 'Deep Square Leg', x: 94, y: 46 },
  { id: 'sq_leg', label: 'Square Leg', x: 76, y: 46, major: true },
  { id: 'fwd_sq_leg', label: 'Forward Square Leg', x: 76, y: 52 },
  { id: 'deep_fwd_sq_leg', label: 'Deep Forward Square Leg', x: 93, y: 58 },
  { id: 'mid_wicket', label: 'Mid-wicket', x: 74, y: 65, major: true },
  { id: 'deep_sweeper', label: 'Deep (Sweeper)', x: 90, y: 71, major: true },
  { id: 'deep_fwd_mid_wicket', label: 'Deep Forward Mid-wicket', x: 85, y: 81 },

  // Straight / Down the ground
  { id: 'mid_off', label: 'Mid-off', x: 40, y: 71, major: true },
  { id: 'deep_mid_off', label: 'Deep Mid-off', x: 39, y: 81 },
  { id: 'wide_long_off', label: 'Wide Long off', x: 24, y: 89 },
  { id: 'long_off', label: 'Long off', x: 31, y: 92, major: true },
  { id: 'straight_long_off', label: 'Straight Long off', x: 40, y: 94 },

  { id: 'straight_hit', label: 'Straight Hit', x: 50, y: 95, major: true },

  { id: 'mid_on', label: 'Mid-on', x: 60, y: 71, major: true },
  { id: 'deep_mid_on', label: 'Deep Mid-on', x: 61, y: 81 },
  { id: 'straight_long_on', label: 'Straight Long on', x: 60, y: 94 },
  { id: 'long_on', label: 'Long on', x: 69, y: 92, major: true },
  { id: 'wide_long_on', label: 'Wide Long on', x: 76, y: 89 },
];

interface OutfieldMapModalProps {
  visible: boolean;
  battingHand: 'right' | 'left';
  strikerName: string;
  pendingRunLabel: string;
  onSelectZone: (zone: string, x: number, y: number) => void;
  onUndoRun: () => void;
}

export function OutfieldMapModal({
  visible,
  battingHand,
  strikerName,
  pendingRunLabel,
  onSelectZone,
  onUndoRun,
}: OutfieldMapModalProps) {
  const { width } = useWindowDimensions();
  const mapSize = Math.min(width - 28, 380);
  const [selected, setSelected] = useState<OutfieldZone | null>(null);

  const zones = useMemo(() => {
    if (battingHand === 'right') return OUTFIELD_ZONES_RHB;
    return OUTFIELD_ZONES_RHB.map((z) => ({
      ...z,
      x: 100 - z.x,
    }));
  }, [battingHand]);

  const handleTap = (zone: OutfieldZone) => {
    setSelected(zone);
  };

  const handleConfirm = () => {
    if (!selected) return;
    const z = selected;
    setSelected(null);
    onSelectZone(z.label, z.x, z.y);
  };

  const handleUndoOutfield = () => {
    setSelected(null);
  };

  return (
    <Modal visible={visible} transparent animationType="slide">
      <View style={styles.overlay}>
        <View style={styles.card}>
          <View style={styles.header}>
            <View>
              <Text style={styles.title}>Select Ball Outfield Zone</Text>
              <Text style={styles.subtitle}>
                {strikerName} ({battingHand === 'left' ? 'LHB - Mirrored' : 'RHB'}) • Scored:{' '}
                <Text style={{ color: '#4ADE80', fontWeight: '700' }}>{pendingRunLabel}</Text>
              </Text>
            </View>
            <View style={styles.handPill}>
              <Text style={styles.handPillText}>{battingHand === 'left' ? 'LHB' : 'RHB'}</Text>
            </View>
          </View>

          <View style={{ alignItems: 'center', marginVertical: 8 }}>
            <View style={{ width: mapSize, height: mapSize, position: 'relative' }}>
              <Svg width={mapSize} height={mapSize} viewBox="0 0 100 100">
                {/* Outer green ground */}
                <Circle cx="50" cy="50" r="49" fill="#2E7D32" stroke="#FFFFFF" strokeWidth="0.6" />
                <Circle cx="50" cy="50" r="44" fill="#388E3C" />
                {/* 30-yard circle */}
                <Circle
                  cx="50"
                  cy="50"
                  r="25"
                  fill="#43A047"
                  stroke="#FFFFFF"
                  strokeWidth="0.6"
                  strokeDasharray="1.8,1.5"
                />
                {/* Radial sector lines */}
                <Line x1="50" y1="1" x2="50" y2="99" stroke="rgba(255,255,255,0.18)" strokeWidth="0.4" />
                <Line x1="1" y1="50" x2="99" y2="50" stroke="rgba(255,255,255,0.18)" strokeWidth="0.4" />
                <Line x1="15" y1="15" x2="85" y2="85" stroke="rgba(255,255,255,0.14)" strokeWidth="0.4" />
                <Line x1="85" y1="15" x2="15" y2="85" stroke="rgba(255,255,255,0.14)" strokeWidth="0.4" />

                {/* Pitch */}
                <Rect x="46.5" y="40" width="7" height="20" rx="0.8" fill="#D7B377" stroke="#A1887F" strokeWidth="0.4" />
                <Line x1="45" y1="43" x2="55" y2="43" stroke="#FFFFFF" strokeWidth="0.5" />
                <Line x1="45" y1="57" x2="55" y2="57" stroke="#FFFFFF" strokeWidth="0.5" />

                <SvgText x="50" y="38.5" fill="#FFFFFF" fontSize="2.7" fontWeight="bold" textAnchor="middle">
                  WK
                </SvgText>
                <SvgText x="50" y="63.5" fill="#FFFFFF" fontSize="2.7" fontWeight="bold" textAnchor="middle">
                  BOWLER
                </SvgText>
                <SvgText
                  x={battingHand === 'left' ? 84 : 16}
                  y="9"
                  fill="#DCFCE7"
                  fontSize="2.8"
                  fontWeight="bold"
                  textAnchor="middle"
                >
                  OFF SIDE
                </SvgText>
                <SvgText
                  x={battingHand === 'left' ? 16 : 84}
                  y="9"
                  fill="#DCFCE7"
                  fontSize="2.8"
                  fontWeight="bold"
                  textAnchor="middle"
                >
                  LEG SIDE
                </SvgText>

                {/* Shot line preview */}
                {selected && (
                  <Line
                    x1="50"
                    y1="43"
                    x2={selected.x}
                    y2={selected.y}
                    stroke="#FACC15"
                    strokeWidth="1.2"
                    strokeDasharray="2,1"
                  />
                )}
              </Svg>

              {/* Big interactive touch targets over SVG */}
              {zones.map((z) => {
                const isSel = selected?.id === z.id;
                const leftPx = (z.x / 100) * mapSize - 16;
                const topPx = (z.y / 100) * mapSize - 16;
                return (
                  <Pressable
                    key={z.id}
                    onPress={() => handleTap(z)}
                    style={[
                      styles.zoneHitbox,
                      { left: leftPx, top: topPx },
                    ]}
                  >
                    <View
                      style={[
                        styles.zoneDot,
                        z.major && styles.zoneDotMajor,
                        isSel && styles.zoneDotSelected,
                      ]}
                    />
                    {z.major && (
                      <Text numberOfLines={1} style={[styles.zoneLabel, isSel && styles.zoneLabelSelected]}>
                        {z.label}
                      </Text>
                    )}
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={styles.selectedBar}>
            <Text style={styles.selectedText}>
              {selected ? `Zone: ${selected.label}` : 'Tap any dot on the ground where the ball traveled'}
            </Text>
          </View>

          <View style={styles.actionsRow}>
            <TouchableOpacity style={styles.undoBtn} onPress={onUndoRun}>
              <Text style={styles.undoBtnText}>Undo Run</Text>
            </TouchableOpacity>
            {selected ? (
              <TouchableOpacity style={styles.undoZoneBtn} onPress={handleUndoOutfield}>
                <Text style={styles.undoZoneBtnText}>Clear Tap</Text>
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity
              style={[styles.confirmBtn, !selected && { opacity: 0.45 }]}
              disabled={!selected}
              onPress={handleConfirm}
            >
              <Text style={styles.confirmBtnText}>Confirm Shot</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.78)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 12,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: Colors.scorerCard,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: Colors.scorerBorder,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  title: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  subtitle: {
    color: Colors.scorerMuted,
    fontSize: 12,
    marginTop: 2,
  },
  handPill: {
    backgroundColor: Colors.cbGreen,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  handPillText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  zoneHitbox: {
    position: 'absolute',
    width: 32,
    height: 32,
    justifyContent: 'center',
    alignItems: 'center',
  },
  zoneDot: {
    width: 11,
    height: 11,
    borderRadius: 6,
    backgroundColor: '#F59E0B',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  zoneDotMajor: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: '#EF4444',
  },
  zoneDotSelected: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#FACC15',
    borderColor: '#111827',
    borderWidth: 2,
  },
  zoneLabel: {
    position: 'absolute',
    top: 21,
    color: '#FFFFFF',
    fontSize: 8.5,
    fontWeight: '700',
    textShadowColor: 'rgba(0,0,0,0.9)',
    textShadowRadius: 3,
    width: 76,
    textAlign: 'center',
  },
  zoneLabelSelected: {
    color: '#FACC15',
    fontSize: 9.5,
  },
  selectedBar: {
    backgroundColor: '#0D0F12',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    marginTop: 4,
    marginBottom: 10,
  },
  selectedText: {
    color: '#E5E7EB',
    fontSize: 13,
    textAlign: 'center',
    fontWeight: '600',
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  undoBtn: {
    flex: 1,
    backgroundColor: '#7F1D1D',
    paddingVertical: 11,
    borderRadius: 10,
    alignItems: 'center',
  },
  undoBtnText: {
    color: '#FEE2E2',
    fontWeight: '700',
    fontSize: 13,
  },
  undoZoneBtn: {
    flex: 1,
    backgroundColor: '#374151',
    paddingVertical: 11,
    borderRadius: 10,
    alignItems: 'center',
  },
  undoZoneBtnText: {
    color: '#F3F4F6',
    fontWeight: '700',
    fontSize: 13,
  },
  confirmBtn: {
    flex: 1.4,
    backgroundColor: Colors.cbGreen,
    paddingVertical: 11,
    borderRadius: 10,
    alignItems: 'center',
  },
  confirmBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13,
  },
});
