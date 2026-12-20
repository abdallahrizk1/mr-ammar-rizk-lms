'use client';

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import type { AccountTabId } from './account-types';

export type BadgeableAccountTab = 'comprehensive' | 'quizzes' | 'homework' | 'watch_history' | 'mistakes';

export const BADGEABLE_ACCOUNT_TABS: readonly BadgeableAccountTab[] = [
  'comprehensive',
  'quizzes',
  'homework',
  'watch_history',
  'mistakes',
] as const;

export type AccountTabItemIds = Record<BadgeableAccountTab, string[]>;
export type SeenAccountTabIds = Record<BadgeableAccountTab, string[]>;
export type AccountTabUnreadCounts = Record<BadgeableAccountTab, number>;

const STORAGE_KEY_PREFIX = 'lms_account_seen_tabs_v1:';

export const EMPTY_SEEN_TABS: SeenAccountTabIds = {
  comprehensive: [],
  quizzes: [],
  homework: [],
  watch_history: [],
  mistakes: [],
};

export const ZERO_UNREAD_COUNTS: AccountTabUnreadCounts = {
  comprehensive: 0,
  quizzes: 0,
  homework: 0,
  watch_history: 0,
  mistakes: 0,
};

export function isBadgeableAccountTab(tab: AccountTabId): tab is BadgeableAccountTab {
  return tab === 'comprehensive' || tab === 'quizzes' || tab === 'homework' || tab === 'watch_history' || tab === 'mistakes';
}

export function getAccountSeenStorageKey(userScope: string): string {
  return `${STORAGE_KEY_PREFIX}${userScope}`;
}

function uniqueStrings(values: unknown): string[] {
  if (!Array.isArray(values)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const v of values) {
    if (typeof v === 'string' && v.length > 0 && !seen.has(v)) {
      seen.add(v);
      out.push(v);
    }
  }
  return out;
}

export function readSeenAccountTabs(
  userScope: string,
  storage?: Pick<Storage, 'getItem'> | null
): SeenAccountTabIds {
  const store = storage !== undefined ? storage : (typeof window !== 'undefined' ? window.localStorage : null);
  if (!store || !userScope) return { ...EMPTY_SEEN_TABS };
  try {
    const raw = store.getItem(getAccountSeenStorageKey(userScope));
    if (!raw) return { ...EMPTY_SEEN_TABS };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return { ...EMPTY_SEEN_TABS };
    return {
      comprehensive: uniqueStrings(parsed.comprehensive),
      quizzes: uniqueStrings(parsed.quizzes),
      homework: uniqueStrings(parsed.homework),
      watch_history: uniqueStrings(parsed.watch_history),
      mistakes: uniqueStrings(parsed.mistakes),
    };
  } catch {
    return { ...EMPTY_SEEN_TABS };
  }
}

export function writeSeenAccountTabs(
  userScope: string,
  seen: SeenAccountTabIds,
  storage?: Pick<Storage, 'setItem'> | null
): void {
  const store = storage !== undefined ? storage : (typeof window !== 'undefined' ? window.localStorage : null);
  if (!store || !userScope) return;
  try {
    store.setItem(getAccountSeenStorageKey(userScope), JSON.stringify(seen));
  } catch {}
}

export function areSeenAccountTabsEqual(a: SeenAccountTabIds, b: SeenAccountTabIds): boolean {
  for (const tab of BADGEABLE_ACCOUNT_TABS) {
    const listA = a[tab];
    const listB = b[tab];
    if (listA.length !== listB.length) return false;
    for (let i = 0; i < listA.length; i += 1) {
      if (listA[i] !== listB[i]) return false;
    }
  }
  return true;
}

export function reconcileSeenAccountTabs(
  prevSeen: SeenAccountTabIds,
  currentIds: AccountTabItemIds,
  activeTab: AccountTabId
): SeenAccountTabIds {
  const next: SeenAccountTabIds = {
    comprehensive: [],
    quizzes: [],
    homework: [],
    watch_history: [],
    mistakes: [],
  };

  for (const tab of BADGEABLE_ACCOUNT_TABS) {
    const currentUnique = uniqueStrings(currentIds[tab]);
    if (tab === activeTab) {
      next[tab] = currentUnique;
    } else {
      const currentSet = new Set(currentUnique);
      next[tab] = uniqueStrings(prevSeen[tab]).filter((id) => currentSet.has(id));
    }
  }
  return next;
}

export function computeAccountTabUnreadCounts(
  currentIds: AccountTabItemIds,
  seen: SeenAccountTabIds,
  activeTab: AccountTabId
): AccountTabUnreadCounts {
  const counts: AccountTabUnreadCounts = { ...ZERO_UNREAD_COUNTS };
  for (const tab of BADGEABLE_ACCOUNT_TABS) {
    if (tab === activeTab) {
      counts[tab] = 0;
      continue;
    }
    const seenSet = new Set(seen[tab]);
    let unread = 0;
    for (const id of uniqueStrings(currentIds[tab])) {
      if (!seenSet.has(id)) unread += 1;
    }
    counts[tab] = unread;
  }
  return counts;
}

interface UseAccountTabUnreadProps {
  userScope: string | null;
  activeTab: AccountTabId;
  currentIds: AccountTabItemIds;
  ready: boolean;
}

export function useAccountTabUnread({
  userScope,
  activeTab,
  currentIds,
  ready,
}: UseAccountTabUnreadProps) {
  const [seenTabs, setSeenTabs] = useState<SeenAccountTabIds>(EMPTY_SEEN_TABS);
  const [hydratedScope, setHydratedScope] = useState<string | null>(null);
  const seenRef = useRef<SeenAccountTabIds>(EMPTY_SEEN_TABS);
  const hydratedScopeRef = useRef<string | null>(null);

  const idsSignature = useMemo(
    () =>
      BADGEABLE_ACCOUNT_TABS.map((tab) => currentIds[tab].join(',')).join('|'),
    [currentIds]
  );

  useEffect(() => {
    if (!ready || !userScope) return;
    const isFreshScope = hydratedScopeRef.current !== userScope;
    const base = isFreshScope ? readSeenAccountTabs(userScope) : seenRef.current;
    const next = reconcileSeenAccountTabs(base, currentIds, activeTab);
    const changedFromBase = !areSeenAccountTabsEqual(base, next);

    if (changedFromBase) {
      writeSeenAccountTabs(userScope, next);
    }
    if (isFreshScope || !areSeenAccountTabsEqual(seenRef.current, next)) {
      seenRef.current = next;
      setSeenTabs(next);
    }
    if (isFreshScope) {
      hydratedScopeRef.current = userScope;
      setHydratedScope(userScope);
    }
  }, [ready, userScope, activeTab, idsSignature, currentIds]);

  const markTabSeen = useCallback(
    (nextTab: AccountTabId) => {
      if (!ready || !userScope) return;
      const base = hydratedScopeRef.current === userScope ? seenRef.current : readSeenAccountTabs(userScope);
      const next = reconcileSeenAccountTabs(base, currentIds, nextTab);
      seenRef.current = next;
      hydratedScopeRef.current = userScope;
      setSeenTabs(next);
      setHydratedScope(userScope);
      writeSeenAccountTabs(userScope, next);
    },
    [ready, userScope, currentIds]
  );

  const unreadCounts = useMemo(() => {
    if (!ready || !userScope || hydratedScope !== userScope) {
      return ZERO_UNREAD_COUNTS;
    }
    return computeAccountTabUnreadCounts(currentIds, seenTabs, activeTab);
  }, [ready, userScope, hydratedScope, currentIds, seenTabs, activeTab]);

  return { unreadCounts, markTabSeen };
}
