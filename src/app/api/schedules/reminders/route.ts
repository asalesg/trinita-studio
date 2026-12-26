import { handleSchedule } from '@vercel/schedules';
import { runTwoHourReminderSweep } from '@/features/notifications/actions';

export const POST = handleSchedule(async (metadata) => {
  const summary = await runTwoHourReminderSweep(new Date());
  console.log(
    `[schedule:${metadata.name}] exec=${metadata.executionId} notified=${summary.notifiedCount} pushes=${summary.pushDelivered}`
  );
});
