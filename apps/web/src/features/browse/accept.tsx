'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { refresh, useApp, useWords } from '@/lib/app';
import { Button, Confirm, toast } from '@/ui';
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
