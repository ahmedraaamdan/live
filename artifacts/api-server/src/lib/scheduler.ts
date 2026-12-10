import { reconcileEasykashPending } from "./easykash-reconcile";
/**
 * Once a minute: reminders an hour before class, cancelling classes nobody
 * started, settling teachers' money after the hold, freeing seats held by
 * abandoned checkouts, and ending lectures a teacher forgot to end.
 *
 * Each job picks its work with one query and settles each item on its own, so a
 * missed or doubled tick is harmless. With more than one API process, run it in
 * one (SCHEDULER=off on the others).
 */
import { and, eq, inArray, isNull, lt, sql } from "drizzle-orm";
import { bookingsTable, db, lecturesTable, paymentsTable, teacherProfilesTable, usersTable } from "@workspace/db";
import { NO_SHOW_GRACE_MINUTES } from "@workspace/live-core";
import { bookedStudentIds } from "./access";
import { settleCancelledLecture } from "./bookings";
import { sendDueLectureReminders } from "./lecture-reminders";
import { processLectureMailJobs } from "./lecture-mail-jobs";
import { sendTeacherGrowthEmail } from "./emails";
import { env } from "./env";
import { settleLectureFunds } from "./funds";
import { logger } from "./logger";
import { notify } from "./notify";
import { endLecture } from "../routes/live";
import { PENDING_HOLD_MIN } from "../routes/lectures";

async function sendInAppReminders() {
  const due = await db
    .update(lecturesTable)
    .set({ reminderSentAt: new Date() })
    .where(
      and(
        eq(lecturesTable.status, "scheduled"),
        isNull(lecturesTable.reminderSentAt),
        sql`${lecturesTable.startsAt} between now() and now() + interval '60 minutes'`,
      ),
    )
    .returning();
  for (const lecture of due) {
    const ids = await bookedStudentIds(lecture.id);
    if (!ids.length) continue;
    await notify(ids, { kind: "reminder", title: "حصتك كمان ساعة ⏰", body: lecture.title, link: `/lectures/${lecture.id}` });
  }
}

/** A class its teacher never started: students get their money back instead of waiting. */
export async function cancelNoShows() {
  const missed = await db
    .update(lecturesTable)
    .set({ status: "cancelled", updatedAt: new Date() })
    .where(and(eq(lecturesTable.status, "scheduled"), sql`${lecturesTable.startsAt} + make_interval(mins => ${NO_SHOW_GRACE_MINUTES}) < now()`))
    .returning();
  for (const lecture of missed) {
    try {
      await settleCancelledLecture(lecture, { noShow: true });
    } catch (err) {
      logger.error({ err, lectureId: lecture.id }, "Could not settle a cancelled lecture");
    }
  }
  // A crash between marking and refunding must not leave anyone with a seat in a dead class.
  const stranded = await db
    .selectDistinct({ lecture: lecturesTable })
    .from(lecturesTable)
    .innerJoin(bookingsTable, eq(bookingsTable.lectureId, lecturesTable.id))
    .where(and(eq(lecturesTable.status, "cancelled"), inArray(bookingsTable.status, ["confirmed", "pending_payment"]), sql`${lecturesTable.updatedAt} < now() - interval '5 minutes'`));
  for (const { lecture } of stranded) await settleCancelledLecture(lecture);
}

export async function releaseFunds() {
  const ready = await db
    .select({ id: lecturesTable.id })
    .from(lecturesTable)
    .where(
      and(
        eq(lecturesTable.status, "ended"),
        isNull(lecturesTable.fundsReleasedAt),
        isNull(lecturesTable.fundsReviewedAt),
        isNull(lecturesTable.fundsReviewReason),
        sql`${lecturesTable.liveEndedAt} < now() - make_interval(hours => ${env.payoutHoldHours})`,
      ),
    );
  for (const { id } of ready) {
    try {
      await settleLectureFunds(id);
    } catch (err) {
      logger.error({ err, lectureId: id }, "Could not settle a lecture's earnings");
    }
  }
}

async function expireCheckouts() {
  const cutoff = new Date(Date.now() - PENDING_HOLD_MIN * 60_000);
  const stale = await db
    .update(paymentsTable)
    .set({ status: "failed", updatedAt: new Date() })
    .where(and(eq(paymentsTable.status, "pending"), lt(paymentsTable.createdAt, cutoff)))
    .returning({ bookingId: paymentsTable.bookingId });
  if (stale.length) {
    await db
      .update(bookingsTable)
      .set({ status: "cancelled" })
      .where(and(inArray(bookingsTable.id, stale.map((s) => s.bookingId)), eq(bookingsTable.status, "pending_payment")));
  }
}

async function endForgottenLectures() {
  const stuck = await db
    .select({ id: lecturesTable.id })
    .from(lecturesTable)
    .where(and(eq(lecturesTable.status, "live"), sql`${lecturesTable.startsAt} + make_interval(mins => ${lecturesTable.durationMin} + 120) < now()`));
  // One class that fails to end must not keep the others live (and their money held).
  for (const l of stuck) {
    try {
      await endLecture(l.id);
    } catch (err) {
      logger.error({ err, lectureId: l.id }, "Failed to end a forgotten lecture");
    }
  }
}


export async function sendTeacherDayOneFollowups() {
  const candidates = await db
    .select({
      id: usersTable.id,
      name: usersTable.name,
      email: usersTable.email,
    })
    .from(teacherProfilesTable)
    .innerJoin(usersTable, eq(usersTable.id, teacherProfilesTable.userId))
    .where(
      and(
        eq(usersTable.role, "teacher"),
        eq(usersTable.suspended, false),
        isNull(usersTable.deletedAt),
        isNull(teacherProfilesTable.marketingEmailSentAt),
        sql`${usersTable.createdAt} <= now() - interval '24 hours'`,
      ),
    )
    .orderBy(usersTable.createdAt)
    .limit(10);

  for (const teacher of candidates) {
    try {
      const [claimed] = await db
        .update(teacherProfilesTable)
        .set({ marketingEmailSentAt: new Date() })
        .where(and(eq(teacherProfilesTable.userId, teacher.id), isNull(teacherProfilesTable.marketingEmailSentAt)))
        .returning();

      if (!claimed) continue;
      // A failed send keeps its claim: one marketing email lost beats one bad address
      // coming back first every minute and blocking everyone after it.
      const sent = await sendTeacherGrowthEmail(teacher);
      if (sent) logger.info({ teacherId: teacher.id }, "Teacher day-one marketing email sent");
      else {
        logger.warn({ teacherId: teacher.id }, "Teacher day-one marketing email not sent; not retrying");
        break;
      }
    } catch (err) {
      logger.error({ err, teacherId: teacher.id }, "Failed to send teacher day-one marketing email; not retrying");
      break;
    }
  }
}

export function startScheduler() {
  if (process.env.SCHEDULER === "off") return;
  let sendingReminders = false;
  const reminderTick = async () => {
    if (sendingReminders) return;
    sendingReminders = true;
    try {
      await sendDueLectureReminders();
    } catch (err) {
      logger.error({ err }, "Lecture reminder job failed");
    } finally {
      sendingReminders = false;
    }
  };
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
    for (const job of [reconcileEasykashPending, sendInAppReminders, cancelNoShows, releaseFunds, expireCheckouts, endForgottenLectures, sendTeacherDayOneFollowups]) {
      try {
        await job();
      } catch (err) {
        logger.error({ err, job: job.name }, "Scheduler job failed");
      }
    }
    } finally { running = false; }
  };
  setTimeout(tick, 5_000);
  setInterval(tick, 60_000);
  setTimeout(reminderTick, 5_000);
  setInterval(reminderTick, 30_000);
  setTimeout(processLectureMailJobs, 5_000);
  setInterval(processLectureMailJobs, 15_000);
}
