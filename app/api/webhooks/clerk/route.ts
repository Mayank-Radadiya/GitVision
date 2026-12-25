import { Webhook } from "svix";
import { headers } from "next/headers";
import { WebhookEvent } from "@clerk/nextjs/server";
import { db } from "@/db";
import { usersTable } from "@/db/schema";
import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { logger } from "@/src/lib/logger";
import { grantSignupCredits } from "@/src/lib/credits";

export async function POST(req: Request) {
  const WEBHOOK_SECRET = process.env.CLERK_WEBHOOK_SECRET;

  if (!WEBHOOK_SECRET) {
    throw new Error(
      "Please add CLERK_WEBHOOK_SECRET from Clerk Dashboard to .env or .env.local",
    );
  }

  const headerPayload = await headers();
  const svix_id = headerPayload.get("svix-id");
  const svix_timestamp = headerPayload.get("svix-timestamp");
  const svix_signature = headerPayload.get("svix-signature");

  if (!svix_id || !svix_timestamp || !svix_signature) {
    return new Response("Error occured -- no svix headers", {
      status: 400,
    });
  }

  // Verify the exact signed bytes, before parsing or trusting any fields.
  const body = await req.text();

  const wh = new Webhook(WEBHOOK_SECRET);

  let evt: WebhookEvent;

  try {
    evt = wh.verify(body, {
      "svix-id": svix_id,
      "svix-timestamp": svix_timestamp,
      "svix-signature": svix_signature,
    }) as WebhookEvent;
  } catch (err) {
    logger.error("Error verifying webhook", err);
    return new Response("Error occured", {
      status: 400,
    });
  }

  const eventType = evt.type;

  try {
    if (eventType === "user.created" || eventType === "user.updated") {
      const {
        id,
        email_addresses,
        first_name,
        last_name,
        primary_email_address_id,
      } = evt.data;
      // D-1: no email is a valid state, so fall back to null rather than
      // skipping the user. NULL is exempt from the unique constraint.
      const email =
        email_addresses?.find((e) => e.id === primary_email_address_id)
          ?.email_address ??
        email_addresses?.[0]?.email_address ??
        null;
      const name =
        [first_name, last_name].filter(Boolean).join(" ") || "unknown";

      // Both event orders provision at zero. The ledger key, rather than the
      // INSERT result, decides whether the one-time signup grant is still due.
      // A failure between these statements returns 500 and is safe to retry.
      const insert = db.insert(usersTable).values({
        id,
        email,
        name,
        credits: 0,
      });
      if (eventType === "user.created") {
        // A delayed created event must not overwrite a newer updated profile.
        await insert.onConflictDoNothing({ target: usersTable.id });
      } else {
        await insert.onConflictDoUpdate({
          target: usersTable.id,
          set: {
            name,
            email,
            updatedAt: new Date(),
          },
        });
      }
      await grantSignupCredits(id);
    } else if (eventType === "user.deleted") {
      // Cascade removes the user's projects, files, chats, embeddings, and the
      // `credit_transactions` ledger.
      const deletedId = (evt.data as { id?: string }).id;
      if (deletedId) {
        await db.delete(usersTable).where(eq(usersTable.id, deletedId));
      }
    }
  } catch (err) {
    // Surface the failure. Returning 200 here marks the delivery successful,
    // so Clerk never retries and user provisioning fails silently.
    logger.error("Error processing Clerk webhook", err);
    return NextResponse.json(
      { message: "Error processing webhook" },
      { status: 500 },
    );
  }

  return NextResponse.json({ message: "Webhook received" }, { status: 200 });
}
