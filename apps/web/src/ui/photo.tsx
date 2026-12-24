'use client';
import useSWR from 'swr';
import { api, openFile } from '@/lib/api';
import { toast } from './overlay';
import { Icon } from './icon';
/** Files are private, so a picture is loaded with the sign-in and then shown. Opens large in a new tab. */
export function Photo({ id, label, className = 'size-28' }: { id: string; label: string; className?: string }) {
  const { data } = useSWR(['file', id], async () => { const b = await api.blob(`/files/${id}`); return { url: URL.createObjectURL(b), image: b.type.startsWith('image/') }; }, { revalidateOnFocus: false, revalidateIfStale: false });
  return (
    <button type="button" onClick={() => { openFile(`/files/${id}`).catch(toast); }} aria-label={label} title={label} className={`grid place-items-center overflow-hidden rounded-control bg-control ${className}`}>
      {data?.image ? <img src={data.url} alt="" className="size-full object-cover" /> : <Icon name={data ? 'file' : 'photo'} size={24} className="text-ink-faint" />}
    </button>);
}
