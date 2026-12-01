import { http, HttpResponse } from "msw";
import { db } from "@/lib/db";
import { postRepository } from "@/lib/db/post-repository";
import { storageErrorMessage } from "@/lib/db/storage-error";
import {
  imageMetadataSchema,
  MAX_POST_IMAGES,
} from "@/lib/validation/post-images";
import {
  postPayloadSchema,
  teamPayloadSchema,
} from "@/lib/validation/post-payload";
import { eventFromPost } from "@/lib/events";
import type { Interaction } from "@/lib/db";
import {
  clubs,
  comments,
  competitions,
  conversations,
  events,
  messages,
  notifications,
  posts,
  teams,
  users,
} from "@/lib/mock/data";
import type {
  Bookmark,
  Comment,
  Follow,
  Notification,
  Post,
  PreparedPostImage,
  TeamRecruitment,
} from "@/types";
import type { Conversation, Message } from "@/types/message";
const json = (data: unknown) => HttpResponse.json(data as never);
const id = (v: string | readonly string[] | undefined) => String(v ?? "");
async function postsWithLocalComments(): Promise<Post[]> {
  const [localPosts, localComments] = await Promise.all([
    db.posts.toArray(),
    db.comments.toArray(),
  ]);
  const commentCounts = new Map<string, number>();
  for (const comment of localComments)
    commentCounts.set(
      comment.postId,
      (commentCounts.get(comment.postId) ?? 0) + 1,
    );
  const localIds = new Set(localPosts.map((post) => post.id));
  return [...localPosts, ...posts.filter((post) => !localIds.has(post.id))].map(
    (post) => ({
      ...post,
      comments: post.comments + (commentCounts.get(post.id) ?? 0),
    }),
  );
}
export const handlers = [
  http.get("/api/posts", async () => json(await postsWithLocalComments())),
  http.get("/api/posts/:id", async ({ params }) => {
    const key = id(params.id);
    const post =
      (await db.posts.get(key)) ?? posts.find((post) => post.id === key);
    if (!post) return json(null);
    const count = await db.comments.where("postId").equals(key).count();
    return json({ ...post, comments: post.comments + count });
  }),
  http.post("/api/posts", async ({ request }) => {
    try {
      if (
        !request.headers.get("content-type")?.includes("multipart/form-data")
      ) {
        return json(
          await postRepository.create(
            postPayloadSchema.parse(await request.json()),
          ),
        );
      }
      const form = await request.formData();
      const post = postPayloadSchema.parse(
        JSON.parse(String(form.get("post"))),
      );
      const metadata = imageMetadataSchema
        .array()
        .max(MAX_POST_IMAGES)
        .parse(JSON.parse(String(form.get("imageMetadata"))));
      const files = form.getAll("images");
      if (files.length !== metadata.length)
        throw new Error(
          "Some photo data is missing. Please select the photos again.",
        );
      const images: PreparedPostImage[] = metadata.map((image, index) => {
        const blob = files[index];
        if (!(blob instanceof Blob)) throw new Error("Invalid photo data.");
        return { ...image, blob };
      });
      const teamData = form.get("team");
      const team = teamData
        ? teamPayloadSchema.parse(JSON.parse(String(teamData)))
        : undefined;
      const draftId = form.get("draftId");
      if (draftId !== null && draftId !== "current")
        throw new Error("Unknown draft.");
      return json(
        await postRepository.create(post, {
          images,
          team,
          draftId: draftId ?? undefined,
        }),
      );
    } catch (error) {
      const message = storageErrorMessage(error);
      return HttpResponse.json(
        { error: message },
        { status: /storage is full/.test(message) ? 507 : 400 },
      );
    }
  }),
  http.get("/api/users", () => json(users)),
  http.get("/api/users/:id", ({ params }) =>
    json(
      users.find((u) => u.id === params.id || u.username === params.id) ?? null,
    ),
  ),
  http.get("/api/teams", async () => {
    const local = await db.teams.toArray();
    const ids = new Set(local.map((team) => team.id));
    return json([...local, ...teams.filter((team) => !ids.has(team.id))]);
  }),
  http.get("/api/teams/:id", async ({ params }) =>
    json(
      (await db.teams.get(id(params.id))) ??
        teams.find((t) => t.id === params.id) ??
        null,
    ),
  ),
  http.post("/api/teams", async ({ request }) => {
    const team = (await request.json()) as TeamRecruitment;
    await db.teams.put(team);
    return json(team);
  }),
  http.post("/api/teams/:id/request", async ({ params }) => {
    const itemId = id(params.id);
    await db.interactions.put({
      id: `teamRequest:${itemId}`,
      kind: "teamRequest",
      itemId,
    });
    return json({ ok: true });
  }),
  http.get("/api/competitions", () => json(competitions)),
  http.get("/api/competitions/:id", ({ params }) =>
    json(competitions.find((c) => c.id === params.id) ?? null),
  ),
  http.get("/api/events", async () => {
    const localEvents = (await db.posts.toArray())
      .map(eventFromPost)
      .filter((event) => event !== null);
    return json([...localEvents, ...events]);
  }),
  http.get("/api/communities", () => json(clubs)),
  http.get("/api/notifications", async () => {
    const updates = await db.notifications.toArray();
    const byId = new Map(updates.map((item) => [item.id, item]));
    return json(
      notifications.map((n) => ({
        ...n,
        read: byId.get(n.id)?.read ?? n.read,
      })),
    );
  }),
  http.patch("/api/notifications/:id/read", async ({ params }) => {
    const seed = notifications.find((n) => n.id === params.id);
    if (!seed)
      return HttpResponse.json({ error: "Not found" }, { status: 404 });
    const changed: Notification = { ...seed, read: true };
    await db.notifications.put(changed);
    return json(changed);
  }),
  http.get("/api/messages", async () =>
    json([...(await db.messages.toArray()), ...messages]),
  ),
  http.post("/api/messages", async ({ request }) => {
    const message = (await request.json()) as Message;
    await db.messages.put(message);
    const conversation =
      (await db.conversations.get(message.conversationId)) ??
      conversations.find((item) => item.id === message.conversationId);
    if (conversation) {
      await db.conversations.put({
        ...conversation,
        updatedAt: message.createdAt,
        unread: 0,
      });
    }
    return json(message);
  }),
  http.get("/api/conversations", async () => {
    const local = await db.conversations.toArray();
    const localIds = new Set(local.map((item) => item.id));
    return json([
      ...local,
      ...conversations.filter((seed) => !localIds.has(seed.id)),
    ]);
  }),
  http.post("/api/conversations", async ({ request }) => {
    const conversation = (await request.json()) as Conversation;
    await db.conversations.put(conversation);
    return json(conversation);
  }),
  http.patch("/api/conversations/:id/read", async ({ params }) => {
    const key = id(params.id);
    const conversation =
      (await db.conversations.get(key)) ??
      conversations.find((item) => item.id === key);
    if (!conversation) {
      return HttpResponse.json({ error: "Not found" }, { status: 404 });
    }
    const changed = { ...conversation, unread: 0 };
    await db.conversations.put(changed);
    return json(changed);
  }),
  http.get("/api/bookmarks", async () => json(await db.bookmarks.toArray())),
  http.post("/api/bookmarks", async ({ request }) => {
    const bookmark = (await request.json()) as Bookmark;
    await db.bookmarks.put(bookmark);
    return json(bookmark);
  }),
  http.delete("/api/bookmarks/:kind/:itemId", async ({ params }) => {
    await db.bookmarks.delete(`${id(params.kind)}:${id(params.itemId)}`);
    return json({ ok: true });
  }),
  http.post("/api/posts/:id/bookmark", async ({ params }) => {
    const itemId = id(params.id);
    await db.bookmarks.put({ id: `posts:${itemId}`, kind: "posts", itemId });
    return json({ ok: true });
  }),
  http.post("/api/posts/:id/like", async ({ params }) => {
    const itemId = id(params.id);
    await db.interactions.put({ id: `like:${itemId}`, kind: "like", itemId });
    return json({ ok: true });
  }),
  http.get("/api/interactions", async () =>
    json(await db.interactions.toArray()),
  ),
  http.post("/api/interactions", async ({ request }) => {
    const interaction = (await request.json()) as Interaction;
    await db.interactions.put(interaction);
    return json(interaction);
  }),
  http.delete("/api/interactions/:kind/:itemId", async ({ params }) => {
    await db.interactions.delete(`${id(params.kind)}:${id(params.itemId)}`);
    return json({ ok: true });
  }),
  http.get("/api/follows", async () => json(await db.follows.toArray())),
  http.post("/api/follows", async ({ request }) => {
    const follow = (await request.json()) as Follow;
    await db.follows.put(follow);
    return json(follow);
  }),
  http.delete("/api/follows/:targetId", async ({ params }) => {
    await db.follows.delete(`follow:${id(params.targetId)}`);
    return json({ ok: true });
  }),
  http.get("/api/comments/:postId", async ({ params }) =>
    json([
      ...(await db.comments
        .where("postId")
        .equals(id(params.postId))
        .toArray()),
      ...comments.filter((c) => c.postId === params.postId),
    ]),
  ),
  http.post("/api/comments", async ({ request }) => {
    const comment = (await request.json()) as Comment;
    await db.comments.put(comment);
    return json(comment);
  }),
];
