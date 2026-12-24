import { brand } from '@freight/brand';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { auth } from '@/lib/api';
import { app, changeLanguage, useAction, useSession, words } from '@/lib/app';
import { both } from '@/lib/i18n';
import { Button, c, Card, Input, Note, Screen, T } from './index';

const t = words(both({
  en: { sign_in: 'Sign in', phone: 'Phone or email', password: 'Password', next: 'Continue', code: '6-digit code', code_sent: 'We sent a code to your phone. It works for 2 minutes.', other: 'Use another account', local: 'Test mode: nothing is really sent. Your code is {code}.', language: 'العربية' },
  ar: { sign_in: 'تسجيل الدخول', phone: 'الجوال أو البريد الإلكتروني', password: 'كلمة المرور', next: 'متابعة', code: 'رمز من 6 أرقام', code_sent: 'أرسلنا رمزا إلى جوالك. صالح لمدة دقيقتين.', other: 'استخدم حسابا آخر', local: 'وضع التجربة: لا يرسل شيء فعليا. رمزك هو {code}.', language: 'English' },
}));
const digits = (v: string) => v.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660));
export const Mark = ({ size = 40 }: { size?: number }) => <Svg viewBox="0 0 34 34" width={size} height={size}><Circle cx={17} cy={17} r={17} fill={c.accent} /><Path d="M9 23C14 23 12 12 17 12S20 23 25 11" fill="none" stroke={c.onAccent} strokeWidth={3.4} strokeLinecap="round" /></Svg>;
export function LoginScreen() {
  const { reload } = useSession(), [login, setLogin] = useState(''), [password, setPassword] = useState(''), [challenge, setChallenge] = useState<string | null>(null), [code, setCode] = useState(''), [local, setLocal] = useState<string | null>(null);
  const first = useAction(async () => { setChallenge((await auth.login(digits(login).trim(), password)).challengeId); setCode(''); setLocal(__DEV__ ? await auth.localCode(digits(login).trim()) : null); });
  const second = useAction(async (v: string) => { await auth.verify(challenge!, v); await reload(); router.replace('/'); });
  useEffect(() => { if (code.length === 6) void second.go(code); }, [code]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Screen end={<Button small look="sheet" onPress={() => changeLanguage(app.locale === 'ar' ? 'en' : 'ar')}>{t('language')}</Button>} title={<View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}><Mark size={36} /><T size="heading" weight="bold">{brand.name[app.locale]}</T></View>}>
      <Card style={{ gap: 16, marginTop: 24 }}>
        <T size="page" weight="medium">{t('sign_in')}</T>
        {!challenge ? <><Input label={t('phone')} value={login} onChange={setLogin} ltr autoCapitalize="none" autoCorrect={false} autoComplete="username" /><Input label={t('password')} value={password} onChange={setPassword} ltr secureTextEntry autoComplete="current-password" onSubmitEditing={() => { void first.go(); }} />{first.error && <Note kind="bad">{first.error}</Note>}<Button look="main" busy={first.busy} disabled={!login.trim() || !password} onPress={() => { void first.go(); }}>{t('next')}</Button></>
          : <><T color={c.inkSoft}>{t('code_sent')}</T>{local && <Note>{t('local', { code: local })}</Note>}<Input label={t('code')} value={code} onChange={(v) => setCode(digits(v).replace(/\D/g, '').slice(0, 6))} ltr keyboardType="number-pad" autoComplete="one-time-code" textContentType="oneTimeCode" autoFocus />{second.error && <Note kind="bad">{second.error}</Note>}<Button look="main" busy={second.busy} disabled={code.length < 6} onPress={() => { void second.go(code); }}>{t('sign_in')}</Button><Button look="plain" onPress={() => setChallenge(null)}>{t('other')}</Button></>}
      </Card>
    </Screen>);
}
