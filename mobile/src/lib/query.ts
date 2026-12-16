import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { focusManager, MutationCache, onlineManager, QueryClient } from '@tanstack/react-query';
import { Alert, AppState, Platform } from 'react-native';

import { api, ApiError, hasApiToken } from './api';
import { APP_VERSION } from './config';
import type { TaskMove } from './types';

/*
 * Data from the portal is cached on the phone, so the app opens with what it
 * last showed and still reads with no network. Work logged offline waits as
 * a paused request, is saved with the cache, and is sent once the phone is
 * back online, even after the app was closed.
 */

/** What a refused task change or update says, by the kind of change. */
const FAILED: Record<string, string> = {
  logPoint: 'Your update wasn’t logged',
  changeTask: 'The task didn’t change',
};

export const queryClient = new QueryClient({
  // A task change or update the portal refuses says why, wherever it was
  // made (ticked in a list, renamed, moved, logged). The screen then shows
  // the task as the portal has it again.
  mutationCache: new MutationCache({
    onError: (error, _input, _context, mutation) => {
      const title = FAILED[String(mutation.options.mutationKey?.[0])];
      if (!title) return;
      // A refused sign-in signs the phone out, which says enough. Sent with
      // no sign-in at all, it is still a change that was lost: say so.
      if (error instanceof ApiError && error.status === 401 && hasApiToken()) return;
      Alert.alert(title, error.message || 'Please try again.');
    },
  }),
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 30_000,
      // Kept a day, so a cold start offline still has something to show.
      gcTime: 24 * 60 * 60 * 1000,
    },
  },
});

export const persister = createAsyncStoragePersister({
  storage: AsyncStorage,
  key: 'portal.cache',
  throttleTime: 2000,
});

export const persistOptions = {
  persister,
  maxAge: 7 * 24 * 60 * 60 * 1000,
  // A new app version starts with a fresh cache.
  buster: APP_VERSION,
  dehydrateOptions: {
    shouldDehydrateQuery: (query: { state: { status: string }; meta?: Record<string, unknown> }) =>
      query.state.status === 'success' && !query.meta?.noPersist,
  },
};

/** What "Log work" sends: a note and/or a status on one task. */
export type LogPointInput = {
  taskId: string;
  text: string;
  status?: TaskMove | null;
  /** The day it is logged on; today when left out. */
  date?: string;
  /**
   * When the person made it on the phone. Sent late from the offline
   * queue, a status made before the task was closed does not open it again.
   */
  madeAt?: string;
};

/** Where a task goes: a project, the person's Personal, or nowhere yet. */
export type PlaceInput = { projectId: string } | { personal: true } | { none: true };

/** What changing a task sends (title, day, status, project). */
export type TaskChangeInput = {
  taskId: string;
  title?: string;
  forDate?: string | null;
  status?: TaskMove;
  note?: string;
  place?: PlaceInput;
  /** When the person made it on the phone (see LogPointInput.madeAt). */
  madeAt?: string;
};

export const MUTATIONS = {
  logPoint: ['logPoint'] as const,
  changeTask: ['changeTask'] as const,
};

// Saved mutations need their functions back after a restart.
queryClient.setMutationDefaults(MUTATIONS.logPoint, {
  mutationFn: (input: LogPointInput) =>
    api('/api/me/day/points', {
      method: 'POST',
      body: {
        taskId: input.taskId,
        text: input.text,
        ...(input.status && { status: input.status }),
        ...(input.date && { date: input.date }),
        ...(input.madeAt && { madeAt: input.madeAt }),
      },
    }),
  onSettled: () => refreshWorkAfterChange(),
});

queryClient.setMutationDefaults(MUTATIONS.changeTask, {
  mutationFn: ({ taskId, ...change }: TaskChangeInput) =>
    api(`/api/me/day/tasks/${taskId}`, { method: 'PATCH', body: change }),
  onSettled: () => refreshWorkAfterChange(),
});

/** Task changes and updates sent and not answered yet. */
const workChangesInFlight = () =>
  queryClient.isMutating({ mutationKey: MUTATIONS.logPoint }) +
  queryClient.isMutating({ mutationKey: MUTATIONS.changeTask });

/**
 * Reads the work again once the last of several quick changes is answered
 * (a change still counts itself while it settles). Reading after each one
 * brought back the day from before the next one landed, so a task ticked
 * done showed open again until the next read: "done" looked late.
 */
function refreshWorkAfterChange() {
  if (workChangesInFlight() > 1) return;
  refreshWork();
}

/**
 * Stops reads of the work under way, before a change shows on the phone:
 * one that started before the change would answer with the task as it was.
 */
export async function holdWorkReads() {
  try {
    await Promise.all(
      WORK_KEYS.map((key) => queryClient.cancelQueries({ queryKey: [key] })),
    );
  } catch {
    // Only a nicety; the change still goes out.
  }
}

const WORK_KEYS = ['day', 'days', 'tasks', 'task', 'month', 'project', 'projects', 'goals'];

/** Everything that shows tasks or work, after a change. */
export function refreshWork() {
  for (const key of WORK_KEYS) void queryClient.invalidateQueries({ queryKey: [key] });
}

// Online and offline from the phone's network state.
onlineManager.setEventListener((setOnline) =>
  NetInfo.addEventListener((state) => {
    setOnline(state.isConnected !== false && state.isInternetReachable !== false);
  }),
);

// Coming back to the app counts as focusing it: stale screens refresh.
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (status) => {
    focusManager.setFocused(status === 'active');
  });
}

/*
 * Changes made offline in an earlier session are saved with the cache and
 * sent again on the next launch. They go out only once both the cache is
 * back and the saved sign-in is loaded: sent before the token was read from
 * secure storage, they reached the portal signed out, were refused (401),
 * and were dropped with no message, so a Done tapped offline never landed.
 */
let cacheRestored = false;
let signedIn = false;

function resumeSavedChanges() {
  if (cacheRestored && signedIn) void queryClient.resumePausedMutations();
}

/** The saved cache is back (PersistQueryClientProvider onSuccess). */
export function cacheRestoredNow() {
  cacheRestored = true;
  resumeSavedChanges();
}

/** The phone is signed in with a token (auth.tsx). */
export function signedInNow(value: boolean) {
  signedIn = value;
  resumeSavedChanges();
}

/** Forgets every cached answer and waiting change (on sign-out). */
export async function clearCache() {
  queryClient.getMutationCache().clear();
  queryClient.clear();
  await persister.removeClient();
}
