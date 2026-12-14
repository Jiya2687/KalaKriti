import { UserActivityEvent } from '../types';
import { supabase, isSupabaseConfigured } from './supabase';

const MAX_ACTIVITY_EVENTS = 150;

export function getActivityStorageKey(userId?: string): string {
  return `kalakriti_activity_${userId || 'guest'}`;
}

export function loadUserActivity(userId?: string): UserActivityEvent[] {
  try {
    const raw = localStorage.getItem(getActivityStorageKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveUserActivity(userId: string | undefined, events: UserActivityEvent[]): void {
  try {
    localStorage.setItem(
      getActivityStorageKey(userId),
      JSON.stringify(events.slice(0, MAX_ACTIVITY_EVENTS))
    );
  } catch {
    // ignore quota errors
  }
}

export function recordUserActivity(
  userId: string | undefined,
  event: Omit<UserActivityEvent, 'id' | 'userId' | 'timestamp'>,
  existingEvents?: UserActivityEvent[]
): UserActivityEvent[] {
  const uid = userId || 'guest';
  const current = existingEvents ?? loadUserActivity(uid);
  const now = Date.now();

  // Deduplicate rapid consecutive view/search events for the same target within 10s
  const latest = current[0];
  if (
    latest &&
    latest.eventType === event.eventType &&
    now - latest.timestamp < 10_000 &&
    ((event.productId && latest.productId === event.productId) ||
      (event.searchQuery && latest.searchQuery === event.searchQuery))
  ) {
    return current;
  }

  const entry: UserActivityEvent = {
    id: `act-${now}-${Math.random().toString(36).slice(2, 7)}`,
    userId: uid,
    ...event,
    timestamp: now,
  };

  const next = [entry, ...current].slice(0, MAX_ACTIVITY_EVENTS);
  saveUserActivity(uid, next);

  if (isSupabaseConfigured && uid !== 'guest') {
    supabase
      .from('user_activity')
      .insert({
        id: entry.id,
        user_id: entry.userId,
        event_type: entry.eventType,
        product_id: entry.productId || null,
        category: entry.category || null,
        price: entry.price ?? null,
        search_query: entry.searchQuery || null,
        created_at: new Date(entry.timestamp).toISOString(),
      })
      .then(() => undefined, () => undefined);
  }

  return next;
}
