import { after, NextResponse } from "next/server";

import { isPlatformSuperAdmin } from "@/lib/auth/platform-role";
import { assertPlatformSuperAdminApiMutation } from "@/lib/auth/require-platform-super-admin";
import { StepUpRequiredError } from "@/lib/security/step-up";
import { verifyBearerToken } from "@/lib/email/verify-auth";
import {
  dispatchChurchContentPublishEmails,
  dispatchEventRegistrantUpdateEmails,
  isStoredContentPublished,
  willNotifyEventRegistrants,
  willUpdatePublishContent,
} from "@/lib/email/schedule-content-publish";
import {
  addSong,
  createArticle,
  createEvent,
  createSermon,
  deleteArticle,
  deleteEvent,
  deleteSermon,
  deleteSong,
  getArticleById,
  getEventById,
  getSermonById,
  getSongById,
  updateArticle,
  updateEvent,
  updateSermon,
  updateSong,
} from "@/lib/postgres/content-mutations";
import { getAppUserByClerkId } from "@/lib/postgres/app-user";
import { userCanManageChurch } from "@/lib/postgres/session";
import { getChurchById } from "@/lib/postgres/tenants";
import {
  assertChurchUsageAllowed,
  assertSubscriptionWritable,
  isSubscriptionLimitError,
} from "@/lib/subscription/subscription-server";
import { TRIAL_EXPIRED_MESSAGE } from "@/lib/subscription/trial";
import { timed } from "@/lib/perf";
import { revalidateChurchPublicSite } from "@/lib/templates/revalidate-church-website";
import type { CreateArticleInput, UpdateArticleInput } from "@/types/firebase-article";
import type { CreateEventInput, UpdateEventInput } from "@/types/firebase-event";
import type { CreateSermonInput, UpdateSermonInput } from "@/types/firebase-sermon";
import type { CreateSongInput, UpdateSongInput } from "@/types/firebase-song";

const COLLECTIONS = ["songs", "sermons", "articles", "events"] as const;
type CollectionName = (typeof COLLECTIONS)[number];
type Op = "create" | "update" | "delete";

type MutateBody = {
  collection?: string;
  op?: string;
  id?: string;
  churchId?: string;
  data?: Record<string, unknown>;
};

function isCollection(value: string): value is CollectionName {
  return (COLLECTIONS as readonly string[]).includes(value);
}

type ContentRecord = {
  contentScope?: string;
  churchId?: string | null;
  published?: boolean;
  isPublished?: boolean;
  status?: string;
  title?: string;
  eventDate?: string;
  eventTime?: string;
  location?: string;
};

async function _churchIdForRecord(
  collection: CollectionName,
  id: string
): Promise<string | null> {
  switch (collection) {
    case "songs":
      return (await getSongById(id))?.churchId ?? null;
    case "sermons":
      return (await getSermonById(id))?.churchId ?? null;
    case "articles":
      return (await getArticleById(id))?.churchId ?? null;
    case "events":
      return (await getEventById(id))?.churchId ?? null;
  }
}

async function loadRecord(
  collection: CollectionName,
  id: string
): Promise<ContentRecord | null> {
  switch (collection) {
    case "songs":
      return getSongById(id);
    case "sermons":
      return getSermonById(id);
    case "articles":
      return getArticleById(id);
    case "events":
      return getEventById(id);
  }
}

async function userCanManageContentRecord(
  clerkId: string,
  email: string | undefined,
  record: ContentRecord | null
): Promise<boolean> {
  if (!record) return false;
  if (record.contentScope === "platform_public") {
    const appUser = await getAppUserByClerkId(clerkId);
    return isPlatformSuperAdmin(appUser?.platformRole);
  }
  const churchId = record.churchId?.trim();
  if (!churchId) return false;
  return userCanManageChurch(clerkId, email, churchId);
}

export async function POST(request: Request) {
  const totalStarted = Date.now();
  const marks: Record<string, number> = {};

  const decoded = await timed("content.auth", () => verifyBearerToken(request));
  marks.auth = Date.now() - totalStarted;
  if (!decoded) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: MutateBody;
  try {
    body = (await request.json()) as MutateBody;
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const collection = body.collection?.trim() ?? "";
  const op = body.op?.trim() as Op | undefined;
  if (!isCollection(collection) || !op) {
    return NextResponse.json({ error: "Invalid collection or op." }, { status: 400 });
  }

  try {
    const authzStarted = Date.now();
    const data = body.data ?? {};
    const contentScope =
      typeof data.contentScope === "string" ? data.contentScope : "organization";
    const isPlatformCreate = op === "create" && contentScope === "platform_public";
    let existingRecord: ContentRecord | null = null;

    if (op === "create") {
      if (isPlatformCreate) {
        try {
          await assertPlatformSuperAdminApiMutation({
            clerkId: decoded.uid,
            operation: "platform_content_create",
            request,
          });
        } catch (error) {
          if (error instanceof StepUpRequiredError) {
            return NextResponse.json(
              { error: error.message, code: "step_up_required" },
              { status: 403 }
            );
          }
          return NextResponse.json({ error: "Forbidden" }, { status: 403 });
        }
      } else {
        const churchId =
          body.churchId?.trim() ||
          (typeof data.churchId === "string" ? data.churchId : "");
        if (!churchId) {
          return NextResponse.json({ error: "Church not found." }, { status: 400 });
        }
        const allowed = await userCanManageChurch(
          decoded.uid,
          decoded.email,
          churchId
        );
        if (!allowed) {
          return NextResponse.json({ error: "Forbidden" }, { status: 403 });
        }
      }
    } else {
      const recordId = body.id?.trim();
      if (!recordId) {
        return NextResponse.json({ error: "Missing id." }, { status: 400 });
      }
      const record = await loadRecord(collection, recordId);
      existingRecord = record;
      const allowed = await userCanManageContentRecord(
        decoded.uid,
        decoded.email,
        record
      );
      if (!allowed) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      if (record?.contentScope === "platform_public") {
        try {
          await assertPlatformSuperAdminApiMutation({
            clerkId: decoded.uid,
            operation: "platform_content_mutation",
            request,
          });
        } catch (error) {
          if (error instanceof StepUpRequiredError) {
            return NextResponse.json(
              { error: error.message, code: "step_up_required" },
              { status: 403 }
            );
          }
          return NextResponse.json({ error: "Forbidden" }, { status: 403 });
        }
      }
      if (record?.contentScope !== "platform_public") {
        const church = record?.churchId
          ? await getChurchById(record.churchId)
          : null;
        const organizationId = church?.organizationId?.trim();
        if (!organizationId) {
          return NextResponse.json(
            { error: TRIAL_EXPIRED_MESSAGE },
            { status: 403 }
          );
        }
        await assertSubscriptionWritable(organizationId);
      }
    }

    marks.authz = Date.now() - authzStarted;

    const mutateStarted = Date.now();
    if (op === "create") {
      let id: string;
      const churchId = body.churchId?.trim() || "";
      if (!isPlatformCreate && churchId) {
        const usageKey =
          collection === "songs" ? "songs"
          : collection === "sermons" ? "sermons"
          : collection === "articles" ? "articles"
          : "events";
        await assertChurchUsageAllowed(churchId, usageKey);
      }
      switch (collection) {
        case "songs":
          id = await addSong(churchId, data as CreateSongInput);
          break;
        case "sermons":
          id = await createSermon({
            ...(data as CreateSermonInput),
            churchId,
            createdBy: decoded.uid,
          });
          break;
        case "articles":
          id = await createArticle({
            ...(data as CreateArticleInput),
            churchId,
            createdBy: decoded.uid,
          });
          break;
        case "events":
          id = await createEvent({
            ...(data as CreateEventInput),
            churchId,
          });
          break;
      }
      marks.mutate = Date.now() - mutateStarted;
      const createdRecord = await loadRecord(collection, id);
      const publishChurchId = churchId || createdRecord?.churchId;
      const newlyPublished =
        !isPlatformCreate &&
        isStoredContentPublished(collection, createdRecord);
      after(() => {
        void dispatchChurchContentPublishEmails({
          collection,
          contentId: id,
          excludeClerkId: decoded.uid,
          isNewlyPublished: newlyPublished,
        });
      });
      await revalidateChurchPublicSite(publishChurchId);
      if (process.env.NODE_ENV !== "production") {
        console.info(
          `[PERF] POST /api/content create/${collection} auth=${marks.auth}ms authz=${marks.authz}ms mutate=${marks.mutate}ms total=${Date.now() - totalStarted}ms`
        );
      }
      return NextResponse.json({ id });
    }

    const recordId = body.id?.trim();
    if (!recordId) {
      return NextResponse.json({ error: "Missing id." }, { status: 400 });
    }

    if (op === "delete") {
      switch (collection) {
        case "songs":
          await deleteSong(recordId);
          break;
        case "sermons":
          await deleteSermon(recordId);
          break;
        case "articles":
          await deleteArticle(recordId);
          break;
        case "events":
          await deleteEvent(recordId);
          break;
      }
      marks.mutate = Date.now() - mutateStarted;
      await revalidateChurchPublicSite(existingRecord?.churchId);
      if (process.env.NODE_ENV !== "production") {
        console.info(
          `[PERF] POST /api/content delete/${collection} auth=${marks.auth}ms authz=${marks.authz}ms mutate=${marks.mutate}ms total=${Date.now() - totalStarted}ms`
        );
      }
      return NextResponse.json({ ok: true });
    }

    switch (collection) {
      case "songs":
        await updateSong(recordId, data as UpdateSongInput);
        break;
      case "sermons":
        await updateSermon(recordId, data as UpdateSermonInput);
        break;
      case "articles":
        await updateArticle(recordId, data as UpdateArticleInput);
        break;
      case "events":
        await updateEvent(recordId, data as UpdateEventInput);
        break;
    }
    marks.mutate = Date.now() - mutateStarted;
    const newlyPublished =
      existingRecord?.contentScope !== "platform_public" &&
      willUpdatePublishContent(collection, data, existingRecord);
    const notifyRegistrants =
      collection === "events" &&
      !newlyPublished &&
      willNotifyEventRegistrants(data, existingRecord);
    after(() => {
      void dispatchChurchContentPublishEmails({
        collection,
        contentId: recordId,
        excludeClerkId: decoded.uid,
        isNewlyPublished: newlyPublished,
      });
      if (notifyRegistrants) {
        void dispatchEventRegistrantUpdateEmails(recordId);
      }
    });
    await revalidateChurchPublicSite(existingRecord?.churchId);
    if (process.env.NODE_ENV !== "production") {
      console.info(
        `[PERF] POST /api/content update/${collection} auth=${marks.auth}ms authz=${marks.authz}ms mutate=${marks.mutate}ms total=${Date.now() - totalStarted}ms`
      );
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (isSubscriptionLimitError(error)) {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }
    console.error("[api/content]", error);
    return NextResponse.json(
      { error: "Failed to save content." },
      { status: 500 }
    );
  }
}
