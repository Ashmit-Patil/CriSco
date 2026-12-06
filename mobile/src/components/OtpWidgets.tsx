import React from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { cleanInputStyle, Colors } from '../theme/colors';
import { VerifySealEmblem } from './CriScoIcons';

export type VerificationMode = 'otp' | 'link';

/** Returns a concise status message describing where the user should find their verification email. */
export function getVerifySubtitle(mode: VerificationMode, deliveredLive: boolean): string {
  if (!deliveredLive) {
    return 'Dev mode active: check your server console log or configure Firebase/SMTP in server/.env.';
  }
  if (mode === 'link') {
    return 'Open the verification link sent to your inbox (check Spam if not visible).';
  }
  return 'Enter the 6-digit verification code sent to your Email inbox.';
}

interface OtpCodeInputProps {
  value: string;
  onChangeText: (text: string) => void;
}

interface VerificationStepInputProps {
  mode: VerificationMode;
  maskedTarget: string;
  otpCode: string;
  onChangeOtp: (text: string) => void;
}

/** Renders either the Email OTP code entry input or the Firebase email verification link card. */
export function VerificationStepInput({
  mode,
  maskedTarget,
  otpCode,
  onChangeOtp,
}: VerificationStepInputProps) {
  if (mode === 'link') {
    return (
      <View style={styles.linkCard}>
        <VerifySealEmblem size={44} />
        <View style={{ flex: 1 }}>
          <Text style={styles.linkTitle}>Check {maskedTarget}</Text>
          <Text style={styles.linkBody}>
            Tap the verification link inside your email, then return here and press Continue below.
          </Text>
        </View>
      </View>
    );
  }

  return (
    <>
      <Text style={styles.fieldLabel}>Verification Code (OTP)</Text>
      <OtpCodeInput value={otpCode} onChangeText={onChangeOtp} />
    </>
  );
}

/** Numeric OTP entry field styled to match CriSco auth sheets. */
export function OtpCodeInput({ value, onChangeText }: OtpCodeInputProps) {
  return (
    <View style={styles.otpBox}>
      <Ionicons name="keypad-outline" size={18} color={Colors.cbTextMuted} />
      <TextInput
        style={[styles.otpInput, cleanInputStyle]}
        placeholder="• • • • • •"
        placeholderTextColor="#94A3B8"
        keyboardType="number-pad"
        maxLength={8}
        value={value}
        onChangeText={(txt) => onChangeText(txt.replace(/\D/g, '').slice(0, 8))}
        autoFocus
      />
    </View>
  );
}

interface OtpResendBarProps {
  cooldown: number;
  mode: VerificationMode;
  resending: boolean;
  onResend: () => void;
}

/** Displays countdown timer and one-tap email resend control. */
export function OtpResendBar({ cooldown, mode, resending, onResend }: OtpResendBarProps) {
  const actionLabel = mode === 'link' ? 'Resend Verification Link' : 'Resend Code';

  return (
    <View style={styles.resendWrap}>
      {cooldown > 0 ? (
        <Text style={styles.cooldownText}>Resend available in {cooldown}s</Text>
      ) : (
        <TouchableOpacity onPress={onResend} disabled={resending} hitSlop={8}>
          <Text style={styles.resendLink}>{resending ? 'Sending...' : actionLabel}</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  otpBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#003839',
    borderRadius: 14,
    paddingHorizontal: 16,
    height: 54,
  },
  otpInput: {
    flex: 1,
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: 8,
    color: '#0F172A',
    textAlign: 'center',
  },
  resendWrap: {
    marginTop: 14,
    alignItems: 'center',
  },
  cooldownText: {
    fontSize: 12.5,
    color: '#64748B',
    fontWeight: '600',
  },
  resendLink: {
    fontSize: 13,
    fontWeight: '800',
    color: '#003839',
  },
  fieldLabel: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#1E293B',
    marginTop: 12,
    marginBottom: 5,
  },
  linkCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#003839',
    borderRadius: 14,
    padding: 14,
    marginTop: 12,
  },
  linkIconWrap: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#ECFDF5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  linkTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#003839',
  },
  linkBody: {
    fontSize: 12.5,
    color: '#475569',
    marginTop: 3,
    lineHeight: 17,
  },
});
