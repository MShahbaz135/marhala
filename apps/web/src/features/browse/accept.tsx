'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { refresh, useAction, useApp, useWords } from '@/lib/app';
import { Button, Confirm, Form, Panel, toast } from '@/ui';
import { CompanyField, type Chosen } from '@/ui-parts/for-company';
import { words } from './words';

/** Takes a booking for this carrier, after one question. */
export function Accept({ id, number, money, onGone }: { id: string; number: string; money: string; onGone: (message: string) => void }) {
  const { base } = useApp(), t = useWords(words), router = useRouter(), [asking, setAsking] = useState(false);
  const accept = async () => {
    try { await api.post('/bookings/{id}/accept', undefined, { id }); } catch (e) {
      // Another carrier was faster, or the time is over. The list is loaded again without it.
      if (!(e instanceof ApiError && ['already_taken', 'booking_closed', 'not_found'].includes(e.code))) throw e;
      onGone(`${number}: ${e.message}`); await refresh('/bookings'); return;
    }
    await refresh('/bookings', '/dashboard'); toast(t('accepted')); router.push(`${base}/bookings/${id}`);
  };
  return (
    <>
      <Button look="main" onClick={() => setAsking(true)}>{t('accept', { money })}</Button>
      <Confirm title={t('accept_title')} open={asking} onClose={() => setAsking(false)} action={t('accept_action')} onConfirm={accept}>{t('accept_text')}</Confirm>
    </>);
}
/** Staff take a booking for one carrier, for example after a phone call. */
export function AcceptFor({ id }: { id: string }) {
  const t = useWords(words), [open, setOpen] = useState(false), [carrier, setCarrier] = useState<Chosen | null>(null);
  const save = useAction(async () => { await api.post('/bookings/{id}/accept', undefined, { id, companyId: carrier?.id }); await refresh('/bookings', '/orders', '/dashboard'); toast(t('accepted')); setOpen(false); });
  return (
    <>
      <Button look="main" icon="truck" onClick={() => { save.clear(); setOpen(true); }}>{t('accept_for')}</Button>
      <Panel title={t('accept_for')} open={open} onClose={() => setOpen(false)}>
        <Form error={save.error} onSubmit={() => { void save.go(); }}><p className="text-ink-soft">{t('accept_for_text')}</p><CompanyField kind="carrier" value={carrier} onChange={setCarrier} /><Button type="submit" look="main" busy={save.busy}>{t('accept_action')}</Button></Form>
      </Panel>
    </>);
}
