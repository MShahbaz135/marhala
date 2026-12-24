import { theme } from '@freight/brand';
import { Redirect, router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState, type ReactNode } from 'react';
import { FlatList, Linking, RefreshControl, View } from 'react-native';
import { api, ApiError, urlOf, type Answer, type Params, type Path } from '@/lib/api';
import { nameOf, useSession } from '@/lib/app';
import { Button, c, Card, Icon, Note, Screen, T } from '@/ui';
import { isCarrier } from './logic';
import { t } from './words';

export const call = (phone: string) => { void Linking.openURL(`tel:${phone}`); };
export const MenuButton = () => <Button small look="sheet" icon="menu" label={t('menu')} onPress={() => router.push('/menu')} />;

/** Carrier pages are for the people of an approved carrier. Everybody else is sent to the right place. */
export function CarrierOnly({ children }: { children: ReactNode }) {
  const { me } = useSession();
  if (!me) return <Redirect href="/login" />;
  return isCarrier(me.role) && me.company?.status === 'approved' ? children : <Redirect href="/" />;
}
export function UseWebsite() {
  const { me, signOut } = useSession();
  return (
    <Screen title={me?.fullName} sub={nameOf(me?.company)} action={<Button icon="exit" onPress={async () => { await signOut(); router.replace('/login'); }}>{t('sign_out')}</Button>}>
      <Card style={{ gap: 8 }}><T size="page" weight="medium">{t('use_web')}</T><T color={c.inkSoft}>{t('use_web_text')}</T></Card>
    </Screen>);
}
/** A failed reading, with the way to try again. */
export const Problem = ({ error, retry }: { error: ApiError | null | undefined; retry: () => unknown }) => error ? <Note kind="bad" action={<Button small look="sheet" onPress={() => { void retry(); }}>{t('retry')}</Button>}>{error.message}</Note> : null;
/** "Riyadh → Jeddah". The arrow turns round in Arabic. */
export function Way({ from, to, stops, size = 'lead' }: { from: string; to: string; stops?: number; size?: 'strong' | 'lead' | 'title' }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
      <T size={size} weight="medium" style={{ flexShrink: 1 }}>{from}</T><Icon name="next" size={16} color={c.inkSoft} />
      {!!stops && stops > 2 && <><T size="small" color={c.inkSoft}>+{stops - 2}</T><Icon name="next" size={16} color={c.inkSoft} /></>}
      <T size={size} weight="medium" style={{ flexShrink: 1 }}>{to}</T>
    </View>);
}
export function Fact({ label, children, ltr }: { label: string; children: ReactNode; ltr?: boolean }) {
  return <View style={{ gap: 2, flexBasis: '40%', flexGrow: 1 }}><T size="small" color={c.inkSoft}>{label}</T>{typeof children === 'string' ? <T weight="medium" ltr={ltr}>{children}</T> : children}</View>;
}
export const Facts = ({ children }: { children: ReactNode }) => <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>{children}</View>;
export const Pill = ({ text }: { text: string }) => <View style={{ paddingHorizontal: 10, paddingVertical: 2, borderRadius: theme.radius.pill, backgroundColor: c.warningSoft }}><T size="small" weight="medium" color={c.warning}>{text}</T></View>;

type Row<P extends Path> = Answer<P> extends { items: (infer I)[] } ? I : never;
/** A list that grows while the person scrolls. It is read again each time its screen comes to the front. */
export function usePages<P extends Path>(path: P, params: Params = {}) {
  const key = urlOf(path, params), turn = useRef(0), loading = useRef(false);
  const [state, set] = useState<{ key: string; items: Row<P>[]; next: string | null; error: ApiError | null }>({ key: '', items: [], next: null, error: null }), [busy, setBusy] = useState(false);
  const load = useCallback(async (cursor?: string) => {
    const mine = cursor ? turn.current : ++turn.current; loading.current = true;
    try {
      const r = await api.get(path, { ...params, limit: 20, cursor }) as unknown as { items: Row<P>[]; nextCursor: string | null };
      if (mine === turn.current) set((s) => ({ key, items: cursor ? [...s.items, ...r.items] : r.items, next: r.nextCursor, error: null }));
    } catch (e) { if (mine === turn.current) set((s) => ({ ...s, key, items: s.key === key ? s.items : [], error: e as ApiError })); } finally { if (mine === turn.current) loading.current = false; }
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  useFocusEffect(useCallback(() => { void load(); }, [load]));
  const here = state.key === key;
  return { items: here ? state.items : [], loaded: here, error: here ? state.error : null, busy, more: () => { if (here && state.next && !loading.current) void load(state.next); }, reload: () => load(), pull: async () => { setBusy(true); await load(); setBusy(false); } };
}
export function Pages<I>({ pages, head, empty, render, id }: { pages: { items: I[]; loaded: boolean; error: ApiError | null; busy: boolean; more: () => void; reload: () => unknown; pull: () => unknown }; head?: ReactNode; empty: ReactNode; render: (item: I) => React.ReactElement; id: (item: I) => string }) {
  return (
    <FlatList data={pages.items} keyExtractor={id} renderItem={({ item }) => render(item)} onEndReached={pages.more} onEndReachedThreshold={0.5} keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: 16, paddingTop: 4, gap: 12 }} refreshControl={<RefreshControl refreshing={pages.busy} onRefresh={() => { void pages.pull(); }} />}
      ListHeaderComponent={<View style={{ gap: 12 }}>{head}<Problem error={pages.error} retry={pages.reload} /></View>}
      ListEmptyComponent={pages.loaded && !pages.error ? <Card><T color={c.inkSoft}>{empty}</T></Card> : undefined} />);
}
