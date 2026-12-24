import { router } from 'expo-router';
import { View } from 'react-native';
import { api } from '@/lib/api';
import { app, useAction } from '@/lib/app';
import { goBack } from '@/lib/back';
import { fill } from '@/lib/i18n';
import { Button, c, Card, Note, Row, Screen, T } from '@/ui';
import { Pages, usePages } from './parts';
import { news, t } from './words';

export function Notifications() {
  const pages = usePages('/notifications'), unread = pages.items.filter((n) => !n.readAt).map((n) => n.id);
  const read = useAction(async (ids: number[]) => { await api.post('/notifications/read', { ids }); await pages.reload(); });
  const text = (type: string, data: unknown) => { const all = news[app.locale]; return fill(all[type as keyof typeof all] ?? all.other, app.locale, data as Record<string, string>); };
  return (
    <Screen title={t('notifications')} onBack={() => goBack()} scroll={false}
      action={unread.length > 0 && <Button busy={read.busy} onPress={() => { void read.go(unread.slice(0, 100)); }}>{t('read_all')}</Button>}>
      <Pages pages={pages} empty={t('no_news')} id={(n) => String(n.id)} head={read.error ? <Note kind="bad">{read.error}</Note> : null} render={(n) => (
        <Card pad={false}>
          <Row first title={<T weight={n.readAt ? 'regular' : 'medium'}>{text(n.type, n.data)}</T>}
            sub={<View style={{ flexDirection: 'row', gap: 8 }}><T size="small" color={c.inkSoft}>{app.f.when(n.createdAt)}</T>{!n.readAt && <T size="small" weight="bold" color={c.accent}>{t('unread')}</T>}</View>}
            onPress={() => { if (!n.readAt) void read.go([n.id]); if (n.entity === 'order' && n.entityId) router.push(`/orders/${n.entityId}`); }} />
        </Card>)} />
    </Screen>);
}
