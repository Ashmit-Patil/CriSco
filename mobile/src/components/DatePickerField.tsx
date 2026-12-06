import React, { useMemo, useState } from 'react';
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '../theme/colors';

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

function parseIsoDate(iso: string): { year: number; month: number; day: number } {
  const m = iso?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) {
    return { year: Number(m[1]), month: Number(m[2]) - 1, day: Number(m[3]) };
  }
  return { year: 2000, month: 0, day: 1 };
}

function formatDisplayDate(iso: string): string {
  if (!iso) return 'Select Date of Birth';
  const { year, month, day } = parseIsoDate(iso);
  return `${String(day).padStart(2, '0')} ${MONTHS[month].slice(0, 3)} ${year}`;
}

export function DatePickerField({
  value,
  onChange,
  placeholder = 'Select Date of Birth',
}: {
  value: string;
  onChange: (isoDate: string) => void;
  placeholder?: string;
}) {
  const initial = parseIsoDate(value || '2000-01-01');
  const [open, setOpen] = useState(false);
  const [viewYear, setViewYear] = useState(initial.year);
  const [viewMonth, setViewMonth] = useState(initial.month);
  const [pickedDay, setPickedDay] = useState(initial.day);
  const [pickedMonth, setPickedMonth] = useState(initial.month);
  const [pickedYear, setPickedYear] = useState(initial.year);
  const [yearMode, setYearMode] = useState(false);

  const currentYear = new Date().getFullYear();
  const years = useMemo(() => {
    const arr: number[] = [];
    for (let y = currentYear; y >= 1945; y--) arr.push(y);
    return arr;
  }, [currentYear]);

  const calendarCells = useMemo(() => {
    const firstDow = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: (number | null)[] = [];
    for (let i = 0; i < firstDow; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(d);
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [viewYear, viewMonth]);

  const openModal = () => {
    const cur = parseIsoDate(value || '2000-01-01');
    setViewYear(cur.year);
    setViewMonth(cur.month);
    setPickedYear(cur.year);
    setPickedMonth(cur.month);
    setPickedDay(cur.day);
    setYearMode(false);
    setOpen(true);
  };

  const prevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const confirmDate = () => {
    const iso = `${pickedYear}-${String(pickedMonth + 1).padStart(2, '0')}-${String(pickedDay).padStart(2, '0')}`;
    onChange(iso);
    setOpen(false);
  };

  return (
    <>
      <TouchableOpacity style={styles.fieldBtn} onPress={openModal} activeOpacity={0.75}>
        <Text style={[styles.fieldText, !value && { color: Colors.cbTextMuted }]}>
          {value ? formatDisplayDate(value) : placeholder}
        </Text>
        <Ionicons name="calendar-outline" size={19} color={Colors.cbGreen} />
      </TouchableOpacity>

      <Modal visible={open} transparent animationType="fade">
        <View style={styles.overlay}>
          <View style={styles.calCard}>
            <View style={styles.calHeader}>
              <TouchableOpacity
                onPress={() => setYearMode(!yearMode)}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
              >
                <Text style={styles.calHeaderYear}>{pickedYear}</Text>
                <Ionicons name={yearMode ? 'chevron-up' : 'chevron-down'} size={15} color="#A7F3D0" />
              </TouchableOpacity>
              <Text style={styles.calHeaderDate}>
                {String(pickedDay).padStart(2, '0')} {MONTHS[pickedMonth].slice(0, 3)} {pickedYear}
              </Text>
            </View>

            {yearMode ? (
              <ScrollView style={{ maxHeight: 280 }} contentContainerStyle={styles.yearGrid}>
                {years.map((y) => {
                  const active = y === viewYear;
                  return (
                    <TouchableOpacity
                      key={y}
                      style={[styles.yearCell, active && styles.yearCellActive]}
                      onPress={() => {
                        setViewYear(y);
                        setPickedYear(y);
                        setYearMode(false);
                      }}
                    >
                      <Text style={[styles.yearText, active && styles.yearTextActive]}>{y}</Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            ) : (
              <View style={styles.calBody}>
                {/* Month navigation */}
                <View style={styles.monthRow}>
                  <TouchableOpacity onPress={prevMonth} style={styles.navBtn}>
                    <Ionicons name="chevron-back" size={20} color={Colors.cbText} />
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => setYearMode(true)}>
                    <Text style={styles.monthLabel}>
                      {MONTHS[viewMonth]} {viewYear}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={nextMonth} style={styles.navBtn}>
                    <Ionicons name="chevron-forward" size={20} color={Colors.cbText} />
                  </TouchableOpacity>
                </View>

                {/* Weekday headings */}
                <View style={styles.weekRow}>
                  {WEEKDAYS.map((w) => (
                    <Text key={w} style={styles.weekText}>
                      {w}
                    </Text>
                  ))}
                </View>

                {/* Day grid */}
                <View style={styles.daysGrid}>
                  {calendarCells.map((d, idx) => {
                    const isSelected =
                      d !== null &&
                      d === pickedDay &&
                      viewMonth === pickedMonth &&
                      viewYear === pickedYear;
                    return (
                      <TouchableOpacity
                        key={idx}
                        disabled={d === null}
                        style={[styles.dayCell, isSelected && styles.dayCellSelected]}
                        onPress={() => {
                          if (d === null) return;
                          setPickedDay(d);
                          setPickedMonth(viewMonth);
                          setPickedYear(viewYear);
                        }}
                      >
                        <Text style={[styles.dayText, isSelected && styles.dayTextSelected]}>
                          {d !== null ? String(d) : ''}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            )}

            <View style={styles.footerRow}>
              <TouchableOpacity style={styles.footerBtn} onPress={() => setOpen(false)}>
                <Text style={styles.cancelText}>CANCEL</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.footerBtn} onPress={confirmDate}>
                <Text style={styles.okText}>OK</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  fieldBtn: {
    borderWidth: 1,
    borderColor: Colors.cbBorder,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: '#FAFAFA',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  fieldText: { fontSize: 14, color: Colors.cbText },
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 18,
  },
  calCard: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    overflow: 'hidden',
  },
  calHeader: {
    backgroundColor: Colors.cbGreen,
    paddingHorizontal: 18,
    paddingVertical: 14,
  },
  calHeaderYear: { color: '#CCFBF1', fontSize: 14, fontWeight: '700' },
  calHeaderDate: { color: '#FFFFFF', fontSize: 22, fontWeight: '800', marginTop: 2 },
  calBody: { padding: 14 },
  monthRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  navBtn: { padding: 6 },
  monthLabel: { fontSize: 14.5, fontWeight: '700', color: Colors.cbText },
  weekRow: { flexDirection: 'row', marginBottom: 6 },
  weekText: {
    flex: 1,
    textAlign: 'center',
    fontSize: 11.5,
    fontWeight: '700',
    color: Colors.cbTextMuted,
  },
  daysGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  dayCell: {
    width: '14.285%',
    aspectRatio: 1,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 20,
  },
  dayCellSelected: { backgroundColor: Colors.cbGreen },
  dayText: { fontSize: 13, color: Colors.cbText, fontWeight: '600' },
  dayTextSelected: { color: '#FFFFFF', fontWeight: '800' },
  yearGrid: { flexDirection: 'row', flexWrap: 'wrap', padding: 12, gap: 6 },
  yearCell: {
    width: '23%',
    paddingVertical: 9,
    borderRadius: 8,
    alignItems: 'center',
    backgroundColor: '#F3F4F6',
  },
  yearCellActive: { backgroundColor: Colors.cbGreen },
  yearText: { fontSize: 13, fontWeight: '700', color: Colors.cbText },
  yearTextActive: { color: '#FFFFFF' },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    paddingHorizontal: 14,
    paddingBottom: 12,
    gap: 12,
  },
  footerBtn: { paddingHorizontal: 12, paddingVertical: 8 },
  cancelText: { color: Colors.cbTextMuted, fontWeight: '800', fontSize: 13 },
  okText: { color: Colors.cbGreen, fontWeight: '800', fontSize: 13 },
});
