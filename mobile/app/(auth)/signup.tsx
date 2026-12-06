import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SvgXml } from 'react-native-svg';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { cleanInputStyle, Colors } from '../../src/theme/colors';
import { apiRequest } from '../../src/services/api';
import { useAuth } from '../../src/context/AuthContext';
import { DatePickerField } from '../../src/components/DatePickerField';
import {
  getVerifySubtitle,
  OtpResendBar,
  VerificationStepInput,
  type VerificationMode,
} from '../../src/components/OtpWidgets';

export default function SignupScreen() {
  const router = useRouter();
  const { redirect } = useLocalSearchParams<{ redirect?: string }>();
  const { loginWithToken } = useAuth();

  const [step, setStep] = useState<'form' | 'verify'>('form');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [dob, setDob] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPass, setShowPass] = useState(false);

  const [captchaId, setCaptchaId] = useState('');
  const [captchaSvg, setCaptchaSvg] = useState('');
  const [captchaAnswer, setCaptchaAnswer] = useState('');

  const [otpId, setOtpId] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [verificationMode, setVerificationMode] = useState<VerificationMode>('link');
  const [maskedTarget, setMaskedTarget] = useState('');
  const [deliveredLive, setDeliveredLive] = useState(true);
  const [cooldown, setCooldown] = useState(0);
  const [resending, setResending] = useState(false);

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const loadCaptcha = async () => {
    try {
      const res = await apiRequest('/api/auth/captcha');
      setCaptchaId(res.captchaId);
      setCaptchaSvg(res.svg);
      setCaptchaAnswer('');
    } catch {
      setErrorMsg('Unable to connect to server');
    }
  };

  useEffect(() => {
    loadCaptcha();
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const handleSendVerification = async () => {
    setErrorMsg('');
    if (!email.trim() || !username.trim() || !dob || !password || !confirmPassword || !captchaAnswer.trim()) {
      setErrorMsg('Email ID, username, Date of Birth, password, and CAPTCHA are required.');
      return;
    }
    if (password.length < 6) {
      setErrorMsg('Password must be at least 6 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest('/api/auth/signup/init', {
        method: 'POST',
        body: {
          email: email.trim(),
          username: username.trim(),
          dob,
          password,
          confirmPassword,
          captchaId,
          captchaAnswer: captchaAnswer.trim(),
        },
      });
      setOtpId(res.otpId);
      setOtpCode('');
      setVerificationMode(res.verificationMode === 'link' ? 'link' : 'otp');
      setMaskedTarget(res.maskedTarget || email.trim());
      setDeliveredLive(Boolean(res.delivered));
      setCooldown(Number(res.cooldownSeconds || 30));
      setStep('verify');
    } catch (err: any) {
      setErrorMsg(err.message || 'Unable to send verification email');
      loadCaptcha();
    } finally {
      setLoading(false);
    }
  };

  const handleCompleteSignup = async () => {
    setErrorMsg('');
    if (verificationMode === 'otp' && !/^\d{4,8}$/.test(otpCode.trim())) {
      setErrorMsg('Please enter the verification OTP sent to your email.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest('/api/auth/signup/verify-otp', {
        method: 'POST',
        body: { otpId, otp: verificationMode === 'otp' ? otpCode.trim() : '' },
      });
      await loginWithToken(res.token, res.user);
      Alert.alert('Welcome to CriSco!', 'Email verified and account created.');
      router.replace((redirect || '/(tabs)') as any);
    } catch (err: any) {
      setErrorMsg(err.message || 'Email verification failed');
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    setErrorMsg('');
    setResending(true);
    try {
      const res = await apiRequest('/api/auth/signup/resend', {
        method: 'POST',
        body: { otpId },
      });
      setOtpId(res.otpId);
      setVerificationMode(res.verificationMode === 'link' ? 'link' : 'otp');
      setMaskedTarget(res.maskedTarget || maskedTarget);
      setDeliveredLive(Boolean(res.delivered));
      setCooldown(Number(res.cooldownSeconds || 30));
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to resend verification email');
    } finally {
      setResending(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.hero}>
          <Image
            source={require('../../assets/splash-icon.png')}
            style={styles.logo}
            resizeMode="contain"
          />
          <Text style={styles.heroTitle}>
            {step === 'form' ? 'Create Account' : 'Verify Email'}
          </Text>
          <Text style={styles.heroSub}>
            {step === 'form'
              ? 'Build your verified CriSco cricket profile'
              : verificationMode === 'link'
              ? 'Tap the link in your email to unlock your profile'
              : 'Enter the verification code sent to your inbox'}
          </Text>
        </View>

        <View style={styles.sheetWrap}>
          <View style={styles.card}>
            {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}

            {step === 'form' ? (
              <>
                <Text style={styles.label}>Email ID</Text>
                <View style={styles.inputRow}>
                  <Ionicons name="mail-outline" size={18} color={Colors.cbTextMuted} />
                  <TextInput
                    style={[styles.inputInner, cleanInputStyle]}
                    placeholder="you@example.com"
                    placeholderTextColor="#94A3B8"
                    keyboardType="email-address"
                    autoCapitalize="none"
                    value={email}
                    onChangeText={setEmail}
                  />
                </View>

                <Text style={styles.label}>Player Name / Username</Text>
                <View style={styles.inputRow}>
                  <Ionicons name="person-outline" size={18} color={Colors.cbTextMuted} />
                  <TextInput
                    style={[styles.inputInner, cleanInputStyle]}
                    placeholder="e.g. Virat Kohli"
                    placeholderTextColor="#94A3B8"
                    value={username}
                    onChangeText={setUsername}
                  />
                </View>

                <Text style={styles.label}>Date of Birth</Text>
                <DatePickerField value={dob} onChange={setDob} placeholder="Select Date of Birth" />

                <Text style={styles.label}>Password</Text>
                <View style={styles.inputRow}>
                  <Ionicons name="lock-closed-outline" size={18} color={Colors.cbTextMuted} />
                  <TextInput
                    style={[styles.inputInner, cleanInputStyle]}
                    placeholder="Minimum 6 characters"
                    placeholderTextColor="#94A3B8"
                    secureTextEntry={!showPass}
                    value={password}
                    onChangeText={setPassword}
                  />
                  <TouchableOpacity onPress={() => setShowPass(!showPass)} hitSlop={8}>
                    <Ionicons
                      name={showPass ? 'eye-off-outline' : 'eye-outline'}
                      size={19}
                      color={Colors.cbTextMuted}
                    />
                  </TouchableOpacity>
                </View>

                <Text style={styles.label}>Confirm Password</Text>
                <View style={styles.inputRow}>
                  <Ionicons name="shield-checkmark-outline" size={18} color={Colors.cbTextMuted} />
                  <TextInput
                    style={[styles.inputInner, cleanInputStyle]}
                    placeholder="Confirm your password"
                    placeholderTextColor="#94A3B8"
                    secureTextEntry={!showPass}
                    value={confirmPassword}
                    onChangeText={setConfirmPassword}
                  />
                </View>

                <Text style={styles.label}>Security Check</Text>
                <View style={styles.captchaRow}>
                  <View style={styles.captchaBox}>
                    {captchaSvg ? (
                      <SvgXml xml={captchaSvg} width={170} height={48} />
                    ) : (
                      <Text style={styles.captchaLoading}>Loading...</Text>
                    )}
                  </View>
                  <TouchableOpacity style={styles.refreshBtn} onPress={loadCaptcha}>
                    <Ionicons name="refresh" size={16} color={Colors.cbGreenDark} />
                    <Text style={styles.refreshText}>Refresh</Text>
                  </TouchableOpacity>
                </View>
                <View style={styles.inputRow}>
                  <Ionicons name="key-outline" size={18} color={Colors.cbTextMuted} />
                  <TextInput
                    style={[styles.inputInner, cleanInputStyle]}
                    placeholder="Type characters above"
                    placeholderTextColor="#94A3B8"
                    autoCapitalize="characters"
                    value={captchaAnswer}
                    onChangeText={setCaptchaAnswer}
                  />
                </View>

                <TouchableOpacity
                  style={styles.primaryBtn}
                  activeOpacity={0.86}
                  onPress={handleSendVerification}
                  disabled={loading}
                >
                  {loading ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.primaryBtnText}>Send Verification Email</Text>
                  )}
                </TouchableOpacity>
              </>
            ) : (
              <>
                <View style={styles.verifyBanner}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.verifyTitle}>Sent to {maskedTarget}</Text>
                    <Text style={styles.verifySub}>
                      {getVerifySubtitle(verificationMode, deliveredLive)}
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => {
                      setStep('form');
                      setErrorMsg('');
                      loadCaptcha();
                    }}
                    hitSlop={8}
                  >
                    <Text style={styles.editTargetText}>Edit</Text>
                  </TouchableOpacity>
                </View>

                <VerificationStepInput
                  mode={verificationMode}
                  maskedTarget={maskedTarget}
                  otpCode={otpCode}
                  onChangeOtp={setOtpCode}
                />

                <OtpResendBar
                  cooldown={cooldown}
                  mode={verificationMode}
                  resending={resending}
                  onResend={handleResend}
                />

                <TouchableOpacity
                  style={styles.primaryBtn}
                  activeOpacity={0.86}
                  onPress={handleCompleteSignup}
                  disabled={loading}
                >
                  {loading ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.primaryBtnText}>
                      {verificationMode === 'link'
                        ? 'I Verified My Email → Create Account'
                        : 'Verify & Create Account'}
                    </Text>
                  )}
                </TouchableOpacity>
              </>
            )}

            <View style={styles.footerRow}>
              <Text style={styles.footerMuted}>Already have an account? </Text>
              <TouchableOpacity
                onPress={() =>
                  router.replace(
                    redirect
                      ? ({ pathname: '/(auth)/login', params: { redirect } } as any)
                      : '/(auth)/login'
                  )
                }
              >
                <Text style={styles.footerLink}>Sign In</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#003839' },
  scroll: { flexGrow: 1, justifyContent: 'space-between' },
  hero: {
    alignItems: 'center',
    paddingTop: 4,
    paddingBottom: 22,
    paddingHorizontal: 24,
  },
  logo: { width: 64, height: 64, marginBottom: 8 },
  heroTitle: { color: '#FFFFFF', fontSize: 24, fontWeight: '900', letterSpacing: 0.3 },
  heroSub: { color: '#99F6E4', fontSize: 13, marginTop: 3, textAlign: 'center' },
  sheetWrap: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 20,
    paddingBottom: 36,
    alignItems: 'center',
  },
  card: {
    width: '100%',
    maxWidth: 420,
  },
  label: { fontSize: 12.5, fontWeight: '700', color: '#1E293B', marginTop: 12, marginBottom: 5 },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    paddingHorizontal: 14,
    height: 48,
  },
  inputInner: { flex: 1, fontSize: 14.5, color: '#0F172A' },
  captchaRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 8 },
  captchaBox: {
    width: 170,
    height: 48,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
  },
  captchaLoading: { fontSize: 12, color: '#94A3B8', fontWeight: '600' },
  refreshBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: Colors.cbGreenLight,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: 10,
  },
  refreshText: { color: Colors.cbGreenDark, fontWeight: '700', fontSize: 12.5 },
  verifyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: 14,
    padding: 14,
    marginBottom: 8,
  },
  verifyTitle: { fontSize: 14, fontWeight: '800', color: '#003839' },
  verifySub: { fontSize: 12, color: '#065F46', marginTop: 2, lineHeight: 17 },
  editTargetText: { fontSize: 13, fontWeight: '800', color: Colors.cbGreen },
  primaryBtn: {
    backgroundColor: '#003839',
    borderRadius: 26,
    height: 52,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 22,
    shadowColor: '#003839',
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 3,
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 15.5, fontWeight: '800', letterSpacing: 0.3 },
  footerRow: { flexDirection: 'row', justifyContent: 'center', marginTop: 18 },
  footerMuted: { color: '#64748B', fontSize: 13.5 },
  footerLink: { color: Colors.cbGreen, fontWeight: '800', fontSize: 13.5 },
  errorText: {
    backgroundColor: '#FEE2E2',
    color: '#B91C1C',
    padding: 10,
    borderRadius: 10,
    fontSize: 12.5,
    marginBottom: 8,
  },
});
