import { vi } from "vitest";

import type { NotificationId } from "../../../domain/ids";
import type { NotificationKind } from "../../../domain/notification";
import type {
  NotificationRecord,
  NotificationService,
} from "../../../services/notificationService";

/*
 * For the tests of the screen of an order: its e-mails, behind the contract.
 * The test plays the mail server with put().
 */

export function mailOf(
  kind: NotificationKind,
  changes: Partial<NotificationRecord> = {},
): NotificationRecord {
  return {
    id: `mail-${kind}` as NotificationId,
    kind,
    status: "SENT",
    attempts: 1,
    nextTryAt: null,
    createdAt: "2026-12-28T14:31:00Z",
    updatedAt: "2026-12-28T14:31:00Z",
    ...changes,
  };
}

export function notificationsApi(initial: readonly NotificationRecord[] = []) {
  const saved = new Map(initial.map((mail) => [mail.id, mail]));

  const service = {
    ofOrder: vi.fn<NotificationService["ofOrder"]>(async () => [
      ...saved.values(),
    ]),
  } satisfies NotificationService;

  return {
    service,
    /** A new e-mail, or another attempt at one */
    put: (mail: NotificationRecord) => saved.set(mail.id, mail),
  };
}
