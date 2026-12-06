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
import {
  getVerifySubtitle,
  OtpResendBar,
  VerificationStepInput,
  type VerificationMode,
} from '../../src/components/OtpWidgets';

type AuthMode = 'login' | 'forgot_init' | 'forgot_verify';

export default function LoginScreen() {
  const router = useRouter();
  const { redirect } = useLocalSearchParams<{ redirect?: string }>();
  const { loginWithToken } = useAuth();

  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);

  const [captchaId, setCaptchaId] = useState('');
  const [captchaSvg, setCaptchaSvg] = useState('');
  const [captchaAnswer, setCaptchaAnswer] = useState('');

  const [otpId, setOtpId] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [verificationMode, setVerificationMode] = useState<VerificationMode>('link');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [maskedTarget, setMaskedTarget] = useState('');
  const [deliveredLive, setDeliveredLive] = useState(true);
  const [cooldown, setCooldown] = useState(0);
  const [resending, setResending] = useState(false);

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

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
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const handleLogin = async () => {
    setErrorMsg('');
    setInfoMsg('');
    if (!email.trim() || !password) {
      setErrorMsg('Please enter both Email ID and password.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: { email: email.trim(), password },
      });
      await loginWithToken(res.token, res.user);
      router.replace((redirect || '/(tabs)') as any);
    } catch (err: any) {
      setErrorMsg(err.message || 'Sign in failed');
      Alert.alert('Sign In Error', err.message || 'Sign in failed');
    } finally {
      setLoading(false);
    }
  };

  const openForgotPassword = () => {
    setErrorMsg('');
    setInfoMsg('');
    setMode('forgot_init');
    loadCaptcha();
  };

  const handleForgotInit = async () => {
    setErrorMsg('');
    if (!email.trim() || !captchaAnswer.trim()) {
      setErrorMsg('Please enter your Email ID and CAPTCHA.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest('/api/auth/forgot-password/init', {
        method: 'POST',
        body: {
          email: email.trim(),
          captchaId,
          captchaAnswer: captchaAnswer.trim(),
        },
      });
      setOtpId(res.otpId);
      setOtpCode('');
      setVerificationMode(res.verificationMode === 'link' ? 'link' : 'otp');
      setNewPassword('');
      setConfirmNewPassword('');
      setMaskedTarget(res.maskedTarget || email.trim());
      setDeliveredLive(Boolean(res.delivered));
      setCooldown(Number(res.cooldownSeconds || 30));
      setMode('forgot_verify');
    } catch (err: any) {
      setErrorMsg(err.message || 'Unable to initiate password reset');
      loadCaptcha();
    } finally {
      setLoading(false);
    }
  };

  const handleForgotResend = async () => {
    setErrorMsg('');
    setResending(true);
    try {
      const res = await apiRequest('/api/auth/forgot-password/resend', {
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

  const handleForgotVerify = async () => {
    setErrorMsg('');
    if (verificationMode === 'otp' && !/^\d{4,8}$/.test(otpCode.trim())) {
      setErrorMsg('Please enter the verification OTP sent to your email.');
      return;
    }
    if (newPassword.length < 6) {
      setErrorMsg('New password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest('/api/auth/forgot-password/verify', {
        method: 'POST',
        body: {
          otpId,
          otp: verificationMode === 'otp' ? otpCode.trim() : '',
          newPassword,
          confirmPassword: confirmNewPassword,
        },
      });
      setPassword('');
      setMode('login');
      setInfoMsg(res.message || 'Password updated. Please sign in.');
      Alert.alert('Password Updated', res.message || 'You can now sign in with your new password.');
    } catch (err: any) {
      setErrorMsg(err.message || 'Unable to reset password');
    } finally {
      setLoading(false);
    }
  };

  const heroTitle =
    mode === 'login' ? 'Welcome Back' : mode === 'forgot_init' ? 'Reset Password' : 'Verify & Reset';
  const heroSub =
    mode === 'login'
      ? 'Sign in to your CriSco locker'
      : mode === 'forgot_init'
      ? 'Verify your registered Email ID'
      : verificationMode === 'link'
      ? 'Click your verification link, then set a new password'
      : 'Enter the code sent to your inbox';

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
          <Text style={styles.heroTitle}>{heroTitle}</Text>
          <Text style={styles.heroSub}>{heroSub}</Text>
        </View>

        <View style={styles.sheetWrap}>
          <View style={styles.card}>
            {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}
            {infoMsg ? <Text style={styles.infoText}>{infoMsg}</Text> : null}

            {mode === 'login' ? (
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

                <Text style={styles.label}>Password</Text>
                <View style={styles.inputRow}>
                  <Ionicons name="lock-closed-outline" size={18} color={Colors.cbTextMuted} />
                  <TextInput
                    style={[styles.inputInner, cleanInputStyle]}
                    placeholder="Enter password"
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

                <TouchableOpacity style={styles.forgotLinkWrap} onPress={openForgotPassword} hitSlop={8}>
                  <Text style={styles.forgotLink}>Forgot Password?</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.primaryBtn}
                  activeOpacity={0.86}
                  onPress={handleLogin}
                  disabled={loading}
                >
                  {loading ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.primaryBtnText}>Sign In</Text>
                  )}
                </TouchableOpacity>
              </>
            ) : mode === 'forgot_init' ? (
              <>
                <Text style={styles.label}>Registered Email ID</Text>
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
                  onPress={handleForgotInit}
                  disabled={loading}
                >
                  {loading ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.primaryBtnText}>Send Reset Verification</Text>
                  )}
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.backToLogin}
                  onPress={() => {
                    setErrorMsg('');
                    setMode('login');
                  }}
                >
                  <Text style={styles.footerLink}>Back to Sign In</Text>
                </TouchableOpacity>
              </>
            ) : (
              <>
                <View style={styles.verifyBanner}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.verifyTitle}>
                      {verificationMode === 'link' ? `Link sent to ${maskedTarget}` : `OTP sent to ${maskedTarget}`}
                    </Text>
                    <Text style={styles.verifySub}>
                      {getVerifySubtitle(verificationMode, deliveredLive)}
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => {
                      setErrorMsg('');
                      setMode('forgot_init');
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
                  onResend={handleForgotResend}
                />

                <Text style={styles.label}>New Password</Text>
                <View style={styles.inputRow}>
                  <Ionicons name="lock-closed-outline" size={18} color={Colors.cbTextMuted} />
                  <TextInput
                    style={[styles.inputInner, cleanInputStyle]}
                    placeholder="Minimum 6 characters"
                    placeholderTextColor="#94A3B8"
                    secureTextEntry={!showPass}
                    value={newPassword}
                    onChangeText={setNewPassword}
                  />
                  <TouchableOpacity onPress={() => setShowPass(!showPass)} hitSlop={8}>
                    <Ionicons
                      name={showPass ? 'eye-off-outline' : 'eye-outline'}
                      size={19}
                      color={Colors.cbTextMuted}
                    />
                  </TouchableOpacity>
                </View>

                <Text style={styles.label}>Confirm New Password</Text>
                <View style={styles.inputRow}>
                  <Ionicons name="shield-checkmark-outline" size={18} color={Colors.cbTextMuted} />
                  <TextInput
                    style={[styles.inputInner, cleanInputStyle]}
                    placeholder="Confirm new password"
                    placeholderTextColor="#94A3B8"
                    secureTextEntry={!showPass}
                    value={confirmNewPassword}
                    onChangeText={setConfirmNewPassword}
                  />
                </View>

                <TouchableOpacity
                  style={styles.primaryBtn}
                  activeOpacity={0.86}
                  onPress={handleForgotVerify}
                  disabled={loading}
                >
                  {loading ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.primaryBtnText}>
                      {verificationMode === 'link'
                        ? 'I Verified My Email → Update Password'
                        : 'Update Password'}
                    </Text>
                  )}
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.backToLogin}
                  onPress={() => {
                    setErrorMsg('');
                    setMode('login');
                  }}
                >
                  <Text style={styles.footerLink}>Back to Sign In</Text>
                </TouchableOpacity>
              </>
            )}

            <View style={styles.footerRow}>
              <Text style={styles.footerMuted}>New to CriSco? </Text>
              <TouchableOpacity
                onPress={() =>
                  router.replace(
                    redirect
                      ? ({ pathname: '/(auth)/signup', params: { redirect } } as any)
                      : '/(auth)/signup'
                  )
                }
              >
                <Text style={styles.footerLink}>Create Account</Text>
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
    paddingTop: 12,
    paddingBottom: 28,
    paddingHorizontal: 24,
  },
  logo: { width: 76, height: 76, marginBottom: 10 },
  heroTitle: { color: '#FFFFFF', fontSize: 26, fontWeight: '900', letterSpacing: 0.4 },
  heroSub: { color: '#99F6E4', fontSize: 13.5, marginTop: 4, textAlign: 'center' },
  sheetWrap: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 22,
    alignItems: 'center',
  },
  card: {
    width: '100%',
    maxWidth: 420,
    paddingTop: 6,
  },
  label: { fontSize: 12.5, fontWeight: '700', color: '#1E293B', marginTop: 14, marginBottom: 6 },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    paddingHorizontal: 14,
    height: 50,
  },
  inputInner: { flex: 1, fontSize: 14.5, color: '#0F172A' },
  forgotLinkWrap: { alignSelf: 'flex-end', marginTop: 10 },
  forgotLink: { fontSize: 13, fontWeight: '700', color: Colors.cbGreen },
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
    marginTop: 24,
    shadowColor: '#003839',
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 3,
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 15.5, fontWeight: '800', letterSpacing: 0.3 },
  backToLogin: { alignItems: 'center', marginTop: 14 },
  footerRow: { flexDirection: 'row', justifyContent: 'center', marginTop: 22 },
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
  infoText: {
    backgroundColor: '#ECFDF5',
    color: '#065F46',
    padding: 10,
    borderRadius: 10,
    fontSize: 12.5,
    marginBottom: 8,
  },
});
