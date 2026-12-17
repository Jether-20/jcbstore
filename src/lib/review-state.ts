/** What an admin review form sends back (merchants US-07, affiliates US-21). */
export type ReviewState =
  | {
      /** Shown under the reason field. */
      reasonError?: string;
      /** Shown in the dialog. */
      formError?: string;
      /** The typed reason, so the dialog keeps it after an error. */
      reason?: string;
      /** Set on success; a new value each time, so the dialog shows the toast again. */
      savedAt?: number;
      /** Toast text on success. */
      message?: string;
    }
  | undefined;
