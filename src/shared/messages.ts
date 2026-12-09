/**
 * Message type sent by the "查看记录" button inside the injected page toast.
 * The toast function itself embeds the literal (Chrome serializes the
 * function's source alone), so this constant is what the background and the
 * tests compare against.
 */
export const OPEN_RECORDS_MESSAGE_TYPE = 'provenance:open-records';

/** Extension page opened by that button: `dist/records.html`. */
export const RECORDS_PAGE_PATH = 'records.html';

export interface OpenRecordsMessage {
  type: typeof OPEN_RECORDS_MESSAGE_TYPE;
}

export function isOpenRecordsMessage(message: unknown): message is OpenRecordsMessage {
  return (
    !!message &&
    typeof message === 'object' &&
    (message as { type?: unknown }).type === OPEN_RECORDS_MESSAGE_TYPE
  );
}
