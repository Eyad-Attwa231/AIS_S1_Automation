import { supabase } from '../lib/supabase';
import type { Notification } from '../types/database';

export type DailyReportNotification = Pick<
  Notification,
  'id' | 'profile_id' | 'title' | 'message' | 'is_read' | 'created_at'
>;

type RowsResponse<T> = { data: T[] | null; error: { message: string } | null };

async function readAll<T>(
  buildQuery: (from: number, to: number) => PromiseLike<RowsResponse<T>>
): Promise<T[]> {
  const pageSize = 500;
  const rows: T[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await buildQuery(from, from + pageSize - 1);
    if (error) throw new Error(error.message);
    const page = data ?? [];
    rows.push(...page);
    if (page.length < pageSize) return rows;
  }
}

export function fetchDailyReportNotifications(profileId: string): Promise<DailyReportNotification[]> {
  const ownerId = requireId(profileId, 'Admin profile ID');
  return readAll((from, to) => supabase
    .from('notifications')
    .select('id,profile_id,title,message,is_read,created_at')
    .eq('profile_id', ownerId)
    .eq('title', 'Daily Report')
    .order('created_at', { ascending: false })
    .order('id', { ascending: true })
    .range(from, to));
}

export async function markDailyReportNotificationRead(id: string, profileId: string): Promise<void> {
  const notificationId = requireId(id, 'Notification ID');
  const ownerId = requireId(profileId, 'Admin profile ID');
  const { data, error } = await supabase
    .from('notifications')
    .update({ is_read: true })
    .eq('id', notificationId)
    .eq('profile_id', ownerId)
    .eq('title', 'Daily Report')
    .eq('is_read', false)
    .select('id');

  if (error) throw new Error(error.message);
  if (!data || data.length !== 1 || data[0].id !== notificationId) {
    throw new Error('The database did not confirm that exactly one report notification was marked as read. Check Admin access and existing RLS policies.');
  }
}

function requireId(value: string, label: string): string {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`${label} is required.`);
  return value.trim();
}
