import { adminClient } from "@/lib/server/admin";

// Deletes the signed-in user's account, photos and everything they created.
export async function DELETE(request: Request) {
  const token = request.headers.get("authorization")?.replace(/^Bearer /, "");
  if (!token) return new Response("Unauthorized", { status: 401 });
  const db = adminClient();
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user) return new Response("Unauthorized", { status: 401 });
  const uid = data.user.id;

  // Remove photos: <uid>/<series id>/<file>.
  const bucket = db.storage.from("photos");
  const { data: folders } = await bucket.list(uid, { limit: 1000 });
  for (const folder of folders ?? []) {
    const { data: files } = await bucket.list(`${uid}/${folder.name}`, { limit: 1000 });
    const paths = (files ?? []).map((f) => `${uid}/${folder.name}/${f.name}`);
    if (paths.length) await bucket.remove(paths);
  }

  // Deleting the login removes the profile, series, posts, follows and the rest.
  const del = await db.auth.admin.deleteUser(uid);
  if (del.error) return Response.json({ error: del.error.message }, { status: 500 });
  return Response.json({ deleted: true });
}
