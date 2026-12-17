"use client";

import React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import type {
  FirebaseRecentlyViewed,
  RecentlyViewedItemType,
} from "@/types/firebase-recently-viewed";

import { useFirebaseAuth } from "@/context/firebase-auth-context";
import {
  clearRecentlyViewedHistory,
  recordRecentlyViewed,
} from "@/lib/recently-viewed-mutations";
import { fetchUserRecentlyViewed } from "@/lib/recently-viewed-queries";
import {
  QUERY_GC_TIME,
  QUERY_STALE_TIME,
} from "@/lib/react-query-config";

type RecentlyViewedContextValue = {
  recentlyViewed: FirebaseRecentlyViewed[];
  loading: boolean;
  recordView: (itemType: RecentlyViewedItemType, itemId: string) => Promise<void>;
  clearHistory: () => Promise<void>;
};

const RecentlyViewedContext =
  React.createContext<RecentlyViewedContextValue | null>(null);

function recentlyViewedQueryKey(uid: string) {
  return ["user-recently-viewed", uid] as const;
}

export function RecentlyViewedProvider({ children }: React.PropsWithChildren) {
  const { user } = useFirebaseAuth();
  const queryClient = useQueryClient();
  const uid = user?.uid;

  const { data: recentlyViewed = [], isLoading } = useQuery({
    queryKey: recentlyViewedQueryKey(uid ?? ""),
    enabled: Boolean(uid),
    queryFn: () => fetchUserRecentlyViewed(uid!),
    staleTime: QUERY_STALE_TIME,
    gcTime: QUERY_GC_TIME,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
  });

  const recordView = React.useCallback(
    async (itemType: RecentlyViewedItemType, itemId: string) => {
      if (!uid) return;

      const trimmedId = itemId.trim();
      if (!trimmedId) return;

      await recordRecentlyViewed(uid, itemType, trimmedId);
      await queryClient.invalidateQueries({ queryKey: recentlyViewedQueryKey(uid) });
    },
    [uid, queryClient]
  );

  const clearHistory = React.useCallback(async () => {
    if (!uid) return;
    await clearRecentlyViewedHistory(uid);
    queryClient.setQueryData(recentlyViewedQueryKey(uid), []);
  }, [uid, queryClient]);

  const value = React.useMemo(
    () => ({
      recentlyViewed,
      loading: Boolean(uid) && isLoading,
      recordView,
      clearHistory,
    }),
    [recentlyViewed, uid, isLoading, recordView, clearHistory]
  );

  return (
    <RecentlyViewedContext.Provider value={value}>
      {children}
    </RecentlyViewedContext.Provider>
  );
}

export function useRecentlyViewedOptional(): RecentlyViewedContextValue | null {
  return React.useContext(RecentlyViewedContext);
}

export function useRecentlyViewed(): RecentlyViewedContextValue {
  const context = React.useContext(RecentlyViewedContext);
  if (!context) {
    throw new Error(
      "useRecentlyViewed must be used within RecentlyViewedProvider"
    );
  }
  return context;
}
