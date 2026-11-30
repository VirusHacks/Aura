/**
 * Lets an EventBridge-event handler also consume SQS batches. Domain events are
 * routed EventBridge → SQS → Lambda so delivery is bounded (`maxConcurrency` on
 * the event source) instead of fanning out one Lambda per event. Failed
 * messages are reported individually and retried, then dead-lettered.
 */
interface SqsRecord {
  messageId: string;
  body: string;
}

export function fromQueue<E>(inner: (event: E) => Promise<unknown>) {
  return async (event: E | { Records: SqsRecord[] }) => {
    const records = (event as { Records?: SqsRecord[] }).Records;
    if (!Array.isArray(records)) return inner(event as E);
    const batchItemFailures: { itemIdentifier: string }[] = [];
    for (const r of records) {
      try {
        await inner(JSON.parse(r.body) as E);
      } catch {
        batchItemFailures.push({ itemIdentifier: r.messageId });
      }
    }
    return { batchItemFailures };
  };
}
