import {createHash} from 'node:crypto';
import {formatInTimeZone} from 'date-fns-tz';
import type {MongoDatabase, DocumentData} from '@/lib/db/mongo-types';
import {getNativeDatabase} from '@/lib/db/database';
import {hydrateNativeDocument} from '@/lib/storage/native-document';
import {nativeDates} from '@/lib/db/repository/native-plan-editor';
import {scheduledTaskTime, TASK_TIME_ZONE} from '@/lib/task-schedule';
import {sendNotificationToUser} from '@/lib/firebase/firebaseNotification';

/** Reminder goes out this long before the task's time. */
export const TASK_REMINDER_LEAD_MINUTES = 15;
/** A run that is late (cron delay) still sends within this window; after it the reminder is dropped. */
const SEND_WINDOW_MS = 10 * 60_000;
/** Tasks without a time are reminded at this time on their start day. */
const DEFAULT_TASK_TIME = '10:00 AM';
const OPEN = new Set(['pending', 'in-progress']);
const ID = /^[a-f0-9]{24}$/;

type Deliver = typeof sendNotificationToUser;
export type TaskReminderSummary = {checked: number; due: number; sent: number; duplicates: number; failed: number};

const nameOf = (user: DocumentData | undefined) => `${user?.firstName || ''} ${user?.lastName || ''}`.trim() || 'your client';

/**
 * Sends one reminder per task, 15 minutes before its time on its start day:
 * to the client (opens My Tasks) and to the dietitian or health counselor who created it.
 * Each reminder is claimed once in `taskreminderdispatches`, so overlapping cron runs never send twice.
 */
export async function runNativeTaskReminders(db: MongoDatabase, now: Date, deliver: Deliver): Promise<TaskReminderSummary> {
  const summary: TaskReminderSummary = {checked: 0, due: 0, sent: 0, duplicates: 0, failed: 0};
  const lead = TASK_REMINDER_LEAD_MINUTES * 60_000;
  // Start dates are stored as the day's midnight (IST): a two-day look back covers every timezone edge.
  const rows = (await db.collection('tasks')
    .where('startDate', '>=', new Date(now.getTime() - 2 * 86_400_000))
    .where('startDate', '<=', new Date(now.getTime() + 86_400_000)).get()).docs;

  for (const row of rows) {
    summary.checked++;
    const task = nativeDates(await hydrateNativeDocument(row.data()!)) as DocumentData;
    if (!OPEN.has(String(task.status || 'pending')) || !ID.test(String(task.client || ''))) continue;
    if (!(task.startDate instanceof Date) || !Number.isFinite(task.startDate.getTime())) continue;
    const day = formatInTimeZone(task.startDate, TASK_TIME_ZONE, 'yyyy-MM-dd');
    const time = typeof task.allottedTime === 'string' && task.allottedTime.trim() ? task.allottedTime.trim() : DEFAULT_TASK_TIME;
    const at = scheduledTaskTime(day, time) ?? scheduledTaskTime(day, DEFAULT_TASK_TIME);
    if (at === null) continue;
    const remindAt = at - lead;
    if (now.getTime() < remindAt || now.getTime() > remindAt + SEND_WINDOW_MS) continue;
    summary.due++;

    const claim = db.collection('taskreminderdispatches').doc(createHash('sha256').update(`${row.id}:${day}:before`).digest('hex').slice(0, 24));
    try {
      const created = await db.runTransaction(async tx => {
        if ((await tx.get(claim)).exists) return false;
        tx.create(claim, {taskId: row.id, clientId: task.client, day, remindAt: new Date(remindAt), createdAt: now, expiresAt: new Date(now.getTime() + 45 * 86_400_000)});
        return true;
      });
      if (!created) { summary.duplicates++; continue; }
    } catch (error) {
      summary.failed++;
      console.error('[TaskReminders] Could not claim reminder', error);
      continue;
    }

    const label = String(task.title || task.taskType || 'Your task').slice(0, 120);
    const timeText = formatInTimeZone(new Date(at), TASK_TIME_ZONE, 'h:mm a');
    const data = {type: 'task_reminder', taskId: row.id, clientId: String(task.client)};
    try {
      const toClient = await deliver(String(task.client), {title: 'Task reminder', body: `${label} is due today at ${timeText}.`, clickAction: '/user/tasks', data});
      if (toClient?.errorCode === 'CLIENT_ON_HOLD') continue; // held clients get nothing, and their DT is not chased
      summary.sent++;
      const creator = String(task.dietitian || '');
      if (ID.test(creator) && creator !== task.client) {
        const client = (await db.collection('users').doc(String(task.client)).get()).data();
        await deliver(creator, {title: 'Task follow-up', body: `${nameOf(client)}: ${label} at ${timeText} today.`, data});
        summary.sent++;
      }
    } catch (error) {
      summary.failed++;
      console.error('[TaskReminders] Could not send reminder', error);
    }
  }
  return summary;
}

/** Cron entry point. Local runs never send real reminders. */
export async function runTaskReminders(now = new Date()) {
  if (process.env.NODE_ENV !== 'production') return {skipped: 'local_delivery_disabled'};
  return runNativeTaskReminders(getNativeDatabase(), now, sendNotificationToUser);
}
