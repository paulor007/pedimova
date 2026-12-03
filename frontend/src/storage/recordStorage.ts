/**
 * What a change receives and returns: the stored record (undefined when there
 * is none) goes in; the result for the caller and the record to save, or null
 * to keep the one there, come out.
 */
export type RecordChange<Result> = (stored: unknown) => Readonly<{
  result: Result;
  save: unknown;
}>;

/**
 * One record the browser keeps between visits. Each change reads and writes
 * it as a single step: no other change, from this tab or any other, runs in
 * between. A change that throws saves nothing.
 */
export type RecordStorage = Readonly<{
  update: <Result>(change: RecordChange<Result>) => Promise<Result>;
}>;

/** Kept in this tab only: for tests, and for browsers without IndexedDB. */
export function memoryRecordStorage(): RecordStorage {
  let stored: unknown = undefined;

  function update<Result>(change: RecordChange<Result>): Promise<Result> {
    // Each change runs whole in its own turn, so two never mix.
    return Promise.resolve().then(() => {
      // Copies, as IndexedDB keeps copies: callers never share objects with it.
      const { result, save } = change(structuredClone(stored));
      if (save !== null) {
        stored = structuredClone(save);
      }
      return result;
    });
  }

  return { update };
}

const OBJECT_STORE = "records";

/**
 * Kept in IndexedDB. A readwrite transaction makes the read and the write one
 * step: the browser never runs two of them on the same store at the same
 * time, in any tab. (localStorage cannot promise that: in Chrome, a write
 * reaches the other tabs a moment later, so a tab may still read the old
 * value, even while holding a Web Lock.)
 */
export function indexedDbRecordStorage(
  factory: IDBFactory,
  databaseName: string,
  key: string,
): RecordStorage {
  let connection: Promise<IDBDatabase> | null = null;

  function open(): Promise<IDBDatabase> {
    connection ??= new Promise((resolve, reject) => {
      const request = factory.open(databaseName, 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore(OBJECT_STORE);
      };
      request.onsuccess = () => {
        const database = request.result;
        // A newer version of the app wants to change the database: let it.
        database.onversionchange = () => {
          database.close();
          connection = null;
        };
        resolve(database);
      };
      request.onerror = () => {
        connection = null;
        reject(request.error ?? new Error("IndexedDB could not be opened"));
      };
    });
    return connection;
  }

  async function update<Result>(change: RecordChange<Result>): Promise<Result> {
    const database = await open();
    return new Promise<Result>((resolve, reject) => {
      const transaction = database.transaction(OBJECT_STORE, "readwrite");
      const records = transaction.objectStore(OBJECT_STORE);
      let outcome: { result: Result } | null = null;
      let failure: unknown = null;

      const read = records.get(key);
      read.onsuccess = () => {
        // Everything here runs before the transaction can end: no await.
        try {
          const { result, save } = change(read.result);
          if (save !== null) {
            records.put(save, key);
          }
          outcome = { result };
        } catch (error) {
          failure = error;
          transaction.abort();
        }
      };
      transaction.oncomplete = () => {
        if (outcome === null) {
          reject(new Error("The storage transaction ended without a result"));
          return;
        }
        resolve(outcome.result);
      };
      transaction.onabort = () => {
        reject(failure ?? transaction.error ?? new Error("Storage aborted"));
      };
    });
  }

  return { update };
}
