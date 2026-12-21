import { filter, firstValueFrom, Observable, timeout } from 'rxjs';

const CONNECT_LIMIT_MS = 5_000;
const ACTION_LIMIT_MS = 10_000;

/**
 * Runs an action that needs the server, and rejects if that takes too long.
 * Firebase queues writes while offline instead of failing, so without this they would wait forever.
 */
export async function whenOnline<T>(
  online: Observable<boolean>,
  action: () => Promise<T>,
): Promise<T> {
  await firstValueFrom(online.pipe(filter(Boolean), timeout(CONNECT_LIMIT_MS)));

  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('The server took too long')), ACTION_LIMIT_MS);
  });
  try {
    return await Promise.race([action(), limit]);
  } finally {
    clearTimeout(timer);
  }
}
